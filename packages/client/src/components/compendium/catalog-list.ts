import { useMemo, useState } from 'react';
import type { CompendiumEntry, CpredCatalogSort, CyberwareEntry, ShopTier } from '@vtt/shared';
import {
  cpredEntryStat,
  cpredSortCatalog,
  cyberwareFitsSpot,
  entryPrice,
  isWeaponEntry,
  shopTierOf,
  type ShopTierContext,
  type WeaponEntry,
} from '@vtt/shared';
import { matchesChromeCatalogFilter, spotBlockedMinTier } from '../../compendium-chrome-ui.js';
import {
  COMPENDIUM_SHELVES,
  countByCategory,
  useCompendiumStore,
  visibleEntries,
  type CompendiumShelf,
} from '../../stores/compendiumStore.js';
import { statLabelOf, useWeaponTraitMatch } from '../CatalogFilters.js';
import { useChromeFit } from '../ChromeFit.js';
import { filterWeaponsByType, useEntryIcon, useTypeRegistry } from '../ItemIcons.js';
import { useBuyTarget } from './buy-target.js';
import { useShopTierContext } from './shop-tier.js';

/** Lista Kompendium: co na niej stoi i czym jest zawężona. */
export interface CatalogList {
  isGm: boolean;
  category: CompendiumShelf | null;
  /** Wpisy do narysowania, po filtrach i w wybranej kolejności. */
  entries: CompendiumEntry[];
  /** Trafienia frazy w tej zakładce, zanim zadziałają filtry. */
  found: CompendiumEntry[];
  foundWeapons: WeaponEntry[];
  /** Broń z zaznaczonymi cechami — z niej liczy się rządek typów. */
  traitWeapons: WeaponEntry[];
  foundCyberware: CyberwareEntry[];
  counts: Record<CompendiumShelf, number>;
  searching: boolean;
  weaponType: string | null;
  setWeaponType: (type: string | null) => void;
  sort: CpredCatalogSort;
  statLabel: string | null;
  tierContext: ShopTierContext;
  /** Raz na listę, nie na wiersz: hak buduje mapę typów broni. */
  entryIcon: ReturnType<typeof useEntryIcon>;
  /** Postać, o której mówi znaczek dopasowania chromu (etap 78b). */
  fitTarget: ReturnType<typeof useBuyTarget>;
  chromeFit: ReturnType<typeof useChromeFit>;
  /** Montaż z „+”: poziom sklepu, od którego coś by tu pasowało. */
  spotMinTier: ShopTier | null;
}

/** Is the entry on a player's shelf: unlocked tier, a GM's own entry, or an injury. */
function onPlayerShelf(
  entry: CompendiumEntry,
  context: ShopTierContext,
  unlocked: ShopTier,
): boolean {
  if (entry.custom || entry.category === 'criticalInjury') return true;
  return shopTierOf(entry, context) <= unlocked;
}

