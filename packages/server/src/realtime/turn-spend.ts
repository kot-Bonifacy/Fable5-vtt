import { ROLE_GM, type CombatActionLogEntry, type CombatView, type SessionUser } from '@vtt/shared';
import type { Scene } from '../generated/prisma/client.js';
import {
  applyMoveBudget,
  readSheetMoveBudget,
  sheetActionBlock,
  sheetActionName,
  sheetSlowedMoveModifier,
  spendTurnState,
  spendUsesAction,
  turnDistanceRefusal,
  turnProblemMessage,
  turnSpendTookExtra,
  type SheetMoveBudget,
  type SheetTurnProblem,
  type SheetTurnSpend,
} from '../sheets.js';
import { drivingMoveBudget } from './chase-budget.js';
import { actionEntry, logRefusedAction, logSpentAction, turnRefusalMessage } from './combat-log.js';
import {
  combatantTableName,
  findCombatantForToken,
  readTokenStatuses,
  type CombatantRow,
  type CombatRow,
} from './combat-rows.js';
import { emitReloadedFor } from './combat-view.js';
import { asksBeforeOverspend, OverspendAsk, RealtimeError, type RealtimeDeps } from './registry.js';

/**
 * Wydatek z tury (etap 92p): Akcja i metry figury, odmowa ponad budżet, pytanie do
 * MG. Stoi pod kolejką (`combat.ts`) i pod zdarzeniami tury (`combat-actions.ts`),
 * więc płaci tędy każdy obszar: atak, jazda, Sieć, plecak, leczenie.
 */

/** What a combatant row looks like with no „Wstrzymanie Akcji" on it. */
export const CLEARED_HOLD = {
  held: false,
  heldTrigger: null,
  heldInitiative: null,
  heldReady: false,
} as const;

/** What came of trying to spend part of a turn. */
export type TurnSpendOutcome =
  /** No fight is running here, or this token is not in it — nothing to enforce. */
  | { kind: 'not-in-combat' }
  | {
      kind: 'spent';
      combatant: CombatantRow;
      /** The GM went past the budget; counted, never blocked. */
      forced: boolean;
      /** A one-shot „przepuść" was burned to make this legal. */
      bypassed: boolean;
      /** Etap 54: ruch wziął po drodze handel z drugiego pasa (CP RED — Bieg). */
      tookExtra?: boolean;
    }
  | {
      kind: 'refused';
      combatant: CombatantRow;
      error: TurnSpendProblem;
      /**
       * The budget the refusal was measured against — the participant's stored
       * state with the freshest allowance already folded in, so a message can
       * say „zostało ci 4,5 m" and mean it.
       */
      judged: string | null;
      /** Ready sentence, when the refusal came with one (statuses, stage 14d). */
      message?: string;
    };

/** Refusal codes this module can produce — the client maps them to Polish. */
export type TurnSpendProblem = SheetTurnProblem | 'NOT_YOUR_TURN' | 'STATUS_BLOCKED';

/**
 * Books one spend against a participant's turn.
 *
 * Three rules, in this order:
 *
 *  1. **Outside your own turn you do not act.** The exceptions are a declared
 *     „Wstrzymanie Akcji" (the whole point of which is acting later) and a
 *     one-shot pass from the GM.
 *  2. **The system judges the budget.** Whether two attacks fit into one Action
 *     is CP RED's business, not the tracker's.
 *  3. **The GM is never blocked.** Their own NPCs go past the budget with the
 *     overspend counted, so the tracker says so out loud (stage decision).
 *     Since 19.10.2026 the GM at the table is asked first (`OverspendAsk`),
 *     so a stray click does not go past the budget unnoticed — and since
 *     21.11.2026 also before an NPC acts outside its own turn.
 */
