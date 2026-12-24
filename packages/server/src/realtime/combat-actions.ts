import type {
  CombatActionLogEntry,
  CombatActionPayload,
  CombatAllowPayload,
  CombatOverspendPayload,
  CombatHoldPayload,
  CombatHoldReleasePayload,
  CombatNextPayload,
  CombatResetTurnPayload,
  CombatTerrainPayload,
  CombatView,
  CombatantIdPayload,
  SessionUser,
  TurnPointer,
} from '@vtt/shared';
import {
  COMBAT_ACTION_NOTE_MAX_LENGTH,
  COMBAT_HOLD_TRIGGER_MAX_LENGTH,
  COMBAT_INITIATIVE_MAX,
  COMBAT_INITIATIVE_MIN,
  CPRED_ACTION_EXTINGUISH,
  CPRED_ACTION_RUN,
  CPRED_ACTION_STAND_UP,
  ROLE_GM,
  nextTurn,
  lateRoundOneTurn,
  previousTurn,
} from '@vtt/shared';
import type { Scene, Token } from '../generated/prisma/client.js';
import {
  SHEET_ON_FIRE_STATUS_ID,
  SHEET_PRONE_STATUS_ID,
  freshTurnState,
  setTurnHardTerrain,
  sheetActionName,
  sheetTurnForfeit,
  sheetActionReserves,
  turnActionAvailable,
  turnOwesDeathSave,
} from '../sheets.js';
import { chatFigure } from './chat-figure.js';
import {
  RealtimeError,
  defineEvent,
  takeOverspendReplay,
  requireCampaignId,
  type RealtimeDeps,
} from './registry.js';
import {
  CLEARED_HOLD,
  applyTurnPointer,
  combatantOwnerId,
  dueHold,
  emitReloadedFor,
  fireHeldAction,
  findCombatantForToken,
  loadCombatById,
  loadCombat,
  moveBudgetForCombatant,
  turnOpeningForCombatant,
  renumberOrder,
  readTokenStatuses,
  rollNpcInitiative,
  requireCombatant,
  spendTurnForCombatant,
  spendTurnForToken,
  hasFigure,
  upcomingTurn,
  type CombatRow,
  type CombatantRow,
  type FiguredCombatantRow,
  type TurnSpendOutcome,
} from './combat.js';
import { emitCombatOfScene, toCombatView } from './combat-view.js';
import { INCLUDE_CHAT_NAMES, deliverChatMessageTo, toChatMessageView } from './chat-io.js';
import type { SheetTurnSpend } from '../sheets.js';
import { actionEntry, logRefusedAction, logSpentAction, turnRefusalMessage } from './combat-log.js';
import { requireCampaignToken } from './token-rows.js';
import { emitTokenUpsert } from './tokens/emit.js';
import { clearSceneHeatAndEmit } from './heat.js';
import { clearGrapplesOf } from './grapple-state.js';
import { advanceTurn, runTurnEnd, runTurnStart } from './turn-effects.js';
import { withPresentation } from './presentation.js';
import { emitSceneView, requireCampaignScene } from './scenes.js';
import { releaseSceneTargets } from './target.js';
import { calmFoe, calmVisibleFoes } from './foe-sighting.js';
import { endSneak } from './sneak.js';
import { emitRunsOnRoundChange, resetNetLedgersOnScene } from './netrun-io.js';
import { netSilencedTokenIds } from './net-control.js';
import { playNetFoeTurn } from './net-defense.js';
import { liftNetFoesToTop } from './net-encounter.js';
import { chaseRacePaused, resetChaseCombat } from './chase-offstage.js';
import { cancelChaseRace, provideRaceResume, skipChaseRace } from './chase-race.js';
import { provideStraightHandOff } from './chase-handoff.js';
import { cancelChasePlanCards } from './chase-plan.js';

/**
 * The action economy (stage 14b).
 *
 * A turn is „1 Akcja Ruchu + 1 inna Akcja" (s. 168), and this module is what
 * makes that sentence binding. Three rules shape everything below:
 *
 *  - **The server decides.** A player's intention is validated against the
 *    stored budget; nothing about how much is left ever comes off the wire.
 *  - **The GM is never blocked.** Their own NPCs spend past the budget with the
 *    overspend counted and shown, because a GM improvising a fight should not
 *    be arguing with a checkbox.
 *  - **A refusal is a conversation, not a wall.** It lands as a card only the
 *    GM (and the player who tried) can see, with a „Przepuść" button that grants
 *    a single-use pass — the table's „no, go ahead, you did move first".
 *
 * Reactions stay outside all of this: an Evasion roll, a forced WILL check
 * against suppressive fire and a Death Save happen on somebody else's turn and
 * cost nothing, which is why none of those paths call in here.
 */

