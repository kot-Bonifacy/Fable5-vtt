import type {
  CatalogShopping,
  CatalogShoppingPayload,
  CompendiumEntry,
  EconomyAdjustPayload,
  EconomyBuyPayload,
  EconomyHistoryResult,
  EconomySettlePayload,
  EconomyTransferPayload,
  SocketAck,
} from '@vtt/shared';
import { clampShopTier, shopTierRefusalText } from '@vtt/shared';
import { animalRefusalText } from '../animal-errors.js';
import { flushCharacterSave } from './characters.js';
import { emitDirect, emitEconomy } from './connection.js';
import type { RefusalTable } from './refusal-texts.js';
import { common, refusalText } from './refusal-texts.js';

/** Portfel, zakupy z Kompendium i poziom sklepu. */

/* ------------------------------------------------------------------ *
 * Eddies (stage 23b)
 *
 * Every one of these is an ack call rather than fire-and-forget: a wallet
 * refuses (no money, no price, a full sheet), and a refusal the user does not
 * see is a purchase they think went through.
 * ------------------------------------------------------------------ */

/**
 * „SHOP_TIER_LOCKED:3:1" — the item's own level and the campaign's, in one
 * code. Both numbers travel because „nie wolno" alone sends the player to ask
 * the GM without knowing what to ask for.
 */
export function shopTierErrorText(code: string | undefined): string | null {
  if (!code?.startsWith('SHOP_TIER_LOCKED')) return null;
  const [, entryTier, unlocked] = code.split(':');
  const wanted = clampShopTier(Number(entryTier));
  const open = clampShopTier(Number(unlocked));
  return `Poza zasięgiem sklepu. ${shopTierRefusalText(wanted, open)}`;
}

const ECONOMY_REFUSALS: RefusalTable = {
  ...common(
    'COMBAT_LOCKED',
    'CHARACTER_AWAITING_GM',
    'AMMO_CALIBRE_REQUIRED',
    'AMMO_MISMATCH',
    'ENTRY_NOT_FOUND',
    'CHARACTER_NOT_FOUND',
    'OFFLINE',
    'NOT_CONNECTED',
  ),
  NOT_ENOUGH_EDDIES: 'Za mało eurodolców.',
  NO_PRICE: 'Ten wpis nie ma ceny — uzupełnij ją w kompendium albo podaj własną.',
  NOT_PURCHASABLE: 'Tego wpisu nie kupuje się w ten sposób.',
  TOO_MANY_ROWS: 'Ta lista na karcie jest pełna.',
  FORBIDDEN: 'Tylko MG może to zrobić.',
  BAD_REQUEST: 'Nieprawidłowa kwota.',
};

/** Polish text for a refusal of any of the `economy:*` events. */
export function economyErrorText(code: string | undefined): string {
  return (
    shopTierErrorText(code) ??
    animalRefusalText(code) ??
    refusalText(code, ECONOMY_REFUSALS) ??
    'Nie udało się wykonać operacji na eurodolcach.'
  );
}

/** Buys one catalogue entry: the price leaves the wallet, the row lands. */
export function buyCompendiumEntry(
  payload: EconomyBuyPayload,
): Promise<SocketAck<{ balance: number }>> {
  // Anything buffered would otherwise land after the server's own write and
  // overwrite the freshly charged balance with the pre-purchase one.
  flushCharacterSave(payload.characterId);
  return emitEconomy('economy:buy', payload);
}

export function transferEddies(
  payload: EconomyTransferPayload,
): Promise<SocketAck<{ balance: number }>> {
  flushCharacterSave(payload.fromCharacterId);
  return emitEconomy('economy:transfer', payload);
}

/** GM only: sets a balance outright, leaving a „korekta MG" in the audit. */
export function adjustEddies(
  payload: EconomyAdjustPayload,
): Promise<SocketAck<{ balance: number }>> {
  flushCharacterSave(payload.characterId);
  return emitEconomy('economy:adjust', payload);
}

/** GM only: the first of the month for every character with a Lifestyle. */
export function settleMonth(
  payload: EconomySettlePayload = {},
): Promise<SocketAck<{ charged: number; shortfall: number; settled: number; skipped: number }>> {
  return emitEconomy('economy:settle', payload);
}

/** The audit of one wallet — newest first — plus who it can pay. */
export function fetchLedger(characterId: string): Promise<SocketAck<EconomyHistoryResult>> {
  return emitEconomy('economy:history', { characterId });
}

/** GM: creates or updates one of the campaign's own compendium entries. */
export function saveCompendiumEntry(entry: unknown): Promise<SocketAck<CompendiumEntry>> {
  return emitDirect('compendium:upsert', { entry });
}

/** GM: moves the campaign's shop tier (stage 25c); everyone hears about it. */
export function setShopTier(tier: number): Promise<SocketAck<{ tier: number }>> {
  return emitDirect('shop:tier', { tier });
}

/** GM: „Zakupy z katalogu: wszędzie / tylko u handlarzy” (etap 46a). */
export function setCatalogShopping(
  mode: CatalogShopping,
): Promise<SocketAck<CatalogShoppingPayload>> {
  return emitDirect('campaign:catalog-shopping', { mode });
}

/** GM: one entry's availability in this campaign; `null` = back to automatic. */
export function setShopEntryTier(
  entryId: string,
  tier: number | null,
): Promise<SocketAck<{ entryId: string; tier: number | null }>> {
  return emitDirect('shop:entry-tier', { entryId, tier });
}

/** GM: removes one of the campaign's own entries (imported data is read-only). */
export function deleteCompendiumEntry(id: string): Promise<SocketAck> {
  return emitDirect('compendium:delete', { id });
}
