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
import { CHARACTER_AWAITING_GM_TEXT, COMBAT_LOCKED_TEXT } from './refusal-texts.js';

/** Cyborgizacje, dek i zabieg u Medyka. */

/**
 * Polish text for a refusal of `character:cyberware` (stage 23a). Z miejscem na
 * ciele (etap 76d: montaż z „+" w oknie sylwetki) odmowa gniazd mówi, gdzie —
 * „W prawej cyberręce nie ma wolnych gniazd", tak samo jak karta czatu.
 */
export function cyberwareErrorText(code: string | undefined, bodySlot?: CyberwareBodySlot): string {
  const animal = animalRefusalText(code);
  if (animal) return animal;
  if (code === 'COMBAT_LOCKED') return COMBAT_LOCKED_TEXT;
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'ENTRY_NOT_FOUND':
      return 'Nie znalazłem tej cyborgizacji w kompendium.';
    case 'ROW_NOT_FOUND':
      return 'Tej cyborgizacji nie ma już na karcie.';
    case 'TOO_MANY_ROWS':
      return 'Lista cyborgizacji jest pełna.';
    // Stage 23b: the operation is paid for before the dice are thrown.
    case 'NOT_ENOUGH_EDDIES':
      return 'Za mało eurodolców na wszczep i montaż.';
    case 'NO_PRICE':
      return 'Ten wpis nie ma ceny — uzupełnij ją w kompendium albo wybierz „Znaleziony”.';
    // Etap 48c: znaleziony wszczep to wiersz Wyposażenia.
    case 'CYBERWARE_NOT_IN_GEAR':
      return 'Znalezionego wszczepu nie ma w Wyposażeniu — za samą robociznę montuje się tylko to, co postać przyniosła.';
    // Etap 79d2 (B8, #95): Czip Umiejętności bez Umiejętności nie wchodzi.
    case 'CHIP_SKILL_REQUIRED':
      return 'Wybierz Umiejętność, którą niesie ten czip — wybór jest przed zapłatą.';
    // Etap 79e2: broń albo dek, które Medyk wbudowuje w rękę.
    case 'BUILT_IN_REQUIRED':
    case 'BUILT_IN_MISMATCH':
      return CPRED_CHROME_BUILT_IN_MESSAGES[code];
    case 'NO_MELEE_TO_BUILD_IN':
    case 'NO_RANGED_TO_BUILD_IN':
    case 'NO_DECK_TO_BUILD_IN':
      return CPRED_CHROME_BLOCK_MESSAGES[code];
    case 'CARRIER_WEAPON_NOT_FOUND':
      return 'Tej broni nie ma już na liście — otwórz okno jeszcze raz.';
    case 'CARRIER_WEAPON_DOES_NOT_FIT':
      return 'Ta broń nie wejdzie w rękę — tylko jednoręczna, biała albo dystansowa, zależnie od wszczepu.';
    case 'DECK_BUILT_IN':
      return 'Dek jest wbudowany w cyberrękę — wychodzi tylko z wszczepem Cyberdek, u Medyka.';
    case 'CHARACTER_NOT_FOUND':
      return 'Nie możesz zmieniać tej karty.';
    // Etap 77: gracz wszczepia, wyjmuje i leczy chrom tylko u Medyka.
    case 'CHROME_AT_MEDTECH':
      return 'Chrom wszczepia, wyjmuje i leczy Medyk z Chirurgią — stań przy jego figurze i otwórz „🦾 Cyborgizacje…”. Sam wkładasz tylko czip „Bez operacji”.';
    case 'NO_MEDTECH_SKILL':
      return 'Ten Medyk nie ma Technologii Medycznej — terapii nie poprowadzi.';
    case 'CHIP_FROM_GEAR':
      return 'Czip kup najpierw do Wyposażenia — potem włożysz go sam, bez Medyka.';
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
    case 'BODY_SLOT_MISMATCH':
      return 'Ten wszczep nie pasuje do tego miejsca na ciele — np. wszczep do ręki nie wejdzie w nogę.';
    case 'SELF_INSTALL':
      return 'Sam sobie tego nie wszczepisz — poza galerią potrzebny jest ktoś drugi (s. 226).';
    case 'NO_SURGERY_SKILL':
      return 'Ta postać nie ma Chirurgii — montaż wykonuje Medyk albo ripperdoc MG (s. 226).';
    // 24.10.2026: gracz wszczepia tylko z Testem montażu.
    case 'SURGEON_REQUIRED':
      return 'Bez Testu montażu wszczepia tylko MG — wybierz Medyka albo poproś MG o ripperdoca (s. 226).';
    case 'BAD_SURGEON':
      return 'Poziom chirurga musi być liczbą z zakresu 0–20.';
    case 'FORBIDDEN':
      return 'Tę operację może zlecić tylko MG.';
    case 'OFFLINE':
      return 'Brak połączenia z serwerem.';
    default:
      return 'Nie udało się wykonać operacji na cyborgizacji.';
  }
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

