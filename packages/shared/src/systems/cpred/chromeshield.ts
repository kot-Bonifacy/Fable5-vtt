/**
 * Wysuwana tarcza jako stały wiersz tarczy (etap 79e2, G4; bramka MG z 04.12,
 * decyzje z 05.12).
 *
 * Wszczep niesie w cyberręce Tarczę kuloodporną (s. 364, tarcza s. 350 i 183).
 * Ten moduł robi z niego **wiersz pancerza w miejscu „Tarcza”**, który:
 *
 *  - powstaje sam, gdy wszczep wchodzi do ciała, i znika, gdy z niego wychodzi
 *    — dokłada go `normalizeCharacterData` (`cpredWithChromeShields`), jak
 *    cyberbroń; id to `chrome:<id wiersza wszczepu>`;
 *  - przychodzi **złożony** (`equipped: false` — złożona tarcza jest ukryta
 *    i nie zajmuje ręki); „Rozłóż / Złóż” to zwykły gest tarczy `armor:wear`
 *    (Akcja w walce, `CPRED_ACTION_SHIELD`), ale tylko póki tarcza ma choć
 *    1 PW (`cpredChromeShieldFoldProblem` → `SHIELD_BROKEN`) — zniszczona
 *    zostaje, jak była, aż do naprawy albo wymiany;
 *  - nie jest przedmiotem: nie wędruje w handlu, łupie ani na półce, a gracz
 *    nie wyrzuci jej łatą (`itemlocks.ts`);
 *  - da się ją **wymienić poza walką** na Tarczę kuloodporną z Wyposażenia
 *    (decyzja MG z 05.12, `cpredSwapChromeShield`): ręka bierze liczby tamtej,
 *    a zużyta wraca do Wyposażenia jako zwykła tarcza.
 *
 * Moduł nie importuje karty w czasie działania.
 */

import type { CpredArmorRow } from './character.js';
import { CPRED_CHROME_WEAPON_ROW_PREFIX, cpredChromeWeaponSourceId } from './cyberweapons.js';

/** Tarcza kuloodporna z katalogu (s. 350) — ta, którą wszczep niesie i na którą się wymienia. */
export const CPRED_BULLETPROOF_SHIELD_ID = 'armor.bulletproof-shield';

/** OB Tarczy kuloodpornej (s. 350); ręka dostaje ją świeżą przy montażu. */
export const CPRED_CHROME_SHIELD_SP = 10;

const SHIELD_PIECE_IDS: readonly string[] = ['cyberware.wysuwana-tarcza'];
const SHIELD_PIECE_NAMES: readonly string[] = ['wysuwana tarcza'];

/** Czy ten wszczep to Wysuwana tarcza (po wpisie albo nazwie). */
export function cpredIsChromeShieldPiece(piece: { compendiumId?: string; name: string }): boolean {
  return (
    (piece.compendiumId !== undefined && SHIELD_PIECE_IDS.includes(piece.compendiumId)) ||
    SHIELD_PIECE_NAMES.includes(piece.name.trim().toLowerCase())
  );
}

/** Czy to wiersz pancerza z chromu (tarcza z ręki) — po id, wiersz nigdzie nie wędruje. */
export function cpredIsChromeArmorRow(row: { id: string } | string): boolean {
  return (typeof row === 'string' ? row : row.id).startsWith(CPRED_CHROME_WEAPON_ROW_PREFIX);
}

/** Czy tarcza jest Tarczą kuloodporną, na którą wolno wymienić tę z ręki. */
export function cpredIsBulletproofShieldRow(row: CpredArmorRow): boolean {
  return (
    !cpredIsChromeArmorRow(row) &&
    row.location === 'shield' &&
    row.compendiumId === CPRED_BULLETPROOF_SHIELD_ID
  );
}

interface ShieldPiece {
  id: string;
  name: string;
  compendiumId?: string;
}

function chromeShieldRow<A extends CpredArmorRow>(piece: ShieldPiece, old: A | undefined): A {
  const sp = old ? Math.max(1, old.sp) : CPRED_CHROME_SHIELD_SP;
  const row: CpredArmorRow = {
    id: `${CPRED_CHROME_WEAPON_ROW_PREFIX}${piece.id}`,
    name: piece.name,
    notes: old?.notes ?? '',
    compendiumId: CPRED_BULLETPROOF_SHIELD_ID,
    sp,
    spCurrent: old ? Math.max(0, Math.min(old.spCurrent, sp)) : sp,
    location: 'shield',
    // Świeża tarcza przychodzi złożona — ukryta, ręka wolna. Zapisana: czytnik
    // karty gubi `equipped: true` („brak pola — założona”), więc pytamy o `false`.
    equipped: old ? old.equipped !== false : false,
    ...(old?.upgrade ? { upgrade: old.upgrade } : {}),
    ...(old?.fieldRepair ? { fieldRepair: old.fieldRepair } : {}),
    ...(old?.fieldRepairSpent ? { fieldRepairSpent: true as const } : {}),
  };
  return row as A;
}

/**
 * Lista pancerza z tarczami z ręki zgodnymi z ciałem: każda Wysuwana tarcza ma
 * swój wiersz (istniejący zostaje z OB, stanem złożenia, Ulepszaniem i uwagami),
 * a wiersz po wyjętym wszczepie znika razem z nim.
 */
