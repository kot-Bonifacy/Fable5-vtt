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
import { CHARACTER_AWAITING_GM_TEXT, COMBAT_LOCKED_TEXT } from './refusal-texts.js';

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

export function repairShopErrorText(code: string): string {
  if (code === 'COMBAT_LOCKED') return COMBAT_LOCKED_TEXT;
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'REPAIR_SHOP_CLOSED':
      return 'Ta osoba teraz nie przyjmuje napraw.';
    case 'REPAIR_SHOP_NOT_ON_SCENE':
      return 'Klient musi być na tej samej scenie co technik.';
    case 'REPAIR_SHOP_OUT_OF_REACH':
      return 'Za daleko — podejdź do technika, na wyciągnięcie ręki.';
    case 'REPAIR_SHOP_BUSY':
      return 'To zlecenie właśnie trwa — poczekaj na wynik.';
    case 'QUOTE_CHANGED':
      return 'Rachunek zmienił się, zanim zapłaciłeś — sprawdź nową cenę i zapłać jeszcze raz.';
    case 'NOT_ENOUGH_EDDIES':
      return 'Za mało eurodolców — technik nie naprawia na kredyt.';
    case 'NOTHING_SELECTED':
      return 'Zaznacz co najmniej jedną rzecz do naprawy.';
    case 'UNKNOWN_REPAIR_ITEM':
      return 'Tej rzeczy już nie ma w ofercie — otwórz okno jeszcze raz.';
    case 'CHARACTER_NOT_FOUND':
    case 'TOKEN_NOT_FOUND':
      return 'Nie ma tu takiej postaci.';
    default:
      return rollAckErrorText(code);
  }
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

export function clinicErrorText(code: string): string {
  const animal = animalRefusalText(code);
  if (animal) return animal;
  if (code === 'COMBAT_LOCKED') return COMBAT_LOCKED_TEXT;
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'CLINIC_CLOSED':
      return 'Ta osoba teraz nie przyjmuje pacjentów.';
    case 'CLINIC_NOT_ON_SCENE':
      return 'Pacjent musi być na tej samej scenie co lekarz.';
    case 'CLINIC_OUT_OF_REACH':
      return 'Za daleko — pacjent musi stać przy lekarzu, na wyciągnięcie ręki.';
    case 'CLINIC_BUSY':
      return 'Ta wizyta właśnie trwa — poczekaj na wynik.';
    case 'QUOTE_CHANGED':
      return 'Rachunek zmienił się, zanim zapłaciłeś — sprawdź nową cenę i zapłać jeszcze raz.';
    case 'NOT_ENOUGH_EDDIES':
      return 'Za mało eurodolców — lekarz nie leczy na kredyt.';
    case 'NOTHING_SELECTED':
      return 'Zaznacz co najmniej jeden zabieg albo nocleg.';
    case 'UNKNOWN_CLINIC_ITEM':
      return 'Tego zabiegu już nie ma w ofercie — otwórz okno jeszcze raz.';
    case 'CHARACTER_NOT_FOUND':
    case 'TOKEN_NOT_FOUND':
      return 'Nie ma tu takiej postaci.';
    default:
      return rollAckErrorText(code);
  }
}