async function applySpend(
  deps: RealtimeDeps,
  combat: CombatRow,
  combatant: CombatantRow,
  spend: SheetTurnSpend,
  user: SessionUser,
  dryRun = false,
): Promise<TurnSpendOutcome> {
  const isGm = user.role === ROLE_GM;
  const bypassed = combatant.actionBypass;
  if (!isGm && !bypassed) {
    const mine = combat.activeCombatantId === combatant.id;
    // A declared „Wstrzymanie Akcji" no longer excuses acting out of turn
    // (19.10.2026): the held Action is played in a turn of its own, slotted in
    // by „Działam teraz", a queue value or the end of the round (`dueHold`).
    if (!mine) {
      return { kind: 'refused', combatant, error: 'NOT_YOUR_TURN', judged: combatant.turnState };
    }
    // Some states are not an arithmetic problem: an unconscious participant has
    // a full budget and still does nothing with it (stage 14d). Movement asks
    // the same table its own question and answers it in metres, so it is left
    // to `validateTokenMove`.
    if (spend.kind !== 'move') {
      const message = combatant.token
        ? sheetActionBlock(readTokenStatuses(combatant.token.statuses))
        : null;
      if (message) {
        return {
          kind: 'refused',
          combatant,
          error: 'STATUS_BLOCKED',
          judged: combatant.turnState,
          message,
        };
      }
    }
  }

  // Movement is judged against the sheet as it is *now*: armor shed between
  // drags, or a leg broken on somebody else's turn, changes what is left.
  const judged =
    spend.kind === 'move'
      ? applyMoveBudget(combatant.turnState, await moveBudgetForCombatant(deps, combatant))
      : combatant.turnState;

  // MG przy stole (nie bot jego kontem) najpierw słyszy, że jego NPC wychodzi
  // poza budżet (19.10.2026): wydatek staje, rejestr pyta, a „Wykonaj poza
  // budżetem” powtarza zdarzenie bez pytania. Figura gracza w ręku MG to
  // sędziowanie (odłączenie netrunnera, odwołane wezwanie) — bez pytania,
  // jak dotąd. Na sucho nie pyta nikt.
  // 21.11.2026 (MG): poza turą figury pyta ten sam pasek — gracz dostałby
  // tu odmowę `NOT_YOUR_TURN`, MG słyszy, że wychodzi poza zasady. Ruch nie
  // pyta: MG przestawia NPC-y w cudzej turze, a przeciągnięcie i tak jest darmowe.
  const gmFigure = !combatant.token?.ownerId;
  if (isGm && gmFigure && !bypassed && !dryRun && asksBeforeOverspend(user)) {
    if (spend.kind !== 'move' && combat.activeCombatantId !== combatant.id) {
      throw new OverspendAsk({
        actorName: combatantTableName(combatant),
        reason: 'To nie jest tura tej figury.',
      });
    }
    const judgedSpend = spendTurnState(judged, spend, false);
    if (!judgedSpend.ok) {
      throw new OverspendAsk({
        actorName: combatantTableName(combatant),
        reason: overspendReason(judged, spend, judgedSpend),
      });
    }
  }

  const result = spendTurnState(judged, spend, isGm || bypassed);
  if (!result.ok) {
    // A wound that took the turn's Action away answers with its own sentence
    // („Uraz kręgosłupa: w tej turze nie wykonujesz Akcji") — stage 14e.
    return {
      kind: 'refused',
      combatant,
      error: result.error,
      judged,
      ...(result.message ? { message: result.message } : {}),
    };
  }

  const tookExtra =
    spend.kind === 'move' && spend.extra === true && turnSpendTookExtra(judged, result.state);
  // Na sucho (etap 52): odpowiedź „starczy”, bez zapisu — marsz zapłaci na mecie.
  if (dryRun) return { kind: 'spent', combatant, forced: result.forced, bypassed, tookExtra };

  // Firing a reserved Action ends the reservation — a hold is spent once.
  const releasesHold = combatant.held && spendUsesAction(spend);
  await deps.ctx.prisma.combatant.update({
    where: { id: combatant.id },
    data: {
      turnState: result.state,
      ...(bypassed ? { actionBypass: false } : {}),
      ...(releasesHold ? CLEARED_HOLD : {}),
    },
  });
  return { kind: 'spent', combatant, forced: result.forced, bypassed, tookExtra };
}

/** Zdanie, które dostałby gracz — metry ruchu mówią, ile brakuje. */
function overspendReason(
  judged: string | null,
  spend: SheetTurnSpend,
  refusal: { error: SheetTurnProblem; message?: string },
): string {
  if (refusal.message) return refusal.message;
  if (refusal.error === 'NO_MOVE_LEFT' && spend.kind === 'move' && spend.metres !== undefined) {
    return turnDistanceRefusal(judged, spend.metres);
  }
  return turnProblemMessage(refusal.error);
}

/**
 * How far this participant may go, read from the sheet they are bound to.
 * A statist without one returns `null`: the tracker then counts whole Move
 * Actions as it did in stage 14b rather than inventing a RUCH for them.
 */