export function cpredWithChromeShields<A extends CpredArmorRow>(data: {
  cyberware: readonly ShieldPiece[];
  armor: readonly A[];
}): A[] {
  const wanted = new Map<string, ShieldPiece>();
  for (const piece of data.cyberware) {
    if (cpredIsChromeShieldPiece(piece)) {
      wanted.set(`${CPRED_CHROME_WEAPON_ROW_PREFIX}${piece.id}`, piece);
    }
  }
  // Etap 79g1: pancerz z chromu (głowa, korpus) też ma prefiks `chrome:`, ale
  // pilnuje go `chromeplating.ts` — tu liczą się tylko tarcze.
  const isShieldRow = (row: CpredArmorRow) =>
    cpredIsChromeArmorRow(row) && row.location === 'shield';
  if (wanted.size === 0 && !data.armor.some(isShieldRow)) {
    return data.armor as A[];
  }
  const placed = new Set<string>();
  const armor: A[] = [];
  for (const row of data.armor) {
    if (!isShieldRow(row)) {
      armor.push(row);
      continue;
    }
    const piece = wanted.get(row.id);
    if (!piece || placed.has(row.id)) continue;
    placed.add(row.id);
    armor.push(chromeShieldRow(piece, row));
  }
  for (const [id, piece] of wanted) {
    if (!placed.has(id)) armor.push(chromeShieldRow<A>(piece, undefined));
  }
  return armor;
}

/** Lista pancerza bez tarcz z ręki — to, co jest przedmiotem. */
export function cpredWithoutChromeArmor<A extends { id: string }>(armor: readonly A[]): A[] {
  return armor.filter((row) => !cpredIsChromeArmorRow(row));
}

/** Id wszczepu, z którego jest ta tarcza; inne id — `null`. */
export function cpredChromeShieldSourceId(rowId: string): string | null {
  return cpredChromeWeaponSourceId(rowId);
}

/**
 * Czemu tarczy z ręki nie da się rozłożyć ani złożyć: „jeśli tarcza ma co
 * najmniej 1 PW” (s. 364). Inny wiersz — `null` (zwykłą zniszczoną tarczę
 * wolno upuścić, s. 183).
 */
export function cpredChromeShieldFoldProblem(row: CpredArmorRow): 'SHIELD_BROKEN' | null {
  return cpredIsChromeArmorRow(row) && row.spCurrent < 1 ? 'SHIELD_BROKEN' : null;
}

export const CPRED_CHROME_SHIELD_BROKEN_MESSAGE =
  'Tarcza z ręki nie ma już PW — nie rozłożysz jej ani nie złożysz, dopóki jej nie naprawisz albo nie wymienisz.';

export type CpredChromeShieldSwapProblem =
  /** Nie ma takiej tarczy z ręki. */
  | 'CHROME_SHIELD_NOT_FOUND'
  /** Wskazany wiersz nie jest Tarczą kuloodporną z Wyposażenia. */
  | 'NOT_A_BULLETPROOF_SHIELD';

export const CPRED_CHROME_SHIELD_SWAP_MESSAGES: Record<CpredChromeShieldSwapProblem, string> = {
  CHROME_SHIELD_NOT_FOUND: 'Ta postać nie ma takiej tarczy w cyberręce.',
  NOT_A_BULLETPROOF_SHIELD: 'Tarczę z ręki wymienia się tylko na Tarczę kuloodporną z Wyposażenia.',
};

/** Tarcze kuloodporne z Wyposażenia, na które da się wymienić tę z ręki. */
export function cpredChromeShieldSwapCandidates<A extends CpredArmorRow>(armor: readonly A[]): A[] {
  return armor.filter(cpredIsBulletproofShieldRow);
}

/**
 * Wymiana tarczy z ręki na Tarczę kuloodporną z Wyposażenia (s. 364, decyzja
 * MG z 05.12): ręka bierze OB, Ulepszanie i Prowizorkę tamtej sztuki, a zużyta
 * wraca jako zwykła tarcza — odłożona, z liczbami, które miała w ręce. Stan
 * złożenia ręki się nie zmienia. Poza walką pilnuje serwer.
 */
export function cpredSwapChromeShield<D extends { armor: readonly CpredArmorRow[] }>(
  data: D,
  chromeRowId: string,
  shieldRowId: string,
): { ok: true; data: D } | { ok: false; error: CpredChromeShieldSwapProblem } {
  const chrome = data.armor.find((row) => row.id === chromeRowId);
  if (!chrome || !cpredIsChromeArmorRow(chrome)) {
    return { ok: false, error: 'CHROME_SHIELD_NOT_FOUND' };
  }
  const other = data.armor.find((row) => row.id === shieldRowId);
  if (!other || !cpredIsBulletproofShieldRow(other)) {
    return { ok: false, error: 'NOT_A_BULLETPROOF_SHIELD' };
  }
  const numbers = (row: CpredArmorRow) => ({
    sp: row.sp,
    spCurrent: row.spCurrent,
    ...(row.upgrade ? { upgrade: row.upgrade } : {}),
    ...(row.fieldRepair ? { fieldRepair: row.fieldRepair } : {}),
    ...(row.fieldRepairSpent ? { fieldRepairSpent: true as const } : {}),
  });
  const strip = (row: CpredArmorRow): CpredArmorRow => {
    const { upgrade: _upgrade, fieldRepair: _repair, fieldRepairSpent: _spent, ...rest } = row;
    return rest;
  };
  const nextChrome: CpredArmorRow = { ...strip(chrome), ...numbers(other) };
  const nextOther: CpredArmorRow = { ...strip(other), ...numbers(chrome), equipped: false };
  return {
    ok: true,
    data: {
      ...data,
      armor: data.armor.map((row) =>
        row.id === chrome.id ? nextChrome : row.id === other.id ? nextOther : row,
      ),
    },
  };
}
