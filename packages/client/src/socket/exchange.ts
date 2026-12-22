import type {
  ContainerConfigPayload,
  ContainerCreatePayload,
  ContainerCreateResult,
  ContainerOpenPayload,
  ContainerOpenResult,
  ContainerPutPayload,
  ExchangeCounterpartsPayload,
  ExchangeCounterpartsResult,
  InventoryDropPayload,
  InventoryDropResult,
  InventoryGivePayload,
  InventoryGiveResult,
  InventoryRespondPayload,
  InventoryTakePayload,
  MerchantAnimalPayload,
  MerchantConfigPayload,
  MerchantConfigResult,
  MerchantDealPayload,
  MerchantDealResult,
  MerchantListResult,
  MerchantRowPayload,
  MerchantViewResult,
  TradeAcceptPayload,
  TradeInvitePayload,
  TradeListResult,
  TradeOfferPayload,
  TradeView,
} from '@vtt/shared';
import {
  CPRED_ANIMAL_STOCK_MAX,
  CPRED_FIELD_CUT_BLOCK_MESSAGES,
  CPRED_MERCHANT_PROBLEM_TEXTS,
} from '@vtt/shared';
import { animalRefusalText } from '../animal-errors.js';
import { useExchangeStore } from '../stores/exchangeStore.js';
import { emitSceneAck } from './connection.js';
import type { RefusalTable } from './refusal-texts.js';
import { common, refusalText } from './refusal-texts.js';

/** Przedmioty między kartami: przekazanie, łup, pojemniki, handel i sklepy. */

/* ------------------------------------------------------------------ *
 * Przedmioty między kartami (etap 38b)
 * ------------------------------------------------------------------ */

/** Z kim mogę teraz coś wymienić — jedna lista okna „Wymiana” (etap 46a). */
export const fetchExchangeCounterparts = (payload: ExchangeCounterpartsPayload) =>
  emitSceneAck<ExchangeCounterpartsResult>('exchange:counterparts', payload);

/** „Oddaj" — na kartę z właścicielem wchodzi jako propozycja do przyjęcia. */
export const giveInventory = (payload: InventoryGivePayload) =>
  emitSceneAck<InventoryGiveResult>('inventory:give', payload);

/** „Zabierz" — łup z figury, która leży albo nie żyje. Bez pytania nikogo. */
export const takeInventory = (payload: InventoryTakePayload) =>
  emitSceneAck<{ messageId: number }>('inventory:take', payload);

/* ----- Pojemniki (etap 46b) ----- */

/** MG: skrzynia, bagażnik albo schowek w punkcie mapy — karta z figurą. */
export const createContainer = (payload: ContainerCreatePayload) =>
  emitSceneAck<ContainerCreateResult>('container:create', payload);

/** MG: zamek, PT, Umiejętności, „Wydaj klucz”, „Pozwól spróbować znowu”. */
export const configContainer = (payload: ContainerConfigPayload) =>
  emitSceneAck('container:config', payload);

/** „Otwórz” / „Otwórz zamek” — kliknięcie, klucz albo wezwanie do Testu zamka. */
export const openContainer = (payload: ContainerOpenPayload) =>
  emitSceneAck<ContainerOpenResult>('container:open', payload);

/** „→” — z mojej karty do otwartego pojemnika w zasięgu ręki. */
export const putIntoContainer = (payload: ContainerPutPayload) =>
  emitSceneAck<{ messageId: number }>('container:put', payload);

/**
 * Etap 80: „🔪 Wytnij” w Przeszukaniu — serwer wzywa do Testu WOLA +
 * Koncentracja; kubek otwiera się z wezwania, wynik rozlicza serwer.
 */
export const cutChrome = (payload: { characterId: string; tokenId: string; rowId: string }) =>
  emitSceneAck<{ callMessageId: number }>('chrome:cut', payload);

/** Wiersz z karty na mapę — nowy „Stos” albo dołożenie do stosu na tym polu. */
export const dropInventory = (payload: InventoryDropPayload) =>
  emitSceneAck<InventoryDropResult>('inventory:drop', payload);

/** „Przyjmij" / „Odrzuć" / „Wycofaj" na karcie przekazania. */
export const respondInventory = (messageId: number, accept: boolean) =>
  emitSceneAck('inventory:respond', { messageId, accept } satisfies InventoryRespondPayload);

/* ----- Handel (etap 38c) ----- */

export const inviteTrade = (payload: TradeInvitePayload) =>
  emitSceneAck<{ trade: TradeView }>('trade:invite', payload);

/** `agreeVersion` (64a): przyjęcie razem ze zgodą na to, co zaproszony widział w doku. */
export const respondTrade = (tradeId: string, accept: boolean, agreeVersion?: number) =>
  emitSceneAck('trade:respond', {
    tradeId,
    accept,
    ...(agreeVersion !== undefined ? { agree: true, version: agreeVersion } : {}),
  });

