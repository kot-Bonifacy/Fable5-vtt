import {
  CPRED_CHROME_SERVICES,
  CYBERWARE_TYPES,
  cpredChromeGearItemId,
  cpredCyberwareUcStat,
  cyberwareSpotLabel,
  isCyberwareBodySlot,
  type CompendiumEntry,
  type CpredChromeItem,
  type CpredChromeService,
  type CyberwareEntry,
  type CyberwareInstallSpot,
  type MerchantView,
} from '@vtt/shared';

/**
 * Czysta logika prezentacji okna Medyka i mostu sklepu ripperdoca (etap 84b).
 * Trzymana poza TSX, żeby dała się pokryć testami jednostkowymi klienta.
 */

/** Cztery zakładki widoczne zawsze; `clean` i `harvest` chowają się, gdy puste (decyzja MG #3). */
const PERMANENT_TABS: readonly CpredChromeService[] = ['shelf', 'backpack', 'remove', 'therapy'];

export type ChromeClinicSort = 'default' | 'name' | 'price' | 'uc';

const NAME_COLLATOR = new Intl.Collator('pl');

function cyberwareEntry(
  entries: Record<string, CompendiumEntry>,
  id: string | undefined,
): CyberwareEntry | undefined {
  const entry = id ? entries[id] : undefined;
  return entry?.category === 'cyberware' ? entry : undefined;
}

/**
 * Czy sklep ripperdoca ma otwierać od razu „🦾 Cyborgizacje…” zamiast „Wymiany”
 * przy podwójnym kliku na figurze (etap 84b, decyzja MG):
 *  - zawsze, gdy asortyment sklepu to wyłącznie kategoria `cyberware` (nawet
 *    jeśli gracz wcześniej sprzedał mu przedmiot i ten leży na półce);
 *  - albo gdy półka „Wymiany” (wiersze, salon, hodowla, warsztat) jest pusta.
 */
export function isChromeOnlyMerchant(view: MerchantView): boolean {
  const assortment = view.assortment;
  if (assortment) {
    const chromeLevel = assortment.categories.cyberware ?? 0;
    const hasOtherAssortment =
      assortment.base > 0 ||
      Object.entries(assortment.categories).some(
        ([category, level]) => category !== 'cyberware' && (level ?? 0) > 0,
      );
    if (chromeLevel > 0 && !hasOtherAssortment) return true;
  }
  const visibleRows = view.rows.filter((row) => row.hidden !== true).length;
  return (
    visibleRows === 0 &&
    (view.vehicles ?? []).length === 0 &&
    (view.animals ?? []).length === 0 &&
    (view.vehicleUpgrades ?? []).length === 0 &&
    view.repairsVehicles !== true
  );
}

/** Etykieta filtra miejsca z „+” — rozróżnia podstawę od opcji na pudełku sylwetki. */
export function chromeClinicSpotLabel(spot: CyberwareInstallSpot): string {
  const base = cyberwareSpotLabel(spot);
  if (!isCyberwareBodySlot(spot.window)) return base;
  if (spot.kind === 'foundation') return `${base} (podstawa)`;
  if (spot.kind === 'option') return `${base} (opcje)`;
  return base;
}

/** Średnia Utrata Człowieczeństwa wpisu do sortowania po UC (`null` bez wpisu). */
export function chromeEntryUcValue(entry: CyberwareEntry | undefined): number | null {
  return entry ? cpredCyberwareUcStat(entry) : null;
}

/** Które zakładki widać w oknie Medyka (decyzja MG #3: 4 stałe + niepuste dynamiczne). */
export function visibleChromeClinicTabs(
  byTab: Record<CpredChromeService, readonly CpredChromeItem[]>,
): CpredChromeService[] {
  return CPRED_CHROME_SERVICES.filter(
    (service) => PERMANENT_TABS.includes(service) || byTab[service].length > 0,
  );
}

/** Id pozycji na zakładce „Z plecaka” (`cpredChromeOffer`, etap 84d). */
export function chromeBackpackItemId(entryId: string, fittingPaid = false): string {
  return cpredChromeGearItemId(entryId, fittingPaid);
}

/** Id pozycji na zakładce „Oczyszczenie” (`cpredChromeOffer`, etap 84d). */
export function chromeCleanItemId(rowId: string): string {
  return `clean:${rowId}`;
}

/** Id pozycji do zaznaczenia przy otwarciu okna Medyka z karty postaci (etap 77c + 84d). */
export function chromeClinicFocusItemId(focus: { itemId?: string; rowId?: string }): string | null {
  if (focus.itemId) return focus.itemId;
  if (focus.rowId) return `remove:${focus.rowId}`;
  return null;
}

/**
 * Kolejność pozycji półki Medyka (etap 84b, decyzja MG): dostępne zawsze na
 * górze, zablokowane na dole; przy „Domyślnie” grupowanie rodzinami katalogu,
 * przy pozostałych kluczach oba bloki posortowane wybranym kluczem.
 */
export function sortChromeShelfItems(
  list: readonly CpredChromeItem[],
  sortBy: ChromeClinicSort,
  entries: Record<string, CompendiumEntry>,
): CpredChromeItem[] {
  const open = list.filter((item) => !item.blocked);
  const blocked = list.filter((item) => item.blocked);
  if (sortBy === 'default') {
    const ordered = [...open, ...blocked];
    const rank = (item: CpredChromeItem) => {
      const type = cyberwareEntry(entries, item.entryId)?.type;
      return type ? CYBERWARE_TYPES.indexOf(type) : CYBERWARE_TYPES.length;
    };
    return ordered
      .map((item, index) => ({ item, index }))
      .sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index)
      .map(({ item }) => item);
  }
  const compare = (a: CpredChromeItem, b: CpredChromeItem): number => {
    if (sortBy === 'name') return NAME_COLLATOR.compare(a.label, b.label);
    if (sortBy === 'price') return a.price - b.price || NAME_COLLATOR.compare(a.label, b.label);
    const ua = chromeEntryUcValue(cyberwareEntry(entries, a.entryId));
    const ub = chromeEntryUcValue(cyberwareEntry(entries, b.entryId));
    if (ua === null && ub !== null) return 1;
    if (ub === null && ua !== null) return -1;
    if (ua !== null && ub !== null && ua !== ub) return ua - ub;
    return NAME_COLLATOR.compare(a.label, b.label);
  };
  return [[...open].sort(compare), [...blocked].sort(compare)].flat();
}
