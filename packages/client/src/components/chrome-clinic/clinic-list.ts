import {
  CPRED_CHROME_SERVICES,
  cyberwareFitsSpot,
  type ChromeOfferResult,
  type CompendiumEntry,
  type CpredChromeItem,
  type CpredChromeService,
  type CyberwareBodySlot,
  type CyberwareEntry,
  type CyberwareInstallSpot,
  type CyberwareType,
} from '@vtt/shared';
import { sortChromeShelfItems, type ChromeClinicSort } from '../../chrome-clinic-ui.js';
import { cyberwareEntry } from './clinic-item.js';

type Entries = Record<string, CompendiumEntry>;
export type ItemsByService = Record<CpredChromeService, CpredChromeItem[]>;

/** Filtry półki — na pozostałych zakładkach ich nie ma. */
export interface ShelfFilters {
  query: string;
  family: CyberwareType | '';
  hideBlocked: boolean;
  sortBy: ChromeClinicSort;
}

export const NO_FILTERS: ShelfFilters = {
  query: '',
  family: '',
  hideBlocked: false,
  sortBy: 'default',
};

/** Pozycje zakładek po miejscu z „+” — bez szukania i rodziny (te są tylko na półce). */
export function itemsByService(
  offer: ChromeOfferResult | null,
  entries: Entries,
  spot: CyberwareInstallSpot | undefined,
): ItemsByService {
  const lists = Object.fromEntries(
    CPRED_CHROME_SERVICES.map((service) => [service, [] as CpredChromeItem[]]),
  ) as ItemsByService;
  for (const item of offer?.items ?? []) {
    if (spot && (item.service === 'shelf' || item.service === 'backpack')) {
      const entry = cyberwareEntry(entries, item.entryId);
      if (entry && !cyberwareFitsSpot(entry, spot)) continue;
    }
    lists[item.service].push(item);
  }
  return lists;
}

export function familiesOf(items: readonly CpredChromeItem[], entries: Entries): CyberwareType[] {
  const seen = new Set<CyberwareType>();
  for (const item of items) {
    const type = cyberwareEntry(entries, item.entryId)?.type;
    if (type) seen.add(type);
  }
  return [...seen];
}

/** Lista zakładki tak, jak stoi w oknie: półka po filtrach, reszta — do zamówienia na górze. */
export function listedItems(
  list: CpredChromeItem[],
  service: CpredChromeService,
  { query, family, hideBlocked, sortBy }: ShelfFilters,
  entries: Entries,
): CpredChromeItem[] {
  if (service === 'shelf') {
    const needle = query.trim().toLocaleLowerCase('pl');
    const found = list.filter(
      (item) =>
        (!needle || item.label.toLocaleLowerCase('pl').includes(needle)) &&
        (!family || cyberwareEntry(entries, item.entryId)?.type === family) &&
        (!hideBlocked || !item.blocked),
    );
    return sortChromeShelfItems(found, sortBy, entries);
  }
  // Do zamówienia na górze, wyszarzone na końcu — kolejność oferty w obu.
  const ordered = [...list.filter((item) => !item.blocked), ...list.filter((item) => item.blocked)];
  if (service !== 'harvest') return ordered;
  // Etap 79h2 (G14): z ciała — ciałami w kolejności oferty, każde z nagłówkiem.
  const bodies = [...new Set(list.map((item) => item.bodyTokenId))];
  return bodies.flatMap((id) => ordered.filter((item) => item.bodyTokenId === id));
}

/**
 * Etap 79d2 (U3): ta sama nazwa dwa razy na liście (Zmiantakty z Cybermody
 * i z Cyberoptyki) — przy nazwie dopisek rodziny. Liczą się różne wpisy o tej
 * samej nazwie — ten sam wszczep z opłaconym montażem i bez (MG 13.12) to jedna
 * rodzina, dopisek nic by nie mówił.
 */
export function twinLabelsOf(items: readonly CpredChromeItem[]): ReadonlySet<string> {
  const seen = new Map<string, Set<string>>();
  for (const item of items) {
    const ids = seen.get(item.label) ?? new Set<string>();
    seen.set(item.label, ids.add(item.entryId ?? item.id));
  }
  return new Set([...seen].filter(([, ids]) => ids.size > 1).map(([label]) => label));
}

export type FoundationShortcut =
  | { kind: 'backpack' | 'shelf'; item: CpredChromeItem }
  | { kind: 'compendium'; entry: CyberwareEntry };

/** Skróty do brakującej podstawy (albo Gniazda czipów) przy zablokowanej pozycji. */
export function foundationShortcutsOf(
  offer: ChromeOfferResult | null,
  selected: CpredChromeItem | null,
  entries: Entries,
): FoundationShortcut[] {
  if (selected?.blocked !== 'MISSING_FOUNDATION' && selected?.blocked !== 'NO_CHIP_SOCKET') {
    return [];
  }
  const ids = selected.missingFoundationIds;
  if (!offer || !ids?.length) return [];
  for (const kind of ['backpack', 'shelf'] as const) {
    const found = offer.items.filter(
      (item) => item.service === kind && item.entryId && ids.includes(item.entryId),
    );
    if (found.length > 0) return found.map((item) => ({ kind, item }));
  }
  return ids.flatMap((id) => {
    const target = cyberwareEntry(entries, id);
    return target ? [{ kind: 'compendium' as const, entry: target }] : [];
  });
}

/** Miejsce na ciele: wybrane, z „+”, albo pierwsze wolne pudełko. */
export function bodySlotOf(
  item: CpredChromeItem | null,
  chosen: CyberwareBodySlot | null,
  spotSlot: CyberwareBodySlot | undefined,
): CyberwareBodySlot | undefined {
  const slots = item?.slots ?? [];
  if (chosen && slots.some((choice) => choice.slot === chosen)) return chosen;
  const open = slots.filter((choice) => choice.refusal === null);
  if (spotSlot && open.some((choice) => choice.slot === spotSlot)) return spotSlot;
  return (open[0] ?? slots[0])?.slot;
}