export const offerTrade = (payload: TradeOfferPayload) => emitSceneAck('trade:offer', payload);

export const acceptTrade = (payload: TradeAcceptPayload) => emitSceneAck('trade:accept', payload);

export const cancelTrade = (tradeId: string) => emitSceneAck('trade:cancel', { tradeId });

export const listTrades = () => emitSceneAck<TradeListResult>('trade:list', undefined);

/* ----- Sklepy (etap 46a) ----- */

export const listMerchants = () => emitSceneAck<MerchantListResult>('merchant:list', undefined);

/** Półka dla tego widza — serwer zapisuje go jako oglądającego (`merchant:update`). */
export const viewMerchant = (merchantId: string) =>
  emitSceneAck<MerchantViewResult>('merchant:view', { merchantId });

/** „Zapłać” — koszyk i pole sprzedaży w jednej transakcji, z sumą pokazaną w oknie. */
export const dealMerchant = (payload: MerchantDealPayload) =>
  emitSceneAck<MerchantDealResult>('merchant:deal', payload);

/** MG: karta NPC-a staje się handlarzem, zmienia ustawienia albo przestaje nim być (`null`). */
export const configMerchant = (payload: MerchantConfigPayload) =>
  emitSceneAck<MerchantConfigResult>('merchant:config', payload);

/** MG: „∞”, „ukryty” i cena przy jednym wierszu towaru; `overlay: null` zdejmuje nakładkę. */
export const setMerchantRow = (payload: MerchantRowPayload) =>
  emitSceneAck('merchant:row', payload);

/** MG: zwierzę na ladzie (etap 87) — dołożenie, zmiana albo zdjęcie (`animal: null`). */
export const setMerchantAnimal = (payload: MerchantAnimalPayload) =>
  emitSceneAck('merchant:animal', payload);

/**
 * Lista sklepów dla doku i ekranu „Między sesjami” oraz ponowne obejrzenie
 * półek, które klient trzyma — serwer zapomina oglądających przy rozłączeniu,
 * więc po `state:sync` bez tego okno zostałoby z półką, która się nie odświeża.
 */
export function refreshMerchants(): void {
  void listMerchants().then((ack) =>
    useExchangeStore.getState().setShops(ack.ok ? (ack.data?.merchants ?? []) : []),
  );
  for (const merchantId of Object.keys(useExchangeStore.getState().shelves)) {
    void viewMerchant(merchantId).then((ack) => {
      if (ack.ok && ack.data) useExchangeStore.getState().applyShelf(ack.data.merchant);
      else useExchangeStore.getState().dropShelf(merchantId);
    });
  }
}

const MERCHANT_REFUSALS: RefusalTable = {
  ...common('COMBAT_LOCKED'),
  MERCHANT_NOT_FOUND: 'Tego sklepu tu nie ma.',
  MERCHANT_CLOSED: 'Sklep jest zamknięty — handlarz teraz nie obsługuje.',
  QUOTE_CHANGED:
    'Ceny albo towar zmieniły się, zanim zapłaciłeś — sprawdź nową sumę i zapłać jeszcze raz.',
  OUT_OF_REACH: 'Za daleko — do handlarza trzeba podejść na wyciągnięcie ręki.',
  SESSION_NOT_RUNNING: 'Ten sklep działa tylko w trakcie sesji.',
  NOT_NPC: 'Sklepem może być wyłącznie karta NPC-a.',
  PORTRAIT_TAKEN: 'Ten portret już ktoś nosi — każde zwierzę ma własny.',
  TOO_MANY_ANIMALS: `Na ladzie mieści się najwyżej ${CPRED_ANIMAL_STOCK_MAX} zwierząt.`,
};

/** Polskie komunikaty odmowy sklepu; kody wyceny mówią zdaniami z `shared`. */
export function merchantErrorText(code: string): string {
  return (
    animalRefusalText(code) ??
    refusalText(code, MERCHANT_REFUSALS, CPRED_MERCHANT_PROBLEM_TEXTS) ??
    inventoryErrorText(code)
  );
}

/** Ślad po zakończonym handlu: „Wymienione: A ⇄ B” albo „Handel przerwany — kto (dlaczego)”. */
export function tradeClosedText(trade: TradeView): string {
  if (trade.status === 'done') return `Wymienione: ${trade.sides[0].name} ⇄ ${trade.sides[1].name}`;
  const by = trade.closedBy ? ` — ${trade.closedBy}` : '';
  const why =
    trade.status === 'cancelled' && trade.notice ? ` (${tradeErrorText(trade.notice)})` : '';
  return `Handel przerwany${by}${why}`;
}

