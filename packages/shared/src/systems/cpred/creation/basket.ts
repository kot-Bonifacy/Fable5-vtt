import { cpredAmmoPatternCounted } from '../ammo.js';
import { cpredPurchasedAmmoRow } from '../ammostock.js';
import { type CompendiumEntry, type CompendiumRegistry, toAmmoProfile } from '../compendium.js';
import { entryPrice } from '../economy.js';
import { isInteger } from '../sheet/readers.js';
import { type CreationShopRules, creationShopVerdict } from '../shop.js';
import type { CpredCreationData } from './data.js';
import { CREATION_PURCHASE_QTY_MAX, type CpredCreationDraft } from './draft.js';

/* ─────────────────────────── wyposażenie startowe ─────────────────────────── */

/** One line of the basket, priced from the catalogue the server holds. */
export interface CpredCreationPurchase {
  /** Klucz koszyka — id wpisu, a dla amunicji `id@typ broni` (`creationBasketKey`). */
  entryId: string;
  name: string;
  /** Sztuki — a dla amunicji paczki (s. 344: 10 naboi albo 1 granat). */
  qty: number;
  /** Price of one copy. */
  price: number;
  total: number;
}

/**
 * Klucz koszyka (etap 46c). Zwykły towar to id wpisu, a amunicja — id wpisu
 * i typu broni, który wyznacza kaliber: „przeciwpancerna do pistoletu”
 * i „przeciwpancerna do karabinu” to dwa wiersze koszyka i dwa pudełka.
 */
export function creationBasketKey(entryId: string, weaponTypeId?: string | null): string {
  return weaponTypeId ? `${entryId}@${weaponTypeId}` : entryId;
}

/** Odwrotność `creationBasketKey`. */
export function creationBasketEntry(key: string): { entryId: string; weaponTypeId: string | null } {
  const at = key.indexOf('@');
  return at === -1
    ? { entryId: key, weaponTypeId: null }
    : { entryId: key.slice(0, at), weaponTypeId: key.slice(at + 1) || null };
}

/** Eddies this method starts with — the shopping money, without the fashion half. */
export function creationBudget(data: CpredCreationData, draft: CpredCreationDraft): number {
  return draft.method === 'complete' ? data.budgets.complete : data.budgets.edgerunner;
}

/**
 * The basket as lines, in catalogue order of whatever the lookup hands back.
 * An entry the catalogue no longer knows, or one that lost its price, is
 * dropped: the wizard must not bill for a row it cannot show.
 */
export function creationPurchases(
  draft: CpredCreationDraft,
  lookup: (entryId: string) => CompendiumEntry | undefined,
  /** Typy broni — wtedy wiersz amunicji mówi kaliber („… · C. Pistolet”). */
  weaponTypeById?: CompendiumRegistry['weaponTypeById'],
): CpredCreationPurchase[] {
  const lines: CpredCreationPurchase[] = [];
  for (const [key, qty] of Object.entries(draft.purchases)) {
    if (!isInteger(qty) || qty <= 0) continue;
    const { entryId, weaponTypeId } = creationBasketEntry(key);
    const entry = lookup(entryId);
    if (!entry) continue;
    // Amunicja bez kalibru nie jest towarem (`AMMO_CALIBRE_REQUIRED`).
    if ((entry.category === 'ammo') !== (weaponTypeId !== null)) continue;
    // Kule, śrut i strzały się nie kończą (23.10) — linia z koszyka sprzed
    // zmiany nie kosztuje ani grosza, zamiast odmówić całemu „Utwórz postać”.
    // Bez typów broni rozstrzyga sam wpis (nie ma granatów ani rakiet).
    if (entry.category === 'ammo') {
      const profile = toAmmoProfile(entry);
      const type = weaponTypeId ? weaponTypeById?.get(weaponTypeId) : undefined;
      const stocked = type
        ? cpredPurchasedAmmoRow(profile, type, 1, 'probe') !== null
        : profile.patterns.some(cpredAmmoPatternCounted);
      if (!stocked) continue;
    }
    const price = entryPrice(entry);
    if (price === null) continue;
    const calibre = weaponTypeId ? weaponTypeById?.get(weaponTypeId)?.ammunition : undefined;
    const name = calibre ? `${entry.name} · ${calibre}` : entry.name;
    lines.push({ entryId: key, name, qty, price, total: price * qty });
  }
  return lines;
}

export function creationSpentEddies(lines: readonly CpredCreationPurchase[]): number {
  return lines.reduce((sum, line) => sum + line.total, 0);
}

/** Catalogue and shelf rules for the starting basket (naprawa 3b). */
export interface CreationShopContext {
  lookup: (entryId: string) => CompendiumEntry | undefined;
  rules: CreationShopRules;
}

/**
 * The basket a draft of this Role may keep: rows off another Role's tool list
 * go. A row the catalogue does not know stays — `creationIssues` already asks
 * the player to take it out, and silently dropping it would hide the reason.
 */
export function creationBasketForRole(
  purchases: Readonly<Record<string, number>>,
  roleId: string | null,
  shop: CreationShopContext,
): Record<string, number> {
  return Object.fromEntries(
    Object.entries(purchases).filter(([key]) => {
      const entry = shop.lookup(creationBasketEntry(key).entryId);
      return !entry || creationShopVerdict(entry, roleId, shop.rules).allowed;
    }),
  );
}

/**
 * Reads the stored basket back. Ids are not checked against the catalogue here
 * — `creationPurchases` drops what the shop no longer sells — but the counts
 * are, so a hand-edited draft cannot bill for −3 rifles.
 */
export function readPurchases(raw: unknown): Record<string, number> {
  if (typeof raw !== 'object' || raw === null) return {};
  const purchases: Record<string, number> = {};
  for (const [entryId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (entryId.length === 0) continue;
    if (!isInteger(value) || value <= 0) continue;
    purchases[entryId] = Math.min(value, CREATION_PURCHASE_QTY_MAX);
  }
  return purchases;
}
