/** Puste pole formularza dla nieobecnej liczby — „PW: brak" to nie „PW 0". */
export function numberField(value: number | null | undefined): string {
  return value === undefined || value === null ? '' : String(value);
}

/** Liczba, przy której zero znaczy „nie ma” (kara 0, premia 0) — pole zostaje puste. */
export function nonZeroField(value: number | undefined): string {
  return value ? String(value) : '';
}

export function numberOrUndefined(value: string): number | undefined {
  if (value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * A comma-separated list of ids as typed by the GM (stage 16h). Trimmed and
 * emptied of blanks; the server's validator is what refuses a malformed one, so
 * a typo comes back as a named issue rather than being silently dropped here.
 */
export function idList(value: string): string[] {
  return value
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

/**
 * Efekt wpisu bez pól pustych: `undefined`, `false`, 0 i '' znikają. Gdy nie
 * zostało nic, efektu nie ma wcale — to wiersz, który MG rozstrzyga sam.
 */
export function filled<T extends object>(effect: {
  [K in keyof T]: T[K] | false | 0 | '' | undefined;
}): T | undefined {
  const kept = Object.entries(effect).filter(([, value]) => Boolean(value));
  return kept.length > 0 ? (Object.fromEntries(kept) as T) : undefined;
}
