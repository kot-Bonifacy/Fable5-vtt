import { CPRED_AMMO_PACKS_MAX, CPRED_CHROME_BLOCK_MESSAGES } from '@vtt/shared';
import {
  addCompendiumItemToCharacter,
  addFoundCyberwareToCharacter,
  showItemNote,
} from '../../../compendium-items.js';
import { CHIP_IN_COMBAT_HINT } from '../../../stores/combatStore.js';
import { BuiltInPicker } from '../../BuiltInPicker.js';
import { ChipSkillPicker } from '../../ChipSkillPicker.js';
import { useResolvedWeapon } from '../resolved-weapon.js';
import type { AmmoChoice } from './ammo-choice.js';
import { BuyButton, type Purchase } from './BuyButton.js';
import { BuyerPicker } from './BuyerPicker.js';
import type { ChromeInstall } from './chrome-install.js';
import { ChromeInstallButtons } from './ChromeInstallButtons.js';
import type { EntryDeal } from './entry-deal.js';

const NOTHING_TO_BUILD_IN = {
  deck: 'NO_DECK_TO_BUILD_IN',
  melee: 'NO_MELEE_TO_BUILD_IN',
  ranged: 'NO_RANGED_TO_BUILD_IN',
} as const;

/**
 * Rząd zakupu rzeczy, która ląduje na karcie. Od etapu 46c amunicja to pudełko
 * w wyposażeniu — kupuje się ją i dodaje z kalibrem, jak każdą rzecz na kartę
 * (od 23.10 tylko granaty i rakiety). Od 48b tak samo Program: ląduje
 * w Wyposażeniu, do deku wkłada się go na karcie.
 */
export function SheetSale({
  deal,
  ammo,
  chrome,
  purchase,
}: {
  deal: EntryDeal;
  ammo: AmmoChoice;
  chrome: ChromeInstall;
  purchase: Purchase;
}) {
  const { isGm, target, spotTarget } = deal;
  return (
    <div className="compendium-assign">
      <BuyerPicker
        deal={deal}
        locked={spotTarget !== null}
        title={spotTarget ? 'Montaż z „+” na karcie tej postaci' : undefined}
      />
      {isGm && chrome.chrome ? <ChromeInstallButtons deal={deal} chrome={chrome} /> : null}
      {ammo.calibres.length > 0 ? <AmmoPicker {...ammo} /> : null}
      {!deal.catalogClosed ? (
        <BuyButton deal={deal} purchase={purchase} />
      ) : chrome.chrome ? (
        <span
          className="compendium-note"
          title="MG ustawił „Zakupy z katalogu: tylko u handlarzy” — chrom kupisz na półce Medyka z Chirurgią, z operacją w cenie."
        >
          Kupisz u Medyka
        </span>
      ) : (
        <span
          className="compendium-note"
          title="MG ustawił „Zakupy z katalogu: tylko u handlarzy” — podejdź do handlarza albo otwórz sklep z doku w rogu mapy."
        >
          Kupisz u handlarza
        </span>
      )}
      {target ? <ChromeChoices isGm={isGm} chrome={chrome} /> : null}
      {chrome.playerChip && chrome.foundInGear ? (
        <PlugChipButton inCombat={deal.inCombat} chrome={chrome} />
      ) : null}
      {isGm ? <FreeButtons deal={deal} ammo={ammo} /> : null}
    </div>
  );
}

function AmmoPicker({ calibres, calibre, setCalibre, packs, setPacks, packSize }: AmmoChoice) {
  return (
    <>
      <select
        value={calibre?.weaponTypeId ?? ''}
        title="Kaliber — do jakiej broni ta amunicja. Pudełko pasuje do każdej broni tej rodziny."
        aria-label="Kaliber"
        onChange={(event) => setCalibre(event.target.value)}
      >
        {calibres.map((option) => (
          <option key={option.weaponTypeId} value={option.weaponTypeId}>
            {option.calibre} — {option.typeNames.join(', ')}
          </option>
        ))}
      </select>
      <input
        type="number"
        className="compendium-ammo-packs"
        min={1}
        max={CPRED_AMMO_PACKS_MAX}
        value={packs}
        title={`Liczba paczek — paczka to ${packSize} szt. (s. 344).`}
        aria-label="Liczba paczek"
        onChange={(event) =>
          setPacks(Math.max(1, Math.min(CPRED_AMMO_PACKS_MAX, Number(event.target.value) || 1)))
        }
      />
      <span className="compendium-ammo-pack">× {packSize} szt.</span>
    </>
  );
}

/** Co trzeba rozstrzygnąć przed montażem: Umiejętność czipu, broń albo dek do ręki. */
function ChromeChoices({ isGm, chrome }: { isGm: boolean; chrome: ChromeInstall }) {
  const { chip, builtIn, playerChip, foundInGear } = chrome;
  return (
    <>
      {chip && (isGm || (playerChip && foundInGear)) ? (
        <ChipSkillPicker
          choice={isGm ? { recorded: chip.inGear.recorded, blank: true } : chip.inGear}
          value={chip.skillId}
          onChange={chip.pick}
        />
      ) : null}
      {!builtIn ? null : builtIn.choice.options.length > 0 ? (
        <BuiltInPicker builtIn={builtIn.choice} value={builtIn.id} onChange={builtIn.pick} />
      ) : (
        <span className="compendium-note">
          {CPRED_CHROME_BLOCK_MESSAGES[NOTHING_TO_BUILD_IN[builtIn.choice.kind]]}
        </span>
      )}
    </>
  );
}

function PlugChipButton({ inCombat, chrome }: { inCombat: boolean; chrome: ChromeInstall }) {
  const skillMissing = chrome.chip !== null && chrome.chip.skillId === '';
  return (
    <button
      type="button"
      className="small-button"
      title={
        inCombat
          ? CHIP_IN_COMBAT_HINT
          : skillMissing
            ? 'Najpierw wybierz Umiejętność czipu — wybór jest przed zapłatą UC.'
            : 'Czip „Bez operacji” wkładasz sam — wiersz schodzi z Wyposażenia, bez opłaty i bez Testu.'
      }
      disabled={skillMissing}
      onClick={() => void chrome.install('installOnly')}
    >
      Włóż z Wyposażenia
    </button>
  );
}

/** MG daje rzecz bez opłaty; wszczep — do plecaka albo od razu w ciało. */
function FreeButtons({ deal, ammo }: { deal: EntryDeal; ammo: AmmoChoice }) {
  const { entry, target, bodySlot } = deal;
  const resolved = useResolvedWeapon(entry);
  const chrome = entry.category === 'cyberware';

  async function addToSheet() {
    if (!target) return;
    showItemNote(
      await addCompendiumItemToCharacter(target, entry, resolved, ammo.purchase, bodySlot),
    );
  }

  return (
    <>
      {chrome ? (
        <button
          type="button"
          className="small-button"
          title="Znaleziony wszczep do Wyposażenia — łup z ciała, nagroda w naturze. Wszczepia się go potem „Znaleziony — montaż” za samą robociznę."
          onClick={() => showItemNote(addFoundCyberwareToCharacter(target, entry))}
        >
          Do Wyposażenia
        </button>
      ) : null}
      <button
        type="button"
        className="small-button"
        title={
          chrome
            ? 'Bez opłaty — łup, nagroda za zlecenie. Wszczep wchodzi bez Testu montażu, ale z rzutem na Utratę Człowieczeństwa.'
            : 'Bez opłaty — łup, ekwipunek startowy, nagroda za zlecenie.'
        }
        onClick={() => void addToSheet()}
      >
        Dodaj za darmo
      </button>
    </>
  );
}