function requireText(value: unknown, limit: number): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new RealtimeError('BAD_REQUEST');
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > limit) throw new RealtimeError('BAD_REQUEST');
  return trimmed;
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
 * Figura, przez którą karta działa na stole (etap 71c0, #84).
 *
 * Zdolności wołane z karty postaci (Zmysł Walki, Prowizorka, Wsparcie) płacą
 * Akcję figurą w trwającej walce. Dotąd płaciły tylko wtedy, gdy klient sam
 * podał `tokenId` — panel karty go nie wysyłał, a podrobione zdarzenie bez
 * niego szło za darmo. Teraz serwer szuka sam: najpierw figura tej karty
 * grająca w walce od rundy 1, potem figura na scenie, którą gniazdo ogląda.
 * `tokenId` z ładunku dalej wskazuje figurę wprost (musi należeć do karty).
 *
 * `null` = karta nie stoi na żadnej scenie, którą da się wskazać — działa
 * „w fikcji”, bez Akcji (poza walką i tak nic nie kosztuje).
 */
export async function characterFigure(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
  tokenId: unknown,
  viewedSceneId: string | null | undefined,
): Promise<{ token: Token; scene: Scene } | null> {
  if (tokenId !== undefined) {
    const found = await requireCampaignToken(deps.ctx.prisma, campaignId, tokenId);
    if (found.token.characterId !== characterId) throw new RealtimeError('BAD_REQUEST');
    return found;
  }
  const tokens = await deps.ctx.prisma.token.findMany({
    where: { characterId, scene: { campaignId } },
    include: { scene: true },
    orderBy: { id: 'asc' },
  });
  const split = tokens.map(({ scene, ...token }) => ({ token: token as Token, scene }));
  for (const candidate of split) {
    if (await findCombatantForToken(deps.ctx.prisma, candidate.scene.id, candidate.token.id)) {
      return candidate;
    }
  }
  return split.find((candidate) => candidate.scene.id === viewedSceneId) ?? null;
}

/**
 * Common tail of every spend: emit the tracker, log what happened, and throw
 * when it was a refusal.
 *
 * `silent` suppresses the *public* line for paths that already announce
 * themselves — an attack posts its own roll card, and „Vex — Atak" underneath
 * it would just be noise. A refusal is never silent.
 */
async function settleSpend(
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

/**
 * Actions whose whole point is to take a status off the token that paid for
 * them. „Wstanie" is what stops „Powalony" refusing every walk (stage 14c), and
 * „Ugaszenie" is what stops the fire billing you at the end of every turn
 * (stage 14e) — in both cases the player would otherwise pay an Action and see
 * nothing change.
 */
const STATUS_CLEARED_BY_ACTION: Readonly<Record<string, string>> = {
  [CPRED_ACTION_STAND_UP]: SHEET_PRONE_STATUS_ID,
  [CPRED_ACTION_EXTINGUISH]: SHEET_ON_FIRE_STATUS_ID,
};

async function clearStatusAfterAction(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  combatant: FiguredCombatantRow,
  actionId: string,
): Promise<void> {
  const statusId = STATUS_CLEARED_BY_ACTION[actionId];
  if (!statusId) return;
  let statuses: string[];
  try {
    const parsed: unknown = JSON.parse(combatant.token.statuses);
    statuses = Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return;
  }
  if (!statuses.includes(statusId)) return;
  const token = await deps.ctx.prisma.token.update({
    where: { id: combatant.tokenId },
    data: { statuses: JSON.stringify(statuses.filter((id) => id !== statusId)) },
  });
  await emitTokenUpsert(deps, campaignId, scene, token);
}

/** The participant a payload names, or the one this player controls. */
async function resolveCombatant(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  combatantId: unknown,
): Promise<{ combat: CombatRow; combatant: FiguredCombatantRow; scene: Scene }> {
  const found = await requireCombatant(deps.ctx.prisma, campaignId, combatantId);
  // The action catalogue is a list of things a body does. A Black ICE has none
  // (stage 26c), so it is not a participant this path can act for — its own
  // events drive it, and the tracker row only carries its Turn.
  const combatant = requireFigure(found.combatant);
  if (user.role === ROLE_GM) return { ...found, combatant };
  // A player may only ever spend their own budget — and must not be able to
  // confirm that a hidden participant exists by poking at its id.
  if (combatant.token.hidden) throw new RealtimeError('COMBATANT_NOT_FOUND');
  if (combatantOwnerId(combatant) !== user.id) throw new RealtimeError('FORBIDDEN');
  return { ...found, combatant };
}

/** Narrows a tracker row to one that has a figure, or refuses politely. */
export function requireFigure(row: CombatantRow): FiguredCombatantRow {
  if (!hasFigure(row)) throw new RealtimeError('COMBATANT_HAS_NO_FIGURE');
  return row;
}

/** The participant this player controls in the fight on their viewed scene. */
export async function myCombatant(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  sceneId: string | null,
  combatantId: unknown,
): Promise<{ combat: CombatRow; combatant: FiguredCombatantRow; scene: Scene }> {
  if (typeof combatantId === 'string' && combatantId.length > 0) {
    return resolveCombatant(deps, campaignId, user, combatantId);
  }
  if (!sceneId) throw new RealtimeError('COMBAT_NOT_FOUND');
  const scene = await deps.ctx.prisma.scene.findUnique({ where: { id: sceneId } });
  if (!scene || scene.campaignId !== campaignId) throw new RealtimeError('COMBAT_NOT_FOUND');
  const combat = await deps.ctx.prisma.combat.findUnique({
    where: { sceneId },
    include: {
      combatants: {
        include: { token: { include: { character: { select: { id: true, ownerId: true } } } } },
      },
    },
  });
  if (!combat) throw new RealtimeError('COMBAT_NOT_FOUND');
  const mine = combat.combatants.filter(
    (row) => hasFigure(row) && combatantOwnerId(row) === user.id,
  );
  const combatant = mine.find((row) => row.id === combat.activeCombatantId) ?? mine[0] ?? undefined;
  if (!combatant) throw new RealtimeError('COMBATANT_NOT_FOUND');
  return { combat, combatant: requireFigure(combatant), scene };
}

/**
 * A participant spends part of their turn on a catalogued action.
 *
 * Actions with a resolution of their own (attacks, reloading, stabilizing) are
 * booked by their own path and refused here, so nothing is ever charged twice.
 */
export const combatActionEvent = defineEvent<CombatActionPayload, CombatView>({
  name: 'combat:action',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const actionId = payload?.actionId;
    if (typeof actionId !== 'string' || actionId.length === 0) {
      throw new RealtimeError('BAD_REQUEST');
    }
    if (sheetActionReserves(actionId)) throw new RealtimeError('USE_HOLD_EVENT');
    const note = requireText(payload?.note, COMBAT_ACTION_NOTE_MAX_LENGTH);

    const { combat, combatant, scene } = await myCombatant(
      deps,
      campaignId,
      user,
      socket.data.viewedSceneId,
      payload?.combatantId,
    );
    const outcome = await spendTurnForCombatant(
      deps,
      combat,
      combatant,
      { kind: 'action', actionId },
      user,
    );
    // Some Actions also change the map: standing up drops „Powalony" and
    // beating out the flames drops „Podpalony". Paying and seeing nothing
    // change would be the worst of both.
    if (outcome.kind === 'spent') {
      await clearStatusAfterAction(deps, campaignId, scene, combatant, actionId);
      // Bieg zdradza skradającego się (etap 61, decyzja MG 5).
      if (actionId === CPRED_ACTION_RUN) {
        await endSneak(deps, campaignId, scene, combatant.token, 'run');
      }
    }
    // `settleSpend` already emitted the fresh tracker — re-emitting it here
    // would burn a second seq for one action.
    const view = await settleSpend(deps, campaignId, scene, user, outcome, actionId, note);
    return view ?? (await emitReloadedFor(deps, campaignId, scene, combat.id, user));
  },
});

/**
 * „Przepuść": the GM waves one refused action through. It is a single-use pass
 * on the participant, not a standing exemption — the next spend consumes it,
 * and the start of anybody's turn wipes whatever is left over.
 *
 * The player re-clicks their own button afterwards. Replaying the intention for
 * them would mean storing a whole request (dice gesture included) and firing it
 * against a state that has since moved on; a second click is honest.
 */
export const combatAllowEvent = defineEvent<CombatAllowPayload, CombatView>({
  name: 'combat:allow',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const { combat, combatant, scene } = await requireCombatant(
      deps.ctx.prisma,
      campaignId,
      payload?.combatantId,
    );
    await deps.ctx.prisma.combatant.update({
      where: { id: combatant.id },
      data: { actionBypass: true },
    });

    // Mark the card that asked, so the GM can see they already answered it.
    const messageId = payload?.messageId;
    if (typeof messageId === 'number' && Number.isInteger(messageId)) {
      const message = await deps.ctx.prisma.chatMessage.findUnique({
        where: { id: messageId },
        include: INCLUDE_CHAT_NAMES,
      });
      if (message && message.campaignId === campaignId && message.payload) {
        const entry = JSON.parse(message.payload) as CombatActionLogEntry;
        const saved = await deps.ctx.prisma.chatMessage.update({
          where: { id: message.id },
          data: { payload: JSON.stringify({ ...entry, passed: true }) },
          include: INCLUDE_CHAT_NAMES,
        });
        const view = toChatMessageView(saved);
        await deliverChatMessageTo(deps, campaignId, view, [message.authorId], true, 'chat:update');
      }
    }
    return emitReloadedFor(deps, campaignId, scene, combat.id, user);
  },
});

