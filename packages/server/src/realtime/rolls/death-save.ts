import type { CpredCharacterData, RollResult, SessionUser } from '@vtt/shared';
import {
  DEATH_SAVES_MAX,
  ROLE_GM,
  cpredSheetWoundState,
  mergeCharacterData,
  resolveCpredDeathSave,
} from '@vtt/shared';
import type { Character } from '../../generated/prisma/client.js';
import {
  SHEET_DEAD_STATUS_ID,
  markRoundOnce,
  settleTurnDeathSave,
  turnOwesDeathSave,
} from '../../sheets.js';
import { emitCharacterUpsert, toCharacterView } from '../character-io.js';
import { emitCombatOfScene } from '../combat-view.js';
import { findCombatantForToken, type CombatantRow, type CombatRow } from '../combat-rows.js';
import type { RealtimeDeps } from '../registry.js';
import { RealtimeError } from '../registry.js';
import { emitTokensById, emitTokensOfCharacter } from '../tokens/emit.js';
import { rollingCharacter, type RollKind } from './kind.js';

/** Test Przeżywalności (s. 187): kiedy się należy i co zostawia po sobie (etap 92i). */

/** The natural die of a roll — the first die of the first dice term. */
function firstDieRoll(result: RollResult): number {
  for (const term of result.terms) {
    if (term.kind === 'dice' && term.rolls.length > 0) return term.rolls[0]!;
  }
  return 0;
}

/**
 * Books a Death Save on the sheet: the counter makes every later save harder
 * (RAW +1 each), and a failed one marks the character dead — a status the GM
 * can lift, because at the table „umierasz" is still a scene, not a checkbox.
 */
async function recordDeathSave(
  deps: RealtimeDeps,
  campaignId: string,
  character: Character,
  data: CpredCharacterData,
  survived: boolean,
): Promise<void> {
  const updated = mergeCharacterData(data, {
    deathSaves: Math.min(data.deathSaves + 1, DEATH_SAVES_MAX),
  });
  const saved = await deps.ctx.prisma.character.update({
    where: { id: character.id },
    data: { data: JSON.stringify(updated) },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
  await emitTokensOfCharacter(deps, campaignId, saved);
  if (!survived) await markTokensDead(deps, campaignId, saved.id);
}

/** The fight a character's Death Save belongs to, when one is running. */
export interface DeathSaveTurn {
  combat: CombatRow;
  combatant: CombatantRow;
}

/**
 * Where this character stands in a running fight (17.10.2026). A sheet may
 * have tokens on several scenes; the one whose turn it is wins, then the one
 * still owing a save, then any — a GM's roll on somebody else's turn still has
 * to stamp the Round it was made in.
 */
async function deathSaveTurnOf(
  deps: RealtimeDeps,
  characterId: string,
): Promise<DeathSaveTurn | null> {
  const tokens = await deps.ctx.prisma.token.findMany({
    where: { characterId },
    select: { id: true, sceneId: true },
  });
  const found: DeathSaveTurn[] = [];
  for (const token of tokens) {
    const hit = await findCombatantForToken(deps.ctx.prisma, token.sceneId, token.id);
    if (hit) found.push(hit);
  }
  return (
    found.find((hit) => hit.combat.activeCombatantId === hit.combatant.id) ??
    found.find((hit) => turnOwesDeathSave(hit.combatant.turnState)) ??
    found[0] ??
    null
  );
}

/**
 * „Gdy jesteś Śmiertelnie Ranny, na początku każdej swojej Tury musisz wykonać
 * Test Przeżywalności" (s. 187) — once, at the start of the turn, and only
 * while Mortally Wounded (17.10.2026, decyzja MG). Judged before the die is
 * thrown, so a refused save never moves the counter.
 *
 * Outside a fight there is no turn to start, so a player may roll whenever the
 * GM asks. The GM is never refused: an NPC's fate is theirs to rule on.
 */
async function requireDeathSaveDue(
  deps: RealtimeDeps,
  user: SessionUser,
  character: Character,
  data: CpredCharacterData,
): Promise<DeathSaveTurn | null> {
  const turn = await deathSaveTurnOf(deps, character.id);
  if (user.role === ROLE_GM) return turn;
  if (cpredSheetWoundState(data) !== 'mortal') throw new RealtimeError('NOT_MORTALLY_WOUNDED');
  if (turn && !turnOwesDeathSave(turn.combatant.turnState)) {
    throw new RealtimeError('DEATH_SAVE_NOT_DUE');
  }
  return turn;
}

/**
 * The save is down: the turn is the participant's to play, and the Round is
 * stamped so stepping the queue back and forward does not ask again.
 */
async function settleDeathSaveTurn(
  deps: RealtimeDeps,
  campaignId: string,
  turn: DeathSaveTurn,
): Promise<void> {
  const { combat, combatant } = turn;
  await deps.ctx.prisma.combatant.update({
    where: { id: combatant.id },
    data: {
      turnState: settleTurnDeathSave(combatant.turnState),
      turnEffects: markRoundOnce(combatant.turnEffects, 'deathSave', combat.round),
    },
  });
  const scene = await deps.ctx.prisma.scene.findUnique({ where: { id: combat.sceneId } });
  if (scene) await emitCombatOfScene(deps, campaignId, scene);
}

/** Puts the „Martwy" badge on every token bound to the character. */
async function markTokensDead(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
): Promise<void> {
  const tokens = await deps.ctx.prisma.token.findMany({
    where: { characterId },
    include: { scene: true },
  });
  const changed: string[] = [];
  for (const row of tokens) {
    if (row.scene.campaignId !== campaignId) continue;
    let statuses: string[];
    try {
      const parsed: unknown = JSON.parse(row.statuses);
      statuses = Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === 'string')
        : [];
    } catch {
      statuses = [];
    }
    if (statuses.includes(SHEET_DEAD_STATUS_ID)) continue;
    await deps.ctx.prisma.token.update({
      where: { id: row.id },
      data: { statuses: JSON.stringify([...statuses, SHEET_DEAD_STATUS_ID]) },
    });
    changed.push(row.id);
  }
  if (changed.length > 0) await emitTokensById(deps, campaignId, changed);
}

export const deathSaveRoll: RollKind = {
  async start(roll) {
    // Etap 71d2 (G19): w worku kriopompy nie rzuca się przeciw śmierci (s. 353).
    if (roll.data.cryo) throw new RealtimeError('IN_CRYO');
    roll.deathSaveTurn = await requireDeathSaveDue(
      roll.deps,
      roll.user,
      rollingCharacter(roll),
      roll.data,
    );
  },

  // A Death Save is judged by the rules, not by the reader: the card shows
  // the verdict, and the sheet's counter makes the next save harder.
  async settle(roll, result) {
    const { deps, campaignId, plan, data } = roll;
    if (!plan.deathSave) return;
    const outcome = resolveCpredDeathSave(firstDieRoll(result), plan.deathSave);
    result.outcome = {
      success: outcome.survived,
      label: outcome.survived ? 'Przeżywa' : 'Śmierć',
      detail: outcome.automaticFailure
        ? 'Naturalna 10 — automatyczna porażka'
        : outcome.modifier > 0
          ? `${outcome.natural} + ${outcome.modifier} = ${outcome.total} · próg BC ${outcome.target}`
          : `${outcome.natural} · próg BC ${outcome.target}`,
    };
    await recordDeathSave(deps, campaignId, rollingCharacter(roll), data, outcome.survived);
    if (roll.deathSaveTurn) await settleDeathSaveTurn(deps, campaignId, roll.deathSaveTurn);
  },
};
