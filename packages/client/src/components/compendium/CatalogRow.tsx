import type { CompendiumCategory, CompendiumEntry } from '@vtt/shared';
import { SHOP_TIER_LABELS, shopTierOf, shopTierRefusalText } from '@vtt/shared';
import {
  COMPENDIUM_SHELF_LABELS,
  shelfOf,
  useCompendiumStore,
} from '../../stores/compendiumStore.js';
import { ChromeFitBadge } from '../ChromeFit.js';
import { ItemIcon } from '../ItemIcons.js';
import { VehicleArt, useModelOwners } from '../VehicleArt.js';
import type { CatalogList } from './catalog-list.js';
import { shortStats } from './short-stats.js';

const WITH_ICON: ReadonlySet<CompendiumCategory> = new Set([
  'weapon',
  'ammo',
  'armor',
  'attachment',
  'cyberware',
]);

export function CatalogRow({ entry, list }: { entry: CompendiumEntry; list: CatalogList }) {
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const shopTier = useCompendiumStore((s) => s.shopTier);
  const select = useCompendiumStore((s) => s.select);
  const { fitTarget } = list;
  const tier = shopTierOf(entry, list.tierContext);
  // Injuries are not merchandise, so the tier chip would be noise.
  const locked = entry.category !== 'criticalInjury' && tier > shopTier;
  return (
    <li>
      <button
        type="button"
        className={`compendium-row ${locked ? 'compendium-row--locked' : ''}`}
        onClick={() => select(entry.id)}
      >
        <span className="compendium-row-name">
          {WITH_ICON.has(entry.category) ? <ItemIcon icon={list.entryIcon(entry)} /> : null}
          {entry.category === 'vehicle' && entry.art ? (
            <VehicleArt url={entry.art} size="row" />
          ) : null}
          {entry.name}
          {entry.category === 'vehicle' ? <VehicleOwnedTag entryId={entry.id} /> : null}
          {list.category === null ? (
            <span className="compendium-tag">{COMPENDIUM_SHELF_LABELS[shelfOf(entry)]}</span>
          ) : null}
          {entry.custom ? <span className="compendium-tag">własny</span> : null}
          {entry.incomplete ? (
            <span className="compendium-tag compendium-tag--warn" title="Dane niepełne">
              ?
            </span>
          ) : null}
          {locked ? (
            <span
              className="compendium-tag compendium-tag--tier"
              title={shopTierRefusalText(tier, shopTier)}
            >
              {SHOP_TIER_LABELS[tier]}
            </span>
          ) : null}
          {/* Na prawym końcu pierwszej linii; symbol rysuje CSS
              (`::after`), więc tekst nazwy wiersza zostaje nazwą
              wpisu i znaczkami wpisu (etap 78b). */}
          {entry.category === 'cyberware' && fitTarget ? (
            <ChromeFitBadge
              entry={entry}
              fit={list.chromeFit(entry)}
              characterName={fitTarget.name}
            />
          ) : null}
        </span>
        <span className="compendium-row-meta">{shortStats(entry, weaponTypeById)}</span>
      </button>
    </li>
  );
}

/** Znaczek „w garażu” przy modelu auta na liście Kompendium (06.11). */
function VehicleOwnedTag({ entryId }: { entryId: string }) {
  const owners = useModelOwners(entryId);
  if (owners.length === 0) return null;
  return (
    <span className="compendium-tag compendium-tag--owned" title={`W garażu: ${owners.join(', ')}`}>
      w garażu
    </span>
  );
}
