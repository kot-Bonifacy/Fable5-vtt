import { forwardRef, useState } from 'react';
import {
  CYBERWARE_BODY_SLOT_LABELS,
  CYBERWARE_INSTALL_LABELS,
  CYBERWARE_TYPE_LABELS,
  CPRED_SANDEVISTAN_BONUS,
  CPRED_SANDEVISTAN_MOD,
  ROLE_GM,
  cpredSandevistanStatus,
  CPRED_STASH_EMPTY,
  CPRED_STASH_FITS,
  CPRED_STASH_LABELS,
  cpredChromeWeaponRowId,
  cpredCoatingOf,
  cpredDrawnWeapons,
  cpredStashCandidates,
  cpredStashKindOf,
  cpredStashes,
  isWeaponEntry,
  resolveWeapon,
  bodySlotsForRow,
  cpredChromeModOf,
  cpredChromeRequirementNote,
  cyberwarePlayerPlugsIn,
  cyberwarePlacedSlot,
  describeCpredChromeMod,
  isCyberwareBodySlot,
  type CpredCharacterData,
  type CpredCyberwareRow,
  type CyberwareBodySlot,
} from '@vtt/shared';
import { slotsWord } from '../compendium-chrome-ui.js';

import { useSurgeonNear } from '../chrome-reach.js';
import { useCyberwareRowInfo } from './CyberwareBody.js';
import { HudIcon } from './HudIcon.js';
import { ItemUpgrade } from './ItemUpgrade.js';
import { sendCyberwareAction, sendSandevistan, sendStash } from '../socket.js';
import { useCompendiumStore } from '../stores/compendiumStore.js';
import { useGameTimeStore } from '../stores/gameTimeStore.js';
import { useAuthStore } from '../stores/authStore.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { useChromeClinicStore } from '../stores/chromeClinicStore.js';
import { CHIP_IN_COMBAT_HINT, COMBAT_LOCKED_HINT, useCombatLocked } from '../stores/combatStore.js';

/**
 * Panel szczegółów klikniętego wszczepu (etap 76c) — jedyne miejsce edycji
 * cyborgizacji na karcie, zgodnie z zasadą z 27a („jedno pole, jeden edytor").
 *
 * Przejął wszystko, co dawała tabela sprzed 76c: miejsce na ciele (z `limb`,
 * przez `bodySlotsForRow`), czip Umiejętności, Ulepszanie, uwagi i usuwanie —
 * a doszedł opis z Kompendium, którego karta nie pokazywała nigdzie.
 */

type SaveData = (patch: Partial<CpredCharacterData>, fieldKey: string) => void;

interface Props {
  characterId: string;
  data: CpredCharacterData;
  row: CpredCyberwareRow | null;
  saveData: SaveData;
}

/** Karta w chwili kliknięcia — zapis z serwera mógł przyjść w międzyczasie. */
function latestRows(characterId: string, fallback: CpredCharacterData): CpredCyberwareRow[] {
  return (useCharacterStore.getState().characters[characterId]?.data ?? fallback).cyberware;
}

export const CyberwareDetails = forwardRef<HTMLElement, Props>(function CyberwareDetails(
  { characterId, data, row, saveData },
  ref,
) {
  if (!row) {
    return (
      <section ref={ref} className="cp-panel cw-details cw-details--empty">
        <EmptyHint empty={data.cyberware.length === 0} />
      </section>
    );
  }
  return (
    <section ref={ref} className="cp-panel cw-details" aria-label={`Szczegóły: ${row.name}`}>
      <DetailsBody
        key={row.id}
        characterId={characterId}
        data={data}
        row={row}
        saveData={saveData}
      />
    </section>
  );
});

function EmptyHint({ empty }: { empty: boolean }) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  if (!empty) return <p className="sheet-hint">Kliknij gniazdo, żeby zobaczyć wszczep.</p>;
  return (
    <p className="sheet-hint">
      {isGm
        ? 'Brak wszczepów. Kliknij „+” w oknie części ciała albo strefy — Kompendium pokaże, co tam pasuje, a serwer rzuci na Utratę Człowieczeństwa.'
        : 'Brak wszczepów. Kliknij „+” w oknie części ciała albo strefy — przy Medyku z Chirurgią otworzy się jego okno, a bez niego Kompendium, w którym kupisz chrom do Wyposażenia.'}
    </p>
  );
}