/**
 * „Wykonaj poza budżetem” (19.10.2026): MG potwierdza wydatek, o który zapytał
 * go rejestr (`OverspendAsk`). Serwer powtarza zapamiętane zdarzenie bez
 * pytania, więc przechodzi tak, jak przechodziło przed pytaniem — z licznikiem
 * przekroczeń i plakietką „poza budżetem tury” na czacie. „Anuluj” nic nie
 * wysyła: pytanie wygasa samo albo ustępuje następnemu.
 */
export const combatOverspendEvent = defineEvent<CombatOverspendPayload, unknown>({
  name: 'combat:overspend',
  role: ROLE_GM,
  handler: async ({ socket, payload }) => {
    const replay = takeOverspendReplay(socket, payload?.askId);
    if (!replay) throw new RealtimeError('OVERSPEND_EXPIRED');
    // Odpowiedź powtórzonego zdarzenia, gdyby wołający chciał ją przeczytać.
    return replay();
  },
});

/**
 * „Wstrzymanie Akcji" (s. 168): the Action is *reserved*, not spent, so it
 * stays available after the turn ends. RAW wants either a described trigger or
 * a value in the initiative queue — a declaration naming neither would be a
 * participant who simply acts whenever they like.
 */
export const combatHoldEvent = defineEvent<CombatHoldPayload, CombatView>({
  name: 'combat:hold',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const trigger = requireText(payload?.trigger, COMBAT_HOLD_TRIGGER_MAX_LENGTH);
    const rawInitiative = payload?.initiative;
    let initiative: number | null = null;
    if (rawInitiative !== undefined && rawInitiative !== null) {
      if (!Number.isInteger(rawInitiative)) throw new RealtimeError('BAD_REQUEST');
      if (rawInitiative < COMBAT_INITIATIVE_MIN || rawInitiative > COMBAT_INITIATIVE_MAX) {
        throw new RealtimeError('BAD_REQUEST');
      }
      initiative = rawInitiative;
    }
    if (trigger === null && initiative === null) throw new RealtimeError('HOLD_NEEDS_DECLARATION');

    const { combat, combatant, scene } = await myCombatant(
      deps,
      campaignId,
      user,
      socket.data.viewedSceneId,
      payload?.combatantId,
    );
    if (user.role !== ROLE_GM) {
      if (combat.activeCombatantId !== combatant.id) throw new RealtimeError('NOT_YOUR_TURN');
      // Holding reserves the Action, so there has to be one left to reserve.
      if (!turnActionAvailable(combatant.turnState)) throw new RealtimeError('NO_ACTION_LEFT');
      // A described trigger is the GM's to judge, not the player's to declare
      // (20.10.2026, decyzja MG): the player only names the queue value.
      if (trigger !== null || initiative === null) throw new RealtimeError('HOLD_NEEDS_INITIATIVE');
    }
    // Holding lowers one's initiative for the round — a value at or above the
    // own seat would fire the instant the turn ends, a hold in name only.
    if (
      initiative !== null &&
      combatant.initiative !== null &&
      initiative >= combatant.initiative
    ) {
      throw new RealtimeError('HOLD_NOT_LOWER');
    }
    await deps.ctx.prisma.combatant.update({
      where: { id: combatant.id },
      data: { held: true, heldTrigger: trigger, heldInitiative: initiative, heldReady: false },
    });
    await logSpentAction(deps, campaignId, user, {
      ...actionEntry(combatant, 'hold', sheetActionName('hold'), trigger),
      ...(initiative !== null ? { note: `przy inicjatywie ${initiative}` } : {}),
    });
    return emitReloadedFor(deps, campaignId, scene, combat.id, user);
  },
});

