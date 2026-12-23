import {
  CPRED_SHEET_STAT_MIN,
  CPRED_STAT_IDS,
  CPRED_STAT_LABELS,
  CPRED_STAT_MAX,
  SKILL_LEVEL_MAX,
  SKILL_LEVEL_MIN,
  type CpredStats,
} from '../stats.js';
import { SKILL_SPECIALTY_MAX_LENGTH } from './limits.js';
import { isInteger, issue, type CpredValidationIssue } from './readers.js';
import {
  CPRED_LANGUAGE_SKILL_ID,
  cpredSkillNeedsSpecialty,
  type CpredRegistry,
} from './registry.js';

export function validateStats(
  raw: unknown,
  issues: CpredValidationIssue[],
): CpredStats | undefined {
  if (typeof raw !== 'object' || raw === null) {
    issues.push(issue('stats', 'Nieprawidłowy format statystyk.'));
    return undefined;
  }
  const input = raw as Record<string, unknown>;
  const stats = {} as CpredStats;
  for (const id of CPRED_STAT_IDS) {
    const value = input[id];
    if (!isInteger(value) || value < CPRED_SHEET_STAT_MIN || value > CPRED_STAT_MAX) {
      issues.push(
        issue(
          `stats.${id}`,
          `Cecha ${CPRED_STAT_LABELS[id].name} musi być liczbą całkowitą od ${CPRED_SHEET_STAT_MIN} do ${CPRED_STAT_MAX}.`,
        ),
      );
      return undefined;
    }
    stats[id] = value;
  }
  return stats;
}

/**
 * „Nauka (Fizyka)" — the name half of a specialised skill.
 *
 * Kept apart from `validateSkills` rather than folded into it, because the two
 * answer different questions and a level is written far more often than a name:
 * a client that only bumps a level must not have to resend the names.
 *
 * A name on a skill that needs none is dropped, not refused — the same bargain
 * unknown skill ids get one function down.
 */
export function validateSkillSpecialties(
  raw: unknown,
  registry: CpredRegistry,
  issues: CpredValidationIssue[],
): Record<string, string> | undefined {
  if (typeof raw !== 'object' || raw === null) {
    issues.push(issue('skillSpecialties', 'Nieprawidłowy format specjalizacji.'));
    return undefined;
  }
  const specialties: Record<string, string> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!registry.skillIds.has(id)) continue;
    if (!cpredSkillNeedsSpecialty(id) || id === CPRED_LANGUAGE_SKILL_ID) continue;
    if (typeof value !== 'string') {
      issues.push(issue(`skillSpecialties.${id}`, 'Specjalizacja musi być tekstem.'));
      return undefined;
    }
    const text = value.trim().slice(0, SKILL_SPECIALTY_MAX_LENGTH);
    if (text) specialties[id] = text;
  }
  return specialties;
}

export function validateSkills(
  raw: unknown,
  registry: CpredRegistry,
  issues: CpredValidationIssue[],
): Record<string, number> | undefined {
  if (typeof raw !== 'object' || raw === null) {
    issues.push(issue('skills', 'Nieprawidłowy format umiejętności.'));
    return undefined;
  }
  const skills: Record<string, number> = {};
  for (const [id, level] of Object.entries(raw as Record<string, unknown>)) {
    // Unknown ids are dropped, not rejected — data files may shrink (stage 12).
    if (!registry.skillIds.has(id)) continue;
    if (!isInteger(level) || level < SKILL_LEVEL_MIN || level > SKILL_LEVEL_MAX) {
      issues.push(
        issue(
          `skills.${id}`,
          `Poziom umiejętności musi być liczbą całkowitą od ${SKILL_LEVEL_MIN} do ${SKILL_LEVEL_MAX}.`,
        ),
      );
      return undefined;
    }
    if (level > 0) skills[id] = level;
  }
  return skills;
}
