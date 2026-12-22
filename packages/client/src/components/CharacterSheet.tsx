import { useEffect, useRef, useState } from 'react';
import {
  type CpredCharacterData,
  ROLE_GM,
  CREATURE_SPECIES_LABELS,
  CREATURE_TEMPERAMENT_LABELS,
  validateCharacterDataPatch,
  ARCHIVE_DOWNLOAD_PATHS,
} from '@vtt/shared';
import { PendingOwnerStrip } from './PendingOwnerStrip.js';
import { GmHoldStrip } from './GmHold.js';
import {
  characterSaveErrorText,
  flushCharacterSave,
  queueCharacterSave,
  downloadArchive,
} from '../socket.js';
import { InlineNotice } from './NoticeColumn.js';
import { useAuthStore } from '../stores/authStore.js';
import { sheetWindowKey, useWindowLayer } from '../stores/windowStackStore.js';
import { ContainerSheet } from './exchange/ContainerSheet.js';
import { ensureCpredDataLoaded, useCharacterStore } from '../stores/characterStore.js';
import { useWindowPlacement } from '../window-placement.js';
import { WindowResizeGrip } from './WindowResizeGrip.js';
import { ConfirmDialog } from './ConfirmDialog.js';
import { type SheetQuestion, SheetAskContext } from './sheet/ask-removal.js';
import { AnimalPage } from './sheet/AnimalPage.js';
import { FrontPage } from './sheet/FrontPage.js';
import { GearTab } from './sheet/GearTab.js';
import { LifepathPage } from './sheet/LifepathPage.js';
import { ChromePage } from './sheet/ChromePage.js';

type SheetTab = 'stats' | 'bio' | 'chrome' | 'gear';

/**
 * Zakładki idą za stronami wydruku, nie za tematami.
 *
 * „Walka" zniknęła w etapie 27b: rany krytyczne drukują się na stronie
 * pierwszej, więc tam wróciły. Broń i pancerz też tam stały, ale od 22.10.2026
 * (decyzja MG) mieszkają w „Ekwipunku" — to rzeczy, które się nosi. W 27c doszły dwie
 * pozostałe strony arkusza — Ścieżka Życia i sylwetka cyborgizacji — i stoją
 * w kolejności druku; „Ekwipunek" zostaje na końcu, bo nie ma własnej strony.
 */
const TABS: { id: SheetTab; label: string }[] = [
  { id: 'stats', label: 'Karta' },
  { id: 'bio', label: 'Ścieżka Życia' },
  { id: 'chrome', label: 'Cyborgizacje' },
  { id: 'gear', label: 'Ekwipunek' },
];

/** Renders every open sheet as its own floating window (last one on top). */
export function CharacterSheets() {
  const openSheets = useCharacterStore((s) => s.openSheets);
  return (
    <>
      {openSheets.map((id, index) => (
        <CharacterSheetWindow key={id} characterId={id} stackIndex={index} />
      ))}
    </>
  );
}