/**
 * „Działam teraz" — the trigger came (19.10.2026, decyzja MG). The holder's own
 * player says it, or the GM; nobody is interrupted: the held Action goes in
 * right after the turn being played, the way a lowered initiative would
 * (`dueHold`). Said during the holder's own turn, it simply takes the hold
 * back — the Action is still theirs to spend now.
 */
export const combatHoldReleaseEvent = defineEvent<CombatHoldReleasePayload, CombatView>({
  name: 'combat:hold-release',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const { combat, combatant, scene } = await myCombatant(
      deps,
      campaignId,
      user,
      socket.data.viewedSceneId,
      payload?.combatantId,
    );
    if (!combatant.held) throw new RealtimeError('NOTHING_HELD');
    await deps.ctx.prisma.combatant.update({
      where: { id: combatant.id },
      data: combat.activeCombatantId === combatant.id ? CLEARED_HOLD : { heldReady: true },
    });
    return emitReloadedFor(deps, campaignId, scene, combat.id, user);
  },
});

/** The GM hands a participant their whole turn back — the escape hatch. */
export const combatResetTurnEvent = defineEvent<CombatResetTurnPayload, CombatView>({
  name: 'combat:reset-turn',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const { combat, combatant, scene } = await requireCombatant(
      deps.ctx.prisma,
      campaignId,
      payload?.combatantId,
    );
    const move = await moveBudgetForCombatant(deps, combatant);
    // The whole turn, not a turn without its price: a Death Save still owed
    // this Round stays owed (17.10.2026), one already rolled is not asked again.
    const opening = await turnOpeningForCombatant(deps, combatant, combat.round);
    await deps.ctx.prisma.combatant.update({
      where: { id: combatant.id },
      data: { turnState: freshTurnState(move, opening), actionBypass: false },
    });
    return emitReloadedFor(deps, campaignId, scene, combat.id, user);
  },
});

/**
 * „Ruch utrudniony" (stage 14c): every metre of path costs two of budget.
 *
 * The mover declares it, not the map: the VTT has no idea which squares are
 * water, rubble or a fence, and asking the GM to paint terrain before every
 * fight would cost more than it is worth. The declaration rides in the tracker
 * where the GM can see it — and take it back if they disagree.
 */
