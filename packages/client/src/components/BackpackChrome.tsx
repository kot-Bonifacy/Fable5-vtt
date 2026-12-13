import { useMemo, useState } from 'react';
import { ROLE_GM, type CpredCharacterData, type CpredGearRow, type TokenView } from '@vtt/shared';
import {
  backpackChromeItems,
  classifyBackpackChromeRow,
  type BackpackChromeItem,
} from '../chrome-backpack-ui.js';
import { chromeBackpackItemId, chromeCleanItemId } from '../chrome-clinic-ui.js';
import { useSurgeonNear } from '../chrome-reach.js';
import { notifyInfo } from '../notices.js';
import { sendCyberwareAction } from '../socket.js';
import { useAuthStore } from '../stores/authStore.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { useChromeClinicStore } from '../stores/chromeClinicStore.js';
import { CHIP_IN_COMBAT_HINT, useCombatLocked } from '../stores/combatStore.js';
import { useCompendiumStore } from '../stores/compendiumStore.js';
import { ChipSkillPicker } from './ChipSkillPicker.js';
import { formatEd } from './exchange/items.js';
import { HudIcon } from './HudIcon.js';

/**
 * Obsługa chromu i czipów leżących w plecaku z poziomu karty postaci (etap 84d):
 *  - `BackpackChromeRowControls` — akcje pod wierszem w „Ekwipunek → Plecak”
 *    (czipy z `Włóż do Gniazda`, czysty wszczep z `Wszczep u Medyka…`, brudny
 *    chrom z `Oczyść u Medyka…`, a u MG bez Medyka — `W Kompendium →`);
 *  - `ChromeBackpackBar` — pasek „W plecaku (czeka na montaż)” nad sylwetką na
 *    zakładce „Cyborgizacje”, zbierający te same pozycje i akcje w jednym miejscu.
 */

function revealInCompendium(characterId: string, entryId: string): void {
  const store = useCompendiumStore.getState();
  store.setBuyTarget(characterId);
  store.reveal(entryId);
}

function openClinicForItem(
  surgeon: TokenView,
  characterId: string,
  item: BackpackChromeItem,
): void {
  if (item.kind === 'dirty') {
    useChromeClinicStore.getState().open(surgeon.id, {
      characterId,
      tab: 'clean',
      itemId: chromeCleanItemId(item.row.id),
    });
    return;
  }
  useChromeClinicStore.getState().open(surgeon.id, {
    characterId,
    tab: 'backpack',
    itemId: chromeBackpackItemId(item.entry.id, item.fittingPaid),
  });
}

function ChipInsertControls({
  characterId,
  item,
  isGm,
  inCombat,
  showRecordedSkill,
}: {
  characterId: string;
  item: BackpackChromeItem;
  isGm: boolean;
  inCombat: boolean;
  /** W tabeli Plecaka wiersz nie pokazuje nagranej Umiejętności obok nazwy — pokazujemy ją tutaj. */
  showRecordedSkill: boolean;
}) {
  const skills = useCharacterStore((s) => s.registry.skills);
  const [pickedSkill, setPickedSkill] = useState('');
  const [busy, setBusy] = useState(false);

  const effectiveSkillId = item.recordedSkillId ?? pickedSkill;
  const recordedName = item.recordedSkillId
    ? (skills.find((skill) => skill.id === item.recordedSkillId)?.name ?? item.recordedSkillId)
    : null;
  const playerBlocked = !isGm && item.chipRefusal !== null;
  const skillMissing = item.skillChip && !isGm && effectiveSkillId === '';
  const disabled = busy || playerBlocked || skillMissing;

  const buttonTitle = playerBlocked
    ? (item.chipBlockTitle ?? 'Brak wolnego Gniazda czipów.')
    : skillMissing
      ? 'Najpierw wybierz Umiejętność czipu — wybór jest przed zapłatą UC.'
      : !isGm && inCombat
        ? CHIP_IN_COMBAT_HINT
        : isGm && item.chipBlockTitle
          ? `Uwaga: ${item.chipBlockTitle} (MG może włożyć mimo to)`
          : 'Czip „Bez operacji” wkładasz sam — wiersz schodzi z Wyposażenia, bez opłaty i bez Testu.';

  async function plugIn() {
    if (disabled) return;
    setBusy(true);
    const refusal = await sendCyberwareAction({
      characterId,
      action: 'install',
      entryId: item.entry.id,
      payment: 'installOnly',
      ...(effectiveSkillId ? { skillId: effectiveSkillId } : {}),
    });
    setBusy(false);
    if (!refusal) {
      setPickedSkill('');
      notifyInfo(
        `Wkładasz „${item.entry.name}” z Wyposażenia. Rzut na Utratę Człowieczeństwa idzie na czat.`,
        { topic: 'character' },
      );
    }
  }

  return (
    <span className="cp-chrome-chip-actions">
      {showRecordedSkill && recordedName ? (
        <span className="cp-chrome-recorded-skill">Nagrana: {recordedName}</span>
      ) : null}
      {item.skillChip && !item.recordedSkillId ? (
        <ChipSkillPicker
          choice={{ recorded: [], blank: true }}
          value={pickedSkill}
          disabled={busy}
          onChange={setPickedSkill}
        />
      ) : null}
      <button
        type="button"
        className="small-button"
        disabled={disabled}
        title={buttonTitle}
        onClick={() => void plugIn()}
      >
        Włóż do Gniazda
      </button>
      {playerBlocked && item.chipBlockShort ? (
        <span className="cp-chrome-block-note" title={item.chipBlockTitle ?? undefined}>
          {item.chipBlockShort}
        </span>
      ) : null}
    </span>
  );
}

