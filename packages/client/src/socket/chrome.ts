import type {
  CharacterCyberwarePayload,
  CharacterDeckPayload,
  CharacterView,
  ChromeOfferPayload,
  ChromeOfferResult,
  ChromeOperatePayload,
  ChromeOperateResult,
  CyberwareBodySlot,
  CyberwareRespondPayload,
  RollGesture,
  SocketAck,
} from '@vtt/shared';
import {
  CPRED_CHROME_BLOCK_MESSAGES,
  CPRED_CHROME_BUILT_IN_MESSAGES,
  cyberwareInstallRefusalMessage,
  isCyberwareInstallRefusal,
} from '@vtt/shared';
import { animalRefusalText } from '../animal-errors.js';
import { clearNotices, notifyRefusal } from '../notices.js';
import { flushCharacterSave } from './characters.js';
import { emitSceneAck, emitTableAck, socket } from './connection.js';
import type { RefusalTable } from './refusal-texts.js';
import { common, refusalText } from './refusal-texts.js';

/** Cyborgizacje, dek i zabieg u Medyka. */

const CYBERWARE_REFUSALS: RefusalTable = {
  ...common('COMBAT_LOCKED', 'CHARACTER_AWAITING_GM', 'BODY_SLOT_MISMATCH', 'OFFLINE'),
  ENTRY_NOT_FOUND: 'Nie znalazłem tej cyborgizacji w kompendium.',
  ROW_NOT_FOUND: 'Tej cyborgizacji nie ma już na karcie.',
  TOO_MANY_ROWS: 'Lista cyborgizacji jest pełna.',
  // Stage 23b: the operation is paid for before the dice are thrown.
  NOT_ENOUGH_EDDIES: 'Za mało eurodolców na wszczep i montaż.',
  NO_PRICE: 'Ten wpis nie ma ceny — uzupełnij ją w kompendium albo wybierz „Znaleziony”.',
  // Etap 48c: znaleziony wszczep to wiersz Wyposażenia.
  CYBERWARE_NOT_IN_GEAR:
    'Znalezionego wszczepu nie ma w Wyposażeniu — za samą robociznę montuje się tylko to, co postać przyniosła.',
  // Etap 79d2 (B8, #95): Czip Umiejętności bez Umiejętności nie wchodzi.
  CHIP_SKILL_REQUIRED: 'Wybierz Umiejętność, którą niesie ten czip — wybór jest przed zapłatą.',
  // Etap 79e2: broń albo dek, które Medyk wbudowuje w rękę.
  BUILT_IN_REQUIRED: CPRED_CHROME_BUILT_IN_MESSAGES.BUILT_IN_REQUIRED,
  BUILT_IN_MISMATCH: CPRED_CHROME_BUILT_IN_MESSAGES.BUILT_IN_MISMATCH,
  NO_MELEE_TO_BUILD_IN: CPRED_CHROME_BLOCK_MESSAGES.NO_MELEE_TO_BUILD_IN,
  NO_RANGED_TO_BUILD_IN: CPRED_CHROME_BLOCK_MESSAGES.NO_RANGED_TO_BUILD_IN,
  NO_DECK_TO_BUILD_IN: CPRED_CHROME_BLOCK_MESSAGES.NO_DECK_TO_BUILD_IN,
  CARRIER_WEAPON_NOT_FOUND: 'Tej broni nie ma już na liście — otwórz okno jeszcze raz.',
  CARRIER_WEAPON_DOES_NOT_FIT:
    'Ta broń nie wejdzie w rękę — tylko jednoręczna, biała albo dystansowa, zależnie od wszczepu.',
  DECK_BUILT_IN: 'Dek jest wbudowany w cyberrękę — wychodzi tylko z wszczepem Cyberdek, u Medyka.',
  CHARACTER_NOT_FOUND: 'Nie możesz zmieniać tej karty.',
  // Etap 77: gracz wszczepia, wyjmuje i leczy chrom tylko u Medyka.
  CHROME_AT_MEDTECH:
    'Chrom wszczepia, wyjmuje i leczy Medyk z Chirurgią — stań przy jego figurze i otwórz „🦾 Cyborgizacje…”. Sam wkładasz tylko czip „Bez operacji”.',
  NO_MEDTECH_SKILL: 'Ten Medyk nie ma Technologii Medycznej — terapii nie poprowadzi.',
  CHIP_FROM_GEAR: 'Czip kup najpierw do Wyposażenia — potem włożysz go sam, bez Medyka.',
  SELF_INSTALL: 'Sam sobie tego nie wszczepisz — poza galerią potrzebny jest ktoś drugi (s. 226).',
  NO_SURGERY_SKILL:
    'Ta postać nie ma Chirurgii — montaż wykonuje Medyk albo ripperdoc MG (s. 226).',
  // 24.10.2026: gracz wszczepia tylko z Testem montażu.
  SURGEON_REQUIRED:
    'Bez Testu montażu wszczepia tylko MG — wybierz Medyka albo poproś MG o ripperdoca (s. 226).',
  BAD_SURGEON: 'Poziom chirurga musi być liczbą z zakresu 0–20.',
  FORBIDDEN: 'Tę operację może zlecić tylko MG.',
};

