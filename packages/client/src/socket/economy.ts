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
import { emitEconomy, socket } from './connection.js';
import { CHARACTER_AWAITING_GM_TEXT, COMBAT_LOCKED_TEXT } from './refusal-texts.js';

/** Portfel, zakupy z Kompendium i poziom sklepu. */

/* ------------------------------------------------------------------ *
 * Eddies (stage 23b)
 *
 * Every one of these is an ack call rather than fire-and-forget: a wallet
 * refuses (no money, no price, a full sheet), and a refusal the user does not
 * see is a purchase they think went through.
 * ------------------------------------------------------------------ */

/** Polish text for a refusal of any of the `economy:*` events. */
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

export function economyErrorText(code: string | undefined): string {
  const animal = animalRefusalText(code);
  if (animal) return animal;
  if (code === 'COMBAT_LOCKED') return COMBAT_LOCKED_TEXT;
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  const locked = shopTierErrorText(code);
  if (locked) return locked;
  switch (code) {
    case 'NOT_ENOUGH_EDDIES':
      return 'Za mało eurodolców.';
    case 'NO_PRICE':
      return 'Ten wpis nie ma ceny — uzupełnij ją w kompendium albo podaj własną.';
    case 'NOT_PURCHASABLE':
      return 'Tego wpisu nie kupuje się w ten sposób.';
    case 'AMMO_CALIBRE_REQUIRED':
      return 'Wybierz kaliber — amunicję kupuje się do konkretnej broni.';
    case 'AMMO_MISMATCH':
      return 'Ten nabój nie pasuje do wybranego kalibru.';
    case 'ENTRY_NOT_FOUND':
      return 'Nie znalazłem tego wpisu w kompendium.';
    case 'TOO_MANY_ROWS':
      return 'Ta lista na karcie jest pełna.';
    case 'CHARACTER_NOT_FOUND':
      return 'Nie ma takiej postaci w tej kampanii.';
    case 'FORBIDDEN':
      return 'Tylko MG może to zrobić.';
    case 'BAD_REQUEST':
      return 'Nieprawidłowa kwota.';
    case 'OFFLINE':
    case 'NOT_CONNECTED':
      return 'Brak połączenia z serwerem.';
    default:
      return 'Nie udało się wykonać operacji na eurodolcach.';
  }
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
  return new Promise((resolve) => {
    if (!socket) {
      resolve({ ok: false, error: 'OFFLINE' });
      return;
    }
    socket.emit('compendium:upsert', { entry }, (ack: SocketAck<CompendiumEntry>) => resolve(ack));
  });
}

/** GM: moves the campaign's shop tier (stage 25c); everyone hears about it. */
export function setShopTier(tier: number): Promise<SocketAck<{ tier: number }>> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve({ ok: false, error: 'OFFLINE' });
      return;
    }
    socket.emit('shop:tier', { tier }, (ack: SocketAck<{ tier: number }>) => resolve(ack));
  });
}

/** GM: „Zakupy z katalogu: wszędzie / tylko u handlarzy” (etap 46a). */
export function setCatalogShopping(
  mode: CatalogShopping,
): Promise<SocketAck<CatalogShoppingPayload>> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve({ ok: false, error: 'OFFLINE' });
      return;
    }
    socket.emit('campaign:catalog-shopping', { mode }, (ack: SocketAck<CatalogShoppingPayload>) =>
      resolve(ack),
    );
  });
}

/** GM: one entry's availability in this campaign; `null` = back to automatic. */
export function setShopEntryTier(
  entryId: string,
  tier: number | null,
): Promise<SocketAck<{ entryId: string; tier: number | null }>> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve({ ok: false, error: 'OFFLINE' });
      return;
    }
    socket.emit(
      'shop:entry-tier',
      { entryId, tier },
      (ack: SocketAck<{ entryId: string; tier: number | null }>) => resolve(ack),
    );
  });
}

/** GM: removes one of the campaign's own entries (imported data is read-only). */
export function deleteCompendiumEntry(id: string): Promise<SocketAck> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve({ ok: false, error: 'OFFLINE' });
      return;
    }
    socket.emit('compendium:delete', { id }, (ack: SocketAck) => resolve(ack));
  });
}
