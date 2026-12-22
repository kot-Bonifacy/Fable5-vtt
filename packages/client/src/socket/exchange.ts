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
import { CHARACTER_AWAITING_GM_TEXT, COMBAT_LOCKED_TEXT } from './refusal-texts.js';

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

/** Polskie komunikaty odmowy sklepu; kody wyceny mówią zdaniami z `shared`. */
export function merchantErrorText(code: string): string {
  const animal = animalRefusalText(code);
  if (animal) return animal;
  if (code === 'COMBAT_LOCKED') return COMBAT_LOCKED_TEXT;
  if (code in CPRED_MERCHANT_PROBLEM_TEXTS) {
    return CPRED_MERCHANT_PROBLEM_TEXTS[code as keyof typeof CPRED_MERCHANT_PROBLEM_TEXTS];
  }
  switch (code) {
    case 'MERCHANT_NOT_FOUND':
      return 'Tego sklepu tu nie ma.';
    case 'MERCHANT_CLOSED':
      return 'Sklep jest zamknięty — handlarz teraz nie obsługuje.';
    case 'QUOTE_CHANGED':
      return 'Ceny albo towar zmieniły się, zanim zapłaciłeś — sprawdź nową sumę i zapłać jeszcze raz.';
    case 'OUT_OF_REACH':
      return 'Za daleko — do handlarza trzeba podejść na wyciągnięcie ręki.';
    case 'SESSION_NOT_RUNNING':
      return 'Ten sklep działa tylko w trakcie sesji.';
    case 'NOT_NPC':
      return 'Sklepem może być wyłącznie karta NPC-a.';
    case 'PORTRAIT_TAKEN':
      return 'Ten portret już ktoś nosi — każde zwierzę ma własny.';
    case 'TOO_MANY_ANIMALS':
      return `Na ladzie mieści się najwyżej ${CPRED_ANIMAL_STOCK_MAX} zwierząt.`;
    default:
      return inventoryErrorText(code);
  }
}

/** Polskie komunikaty odmowy przy handlu — wspólne kody z 38b idą przez `inventoryErrorText`. */
/** Ślad po zakończonym handlu: „Wymienione: A ⇄ B” albo „Handel przerwany — kto (dlaczego)”. */
export function tradeClosedText(trade: TradeView): string {
  if (trade.status === 'done') return `Wymienione: ${trade.sides[0].name} ⇄ ${trade.sides[1].name}`;
  const by = trade.closedBy ? ` — ${trade.closedBy}` : '';
  const why =
    trade.status === 'cancelled' && trade.notice ? ` (${tradeErrorText(trade.notice)})` : '';
  return `Handel przerwany${by}${why}`;
}

export function tradeErrorText(code: string): string {
  const animal = animalRefusalText(code);
  if (animal) return animal;
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'TRADE_NOT_FOUND':
      return 'Tego handlu już nie ma.';
    case 'TRADE_NOT_OPEN':
      return 'Ten handel nie jest otwarty — czeka na przyjęcie zaproszenia albo już się skończył.';
    case 'TRADE_CHANGED':
      return 'Pole wymiany zmieniło się przed twoją zgodą — sprawdź je jeszcze raz.';
    case 'TRADE_EMPTY':
      return 'Oba pola wymiany są puste — nie ma na co się zgadzać.';
    case 'TRADE_BUSY':
      return 'Wymiana właśnie się wykonuje.';
    case 'TRADE_FAILED':
      return 'Wymiana nie zapisała się — nic się nie zmieniło. Spróbujcie jeszcze raz.';
    case 'CHARACTER_BUSY':
      return 'Któraś z tych kart już handluje — najpierw trzeba skończyć tamten handel.';
    case 'SAME_OPERATOR':
      return 'Obie karty prowadzisz ty — do tego służy przekazanie w oknie „Wymiana".';
    case 'OFFER_STALE':
      return 'Coś z pola wymiany zmieniło się na karcie (zużyte, zdjęte, wystrzelane) — popraw ofertę i zgódźcie się jeszcze raz.';
    case 'OWNER_CHANGED':
      return 'Karta zmieniła właściciela w trakcie handlu — handel przerwany.';
    case 'NOT_YOURS':
      return 'To nie twoja strona handlu.';
    default:
      return inventoryErrorText(code);
  }
}

/** Polskie komunikaty odmowy przy przenoszeniu przedmiotów (etap 38b). */
export function inventoryErrorText(code: string): string {
  const animal = animalRefusalText(code);
  if (animal) return animal;
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'CHARACTER_NOT_FOUND':
      return 'Nie ma takiej karty w tej kampanii.';
    case 'TOKEN_NOT_FOUND':
      return 'Nie ma takiej figury na scenie.';
    case 'NO_SHEET':
      return 'Ta figura nie ma karty, więc nie ma czego przeszukać.';
    case 'NOT_YOURS':
      return 'Z karty innego gracza przenosi wyłącznie MG.';
    case 'STILL_STANDING':
      return 'Ta figura stoi na nogach — przeszukać da się dopiero leżącą albo martwą.';
    case 'NOT_ON_SCENE':
      return 'Twoja figura nie stoi na tej scenie.';
    case 'OUT_OF_REACH':
      return 'Za daleko — przedmiot podaje się na wyciągnięcie ręki.';
    case 'ITEM_NOT_FOUND':
      return 'Tej pozycji już nie ma na karcie źródłowej.';
    case 'BAD_QTY':
      return 'Zła ilość — nie da się przenieść więcej, niż jest.';
    case 'TOO_MANY_ROWS':
      return 'Karta odbiorcy nie ma już miejsca na kolejne pozycje.';
    case 'NO_ITEMS':
      return 'Nie wskazano, co przenieść.';
    case 'NOT_ENOUGH_EDDIES':
      return 'Na karcie źródłowej nie ma tylu eurodolców.';
    case 'OFFER_NOT_FOUND':
      return 'Nie znalazłem tej propozycji na czacie.';
    case 'OFFER_CLOSED':
      return 'Ta propozycja jest już zamknięta.';
    case 'OFFER_NOT_YOURS':
      return 'To nie jest twoja decyzja.';
    // Etap 46b — pojemniki i stos.
    case 'NOT_A_CONTAINER':
      return 'Ta figura nie jest pojemnikiem.';
    case 'CONTAINER_LOCKED':
      return 'Pojemnik jest zamknięty — najpierw go otwórz.';
    case 'LOCK_TRIED':
      return 'Ta postać już próbowała otworzyć ten zamek i się nie udało. Spróbować znowu pozwala MG.';
    case 'LOCK_SKILL':
      return 'Tego zamka nie otworzysz tą Umiejętnością.';
    case 'LOCK_KEY_ONLY':
      return 'Tego zamka nie da się otworzyć bez klucza.';
    // Etap 80 — chrom wycięty w terenie.
    case 'IN_COMBAT':
    case 'ALREADY_TRIED':
    case 'HAS_OPTIONS':
      return CPRED_FIELD_CUT_BLOCK_MESSAGES[code];
    case 'ROW_NOT_FOUND':
      return 'Tego wszczepu już nie ma w ciele.';
    case 'TOO_MANY_PILES':
      return 'Na tej scenie leży już za dużo stosów i pojemników — pozbierajcie coś najpierw.';
    case 'BAD_REQUEST':
      return 'Tego nie da się tak zrobić.';
    default:
      return `Błąd przenoszenia: ${code}`;
  }
}
