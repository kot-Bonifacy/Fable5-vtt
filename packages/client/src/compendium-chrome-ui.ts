import {
  CYBERWARE_TYPE_LABELS,
  cyberwareFitsSpot,
  formatCost,
  shopTierOf,
  type CompendiumEntry,
  type CpredChromeFit,
  type CyberwareEntry,
  type CyberwareInstallSpot,
  type CyberwareType,
  type ShopTier,
  type ShopTierContext,
} from '@vtt/shared';

/**
 * Czysta logika filtrów, skrótów na liście i komunikatu blokady poziomu sklepu
 * dla zakładki „Cyborgizacje” w Kompendium (etap 84c).
 * Trzymana poza TSX, żeby dała się pokryć testami jednostkowymi klienta.
 */

export interface ChromeCatalogFilter {
  /** Rodzina cyborgizacji (`null` — wszystkie). */
  family: CyberwareType | null;
  /** Tylko cyborgizacje podstawowe (`foundation === true`). */
  foundationsOnly: boolean;
  /** Tylko wpisy pasujące do wybranej postaci (`fit?.ok === true`). */
  fitsOnly: boolean;
}

export const NO_CHROME_FILTERS: ChromeCatalogFilter = Object.freeze({
  family: null,
  foundationsOnly: false,
  fitsOnly: false,
});

export function chromeFiltersActive(filter: ChromeCatalogFilter): boolean {
  return filter.family !== null || filter.foundationsOnly || filter.fitsOnly;
}

/** Krótsze etykiety rodzin do skrótu wiersza listy (`.compendium-row-meta`). */
const COMPACT_FAMILY_LABELS: Record<CyberwareType, string> = {
  ...CYBERWARE_TYPE_LABELS,
  internal: 'Wewnętrzne',
  external: 'Zewnętrzne',
};

/** „1 gniazdo”, „2 gniazda”, „5 gniazd”. */
export function slotsWord(count: number): string {
  if (count === 1) return 'gniazdo';
  const tens = count % 100;
  const units = count % 10;
  return units >= 2 && units <= 4 && (tens < 12 || tens > 14) ? 'gniazda' : 'gniazd';
}

/**
 * Skrót parametrów cyborgizacji do `.compendium-row-meta`:
 * `[Podstawa · ]Rodzina · [N gniazd / N gn. / czip] · UC X · Cena`.
 * Odróżnia na liście wpisy o tej samej nazwie w różnych rodzinach (np. Zmiantakty),
 * nie dopisując niczego do `.compendium-row-name`.
 */
export function shortCyberwareStats(entry: CyberwareEntry): string {
  const parts: string[] = [];
  if (entry.foundation) parts.push('Podstawa');
  if (entry.type) parts.push(COMPACT_FAMILY_LABELS[entry.type]);
  if (entry.foundation && entry.slots !== undefined && entry.slots > 0) {
    parts.push(`${entry.slots} ${slotsWord(entry.slots)}`);
  } else if (entry.chip) {
    parts.push('czip');
  } else if (entry.slotCost !== undefined && entry.slotCost > 0) {
    parts.push(`${entry.slotCost} gn.`);
  }
  if (entry.humanityLoss) {
    parts.push(`UC ${entry.humanityLoss}${entry.humanityLossHalved ? '/2' : ''}`);
  } else if (entry.humanityLossFixed !== undefined && entry.humanityLossFixed > 0) {
    parts.push(`UC ${entry.humanityLossFixed}`);
  } else {
    parts.push('UC 0');
  }
  parts.push(formatCost(entry));
  return parts.join(' · ');
}

/** Czy wpis cyborgizacji przechodzi aktywne filtry rodziny, podstaw i dopasowania. */
export function matchesChromeCatalogFilter(
  entry: CyberwareEntry,
  filter: ChromeCatalogFilter,
  fitOf?: (entry: CompendiumEntry) => CpredChromeFit | null,
): boolean {
  if (filter.family !== null && entry.type !== filter.family) return false;
  if (filter.foundationsOnly && entry.foundation !== true) return false;
  if (filter.fitsOnly && fitOf && fitOf(entry)?.ok !== true) return false;
  return true;
}

/**
 * Gdy filtr miejsca z „+” na sylwetce daje 0 wpisów na półce gracza, szuka
 * pasujących wpisów w pełnym katalogu (`order`) ponad bieżącym `shopTier`
 * i zwraca najniższy wymagany poziom sklepu — żeby komunikat wyjaśnił blokadę
 * poziomu zamiast pisać „Nic w Kompendium nie pasuje”.
 */
export function spotBlockedMinTier(
  entriesById: Record<string, CompendiumEntry>,
  order: readonly string[],
  spot: CyberwareInstallSpot,
  tierContext: ShopTierContext,
  shopTier: ShopTier,
): ShopTier | null {
  let minTier: ShopTier | null = null;
  for (const id of order) {
    const entry = entriesById[id];
    if (!entry || entry.category !== 'cyberware') continue;
    if (!cyberwareFitsSpot(entry, spot)) continue;
    const tier = shopTierOf(entry, tierContext);
    if (tier > shopTier && (minTier === null || tier < minTier)) {
      minTier = tier;
    }
  }
  return minTier;
}