function CharacterSheetWindow({
  characterId,
  stackIndex,
}: {
  characterId: string;
  stackIndex: number;
}) {
  const character = useCharacterStore((s) => s.characters[characterId]);
  const registry = useCharacterStore((s) => s.registry);
  const saveState = useCharacterStore((s) => s.saveStates[characterId]);
  const saveError = useCharacterStore((s) => s.saveErrors[characterId]);
  const closeSheet = useCharacterStore((s) => s.closeSheet);
  const focusSheet = useCharacterStore((s) => s.focusSheet);
  const userId = useAuthStore((s) => s.user?.id ?? '');
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);

  const [tab, setTab] = useState<SheetTab>('stats');
  // Naprawa 3c: „Przejdź" przy czynności po kreatorze — z kreatora, z listy MG
  // albo z paska na samej karcie. Zakładka przełącza się w tej turze, panel
  // podświetla się w następnej, kiedy jest już wyrenderowany.
  const panelFocus = useCharacterStore((s) => s.panelFocus);
  const clearPanelFocus = useCharacterStore((s) => s.clearPanelFocus);
  const bodyRef = useRef<HTMLDivElement>(null);
  const wanted = panelFocus?.characterId === characterId ? panelFocus : null;
  useEffect(() => {
    if (wanted) setTab(wanted.tab);
  }, [wanted]);
  useEffect(() => {
    if (!wanted || tab !== wanted.tab) return;
    const root = bodyRef.current;
    if (!root) return;
    // Żądanie jest jednorazowe: zostawione w magazynie przeskakiwałoby na tę
    // zakładkę przy każdym ponownym otwarciu karty.
    clearPanelFocus();
    const target = root.querySelector<HTMLElement>(
      `[data-sheet-panel="${CSS.escape(wanted.panel)}"]`,
    );
    if (!target) return;
    // Panel wyższy niż okno (Awans, 20.10) staje górą — wyśrodkowany chował
    // nagłówek z liczbą PD nad krawędzią.
    target.scrollIntoView({
      block: target.offsetHeight > root.clientHeight ? 'start' : 'center',
    });
    // Krótki obrys mówi „tutaj" także tam, gdzie panel ogniska nie przyjmuje.
    target.classList.add('cp-panel--flash');
    window.setTimeout(() => target.classList.remove('cp-panel--flash'), 1600);
  }, [wanted, tab, clearPanelFocus]);

  // Na wierzchu stoi ostatnio kliknięte okno — karta albo „Wymiana” (02.12).
  const layer = useWindowLayer(sheetWindowKey(characterId));
  const placement = useWindowPlacement(`sheet:${characterId}`, () => ({
    x: 90 + (stackIndex % 6) * 28,
    y: 70 + (stackIndex % 6) * 24,
  }));
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [question, setQuestion] = useState<SheetQuestion | null>(null);

  useEffect(() => {
    ensureCpredDataLoaded();
    // Buffered edits must not be lost when the window unmounts.
    return () => flushCharacterSave(characterId);
  }, [characterId]);

  if (!character) return null;
  const data = character.data;

  /** Validates one sheet-data patch and either saves it or surfaces the Polish message. */
  function saveData(patch: Partial<CpredCharacterData>, fieldKey: string) {
    const result = validateCharacterDataPatch(patch, registry);
    if (!result.ok) {
      const message = result.issues[0]?.message ?? 'Nieprawidłowa wartość.';
      setIssues((current) => ({ ...current, [fieldKey]: message }));
      return;
    }
    setIssues((current) => {
      if (!(fieldKey in current)) return current;
      const next = { ...current };
      delete next[fieldKey];
      return next;
    });
    queueCharacterSave(characterId, { data: result.patch });
  }

  function saveName(value: string) {
    // The raw value lands in the store (typing "Johnny Silver" needs the
    // space to survive); the server trims before persisting.
    if (value.trim().length === 0 || value.length > 64) {
      setIssues((current) => ({ ...current, name: 'Imię musi mieć od 1 do 64 znaków.' }));
      return;
    }
    setIssues((current) => {
      const next = { ...current };
      delete next.name;
      return next;
    });
    queueCharacterSave(characterId, { name: value });
  }

  /**
   * The refusal joins the sheet's own complaints (02.09). It belongs in the
   * same strip because it says the same kind of thing — „this card cannot look
   * like that" — and because the header has room for a state, not a sentence.
   */
  const saveIssue = saveState === 'error' && saveError ? characterSaveErrorText(saveError) : null;
  const issueList = [...Object.values(issues), ...(saveIssue ? [saveIssue] : [])];
  const saveLabel =
    saveState === 'saving' ? 'Zapisywanie…' : saveState === 'error' ? 'Błąd zapisu!' : '';
  const roleName = registry.roles.find((r) => r.id === data.roleId)?.name ?? '';
  const awaitingGm = !isGm && !character.playReady && character.ownerId === userId;
  // Etap 79d2 (B6): postać odebrana przy cyberpsychozie — u gracza do wglądu.
  const heldFromMe = !isGm && character.heldOwnerId === userId;

  return (
    <SheetAskContext.Provider value={setQuestion}>
      <section
        ref={placement.ref}
        className={`sheet-window sheet-window--paper${data.container ? ' sheet-window--container' : ''}`}
        style={{ ...placement.style, zIndex: layer }}
        onPointerDown={() => focusSheet(characterId)}
        aria-label={`Karta postaci: ${character.name}`}
        // Keys pressed on the sheet's own buttons stay here (naprawa 2b).
        data-owns-keys
      >
        <div className="sheet-header" {...placement.dragProps}>
          {character.portraitUrl ? (
            <img className="sheet-header-portrait" src={character.portraitUrl} alt="" />
          ) : null}
          {/* Belka tytułowa tylko pokazuje — ksywę edytuje się w jej własnym polu
            na karcie, tak jak na wydruku. Dwa pola na to samo się rozjeżdżają. */}
          <span className="sheet-title">
            <span className="sheet-title-name">{character.name}</span>
            {roleName && <span className="sheet-title-role">{roleName}</span>}
            {data.creature && (
              <span className="sheet-title-role">
                {CREATURE_SPECIES_LABELS[data.creature.species]} ·{' '}
                {CREATURE_TEMPERAMENT_LABELS[data.creature.temperament]}
              </span>
            )}
          </span>
          <span
            className={`sheet-save sheet-save--${saveState ?? 'idle'}`}
            {...(saveIssue ? { title: saveIssue } : {})}
          >
            {saveLabel}
          </span>
          {/* Etap 57c: gracz pobiera kopię własnej karty (MG ma „Kopie”). */}
          {!isGm && character.ownerId === userId && !data.container && !data.creature && (
            <button
              type="button"
              className="sheet-download"
              onClick={() => downloadArchive(ARCHIVE_DOWNLOAD_PATHS.character(characterId))}
              title="Pobierz kopię karty — paczka ZIP z portretem; w innej kampanii zgłosisz ją MG w „Postaciach”"
              aria-label="Pobierz kopię karty"
            >
              ⤓
            </button>
          )}
          <button
            type="button"
            className="sheet-close"
            onClick={() => closeSheet(characterId)}
            title="Zamknij kartę"
            aria-label="Zamknij kartę"
          >
            ✕
          </button>
        </div>
        {isGm && <PendingOwnerStrip character={character} />}
        <GmHoldStrip character={character} />

        {/* Etap 46b2: pojemnik nie ma Cech, PW ani Umiejętności — zamiast czterech
          stron jedna kompaktowa karta: zamek i zawartość (decyzja MG z 09.10). */}
        {data.container ? (
          <div className="sheet-body" ref={bodyRef}>
            <ContainerSheet
              character={character}
              container={data.container}
              saveData={saveData}
              saveName={saveName}
            />
          </div>
        ) : data.creature ? (
          /* Etap 83c2: pies ma jedną stronę — bez Ścieżki Życia, Cyborgizacji
             i Ekwipunku poza Kłami (decyzja MG z 11.12: karta uproszczona). */
          <div className="sheet-body" ref={bodyRef}>
            <fieldset className="sheet-lock" disabled={heldFromMe}>
              <AnimalPage
                character={character}
                data={data}
                saveData={saveData}
                saveName={saveName}
                setIssues={setIssues}
              />
            </fieldset>
          </div>
        ) : (
          <>
            <nav className="sheet-tabs">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`sheet-tab ${tab === t.id ? 'sheet-tab--active' : ''}`}
                  onClick={() => {
                    flushCharacterSave(characterId);
                    setTab(t.id);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </nav>

            <div className="sheet-body" ref={bodyRef}>
              {/* Karta czekająca na MG jest u właściciela tylko do podglądu (25.09):
              serwer i tak odmawia (`refuseAwaitingGm`), a wyłączony `fieldset`
              gasi naraz każdy przycisk i pole wszystkich czterech stron, zamiast
              nieść flagę przez kilkadziesiąt komponentów. Zakładki i ✕ leżą
              poza nim, więc kartę da się dalej przeglądać. */}
              <fieldset className="sheet-lock" disabled={awaitingGm || heldFromMe}>
                {tab === 'stats' && (
                  <FrontPage
                    character={character}
                    data={data}
                    saveData={saveData}
                    saveName={saveName}
                    setIssues={setIssues}
                  />
                )}
                {tab === 'gear' && (
                  <GearTab character={character} data={data} saveData={saveData} />
                )}
                {tab === 'bio' && (
                  <LifepathPage character={character} data={data} saveData={saveData} />
                )}
                {tab === 'chrome' && (
                  <ChromePage characterId={character.id} data={data} saveData={saveData} />
                )}
              </fieldset>
            </div>
          </>
        )}

        {issueList.length > 0 && (
          <InlineNotice tone="danger" title="Błąd" className="sheet-issues" role="alert">
            {issueList.map((message) => (
              <p key={message}>{message}</p>
            ))}
          </InlineNotice>
        )}
        <WindowResizeGrip resizeProps={placement.resizeProps} />
        {/* Na oknie, nie w przewijanym `.sheet-body` — tam zasłona zostałaby
          na pierwszym ekranie, gdy pytanie padło niżej. */}
        {question && (
          <ConfirmDialog
            title={question.title}
            confirmLabel={question.confirmLabel}
            onConfirm={question.onConfirm}
            onClose={() => setQuestion(null)}
          >
            {question.lines.map((line) => (
              <p key={line} className="confirm-dialog-line">
                {line}
              </p>
            ))}
          </ConfirmDialog>
        )}
      </section>
    </SheetAskContext.Provider>
  );
}
