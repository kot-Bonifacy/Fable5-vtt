import type { CompendiumCategory, CompendiumEntry } from '@vtt/shared';
import {
  CPRED_MARTIAL_ARTS_ENTRY_ID,
  cpredChromeLabourPrice,
  cpredHasHoodedArmor,
  cpredHoodedArmorSpareText,
  cpredIsBareHandsEntry,
  cyberwareSpotLabel,
} from '@vtt/shared';
import { ChromeFitLine, useChromeFit } from '../ChromeFit.js';
import { useAmmoChoice } from './card/ammo-choice.js';
import { usePurchase } from './card/BuyButton.js';
import { CardHead } from './card/CardHead.js';
import { useChromeInstall } from './card/chrome-install.js';
import { useEntryDeal, type EntryDeal } from './card/entry-deal.js';
import { OffSheetSale } from './card/OffSheetSale.js';
import { SheetSale } from './card/SheetSale.js';
import { CompendiumEntryInfo } from './EntryInfo.js';

/** Kategorie, które nie lądują na karcie z zakupu: `OffSheetSale` albo nic. */
const NOT_FOR_SHEET: ReadonlySet<CompendiumCategory> = new Set([
  'criticalInjury',
  'netDefense',
  'vehicle',
  'vehicleUpgrade',
  'animal',
]);

/**
 * Karta wpisu: opis i to, co można z nim zrobić. Wybory (chirurg, kaliber,
 * Umiejętność czipu, uzbrojone „Kup mimo to”) żyją w hakach tutaj, a nie
 * w przyciskach — karta zostaje tym samym komponentem, gdy odsyłacz podmienia
 * wpis, i nie gubi ich przy przejściu przez wpis innego rodzaju.
 */
export function EntryCard({
  entry,
  isGm,
  onBack,
}: {
  entry: CompendiumEntry;
  isGm: boolean;
  onBack: () => void;
}) {
  const deal = useEntryDeal(entry, isGm);
  const ammo = useAmmoChoice(deal);
  const chrome = useChromeInstall(deal);
  const fit = useChromeFit(deal.target)(entry);
  const purchase = usePurchase(deal, ammo, fit);
  // 23.10.2026 (zasada domowa MG): kule, śrut i strzały się nie kończą —
  // nabój wybiera się na wierszu broni, nie kupuje.
  const endlessAmmo = entry.category === 'ammo' && ammo.calibres.length === 0;
  // Etap 47b: gołe ręce ma każda karta z urzędu — nie ma czego kupić.
  const bareHands = cpredIsBareHandsEntry(entry.id);
  const hasTargets = deal.targets.length > 0;

  return (
    <div className="compendium-card">
      <CardHead entry={entry} isGm={isGm} onBack={onBack} />
      <CompendiumEntryInfo entry={entry} isGm={isGm} />
      <SpotMismatch deal={deal} />
      <OffSheetSale deal={deal} />
      {bareHands ? (
        <p className="compendium-note">
          Każda postać ma to na liście broni z urzędu
          {entry.id === CPRED_MARTIAL_ARTS_ENTRY_ID ? ' — od Umiejętności Sztuki walki 1' : ''}.
        </p>
      ) : null}
      {endlessAmmo ? (
        <p className="compendium-note">
          Ta amunicja się nie kończy — rodzaj naboju wybierasz na wierszu broni w karcie postaci.
        </p>
      ) : null}
      {/* Etap 78b: czy chrom pasuje do wybranej postaci — przed zapłatą. */}
      {fit && deal.targetName ? (
        <ChromeFitLine fit={fit} characterName={deal.targetName} armed={purchase.armed} />
      ) : null}
      {hasTargets && !endlessAmmo && !bareHands && !NOT_FOR_SHEET.has(entry.category) ? (
        <SheetSale deal={deal} ammo={ammo} chrome={chrome} purchase={purchase} />
      ) : null}
      {entry.category === 'armor' && cpredHasHoodedArmor(deal.sheet?.armor ?? [], entry.id) ? (
        <p className="compendium-note" role="status">
          {deal.targetName}: {cpredHoodedArmorSpareText(entry.name)}
        </p>
      ) : null}
      {!isGm && chrome.chrome && !chrome.playerChip && hasTargets ? (
        <p className="compendium-note">
          Wszczepia Medyk z Chirurgią — podejdź do jego figury.
          {chrome.chrome.install && cpredChromeLabourPrice(chrome.chrome.install) > 0
            ? ` Operacja${chrome.surgery.dv !== null ? ` (PT ${chrome.surgery.dv})` : ''} jest w cenie, tak samo jak z półki Medyka.`
            : ''}
        </p>
      ) : null}
    </div>
  );
}

/** Montaż z „+” na sylwetce, ale otwarty wpis w to miejsce nie pasuje. */
function SpotMismatch({ deal: { entry, isGm, installTarget, spotTarget } }: { deal: EntryDeal }) {
  if (spotTarget || !installTarget || entry.category !== 'cyberware') return null;
  const spot = cyberwareSpotLabel(installTarget.spot);
  return (
    <p className="compendium-note">
      {isGm
        ? `Ten wpis nie pasuje do miejsca „${spot}” — wejdzie bez wskazanego miejsca.`
        : `Ten wpis nie pasuje do miejsca „${spot}” — kupisz go do Wyposażenia.`}
    </p>
  );
}