function MedtechOrGmAction({
  characterId,
  item,
  surgeon,
  isGm,
  showFarHint,
}: {
  characterId: string;
  item: BackpackChromeItem;
  surgeon: TokenView | null;
  isGm: boolean;
  showFarHint: boolean;
}) {
  if (surgeon) {
    const label = item.kind === 'dirty' ? 'Oczyść u Medyka…' : 'Wszczep u Medyka…';
    const price = formatEd(item.labourPrice);
    const title =
      item.kind === 'dirty'
        ? `${surgeon.name} oczyści ten wszczep za ${price} — późniejszy montaż jest w tej cenie`
        : item.fittingPaid
          ? `${surgeon.name} wszczepi to bez dopłaty — montaż już opłacony`
          : `${surgeon.name} wszczepi to za ${price} robocizny`;
    return (
      <button
        type="button"
        className="small-button"
        title={title}
        onClick={() => openClinicForItem(surgeon, characterId, item)}
      >
        {label}
      </button>
    );
  }
  if (isGm) {
    return (
      <button
        type="button"
        className="small-button"
        title="Otwórz wpis w Kompendium z wybraną tą postacią"
        onClick={() => revealInCompendium(characterId, item.entry.id)}
      >
        W Kompendium →
      </button>
    );
  }
  if (showFarHint) {
    return <span className="cp-chrome-pack-hint">Podejdź do Medyka z Chirurgią</span>;
  }
  return null;
}

/**
 * Kontrolki w `below` wiersza tabeli „Ekwipunek → Plecak” (etap 84d):
 *  - brudny chrom (`row.dirty`): komunikat + `Oczyść u Medyka…` przy Medyku obok (decyzja MG #15);
 *  - czip „Bez operacji”: `Włóż do Gniazda` (+ `ChipSkillPicker` dla pustego Czipu Umiejętności);
 *  - czysty wszczep: etykieta `Wszczep — czeka na montaż u Medyka` + `Wszczep u Medyka…`
 *    (a u MG bez Medyka obok — `W Kompendium →`, decyzja MG #14).
 */
export function BackpackChromeRowControls({
  characterId,
  row,
  data,
  surgeon,
}: {
  characterId: string;
  row: CpredGearRow;
  data: CpredCharacterData;
  surgeon: TokenView | null;
}) {
  const entries = useCompendiumStore((s) => s.entries);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const inCombat = useCombatLocked();

  const item = useMemo(() => classifyBackpackChromeRow(row, data, entries), [row, data, entries]);

  // Brudny wiersz bez wpisu w katalogu dalej pokazuje ostrzeżenie z etapu 80.
  if (!item) {
    if (!row.dirty) return null;
    return (
      <p className="cp-gear-dirty" data-testid="gear-dirty">
        <HudIcon name="knife" /> Brudny chrom — Medyk wszczepi go dopiero po Oczyszczeniu.
      </p>
    );
  }

  if (item.kind === 'dirty') {
    return (
      <div className="cp-gear-chrome-row cp-gear-chrome-row--dirty" data-testid="gear-dirty">
        <span className="cp-gear-dirty">
          <HudIcon name="knife" /> Brudny chrom — Medyk wszczepi go dopiero po Oczyszczeniu.
        </span>
        <MedtechOrGmAction
          characterId={characterId}
          item={item}
          surgeon={surgeon}
          isGm={isGm}
          showFarHint={false}
        />
      </div>
    );
  }

  if (item.kind === 'chip') {
    return (
      <div className="cp-gear-chrome-row" data-testid="gear-chrome-chip">
        <span className="cp-gear-chrome-tag">Czip</span>
        <ChipInsertControls
          characterId={characterId}
          item={item}
          isGm={isGm}
          inCombat={inCombat}
          showRecordedSkill
        />
      </div>
    );
  }

  return (
    <div className="cp-gear-chrome-row" data-testid="gear-chrome-implant">
      <span className="cp-gear-chrome-tag">
        Wszczep — czeka na montaż u Medyka
        {item.fittingPaid ? ' (opłacony)' : ` (${formatEd(item.labourPrice)})`}
      </span>
      <MedtechOrGmAction
        characterId={characterId}
        item={item}
        surgeon={surgeon}
        isGm={isGm}
        showFarHint={false}
      />
    </div>
  );
}

