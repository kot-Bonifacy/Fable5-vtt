import { isValidCompendiumId } from '../ids.js';
import {
  CPRED_HEAD_DAMAGE_MULTIPLIER,
  CPRED_HEAD_DAMAGE_MULTIPLIER_MAX,
  INJURY_ACTION_PENALTY_MIN,
  INJURY_CONDITION_MAX_LENGTH,
  INJURY_MOVE_PENALTY_MIN,
  type CpredConditionalPenalty,
} from '../locations.js';
import {
  CRITICAL_INJURY_EFFECT_MAX_LENGTH,
  CRITICAL_INJURY_ROWS_MAX,
  ITEM_NAME_MAX_LENGTH,
} from './limits.js';
import { isInteger, issue, validateText, type CpredValidationIssue } from './readers.js';
import type { CpredCriticalInjuryRow, CpredPatchedInjury, CpredTimedInjury } from './rows.js';

/**
 * The self-healing half of an injury row (stage 16h), or undefined when the
 * wound is an ordinary one.
 *
 * Dropped rather than refused when malformed: a broken timer would otherwise
 * throw the whole sheet away, and the safe failure here is a wound that stays
 * until somebody takes it off — which is what every wound did before 16h.
 */
function validateTimedInjury(raw: unknown): { timed: CpredTimedInjury } | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const value = raw as Record<string, unknown>;
  if (typeof value.source !== 'string' || value.source.length === 0) return undefined;
  const durationS = value.durationS;
  if (!isInteger(durationS) || durationS <= 0) return undefined;
  const expires = value.expiresAtRound;
  return {
    timed: {
      source: value.source.slice(0, ITEM_NAME_MAX_LENGTH),
      durationS,
      ...(isInteger(expires) && expires > 0 ? { expiresAtRound: expires } : {}),
    },
  };
}

/**
 * The same rows, repaired rather than rejected — for a statist's profile.
 *
 * A sheet's injuries come from a validated JSON column and a bad one is a bug
 * worth surfacing; a statist's come from the same engine but live in a token's
 * `combatProfile`, which the whole of `statist.ts` treats as „never throws,
 * always returns something playable". Same validator, discarded issues.
 */
export function sanitizeCriticalInjuryRows(raw: unknown): CpredCriticalInjuryRow[] {
  if (!Array.isArray(raw)) return [];
  const discarded: CpredValidationIssue[] = [];
  const rows: CpredCriticalInjuryRow[] = [];
  for (const entry of raw) {
    const parsed = validateCriticalInjuries([entry], discarded);
    if (parsed && parsed[0]) rows.push(parsed[0]);
  }
  return rows;
}

/**
 * Critical Injuries carried by the sheet. Malformed rows are rejected rather
 * than dropped: they are written by the server after a damage roll, so a bad
 * one means a bug, not stale user input.
 */