const TRADE_REFUSALS: RefusalTable = {
  ...common('CHARACTER_AWAITING_GM'),
  TRADE_NOT_FOUND: 'Tego handlu już nie ma.',
  TRADE_NOT_OPEN:
    'Ten handel nie jest otwarty — czeka na przyjęcie zaproszenia albo już się skończył.',
  TRADE_CHANGED: 'Pole wymiany zmieniło się przed twoją zgodą — sprawdź je jeszcze raz.',
  TRADE_EMPTY: 'Oba pola wymiany są puste — nie ma na co się zgadzać.',
  TRADE_BUSY: 'Wymiana właśnie się wykonuje.',
  TRADE_FAILED: 'Wymiana nie zapisała się — nic się nie zmieniło. Spróbujcie jeszcze raz.',
  CHARACTER_BUSY: 'Któraś z tych kart już handluje — najpierw trzeba skończyć tamten handel.',
  SAME_OPERATOR: 'Obie karty prowadzisz ty — do tego służy przekazanie w oknie „Wymiana".',
  OFFER_STALE:
    'Coś z pola wymiany zmieniło się na karcie (zużyte, zdjęte, wystrzelane) — popraw ofertę i zgódźcie się jeszcze raz.',
  OWNER_CHANGED: 'Karta zmieniła właściciela w trakcie handlu — handel przerwany.',
  NOT_YOURS: 'To nie twoja strona handlu.',
};

/** Polskie komunikaty odmowy przy handlu — wspólne kody z 38b idą przez `inventoryErrorText`. */
export function tradeErrorText(code: string): string {
  return animalRefusalText(code) ?? refusalText(code, TRADE_REFUSALS) ?? inventoryErrorText(code);
}

const INVENTORY_REFUSALS: RefusalTable = {
  ...common('CHARACTER_AWAITING_GM', 'NOT_ON_SCENE'),
  CHARACTER_NOT_FOUND: 'Nie ma takiej karty w tej kampanii.',
  TOKEN_NOT_FOUND: 'Nie ma takiej figury na scenie.',
  NO_SHEET: 'Ta figura nie ma karty, więc nie ma czego przeszukać.',
  NOT_YOURS: 'Z karty innego gracza przenosi wyłącznie MG.',
  STILL_STANDING: 'Ta figura stoi na nogach — przeszukać da się dopiero leżącą albo martwą.',
  OUT_OF_REACH: 'Za daleko — przedmiot podaje się na wyciągnięcie ręki.',
  ITEM_NOT_FOUND: 'Tej pozycji już nie ma na karcie źródłowej.',
  BAD_QTY: 'Zła ilość — nie da się przenieść więcej, niż jest.',
  TOO_MANY_ROWS: 'Karta odbiorcy nie ma już miejsca na kolejne pozycje.',
  NO_ITEMS: 'Nie wskazano, co przenieść.',
  NOT_ENOUGH_EDDIES: 'Na karcie źródłowej nie ma tylu eurodolców.',
  OFFER_NOT_FOUND: 'Nie znalazłem tej propozycji na czacie.',
  OFFER_CLOSED: 'Ta propozycja jest już zamknięta.',
  OFFER_NOT_YOURS: 'To nie jest twoja decyzja.',
  // Etap 46b — pojemniki i stos.
  NOT_A_CONTAINER: 'Ta figura nie jest pojemnikiem.',
  CONTAINER_LOCKED: 'Pojemnik jest zamknięty — najpierw go otwórz.',
  LOCK_TRIED:
    'Ta postać już próbowała otworzyć ten zamek i się nie udało. Spróbować znowu pozwala MG.',
  LOCK_SKILL: 'Tego zamka nie otworzysz tą Umiejętnością.',
  LOCK_KEY_ONLY: 'Tego zamka nie da się otworzyć bez klucza.',
  // Etap 80 — chrom wycięty w terenie.
  IN_COMBAT: CPRED_FIELD_CUT_BLOCK_MESSAGES.IN_COMBAT,
  ALREADY_TRIED: CPRED_FIELD_CUT_BLOCK_MESSAGES.ALREADY_TRIED,
  HAS_OPTIONS: CPRED_FIELD_CUT_BLOCK_MESSAGES.HAS_OPTIONS,
  ROW_NOT_FOUND: 'Tego wszczepu już nie ma w ciele.',
  TOO_MANY_PILES: 'Na tej scenie leży już za dużo stosów i pojemników — pozbierajcie coś najpierw.',
  BAD_REQUEST: 'Tego nie da się tak zrobić.',
};

/** Polskie komunikaty odmowy przy przenoszeniu przedmiotów (etap 38b). */
export function inventoryErrorText(code: string): string {
  return (
    animalRefusalText(code) ?? refusalText(code, INVENTORY_REFUSALS) ?? `Błąd przenoszenia: ${code}`
  );
}
