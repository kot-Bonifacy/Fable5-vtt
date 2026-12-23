import type { CpredRegistry } from '../sheet/registry.js';
import { type CpredCreationData, creationRole } from './data.js';
import type { CpredCreationDraft } from './draft.js';

/**
 * Raising a skill costs one point per level, two for the (×2) skills. The free
 * Culture of Origin language is not on this bill.
 */
export function creationSkillCost(
  skillId: string,
  level: number,
  data: CpredCreationData,
  registry: CpredRegistry,
): number {
  if (data.freeLanguage?.skillId === skillId) return 0;
  const multiplier = registry.skills.find((skill) => skill.id === skillId)?.multiplier ?? 1;
  return level * multiplier;
}

/** One source for method-specific minimums, the free grant and the ceiling. */
export function creationSkillLimits(
  draft: CpredCreationDraft,
  data: CpredCreationData,
  skillId: string,
): { min: number; max: number; free: boolean } {
  if (data.freeLanguage?.skillId === skillId) {
    return { min: data.freeLanguage.level, max: data.freeLanguage.level, free: true };
  }
  return {
    min:
      data.basicSkills.includes(skillId) || draft.method === 'edgerunner'
        ? data.limits.skillMin
        : 1,
    max: data.limits.skillMax,
    free: false,
  };
}

/** The free language is a grant, including in drafts saved before this repair. */
export function creationSkillLevel(
  draft: CpredCreationDraft,
  data: CpredCreationData,
  skillId: string,
): number {
  return data.freeLanguage?.skillId === skillId
    ? data.freeLanguage.level
    : (draft.skills[skillId] ?? 0);
}

/**
 * Points still owed on the free language's row. The sheet keeps a single
 * „Język" entry, so the basic Język (slang uliczny) shares it with the free
 * Culture of Origin language. The grant is free (s. 45); the slang's basic
 * minimum is not — s. 90 pays 2 for it and leaves Jay 60 of 86 after the
 * thirteen basics. Without this charge the shared row saved every character
 * two points. Zero when the free language is not a basic skill in the data.
 */
export function creationFreeLanguageCharge(
  data: CpredCreationData,
  registry: CpredRegistry,
): number {
  const skillId = data.freeLanguage?.skillId;
  if (!skillId || !data.basicSkills.includes(skillId)) return 0;
  const multiplier = registry.skills.find((skill) => skill.id === skillId)?.multiplier ?? 1;
  return data.limits.skillMin * multiplier;
}

export function creationSkillPointsSpent(
  draft: CpredCreationDraft,
  data: CpredCreationData,
  registry: CpredRegistry,
): number {
  return Object.entries(draft.skills).reduce(
    (sum, [skillId, level]) => sum + creationSkillCost(skillId, level, data, registry),
    creationFreeLanguageCharge(data, registry),
  );
}

/** A basic skill still short of its minimum, and what raising it costs. */
export interface CpredCreationMinimum {
  skillId: string;
  level: number;
  min: number;
  cost: number;
}

/**
 * Basic skills the draft's method can buy that sit below the minimum. The free
 * language is not among them: its row is granted at 4 and its slang minimum is
 * already on the bill through `creationFreeLanguageCharge`.
 */
export function creationMissingSkillMinima(
  draft: CpredCreationDraft,
  data: CpredCreationData,
  registry: CpredRegistry,
): CpredCreationMinimum[] {
  const allowed = new Set(creationAvailableSkills(draft, data, registry));
  const missing: CpredCreationMinimum[] = [];
  for (const skillId of data.basicSkills) {
    if (skillId === data.freeLanguage?.skillId || !allowed.has(skillId)) continue;
    const level = draft.skills[skillId] ?? 0;
    const min = data.limits.skillMin;
    if (level >= min) continue;
    const cost =
      creationSkillCost(skillId, min, data, registry) -
      creationSkillCost(skillId, level, data, registry);
    missing.push({ skillId, level, min, cost });
  }
  return missing;
}

