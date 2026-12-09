import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  CPRED_CHROME_SERVICES,
  CPRED_CHROME_SERVICE_LABELS,
  CPRED_MELEE_REACH_M,
  cpredChromeSlotLabel,
  CYBERWARE_TYPES,
  CYBERWARE_TYPE_LABELS,
  HUMANITY_THERAPY_DEFINITIONS,
  ROLE_GM,
  cpredChromeBill,
  cpredCyberwareIcon,
  cyberwareFitsSpot,
  cyberwareSpotBodySlot,
  cyberwareSpotLabel,
  metresForRules,
  reachMetresBetweenTokens,
  type ChromeOfferResult,
  type CompendiumEntry,
  type CpredChromeItem,
  type CpredChromeService,
  type CyberwareBodySlot,
  type CyberwareEntry,
  type CyberwareType,
} from '@vtt/shared';
import { noteAck } from '../notices.js';
import { chromeErrorText, chromeOffer, chromeOperate } from '../socket.js';
import { useAuthStore } from '../stores/authStore.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { useChromeClinicStore } from '../stores/chromeClinicStore.js';
import { useCombatStore } from '../stores/combatStore.js';
import { useCompendiumStore } from '../stores/compendiumStore.js';
import { useSceneStore } from '../stores/sceneStore.js';
import { useTokenStore } from '../stores/tokenStore.js';
import { useWindowPlacement } from '../window-placement.js';
import {
  CHROME_CLINIC_WINDOW_KEY,
  useWindowLayer,
  useWindowStackStore,
} from '../stores/windowStackStore.js';
import { firstSentence } from './CyberwareBody.js';
import { formatEd } from './exchange/items.js';
import { HudIcon } from './HudIcon.js';
import { ChipSkillPicker, defaultChipSkill } from './ChipSkillPicker.js';
import { BuiltInPicker, defaultBuiltIn } from './BuiltInPicker.js';

/**
 * „🦾 Cyborgizacje…” — chrom u Medyka z Chirurgią stojącego obok (etap 77c,
 * decyzje MG z 03–04.12.2026; zasady w `shared/systems/cpred/chromeclinic.ts`).
 *
 * Cztery zakładki usług z oferty serwera (`chrome:offer`): wszczep z półki
 * Medyka-NPC-a (cena z operacją), montaż z plecaka (robocizna s. 375),
 * wyjęcie do Wyposażenia (robocizna) i terapia Człowieczeństwa. Półkę zawęża
 * pole szukania i rodzina, a „+” z sylwetki — miejsce na ciele. Pozycji, których
 * nie da się teraz zamówić, okno nie chowa: stoją wyszarzone na końcu listy,
 * powód w dymku i w pasku zamówienia.
 *
 * Zamówienie to jedna pozycja naraz. Rachunek liczy ta sama `cpredChromeBill`,
 * którą serwer sprawdza zapłatę, a cena jedzie jako `expectPrice`. Testy rzuca
 * serwer z karty Medyka; u Medyka gracza zamówienie idzie kartą czatu, a on
 * zatwierdza „Operuję”.
 */

/** Na co klika przycisk zamówienia — słowo zależy od usługi. */
const ORDER_VERBS: Record<CpredChromeService, string> = {
  shelf: 'Kup i wszczep',
  backpack: 'Wszczep',
  clean: 'Oczyść',
  remove: 'Wyjmij',
  therapy: 'Terapia',
  harvest: 'Wyjmij z ciała',
};

const EMPTY_TABS: Record<CpredChromeService, string> = {
  shelf: 'Ten Medyk nie ma chromu na półce.',
  backpack: 'W Wyposażeniu nie ma wszczepów — kupisz je w Kompendium.',
  clean: 'W Wyposażeniu nie ma brudnego chromu — taki daje wycięcie z ciała w terenie.',
  remove: 'Nie ma czego wyjmować.',
  therapy: 'Terapii tu nie ma.',
  harvest:
    'Przy Medyku nie leży ciało z chromem — NPC musi leżeć albo nie żyć na wyciągnięcie ręki Medyka.',
};