/**
 * Sekcja „W plecaku (czeka na montaż)” na zakładce „Cyborgizacje” (etap 84d,
 * decyzja MG #17: nad sylwetką, widoczna wyłącznie gdy w plecaku jest ≥ 1
 * wszczep lub czip).
 */
export function ChromeBackpackBar({
  characterId,
  data,
}: {
  characterId: string;
  data: CpredCharacterData;
}) {
  const entries = useCompendiumStore((s) => s.entries);
  const skills = useCharacterStore((s) => s.registry.skills);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const inCombat = useCombatLocked();
  const surgeon = useSurgeonNear(characterId);

  const items = useMemo(() => backpackChromeItems(data, entries), [data, entries]);
  if (items.length === 0) return null;

  const skillName = (id: string) => skills.find((skill) => skill.id === id)?.name ?? id;

  return (
    <section
      className="cp-panel cp-chrome-pack"
      aria-label="W plecaku (czeka na montaż)"
      data-testid="chrome-backpack"
    >
      <div className="cp-field cp-field--notch cp-chrome-pack-head">
        <span className="cp-label">W plecaku (czeka na montaż)</span>
      </div>
      <ul className="cp-chrome-pack-list">
        {items.map((item) => {
          const recordedName = item.recordedSkillId ? skillName(item.recordedSkillId) : null;
          return (
            <li
              key={item.row.id}
              className={`cp-chrome-pack-row ${item.kind === 'dirty' ? 'cp-chrome-pack-row--dirty' : ''}`}
            >
              <span className="cp-chrome-pack-info">
                <HudIcon name={item.icon} className="cp-chrome-pack-icon" />
                <span className="cp-chrome-pack-name">{item.row.name || item.entry.name}</span>
                {item.row.qty > 1 ? (
                  <span className="cp-chrome-pack-qty">×{item.row.qty}</span>
                ) : null}
                {recordedName ? (
                  <span className="cp-chrome-recorded-skill">({recordedName})</span>
                ) : null}
                {item.row.upgrade === 'humanity' ? (
                  <span
                    className="cp-chrome-pack-badge"
                    title="Ulepszenie Technika: Łagodniejsza cyborgizacja (UC −1k6)"
                  >
                    UC −1k6
                  </span>
                ) : null}
                {item.kind === 'implant' ? (
                  <span
                    className="cp-chrome-pack-badge"
                    title={
                      item.fittingPaid
                        ? 'Operacja była w cenie — Medyk wszczepi to bez dopłaty'
                        : 'Chrom znaleziony, wyjęty albo odkupiony — Medyk bierze robociznę (s. 375)'
                    }
                  >
                    {item.fittingPaid ? 'montaż opłacony' : `montaż ${formatEd(item.labourPrice)}`}
                  </span>
                ) : null}
                {item.kind === 'dirty' ? (
                  <span
                    className="cp-chrome-pack-badge cp-chrome-pack-badge--dirty"
                    title="Wycięty w terenie — wymaga Oczyszczenia u Medyka"
                  >
                    brudny
                  </span>
                ) : null}
              </span>
              <span className="cp-chrome-pack-actions">
                {item.kind === 'chip' ? (
                  <ChipInsertControls
                    characterId={characterId}
                    item={item}
                    isGm={isGm}
                    inCombat={inCombat}
                    showRecordedSkill={false}
                  />
                ) : (
                  <MedtechOrGmAction
                    characterId={characterId}
                    item={item}
                    surgeon={surgeon}
                    isGm={isGm}
                    showFarHint
                  />
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
