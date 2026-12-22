import type {
  CharacterView,
  CpredRepairTargetsAck,
  SocketAck,
  VehicleBuyPayload,
  VehicleBuyResult,
  VehicleRepairPayload,
  VehicleUpgradeBuyPayload,
  VehicleView,
} from '@vtt/shared';
import {
  CPRED_FABRICATION_PROBLEMS,
  CPRED_FAMILY_REPAIR_PROBLEMS,
  CPRED_FLEET_GIFT_PROBLEMS,
  CPRED_FLEET_USE_PROBLEMS,
  CPRED_REPAIR_PROBLEMS,
  CPRED_TECH_UPGRADE_PROBLEMS,
  CPRED_VEHICLE_UPGRADE_BUY_PROBLEMS,
  CPRED_VEHICLE_UPGRADE_PROBLEMS,
} from '@vtt/shared';
import { flushCharacterSave } from './characters.js';
import { emitEconomy } from './connection.js';
import { economyErrorText, shopTierErrorText } from './economy.js';
import { merchantErrorText } from './exchange.js';
import { COMBAT_LOCKED_TEXT } from './refusal-texts.js';

/** Zakup, ulepszenia i naprawa aut, Tabor Rodziny oraz praca Technika. */

/**
 * Etap 67: zakup auta z modelu — z Kompendium albo u lady handlarza
 * (`merchantId`). Pojazd ląduje w sekcji „Pojazdy” karty, nie w ekwipunku.
 */
export function buyVehicle(payload: VehicleBuyPayload): Promise<SocketAck<VehicleBuyResult>> {
  flushCharacterSave(payload.characterId);
  return emitEconomy('vehicle:buy', payload);
}

/** Odmowy `vehicle:buy` — lada handlarza po swojemu, reszta jak zakup z Kompendium. */
export function vehicleBuyErrorText(code: string | undefined): string {
  switch (code) {
    case 'NOT_PURCHASABLE':
      return 'Tego auta się nie kupuje — klasę z podręcznika i auta służb daje MG.';
    case 'NOT_IN_RANGE':
      return 'Ten handlarz nie sprzedaje tego auta.';
    case 'CATALOG_CLOSED':
      return 'MG ustawił zakupy tylko u handlarzy — auto kupisz w salonie.';
    case 'QUOTE_CHANGED':
      return 'Cena auta zmieniła się, zanim zapłaciłeś — sprawdź nową i kup jeszcze raz.';
    case 'MERCHANT_NOT_FOUND':
    case 'MERCHANT_CLOSED':
    case 'OUT_OF_REACH':
    case 'SESSION_NOT_RUNNING':
      return merchantErrorText(code);
    default:
      return economyErrorText(code);
  }
}

/**
 * Etap 68: ulepszenie do własnego auta — z Kompendium albo w warsztacie
 * handlarza (`merchantId`). Montaż od razu, pieniądze schodzą z karty.
 */
export function buyVehicleUpgrade(
  payload: VehicleUpgradeBuyPayload,
): Promise<SocketAck<VehicleBuyResult>> {
  flushCharacterSave(payload.characterId);
  return emitEconomy('vehicle:upgrade-buy', payload);
}

/** Etap 68: naprawa auta w warsztacie handlarza — pełne PUK i szyby. */
export function repairVehicle(payload: VehicleRepairPayload): Promise<SocketAck<VehicleBuyResult>> {
  flushCharacterSave(payload.characterId);
  return emitEconomy('vehicle:repair', payload);
}

/**
 * Etap 71c1 — Tabor Rodziny (s. 162–164): auto w użyciu (wymiana rano),
 * naprawa wraku u Rodziny, Głowa Rodziny (Moto 10) i broń od Rodziny.
 * Płaci i jest sprawdzana karta właściciela auta — serwer czyta ją sam.
 */
export const chooseFleetVehicle = (vehicleId: string) =>
  emitEconomy<VehicleView>('vehicle:fleet-use', { vehicleId });
export const familyRepairVehicle = (vehicleId: string) =>
  emitEconomy<VehicleView>('vehicle:family-repair', { vehicleId });
export const joinFleetVehicle = (vehicleId: string) =>
  emitEconomy<VehicleView>('vehicle:fleet-join', { vehicleId });
export const familyUpgradeVehicle = (vehicleId: string, upgradeId: string) =>
  emitEconomy<VehicleView>('vehicle:family-upgrade', { vehicleId, upgradeId });
export function takeFleetGift(characterId: string, entryId: string) {
  flushCharacterSave(characterId);
  return emitEconomy<CharacterView>('character:fleet-gift', { characterId, entryId });
}