export const combatTerrainEvent = defineEvent<CombatTerrainPayload, CombatView>({
  name: 'combat:terrain',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    if (typeof payload?.hard !== 'boolean') throw new RealtimeError('BAD_REQUEST');
    const { combat, combatant, scene } = await myCombatant(
      deps,
      campaignId,
      user,
      socket.data.viewedSceneId,
      payload?.combatantId,
    );
    if (user.role !== ROLE_GM && combat.activeCombatantId !== combatant.id) {
      throw new RealtimeError('NOT_YOUR_TURN');
    }
    await deps.ctx.prisma.combatant.update({
      where: { id: combatant.id },
      data: { turnState: setTurnHardTerrain(combatant.turnState, payload.hard) },
    });
    return emitReloadedFor(deps, campaignId, scene, combat.id, user);
  },
});

/**
 * Taking a participant out of the fight (death, flight, a mistake).
 *
 * Here rather than in `combat.ts` because it reaches onto the map: a Hold that
 * loses either end has to give the „Pochwycony" sticker back, or the survivor
 * is left with a token that silently refuses to walk (stage 14d).
 */
export const combatRemoveEvent = defineEvent<CombatantIdPayload, CombatView>({
  name: 'combat:remove',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const { combat, combatant, scene } = await requireCombatant(
      deps.ctx.prisma,
      campaignId,
      payload?.combatantId,
    );

    // Removing whoever is acting (death, flight) hands the turn on rather than
    // stalling the tracker with a pointer to nobody.
    if (combat.activeCombatantId === combatant.id) {
      const pointer = nextTurn(toCombatView(combat));
      const activeCombatantId =
        pointer.activeCombatantId === combatant.id ? null : pointer.activeCombatantId;
      await applyTurnPointer(deps, combat, { ...pointer, activeCombatantId }, true);
    }
    await clearGrapplesOf(deps, campaignId, combat, combatant);
    await deps.ctx.prisma.combatant.delete({ where: { id: combatant.id } });
    // Etap 56: wróg zdjęty przez MG ze starcia nie wraca przy następnym kroku
    // drużyny — przechodzi na Neutralną, dopóki MG nie przełączy go na Wroga.
    if (combatant.tokenId) await calmFoe(deps, campaignId, scene, combatant.tokenId);
    return emitReloadedFor(deps, campaignId, scene, combat.id, user);
  },
});

/**
 * Advances the turn. The GM always may; the acting participant's own player
 * may end their turn („Kończę turę") — the server re-checks who that is, so a
 * player can never skip somebody else's turn.
 *
 * Here rather than in `combat.ts` because ending a turn now *does* things
 * (stage 14e): fire burns, ribs re-open, „Przygwożdżony" lifts. All of that
 * writes token state, which sits below this module and above the tracker.
 */
export const combatNextEvent = defineEvent<CombatNextPayload | undefined, CombatView>({
  name: 'combat:next',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const sceneId = socket.data.viewedSceneId;
    const scene = await requireCampaignScene(deps.ctx.prisma, campaignId, sceneId);
    const combat = await loadCombat(deps.ctx.prisma, scene.id);
    if (!combat) throw new RealtimeError('COMBAT_NOT_FOUND');

    // Etap 70e: MG klika to, co widzi, a widzi kolejkę za kośćmi — Tura LOD-u
    // albo Demona może się u niego jeszcze toczyć, gdy wskaźnik stoi już dalej.
    // Krok z innej tury niż bieżąca przeskoczyłby kogoś, kto nie zagrał.
    if (user.role === ROLE_GM && payload && typeof payload === 'object') {
      const seenActive = payload.activeCombatantId;
      const seenRound = payload.round;
      if (
        (seenActive !== undefined && seenActive !== combat.activeCombatantId) ||
        (typeof seenRound === 'number' && seenRound !== combat.round)
      ) {
        throw new RealtimeError('TURN_MOVED_ON');
      }
    }

    if (user.role !== ROLE_GM) {
      const active = combat.combatants.find((row) => row.id === combat.activeCombatantId);
      if (!active || active.token === null || active.token.hidden) {
        throw new RealtimeError('FORBIDDEN');
      }
      if (combatantOwnerId(active) !== user.id) throw new RealtimeError('FORBIDDEN');
      // Ending the turn is not a way out of the Death Save (17.10.2026): the
      // rules ask for it before the turn is played, and skipping the turn would
      // skip the only roll that can kill. The GM may still move the queue on.
      if (turnOwesDeathSave(active.turnState)) throw new RealtimeError('DEATH_SAVE_PENDING');
    }

    // Etap 72c: runda stoi na Wyścigu — „Następna tura” MG pomija tych, którzy
    // jeszcze nie rzucili (decyzja MG z 20.11), a runda rusza sama.
    if (
      user.role === ROLE_GM &&
      combat.activeCombatantId === null &&
      chaseRacePaused(scene) &&
      (await skipChaseRace(deps, campaignId, user, scene.id))
    ) {
      return emitReloadedFor(deps, campaignId, scene, combat.id, user);
    }

    await stepTurn(deps, campaignId, scene, combat, user);
    await passForfeitedTurns(deps, campaignId, scene, user);
    return emitReloadedFor(deps, campaignId, scene, combat.id, user);
  },
});

