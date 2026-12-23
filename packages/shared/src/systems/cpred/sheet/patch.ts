import type { CpredCharacterData } from './data.js';
import { CLEARED, SHEET_FIELDS } from './fields.js';
import { issue, type CpredValidationIssue, type SheetReading } from './readers.js';
import type { CpredRegistry } from './registry.js';

/** Wpisuje do łaty jedno pole karty, o ile stoi w danych i dało się przeczytać. */
function readField<K extends keyof typeof SHEET_FIELDS>(
  key: K,
  input: Record<string, unknown>,
  patch: Partial<CpredCharacterData>,
  reading: SheetReading,
): void {
  if (!(key in input)) return;
  const value = SHEET_FIELDS[key](input[key], reading);
  if (value === undefined) return;
  patch[key] = (value === CLEARED ? undefined : value) as CpredCharacterData[K];
}

/** Validates every recognized top-level key, collecting problems as it goes. */
export function collectCharacterDataPatch(
  raw: unknown,
  registry: CpredRegistry,
): { patch: Partial<CpredCharacterData>; issues: CpredValidationIssue[] } {
  if (typeof raw !== 'object' || raw === null) {
    return { patch: {}, issues: [issue('data', 'Nieprawidłowe dane karty.')] };
  }
  const patch: Partial<CpredCharacterData> = {};
  const reading: SheetReading = { registry, issues: [] };
  for (const key of Object.keys(SHEET_FIELDS) as (keyof typeof SHEET_FIELDS)[]) {
    readField(key, raw as Record<string, unknown>, patch, reading);
  }
  return { patch, issues: reading.issues };
}

/**
 * Validates a partial sheet patch (any subset of top-level keys). Returns the
 * cleaned patch, or the list of Polish problems when anything is invalid —
 * the client renders them inline, the server refuses to save.
 */
export function validateCharacterDataPatch(
  raw: unknown,
  registry: CpredRegistry,
):
  { ok: true; patch: Partial<CpredCharacterData> } | { ok: false; issues: CpredValidationIssue[] } {
  const { patch, issues } = collectCharacterDataPatch(raw, registry);
  // 31.10.2026: dwa wiersze o tym samym id przechodziły blokadę przedmiotów
  // gracza — łata `[B, B]` zamiast `[A, B]` wyjmowała A i dublowała B bez
  // montażu, zapłaty i Utraty Człowieczeństwa. Sprawdzane tylko tu, a nie
  // w `validateRows`: odczyt karty jest tolerancyjny i nie może zgubić całej
  // listy przez jedną starą kopię.
  for (const field of ['weapons', 'armor', 'gear', 'cyberware'] as const) {
    const rows = patch[field];
    if (rows && new Set(rows.map((row) => row.id)).size !== rows.length) {
      issues.push(issue(field, 'Dwa wiersze listy mają to samo id.'));
    }
  }
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, patch };
}
