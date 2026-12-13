import { create } from 'zustand';
import type {
  CatalogShopping,
  CpredCatalogSort,
  CpredSortDirection,
  CpredWeaponTraitFilter,
  CompendiumCategory,
  CompendiumEntry,
  CpredShopRoleTools,
  CyberwareInstallSpot,
  ShopTier,
  ShopTierContext,
  StateSyncPayload,
  WeaponTypeDefinition,
} from '@vtt/shared';
import {
  COMPENDIUM_CATEGORIES,
  COMPENDIUM_CATEGORY_LABELS,
  CPRED_NO_WEAPON_TRAITS,
  SHOP_TIER_MIN,
  cpredDefaultSortDirection,
  cpredIsChemEntry,
  searchCompendium,
} from '@vtt/shared';
import { NO_CHROME_FILTERS, type ChromeCatalogFilter } from '../compendium-chrome-ui.js';

/**
 * The item catalogue (stage 13). Unlike characters or bots this is shared,
 * unfiltered data — everyone at the table sees the same entries — so the store
 * only mirrors what the server sent and holds the browse/search UI state.
 */

/** Stable empty array: a new [] per render would loop zustand selectors. */
const NO_ENTRIES: CompendiumEntry[] = [];

/**
 * A tab of the panel. Mostly a category, plus „Używki i leki” (24.10): drugs,
 * alcohol and toxin vials are `gear` entries in the data, the pharmaceuticals
 * come from `CPRED_PHARMA_COMPENDIUM_FILE` (server, 24.10), and the GM wanted all of it
 * on one shelf instead of lost among „Sprzęt”.
 */
export type CompendiumShelf = CompendiumCategory | 'chems';

// Etap 83c2: półka „Zwierzęta” (`animal`) jest zwykłą półką, ale od etapu 87 tylko
// opisuje gatunek — kupuje się konkretne zwierzę z lady handlarza (`AnimalOffer`).
export const COMPENDIUM_SHELVES: readonly CompendiumShelf[] = COMPENDIUM_CATEGORIES.flatMap(
  (category): CompendiumShelf[] => (category === 'gear' ? ['gear', 'chems'] : [category]),
);

export const COMPENDIUM_SHELF_LABELS: Record<CompendiumShelf, string> = {
  ...COMPENDIUM_CATEGORY_LABELS,
  chems: 'Używki i leki',
};

/**
 * Montaż z „+" w oknie sylwetki (etap 76c): dla kogo, w które miejsce, i licznik
 * kliknięć — boczny panel przełącza się na Kompendium przy każdym nowym, także
 * przy drugim kliknięciu tego samego „+".
 */
export interface CyberwareInstallTarget {
  characterId: string;
  spot: CyberwareInstallSpot;
  nonce: number;
}

export function shelfOf(entry: CompendiumEntry): CompendiumShelf {
  return entry.category === 'gear' && cpredIsChemEntry(entry) ? 'chems' : entry.category;
}

interface CompendiumStoreState {
  entries: Record<string, CompendiumEntry>;
  order: string[];
  weaponTypes: WeaponTypeDefinition[];
  weaponTypeById: Record<string, WeaponTypeDefinition>;
  /**
   * Highest availability tier this campaign has unlocked (stage 25c). Entries
   * above it stay **visible and greyed out** rather than hidden: a player is
   * meant to see what is worth working towards.
   */
  shopTier: ShopTier;
  /**
   * The GM's per-entry availability choices for this campaign (naprawa 3b) —
   * pass them to `shopTierOf` everywhere a tier is shown, or the list and the
   * server will disagree about what is locked.
   */
  shopTierOverrides: Record<string, ShopTier>;
  /**
   * „Zakupy z katalogu” (etap 46a): `merchants` chowa graczowi „Kup” — kupuje
   * się wtedy u handlarzy. Serwer i tak odmawia (`CATALOG_CLOSED`).
   */
  catalogShopping: CatalogShopping;
  /** What each Role may buy above street level in the creator (naprawa 3b). */
  roleTools: Record<string, CpredShopRoleTools>;