/**
 * Runda pościgu rusza po Wyścigu (etap 72c): wskaźnik stał na rundzie bez
 * tury, więc pierwsza tura zaczyna się teraz — świeży budżet, haki początku
 * tury i oddane tury, jak po „Następnej turze”. Bez haków końca tury i bez
 * przemiatania czasu: te poszły już przy wejściu w rundę.
 */
async function resumeAfterChaseRace(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string,
  user: SessionUser,
): Promise<void> {
  const prisma = deps.ctx.prisma;
  const scene = await prisma.scene.findUnique({ where: { id: sceneId } });
  const combat = scene ? await loadCombat(prisma, scene.id) : null;
  if (!scene || !combat || combat.round < 1 || combat.activeCombatantId !== null) return;
  const pointer = nextTurn(toCombatView(combat));
  await applyTurnPointer(deps, combat, pointer, true);
  if (pointer.activeCombatantId !== null) {
    const started = await loadCombatById(prisma, combat.id);
    const starting = started.combatants.find((row) => row.id === pointer.activeCombatantId);
    if (starting) await runTurnStart(deps, campaignId, scene, started, starting, user);
  }
  await passForfeitedTurns(deps, campaignId, scene, user);
  await emitReloadedFor(deps, campaignId, scene, combat.id, null);
}

provideRaceResume(resumeAfterChaseRace);

// „Mistrz prostej” (21.11) oddaje turę jak „Kończę turę” — tymi samymi krokami.
provideStraightHandOff(async (deps, campaignId, sceneId, user) => {
  const scene = await deps.ctx.prisma.scene.findUnique({ where: { id: sceneId } });
  const combat = scene ? await loadCombat(deps.ctx.prisma, scene.id) : null;
  if (!scene || !combat) return;
  await stepTurn(deps, campaignId, scene, combat, user);
  await passForfeitedTurns(deps, campaignId, scene, user);
  await emitReloadedFor(deps, campaignId, scene, combat.id, null);
});

/**
 * Koniec tury figury bez gniazda (etap 83d): pies w trybie „Samodzielnie”
 * oddaje kolejkę tak, jak zrobiłby to klik właściciela. `false` — kolejka
 * poszła już dalej albo figura winna jest Test Przeżywalności.
 */
export async function endTurnFor(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string,
  combatantId: string,
  user: SessionUser,
): Promise<boolean> {
  return withPresentation(deps, async (scoped) => {
    const scene = await scoped.ctx.prisma.scene.findUnique({ where: { id: sceneId } });
    const combat = scene ? await loadCombat(scoped.ctx.prisma, scene.id) : null;
    const active = combat?.combatants.find((row) => row.id === combatantId);
    if (!scene || !combat || !active || combat.activeCombatantId !== combatantId) return false;
    if (turnOwesDeathSave(active.turnState)) return false;
    await stepTurn(scoped, campaignId, scene, combat, user);
    await passForfeitedTurns(scoped, campaignId, scene, user);
    await emitReloadedFor(scoped, campaignId, scene, combat.id, null);
    return true;
  });
}

/** One step of the queue — what „następna tura" does, minus the permissions. */
async function stepTurn(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  combat: CombatRow,
  user: SessionUser,
): Promise<void> {
  // „Rozpocznij walkę” (etap 50a): NPC-e bez inicjatywy dostają ją od serwera,
  // zanim wskaźnik pójdzie — kolejność rundy 1 liczy się już z ich wynikami.
  // LOD-y i Demony z wykrycia w rundzie 0 (14.11) idą potem na czoło kolejki.
  const rolled =
    combat.round === 0 && (await rollNpcInitiative(deps, combat))
      ? await loadCombatById(deps.ctx.prisma, combat.id)
      : combat;
  const fight =
    combat.round === 0 && (await liftNetFoesToTop(deps, rolled))
      ? await loadCombatById(deps.ctx.prisma, combat.id)
      : rolled;
  const pointer = upcomingTurn(fight);
  // A held Action that is due goes in before the next participant. The turn
  // being played did end, so its end-of-turn hooks run (fire burns whoever
  // stood in it); no turn *begins* — the holder plays the Action they saved —
  // so the start hooks stay out of it.
  const held = dueHold(fight, pointer);
  if (!held) {
    // Spóźniony rzut inicjatywy w rundzie 1 (06.11.2026): figura, która
    // wyrzuciła więcej niż grający, gra zaraz po nim, a kolejka wraca potem
    // tam, dokąd i tak szła (`resume`) — nikt nie gra rundy drugi raz.
    const late = lateRoundOneTurn(toCombatView(fight));
    if (!late) return advanceTurn(deps, campaignId, scene, fight, pointer, user);
    await advanceTurn(
      deps,
      campaignId,
      scene,
      fight,
      { round: fight.round, activeCombatantId: late },
      user,
    );
    await deps.ctx.prisma.combat.update({
      where: { id: fight.id },
      data: {
        resumeCombatantId: pointer.activeCombatantId,
        resumeRound: pointer.activeCombatantId === null ? null : pointer.round,
      },
    });
    return;
  }
  const leaving = fight.combatants.find((row) => row.id === fight.activeCombatantId);
  if (leaving) await runTurnEnd(deps, campaignId, scene, fight, leaving, user);
  await fireHeldAction(deps.ctx.prisma, fight, held, pointer);
}

