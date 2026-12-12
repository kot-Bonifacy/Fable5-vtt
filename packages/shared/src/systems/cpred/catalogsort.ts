/**
 * Filtry cech broni i kolejność list towaru (zlecenie MG z 01.12.2026).
 *
 * Kompendium i półka sklepu dzielą jedną odpowiedź na dwa pytania: „czy ta
 * broń pasuje do zaznaczonych cech” (jedno- / dwuręczna, wręcz / dystansowa,
 * do ukrycia) i „w jakiej kolejności to pokazać” (domyślnie, nazwą, ceną,
 * dostępnością, OBR. / OB). Cechy broni czyta się z wpisu i jego typu
 * (`resolveWeapon`), nigdy z nazwy.
 */

import { parseRollNotation } from '../../dice.js';
import {
  resolveWeapon,
  type CompendiumEntry,
  type CompendiumRegistry,
  type CyberwareEntry,
  type ShopTier,
  type WeaponEntry,
} from './compendium.js';

/* ------------------------------------------------------------------ *
 * Cechy broni
 * ------------------------------------------------------------------ */

export type CpredWeaponReach = 'melee' | 'ranged';

/** Zaznaczone cechy; `null` / `false` — bez ograniczenia. */
export interface CpredWeaponTraitFilter {
  hands: 1 | 2 | null;
  reach: CpredWeaponReach | null;
  concealable: boolean;
}

export const CPRED_NO_WEAPON_TRAITS: CpredWeaponTraitFilter = Object.freeze({
  hands: null,
  reach: null,
  concealable: false,
});

/** Czy filtr cokolwiek zawęża. */
export function cpredWeaponTraitsActive(filter: CpredWeaponTraitFilter): boolean {
  return filter.hands !== null || filter.reach !== null || filter.concealable;
}

export interface CpredWeaponTraits {
  hands: 1 | 2;
  reach: CpredWeaponReach;
  concealable: boolean;
}

/** Cechy broni po odziedziczeniu z typu — to samo, co widzi planer ataku. */
export function cpredWeaponTraits(
  weapon: WeaponEntry,
  registry: Pick<CompendiumRegistry, 'weaponTypeById'>,
): CpredWeaponTraits {
  const resolved = resolveWeapon(weapon, registry);
  return {
    hands: resolved.hands,
    reach: resolved.melee ? 'melee' : 'ranged',
    concealable: resolved.concealable,
  };
}

export function cpredMatchesWeaponTraits(
  traits: CpredWeaponTraits,
  filter: CpredWeaponTraitFilter,
): boolean {
  if (filter.hands !== null && traits.hands !== filter.hands) return false;
  if (filter.reach !== null && traits.reach !== filter.reach) return false;
  if (filter.concealable && !traits.concealable) return false;
  return true;
}

/* ------------------------------------------------------------------ *
 * Kolejność
 * ------------------------------------------------------------------ */

export const CPRED_CATALOG_SORTS = ['default', 'name', 'price', 'tier', 'stat'] as const;
export type CpredCatalogSort = (typeof CPRED_CATALOG_SORTS)[number];
export type CpredSortDirection = 'asc' | 'desc';

export const CPRED_CATALOG_SORT_LABELS: Record<CpredCatalogSort, string> = {
  default: 'Domyślnie',
  name: 'Nazwa',
  price: 'Cena',
  tier: 'Dostępność',
  stat: 'OBR. / OB',
};

/**
 * Kierunek po wybraniu klucza: OBR. i OB od najmocniejszego (tego się szuka),
 * UC cyborgizacji i reszta rosnąco (od najniższego kosztu, etap 84c). Drugi
 * klik w ten sam klucz odwraca.
 */
export function cpredDefaultSortDirection(
  sort: CpredCatalogSort,
  category?: string | null,
): CpredSortDirection {
  if (sort === 'stat' && category === 'cyberware') return 'asc';
  return sort === 'stat' ? 'desc' : 'asc';
}

/** Średnia z zapisu kości („3k6” → 10,5); `null` — zapis nieczytelny. */
export function cpredDiceAverage(notation: string): number | null {
  const parsed = parseRollNotation(notation);
  if (!parsed.ok) return null;
  let total = 0;
  for (const term of parsed.formula.terms) {
    total +=
      term.kind === 'dice'
        ? term.sign * term.count * ((term.sides + 1) / 2)
        : term.sign * term.value;
  }
  return total;
}

/**
 * Średnia Utrata Człowieczeństwa wpisu cyborgizacji do sortowania po UC
 * (etap 84c, wspólne z oknem Medyka). Wszczep bez UC ma 0, nie `null`, żeby
 * przy sortowaniu rosnącym stał na górze, a nie spadał zawsze na dół.
 */
export function cpredCyberwareUcStat(
  entry: Pick<CyberwareEntry, 'humanityLoss' | 'humanityLossFixed' | 'humanityLossHalved'>,
): number {
  if (entry.humanityLoss) {
    const avg = cpredDiceAverage(entry.humanityLoss);
    if (avg !== null) return entry.humanityLossHalved ? avg / 2 : avg;
  }
  if (entry.humanityLossFixed !== undefined) return entry.humanityLossFixed;
  return 0;
}

/**
 * Liczba do sortowania „OBR. / OB / UC”: średnie obrażenia broni, OB pancerza,
 * średnia/stała Utrata Człowieczeństwa cyborgizacji. Inne kategorie — `null`.
 */
export function cpredEntryStat(
  entry: CompendiumEntry,
  registry: Pick<CompendiumRegistry, 'weaponTypeById'>,
): number | null {
  if (entry.category === 'weapon') return cpredDiceAverage(resolveWeapon(entry, registry).damage);
  if (entry.category === 'armor') return entry.sp;
  if (entry.category === 'cyberware') return cpredCyberwareUcStat(entry);
  return null;
}

/** Co sortowanie musi wiedzieć o wierszu listy. */
export interface CpredCatalogSortKey {
  name: string;
  price: number | null;
  tier: ShopTier | null;
  stat: number | null;
}

/**
 * Sortuje kopię listy. `default` zostawia kolejność, w jakiej lista przyszła
 * (wołający układa ją po swojemu, np. broń typami). Brak liczby zawsze na
 * końcu, w obu kierunkach; remis rozstrzyga nazwa.
 */
export function cpredSortCatalog<T>(
  items: readonly T[],
  sort: CpredCatalogSort,
  direction: CpredSortDirection,
  keyOf: (item: T) => CpredCatalogSortKey,
): T[] {
  if (sort === 'default') return [...items];
  const collator = new Intl.Collator('pl');
  const sign = direction === 'asc' ? 1 : -1;
  const keyed = items.map((item, index) => ({ item, index, key: keyOf(item) }));
  keyed.sort((a, b) => {
    if (sort === 'name') {
      return sign * collator.compare(a.key.name, b.key.name) || a.index - b.index;
    }
    const av = a.key[sort];
    const bv = b.key[sort];
    if (av === null && bv !== null) return 1;
    if (bv === null && av !== null) return -1;
    if (av !== null && bv !== null && av !== bv) return sign * (av - bv);
    return collator.compare(a.key.name, b.key.name) || a.index - b.index;
  });
  return keyed.map((k) => k.item);
}