function blockText(item: CpredChromeItem, slot?: CyberwareBodySlot): string | null {
  return item.blocked ? chromeErrorText(item.blocked, slot) : null;
}

function cyberwareEntry(
  entries: Record<string, CompendiumEntry>,
  id: string | undefined,
): CyberwareEntry | undefined {
  const entry = id ? entries[id] : undefined;
  return entry?.category === 'cyberware' ? entry : undefined;
}

export function ChromeClinicWindow() {
  const surgeonTokenId = useChromeClinicStore((s) => s.surgeonTokenId);
  const focus = useChromeClinicStore((s) => s.focus);
  const nonce = useChromeClinicStore((s) => s.nonce);
  const close = useChromeClinicStore((s) => s.close);
  const clearSpot = useChromeClinicStore((s) => s.clearSpot);
  const tokens = useTokenStore((s) => s.tokens);
  const scene = useSceneStore((s) => s.effectiveScene);
  const entries = useCompendiumStore((s) => s.entries);
  const user = useAuthStore((s) => s.user);
  const fightOn = useCombatStore((s) => (s.combat?.round ?? 0) >= 1);
  const placement = useWindowPlacement('chromeclinic', () => ({ x: 300, y: 120 }));
  const layer = useWindowLayer(CHROME_CLINIC_WINDOW_KEY);
  const isGm = user?.role === ROLE_GM;
  const surgeon = surgeonTokenId ? tokens[surgeonTokenId] : undefined;

  // Pacjenci na wyciągnięcie ręki od Medyka — serwer i tak mierzy sam. Sam
  // Medyk stoi na końcu (sam sobie wszczepi tylko z galerii, s. 226).
  const candidates = useMemo(() => {
    if (!surgeon || !scene || surgeon.sceneId !== scene.id) return [];
    const near = Object.values(tokens).filter(
      (token) =>
        token.id !== surgeon.id &&
        token.sceneId === surgeon.sceneId &&
        typeof token.characterId === 'string' &&
        token.characterId !== surgeon.characterId &&
        !token.container &&
        (isGm || token.ownerId === user?.id) &&
        metresForRules(reachMetresBetweenTokens(token, surgeon, scene)) <= CPRED_MELEE_REACH_M,
    );
    const self =
      typeof surgeon.characterId === 'string' && (isGm || surgeon.ownerId === user?.id)
        ? [surgeon]
        : [];
    return [...near, ...self];
  }, [tokens, surgeon, scene, isGm, user?.id]);

  const [patientId, setPatientId] = useState<string | null>(null);
  const patientToken =
    candidates.find((token) => token.characterId === patientId) ?? candidates[0] ?? null;
  const characterId = patientToken?.characterId ?? null;
  // Karta pacjenta po zabiegu i zapłacie — oferta liczy się od nowa.
  const sheetStamp = useCharacterStore((s) =>
    characterId ? (s.characters[characterId]?.data ?? null) : null,
  );

  const [offer, setOffer] = useState<ChromeOfferResult | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [tab, setTab] = useState<CpredChromeService | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [slotChoice, setSlotChoice] = useState<CyberwareBodySlot | null>(null);
  const [query, setQuery] = useState('');
  const [family, setFamily] = useState<CyberwareType | ''>('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  /** Etap 79d2 (B8): Umiejętność Czipu Umiejętności wybrana dla zaznaczonej pozycji. */
  const [chipSkillPick, setChipSkillPick] = useState<string | null>(null);
  // Etap 79e2: broń albo dek do wbudowania w rękę — wybór przed zapłatą.
  const [builtInPick, setBuiltInPick] = useState<string | null>(null);
  /** Etap 79h2: po zabiegu z ciała oferta liczy się od nowa (ciało straciło wiersz). */
  const [refresh, setRefresh] = useState(0);

  // Każde otwarcie ustawia okno od nowa: pacjent, zakładka i zaznaczenie z wejścia.
  useEffect(() => {
    setPatientId(focus.characterId ?? null);
    setTab(focus.tab ?? null);
    setSelectedId(focus.rowId ? `remove:${focus.rowId}` : null);
    setSlotChoice(null);
    setQuery('');
    setFamily('');
    setPending(null);
  }, [nonce]);

  useEffect(() => {
    if (!surgeonTokenId || !characterId) {
      setOffer(null);
      return;
    }
    let alive = true;
    void chromeOffer({ surgeonTokenId, characterId }).then((ack) => {
      if (!alive) return;
      if (ack.ok && ack.data) {
        setOffer(ack.data);
        setRefusal(null);
      } else {
        setOffer(null);
        setRefusal(ack.ok ? null : chromeErrorText(ack.error));
      }
    });
    return () => {
      alive = false;
    };
  }, [surgeonTokenId, characterId, sheetStamp, surgeon?.chromeClinic, refresh]);

  // Nowy pacjent — nowe zaznaczenie.
  useEffect(() => {
    setPending(null);
  }, [characterId]);

  const spot = focus.spot;
  const spotSlot = spot ? cyberwareSpotBodySlot(spot) : undefined;

  /** Pozycje zakładki po miejscu z „+” — bez szukania i rodziny (te są tylko na półce). */
  const byTab = useMemo(() => {
    const lists = Object.fromEntries(
      CPRED_CHROME_SERVICES.map((service) => [service, [] as CpredChromeItem[]]),
    ) as Record<CpredChromeService, CpredChromeItem[]>;
    for (const item of offer?.items ?? []) {
      if (spot && (item.service === 'shelf' || item.service === 'backpack')) {
        const entry = cyberwareEntry(entries, item.entryId);
        if (entry && !cyberwareFitsSpot(entry, spot)) continue;
      }
      lists[item.service].push(item);
    }
    return lists;
  }, [offer, entries, spot]);

  // Zakładka bez wyboru z wejścia: przy „+” plecak, gdy coś w nim pasuje,
  // inaczej pierwsza niepusta w kolejności usług.
  const activeTab: CpredChromeService =
    tab ??
    (spot && byTab.backpack.length > 0
      ? 'backpack'
      : (CPRED_CHROME_SERVICES.find((service) => byTab[service].length > 0) ?? 'shelf'));

  const families = useMemo(() => {
    const seen = new Set<CyberwareType>();
    for (const item of byTab.shelf) {
      const type = cyberwareEntry(entries, item.entryId)?.type;
      if (type) seen.add(type);
    }
    return [...seen];
  }, [byTab.shelf, entries]);

  const visible = useMemo(() => {
    let list = byTab[activeTab];
    if (activeTab === 'shelf') {
      const needle = query.trim().toLocaleLowerCase('pl');
      list = list.filter(
        (item) =>
          (!needle || item.label.toLocaleLowerCase('pl').includes(needle)) &&
          (!family || cyberwareEntry(entries, item.entryId)?.type === family),
      );
    }
    // Do zamówienia na górze, wyszarzone na końcu — kolejność oferty w obu.
    const ordered = [
      ...list.filter((item) => !item.blocked),
      ...list.filter((item) => item.blocked),
    ];
    // Etap 79h2 (G14): z ciała — ciałami w kolejności oferty, każde z nagłówkiem.
    if (activeTab === 'harvest') {
      const bodies = [...new Set(list.map((item) => item.bodyTokenId))];
      return bodies.flatMap((id) => ordered.filter((item) => item.bodyTokenId === id));
    }
    if (activeTab !== 'shelf') return ordered;
    // Etap 79d2 (U2): półka rodzinami w kolejności katalogu, każda z nagłówkiem
    // (do 79d2 dwa ciągi alfabetyczne bez podpisów — podstawy, potem opcje).
    const rank = (item: CpredChromeItem) => {
      const type = cyberwareEntry(entries, item.entryId)?.type;
      return type ? CYBERWARE_TYPES.indexOf(type) : CYBERWARE_TYPES.length;
    };
    return ordered
      .map((item, index) => ({ item, index }))
      .sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index)
      .map(({ item }) => item);
  }, [byTab, activeTab, query, family, entries]);

  // Etap 79d2 (U3): ta sama nazwa dwa razy na liście (Zmiantakty z Cybermody
  // i z Cyberoptyki) — przy nazwie dopisek rodziny.
  const twinLabels = useMemo(() => {
    const seen = new Map<string, number>();
    for (const item of byTab[activeTab]) seen.set(item.label, (seen.get(item.label) ?? 0) + 1);
    return new Set([...seen].filter(([, count]) => count > 1).map(([label]) => label));
  }, [byTab, activeTab]);

  const selected = visible.find((item) => item.id === selectedId) ?? null;
  const chipSkill =
    chipSkillPick ?? (selected?.chipSkill ? defaultChipSkill(selected.chipSkill) : '');
  const chipSkillMissing = Boolean(selected?.chipSkill) && chipSkill === '';
  const builtIn = builtInPick ?? defaultBuiltIn(selected?.builtIn);
  const builtInMissing = Boolean(selected?.builtIn) && builtIn === '';

  // Miejsce na ciele: wybrane, z „+”, albo pierwsze wolne pudełko.
  const slots = selected?.slots ?? [];
  const openSlots = slots.filter((choice) => choice.refusal === null);
  const bodySlot: CyberwareBodySlot | undefined =
    slots.length === 0
      ? undefined
      : slotChoice && slots.some((choice) => choice.slot === slotChoice)
        ? slotChoice
        : spotSlot && openSlots.some((choice) => choice.slot === spotSlot)
          ? spotSlot
          : (openSlots[0]?.slot ?? slots[0]!.slot);

  if (!surgeonTokenId || !surgeon) return null;
  const surgeonName = offer?.surgeonName ?? surgeon.name;

  const billed = offer && selected ? cpredChromeBill(offer, selected.id, bodySlot) : null;
  const price = billed?.ok ? billed.bill.price : (selected?.price ?? 0);
  const short = offer !== null && selected !== null && price > offer.eddies;
  const problem = billed && !billed.ok ? chromeErrorText(billed.error, bodySlot) : null;

  async function order() {
    if (!surgeonTokenId || !characterId || !selected || !billed?.ok) return;
    const ordered = selected.id;
    const openedAt = nonce;
    setBusy(true);
    const ack = await chromeOperate({
      surgeonTokenId,
      characterId,
      itemId: selected.id,
      ...(billed.bill.bodySlot ? { bodySlot: billed.bill.bodySlot } : {}),
      ...(selected.chipSkill && chipSkill ? { skillId: chipSkill } : {}),
      ...(selected.builtIn && builtIn ? { builtInRowId: builtIn } : {}),
      expectPrice: billed.bill.price,
    });
    setBusy(false);
    setRefresh((value) => value + 1);
    if (!noteAck('character', ack, (code) => chromeErrorText(code, bodySlot))) return;
    // Potwierdzenie zabiegu czeka na kości (`emitSceneAck`) — przez ten czas
    // okno mogło się otworzyć na nowo z innym zaznaczeniem; tego nie ruszamy.
    if (useChromeClinicStore.getState().nonce !== openedAt) return;
    if (ack.data?.pending) {
      setPending(`Zamówienie „${selected.label}” czeka na „Operuję” — karta na czacie.`);
    } else {
      setPending(null);
      setSelectedId((current) => (current === ordered ? null : current));
      setSlotChoice(null);
      setChipSkillPick(null);
      setBuiltInPick(null);
    }
  }

  function pick(item: CpredChromeItem) {
    setSelectedId(item.id);
    setSlotChoice(null);
    setChipSkillPick(null);
    setBuiltInPick(null);
  }

  const entry = selected ? cyberwareEntry(entries, selected.entryId) : undefined;
  const about = selected
    ? selected.service === 'therapy' && selected.therapy
      ? `Oddaje ${HUMANITY_THERAPY_DEFINITIONS[selected.therapy].notation} Człowieczeństwa, najwyżej do maksimum; tydzień terapii.`
      : selected.service === 'harvest'
        ? `Z ciała: ${selected.bodyName ?? '—'}. Porażka Testu niszczy wszczep; 4 godziny pracy (s. 226).`
        : selected.service === 'clean'
          ? 'Wycięty w terenie — Medyk oczyszcza go i aktywuje (TECHNIKA + Cyberinżynieria). Porażka niszczy wszczep; około godziny pracy.'
          : firstSentence(entry?.description)
    : null;

  return (
    <section
      ref={placement.ref}
      className="inventory-window chrome-clinic-window"
      style={{ ...placement.style, zIndex: layer }}
      onPointerDown={() => useWindowStackStore.getState().raise(CHROME_CLINIC_WINDOW_KEY)}
      aria-label={`Cyborgizacje: ${surgeonName}`}
    >
      <div className="inventory-window-header" {...placement.dragProps}>
        <span className="inventory-window-title">🦾 Cyborgizacje — {surgeonName}</span>
        <button
          type="button"
          className="sheet-close"
          onClick={close}
          title="Zamknij"
          aria-label="Zamknij cyborgizacje"
        >
          ✕
        </button>
      </div>

      <div className="inventory-window-body">
        {surgeon.chromeClinic !== true ? (
          <p className="inventory-empty">Ta osoba teraz nie wszczepia chromu.</p>
        ) : fightOn && !isGm ? (
          <p className="inventory-empty">W trakcie walki nikt tu nie operuje.</p>
        ) : candidates.length === 0 ? (
          <p className="inventory-empty">
            Podejdź do Medyka — pacjent musi stać na wyciągnięcie ręki.
          </p>
        ) : (
          <>
            {candidates.length > 1 && (
              <label className="inventory-end">
                Pacjent
                <select
                  value={characterId ?? ''}
                  onChange={(event) => {
                    setPatientId(event.target.value);
                    setSelectedId(null);
                  }}
                >
                  {candidates.map((token) => (
                    <option key={token.id} value={token.characterId!}>
                      {token.id === surgeon.id ? `${token.name} (sam sobie)` : token.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {refusal && <p className="inventory-empty">{refusal}</p>}
            {offer && (
              <>
                <nav className="chrome-clinic-tabs" role="tablist" aria-label="Usługi">
                  {CPRED_CHROME_SERVICES.map((service) => (
                    <button
                      key={service}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === service}
                      className={`chrome-clinic-tab${activeTab === service ? ' chrome-clinic-tab--on' : ''}`}
                      disabled={byTab[service].length === 0}
                      onClick={() => {
                        setTab(service);
                        setSelectedId(null);
                      }}
                    >
                      {CPRED_CHROME_SERVICE_LABELS[service]}{' '}
                      <span className="chrome-clinic-count">{byTab[service].length}</span>
                    </button>
                  ))}
                </nav>

                {spot && (activeTab === 'shelf' || activeTab === 'backpack') && (
                  <div className="compendium-install-target" role="status">
                    <span>
                      Miejsce: <strong>{cyberwareSpotLabel(spot)}</strong>
                    </span>
                    <button
                      type="button"
                      className="small-button"
                      onClick={clearSpot}
                      title="Pokaż wszystko, nie tylko to, co pasuje w to miejsce"
                      aria-label="Pokaż wszystkie miejsca"
                    >
                      ✕
                    </button>
                  </div>
                )}

                {activeTab === 'shelf' && byTab.shelf.length > 0 && (
                  <div className="chrome-clinic-filters">
                    <input
                      type="search"
                      value={query}
                      placeholder="Szukaj na półce…"
                      aria-label="Szukaj na półce"
                      onChange={(event) => setQuery(event.target.value)}
                    />
                    {families.length > 1 && (
                      <select
                        value={family}
                        aria-label="Rodzina"
                        onChange={(event) => setFamily(event.target.value as CyberwareType | '')}
                      >
                        <option value="">Wszystkie rodziny</option>
                        {families.map((type) => (
                          <option key={type} value={type}>
                            {CYBERWARE_TYPE_LABELS[type]}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                {visible.length === 0 ? (
                  <p className="inventory-empty">
                    {byTab[activeTab].length === 0
                      ? spot && (activeTab === 'shelf' || activeTab === 'backpack')
                        ? `Nic tu nie pasuje do miejsca „${cyberwareSpotLabel(spot)}”.`
                        : EMPTY_TABS[activeTab]
                      : 'Nic nie pasuje do szukania.'}
                  </p>
                ) : (
                  <ul className="chrome-clinic-items" role="listbox" aria-label="Pozycje">
                    {visible.map((item, index) => {
                      const why = blockText(item);
                      const itemEntry = cyberwareEntry(entries, item.entryId);
                      const type = itemEntry?.type;
                      const previous = cyberwareEntry(entries, visible[index - 1]?.entryId)?.type;
                      const header =
                        activeTab === 'shelf' && type && (index === 0 || previous !== type);
                      const bodyHeader =
                        activeTab === 'harvest' &&
                        (index === 0 || visible[index - 1]?.bodyTokenId !== item.bodyTokenId);
                      return (
                        <Fragment key={item.id}>
                          {header && (
                            <li className="chrome-clinic-group" role="presentation">
                              {CYBERWARE_TYPE_LABELS[type]}
                            </li>
                          )}
                          {bodyHeader && (
                            <li className="chrome-clinic-group" role="presentation">
                              {item.bodyName}
                            </li>
                          )}
                          <li>
                            <button
                              type="button"
                              role="option"
                              aria-selected={item.id === selected?.id}
                              className={`chrome-clinic-item${item.id === selected?.id ? ' chrome-clinic-item--on' : ''}${item.blocked ? ' chrome-clinic-item--blocked' : ''}`}
                              title={why ?? firstSentence(itemEntry?.description) ?? item.label}
                              onClick={() => pick(item)}
                            >
                              {item.service !== 'therapy' && (
                                <HudIcon
                                  name={cpredCyberwareIcon(itemEntry ?? {})}
                                  className="chrome-clinic-icon"
                                />
                              )}
                              <span className="chrome-clinic-name">
                                {item.label}
                                {item.qty !== undefined && item.qty > 1 ? ` ×${item.qty}` : ''}
                                {twinLabels.has(item.label) && type && (
                                  <span className="chrome-clinic-family">
                                    {' '}
                                    · {CYBERWARE_TYPE_LABELS[type]}
                                  </span>
                                )}
                              </span>
                              <span className="chrome-clinic-meta">
                                {item.place ?? ''}
                                {item.dv !== null ? ` PT ${item.dv}` : ''}
                              </span>
                              <span className="chrome-clinic-price">{formatEd(item.price)}</span>
                            </button>
                          </li>
                        </Fragment>
                      );
                    })}
                  </ul>
                )}

                <div className="chrome-clinic-order">
                  {selected ? (
                    <>
                      <p className="chrome-clinic-about">
                        <strong>{selected.label}</strong>
                        {entry?.humanityLoss ? ` · UC ${entry.humanityLoss}` : ''}
                        {about ? ` — ${about}` : ''}
                        {/* Etap 79d2 (U1): pełny opis i skutek — karta wpisu w Kompendium. */}
                        {entry && (
                          <>
                            {' '}
                            <button
                              type="button"
                              className="compendium-fit-link chrome-clinic-entry-link"
                              title="Otwórz kartę tego wszczepu w Kompendium — pełny opis i to, co VTT z niego liczy"
                              onClick={() => useCompendiumStore.getState().reveal(entry.id)}
                            >
                              W Kompendium →
                            </button>
                          </>
                        )}
                      </p>
                      <div className="chrome-clinic-row">
                        {slots.length > 1 ? (
                          <label>
                            Miejsce
                            <select
                              value={bodySlot ?? ''}
                              disabled={busy}
                              onChange={(event) =>
                                setSlotChoice(event.target.value as CyberwareBodySlot)
                              }
                            >
                              {slots.map((choice) => (
                                <option
                                  key={choice.slot}
                                  value={choice.slot}
                                  disabled={choice.refusal !== null}
                                >
                                  {cpredChromeSlotLabel(choice)}
                                  {choice.refusal ? ' — nie wejdzie' : ''}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : slots.length === 1 ? (
                          <span>Miejsce: {cpredChromeSlotLabel(slots[0]!)}</span>
                        ) : null}
                        <span className="chrome-clinic-test">
                          {selected.dv !== null ? `Test Medyka PT ${selected.dv}` : 'bez Testu'}
                        </span>
                      </div>
                      {selected.chipSkill && (
                        <div className="chrome-clinic-row">
                          <ChipSkillPicker
                            choice={selected.chipSkill}
                            value={chipSkill}
                            disabled={busy}
                            onChange={setChipSkillPick}
                          />
                        </div>
                      )}
                      {selected.builtIn && selected.builtIn.options.length > 0 && (
                        <div className="chrome-clinic-row">
                          <BuiltInPicker
                            builtIn={selected.builtIn}
                            value={builtIn}
                            disabled={busy}
                            onChange={setBuiltInPick}
                          />
                        </div>
                      )}
                      {problem && <p className="chrome-clinic-problem">{problem}</p>}
                    </>
                  ) : (
                    <p className="chrome-clinic-about chrome-clinic-about--none">
                      Wybierz pozycję z listy.
                    </p>
                  )}
                  {pending && <p className="chrome-clinic-pending">{pending}</p>}
                  <div className="clinic-footer">
                    <span className="clinic-cash">Gotówka: {formatEd(offer.eddies)}</span>
                    <button
                      type="button"
                      className="small-button"
                      disabled={
                        busy ||
                        !selected ||
                        !billed?.ok ||
                        short ||
                        chipSkillMissing ||
                        builtInMissing
                      }
                      title={
                        short
                          ? 'Za mało eurodolców — Medyk nie operuje na kredyt'
                          : chipSkillMissing
                            ? 'Najpierw wybierz Umiejętność czipu — wybór jest przed zapłatą'
                            : builtInMissing
                              ? 'Najpierw wybierz, co Medyk wbuduje w rękę — wybór jest przed zapłatą'
                              : offer.approval
                                ? 'Zamówienie pójdzie kartą czatu — Medyk zatwierdza „Operuję”'
                                : selected?.service === 'harvest' || selected?.service === 'clean'
                                  ? 'Test rzuca Medyk; porażka niszczy wszczep i nie zwraca pieniędzy'
                                  : selected?.dv !== null && selected !== null
                                    ? 'Płatne z góry; Test rzuca Medyk, porażka nie zwraca pieniędzy'
                                    : 'Płatne z góry'
                      }
                      onClick={() => void order()}
                    >
                      {offer.approval
                        ? 'Poproś Medyka'
                        : selected
                          ? ORDER_VERBS[selected.service]
                          : 'Zamów'}
                      {selected ? ` — ${formatEd(price)}` : ''}
                    </button>
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