/**
 * A participant who is Unconscious or Dead has no turn to play, so the queue
 * hands it on by itself and says so on chat (17.10.2026, decyzja MG). Runs
 * after the turn-start hooks: the fire still burns and the Death Save is still
 * thrown — a player owing one keeps the turn until the cup lands, and the roll
 * calls this again (`passForfeitedTurnOf`).
 *
 * Since stage 70e the same lap plays the seats of the Net's defence: a Black
 * ICE or a Demon whose row comes up takes its Turn by itself
 * (`playNetFoeTurn`), unless the GM holds the brake on its Architecture —
 * then the pointer waits on it, as it did before.
 *
 * One lap at most: a queue in which nobody can act stops on the first of them
 * and leaves the GM to end the fight.
 */
export async function passForfeitedTurns(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  user: SessionUser,
): Promise<void> {
  for (let lap = await loadCombat(deps.ctx.prisma, scene.id), steps = 0; lap; steps++) {
    if (lap.round === 0 || steps >= lap.combatants.length) return;
    const active = lap.combatants.find((row) => row.id === lap!.activeCombatantId);
    if (!active) return;
    if (!hasFigure(active)) {
      const outcome = await playNetFoeTurn(deps, { campaignId, scene, combatant: active, user });
      if (outcome === 'wait') return;
      await handNetSeatOn(deps, campaignId, scene, lap, active, user);
      lap = await loadCombat(deps.ctx.prisma, scene.id);
      continue;
    }
    if (turnOwesDeathSave(active.turnState)) return;
    // Figura urządzenia przejęta w Sieci (etap 70b) nie gra własnej tury —
    // prowadzi ją netrunner w swojej; wyłączona w Sieci (70c) stoi. Pytany jest
    // węzeł i stan urządzenia, nie naklejka.
    const silence = (await netSilencedTokenIds(deps.ctx.prisma, campaignId)).get(active.tokenId);
    const forfeit =
      sheetTurnForfeit(readTokenStatuses(active.token.statuses)) ??
      (silence === 'seized' ? 'przejęta w Sieci' : silence === 'off' ? 'wyłączona w Sieci' : null);
    if (!forfeit) return;
    await logForfeitedTurn(deps, campaignId, user, active, forfeit);
    await stepTurn(deps, campaignId, scene, lap, user);
    lap = await loadCombat(deps.ctx.prisma, scene.id);
  }
}

/**
 * The turn after a Net participant's seat (stage 70e). Normally just the next
 * step of the queue; but its own Turn may have ended the run that carried it
 * (an emergency jack-out sweeps the run's rows out of the queue), and counting
 * on from a row that is gone would start the round again from the top.
 */
async function handNetSeatOn(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  before: CombatRow,
  seat: CombatantRow,
  user: SessionUser,
): Promise<void> {
  const after = await loadCombat(deps.ctx.prisma, scene.id);
  if (!after) return;
  if (after.combatants.some((row) => row.id === seat.id)) {
    await stepTurn(deps, campaignId, scene, after, user);
    return;
  }
  await advanceTurn(deps, campaignId, scene, after, pointerPastGone(before, after), user);
}

/** The first seat after the one being played that still exists, in the old order. */
function pointerPastGone(before: CombatRow, after: CombatRow): TurnPointer {
  const present = new Set(after.combatants.map((row) => row.id));
  let probe: CombatRow = before;
  for (let hop = 0; hop <= before.combatants.length; hop++) {
    const pointer = upcomingTurn(probe);
    if (pointer.activeCombatantId === null || present.has(pointer.activeCombatantId)) {
      return pointer;
    }
    probe = {
      ...probe,
      round: pointer.round,
      activeCombatantId: pointer.activeCombatantId,
      resumeCombatantId: null,
      resumeRound: null,
    };
  }
  return nextTurn(toCombatView(after));
}

/**
 * The same, after a Death Save thrown with the cup: a failed one leaves „Martwy"
 * on the figure, a passed one may still leave it Unconscious. Only the scene
 * whose turn this character holds is touched.
 */
export async function passForfeitedTurnOf(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
  user: SessionUser,
): Promise<void> {
  const tokens = await deps.ctx.prisma.token.findMany({
    where: { characterId, scene: { campaignId } },
    include: { scene: true },
  });
  for (const token of tokens) {
    const combat = await loadCombat(deps.ctx.prisma, token.sceneId);
    const active = combat?.combatants.find((row) => row.id === combat.activeCombatantId);
    if (!combat || active?.tokenId !== token.id) continue;
    await passForfeitedTurns(deps, campaignId, token.scene, user);
    await emitCombatOfScene(deps, campaignId, token.scene);
  }
}

