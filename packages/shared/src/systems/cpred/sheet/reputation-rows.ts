import {
  REPUTATION_LEVEL_MAX,
  REPUTATION_LEVEL_MIN,
  REPUTATION_NOTE_MAX_LENGTH,
  REPUTATION_SOURCE_ROWS_MAX,
} from './limits.js';
import { isInteger, issue, validateText, type CpredValidationIssue } from './readers.js';
import type { CpredReputationSource } from './rows.js';

/**
 * The deeds a character is known for (stage 23c). Rejected rather than dropped
 * when malformed: they come from a GM's form, so a bad row is a typo somebody
 * should see, not stale data to be quietly swallowed.
 */
export function validateReputationSources(
  raw: unknown,
  issues: CpredValidationIssue[],
): CpredReputationSource[] | undefined {
  if (!Array.isArray(raw)) {
    issues.push(issue('reputationSources', 'Nieprawidłowy format listy Reputacji.'));
    return undefined;
  }
  if (raw.length > REPUTATION_SOURCE_ROWS_MAX) {
    issues.push(
      issue('reputationSources', `Za dużo wpisów Reputacji (limit ${REPUTATION_SOURCE_ROWS_MAX}).`),
    );
    return undefined;
  }
  const rows: CpredReputationSource[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) {
      issues.push(issue('reputationSources', 'Nieprawidłowy wiersz Reputacji.'));
      return undefined;
    }
    const row = entry as Record<string, unknown>;
    if (typeof row.id !== 'string' || row.id.length === 0 || row.id.length > 32) {
      issues.push(issue('reputationSources', 'Nieprawidłowy wiersz Reputacji.'));
      return undefined;
    }
    const level = row.level;
    if (!isInteger(level) || level < REPUTATION_LEVEL_MIN || level > REPUTATION_LEVEL_MAX) {
      issues.push(
        issue(
          'reputationSources',
          `Poziom Reputacji musi być liczbą od ${REPUTATION_LEVEL_MIN} do ${REPUTATION_LEVEL_MAX}.`,
        ),
      );
      return undefined;
    }
    const note = validateText(
      row.note ?? '',
      'reputationSources',
      'Opis wyczynu',
      REPUTATION_NOTE_MAX_LENGTH,
      issues,
    );
    if (note === undefined) return undefined;
    // The date is a label, not a timestamp — anything that is not a plain
    // `YYYY-MM-DD` is dropped rather than refused, so a half-typed field never
    // blocks the save the GM is in the middle of.
    const at =
      typeof row.at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.at) ? row.at : undefined;
    rows.push({
      id: row.id,
      level,
      note,
      ...(row.notorious === true ? { notorious: true as const } : {}),
      ...(at ? { at } : {}),
    });
  }
  return rows;
}