export function useCatalogList(isGm: boolean): CatalogList {
  const category = useCompendiumStore((s) => s.category);
  const query = useCompendiumStore((s) => s.query);
  // Raw slices only: a selector that derives a new array or object on every
  // render loops React (learned in stage 10, same trap).
  const entriesById = useCompendiumStore((s) => s.entries);
  const order = useCompendiumStore((s) => s.order);
  const shopTier = useCompendiumStore((s) => s.shopTier);
  const tierContext = useShopTierContext();
  const shelf = useMemo(
    () =>
      isGm
        ? order
        : order.filter((id) => {
            const entry = entriesById[id];
            return entry !== undefined && onPlayerShelf(entry, tierContext, shopTier);
          }),
    [isGm, order, entriesById, tierContext, shopTier],
  );
  const found = useMemo(
    () => visibleEntries(entriesById, shelf, query, category),
    [entriesById, shelf, query, category],
  );
  const counts = useMemo(
    () => countByCategory(entriesById, shelf, query),
    [entriesById, shelf, query],
  );

  // Broń: filtr typem i kolejność typami (24.09), cechy broni i sortowanie
  // każdej kategorii (01.12) — cechy zawężają rządek typów, typ zawęża listę.
  const [weaponType, setWeaponType] = useState<string | null>(null);
  const weaponTraits = useCompendiumStore((s) => s.weaponTraits);
  const matchesTraits = useWeaponTraitMatch();
  const foundWeapons = useMemo(() => found.filter(isWeaponEntry), [found]);
  const traitWeapons = useMemo(
    () => foundWeapons.filter((weapon) => matchesTraits(weapon, weaponTraits)),
    [foundWeapons, matchesTraits, weaponTraits],
  );

  // Etap 78b: znaczek i filtr dopasowania chromu mówią o tej samej postaci co karta wpisu.
  const fitTarget = useBuyTarget();
  const chromeFit = useChromeFit(fitTarget?.id ?? '');
  const chromeFilter = useCompendiumStore((s) => s.chromeFilter);
  // Etap 76c: „+" w oknie sylwetki — tylko wpisy, które pasują do miejsca.
  const installTarget = useCompendiumStore((s) => s.installTarget);
  const foundCyberware = useMemo(
    () => found.filter((entry): entry is CyberwareEntry => entry.category === 'cyberware'),
    [found],
  );

  const listed = useMemo((): CompendiumEntry[] => {
    if (category === 'weapon') return filterWeaponsByType(traitWeapons, weaponType);
    if (installTarget) {
      return foundCyberware.filter((entry) => cyberwareFitsSpot(entry, installTarget.spot));
    }
    if (category !== 'cyberware') return found;
    return foundCyberware.filter((entry) =>
      matchesChromeCatalogFilter(entry, chromeFilter, fitTarget ? chromeFit : undefined),
    );
  }, [
    category,
    found,
    foundCyberware,
    traitWeapons,
    weaponType,
    installTarget,
    chromeFilter,
    fitTarget,
    chromeFit,
  ]);

  const chosenSort = useCompendiumStore((s) => s.sort);
  const sortDirection = useCompendiumStore((s) => s.sortDirection);
  const typeRegistry = useTypeRegistry();
  const statLabel = statLabelOf(category);
  // „OBR. / OB / UC” po przejściu do kategorii bez tej liczby wraca do domyślnej.
  const sort = chosenSort === 'stat' && statLabel === null ? 'default' : chosenSort;
  const entries = useMemo(
    () =>
      cpredSortCatalog(listed, sort, sortDirection, (entry) => ({
        name: entry.name,
        price: entry.category === 'criticalInjury' ? null : entryPrice(entry),
        tier: entry.category === 'criticalInjury' ? null : shopTierOf(entry, tierContext),
        stat: cpredEntryStat(entry, typeRegistry),
      })),
    [listed, sort, sortDirection, tierContext, typeRegistry],
  );

  const searching = query.trim().length > 0;
  const spotMinTier = useMemo(
    () =>
      !isGm && installTarget && !searching && entries.length === 0
        ? spotBlockedMinTier(entriesById, order, installTarget.spot, tierContext, shopTier)
        : null,
    [isGm, installTarget, searching, entries.length, entriesById, order, tierContext, shopTier],
  );

  return {
    isGm,
    category,
    entries,
    found,
    foundWeapons,
    traitWeapons,
    foundCyberware,
    counts,
    searching,
    weaponType,
    setWeaponType,
    sort,
    statLabel,
    tierContext,
    entryIcon: useEntryIcon(),
    fitTarget,
    chromeFit,
    spotMinTier,
  };
}

/**
 * Wyszukiwanie działa w otwartej zakładce; pusty wynik wskazuje zakładki,
 * w których fraza jednak coś znalazła (31.10 — latarka szukana w „Broni”).
 */
export function shelvesWithHits({ category, counts }: CatalogList): CompendiumShelf[] {
  return COMPENDIUM_SHELVES.filter((id) => id !== category && counts[id] > 0).sort(
    (a, b) => counts[b] - counts[a],
  );
}
