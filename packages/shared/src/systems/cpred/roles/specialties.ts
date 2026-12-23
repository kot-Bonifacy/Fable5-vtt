import { CPRED_ROLE_ABILITY_RANK_MAX, wholePoints } from './ranks.js';

// ───────── Specjalizacje kupowane przy awansie (s. 147–151, etap 30b) ─────────

/**
 * Two Special Abilities are not a rank but a *purse*: the Technik's Twórca and
 * the Medyk's Medycyna both hand out points at every level and make you name
 * what you spent them on. That shared machinery lives here once — it is the
 * whole reason stage 30b holds those two and nothing else.
 *
 * The rulebook prints the two rules one page apart and they are **not** the
 * same, whatever the stage description said before it was checked:
 *
 *  - Twórca: each level gives one point to each of **two different**
 *    Specialties of the Technik's choosing (s. 147)
 *  - Medycyna: each level gives **one** point to **one** of the three
 *    Specialties (s. 149)
 *
 * So one hands out two points a level and the other one — which is `perRank`
 * below. What both share is the ceiling: a single level can put at most **one**
 * point into any one Specialty, so no Specialty may ever hold more points than
 * the ability's rank.
 */
export interface CpredSpecialtyDefinition<Id extends string = string> {
  id: Id;
  /** Printed name, as the panel and the roll breakdown say it. */
  name: string;
  /** What it does, paraphrased (G37) — the panel's tooltip. */
  description: string;
  /**
   * Ceiling the rulebook prints for this Specialty on top of the rank one
   * (five points for two of the Medyk's, s. 150), or the point past which more
   * points buy nothing at all.
   */
  max: number;
  page: number;
}

/** How an ability turns one level into points. */
export interface CpredSpecialtyRules {
  /** Points one level hands out — 2 for Twórca, 1 for Medycyna. */
  perRank: number;
  /** Different Specialties one level must be split between (2 / 1). */
  across: number;
}

/** Points put into each Specialty; absent keys mean zero, as in stage 30a. */
export type CpredSpecialtyAllocation<Id extends string = string> = Partial<Record<Id, number>>;

export type CpredSpecialtyProblem =
  'NO_ABILITY' | 'NOT_ENOUGH_POINTS' | 'SPECIALTY_CAP' | 'BAD_VALUE';

export const CPRED_SPECIALTY_PROBLEMS: Record<CpredSpecialtyProblem, string> = {
  NO_ABILITY: 'Ta postać nie ma tej Zdolności Specjalnej.',
  NOT_ENOUGH_POINTS: 'Rozdzielasz więcej punktów, niż daje poziom tej Zdolności.',
  SPECIALTY_CAP: 'Ta Specjalizacja jest już na swoim maksimum.',
  BAD_VALUE: 'Liczba punktów musi być całkowita i nieujemna.',
};

/** Points the ability has handed out in total at this rank. */
export function cpredSpecialtyPool(rules: CpredSpecialtyRules, rank: number): number {
  return wholePoints(rank) * rules.perRank;
}

/**
 * Ceiling of one Specialty at this rank.
 *
 * `rank` because one level puts at most one point here, `max` because the
 * rulebook caps two of them outright — and because a sixth point in Chirurgia
 * would buy the eleventh point of a Skill that stops at ten. Refusing rather
 * than silently accepting is the bargain stage 30a made with Precyzyjny atak 4.
 */
export function cpredSpecialtyCap(definition: CpredSpecialtyDefinition, rank: number): number {
  return Math.min(definition.max, wholePoints(rank));
}

/** Points spent in total — what the panel subtracts from the purse. */
export function cpredSpecialtySpent(allocation: CpredSpecialtyAllocation): number {
  return Object.values(allocation).reduce<number>(
    (total, points) => total + wholePoints(points ?? 0),
    0,
  );
}

/** Points put into one Specialty; an absent key is zero. */
export function pointsIn<Id extends string>(
  allocation: CpredSpecialtyAllocation<Id>,
  id: Id,
): number {
  return wholePoints(allocation[id] ?? 0);
}

/** The purse every panel of this kind opens with: rank, points spent and left. */
export function purseOf(
  rules: CpredSpecialtyRules,
  allocation: CpredSpecialtyAllocation,
  rank: number,
): { rank: number; spent: number; left: number } {
  const spent = cpredSpecialtySpent(allocation);
  return {
    rank: wholePoints(rank),
    spent,
    left: wholePoints(cpredSpecialtyPool(rules, rank) - spent),
  };
}

/**
 * Judges a proposed allocation. Null = it is legal.
 *
 * The two conditions below are not an approximation of „two different
 * Specialties a level" — they are exactly equivalent to it. Any allocation whose points sum to at most `perRank × rank` with no
 * Specialty above `rank` can be dealt out level by level in legal pairs, and
 * nothing else can. That is why no history of past level-ups is stored: the
 * numbers on the sheet already say whether they could have been bought.
 *
 * An allocation short of the full purse is legal on purpose: it is the sheet of
 * somebody who has just gone up a level and has not chosen yet, which is
 * precisely the moment the panel exists to catch.
 */
export function cpredSpecialtyProblem(
  allocation: CpredSpecialtyAllocation,
  definitions: readonly CpredSpecialtyDefinition[],
  rules: CpredSpecialtyRules,
  rank: number | null,
): CpredSpecialtyProblem | null {
  if (rank === null) {
    return cpredSpecialtySpent(allocation) === 0 ? null : 'NO_ABILITY';
  }
  for (const [id, points] of Object.entries(allocation)) {
    if (points === undefined) continue;
    const definition = definitions.find((entry) => entry.id === id);
    if (!definition) return 'BAD_VALUE';
    if (!Number.isInteger(points) || points < 0) return 'BAD_VALUE';
    if (points > cpredSpecialtyCap(definition, rank)) return 'SPECIALTY_CAP';
  }
  if (cpredSpecialtySpent(allocation) > cpredSpecialtyPool(rules, rank)) {
    return 'NOT_ENOUGH_POINTS';
  }
  return null;
}

/**
 * Reads a stored allocation, dropping anything unreadable — the lenient twin of
 * the judge above, for the same reason `readCpredCombatAwareness` is lenient: a
 * sheet whose rank the GM lowered afterwards must still open.
 */
export function readCpredSpecialties<Id extends string>(
  raw: unknown,
  ids: readonly Id[],
): CpredSpecialtyAllocation<Id> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const input = raw as Record<string, unknown>;
  const allocation: CpredSpecialtyAllocation<Id> = {};
  for (const id of ids) {
    const value = input[id];
    if (!Number.isInteger(value)) continue;
    const points = Math.min(Math.max(value as number, 0), CPRED_ROLE_ABILITY_RANK_MAX);
    if (points > 0) allocation[id] = points;
  }
  return allocation;
}

/** „Naprawa 2, Ulepszanie 1" — one line for a chat card or a tooltip. */
export function describeSpecialties(
  allocation: CpredSpecialtyAllocation,
  definitions: readonly CpredSpecialtyDefinition[],
): string {
  const parts = definitions
    .filter((entry) => (allocation[entry.id] ?? 0) > 0)
    .map((entry) => `${entry.name} ${allocation[entry.id]!}`);
  return parts.length > 0 ? parts.join(', ') : 'nic nie rozdzielono';
}