/**
 * Polish text for a refusal of `character:cyberware` (stage 23a). Z miejscem na
 * ciele (etap 76d: montaż z „+" w oknie sylwetki) odmowa gniazd mówi, gdzie —
 * „W prawej cyberręce nie ma wolnych gniazd", tak samo jak karta czatu.
 */
export function cyberwareErrorText(code: string | undefined, bodySlot?: CyberwareBodySlot): string {
  const known = animalRefusalText(code) ?? refusalText(code, CYBERWARE_REFUSALS);
  if (known) return known;
  switch (code) {
    // 04.09.2026: trzy odmowy z s. 111 i dwie z s. 226 — do tej pory
    // arytmetyka gniazd była wyłącznie chipem na karcie. Etap 76a dołożył
    // montaż w konkretne miejsce na ciele i czipy. Etap 79d1: ręka biologiczna
    // na jedną opcję (B3) i Rana Krytyczna (G8). Etap 79f: drugi dopalacz (G5).
    case 'MISSING_FOUNDATION':
    case 'NO_SLOTS':
    case 'POOL_FULL':
    case 'NO_SLOTS_HERE':
    case 'PLACE_TAKEN':
    case 'NO_CHIP_SOCKET':
    case 'BIO_LIMB_FULL':
    case 'CRITICAL_INJURY':
    case 'SPEEDWARE_TAKEN':
      return cyberwareInstallRefusalMessage(code, bodySlot);
    default:
      return 'Nie udało się wykonać operacji na cyborgizacji.';
  }
}

/**
 * Cyberdek i jego gniazda (etap 48b) — podpięcie i odpięcie deku, włożenie
 * i wyjęcie Programu albo Ulepszenia, liczba gniazd (MG). Wszystko z Wyposażenia
 * i do niego, jednym zapisem serwera; odmowa idzie notką na czat i wraca.
 */
export function sendDeckAction(payload: CharacterDeckPayload): Promise<string | null> {
  const current = socket;
  if (!current) {
    const text = deckErrorText('OFFLINE');
    notifyRefusal('character', text);
    return Promise.resolve(text);
  }
  // Zbuforowany autozapis Wyposażenia przyszedłby po zapisie serwera i oddałby
  // do plecaka rzecz, która właśnie weszła do gniazda.
  flushCharacterSave(payload.characterId);
  return new Promise((resolve) => {
    current.emit('character:deck', payload, (ack: SocketAck<CharacterView>) => {
      if (ack.ok) {
        clearNotices('character');
        resolve(null);
        return;
      }
      const text = deckErrorText(ack.error);
      notifyRefusal('character', text);
      resolve(text);
    });
  });
}