  /** Browse state of the side panel; null = every shelf at once (31.10). */
  category: CompendiumShelf | null;
  query: string;
  /** Cechy broni zaznaczone nad listą (01.12.2026). */
  weaponTraits: CpredWeaponTraitFilter;
  /** Filtry cyborgizacji nad listą (etap 84c). */
  chromeFilter: ChromeCatalogFilter;
  /** Kolejność listy (01.12.2026); `default` — typami broni, reszta jak z serwera. */
  sort: CpredCatalogSort;
  sortDirection: CpredSortDirection;
  /** Entry whose card is open; null shows the list. */
  selectedId: string | null;
  /** Entry being edited by the GM; 'new' opens an empty editor. */
  editing: string | null;
  /**
   * Etap 76c: „+" na stronie „Cyborgizacje" — lista zawężona do wpisów, które
   * pasują do miejsca, pasek „Montaż: … ✕", a montaż wysyła `bodySlot`.
   * Zostaje po montażu (kolejna kratka tej samej ręki), znika z „✕" i ze
   * zmianą kategorii.
   */
  installTarget: CyberwareInstallTarget | null;
  /**
   * Postać wybrana na karcie wpisu („dla kogo kupuję”, etap 78b). Wspólna dla
   * karty i listy, bo znaczek dopasowania chromu na liście mówi o tej samej
   * postaci co linia werdyktu na karcie. Puste — domyślna (karta na wierzchu).
   */
  buyTargetId: string;
  /**
   * Etap 79d2 (U1): „W Kompendium →” z innego okna — numer rośnie przy każdym
   * odesłaniu, a panel boczny przełącza się wtedy na zakładkę Kompendium.
   */
  revealNonce: number;

  applySync: (payload: StateSyncPayload) => void;
  applyShopTier: (tier: ShopTier) => void;
  applyCatalogShopping: (mode: CatalogShopping) => void;
  applyShopEntryTier: (entryId: string, tier: ShopTier | null) => void;
  applyUpsert: (entry: CompendiumEntry) => void;
  applyDelete: (id: string) => void;
  setCategory: (category: CompendiumShelf | null) => void;
  setQuery: (query: string) => void;
  setWeaponTraits: (filter: CpredWeaponTraitFilter) => void;
  setChromeFilter: (filter: ChromeCatalogFilter) => void;
  setSort: (sort: CpredCatalogSort, direction: CpredSortDirection) => void;
  select: (id: string | null) => void;
  edit: (id: string | null) => void;
  startCyberwareInstall: (characterId: string, spot: CyberwareInstallSpot) => void;
  clearCyberwareInstall: () => void;
  setBuyTarget: (characterId: string) => void;
  /** Etap 79d2 (U1): karta tego wpisu w Kompendium, z przełączeniem zakładki. */
  reveal: (entryId: string) => void;
}

function indexEntries(entries: CompendiumEntry[]): Pick<CompendiumStoreState, 'entries' | 'order'> {
  const byId: Record<string, CompendiumEntry> = {};
  const order: string[] = [];
  for (const entry of entries) {
    byId[entry.id] = entry;
    order.push(entry.id);
  }
  return { entries: byId, order };
}