export async function moveBudgetForCombatant(
  deps: RealtimeDeps,
  row: CombatantRow,
): Promise<SheetMoveBudget | null> {
  // Etap 65c: za kierownicą uruchomionego auta Ruch daje pojazd, nie karta.
  if (row.token) {
    const driving = await drivingMoveBudget(deps.ctx.prisma, row.token);
    if (driving) return driving;
  }
  const characterId = row.token?.character?.id;
  if (!characterId) return null;
  const character = await deps.ctx.prisma.character.findUnique({
    where: { id: characterId },
    select: { data: true },
  });
  if (!character) return null;
  // Stage 26f: what is stuck to this figure's legs lives on the *token*, not on
  // the sheet — so the budget is asked for both and the note names both.
  const slowed = row.token ? sheetSlowedMoveModifier(row.token) : null;
  return readSheetMoveBudget(character, deps.ctx.cpred, slowed ? [slowed] : []);
}

/**
 * Spends part of the turn of whoever is playing this token. Used by the paths
 * that already existed before the budget did (attacks, reloading): a token that
 * is not in the fight simply passes through untouched.
 */
export async function spendTurnForToken(
  deps: RealtimeDeps,
  scene: Scene,
  tokenId: string,
  spend: SheetTurnSpend,
  user: SessionUser,
): Promise<TurnSpendOutcome> {
  const found = await findCombatantForToken(deps.ctx.prisma, scene.id, tokenId);
  if (!found) return { kind: 'not-in-combat' };
  return applySpend(deps, found.combat, found.combatant, spend, user);
}

/** The same, for a participant the caller already resolved. */
export async function spendTurnForCombatant(
  deps: RealtimeDeps,
  combat: CombatRow,
  combatant: CombatantRow,
  spend: SheetTurnSpend,
  user: SessionUser,
  options: { dryRun?: boolean } = {},
): Promise<TurnSpendOutcome> {
  return applySpend(deps, combat, combatant, spend, user, options.dryRun === true);
}

/**
 * Books a spend on behalf of a token and turns a refusal into both a realtime
 * error (which the client shows inline) and the GM's card. Used by the paths
 * that predate the budget — attacks and reloading.
 *
 * A token that is not in a running fight passes straight through: the budget
 * only exists inside combat, and a scene without a tracker is still a scene.
 */
export async function requireTurnSpend(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  tokenId: string,
  spend: SheetTurnSpend,
  user: SessionUser,
  actionId: string,
  options: { silent?: boolean; note?: string | null; actionName?: string } = {},
): Promise<void> {
  const outcome = await spendTurnForToken(deps, scene, tokenId, spend, user);
  await settleSpend(
    deps,
    campaignId,
    scene,
    user,
    outcome,
    actionId,
    options.note ?? null,
    options,
  );
}

/**
 * Common tail of every spend: emit the tracker, log what happened, and throw
 * when it was a refusal.
 *
 * `silent` suppresses the *public* line for paths that already announce
 * themselves — an attack posts its own roll card, and „Vex — Atak" underneath
 * it would just be noise. A refusal is never silent.
 */
export async function settleSpend(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  user: SessionUser,
  outcome: TurnSpendOutcome,
  actionId: string,
  note: string | null,
  options: { silent?: boolean; actionName?: string } = {},
): Promise<CombatView | null> {
  if (outcome.kind === 'not-in-combat') return null;
  // `actionName` podmienia sam napis wiersza, gdy ta sama pozycja katalogu
  // znaczy przy stole coś innego — zamiana broni płaci „Schowanie broni"
  // (29.10.2026), ale czat ma mówić, co postać zrobiła.
  const name = options.actionName ?? sheetActionName(actionId);

  if (outcome.kind === 'refused') {
    const entry: CombatActionLogEntry = {
      ...actionEntry(outcome.combatant, actionId, name, note),
      // A status refusal brings its own sentence („Nieprzytomny token nie
      // wykonuje Akcji"); everything else is looked up by code.
      refusal: {
        code: outcome.error,
        message: outcome.message ?? turnRefusalMessage(outcome.error),
      },
    };
    await logRefusedAction(deps, campaignId, user, entry);
    throw new RealtimeError(outcome.error);
  }

  const view = await emitReloadedFor(deps, campaignId, scene, outcome.combatant.combatId, user);
  if (options.silent === true && !outcome.forced && !outcome.bypassed) return view;
  const entry: CombatActionLogEntry = {
    ...actionEntry(outcome.combatant, actionId, name, note),
    ...(outcome.forced ? { overspent: true } : {}),
    ...(outcome.bypassed ? { passed: true } : {}),
  };
  await logSpentAction(deps, campaignId, user, entry);
  return view;
}