const DECK_REFUSALS: RefusalTable = {
  ...common('CHARACTER_AWAITING_GM'),
  OFFLINE: 'Brak połączenia z serwerem — dek został bez zmian.',
  ITEM_NOT_FOUND: 'Tej rzeczy nie ma już w Wyposażeniu ani w deku — odśwież kartę.',
  NOT_A_DECK: 'To nie jest cyberdek — podłączyć można tylko dek z Wyposażenia.',
  NOT_INSTALLABLE: 'Do gniazda deku wkłada się tylko Programy i Ulepszenia Sprzętowe.',
  NO_DECK: 'Najpierw podłącz cyberdek z Wyposażenia.',
  NO_FREE_SLOTS: 'W deku nie ma tylu wolnych gniazd — najpierw coś wyjmij.',
  TOO_MANY_ROWS: 'Wyposażenie jest pełne — zrób miejsce, zanim coś z deku wyjmiesz.',
  BAD_SLOTS: 'Gniazd nie może być mniej niż zajętych ani więcej niż 16.',
  NET_RUN_ACTIVE: 'W trakcie runu nie przepina się deku — najpierw wyjdź z Sieci.',
  // Etap 79e2 (REK-03).
  DECK_BUILT_IN:
    'Dek jest wbudowany w cyberrękę — nie odepniesz go ani nie podepniesz innego; wychodzi tylko z wszczepem Cyberdek, u Medyka.',
  FORBIDDEN: 'Liczbę gniazd zmienia MG.',
};

/** Polskie zdania dla odmów `character:deck`. */
export function deckErrorText(code: string): string {
  return animalRefusalText(code) ?? refusalText(code, DECK_REFUSALS) ?? `Serwer odmówił (${code}).`;
}

/**
 * Installs, removes or treats — the three ways Humanity moves (stage 23a).
 *
 * Not a sheet edit: the cost of a piece of chrome is rolled on the server, so
 * the client sends the intention and reads the result off the card and the
 * refreshed sheet, exactly like a Check.
 *
 * Resolves to the refusal sentence — the one the chat gets as well — or to null
 * once the server took the intention (13.09). A caller that writes „Instaluję…"
 * next to the button waits for it: until it could, a refused install left the
 * compendium card saying one thing and the chat another.
 */
export function sendCyberwareAction(
  payload: Omit<CharacterCyberwarePayload, 'gesture'>,
  gesture?: RollGesture,
): Promise<string | null> {
  const current = socket;
  if (!current) {
    const text = cyberwareErrorText('OFFLINE');
    notifyRefusal('character', text);
    return Promise.resolve(text);
  }
  // Anything buffered would otherwise land after the server's own write and
  // overwrite the freshly rolled Humanity with the pre-install value.
  flushCharacterSave(payload.characterId);
  const full: CharacterCyberwarePayload = { ...payload, ...(gesture ? { gesture } : {}) };
  return new Promise((resolve) => {
    current.emit('character:cyberware', full, (ack: SocketAck<{ messageId: number | null }>) => {
      if (ack.ok) {
        clearNotices('character');
        resolve(null);
        return;
      }
      const text = cyberwareErrorText(ack.error, payload.bodySlot);
      notifyRefusal('character', text);
      resolve(text);
    });
  });
}

/* ----- Karta zamówienia u Medyka gracza (etap 77; do 03.12 prośba #41) ----- */

/** „Operuję", „Odmawiam", „Wycofaj" na karcie zamówienia. */
export const respondSurgery = (payload: CyberwareRespondPayload) =>
  emitSceneAck<{ pending: boolean }>('cyberware:respond', payload);

const SURGERY_REFUSALS: RefusalTable = {
  ...common('COMBAT_LOCKED'),
  SURGERY_NOT_FOUND: 'To zamówienie jest już zamknięte.',
  SURGERY_CLOSED: 'To zamówienie jest już zamknięte.',
  SURGERY_NOT_YOURS: 'To nie twoja decyzja — odpowiada Medyk albo pacjent.',
};