/**
 * „Vex — Tura oddana — Nieprzytomny". Public like every other action line; a
 * hidden participant's goes to the GM only, because the players' tracker does
 * not know it exists.
 */
async function logForfeitedTurn(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  combatant: FiguredCombatantRow,
  forfeit: string,
): Promise<void> {
  const entry = actionEntry(combatant, 'turn-forfeit', 'Tura oddana', forfeit);
  if (!combatant.token.hidden) {
    await logSpentAction(deps, campaignId, user, entry);
    return;
  }
  const stored = await deps.ctx.prisma.chatMessage.create({
    data: {
      campaignId,
      authorId: user.id,
      kind: 'gmaction',
      text: entry.actionName,
      payload: JSON.stringify(entry),
      figure: await chatFigure(deps, { tokenId: combatant.tokenId }),
    },
    include: INCLUDE_CHAT_NAMES,
  });
  await deliverChatMessageTo(deps, campaignId, toChatMessageView(stored), [], true);
}

/**
 * The GM steps the pointer back. Deliberately hookless: this is a correction,
 * not a replay. Budgets have been left alone here since stage 14b, and stage
 * 14e follows the same line — otherwise a GM fixing a mis-click would set the
 * same NPC on fire again. „Zwróć turę" is the button for a genuine do-over.
 */
export const combatPreviousEvent = defineEvent<undefined, CombatView>({
  name: 'combat:previous',
  role: ROLE_GM,
  handler: async ({ deps, socket, user }) => {
    const campaignId = requireCampaignId(socket.data);
    const sceneId = socket.data.viewedSceneId;
    const scene = await requireCampaignScene(deps.ctx.prisma, campaignId, sceneId);
    const combat = await loadCombat(deps.ctx.prisma, scene.id);
    if (!combat) throw new RealtimeError('COMBAT_NOT_FOUND');
    // Etap 72c: runda stojąca na Wyścigu nie ma tury, od której by się cofać —
    // Wyścig tej rundy już się zaczął i drugi raz nie ruszy.
    if (combat.activeCombatantId === null && chaseRacePaused(scene)) {
      throw new RealtimeError('RACE_PENDING');
    }

    const pointer = previousTurn(toCombatView(combat));
    await applyTurnPointer(deps, combat, pointer, false);
    return emitReloadedFor(deps, campaignId, scene, combat.id, user);
  },
});

/**
 * Ending the fight. The rows cascade away with the combat, but the Holds have
 * to be undone first: a relation that dies quietly would leave „Pochwycony"
 * painted on tokens nobody is holding any more.
 */
export const combatEndEvent = defineEvent({
  name: 'combat:end',
  role: ROLE_GM,
  handler: async ({ deps, socket, user }) => {
    const campaignId = requireCampaignId(socket.data);
    const sceneId = socket.data.viewedSceneId;
    const scene = await requireCampaignScene(deps.ctx.prisma, campaignId, sceneId);
    const combat = await loadCombat(deps.ctx.prisma, scene.id);
    if (combat) await clearGrapplesOf(deps, campaignId, combat);
    // Etap 56: „Odwołaj” i koniec walki uspokajają wrogów, których drużyna
    // teraz widzi — na stałe, postawą Neutralna (decyzja MG z 24.10).
    await calmVisibleFoes(deps, campaignId, scene);
    // Ending clears the state completely — round history is not persisted.
    await deps.ctx.prisma.combat.deleteMany({ where: { sceneId: scene.id } });
    // Gorące ślady termowizji liczyły rundy tej walki (etap 75c).
    await clearSceneHeatAndEmit(deps, campaignId, scene);
    // Wyścig czekający na kubki gaśnie z walką (72c) — karta zostaje jako przerwana.
    await cancelChaseRace(deps, campaignId, user, scene.id);
    // Otwarte pytania planu rund (72f3) też — plan zaczyna się od nowa z walką.
    await cancelChasePlanCards(deps, campaignId, scene.id);
    // Prędkość aut pościgu (etap 72) żyje tylko w walce — poza nią to zapowiedź startowej.
    await resetChaseCombat(deps.ctx.prisma, scene.id);
    if (scene.kind === 'chase') await emitSceneView(deps, campaignId, scene.id);
    await emitCombatOfScene(deps, campaignId, scene);
    // Księga węzłów liczy rundy tej walki — następna zacznie od rundy 1 (70c).
    await resetNetLedgersOnScene(deps, scene.id);
    // Bez walki nie ma rundy, więc „węzeł użyty” gaśnie (66e pkt 17).
    await emitRunsOnRoundChange(deps, scene.id);
    // Trwałe cele (etap 50c) kończą się z walką — decyzja MG z 10.10.
    releaseSceneTargets(deps, scene.id);
  },
});

/** Re-exported so callers outside this module can find a participant's row. */
export { findCombatantForToken, loadCombatById, renumberOrder };
