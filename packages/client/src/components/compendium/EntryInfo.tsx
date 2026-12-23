import type { CompendiumEntry } from '@vtt/shared';
import {
  SHOP_TIERS,
  SHOP_TIER_LABELS,
  formatCost,
  shopTierVerdict,
  type ShopTierContext,
} from '@vtt/shared';
import { noteAck } from '../../notices.js';
import { economyErrorText, setShopEntryTier } from '../../socket.js';
import { ItemIcon, useEntryIcon } from '../ItemIcons.js';
import { VehicleArt } from '../VehicleArt.js';
import { useResolvedWeapon } from './resolved-weapon.js';
import { useShopTierContext } from './shop-tier.js';
import { AmmoStats } from './stats/ammo.js';
import { ArmorStats } from './stats/armor.js';
import { ChemStats } from './stats/chems.js';
import { CriticalInjuryStats } from './stats/critical-injury.js';
import { CyberwareStats } from './stats/cyberware.js';
import { NetDefenseStats, ProgramStats } from './stats/net.js';
import { Stat } from './stats/Stat.js';
import { VehicleOwnersLine, VehicleStats, VehicleUpgradeStats } from './stats/vehicle.js';
import { WeaponRangeTable, WeaponStats } from './stats/weapon.js';

/**
 * Treść karty wpisu bez przycisków (zakup, montaż, edycja): nazwa, statystyki,
 * cena i dostępność, zasięgi, opis. Czyta ją karta kompendium i dymek
 * przedmiotu w oknie sklepu (25.11.2026, MG: „tak jak w kompendium”).
 * `tierChoice: false` chowa wybór poziomu sklepu MG — to ustawienie kampanii,
 * nie opis rzeczy.
 */
export function CompendiumEntryInfo({
  entry,
  isGm,
  tierChoice = true,
}: {
  entry: CompendiumEntry;
  isGm: boolean;
  tierChoice?: boolean;
}) {
  const cardIcon = useEntryIcon()(entry);
  const rangeDv = useResolvedWeapon(entry)?.rangeDv;
  const tierContext = useShopTierContext();
  const { tier, reason } = shopTierVerdict(entry, tierContext);

  return (
    <>
      <h3 className="compendium-card-name">
        {cardIcon ? <ItemIcon icon={cardIcon} /> : null}
        {entry.name}
      </h3>
      {entry.nameOriginal && entry.nameOriginal !== entry.name ? (
        <p className="compendium-card-original">{entry.nameOriginal}</p>
      ) : null}
      {/* 06.11 (MG): model auta widać w całości, zanim padnie „Kup”. */}
      {entry.category === 'vehicle' && entry.art ? (
        <div className="compendium-vehicle-hero">
          <VehicleArt url={entry.art} size="hero" />
          <VehicleOwnersLine entryId={entry.id} />
        </div>
      ) : null}

      <dl className="compendium-stats">
        <KindStats entry={entry} />
        {entry.category === 'criticalInjury' ? null : (
          <>
            <Stat label="Cena" value={formatCost(entry)} />
            {/* Skąd poziom — widoczne, nie w dymku (naprawa 3b): „dlaczego ten
                karabin jest zablokowany" pada przy stole, a nie przy myszce. */}
            <Stat
              label="Dostępność"
              value={`${tier} — ${SHOP_TIER_LABELS[tier]} (${reason})`}
              hint="Poziom mówi, jak legalna jest rzecz: typ broni, OB, rodzina wszczepu, klasa programu; cena go tylko podnosi. MG odblokowuje kolejne w miarę kampanii."
            />
          </>
        )}
      </dl>
      {isGm && tierChoice && entry.category !== 'criticalInjury' ? (
        <ShopEntryTierChoice entry={entry} tierContext={tierContext} />
      ) : null}

      {rangeDv ? <WeaponRangeTable rangeDv={rangeDv} /> : null}

      {entry.description ? <p className="compendium-card-text">{entry.description}</p> : null}
      {entry.descriptionOriginal ? (
        <details className="compendium-original">
          <summary>Oryginał (EN)</summary>
          <p>{entry.descriptionOriginal}</p>
        </details>
      ) : null}
      {entry.category === 'weapon' && entry.features?.length ? (
        <ul className="compendium-features">
          {entry.features.map((feature) => (
            <li key={feature}>{feature}</li>
          ))}
        </ul>
      ) : null}

      {entry.incomplete ? (
        <p className="compendium-warning">
          Dane niepełne — w darmowych materiałach nie ma wszystkich wartości. Uzupełnij je własnym
          wpisem albo z podręcznika.
        </p>
      ) : null}
      {entry.source ? <p className="compendium-source">Źródło: {entry.source}</p> : null}
    </>
  );
}

/** Statystyki rodzaju wpisu; nowa kategoria bez wiersza tutaj nie skompiluje się. */
function KindStats({ entry }: { entry: CompendiumEntry }) {
  const resolved = useResolvedWeapon(entry);
  switch (entry.category) {
    case 'weapon':
      return resolved ? <WeaponStats entry={entry} resolved={resolved} /> : null;
    case 'ammo':
      return <AmmoStats entry={entry} />;
    case 'armor':
      return <ArmorStats entry={entry} />;
    case 'program':
      return <ProgramStats entry={entry} />;
    case 'netDefense':
      return <NetDefenseStats entry={entry} />;
    case 'criticalInjury':
      return <CriticalInjuryStats entry={entry} />;
    case 'cyberware':
      return <CyberwareStats entry={entry} />;
    case 'gear':
      return <ChemStats entry={entry} />;
    case 'vehicle':
      return <VehicleStats entry={entry} />;
    case 'vehicleUpgrade':
      return <VehicleUpgradeStats entry={entry} />;
    case 'attachment':
    case 'animal':
      return null;
  }
}

/**
 * The GM moves one entry for this campaign (naprawa 3b) — the only way to change
 * where an imported row sits, since the files are never written from the UI.
 * „Automatycznie" names the rung the data would give, so going back is not a
 * leap in the dark.
 */
function ShopEntryTierChoice({
  entry,
  tierContext,
}: {
  entry: CompendiumEntry;
  tierContext: ShopTierContext;
}) {
  const chosen = tierContext.overrides?.[entry.id];
  const automatic = shopTierVerdict(entry, { ...tierContext, overrides: {} });

  async function choose(value: string) {
    const ack = await setShopEntryTier(entry.id, value === '' ? null : Number(value));
    noteAck('exchange', ack, economyErrorText);
  }

  return (
    <label className="compendium-tier-choice">
      <span>Poziom w tej kampanii</span>
      <select value={chosen ?? ''} onChange={(event) => void choose(event.target.value)}>
        <option value="">
          Automatycznie — {automatic.tier} {SHOP_TIER_LABELS[automatic.tier]}
        </option>
        {SHOP_TIERS.map((tier) => (
          <option key={tier} value={tier}>
            {tier} — {SHOP_TIER_LABELS[tier]}
          </option>
        ))}
      </select>
    </label>
  );
}
