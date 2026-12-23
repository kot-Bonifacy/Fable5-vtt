import { cpredPurchasedAmmoRow } from '../ammostock.js';
import {
  type CompendiumEntry,
  type CompendiumRegistry,
  resolveWeapon,
  toAmmoProfile,
} from '../compendium.js';
import { entryPrice } from '../economy.js';
import { armorFitsHeadAndBody } from '../locations.js';
import { isInteger } from '../sheet/readers.js';
import { type PurchasedRow, purchasedSheetRow } from '../shopping.js';
import type { CpredCreationData, CpredEdgerunnerKit, CpredKitItem, CpredRoleKit } from './data.js';
import type { CpredCreationDraft } from './draft.js';

/** Jedna rzecz z wyposażenia Roli gratis (etap 47a; pakiet Krawędziarza od 71g1). */
export interface CpredCreationKitLine {
  entryId: string;
  name: string;
  /** Sztuki — a dla amunicji paczki (s. 344), jak w koszyku. */
  qty: number;
  /** Typ broni amunicji (kaliber); null dla każdej innej rzeczy. */
  weaponTypeId: string | null;
  /**
   * Ile sztuk widzi gracz: naboje w paczkach przeliczone na sztuki (paczka to 10
   * naboi albo 1 granat), inaczej `qty`.
   */
  count: number;
  /** Cena w sklepie za całą linię — ile Rola dostaje za darmo; null, gdy wpis jej nie ma. */
  value: number | null;
  /**
   * Czy „Utwórz postać” kładzie to na kartę. Chrom nie: kreator nie montuje
   * cyborgizacji (Utratę Człowieczeństwa losuje montaż), więc wszczepia go MG
   * w Kompendium („Dodaj za darmo”) — mówi o tym `creationLeftOutside`.
   */
  onSheet: boolean;
}

/** Wyposażenie gratis tej Roli, gdy szkic jest Kompletnym Pakietem; inaczej null. */
export function creationRoleKitOf(
  draft: Pick<CpredCreationDraft, 'method' | 'roleId'>,
  data: Pick<CpredCreationData, 'roleKits'>,
): CpredRoleKit | null {
  if (draft.method !== 'complete' || draft.roleId === null) return null;
  return data.roleKits[draft.roleId] ?? null;
}

/** Pakiet Roli tego szkicu, gdy jest Krawędziarzem (etap 71g1); inaczej null. */
export function creationEdgerunnerKitOf(
  draft: Pick<CpredCreationDraft, 'method' | 'roleId'>,
  data: Pick<CpredCreationData, 'edgerunnerKits'>,
): CpredEdgerunnerKit | null {
  if (draft.method !== 'edgerunner' || draft.roleId === null) return null;
  return data.edgerunnerKits[draft.roleId] ?? null;
}

function kitLine(
  entry: CompendiumEntry,
  item: Pick<CpredKitItem, 'qty' | 'weaponType'> = { qty: 1, weaponType: null },
  weaponTypeById?: CompendiumRegistry['weaponTypeById'],
): CpredCreationKitLine {
  const price = entryPrice(entry);
  let onSheet: boolean;
  let count = item.qty;
  let name = entry.name;
  if (entry.category === 'ammo') {
    // Amunicja bez kalibru nie jest towarem — tak samo jak w koszyku.
    onSheet = item.weaponType !== null;
    const type = item.weaponType ? weaponTypeById?.get(item.weaponType) : undefined;
    if (type) {
      const box = cpredPurchasedAmmoRow(toAmmoProfile(entry), type, item.qty, 'probe');
      onSheet = box !== null;
      if (box) count = box.qty;
      if (type.ammunition) name = `${entry.name} · ${type.ammunition}`;
    }
  } else {
    onSheet = entry.category !== 'cyberware' && purchasedSheetRow(entry, null, 'probe') !== null;
  }
  return {
    entryId: entry.id,
    name,
    qty: item.qty,
    weaponTypeId: entry.category === 'ammo' ? item.weaponType : null,
    count,
    value: price === null ? null : price * item.qty,
    onSheet,
  };
}

function kitLines(
  items: readonly CpredKitItem[],
  lookup: (entryId: string) => CompendiumEntry | undefined,
  weaponTypeById?: CompendiumRegistry['weaponTypeById'],
): CpredCreationKitLine[] {
  return items.flatMap((item) => {
    const entry = lookup(item.id);
    return entry ? [kitLine(entry, item, weaponTypeById)] : [];
  });
}