/** Lista robót drużyny dla karty, która naprawia (etap 71c2). */
export function fetchRepairTargets(characterId: string) {
  return emitEconomy<CpredRepairTargetsAck>('repair:targets', { characterId });
}

/** Odmowy zwykłej naprawy i montażu Technikiem (etap 71c2). */
export function repairWorkErrorText(code: string | undefined): string {
  if (code === undefined) return 'Serwer nie przyjął tej naprawy.';
  const tables: Record<string, string>[] = [
    CPRED_REPAIR_PROBLEMS,
    CPRED_TECH_UPGRADE_PROBLEMS,
    CPRED_FABRICATION_PROBLEMS,
  ];
  for (const table of tables) if (code in table) return table[code]!;
  // Etap 71d2: Wytwarzanie gracza nie sięga ponad poziom sklepu (decyzja D1).
  const locked = shopTierErrorText(code);
  if (locked) return locked;
  switch (code) {
    case 'UNKNOWN_ITEM':
      return 'Tej rzeczy nie ma już na karcie.';
    case 'ENTRY_NOT_FOUND':
      return 'Tego wpisu nie ma w Kompendium kampanii.';
    case 'NOT_ENOUGH_EDDIES':
      return 'Za mało eurodolarów na surowce — płaci się przy udanym montażu, ale trzeba je mieć na start.';
    case 'VEHICLE_NOT_FOUND':
      return 'Tego pojazdu już nie ma.';
    case 'CHARACTER_NOT_FOUND':
      return 'Nie możesz naprawiać tą postacią.';
    case 'COMBAT_LOCKED':
      return 'Zwykła naprawa trwa godziny — w walce zostaje Prowizorka Technika.';
    default:
      return `Serwer nie przyjął tej naprawy (${code}).`;
  }
}

/** Odmowy Taboru (etap 71c1) — zdania z modułu reguł, reszta po swojemu. */
export function fleetErrorText(code: string | undefined): string {
  if (code === undefined) return 'Serwer nie przyjął tej zmiany Taboru.';
  const tables: Record<string, string>[] = [
    CPRED_FLEET_USE_PROBLEMS,
    CPRED_FAMILY_REPAIR_PROBLEMS,
    CPRED_FLEET_GIFT_PROBLEMS,
    CPRED_VEHICLE_UPGRADE_PROBLEMS,
  ];
  for (const table of tables) if (code in table) return table[code]!;
  switch (code) {
    case 'NOT_ENOUGH_EDDIES':
      return 'Za mało eurodolarów na karcie.';
    case 'NOT_FAMILY_ELDER':
      return 'To przywilej Głowy Rodziny — Moto 10 (s. 162).';
    case 'ALREADY_IN_FLEET':
      return 'To auto już jest w Taborze Rodziny.';
    case 'NO_ABILITY':
      return 'Tabor Rodziny ma tylko Nomada z Moto.';
    case 'VEHICLE_NOT_FOUND':
      return 'Tego pojazdu już nie ma.';
    case 'COMBAT_LOCKED':
      return COMBAT_LOCKED_TEXT;
    default:
      return `Serwer nie przyjął tej zmiany Taboru (${code}).`;
  }
}

/** Odmowy warsztatu (etap 68) — reguły montażu po swojemu, reszta jak zakup auta. */
export function vehicleWorkshopErrorText(code: string | undefined): string {
  switch (code) {
    case 'NOT_PURCHASABLE':
      return 'Tego się w warsztacie nie kupuje.';
    case 'NOT_IN_RANGE':
      return 'Ten handlarz nie prowadzi warsztatu z tym ulepszeniem.';
    case 'CATALOG_CLOSED':
      return 'MG ustawił zakupy tylko u handlarzy — ulepszenie kupisz w warsztacie.';
    case 'QUOTE_CHANGED':
      return 'Cena zmieniła się, zanim zapłaciłeś — sprawdź nową i spróbuj jeszcze raz.';
    case 'VEHICLE_NOT_FOUND':
      return 'To nie jest auto tej postaci.';
    case 'NOTHING_TO_REPAIR':
      return 'Auto jest całe — nie ma czego naprawiać.';
    case 'VEHICLE_IN_FLEET':
    case 'UPGRADE_NOT_FOR_KIND':
    case 'UPGRADE_ONCE':
    case 'UPGRADE_NEEDS_REINFORCED':
    case 'UPGRADE_NEEDS_SIDECAR':
      return CPRED_VEHICLE_UPGRADE_BUY_PROBLEMS[code];
    default:
      return vehicleBuyErrorText(code);
  }
}
