import type { CpredCharacterData } from './data.js';
import type { CpredCriticalInjuryRow, CpredPatchedInjury } from './rows.js';

/**
 * Which of the two sentences on an injury row is being rolled (stage 30b).
 *
 * Lives here rather than in `treatment.ts` because `rolls.ts` needs it to title
 * the card, and `treatment.ts` already imports `rolls.ts` for the two skill ids
 * — the pair would close a cycle whose `CARE_SKILLS` is read at module
 * evaluation time. `treatment.ts` re-exports both for its own readers.
 */
export type CpredCareMode = 'quickFix' | 'treatment';

/**
 * „Każda próba Łatania zajmuje minutę”, „każda próba Leczenia zajmuje cztery
 * godziny” (s. 223) — od etapu 71d1 (G18) propozycja zegara na karcie rzutu.
 */
export const CPRED_QUICK_FIX_MINUTES = 1;
export const CPRED_TREATMENT_MINUTES = 4 * 60;

export const CPRED_CARE_MODE_LABELS: Record<CpredCareMode, string> = {
  quickFix: 'Łatanie',
  treatment: 'Leczenie',
};

/**
 * The wounds whose effects are in force right now — the one filter every
 * reader of an injury's *effect* goes through (stage 15, quick fix).
 *
 * The list on the sheet is deliberately **not** filtered: a patched arm is
 * still severed and the card has to say so. This is only for the engine —
 * penalties, the turn hooks, the Death Save, the head multiplier — and it is a
 * function rather than a `filter` spelled out ten times, so a wound patched up
 * in the field cannot go on refusing a dodge in one forgotten branch.
 */
export function cpredActiveInjuries<T extends { patched?: CpredPatchedInjury }>(
  injuries: readonly T[],
): T[] {
  return injuries.filter((injury) => injury.patched === undefined);
}

/**
 * Extra Death Save difficulty carried by the injuries suffered right now.
 * Lives next to the row type (not in `damage.ts`) so the roll planner can use
 * it without the two modules importing each other.
 */
export function injuryDeathSavePenalty(injuries: readonly CpredCriticalInjuryRow[]): number {
  return cpredActiveInjuries(injuries).reduce(
    (sum, injury) => sum + (injury.deathSavePenalty ?? 0),
    0,
  );
}

/**
 * The whole modifier the next Death Save carries (17.10.2026): the saves
 * already taken, the hits taken while Mortally Wounded, and the Critical
 * Injuries that make dying easier. One function, because the planner, the
 * sheet's button and the tracker's banner all print it — and the banner once
 * promised „+1" while the card rolled „+2".
 */
export function cpredDeathSaveModifier(
  data: Pick<CpredCharacterData, 'deathSaves' | 'deathSaveHits' | 'criticalInjuries'>,
): number {
  return (
    Math.max(0, Math.round(data.deathSaves)) +
    Math.max(0, Math.round(data.deathSaveHits)) +
    injuryDeathSavePenalty(data.criticalInjuries)
  );
}