/** Raises every missing minimum; never lowers a level somebody chose. */
export function creationWithSkillMinima(
  draft: CpredCreationDraft,
  data: CpredCreationData,
  registry: CpredRegistry,
): CpredCreationDraft {
  const missing = creationMissingSkillMinima(draft, data, registry);
  if (missing.length === 0) return draft;
  const skills = { ...draft.skills };
  for (const row of missing) skills[row.skillId] = row.min;
  return { ...draft, skills };
}

/** Everything one skill row of the wizard shows, computed in one place. */
export interface CpredCreationSkillRow {
  skillId: string;
  /** Level on the draft; the free language shows its grant. */
  level: number;
  /** Lowest legal level once the skill is taken. */
  min: number;
  max: number;
  /** The free Culture of Origin language — no buttons, its own card. */
  free: boolean;
  /** A book requirement: every character carries it at `min` or better. */
  basic: boolean;
  /**
   * On the chosen Role's list. For Krawędziarz that *is* the list; for
   * Kompletny Pakiet it is only a hint of what the Role usually knows.
   */
  roleListed: boolean;
  multiplier: number;
  /** Points this row puts on the bill. */
  cost: number;
  /** Points still owed before the row is legal. */
  missingPoints: number;
  /** The linked stat, `null` until it is set or rolled. */
  statValue: number | null;
  /** Stat + level, the base every Check of this skill adds 1d10 to. */
  checkBase: number | null;
  /** Level after „+" / „−", or `null` when the button has nothing to do. */
  up: number | null;
  down: number | null;
}

export function creationSkillRow(
  draft: CpredCreationDraft,
  data: CpredCreationData,
  registry: CpredRegistry,
  skillId: string,
): CpredCreationSkillRow {
  const skill = registry.skills.find((entry) => entry.id === skillId);
  const limits = creationSkillLimits(draft, data, skillId);
  const basic = data.basicSkills.includes(skillId);
  const multiplier = skill?.multiplier ?? 1;
  const level = limits.free ? limits.min : (draft.skills[skillId] ?? 0);
  const role = creationRole(data, draft.roleId);
  const statValue = skill ? (draft.stats[skill.stat] ?? null) : null;

  let missingPoints = 0;
  if (!limits.free && (basic || level > 0) && level < limits.min) {
    missingPoints = (limits.min - level) * multiplier;
  }

  // Level 1 of a skill whose minimum is 2 is never a legal stop, so the
  // buttons step over it: „+" from nothing buys the minimum at once and „−"
  // from the minimum gives the skill up. A basic skill cannot be given up.
  let up: number | null = null;
  let down: number | null = null;
  if (!limits.free) {
    if (level < limits.max) up = level < limits.min ? limits.min : level + 1;
    if (level > 0) {
      if (basic) down = level > limits.min ? level - 1 : null;
      else down = level - 1 < limits.min ? 0 : level - 1;
    }
  }

  return {
    skillId,
    level,
    min: limits.min,
    max: limits.max,
    free: limits.free,
    basic,
    roleListed: role?.skills.includes(skillId) ?? false,
    multiplier,
    cost: limits.free
      ? creationFreeLanguageCharge(data, registry)
      : creationSkillCost(skillId, level, data, registry),
    missingPoints,
    statValue,
    checkBase: statValue === null ? null : statValue + level,
    up,
    down,
  };
}

/**
 * Skills the current method lets the draft spend on. Krawędziarz is held to the
 * Role's twenty; Kompletny Pakiet may buy anything the registry knows.
 */
export function creationAvailableSkills(
  draft: CpredCreationDraft,
  data: CpredCreationData,
  registry: CpredRegistry,
): string[] {
  if (draft.method === 'complete') return registry.skills.map((skill) => skill.id);
  const role = creationRole(data, draft.roleId);
  return role ? role.skills : [];
}