export const useCompendiumStore = create<CompendiumStoreState>((set) => ({
  entries: {},
  order: [],
  weaponTypes: [],
  weaponTypeById: {},
  shopTier: SHOP_TIER_MIN,
  shopTierOverrides: {},
  catalogShopping: 'everywhere',
  roleTools: {},
  category: 'weapon',
  query: '',
  weaponTraits: CPRED_NO_WEAPON_TRAITS,
  chromeFilter: NO_CHROME_FILTERS,
  sort: 'default',
  sortDirection: 'asc',
  selectedId: null,
  editing: null,
  installTarget: null,
  revealNonce: 0,
  buyTargetId: '',

  applySync: (payload) =>
    set((state) => {
      const { weaponTypes, entries } = payload.compendium;
      const indexed = indexEntries(entries);
      return {
        ...indexed,
        weaponTypes,
        weaponTypeById: Object.fromEntries(weaponTypes.map((type) => [type.id, type])),
        shopTier: payload.shopTier ?? SHOP_TIER_MIN,
        shopTierOverrides: payload.shopTierOverrides ?? {},
        catalogShopping: payload.catalogShopping ?? 'everywhere',
        roleTools: payload.compendium.roleTools ?? {},
        // A selected entry that vanished falls back to the list.
        selectedId:
          state.selectedId && state.selectedId in indexed.entries ? state.selectedId : null,
      };
    }),

  applyShopTier: (shopTier) => set({ shopTier }),
  applyCatalogShopping: (catalogShopping) => set({ catalogShopping }),

  applyShopEntryTier: (entryId, tier) =>
    set((state) => {
      const shopTierOverrides = { ...state.shopTierOverrides };
      if (tier === null) delete shopTierOverrides[entryId];
      else shopTierOverrides[entryId] = tier;
      return { shopTierOverrides };
    }),

  applyUpsert: (entry) =>
    set((state) => ({
      entries: { ...state.entries, [entry.id]: entry },
      order: entry.id in state.entries ? state.order : [...state.order, entry.id],
    })),

  applyDelete: (id) =>
    set((state) => {
      const entries = { ...state.entries };
      delete entries[id];
      return {
        entries,
        order: state.order.filter((entryId) => entryId !== id),
        selectedId: state.selectedId === id ? null : state.selectedId,
        editing: state.editing === id ? null : state.editing,
      };
    }),

  setCategory: (category) =>
    set((state) => ({
      category,
      selectedId: null,
      installTarget: category === 'cyberware' ? state.installTarget : null,
      sortDirection:
        state.sort === 'stat' && category !== state.category
          ? cpredDefaultSortDirection('stat', category)
          : state.sortDirection,
    })),
  setQuery: (query) => set({ query }),
  setWeaponTraits: (weaponTraits) => set({ weaponTraits }),
  setChromeFilter: (chromeFilter) => set({ chromeFilter }),
  setSort: (sort, sortDirection) => set({ sort, sortDirection }),
  select: (selectedId) => set({ selectedId }),
  edit: (editing) => set({ editing }),
  // Fraza i filtry z wcześniejszego przeglądania schowałyby pasujące wpisy.
  startCyberwareInstall: (characterId, spot) =>
    set((state) => ({
      category: 'cyberware',
      query: '',
      chromeFilter: NO_CHROME_FILTERS,
      selectedId: null,
      installTarget: { characterId, spot, nonce: (state.installTarget?.nonce ?? 0) + 1 },
    })),
  clearCyberwareInstall: () => set({ installTarget: null }),
  setBuyTarget: (buyTargetId) => set({ buyTargetId }),
  reveal: (entryId) =>
    set((state) => {
      const entry = state.entries[entryId];
      if (!entry) return {};
      return {
        category: shelfOf(entry),
        query: '',
        selectedId: entryId,
        editing: null,
        installTarget: null,
        revealNonce: state.revealNonce + 1,
      };
    }),
}));

/**
 * Derived views. These are plain functions, NOT zustand selectors: they build
 * new arrays and objects, and a selector that returns a fresh reference on
 * every render sends React into an update loop ("The result of getSnapshot
 * should be cached"). Components read the raw `entries`/`order` slices — those
 * keep their identity between renders — and call these inside `useMemo`.
 */

/**
 * What `shopTierVerdict` needs from this store: the GM's choices and weapon type
 * names for the reason line. Build it inside `useMemo` — a fresh object per
 * render is fine there and a selector returning one would loop React.
 */
export function shopTierContextOf(
  overrides: Record<string, ShopTier>,
  weaponTypeById: Record<string, WeaponTypeDefinition>,
): ShopTierContext {
  return { overrides, weaponTypeName: (id) => weaponTypeById[id]?.name };
}

/**
 * Entries of the active shelf matching the search box, in server order. A
 * null shelf is the whole compendium — the GM clicked the open tab again.
 */
export function visibleEntries(
  entries: Record<string, CompendiumEntry>,
  order: string[],
  query: string,
  shelf: CompendiumShelf | null,
): CompendiumEntry[] {
  const all = order
    .map((id) => entries[id])
    .filter((e): e is CompendiumEntry => !!e && (shelf === null || shelfOf(e) === shelf));
  if (all.length === 0) return NO_ENTRIES;
  return searchCompendium(all, query);
}

/**
 * How many entries each shelf holds, for the badges on the tabs. With a
 * search phrase the badges count the hits instead (31.10): the search runs on
 * the open tab only, and „latarka" typed on the weapons tab used to answer
 * „nothing" while the flashlight sat one tab over.
 */
export function countByCategory(
  entries: Record<string, CompendiumEntry>,
  order: string[],
  query = '',
): Record<CompendiumShelf, number> {
  const counts = Object.fromEntries(COMPENDIUM_SHELVES.map((shelf) => [shelf, 0])) as Record<
    CompendiumShelf,
    number
  >;
  const all = order.map((id) => entries[id]).filter((e): e is CompendiumEntry => !!e);
  for (const entry of query.trim() ? searchCompendium(all, query) : all) {
    counts[shelfOf(entry)] += 1;
  }
  return counts;
}
