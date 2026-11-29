/**
 * Płatna naprawa u technika-NPC-a (zlecenie MG z 29.11.2026).
 *
 * Bliźniak kliniki (`clinic.ts`): technik z karty NPC-a z włączonym
 * `repairService` robi to, co Technik drużyny robi kubkiem — zwykłą naprawę
 * pancerza (s. 140) i auta (s. 147) — tylko że Test rzuca serwer z jego karty,
 * a klient płaci z góry. Podręcznik ceny usługi nie podaje, więc obowiązują
 * decyzje MG z 29.11:
 *
 * - pancerz i tarcza: **połowa ceny katalogowej** sztuki, bez względu na to,
 *   jak bardzo jest starta; auto: cena warsztatu z etapu 68 (50 ed za PUK);
 *   oba razy „Cena %” sklepu technika, jeśli ten ma sklep;
 * - **fachowiec poprawia do skutku**: oblany Test to połowa czasu pracy
 *   i rzut od nowa (s. 140), cena się nie zmienia; po
 *   `CPRED_REPAIR_SHOP_ATTEMPTS` porażkach z rzędu technik się poddaje
 *   i oddaje pieniądze za tę rzecz (rozstrzygnięcie bez pytania);
 * - czas pracy to propozycje zegara dla MG na kartach rzutu, jak przy
 *   naprawie Technikiem drużyny.
 *
 * Moduł czysty: z wierszy, które serwer już wyczytał (wpis Kompendium i cena
 * kampanii), składa **ofertę**, a z zaznaczonych pozycji — **rachunek**. Te
 * same dwie funkcje liczą okno gracza i zapłatę na serwerze.
 */

import type { CpredArmorRow, CpredCharacterData, CpredRegistry } from './character.js';
import type { CostCategory } from './compendium.js';
import {
  CPRED_ARMOR_REPAIR_SKILL_ID,
  CPRED_REPAIR_SKILL_FALLBACK_NAMES,
  cpredArmorNeedsRepair,
  cpredArmorRepairTask,
} from './repair.js';
import { CPRED_VEHICLE_DAMAGE, cpredVehicleRepairQuote } from './vehicle-upgrade-shop.js';
import { cpredVehicleRepairTask } from './vehiclework.js';
import {
  cpredVehicleDerived,
  cpredVehicleTechSkillId,
  type CpredVehicleStats,
} from './vehicles.js';

/** Ile razy z rzędu technik obleje, zanim odda rzecz i pieniądze. */
export const CPRED_REPAIR_SHOP_ATTEMPTS = 5;

/** Pancerz bez ceny (wiersz bez wpisu Kompendium) — jak przy PT: szczebel „Drogi”. */
export const CPRED_REPAIR_SHOP_UNKNOWN_CATEGORY: CostCategory = 'costly';

/** Cena naprawy sztuki pancerza: połowa ceny katalogowej z „Cena %” sklepu, co najmniej 1 ed. */
export function cpredRepairShopArmorPrice(catalogPrice: number, priceMul = 100): number {
  return Math.max(1, Math.round((catalogPrice * priceMul) / 200));
}

/** Sztuka pancerza z karty klienta z tym, co serwer doczytał z Kompendium kampanii. */
export interface CpredRepairShopArmorInput {
  row: CpredArmorRow;
  /** Pasmo ceny wpisu — PT i czas (s. 140); `null` — wiersz bez wpisu. */
  category: CostCategory | null;
  /** Cena katalogowa sztuki w ed (cennik kampanii). */
  price: number;
}

export interface CpredRepairShopVehicleInput {
  id: string;
  name: string;
  stats: CpredVehicleStats;
}

/** Jedna pozycja oferty — sztuka pancerza albo auto. */
export interface CpredRepairShopItem {
  /** `armor:<id wiersza>` albo `vehicle:<id auta>` — tym klient zaznacza pozycję. */
  id: string;
  kind: 'armor' | 'vehicle';
  /** Id wiersza pancerza albo auta. */
  targetId: string;
  label: string;
  /** „OB 7/11”, „OB 11/11 (prowizorka)”, „Poważne uszkodzenia · PUK 12/40”. */
  state: string;
  skillId: string;
  skillName: string;
  dv: number;
  /** Czas jednej udanej pracy w minutach zegara świata. */
  minutes: number;
  price: number;
}

export interface CpredRepairShopOffer {
  items: CpredRepairShopItem[];
}

export const CPRED_REPAIR_SHOP_ARMOR_PREFIX = 'armor:';
export const CPRED_REPAIR_SHOP_VEHICLE_PREFIX = 'vehicle:';

function skillName(registry: CpredRegistry, skillId: string): string {
  return (
    registry.skills.find((entry) => entry.id === skillId)?.name ??
    CPRED_REPAIR_SKILL_FALLBACK_NAMES[skillId] ??
    skillId
  );
}

function armorState(row: CpredArmorRow): string {
  return `OB ${row.spCurrent}/${row.sp}${row.fieldRepair ? ' (prowizorka)' : ''}`;
}

