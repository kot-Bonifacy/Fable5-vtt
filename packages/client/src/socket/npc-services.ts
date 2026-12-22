import type {
  ClinicOfferPayload,
  ClinicOfferResult,
  ClinicTreatPayload,
  ClinicTreatResult,
  RepairShopOfferPayload,
  RepairShopOfferResult,
  RepairShopRepairPayload,
  RepairShopRepairResult,
} from '@vtt/shared';
import { animalRefusalText } from '../animal-errors.js';
import { rollAckErrorText } from './checks.js';
import { emitSceneAck } from './connection.js';
import type { RefusalTable } from './refusal-texts.js';
import { common, refusalText } from './refusal-texts.js';

/** Płatna naprawa i leczenie u NPC-a. */

/* ------------------------------------------------------------------ *
 * 29.11: płatna naprawa u technika-NPC-a (`repairshop:*`)
 * ------------------------------------------------------------------ */

/** Co ten technik naprawi tej postaci i za ile — liczy serwer z karty i aut klienta. */
export const repairShopOffer = (payload: RepairShopOfferPayload) =>
  emitSceneAck<RepairShopOfferResult>('repairshop:offer', payload);

/** „Zapłać i napraw”: gotówka schodzi z góry, Testy rzuca serwer z karty technika. */
export const repairShopRepair = (payload: RepairShopRepairPayload) =>
  emitSceneAck<RepairShopRepairResult>('repairshop:repair', payload);

const REPAIR_SHOP_REFUSALS: RefusalTable = {
  ...common('COMBAT_LOCKED', 'CHARACTER_AWAITING_GM'),
  REPAIR_SHOP_CLOSED: 'Ta osoba teraz nie przyjmuje napraw.',
  REPAIR_SHOP_NOT_ON_SCENE: 'Klient musi być na tej samej scenie co technik.',
  REPAIR_SHOP_OUT_OF_REACH: 'Za daleko — podejdź do technika, na wyciągnięcie ręki.',
  REPAIR_SHOP_BUSY: 'To zlecenie właśnie trwa — poczekaj na wynik.',
  QUOTE_CHANGED: 'Rachunek zmienił się, zanim zapłaciłeś — sprawdź nową cenę i zapłać jeszcze raz.',
  NOT_ENOUGH_EDDIES: 'Za mało eurodolców — technik nie naprawia na kredyt.',
  NOTHING_SELECTED: 'Zaznacz co najmniej jedną rzecz do naprawy.',
  UNKNOWN_REPAIR_ITEM: 'Tej rzeczy już nie ma w ofercie — otwórz okno jeszcze raz.',
  CHARACTER_NOT_FOUND: 'Nie ma tu takiej postaci.',
  TOKEN_NOT_FOUND: 'Nie ma tu takiej postaci.',
};

export function repairShopErrorText(code: string): string {
  return refusalText(code, REPAIR_SHOP_REFUSALS) ?? rollAckErrorText(code);
}

/* ------------------------------------------------------------------ *
 * Etap 66h2: płatne leczenie u lekarza-NPC-a (`clinic:*`)
 * ------------------------------------------------------------------ */

/** Co ta lekarka zrobi tej postaci i za ile — liczy serwer z obu kart. */
export const clinicOffer = (payload: ClinicOfferPayload) =>
  emitSceneAck<ClinicOfferResult>('clinic:offer', payload);

/** „Zapłać i lecz”: gotówka schodzi z góry, Testy rzuca serwer z karty lekarki. */
export const clinicTreat = (payload: ClinicTreatPayload) =>
  emitSceneAck<ClinicTreatResult>('clinic:treat', payload);

const CLINIC_REFUSALS: RefusalTable = {
  ...common('COMBAT_LOCKED', 'CHARACTER_AWAITING_GM'),
  CLINIC_CLOSED: 'Ta osoba teraz nie przyjmuje pacjentów.',
  CLINIC_NOT_ON_SCENE: 'Pacjent musi być na tej samej scenie co lekarz.',
  CLINIC_OUT_OF_REACH: 'Za daleko — pacjent musi stać przy lekarzu, na wyciągnięcie ręki.',
  CLINIC_BUSY: 'Ta wizyta właśnie trwa — poczekaj na wynik.',
  QUOTE_CHANGED: 'Rachunek zmienił się, zanim zapłaciłeś — sprawdź nową cenę i zapłać jeszcze raz.',
  NOT_ENOUGH_EDDIES: 'Za mało eurodolców — lekarz nie leczy na kredyt.',
  NOTHING_SELECTED: 'Zaznacz co najmniej jeden zabieg albo nocleg.',
  UNKNOWN_CLINIC_ITEM: 'Tego zabiegu już nie ma w ofercie — otwórz okno jeszcze raz.',
  CHARACTER_NOT_FOUND: 'Nie ma tu takiej postaci.',
  TOKEN_NOT_FOUND: 'Nie ma tu takiej postaci.',
};

export function clinicErrorText(code: string): string {
  return animalRefusalText(code) ?? refusalText(code, CLINIC_REFUSALS) ?? rollAckErrorText(code);
}
