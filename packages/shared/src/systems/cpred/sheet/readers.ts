import { isValidCompendiumId } from '../ids.js';
import { cpredItemUpgrade } from '../roleability.js';
import { ITEM_NAME_MAX_LENGTH, ITEM_NOTES_MAX_LENGTH, ITEM_ROWS_MAX } from './limits.js';
import type { CpredRegistry } from './registry.js';
import type { CpredItemRow } from './rows.js';

/** One human-readable (Polish) validation problem, keyed for inline display. */
export interface CpredValidationIssue {
  /** Dot path of the offending field, e.g. "stats.int" or "weapons". */
  field: string;
  message: string;
}

/** Z czym czyta się pole karty: rejestr systemu i lista zdań o błędach. */
export interface SheetReading {
  registry: CpredRegistry;
  issues: CpredValidationIssue[];
}

export function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

export function issue(field: string, message: string): CpredValidationIssue {
  return { field, message };
}

export function validateText(
  raw: unknown,
  field: string,
  label: string,
  maxLength: number,
  issues: CpredValidationIssue[],
): string | undefined {
  if (typeof raw !== 'string') {
    issues.push(issue(field, `${label} musi być tekstem.`));
    return undefined;
  }
  if (raw.length > maxLength) {
    issues.push(issue(field, `${label} jest za długi (limit ${maxLength} znaków).`));
    return undefined;
  }
  return raw;
}

function validateRowBase(
  raw: unknown,
  field: string,
  issues: CpredValidationIssue[],
): CpredItemRow | undefined {
  if (typeof raw !== 'object' || raw === null) {
    issues.push(issue(field, 'Nieprawidłowy wiersz listy.'));
    return undefined;
  }
  const input = raw as Record<string, unknown>;
  if (typeof input.id !== 'string' || input.id.length === 0 || input.id.length > 32) {
    issues.push(issue(field, 'Nieprawidłowy wiersz listy.'));
    return undefined;
  }
  const name = validateText(input.name, field, 'Nazwa', ITEM_NAME_MAX_LENGTH, issues);
  const notes = validateText(input.notes ?? '', field, 'Uwagi', ITEM_NOTES_MAX_LENGTH, issues);
  if (name === undefined || notes === undefined) return undefined;
  const compendiumId =
    typeof input.compendiumId === 'string' && isValidCompendiumId(input.compendiumId)
      ? input.compendiumId
      : undefined;
  return {
    id: input.id,
    // Nie przycinamy nazwy. Karta zapisuje się po każdym znaku, więc `trim()`
    // zjadał spację na końcu, zanim zdążyła wejść następna litera — żadnej
    // wielowyrazowej nazwy („Ciężki pancerz bojowy") nie dało się wpisać
    // ręcznie. Uwagi i pozostała proza idą przez `validateText` bez przycinania
    // i zachowują się poprawnie; nazwa była tu jedynym wyjątkiem.
    name,
    notes,
    ...(compendiumId ? { compendiumId } : {}),
    // Stage 30b: an unknown id is dropped rather than refused — the row is
    // stamped by the engine from a closed list, so a bad one is stale data.
    ...(typeof input.upgrade === 'string' && cpredItemUpgrade(input.upgrade)
      ? { upgrade: input.upgrade }
      : {}),
    ...(input.upgrade === 'exoticAmmo' &&
    typeof input.upgradeAmmoId === 'string' &&
    isValidCompendiumId(input.upgradeAmmoId)
      ? { upgradeAmmoId: input.upgradeAmmoId }
      : {}),
  };
}

export function validateRows<T extends CpredItemRow>(
  raw: unknown,
  field: string,
  issues: CpredValidationIssue[],
  extend: (base: CpredItemRow, input: Record<string, unknown>) => T | undefined,
): T[] | undefined {
  if (!Array.isArray(raw)) {
    issues.push(issue(field, 'Nieprawidłowy format listy.'));
    return undefined;
  }
  if (raw.length > ITEM_ROWS_MAX) {
    issues.push(issue(field, `Za dużo pozycji na liście (limit ${ITEM_ROWS_MAX}).`));
    return undefined;
  }
  const rows: T[] = [];
  for (const entry of raw) {
    const base = validateRowBase(entry, field, issues);
    if (!base) return undefined;
    const row = extend(base, entry as Record<string, unknown>);
    if (!row) return undefined;
    rows.push(row);
  }
  return rows;
}

/** Etap 79h2: id wiersza schowka — krótki napis; zły odpada po cichu, wiersz zostaje. */
export function readStash(raw: unknown): boolean {
  return typeof raw === 'string' && raw.length > 0 && raw.length <= 64;
}