/**
 * Co ten technik naprawi temu klientowi: każda sztuka pancerza, która
 * potrzebuje zwykłej naprawy (starte OB albo trwająca łata), i każde
 * uszkodzone auto klienta. Technik nie musi znać Umiejętności — Test idzie
 * na samą TECH, jak u Technika drużyny.
 */
export function cpredRepairShopOffer(
  input: {
    armor: readonly CpredRepairShopArmorInput[];
    vehicles: readonly CpredRepairShopVehicleInput[];
    /** „Cena %” sklepu technika; brak sklepu — 100. */
    priceMul?: number;
  },
  registry: CpredRegistry,
): CpredRepairShopOffer {
  const priceMul = input.priceMul ?? 100;
  const items: CpredRepairShopItem[] = [];
  const armorSkill = skillName(registry, CPRED_ARMOR_REPAIR_SKILL_ID);
  for (const { row, category, price } of input.armor) {
    if (!cpredArmorNeedsRepair(row)) continue;
    const task = cpredArmorRepairTask(category, row.upgrade);
    items.push({
      id: `${CPRED_REPAIR_SHOP_ARMOR_PREFIX}${row.id}`,
      kind: 'armor',
      targetId: row.id,
      label: row.name,
      state: armorState(row),
      skillId: CPRED_ARMOR_REPAIR_SKILL_ID,
      skillName: armorSkill,
      dv: task.dv,
      minutes: task.minutes,
      price: cpredRepairShopArmorPrice(price, priceMul),
    });
  }
  for (const vehicle of input.vehicles) {
    const task = cpredVehicleRepairTask(vehicle.stats);
    const quote = cpredVehicleRepairQuote(vehicle.stats, { priceMul });
    if (!task || !quote) continue;
    const skillId = cpredVehicleTechSkillId(vehicle.stats.kind);
    items.push({
      id: `${CPRED_REPAIR_SHOP_VEHICLE_PREFIX}${vehicle.id}`,
      kind: 'vehicle',
      targetId: vehicle.id,
      label: vehicle.name,
      state: `${CPRED_VEHICLE_DAMAGE[task.damage].label} · PUK ${vehicle.stats.hp}/${cpredVehicleDerived(vehicle.stats).hpMax}`,
      skillId,
      skillName: skillName(registry, skillId),
      dv: task.dv,
      minutes: task.minutes,
      price: quote.price,
    });
  }
  return { items };
}

export type CpredRepairShopProblem = 'NOTHING_SELECTED' | 'UNKNOWN_REPAIR_ITEM';

export interface CpredRepairShopBill {
  items: CpredRepairShopItem[];
  total: number;
}

/**
 * Rachunek za zaznaczone pozycje: suma cen, kolejność oferty (najpierw
 * pancerz). Pozycja spoza oferty to odmowa — oferta mogła się zmienić między
 * oknem a zapłatą.
 */
export function cpredRepairShopBill(
  offer: CpredRepairShopOffer,
  selected: readonly string[],
): { ok: true; bill: CpredRepairShopBill } | { ok: false; error: CpredRepairShopProblem } {
  const items: CpredRepairShopItem[] = [];
  for (const id of new Set(selected)) {
    const item = offer.items.find((entry) => entry.id === id);
    if (!item) return { ok: false, error: 'UNKNOWN_REPAIR_ITEM' };
    items.push(item);
  }
  if (items.length === 0) return { ok: false, error: 'NOTHING_SELECTED' };
  items.sort((a, b) => offer.items.indexOf(a) - offer.items.indexOf(b));
  return { ok: true, bill: { items, total: items.reduce((sum, item) => sum + item.price, 0) } };
}

/** Czy karta przyjmuje naprawy — pole `repairService`, brak znaczy nie. */
export function cpredOffersRepairService(
  data: Pick<CpredCharacterData, 'repairService' | 'container'>,
): boolean {
  return data.repairService === true && !data.container;
}

/* ------------------------------------------------------------------ *
 * Protokół (`repairshop:offer`, `repairshop:repair`)
 * ------------------------------------------------------------------ */

/** Klient → serwer: co ten technik naprawi tej postaci i za ile. */
export interface RepairShopOfferPayload {
  /** Figura technika — uchwytem jest żeton, bo karty NPC-a gracz nie ma. */
  techTokenId: string;
  /** Karta klienta: własna gracza (MG — dowolna przy technika). */
  characterId: string;
}

export interface RepairShopOfferResult {
  techName: string;
  clientName: string;
  items: CpredRepairShopItem[];
  /** Gotówka klienta — okno wyszarza „Zapłać”, gdy nie starcza. */
  eddies: number;
}

/** Klient → serwer: „Zapłać i napraw”. */
export interface RepairShopRepairPayload extends RepairShopOfferPayload {
  items: string[];
  /** Suma, którą pokazało okno — inna po stronie serwera to `QUOTE_CHANGED`. */
  expectTotal: number;
}

export interface RepairShopRepairResult {
  total: number;
  /** Pozycje, przy których technik się poddał — zwrot ich ceny. */
  gaveUp: string[];
  refunded: number;
}