/** Polskie zdania dla odmów `character:deck`. */
export function deckErrorText(code: string): string {
  const animal = animalRefusalText(code);
  if (animal) return animal;
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'OFFLINE':
      return 'Brak połączenia z serwerem — dek został bez zmian.';
    case 'ITEM_NOT_FOUND':
      return 'Tej rzeczy nie ma już w Wyposażeniu ani w deku — odśwież kartę.';
    case 'NOT_A_DECK':
      return 'To nie jest cyberdek — podłączyć można tylko dek z Wyposażenia.';
    case 'NOT_INSTALLABLE':
      return 'Do gniazda deku wkłada się tylko Programy i Ulepszenia Sprzętowe.';
    case 'NO_DECK':
      return 'Najpierw podłącz cyberdek z Wyposażenia.';
    case 'NO_FREE_SLOTS':
      return 'W deku nie ma tylu wolnych gniazd — najpierw coś wyjmij.';
    case 'TOO_MANY_ROWS':
      return 'Wyposażenie jest pełne — zrób miejsce, zanim coś z deku wyjmiesz.';
    case 'BAD_SLOTS':
      return 'Gniazd nie może być mniej niż zajętych ani więcej niż 16.';
    case 'NET_RUN_ACTIVE':
      return 'W trakcie runu nie przepina się deku — najpierw wyjdź z Sieci.';
    // Etap 79e2 (REK-03).
    case 'DECK_BUILT_IN':
      return 'Dek jest wbudowany w cyberrękę — nie odepniesz go ani nie podepniesz innego; wychodzi tylko z wszczepem Cyberdek, u Medyka.';
    case 'FORBIDDEN':
      return 'Liczbę gniazd zmienia MG.';
    default:
      return `Serwer odmówił (${code}).`;
  }
}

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

/** Polskie zdanie odmowy przy zamówieniu u Medyka — reszta jak w oknie Medyka. */
export function surgeryErrorText(code: string | undefined, bodySlot?: CyberwareBodySlot): string {
  const animal = animalRefusalText(code);
  if (animal) return animal;
  if (code === 'COMBAT_LOCKED') return COMBAT_LOCKED_TEXT;
  switch (code) {
    case 'SURGERY_NOT_FOUND':
    case 'SURGERY_CLOSED':
      return 'To zamówienie jest już zamknięte.';
    case 'SURGERY_NOT_YOURS':
      return 'To nie twoja decyzja — odpowiada Medyk albo pacjent.';
    case 'NOT_CONNECTED':
      return cyberwareErrorText('OFFLINE');
    default:
      return chromeErrorText(code ?? '', bodySlot);
  }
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

export function chromeErrorText(code: string, bodySlot?: CyberwareBodySlot): string {
  const animal = animalRefusalText(code);
  if (animal) return animal;
  if (code === 'COMBAT_LOCKED') return COMBAT_LOCKED_TEXT;
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  if (isCyberwareInstallRefusal(code)) return cyberwareInstallRefusalMessage(code, bodySlot);
  switch (code) {
    case 'CHROME_CLOSED':
      return 'Ta osoba teraz nie wszczepia chromu.';
    case 'CHROME_NOT_ON_SCENE':
      return 'Pacjent musi być na tej samej scenie co Medyk.';
    case 'CHROME_OUT_OF_REACH':
      return 'Za daleko — pacjent musi stać przy Medyku, na wyciągnięcie ręki.';
    case 'CHROME_BUSY':
      return 'Ten zabieg właśnie trwa — poczekaj na wynik.';
    case 'QUOTE_CHANGED':
      return 'Cena zmieniła się, zanim zamówiłeś — sprawdź nową i zamów jeszcze raz.';
    case 'NOT_ENOUGH_EDDIES':
      return 'Za mało eurodolców — Medyk nie operuje na kredyt.';
    case 'UNKNOWN_CHROME_ITEM':
      return 'Tej pozycji już nie ma w ofercie — otwórz okno jeszcze raz.';
    case 'BODY_SLOT_REQUIRED':
      return 'Wybierz miejsce na ciele, w które idzie wszczep.';
    case 'CANNOT_BUY_TO_GEAR':
      return 'Do plecaka z półki Medyka kupisz wyłącznie czip „Bez operacji” — resztę Medyk wszczepia przy zakupie.';
    case 'HAS_OPTIONS':
    case 'HUMANITY_FULL':
    case 'NO_MEDTECH_SKILL':
    case 'SELF_INSTALL':
    case 'NO_MELEE_TO_BUILD_IN':
    case 'NO_RANGED_TO_BUILD_IN':
    case 'NO_DECK_TO_BUILD_IN':
      return CPRED_CHROME_BLOCK_MESSAGES[code];
    case 'CHARACTER_NOT_FOUND':
    case 'TOKEN_NOT_FOUND':
      return 'Nie ma tu takiej postaci.';
    default:
      return cyberwareErrorText(code, bodySlot);
  }
}
