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
import type { RefusalTable } from './refusal-texts.js';
import { common, refusalText } from './refusal-texts.js';

/** Zakup, ulepszenia i naprawa aut, Tabor Rodziny oraz praca Technika. */

/**
 * Etap 67: zakup auta z modelu — z Kompendium albo u lady handlarza
 * (`merchantId`). Pojazd ląduje w sekcji „Pojazdy” karty, nie w ekwipunku.
 */
export function buyVehicle(payload: VehicleBuyPayload): Promise<SocketAck<VehicleBuyResult>> {
  flushCharacterSave(payload.characterId);
  return emitEconomy('vehicle:buy', payload);
}

const VEHICLE_BUY_REFUSALS: RefusalTable = {
  NOT_PURCHASABLE: 'Tego auta się nie kupuje — klasę z podręcznika i auta służb daje MG.',
  NOT_IN_RANGE: 'Ten handlarz nie sprzedaje tego auta.',
  CATALOG_CLOSED: 'MG ustawił zakupy tylko u handlarzy — auto kupisz w salonie.',
  QUOTE_CHANGED: 'Cena auta zmieniła się, zanim zapłaciłeś — sprawdź nową i kup jeszcze raz.',
};

/** Odmowy `vehicle:buy` — lada handlarza po swojemu, reszta jak zakup z Kompendium. */
export function vehicleBuyErrorText(code: string | undefined): string {
  const known = refusalText(code, VEHICLE_BUY_REFUSALS);
  if (known) return known;
  switch (code) {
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

const REPAIR_WORK_REFUSALS: RefusalTable = {
  ...common('VEHICLE_NOT_FOUND'),
  UNKNOWN_ITEM: 'Tej rzeczy nie ma już na karcie.',
  ENTRY_NOT_FOUND: 'Tego wpisu nie ma w Kompendium kampanii.',
  NOT_ENOUGH_EDDIES:
    'Za mało eurodolarów na surowce — płaci się przy udanym montażu, ale trzeba je mieć na start.',
  CHARACTER_NOT_FOUND: 'Nie możesz naprawiać tą postacią.',
  COMBAT_LOCKED: 'Zwykła naprawa trwa godziny — w walce zostaje Prowizorka Technika.',
};

/** Odmowy zwykłej naprawy i montażu Technikiem (etap 71c2). */
export function repairWorkErrorText(code: string | undefined): string {
  if (code === undefined) return 'Serwer nie przyjął tej naprawy.';
  return (
    // Etap 71d2: Wytwarzanie gracza nie sięga ponad poziom sklepu (decyzja D1).
    shopTierErrorText(code) ??
    refusalText(
      code,
      CPRED_REPAIR_PROBLEMS,
      CPRED_TECH_UPGRADE_PROBLEMS,
      CPRED_FABRICATION_PROBLEMS,
      REPAIR_WORK_REFUSALS,
    ) ??
    `Serwer nie przyjął tej naprawy (${code}).`
  );
}

const FLEET_REFUSALS: RefusalTable = {
  ...common('VEHICLE_NOT_FOUND', 'COMBAT_LOCKED'),
  NOT_ENOUGH_EDDIES: 'Za mało eurodolarów na karcie.',
  NOT_FAMILY_ELDER: 'To przywilej Głowy Rodziny — Moto 10 (s. 162).',
  ALREADY_IN_FLEET: 'To auto już jest w Taborze Rodziny.',
  NO_ABILITY: 'Tabor Rodziny ma tylko Nomada z Moto.',
};

/** Odmowy Taboru (etap 71c1) — zdania z modułu reguł, reszta po swojemu. */
export function fleetErrorText(code: string | undefined): string {
  if (code === undefined) return 'Serwer nie przyjął tej zmiany Taboru.';
  return (
    refusalText(
      code,
      CPRED_FLEET_USE_PROBLEMS,
      CPRED_FAMILY_REPAIR_PROBLEMS,
      CPRED_FLEET_GIFT_PROBLEMS,
      CPRED_VEHICLE_UPGRADE_PROBLEMS,
      FLEET_REFUSALS,
    ) ?? `Serwer nie przyjął tej zmiany Taboru (${code}).`
  );
}

const VEHICLE_WORKSHOP_REFUSALS: RefusalTable = {
  NOT_PURCHASABLE: 'Tego się w warsztacie nie kupuje.',
  NOT_IN_RANGE: 'Ten handlarz nie prowadzi warsztatu z tym ulepszeniem.',
  CATALOG_CLOSED: 'MG ustawił zakupy tylko u handlarzy — ulepszenie kupisz w warsztacie.',
  QUOTE_CHANGED: 'Cena zmieniła się, zanim zapłaciłeś — sprawdź nową i spróbuj jeszcze raz.',
  VEHICLE_NOT_FOUND: 'To nie jest auto tej postaci.',
  NOTHING_TO_REPAIR: 'Auto jest całe — nie ma czego naprawiać.',
  VEHICLE_IN_FLEET: CPRED_VEHICLE_UPGRADE_BUY_PROBLEMS.VEHICLE_IN_FLEET,
  UPGRADE_NOT_FOR_KIND: CPRED_VEHICLE_UPGRADE_BUY_PROBLEMS.UPGRADE_NOT_FOR_KIND,
  UPGRADE_ONCE: CPRED_VEHICLE_UPGRADE_BUY_PROBLEMS.UPGRADE_ONCE,
  UPGRADE_NEEDS_REINFORCED: CPRED_VEHICLE_UPGRADE_BUY_PROBLEMS.UPGRADE_NEEDS_REINFORCED,
  UPGRADE_NEEDS_SIDECAR: CPRED_VEHICLE_UPGRADE_BUY_PROBLEMS.UPGRADE_NEEDS_SIDECAR,
};

/** Odmowy warsztatu (etap 68) — reguły montażu po swojemu, reszta jak zakup auta. */
export function vehicleWorkshopErrorText(code: string | undefined): string {
  return refusalText(code, VEHICLE_WORKSHOP_REFUSALS) ?? vehicleBuyErrorText(code);
}
