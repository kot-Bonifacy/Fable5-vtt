import { CYBERWARE_SURGEON_SKILL_MAX } from '@vtt/shared';
import { COMBAT_LOCKED_HINT } from '../../../stores/combatStore.js';
import { formatEd } from '../../exchange/items.js';
import type { ChromeInstall } from './chrome-install.js';
import { cannotAfford, type EntryDeal } from './entry-deal.js';

/** Montaż z Kompendium — tylko MG: kto operuje, „Zainstaluj” i „Znaleziony — montaż”. */
export function ChromeInstallButtons({ deal, chrome }: { deal: EntryDeal; chrome: ChromeInstall }) {
  const { inCombat, price } = deal;
  const { foundInGear, fittingPaid, fitting, install } = chrome;
  const short = cannotAfford(deal, price);
  const fittingShort = cannotAfford(deal, fitting);
  return (
    <>
      {chrome.surgery.dv === null ? null : (
        <SurgeonPicker {...chrome.surgery} dv={chrome.surgery.dv} />
      )}
      <button
        type="button"
        className="small-button"
        title={
          inCombat
            ? COMBAT_LOCKED_HINT
            : price === null
              ? 'Ten wpis nie ma ceny — uzupełnij ją w kompendium.'
              : (short ??
                `Wszczep ${formatEd(price)} — koszt operacji jest wliczony w cenę (s. 111).`)
        }
        disabled={price === null || inCombat || short !== null}
        onClick={() => void install('full')}
      >
        Zainstaluj{price === null ? '' : ` — ${formatEd(price)}`}
      </button>
      {/* „Montaż znalezionej cyborgizacji" (s. 375): chrome pulled off
          a corpse costs the ripperdoc's time and nothing else. Od etapu
          48c znaleziony wszczep musi leżeć w Wyposażeniu postaci. */}
      <button
        type="button"
        className="small-button"
        title={
          inCombat
            ? COMBAT_LOCKED_HINT
            : !foundInGear
              ? 'Znaleziony wszczep musi leżeć w Wyposażeniu postaci (łup, wymiana albo od MG).'
              : (fittingShort ??
                (fittingPaid
                  ? 'Wszczep leży w Wyposażeniu z opłaconym montażem — bez dopłaty, a wiersz schodzi z plecaka.'
                  : 'Wszczep leży w Wyposażeniu — płacisz tylko za montaż (s. 375), a wiersz schodzi z plecaka.'))
        }
        disabled={!foundInGear || inCombat || fittingShort !== null}
        onClick={() => void install('installOnly')}
      >
        {fittingPaid
          ? 'Z Wyposażenia — montaż opłacony'
          : `Znaleziony — montaż ${formatEd(fitting)}`}
      </button>
    </>
  );
}

/**
 * Test montażu (s. 226). Ripperdoc MG jest osobną pozycją, a nie kartą
 * postaci: przy stole to zdanie w opisie MG, więc jedyne, czego potrzebuje,
 * to liczba, którą doda do kości.
 */
function SurgeonPicker({
  dv,
  surgeons,
  surgeonId,
  pickSurgeon,
  ripperdocSkill,
  setRipperdocSkill,
}: ChromeInstall['surgery'] & { dv: number }) {
  return (
    <>
      <select
        value={surgeonId}
        title={`Kto operuje. Bez wyboru montaż wchodzi bez Testu — PT ${dv} (s. 226).`}
        onChange={(event) => pickSurgeon(event.target.value)}
      >
        <option value="">Bez Testu montażu</option>
        <option value="gm">Ripperdoc MG — PT {dv}</option>
        {surgeons.map(({ character, surgery, isPatient }) =>
          isPatient ? (
            <option
              key={character.id}
              value={character.id}
              disabled
              title="Poza galerią potrzebny jest ktoś drugi (s. 226)."
            >
              {character.name} — to pacjent
            </option>
          ) : (
            <option key={character.id} value={character.id}>
              {character.name} — Chirurgia {surgery}
            </option>
          ),
        )}
      </select>
      {surgeonId === 'gm' ? (
        <input
          type="number"
          className="compendium-surgeon-skill"
          min={0}
          max={CYBERWARE_SURGEON_SKILL_MAX}
          value={ripperdocSkill}
          title="TECHNIKA + Chirurgia ripperdoca — serwer dorzuci do tego 1k10."
          onChange={(event) =>
            setRipperdocSkill(
              Math.max(0, Math.min(CYBERWARE_SURGEON_SKILL_MAX, Number(event.target.value) || 0)),
            )
          }
        />
      ) : null}
    </>
  );
}
