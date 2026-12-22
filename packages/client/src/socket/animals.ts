import type {
  AnimalBuyPayload,
  AnimalBuyResult,
  AnimalCommandPayload,
  AnimalCommandResult,
  AnimalMemoryPayload,
  AnimalModePayload,
  AnimalTemperamentPayload,
  AnimalTurnPayload,
  AnimalVoicePayload,
  SocketAck,
} from '@vtt/shared';
import { animalRefusalText } from '../animal-errors.js';
import { flushCharacterSave } from './characters.js';
import { emitEconomy } from './connection.js';
import { vehicleBuyErrorText } from './vehicle-trade.js';

/** Zwierzę gracza: zakup, głos, charakter, pamięć, tryb i rozkazy. */

/**
 * Zakup psa (etap 83c2, od 87 tylko z lady handlarza): konkretny egzemplarz
 * (`animalId`) i imię z okna „Nowy pies”; pies przychodzi osobną kartą
 * z portretem z lady i figurą obok kupującego.
 */
export function buyAnimal(payload: AnimalBuyPayload): Promise<SocketAck<AnimalBuyResult>> {
  flushCharacterSave(payload.characterId);
  return emitEconomy('animal:buy', payload);
}

/** Odmowy `animal:buy` — jak zakup auta, plus imię i limit psów. */
export function animalBuyErrorText(code: string | undefined): string {
  switch (code) {
    case 'NOT_IN_RANGE':
      return 'Ten handlarz nie sprzedaje tego zwierzęcia.';
    case 'QUOTE_CHANGED':
      return 'Cena zmieniła się, zanim zapłaciłeś — sprawdź nową i kup jeszcze raz.';
    default:
      return vehicleBuyErrorText(code);
  }
}

/**
 * Etap 83c2: głos psa z belki — sam klucz dźwięku i gestu; wiersz czatu
 * składa serwer ze słownika gatunku.
 */
export function animalVoice(payload: AnimalVoicePayload): Promise<SocketAck> {
  return emitEconomy('animal:voice', payload);
}

/** Etap 83c2: charakter psa zmienia MG (`animal:temperament`). */
export function setAnimalTemperament(payload: AnimalTemperamentPayload): Promise<SocketAck> {
  return emitEconomy('animal:temperament', payload);
}

/** Etap 88b: pamięć osób psa — MG dopisuje osobę z karty albo kasuje wpis. */
export function animalMemory(payload: AnimalMemoryPayload): Promise<SocketAck> {
  return emitEconomy('animal:memory', payload);
}

/** Etap 83d: „Ręcznie / Samodzielnie” — właściciel psa i MG. */
export function setAnimalMode(payload: AnimalModePayload): Promise<SocketAck> {
  return emitEconomy('animal:mode', payload);
}

/** Etap 83d: rozkaz z belki; w walce serwer odpowiada wezwaniem do Testu. */
export function commandAnimal(
  payload: AnimalCommandPayload,
): Promise<SocketAck<AnimalCommandResult>> {
  return emitEconomy('animal:command', payload);
}

/** Etap 83d: „⏸ Wstrzymaj” i „▶ Dalej” w turze psa. */
export function animalTurn(payload: AnimalTurnPayload): Promise<SocketAck> {
  return emitEconomy('animal:turn', payload);
}

/** Odmowy głosu, charakteru, trybu i rozkazów psa. */
export function animalErrorText(code: string | undefined): string {
  switch (code) {
    case 'SESSION_NOT_RUNNING':
      return 'Pies działa tylko przy stole, gdy trwa sesja.';
    case 'CHARACTER_NOT_FOUND':
      return 'Nie ma takiego psa w tej kampanii.';
    case 'FORBIDDEN':
      return 'Charakter psa zmienia MG.';
    case 'OFFLINE':
    case 'NOT_CONNECTED':
      return 'Brak połączenia z serwerem.';
    default:
      return animalRefusalText(code) ?? 'Pies nie posłuchał — spróbuj jeszcze raz.';
  }
}