export function validateCriticalInjuries(
  raw: unknown,
  issues: CpredValidationIssue[],
): CpredCriticalInjuryRow[] | undefined {
  if (!Array.isArray(raw)) {
    issues.push(issue('criticalInjuries', 'Nieprawidłowy format listy ran krytycznych.'));
    return undefined;
  }
  if (raw.length > CRITICAL_INJURY_ROWS_MAX) {
    issues.push(
      issue('criticalInjuries', `Za dużo ran krytycznych (limit ${CRITICAL_INJURY_ROWS_MAX}).`),
    );
    return undefined;
  }
  const rows: CpredCriticalInjuryRow[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) {
      issues.push(issue('criticalInjuries', 'Nieprawidłowy wiersz rany krytycznej.'));
      return undefined;
    }
    const row = entry as Record<string, unknown>;
    if (typeof row.id !== 'string' || !isValidCompendiumId(row.id)) {
      issues.push(issue('criticalInjuries', 'Nieprawidłowy identyfikator rany krytycznej.'));
      return undefined;
    }
    const name = validateText(
      row.name,
      'criticalInjuries',
      'Nazwa rany',
      ITEM_NAME_MAX_LENGTH,
      issues,
    );
    const effect = validateText(
      row.effect ?? '',
      'criticalInjuries',
      'Efekt rany',
      CRITICAL_INJURY_EFFECT_MAX_LENGTH,
      issues,
    );
    if (name === undefined || effect === undefined) return undefined;
    const rolled = row.rolled;
    const penalty = row.deathSavePenalty;
    const movePenalty = row.movePenalty;
    const actionPenalty = row.actionPenalty;
    const headMultiplier = row.headDamageMultiplier;
    const conditional = readConditionalPenalty(row.conditionalPenalty);
    rows.push({
      id: row.id,
      name,
      effect,
      ...(isInteger(rolled) && rolled >= 2 && rolled <= 12 ? { rolled } : {}),
      ...(isInteger(penalty) && penalty > 0 && penalty <= 5 ? { deathSavePenalty: penalty } : {}),
      ...(isInteger(movePenalty) && movePenalty < 0 && movePenalty >= INJURY_MOVE_PENALTY_MIN
        ? { movePenalty }
        : {}),
      // Prowieniencja rany nazwanej (31.08) — kopiowana jak każda inna flaga,
      // bo bez niej pierwszy zapis karty zamieniłby ranę nadaną w bezimienną.
      ...(row.assigned === true ? { assigned: true as const } : {}),
      // The machine effects of stage 14e. Booleans are copied only when true,
      // so a row that never had them stays byte-identical after a round trip.
      ...(row.noActionNextTurn === true ? { noActionNextTurn: true as const } : {}),
      ...(row.noMoveAfterRun === true ? { noMoveAfterRun: true as const } : {}),
      ...(row.dotAfterRun === true ? { dotAfterRun: true as const } : {}),
      ...(row.noDodge === true ? { noDodge: true as const } : {}),
      ...(isInteger(actionPenalty) &&
      actionPenalty < 0 &&
      actionPenalty >= INJURY_ACTION_PENALTY_MIN
        ? { actionPenalty }
        : {}),
      // The skull and the conditional penalty travel exactly like the flags
      // above: dropped rather than rejected when malformed, because a wound is
      // written by the engine and a bad field is stale data, not a typo
      // somebody is waiting to fix.
      ...(isInteger(headMultiplier) &&
      headMultiplier > CPRED_HEAD_DAMAGE_MULTIPLIER &&
      headMultiplier <= CPRED_HEAD_DAMAGE_MULTIPLIER_MAX
        ? { headDamageMultiplier: headMultiplier }
        : {}),
      ...(conditional ? { conditionalPenalty: conditional } : {}),
      // Stage 30b: the two treatment sentences, dropped rather than rejected
      // like the fields above — they are copied from the compendium, not typed.
      ...(typeof row.quickFix === 'string' && row.quickFix.trim().length > 0
        ? { quickFix: row.quickFix.slice(0, CRITICAL_INJURY_EFFECT_MAX_LENGTH) }
        : {}),
      ...(typeof row.treatment === 'string' && row.treatment.trim().length > 0
        ? { treatment: row.treatment.slice(0, CRITICAL_INJURY_EFFECT_MAX_LENGTH) }
        : {}),
      // Stage 16h: a wound that heals by itself keeps its timer through every
      // round trip, or it would become permanent the first time the sheet is
      // saved for any other reason.
      ...(validateTimedInjury(row.timed) ?? {}),
      // Stage 15 (quick fix): the patch survives a round trip for the same
      // reason the timer does — a sheet saved for any other reason would
      // otherwise wake every effect the medic just talked down.
      ...(readPatchedInjury(row.patched) ?? {}),
    });
  }
  return rows;
}

/** A stored patch, or undefined when the row carries none (or a broken one). */
function readPatchedInjury(raw: unknown): { patched: CpredPatchedInjury } | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const input = raw as Record<string, unknown>;
  const skill = typeof input.skill === 'string' ? input.skill.trim() : '';
  const by = typeof input.by === 'string' ? input.by.trim() : '';
  if (!skill || !by) return undefined;
  return {
    patched: {
      skill: skill.slice(0, ITEM_NAME_MAX_LENGTH),
      by: by.slice(0, ITEM_NAME_MAX_LENGTH),
    },
  };
}

/**
 * A stored conditional penalty, or undefined when the row has none (or a
 * broken one). Dropped rather than rejected, like the flags beside it: this
 * field is written by the engine from the compendium, never typed on the sheet.
 */
function readConditionalPenalty(raw: unknown): CpredConditionalPenalty | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const input = raw as Record<string, unknown>;
  const value = input.value;
  const condition = typeof input.condition === 'string' ? input.condition.trim() : '';
  if (!isInteger(value) || value >= 0 || value < INJURY_ACTION_PENALTY_MIN) return undefined;
  if (!condition || condition.length > INJURY_CONDITION_MAX_LENGTH) return undefined;
  return { value, condition };
}