/** Lista „do wyboru” wyposażenia Roli — to, co katalog zna. */
export function creationRoleKitChoices(
  draft: Pick<CpredCreationDraft, 'method' | 'roleId'>,
  data: Pick<CpredCreationData, 'roleKits'>,
  lookup: (entryId: string) => CompendiumEntry | undefined,
): CpredCreationKitLine[] {
  const kit = creationRoleKitOf(draft, data);
  if (!kit) return [];
  return kit.choose
    .map((id) => lookup(id))
    .filter((entry): entry is CompendiumEntry => entry !== undefined)
    .map((entry) => kitLine(entry));
}

/** Jeden wybór „lub” pakietu Krawędziarza, jak go pokazuje kreator. */
export interface CpredKitPickSlot {
  /** Numer slotu w pakiecie — klucz w `kitPicks`. */
  slot: number;
  /** Alternatywy w kolejności druku; każda to kilka rzeczy naraz. */
  options: CpredCreationKitLine[][];
  /** Wybrana alternatywa; null — jeszcze nie wybrano. */
  picked: number | null;
}

/** Sloty pakietu Krawędziarza z wyborem „lub” (etap 71g1) — dla kreatora. */
export function creationKitPickSlots(
  draft: Pick<CpredCreationDraft, 'method' | 'roleId' | 'kitPicks'>,
  data: Pick<CpredCreationData, 'edgerunnerKits'>,
  lookup: (entryId: string) => CompendiumEntry | undefined,
  weaponTypeById?: CompendiumRegistry['weaponTypeById'],
): CpredKitPickSlot[] {
  const kit = creationEdgerunnerKitOf(draft, data);
  if (!kit) return [];
  return kit.slots.flatMap((slot, index) =>
    slot.length > 1
      ? [
          {
            slot: index,
            options: slot.map((option) => kitLines(option, lookup, weaponTypeById)),
            picked: draft.kitPicks[String(index)] ?? null,
          },
        ]
      : [],
  );
}

/** Ile slotów z wyborem szkic jeszcze nie rozstrzygnął — dla `creationIssues`. */
export function unpickedKitSlots(
  draft: Pick<CpredCreationDraft, 'method' | 'roleId' | 'kitPicks'>,
  data: Pick<CpredCreationData, 'edgerunnerKits'>,
): number {
  const kit = creationEdgerunnerKitOf(draft, data);
  if (!kit) return 0;
  return kit.slots.filter(
    (slot, index) => slot.length > 1 && draft.kitPicks[String(index)] === undefined,
  ).length;
}

/**
 * Co Rola dostaje za darmo: u Kompletnego Pakietu stałe wpisy i wybrany z listy
 * (etap 47a), u Krawędziarza cały pakiet Roli — sloty stałe i wybrane
 * alternatywy (etap 71g1). Wpis, którego katalog nie zna, znika po cichu — jak
 * wiersz koszyka w `creationPurchases`.
 */
export function creationRoleKit(
  draft: Pick<CpredCreationDraft, 'method' | 'roleId' | 'kitChoice' | 'kitPicks'>,
  data: Pick<CpredCreationData, 'roleKits' | 'edgerunnerKits'>,
  lookup: (entryId: string) => CompendiumEntry | undefined,
  /** Typy broni — wtedy amunicja mówi kaliber i liczy naboje, a nie paczki. */
  weaponTypeById?: CompendiumRegistry['weaponTypeById'],
): CpredCreationKitLine[] {
  const edgerunner = creationEdgerunnerKitOf(draft, data);
  if (edgerunner) {
    const items = edgerunner.slots.flatMap((slot, index) => {
      if (slot.length === 1) return slot[0] ?? [];
      const picked = draft.kitPicks[String(index)];
      return picked === undefined ? [] : (slot[picked] ?? []);
    });
    return kitLines(items, lookup, weaponTypeById);
  }
  const kit = creationRoleKitOf(draft, data);
  if (!kit) return [];
  const ids = [...kit.entries];
  if (draft.kitChoice !== null && kit.choose.includes(draft.kitChoice)) ids.push(draft.kitChoice);
  return ids
    .map((id) => lookup(id))
    .filter((entry): entry is CompendiumEntry => entry !== undefined)
    .map((entry) => kitLine(entry));
}

