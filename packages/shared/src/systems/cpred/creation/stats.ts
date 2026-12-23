import { humanityMaxWith } from '../cyberware.js';
import { hpMax } from '../derived.js';
import { CPRED_STAT_IDS, type CpredStatId, type CpredStats } from '../stats.js';
import { type CpredCreationData, type CpredCreationRole, creationRole } from './data.js';
import type { CpredCreationDraft } from './draft.js';

// ──────────────────────────────── rachunki ────────────────────────────────

/** Stat points the chosen rank pays out (Kompletny Pakiet). */
export function creationStatPool(data: CpredCreationData, draft: CpredCreationDraft): number {
  const rank = data.statRanks.find((entry) => entry.id === draft.statRankId);
  return rank?.points ?? 0;
}

/** Buying a stat costs its value — „Rozdziel punkty Cech między dziesięć Cech". */
export function creationStatPointsSpent(draft: CpredCreationDraft): number {
  return CPRED_STAT_IDS.reduce((sum, id) => sum + (draft.stats[id] ?? 0), 0);
}

/** The stat a 1d10 reads out of the Role's template column. */
export function creationTemplateStat(
  role: CpredCreationRole,
  data: Pick<CpredCreationData, 'statOrder'>,
  statId: CpredStatId,
  roll: number,
): number | null {
  const row = role.statTemplates[roll - 1];
  const column = data.statOrder.indexOf(statId);
  if (!row || column === -1) return null;
  return row[column] ?? null;
}

/** Derived values the wizard shows while the stats are still moving. */
export interface CpredCreationPreview {
  hpMax: number;
  seriousWound: number;
  deathSave: number;
  humanity: number;
}

export function creationPreview(stats: CpredStats): CpredCreationPreview {
  const max = hpMax(stats);
  return {
    hpMax: max,
    seriousWound: Math.ceil(max / 2),
    deathSave: stats.body,
    humanity: humanityMaxWith(stats, []),
  };
}

/** Fills the gaps of a half-finished draft so the preview always has ten stats. */
export function creationStats(draft: CpredCreationDraft, data: CpredCreationData): CpredStats {
  const stats = {} as CpredStats;
  for (const id of CPRED_STAT_IDS) stats[id] = draft.stats[id] ?? data.limits.statMin;
  return stats;
}

/**
 * A Krawędziarz's stats read out of the current Role's template from the dice
 * already in the draft; empty without a Role or a template.
 */
export function creationRolledStats(
  draft: CpredCreationDraft,
  data: CpredCreationData,
): Partial<Record<CpredStatId, number>> {
  const role = creationRole(data, draft.roleId);
  const stats: Partial<Record<CpredStatId, number>> = {};
  if (role === null) return stats;
  for (const id of CPRED_STAT_IDS) {
    const roll = draft.statRolls[id];
    if (roll === undefined) continue;
    const value = creationTemplateStat(role, data, id, roll);
    if (value !== null) stats[id] = value;
  }
  return stats;
}

/** The first stat still without a die, in the order the templates print them. */
export function creationNextStatToRoll(draft: CpredCreationDraft): CpredStatId | null {
  return CPRED_STAT_IDS.find((id) => draft.statRolls[id] === undefined) ?? null;
}

/**
 * Takes the dice off the given stats (all of them without a list) — the GM's
 * „Pozwól przerzucić" and nothing else: a player rolls each stat once.
 */
export function clearRolledStats(
  draft: CpredCreationDraft,
  statIds: readonly CpredStatId[] = CPRED_STAT_IDS,
): CpredCreationDraft {
  const statRolls = { ...draft.statRolls };
  const stats = { ...draft.stats };
  for (const id of statIds) {
    delete statRolls[id];
    if (draft.method === 'edgerunner') delete stats[id];
  }
  return { ...draft, stats, statRolls };
}

/**
 * Writes a rolled spread into the draft. The 1d10 per stat is the server's,
 * and so is the value it reads out of the Role's template column.
 */
export function applyRolledSpread(
  draft: CpredCreationDraft,
  role: CpredCreationRole,
  data: CpredCreationData,
  rolls: Partial<Record<CpredStatId, number>>,
): CpredCreationDraft {
  const stats: Partial<Record<CpredStatId, number>> = {};
  const statRolls: Partial<Record<CpredStatId, number>> = {};
  for (const id of CPRED_STAT_IDS) {
    const roll = rolls[id];
    if (roll === undefined) continue;
    const value = creationTemplateStat(role, data, id, roll);
    if (value === null) continue;
    stats[id] = value;
    statRolls[id] = roll;
  }
  return {
    ...draft,
    stats: { ...draft.stats, ...stats },
    statRolls: { ...draft.statRolls, ...statRolls },
  };
}