/** Polskie zdanie odmowy przy zamówieniu u Medyka — reszta jak w oknie Medyka. */
export function surgeryErrorText(code: string | undefined, bodySlot?: CyberwareBodySlot): string {
  if (code === 'NOT_CONNECTED') return cyberwareErrorText('OFFLINE');
  return refusalText(code, SURGERY_REFUSALS) ?? chromeErrorText(code ?? '', bodySlot);
}

/* ------------------------------------------------------------------ *
 * Etap 77: chrom u Medyka (`chrome:*`)
 * ------------------------------------------------------------------ */

/**
 * Co ten Medyk zrobi tej postaci i za ile — półka, plecak, wyjęcie, terapia.
 * Samo pytanie, więc bez kolejki kości (`emitTableAck`): po zabiegu okno
 * otwarte z panelu karty stało puste, dopóki kości montażu się nie dokręciły.
 */
export const chromeOffer = (payload: ChromeOfferPayload) =>
  emitTableAck<ChromeOfferResult>('chrome:offer', payload);

/** „Operuj” — albo karta zamówienia do Medyka gracza (`pending`). */
export function chromeOperate(payload: ChromeOperatePayload) {
  // Zapis karty pacjenta czekający w buforze wyprzedziłby odczyt serwera.
  flushCharacterSave(payload.characterId);
  return emitSceneAck<ChromeOperateResult>('chrome:operate', payload);
}

const CHROME_REFUSALS: RefusalTable = {
  ...common('COMBAT_LOCKED', 'CHARACTER_AWAITING_GM'),
  CHROME_CLOSED: 'Ta osoba teraz nie wszczepia chromu.',
  CHROME_NOT_ON_SCENE: 'Pacjent musi być na tej samej scenie co Medyk.',
  CHROME_OUT_OF_REACH: 'Za daleko — pacjent musi stać przy Medyku, na wyciągnięcie ręki.',
  CHROME_BUSY: 'Ten zabieg właśnie trwa — poczekaj na wynik.',
  QUOTE_CHANGED: 'Cena zmieniła się, zanim zamówiłeś — sprawdź nową i zamów jeszcze raz.',
  NOT_ENOUGH_EDDIES: 'Za mało eurodolców — Medyk nie operuje na kredyt.',
  UNKNOWN_CHROME_ITEM: 'Tej pozycji już nie ma w ofercie — otwórz okno jeszcze raz.',
  BODY_SLOT_REQUIRED: 'Wybierz miejsce na ciele, w które idzie wszczep.',
  CANNOT_BUY_TO_GEAR:
    'Do plecaka z półki Medyka kupisz wyłącznie czip „Bez operacji” — resztę Medyk wszczepia przy zakupie.',
  HAS_OPTIONS: CPRED_CHROME_BLOCK_MESSAGES.HAS_OPTIONS,
  HUMANITY_FULL: CPRED_CHROME_BLOCK_MESSAGES.HUMANITY_FULL,
  NO_MEDTECH_SKILL: CPRED_CHROME_BLOCK_MESSAGES.NO_MEDTECH_SKILL,
  SELF_INSTALL: CPRED_CHROME_BLOCK_MESSAGES.SELF_INSTALL,
  NO_MELEE_TO_BUILD_IN: CPRED_CHROME_BLOCK_MESSAGES.NO_MELEE_TO_BUILD_IN,
  NO_RANGED_TO_BUILD_IN: CPRED_CHROME_BLOCK_MESSAGES.NO_RANGED_TO_BUILD_IN,
  NO_DECK_TO_BUILD_IN: CPRED_CHROME_BLOCK_MESSAGES.NO_DECK_TO_BUILD_IN,
  CHARACTER_NOT_FOUND: 'Nie ma tu takiej postaci.',
  TOKEN_NOT_FOUND: 'Nie ma tu takiej postaci.',
};

export function chromeErrorText(code: string, bodySlot?: CyberwareBodySlot): string {
  if (isCyberwareInstallRefusal(code)) return cyberwareInstallRefusalMessage(code, bodySlot);
  return (
    animalRefusalText(code) ??
    refusalText(code, CHROME_REFUSALS) ??
    cyberwareErrorText(code, bodySlot)
  );
}