/** Id wpisów katalogu, które pakiet tej Roli może położyć — z wyborami „lub”. */
export function creationKitEntryIds(
  draft: Pick<CpredCreationDraft, 'method' | 'roleId'>,
  data: Pick<CpredCreationData, 'roleKits' | 'edgerunnerKits'>,
): string[] {
  const edgerunner = creationEdgerunnerKitOf(draft, data);
  if (edgerunner) return [...new Set(edgerunner.slots.flat(2).map((item) => item.id))];
  const kit = creationRoleKitOf(draft, data);
  return kit ? [...kit.entries, ...kit.choose] : [];
}

/**
 * Wiersze karty z wyposażenia Roli — jedno źródło dla `creationOutcome`
 * i `creation:finish`, tak jak `purchasedSheetRow` dla koszyka. Broń i pancerz
 * idą sztuka po sztuce (dwie kurtki to od 24.11.2026 jedna z kapturem), sprzęt jednym
 * wierszem z licznikiem, amunicja pudełkiem paczek (etap 71g1).
 */
export function creationKitSheetRows(
  lines: readonly CpredCreationKitLine[],
  lookup: (entryId: string) => CompendiumEntry | undefined,
  compendium: Pick<CompendiumRegistry, 'weaponTypeById'>,
  nextRowId: () => string,
): PurchasedRow[] {
  const rows: PurchasedRow[] = [];
  for (const line of lines) {
    if (!line.onSheet) continue;
    const entry = lookup(line.entryId);
    if (!entry) continue;
    if (entry.category === 'ammo') {
      const type = line.weaponTypeId ? compendium.weaponTypeById.get(line.weaponTypeId) : undefined;
      const box = type
        ? cpredPurchasedAmmoRow(toAmmoProfile(entry), type, line.qty, nextRowId())
        : null;
      if (box) rows.push({ list: 'gear', row: box });
      continue;
    }
    const resolved = entry.category === 'weapon' ? resolveWeapon(entry, compendium) : null;
    // Pakiet z podręcznika daje kurtkę „×2” — na korpus i na głowę. Od zasady
    // domowej z 24.11.2026 to jedna sztuka z kapturem, więc para to jeden wiersz.
    const hooded = entry.category === 'armor' && armorFitsHeadAndBody(entry.locations);
    const copies =
      entry.category === 'weapon' || entry.category === 'armor'
        ? hooded
          ? Math.ceil(line.qty / 2)
          : line.qty
        : 1;
    for (let copy = 0; copy < copies; copy += 1) {
      const worn = rows.flatMap((done) => (done.list === 'armor' ? [done.row] : []));
      const row = purchasedSheetRow(entry, resolved, nextRowId(), worn);
      if (!row) continue;
      if (row.list === 'gear' && line.qty > 1) {
        rows.push({ list: 'gear', row: { ...row.row, qty: row.row.qty * line.qty } });
      } else rows.push(row);
    }
  }
  return rows;
}

/**
 * Wybory „lub” pakietu Krawędziarza (etap 71g1): numer slotu z kilkoma
 * alternatywami → numer alternatywy. Łata niesie całą mapę. Bez `lenient` zła
 * para unieważnia łatę (null), z nim — przy odczycie szkicu — po cichu wypada.
 */
export function readKitPicks(
  raw: unknown,
  draft: Pick<CpredCreationDraft, 'method' | 'roleId'>,
  data: Pick<CpredCreationData, 'edgerunnerKits'>,
  lenient = false,
): Record<string, number> | null {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) return lenient ? {} : null;
  const kit = creationEdgerunnerKitOf(draft, data);
  const picks: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const slot = /^\d+$/.test(key) ? kit?.slots[Number(key)] : undefined;
    const fits = slot !== undefined && slot.length > 1 && isInteger(value) && value >= 0;
    if (!fits || value >= slot.length) {
      if (lenient) continue;
      return null;
    }
    picks[key] = value;
  }
  return picks;
}

/** „Strój z pakietu Roli: …” — notatka karty Krawędziarza; pusta bez stroju w danych. */
export function creationKitClothingNote(
  draft: Pick<CpredCreationDraft, 'method' | 'roleId'>,
  data: Pick<CpredCreationData, 'edgerunnerKits'>,
): string {
  const clothing = creationEdgerunnerKitOf(draft, data)?.clothing ?? '';
  return clothing ? `Strój z pakietu Roli: ${clothing}.` : '';
}
