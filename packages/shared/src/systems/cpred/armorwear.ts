/**
 * Zakładanie i zdejmowanie pancerza w walce (zlecenie MG z 29.11.2026).
 *
 * „Zmiana pancerza powinna w trakcie walki kosztować dwie akcje (zdjęcie starego
 * jedna plus założenie nowego też jedna akcja)”. Rozstrzygnięcia MG z tego dnia:
 *
 *  - **każdy gest osobno** — „Zdejmij” to Akcja, „Załóż” to Akcja; tura ma jedną
 *    Akcję, więc zamiana zajmuje dwie tury tej postaci,
 *  - **w walce nie zakłada się na zajęte miejsce** — najpierw stara sztuka musi
 *    zejść; poza walką dalej można nosić słabszą pod spodem („słabsza”),
 *  - **tarcza tak samo** — przygotowanie i odrzucenie tarczy to po Akcji, jak
 *    w katalogu akcji podręcznika („Przygotuj/upuść tarczę”).
 *
 * Poza walką oba gesty są darmowe — budżetu nie ma, więc nie ma czego płacić.
 * Gest księguje `armor:wear` na serwerze; łata karty `equipped` nie zmieni.
 */

import type { CpredArmorRow } from './character.js';
import { cpredIsCasingRow } from './casing.js';
import {
  CPRED_CHROME_SHIELD_BROKEN_MESSAGE,
  cpredChromeShieldFoldProblem,
  cpredChromeShieldSourceId,
} from './chromeshield.js';
import { cpredEmpRowOff, type CpredEmpSheet } from './chromeemp.js';
import { CPRED_CHROME_ARMOR_FIXED_MESSAGE, cpredIsChromePlatingRow } from './chromeplating.js';
import type { ArmorLocation } from './locations.js';
import { CPRED_ACTION_ARMOR_OFF, CPRED_ACTION_ARMOR_ON, CPRED_ACTION_SHIELD } from './turn.js';

export type CpredArmorWearMode = 'wear' | 'remove';

export type CpredArmorWearProblem =
  /** Obudowa maszyny jest częścią figury — nie schodzi i nie wchodzi. */
  | 'ARMOR_CASING'
  /** W walce miejsce zajmuje inna założona sztuka — najpierw ją zdejmij. */
  | 'ARMOR_SLOT_TAKEN'
  /** Etap 79e2: tarcza z ręki bez PW — ani się nie rozkłada, ani nie składa (s. 364). */
  | 'SHIELD_BROKEN'
  /** Etap 79g1: pancerz z chromu siedzi pod skórą — nie schodzi i nie wchodzi. */
  | 'CHROME_ARMOR_FIXED'
  /** Etap 79g2: tarcza z ręki wyłączona EMP stoi, jak stała — bez „Rozłóż / Złóż”. */
  | 'CHROME_EMP_OFF';

/** Miejsca, które sztuka zajmuje — sztuka z kapturem stoi na korpusie i na głowie. */
function coveredLocations(row: Pick<CpredArmorRow, 'location' | 'coversHead'>): ArmorLocation[] {
  return row.location === 'body' && row.coversHead === true ? ['body', 'head'] : [row.location];
}

/** Czy gest cokolwiek zmienia — „Załóż” na założonej sztuce to omyłka, nie Akcja. */
export function cpredArmorWearChanges(row: CpredArmorRow, mode: CpredArmorWearMode): boolean {
  const worn = row.equipped !== false;
  return mode === 'wear' ? !worn : worn;
}

/**
 * Założona sztuka, która w walce zagradza miejsce `row` — albo null.
 * Liczy się każda inna założona sztuka o wspólnym miejscu, także obudowa.
 */
export function cpredArmorSlotBlocker(
  armor: readonly CpredArmorRow[],
  row: CpredArmorRow,
): CpredArmorRow | null {
  const wanted = coveredLocations(row);
  return (
    armor.find(
      (other) =>
        other.id !== row.id &&
        other.equipped !== false &&
        // Etap 79g1: pancerz z chromu jest pod skórą — kurtka idzie na wierzch.
        !cpredIsChromePlatingRow(other) &&
        coveredLocations(other).some((location) => wanted.includes(location)),
    ) ?? null
  );
}

/** Czemu gestu nie da się wykonać — null, gdy można. */
export function cpredArmorWearProblem(
  armor: readonly CpredArmorRow[],
  row: CpredArmorRow,
  mode: CpredArmorWearMode,
  inCombat: boolean,
  /** Etap 79g2: chrom karty z wyłączonym EMP — tarcza z wyłączonego wszczepu stoi. */
  chrome: CpredEmpSheet = {},
): CpredArmorWearProblem | null {
  if (cpredIsCasingRow(row)) return 'ARMOR_CASING';
  if (cpredIsChromePlatingRow(row)) return 'CHROME_ARMOR_FIXED';
  const broken = cpredChromeShieldFoldProblem(row);
  if (broken) return broken;
  const source = cpredChromeShieldSourceId(row.id);
  if (source !== null && cpredEmpRowOff(chrome, source)) return 'CHROME_EMP_OFF';
  if (mode === 'wear' && inCombat && cpredArmorSlotBlocker(armor, row)) return 'ARMOR_SLOT_TAKEN';
  return null;
}

/** Akcja z katalogu, którą gest płaci w walce. */
export function cpredArmorWearActionId(row: CpredArmorRow, mode: CpredArmorWearMode): string {
  if (row.location === 'shield') return CPRED_ACTION_SHIELD;
  return mode === 'wear' ? CPRED_ACTION_ARMOR_ON : CPRED_ACTION_ARMOR_OFF;
}

/**
 * Czy łata karty zmienia, co postać ma na sobie — `equipped` wiersza, który
 * już był na karcie. Nowe wiersze i wyrzucone nie liczą się: dokłada je MG,
 * a wyrzucenie to osobny gest.
 */
export function cpredArmorWearPatched(
  before: readonly CpredArmorRow[],
  after: readonly CpredArmorRow[],
): boolean {
  const old = new Map(before.map((row) => [row.id, row.equipped !== false]));
  return after.some((row) => old.has(row.id) && old.get(row.id) !== (row.equipped !== false));
}

/** Zdania odmów dla paska klienta. */
export const CPRED_ARMOR_WEAR_MESSAGES: Record<CpredArmorWearProblem, string> = {
  ARMOR_CASING: 'Obudowa maszyny jest częścią figury — nie da się jej zdjąć ani założyć.',
  ARMOR_SLOT_TAKEN:
    'W walce nie założysz pancerza na zajęte miejsce — najpierw zdejmij ten, który masz na sobie (to osobna Akcja).',
  SHIELD_BROKEN: CPRED_CHROME_SHIELD_BROKEN_MESSAGE,
  CHROME_ARMOR_FIXED: CPRED_CHROME_ARMOR_FIXED_MESSAGE,
  CHROME_EMP_OFF:
    'Tarcza z ręki nie działa (EMP) — stoi tak, jak stała, dopóki nie zejdzie status EMP.',
};