function DetailsBody({
  characterId,
  data,
  row,
  saveData,
}: {
  characterId: string;
  data: CpredCharacterData;
  row: CpredCyberwareRow;
  saveData: SaveData;
}) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const skills = useCharacterStore((s) => s.registry.skills);
  const locked = useCombatLocked();
  const info = useCyberwareRowInfo();
  const [confirming, setConfirming] = useState(false);
  // Etap 77c: gracz wyjmuje chrom u Medyka z Chirurgią obok — czip „Bez
  // operacji” sam, do Wyposażenia.
  const surgeon = useSurgeonNear(characterId);
  const plugsIn = cyberwarePlayerPlugsIn(row);

  const entry = info.entryOf(row);
  const mod = cpredChromeModOf(row, 'cyberware');
  const effect = mod ? describeCpredChromeMod(mod, info.skillName) : '';
  const requirement = mod ? cpredChromeRequirementNote(mod, data) : null;
  const description = entry?.description?.trim();
  const options = bodySlotsForRow(row);
  const placed = cyberwarePlacedSlot(row);

  function patchRow(next: (current: CpredCyberwareRow) => CpredCyberwareRow) {
    saveData(
      {
        cyberware: latestRows(characterId, data).map((other) =>
          other.id === row.id ? next(other) : other,
        ),
      },
      'cyberware',
    );
  }

  function updateSlot(bodySlot: CyberwareBodySlot | null) {
    // Puste znaczy „jeszcze nie wiadomo", więc pole musi z wiersza zniknąć,
    // a nie zostać w nim jako pusty napis.
    patchRow((current) => {
      const next = { ...current };
      if (bodySlot) next.bodySlot = bodySlot;
      else delete next.bodySlot;
      return next;
    });
  }

  const family = row.type ? CYBERWARE_TYPE_LABELS[row.type] : 'Bez rodziny';
  const facts = [
    family,
    row.install ? CYBERWARE_INSTALL_LABELS[row.install] : null,
    row.humanityLoss ? `UC −${row.humanityLoss}` : null,
  ].filter((part): part is string => part !== null);

  return (
    <>
      <div className="cw-details-head">
        <HudIcon name={info.iconOf(row)} className="cw-details-icon" />
        <div className="cw-details-title">
          <h4>{row.name || 'bez nazwy'}</h4>
          <span
            className="cw-details-facts"
            title="Rodzina · miejsce montażu · Człowieczeństwo, które zabrał przy montażu"
          >
            {facts.join(' · ')}
            {row.foundation ? ` · podstawa, ${row.slots ?? 0} ${slotsWord(row.slots ?? 0)}` : ''}
          </span>
        </div>
        {!isGm && plugsIn ? (
          <button
            type="button"
            className="small-button cw-details-remove"
            onClick={() =>
              void sendCyberwareAction({ characterId, action: 'remove', rowId: row.id })
            }
            title={
              locked
                ? CHIP_IN_COMBAT_HINT
                : 'Czip wychodzi z Gniazda do Wyposażenia — bez Medyka i bez opłaty'
            }
          >
            Wyjmij do Wyposażenia
          </button>
        ) : !isGm ? (
          surgeon ? (
            <button
              type="button"
              className="small-button cw-details-remove"
              onClick={() =>
                useChromeClinicStore
                  .getState()
                  .open(surgeon.id, { characterId, tab: 'remove', rowId: row.id })
              }
              title={`${surgeon.name} wyjmie to za robociznę — wszczep wróci do Wyposażenia`}
            >
              Wyjmij u Medyka…
            </button>
          ) : null
        ) : (
          /* Dwustopniowo, jak kosz przy wpisie wiedzy z 19b: usunięcie wszczepu
             podnosi sufit Człowieczeństwa i zostawia ślad na czacie. */
          <button
            type="button"
            className="small-button character-delete cw-details-remove"
            disabled={locked}
            onClick={() => {
              if (!confirming) {
                setConfirming(true);
                return;
              }
              setConfirming(false);
              void sendCyberwareAction({ characterId, action: 'remove', rowId: row.id });
            }}
            onBlur={() => setConfirming(false)}
            title={
              locked
                ? COMBAT_LOCKED_HINT
                : 'Usuń wszczep (maksymalne Człowieczeństwo wraca, utracone punkty nie)'
            }
          >
            {confirming ? 'Tak, usuń' : 'Usuń wszczep'}
          </button>
        )}
      </div>

      <div className="cw-details-grid">
        <label className="cw-details-field">
          <span className="cp-label">Miejsce na ciele</span>
          {options.length === 0 ? (
            <span className="cw-details-value">{family} — bez miejsca na sylwetce</span>
          ) : options.length === 1 ? (
            <span className="cw-details-value">{CYBERWARE_BODY_SLOT_LABELS[options[0]!]}</span>
          ) : (
            <select
              value={placed ?? ''}
              title="Gdzie na ciele siedzi ten wszczep — okno sylwetki bierze to stąd"
              onChange={(e) =>
                updateSlot(isCyberwareBodySlot(e.target.value) ? e.target.value : null)
              }
            >
              <option value="">— wybierz —</option>
              {options.map((slot) => (
                <option key={slot} value={slot}>
                  {CYBERWARE_BODY_SLOT_LABELS[slot]}
                </option>
              ))}
            </select>
          )}
        </label>

        <label className="cw-details-field">
          <span className="cp-label">Uwagi</span>
          <input
            type="text"
            maxLength={200}
            value={row.notes}
            onChange={(e) => patchRow((current) => ({ ...current, notes: e.target.value }))}
          />
        </label>
      </div>

      {effect || requirement || mod?.skillChip ? (
        <div className="cw-details-effect">
          {effect ? <span className="cyberware-effect">{effect}</span> : null}
          {requirement ? (
            <span
              className="cyberware-effect cyberware-effect--warn"
              title="Wymaganie z opisu wszczepu — VTT go nie egzekwuje, decyduje MG"
            >
              {requirement}
            </span>
          ) : null}
          {mod?.skillChip ? (
            <select
              className="cyberware-chip-skill"
              value={row.skillId ?? ''}
              // Etap 59a: gracz nazywa Umiejętność czipu raz, potem tylko MG.
              disabled={!(isGm || row.skillId === undefined)}
              title={
                isGm || row.skillId === undefined
                  ? 'Którą Umiejętność niesie ten czip — wybierasz raz, potem zmienia ją MG'
                  : 'Czip ma już Umiejętność — zmienia ją MG'
              }
              onChange={(e) =>
                patchRow(
                  (current) =>
                    ({ ...current, skillId: e.target.value || undefined }) as CpredCyberwareRow,
                )
              }
              aria-label={`Umiejętność czipu: ${row.name}`}
            >
              <option value="">— wybierz Umiejętność —</option>
              {skills.map((skill) => (
                <option key={skill.id} value={skill.id}>
                  {skill.name}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      ) : null}

      {mod?.id === CPRED_SANDEVISTAN_MOD ? (
        <SandevistanControl characterId={characterId} data={data} isGm={isGm} />
      ) : null}

      {cpredStashKindOf(row) ? (
        <StashControl characterId={characterId} data={data} row={row} />
      ) : null}

      {/* Etap 71d1: „Dodatkowe gniazdo” wszczepu bazowego (s. 148). */}
      <div className="cw-details-upgrade">
        <ItemUpgrade<CpredCyberwareRow>
          subject={{ kind: 'cyberware', row }}
          onStamp={(stamp) =>
            saveData({ cyberware: stamp(latestRows(characterId, data)) }, 'cyberware')
          }
        />
      </div>

      {entry?.requires ? (
        <p className="cw-details-requires">
          <span className="cp-label">Wymaga</span> {entry.requires}
        </p>
      ) : null}

      <p className={`cw-details-desc ${description ? '' : 'cw-details-desc--none'}`}>
        {description || 'Brak opisu w Kompendium.'}
      </p>
    </>
  );
}

/**
 * „Włącz” Sandevistana na karcie (etap 79f, G5; decyzja MG z 05.12: kafel
 * w „Akcjach” belki i guzik na karcie). Czy to Akcja, liczy serwer; MG może
 * też zdjąć stan („Zdejmij”), jak Stym.
 */
function SandevistanControl({
  characterId,
  data,
  isGm,
}: {
  characterId: string;
  data: CpredCharacterData;
  isGm: boolean;
}) {
  const minutes = useGameTimeStore((s) => s.minutes);
  const status = cpredSandevistanStatus(data, minutes);
  if (status.kind === 'none') return null;
  const text =
    status.kind === 'on'
      ? `Działa — +${CPRED_SANDEVISTAN_BONUS} do rzutów na Inicjatywę${
          status.expiresAtRound !== undefined ? ` do rundy ${status.expiresAtRound}` : ''
        }.`
      : status.kind === 'cooldown'
        ? `Odpoczywa — znów gotowy za ${Math.max(1, status.readyAtMinute - minutes)} min zegara świata.`
        : status.kind === 'emp'
          ? 'Wyłączony przez EMP — wróci, gdy zejdzie status EMP.'
          : 'Gotowy.';
  return (
    <div className="cw-details-effect cw-details-boost" data-testid="sandevistan-control">
      <span className="cyberware-effect">{text}</span>
      {status.kind === 'ready' ? (
        <button
          type="button"
          className="small-button"
          onClick={() => void sendSandevistan({ characterId })}
          title={`Poza walką i przed własnym rzutem Inicjatywy bez Akcji — +${CPRED_SANDEVISTAN_BONUS} wejdzie do rzutu; po rzucie za Akcję w swojej turze`}
        >
          Włącz
        </button>
      ) : null}
      {isGm && data.sandevistan !== null ? (
        <button
          type="button"
          className="small-button"
          onClick={() => void sendSandevistan({ characterId, action: 'reset' })}
          title="Zdejmij stan Sandevistana z karty — gotowy od razu"
        >
          Zdejmij
        </button>
      ) : null}
    </div>
  );
}

/**
 * Schowek wszczepu (etap 79h2, G13): Kieszeń podskórna, Ukryta kabura, schowek
 * Wampirków. Co w nim siedzi, „Wyjmij”, a pusty — wybór rzeczy i „Schowaj”;
 * przy Wampirkach „Wstrzyknij” bez Akcji. Akcję w walce i pasowanie liczy serwer.
 */
function StashControl({
  characterId,
  data,
  row,
}: {
  characterId: string;
  data: CpredCharacterData;
  row: CpredCyberwareRow;
}) {
  const entries = useCompendiumStore((s) => s.entries);
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const view = cpredStashes(data).find((entry) => entry.rowId === row.id);
  if (!view) return null;
  const types = new Map(Object.entries(weaponTypeById));
  const candidates = cpredStashCandidates(data, view.kind, (weapon) => {
    const entry = weapon.compendiumId ? entries[weapon.compendiumId] : undefined;
    return (
      entry !== undefined &&
      isWeaponEntry(entry) &&
      resolveWeapon(entry, { weaponTypeById: types }).concealable === true
    );
  });
  const nameOf = (ref: { list: 'gear' | 'weapons'; rowId: string }) =>
    (ref.list === 'gear' ? data.gear : data.weapons).find((item) => item.id === ref.rowId)?.name ??
    '—';
  const chosen = candidates.find((ref) => `${ref.list}:${ref.rowId}` === pick) ?? candidates[0];
  const content = view.content;
  const inHands =
    content?.list === 'weapons' &&
    cpredDrawnWeapons(data).some((weapon) => weapon.id === content.row.id);
  const coated =
    view.kind === 'fangs' ? cpredCoatingOf(data, cpredChromeWeaponRowId(row.id)) : null;

  async function run(action: 'put' | 'take' | 'inject') {
    setBusy(true);
    await sendStash({
      characterId,
      stashRowId: row.id,
      action,
      ...(action === 'put' && chosen ? { item: chosen } : {}),
    });
    setBusy(false);
  }

  return (
    <div className="cw-details-effect cw-details-stash" data-testid="stash-control">
      <span className="cyberware-effect">
        {content
          ? `${CPRED_STASH_LABELS[view.kind]}: ${content.row.name}${inHands ? ' (teraz w rękach)' : ''} — przeszukanie tego nie znajdzie.`
          : `${CPRED_STASH_LABELS[view.kind]} ${CPRED_STASH_EMPTY[view.kind]} — mieści: ${CPRED_STASH_FITS[view.kind]}.`}
        {coated ? ` Kły zatrute: ${coated.toxin.name}.` : ''}
      </span>
      {content ? (
        <>
          {view.kind === 'fangs' ? (
            <button
              type="button"
              className="small-button"
              disabled={busy}
              onClick={() => void run('inject')}
              title="Bez Akcji (s. 362) — fiolka się zużywa, kły są zatrute przez 30 minut"
            >
              Wstrzyknij
            </button>
          ) : null}
          <button
            type="button"
            className="small-button"
            disabled={busy}
            onClick={() => void run('take')}
            title="Do zwykłego Wyposażenia — w walce za Akcję"
          >
            Wyjmij
          </button>
        </>
      ) : candidates.length > 0 ? (
        <>
          <select
            aria-label="Co schować"
            value={chosen ? `${chosen.list}:${chosen.rowId}` : ''}
            disabled={busy}
            onChange={(event) => setPick(event.target.value)}
          >
            {candidates.map((ref) => (
              <option key={`${ref.list}:${ref.rowId}`} value={`${ref.list}:${ref.rowId}`}>
                {nameOf(ref)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="small-button"
            disabled={busy || !chosen}
            onClick={() => void run('put')}
            title="Jedna sztuka do schowka — w walce za Akcję"
          >
            Schowaj
          </button>
        </>
      ) : null}
    </div>
  );
}
