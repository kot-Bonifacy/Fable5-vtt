import { chatFigure } from './chat-figure.js';
import { emitRunsOnRoundChange, resetNetLedgersOnScene } from './netrun-io.js';
import { clearSceneHeat, clearSceneHeatAndEmit, refreshHeatOnRoundChange } from './heat.js';
import type {
  ChatMessageView,
  CombatAddPayload,
  CombatInitiativePayload,
  CombatOrderPayload,
  CombatRerollTiePayload,
  CombatRollAllPayload,
  CombatRollPayload,
  CombatSightingView,
  CombatStartPayload,
  CombatView,
  RollBreakdownEntry,
  RollFormula,
  RollResult,
  TurnPointer,
} from '@vtt/shared';
import {
  COMBAT_INITIATIVE_MAX,
  COMBAT_INITIATIVE_MIN,
  MAX_COMBATANTS,
  ROLE_GM,
  nextTurn,
  resolveInitiativeOrder,
  rollFormula,
  turnFrom,
} from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { Scene, Token } from '../generated/prisma/client.js';
import {
  freshTurnState,
  readSheetInitiative,
  sheetTurnOpening,
  type SheetRegistry,
  type SheetTurnCarry,
} from '../sheets.js';
import { createMixedRng } from './dice-rng.js';
import { RealtimeError, defineEvent, requireCampaignId, type RealtimeDeps } from './registry.js';
import { containerTokenIds } from './token-rows.js';
import { offstageVehicleIds, resetChaseCombat } from './chase-offstage.js';
import { refreshChaseOnTurn } from './chase-crew.js';
import { cancelChasePlanCards } from './chase-plan-cards.js';
import { requireCampaignScene } from './scenes.js';
import { INCLUDE_CHAT_NAMES, deliverRollMessage, toChatMessageView } from './chat-io.js';
import { sanitizeGesture } from './gesture.js';
import type { CombatRow, CombatantRow } from './combat-rows.js';
import {
  readTurnCarry,
  toCombatView,
  toCombatantView,
  emitReloaded,
  emitReloadedFor,
} from './combat-view.js';
import {
  combatantOwnerId,
  combatantTableName,
  hasFigure,
  loadCombat,
  loadCombatById,
  readTokenStatuses,
} from './combat-rows.js';
import { emitSceneView } from './scene-emit.js';
import { CLEARED_HOLD, moveBudgetForCombatant } from './turn-spend.js';

// Stary adres: treść stoi w osobnych plikach (etap 92i).
export {
  type CombatantRow,
  type FiguredCombatantRow,
  hasFigure,
  combatantName,
  combatantTableName,
  type CombatRow,
  combatantOwnerId,
  readTokenStatuses,
  type GrapplePair,
  findGrapple,
  grappleStateForToken,
  loadCombat,
  loadCombatById,
  findCombatantForToken,
} from './combat-rows.js';

// Stary adres: treść stoi w `combat-view.ts` (etap 92k).
export {
  emitCombatOfScene,
  fetchCombatFor,
  readCombatSighting,
  toCombatView,
  toCombatantView,
} from './combat-view.js';

/**
 * The initiative tracker (stage 14).
 *
 * The tracker is core VTT state: participants, their initiative values and
 * whose turn it is. Everything system-specific — that CP RED rolls
 * `1d10 + REF` — is read through the sheet adapter (`sheets.ts`), the same
 * seam the token layer uses for HP.
 *
 * Visibility follows stage 05: a participant whose token is hidden never
 * appears in a player's payload, so the tracker cannot betray an ambush.
 */

/**
 * Zakłada starcie „Przed walką” (runda 0) z figurami graczy na scenie i podanymi
 * figurami — jedna droga dla „⚔ Do starcia” (etap 50a: drużyna jest w starciu
 * od razu) i dla zauważenia wroga (etap 56, z `sighting`). Pojemniki nie walczą.
 */
export async function foundEncounter(
  prisma: PrismaClient,
  sceneId: string,
  tokenIds: readonly string[],
  sighting: CombatSightingView | null = null,
): Promise<string> {
  const picked = await prisma.token.findMany({
    where: { id: { in: [...tokenIds] } },
    select: { id: true, characterId: true },
  });
  const containers = await containerTokenIds(prisma, picked);
  const party = await prisma.token.findMany({
    where: { sceneId, ownerId: { not: null }, id: { notIn: [...tokenIds] } },
    select: { id: true, characterId: true },
  });
  const partyContainers = await containerTokenIds(prisma, party);
  const starters = [
    ...party.map((token) => token.id).filter((id) => !partyContainers.has(id)),
    ...tokenIds.filter((id) => !containers.has(id)),
  ];
  if (starters.length === 0) throw new RealtimeError('BAD_REQUEST');
  if (starters.length > MAX_COMBATANTS) throw new RealtimeError('TOO_MANY_COMBATANTS');
  // Nowa walka liczy rundy od zera — ślad z poprzedniej nie może w niej grzać (75c).
  await clearSceneHeat(prisma, sceneId);
  const created = await prisma.combat.create({
    data: {
      sceneId,
      combatants: { create: starters.map((tokenId, index) => ({ tokenId, order: index })) },
      ...(sighting ? { sighting: JSON.stringify(sighting) } : {}),
    },
  });
  return created.id;
}

/**
 * Posiłki w trwającej walce (etap 56, decyzja MG z 19.10): figurze bez
 * właściciela, dołożonej ręką MG albo zauważonej przez drużynę, inicjatywę
 * rzuca serwer od razu — jej miejsce w kolejce rozstrzyga, czy gra jeszcze
 * w tej Rundzie (`nextTurn` liczy od miejsca aktywnego). Gracz rzuca kubkiem.
 */
export async function rollJoinedInitiative(
  deps: RealtimeDeps,
  combatId: string,
  tokenIds: readonly string[],
): Promise<void> {
  const combat = await loadCombatById(deps.ctx.prisma, combatId);
  if (combat.round < 1) return;
  const wanted = new Set(tokenIds);
  const targets = combat.combatants.filter(
    (row) =>
      hasFigure(row) &&
      wanted.has(row.tokenId) &&
      row.initiative === null &&
      combatantOwnerId(row) === null,
  );
  if (targets.length === 0) return;
  await rollFor(deps, targets);
  await renumberOrder(deps.ctx.prisma, await loadCombatById(deps.ctx.prisma, combat.id));
}

function requireIdList(value: unknown): string[] {
  if (!Array.isArray(value)) throw new RealtimeError('BAD_REQUEST');
  const ids = value.filter((id): id is string => typeof id === 'string' && id.length > 0);
  if (ids.length === 0 || ids.length !== value.length) throw new RealtimeError('BAD_REQUEST');
  return [...new Set(ids)];
}

/** Loads a combat plus its scene, rejecting anything outside the campaign. */
export async function requireCombatant(
  prisma: PrismaClient,
  campaignId: string,
  combatantId: unknown,
): Promise<{ combat: CombatRow; combatant: CombatantRow; scene: Scene }> {
  if (typeof combatantId !== 'string' || combatantId.length === 0) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const combatant = await prisma.combatant.findUnique({
    where: { id: combatantId },
    include: { combat: { include: { scene: true } } },
  });
  if (!combatant) throw new RealtimeError('COMBATANT_NOT_FOUND');
  const scene = combatant.combat.scene;
  if (scene.campaignId !== campaignId) throw new RealtimeError('COMBATANT_NOT_FOUND');
  const combat = await loadCombatById(prisma, combatant.combatId);
  const row = combat.combatants.find((c) => c.id === combatant.id);
  if (!row) throw new RealtimeError('COMBATANT_NOT_FOUND');
  return { combat, combatant: row, scene };
}

/**
 * The scene these tokens sit on (all must share it) and its combat, if any.
 * `combat:add` creates the combat when there is none (etap 50a), so the
 * missing combat is the caller's to judge.
 */
async function requireSceneOfTokens(
  prisma: PrismaClient,
  campaignId: string,
  tokenIds: string[],
): Promise<{ combat: CombatRow | null; scene: Scene; tokens: Token[] }> {
  const tokens = await prisma.token.findMany({
    where: { id: { in: tokenIds } },
    include: { scene: true },
  });
  if (tokens.length !== tokenIds.length) throw new RealtimeError('TOKEN_NOT_FOUND');
  const scene = tokens[0]?.scene;
  if (!scene || scene.campaignId !== campaignId) throw new RealtimeError('TOKEN_NOT_FOUND');
  if (tokens.some((token) => token.sceneId !== scene.id)) throw new RealtimeError('BAD_REQUEST');
  const combat = await loadCombat(prisma, scene.id);
  return {
    combat,
    scene,
    tokens: tokens.map(({ scene: _scene, ...token }) => token as Token),
  };
}

/** Rolls `1d10 + modifier` without the check rule — initiative never crits. */
function rollInitiative(
  modifier: number,
  entropy: string | undefined,
): { result: RollResult; formula: RollFormula } {
  const terms: RollFormula['terms'] = [{ kind: 'dice', sign: 1, count: 1, sides: 10 }];
  if (modifier !== 0) {
    terms.push({ kind: 'modifier', sign: modifier < 0 ? -1 : 1, value: Math.abs(modifier) });
  }
  const formula: RollFormula = { terms };
  return { result: rollFormula(formula, createMixedRng(entropy), { checkRule: false }), formula };
}

/**
 * A bare 1d10, for a figure the rules give no REF (stage 30c).
 *
 * Wsparcie is the case: its printed block carries a Wartość bojowa, an OB, PW,
 * RUCH and BC and no reflexes at all. Adding the combat value would park a
 * C-SWAT trooper at the top of every queue for ever; leaving the row unrolled
 * would hide the reinforcements at the bottom until somebody noticed them.
 */
export function rollFlatInitiative(): number {
  return rollInitiative(0, undefined).result.total;
}

/**
 * Initiative inputs of one participant. A statist without a sheet rolls a bare
 * 1d10 — the GM can always type a value in by hand afterwards.
 */
function initiativeInputsOf(
  row: CombatantRow,
  registry: SheetRegistry,
  sheets: Map<string, string>,
): { modifier: number; tieBreak: number | null; label: string | null } {
  const characterId = row.token?.character?.id;
  const data = characterId ? sheets.get(characterId) : undefined;
  if (data === undefined) return { modifier: 0, tieBreak: null, label: null };
  const initiative = readSheetInitiative({ data }, registry);
  return { modifier: initiative.modifier, tieBreak: initiative.tieBreak, label: initiative.label };
}

/** Sheet payloads of the given participants (character id → data JSON). */
async function loadCombatSheets(
  prisma: PrismaClient,
  rows: CombatantRow[],
): Promise<Map<string, string>> {
  const ids = rows
    .map((row) => row.token?.character?.id)
    .filter((id): id is string => typeof id === 'string');
  if (ids.length === 0) return new Map();
  const characters = await prisma.character.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: { id: true, data: true },
  });
  return new Map(characters.map((c) => [c.id, c.data]));
}

/**
 * Rolls initiative for the given participants and persists the results — the
 * GM's „rzuć wszystkim", which stays off chat on purpose: five cards for five
 * NPCs would bury the conversation.
 */
async function rollFor(deps: RealtimeDeps, targets: CombatantRow[]): Promise<void> {
  const sheets = await loadCombatSheets(deps.ctx.prisma, targets);
  for (const row of targets) {
    const inputs = initiativeInputsOf(row, deps.ctx.cpred, sheets);
    const { result } = rollInitiative(inputs.modifier, undefined);
    await deps.ctx.prisma.combatant.update({
      where: { id: row.id },
      data: { initiative: result.total, tieBreak: inputs.tieBreak },
    });
  }
}

/**
 * „Rozpocznij walkę" (etap 50a, decyzja MG z 10.10): every participant nobody
 * owns — the GM's NPCs, statists and bots — gets their initiative rolled by
 * the server the moment round 1 starts, unless the GM already rolled or typed
 * it. Players keep rolling their own with the cup; a figure the GM forgot to
 * roll for used to sit at the bottom of the queue with „—" and act last.
 */
export async function rollNpcInitiative(deps: RealtimeDeps, combat: CombatRow): Promise<boolean> {
  const targets = combat.combatants.filter(
    (row) => hasFigure(row) && row.initiative === null && combatantOwnerId(row) === null,
  );
  if (targets.length === 0) return false;
  await rollFor(deps, targets);
  await renumberOrder(deps.ctx.prisma, await loadCombatById(deps.ctx.prisma, combat.id));
  return true;
}

/**
 * Re-assigns manual positions after initiative changed: the system's
 * tie-breaker (CP RED: REF) resolves equal totals automatically, and a drag
 * between genuinely tied participants survives, because the previous position
 * is the last criterion.
 */
export async function renumberOrder(prisma: PrismaClient, combat: CombatRow): Promise<void> {
  const ordered = resolveInitiativeOrder(
    combat.combatants.map((combatant) => toCombatantView(combatant, combat)),
  );
  await Promise.all(
    ordered.map((combatant, index) =>
      prisma.combatant.update({ where: { id: combatant.id }, data: { order: index } }),
    ),
  );
}

/**
 * Moves the turn pointer and does the turn's housekeeping (stage 14b).
 *
 * `startTurn` is what makes „a turn began" real: the participant who is up
 * gets a fresh budget from the game system, so their Move Action and Action
 * are back — and everybody's one-shot pass from the GM expires, because
 * „przepuść" means *this* action, not a standing permission.
 *
 * A new round also wipes every „Wstrzymanie Akcji" nobody fired: RAW keeps a
 * held Action inside the Round it was declared in, and a declaration that
 * outlived its round would let a player act twice in the next one. (`stepTurn`
 * fires every one still waiting before the round wraps, so in practice only a
 * pointer the GM moves by hand gets here with one.) Any move of the pointer
 * also ends a fired hold's detour — there is nothing left to come back to.
 *
 * Stepping *back* deliberately leaves budgets alone — the GM is correcting the
 * pointer, not replaying the turn. „Zwróć turę" is the button for that.
 */
export async function applyTurnPointer(
  deps: RealtimeDeps,
  combat: CombatRow,
  pointer: TurnPointer,
  startTurn: boolean,
): Promise<void> {
  await writeTurnPointer(deps, combat, pointer, startTurn);
  // Etap 72e: widok aut pościgu (plan autopilota MG, Nitro) zależy od tury.
  if (pointer.activeCombatantId !== combat.activeCombatantId || pointer.round !== combat.round) {
    await refreshChaseOnTurn(deps, combat.sceneId);
  }
}

async function writeTurnPointer(
  deps: RealtimeDeps,
  combat: CombatRow,
  pointer: TurnPointer,
  startTurn: boolean,
): Promise<void> {
  const prisma = deps.ctx.prisma;
  await prisma.combat.update({
    where: { id: combat.id },
    data: {
      round: pointer.round,
      activeCombatantId: pointer.activeCombatantId,
      resumeCombatantId: null,
      resumeRound: null,
    },
  });
  if (pointer.round !== combat.round) {
    await prisma.combatant.updateMany({
      where: { combatId: combat.id, held: true },
      data: CLEARED_HOLD,
    });
    await emitRunsOnRoundChange(deps, combat.sceneId);
    // Gorące ślady stygną o stopień (etap 75c).
    await refreshHeatOnRoundChange(deps, combat.sceneId);
  }
  if (!startTurn) return;
  await prisma.combatant.updateMany({
    where: { combatId: combat.id, actionBypass: true },
    data: { actionBypass: false },
  });
  if (pointer.activeCombatantId === null) return;
  // The fresh budget carries the distance this participant may cover, read off
  // their sheet at the moment their turn begins (stage 14c) — and whatever the
  // previous turn left them owing (stage 14e: a spine injury takes the Action
  // of a turn that had not begun when the wound landed). The debt is spent
  // here, so it can never be paid twice.
  const starting = combat.combatants.find((row) => row.id === pointer.activeCombatantId);
  const move = starting ? await moveBudgetForCombatant(deps, starting) : null;
  // What the system says the turn owes on opening (CP RED: a Death Save) rides
  // in with the carry — both are debts the core hands over without reading.
  const opening = starting ? await turnOpeningForCombatant(deps, starting, pointer.round) : null;
  const owed = starting ? readTurnCarry(starting.nextTurnState) : null;
  const carry = owed || opening ? { ...owed, ...opening } : null;
  await prisma.combatant.update({
    where: { id: pointer.activeCombatantId },
    // A participant who held an Action into somebody else's turn keeps it: the
    // reservation is cleared when it fires, not when their own turn comes back.
    data: {
      turnState: freshTurnState(move, carry),
      nextTurnState: null,
      ...CLEARED_HOLD,
    },
  });
}

/**
 * Where the queue goes once the turn being played ends (19.10.2026). Normally
 * the next seat; while a fired held Action is running, the turn it stepped in
 * front of — counting on from the holder's own seat would hand everybody
 * between that seat and the moment the hold fired a second turn.
 */
export function upcomingTurn(combat: CombatRow): TurnPointer {
  const view = toCombatView(combat);
  if (combat.resumeCombatantId !== null && combat.resumeRound !== null) {
    return turnFrom(view, combat.resumeCombatantId, combat.resumeRound);
  }
  return nextTurn(view);
}

/**
 * The held Action that is due before the turn moves on (stage 14b).
 *
 * Holding works like lowering one's own initiative for this round (19.10.2026,
 * decyzja MG), and three things end the wait, none of them needing the GM:
 *
 *  - „Działam teraz" (`heldReady`) — the holder goes in right after the turn
 *    being played, whatever they declared;
 *  - a value in the initiative queue — the count descends through it on its
 *    way to the next participant;
 *  - the end of the round — a held Action nobody fired is still owed, so it
 *    goes last rather than expiring unplayed.
 *
 * Ready ones go first; then the highest declared value.
 */
export function dueHold(combat: CombatRow, pointer: TurnPointer): CombatantRow | null {
  const wrapping = pointer.round !== combat.round;
  const nextInitiative =
    combat.combatants.find((row) => row.id === pointer.activeCombatantId)?.initiative ?? null;
  const reached = (row: CombatantRow) =>
    row.heldInitiative !== null && (nextInitiative === null || row.heldInitiative > nextInitiative);
  const due = combat.combatants.filter(
    (row) =>
      row.held &&
      // Up next anyway, unless „next" is already the next round's turn — the
      // top of the queue holding into the end of the round is still owed it.
      (wrapping || row.id !== pointer.activeCombatantId) &&
      (row.heldReady || wrapping || reached(row)),
  );
  if (due.length === 0) return null;
  const rank = (row: CombatantRow) =>
    row.heldReady ? Number.POSITIVE_INFINITY : (row.heldInitiative ?? Number.NEGATIVE_INFINITY);
  return due.reduce((best, row) => (rank(row) > rank(best) ? row : best));
}

/**
 * Hands the turn to a participant whose held Action just came up, and notes
 * where the queue picks up after them (`resume`, the turn they step in front
 * of). Their budget is deliberately *not* refreshed — the reserved Action is
 * the one they saved during their own turn, and a fresh turn would be a second.
 *
 * Their initiative is left alone too (19.10.2026, decyzja MG): the hold lowers
 * it for this round only, and next round they act from their own seat again.
 */
export async function fireHeldAction(
  prisma: PrismaClient,
  combat: CombatRow,
  row: CombatantRow,
  resume: TurnPointer,
): Promise<void> {
  await prisma.combatant.update({ where: { id: row.id }, data: CLEARED_HOLD });
  await prisma.combat.update({
    where: { id: combat.id },
    data: {
      activeCombatantId: row.id,
      resumeCombatantId: resume.activeCombatantId,
      resumeRound: resume.activeCombatantId === null ? null : resume.round,
    },
  });
}

/* ------------------------------------------------------------------ *
 * Turn budget (stage 14b)
 * ------------------------------------------------------------------ */

/**
 * What this participant's turn owes the moment it opens, read from the sheet
 * they are bound to (17.10.2026) — null for a statist with none, and for a
 * sheet that owes nothing.
 */
export async function turnOpeningForCombatant(
  deps: RealtimeDeps,
  row: CombatantRow,
  round: number,
): Promise<SheetTurnCarry | null> {
  const characterId = row.token?.character?.id;
  if (!characterId || !row.token) return null;
  const character = await deps.ctx.prisma.character.findUnique({
    where: { id: characterId },
    select: { data: true },
  });
  if (!character) return null;
  return sheetTurnOpening(character, deps.ctx.cpred, {
    statuses: readTokenStatuses(row.token.statuses),
    turnEffects: row.turnEffects,
    round,
  });
}

export const combatStartEvent = defineEvent<CombatStartPayload, CombatView>({
  name: 'combat:start',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const sceneId = payload?.sceneId ?? socket.data.viewedSceneId;
    const scene = await requireCampaignScene(deps.ctx.prisma, campaignId, sceneId);
    const tokenIds = requireIdList(payload?.tokenIds);
    if (tokenIds.length > MAX_COMBATANTS) throw new RealtimeError('TOO_MANY_COMBATANTS');

    const tokens = await deps.ctx.prisma.token.findMany({
      where: { id: { in: tokenIds }, sceneId: scene.id },
    });
    if (tokens.length !== tokenIds.length) throw new RealtimeError('TOKEN_NOT_FOUND');
    // Pojemnik (46b) nie ma inicjatywy — „wszystkie figury na scenie” MG
    // zaznacza razem ze skrzyniami, więc tu się je po cichu pomija.
    const containers = await containerTokenIds(deps.ctx.prisma, tokens);
    // Załoga auta poza pościgiem (66c: rezerwa ze wzorca, auto, które odpadło)
    // czeka na „Przywróć do pościgu” — potem MG dokłada ją „Dołącz do walki”.
    const offstage = await offstageVehicleIds(deps.ctx.prisma, scene.id);
    const parked = new Set(
      tokens
        .filter((token) => token.sceneVehicleId !== null && offstage.has(token.sceneVehicleId))
        .map((token) => token.id),
    );
    const fighters = tokenIds.filter((id) => !containers.has(id) && !parked.has(id));

    // Starting a fight replaces whatever was running on that scene.
    await deps.ctx.prisma.combat.deleteMany({ where: { sceneId: scene.id } });
    // Gorące ślady termowizji (etap 75c) liczyły rundy poprzedniej walki.
    await clearSceneHeatAndEmit(deps, campaignId, scene);
    // Księga węzłów Sieci liczy rundy tej walki, a nowa zaczyna od rundy 1 (70c).
    await resetNetLedgersOnScene(deps, scene.id);
    // Pytania planu rund z poprzedniej walki gasną (72f3), plan zaczyna od nowa.
    await cancelChasePlanCards(deps, campaignId, scene.id);
    // Prędkość aut pościgu (etap 72) żyje tylko w walce — poza nią to zapowiedź startowej.
    await resetChaseCombat(deps.ctx.prisma, scene.id);
    if (scene.kind === 'chase') await emitSceneView(deps, campaignId, scene.id);
    const combat = await deps.ctx.prisma.combat.create({
      data: {
        sceneId: scene.id,
        combatants: {
          create: fighters.map((tokenId, index) => ({ tokenId, order: index })),
        },
      },
    });
    return emitReloadedFor(deps, campaignId, scene, combat.id, user);
  },
});

export const combatAddEvent = defineEvent<CombatAddPayload, CombatView>({
  name: 'combat:add',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const tokenIds = requireIdList(payload?.tokenIds);
    const { combat, scene } = await requireSceneOfTokens(deps.ctx.prisma, campaignId, tokenIds);

    if (!combat) {
      // Etap 50a (wzór Foundry): pierwsze „Do starcia” zakłada starcie „Przed
      // walką” (runda 0) — i figury graczy są w nim od razu (decyzja MG z
      // 10.10), bo to NPC-ów MG zapominał, a drużyna walczy zawsze.
      const createdId = await foundEncounter(deps.ctx.prisma, scene.id, tokenIds);
      return emitReloadedFor(deps, campaignId, scene, createdId, user);
    }

    const containers = await containerTokenIds(
      deps.ctx.prisma,
      await deps.ctx.prisma.token.findMany({
        where: { id: { in: tokenIds } },
        select: { id: true, characterId: true },
      }),
    );

    const known = new Set(combat.combatants.map((c) => c.tokenId));
    const fresh = tokenIds.filter((id) => !known.has(id) && !containers.has(id));
    if (combat.combatants.length + fresh.length > MAX_COMBATANTS) {
      throw new RealtimeError('TOO_MANY_COMBATANTS');
    }
    // Reinforcements start at the bottom until they roll — their initiative
    // then slots them into the running order (RAW: they act on their own roll).
    let order = combat.combatants.length;
    for (const tokenId of fresh) {
      await deps.ctx.prisma.combatant.create({
        data: { combatId: combat.id, tokenId, order: order++ },
      });
    }
    // Etap 56: NPC dołożony w trwającej walce dostaje inicjatywę od serwera.
    await rollJoinedInitiative(deps, combat.id, fresh);
    return emitReloadedFor(deps, campaignId, scene, combat.id, user);
  },
});

export const combatRollAllEvent = defineEvent<CombatRollAllPayload, CombatView>({
  name: 'combat:roll-all',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const sceneId = socket.data.viewedSceneId;
    const scene = await requireCampaignScene(deps.ctx.prisma, campaignId, sceneId);
    const combat = await loadCombat(deps.ctx.prisma, scene.id);
    if (!combat) throw new RealtimeError('COMBAT_NOT_FOUND');

    const rerollAll = payload?.rerollAll === true;
    // A Black ICE (stage 26c) is never rolled for: its place in the queue comes
    // from the rule („o jeden punkt wyżej", s. 205), not from a die. A player's
    // figure is not either (22.10.2026, decyzja MG): the player rolls their own
    // with the cup — a silent mass roll took that away from them. The GM can
    // still type the value or reroll a tie.
    const rollable = combat.combatants.filter(
      (row) => hasFigure(row) && combatantOwnerId(row) === null,
    );
    const targets = rerollAll ? rollable : rollable.filter((row) => row.initiative === null);
    await rollFor(deps, targets);
    const reloaded = await loadCombatById(deps.ctx.prisma, combat.id);
    await renumberOrder(deps.ctx.prisma, reloaded);
    return emitReloadedFor(deps, campaignId, scene, combat.id, user);
  },
});

export const combatRerollTieEvent = defineEvent<CombatRerollTiePayload, CombatView>({
  name: 'combat:reroll-tie',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const ids = requireIdList(payload?.combatantIds);
    const { combat, scene } = await requireCombatant(deps.ctx.prisma, campaignId, ids[0]);
    const targets = combat.combatants.filter((row) => ids.includes(row.id));
    if (targets.length !== ids.length) throw new RealtimeError('COMBATANT_NOT_FOUND');

    await rollFor(deps, targets);
    const reloaded = await loadCombatById(deps.ctx.prisma, combat.id);
    await renumberOrder(deps.ctx.prisma, reloaded);
    return emitReloadedFor(deps, campaignId, scene, combat.id, user);
  },
});

/**
 * Inicjatywa rzucona albo wpisana figurze, która **właśnie gra swoją turę**
 * (21.11.2026, rozegranie „Reklamacji”): gracz, którego tura przyszła bez
 * inicjatywy (MG ruszył walkę przed kubkiem), rzuca ją w tej turze i siada
 * wyżej w kolejce. `nextTurn` liczyłby potem od nowego miejsca i oddał turę
 * komuś, kto w tej rundzie już grał. Kolejka zapamiętuje więc przed zapisem,
 * dokąd i tak szła (`resume`, jak `lateRoundOneTurn` i Wstrzymana Akcja).
 */
async function keepQueueForActiveSeat(
  prisma: PrismaClient,
  combat: CombatRow,
  combatantId: string,
): Promise<void> {
  if (combat.round < 1 || combat.activeCombatantId !== combatantId) return;
  if (combat.resumeCombatantId !== null) return;
  const pointer = nextTurn(toCombatView(combat));
  if (pointer.activeCombatantId === null) return;
  await prisma.combat.update({
    where: { id: combat.id },
    data: { resumeCombatantId: pointer.activeCombatantId, resumeRound: pointer.round },
  });
}

/**
 * One participant rolls their own initiative — the path behind the dice cup,
 * so a player's initiative keeps the physical gesture and lands on chat like
 * any other roll (stage 08: rolls that matter always go through the cup).
 */
export const combatRollEvent = defineEvent<CombatRollPayload, { initiative: number }>({
  name: 'combat:roll',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const { combat, combatant, scene } = await requireCombatant(
      deps.ctx.prisma,
      campaignId,
      payload?.combatantId,
    );
    // A Black ICE takes its place „o jeden punkt wyżej" (s. 205) rather than
    // rolling for it — there is no REF to add and nothing to reroll.
    if (!hasFigure(combatant)) throw new RealtimeError('COMBATANT_HAS_NO_FIGURE');
    if (user.role !== ROLE_GM) {
      // A hidden participant must not even be confirmable by a player.
      if (combatant.token.hidden) throw new RealtimeError('COMBATANT_NOT_FOUND');
      if (combatantOwnerId(combatant) !== user.id) throw new RealtimeError('FORBIDDEN');
      // Initiative is rolled once per fight and the queue holds for every round
      // (s. 168; Foundry hides the player's die once a value is there, too). A
      // second throw would let a player fish for a better slot mid-combat — a
      // reroll is the GM's call („⟳" or clearing the value), never the player's.
      if (combatant.initiative !== null) throw new RealtimeError('INITIATIVE_ALREADY_ROLLED');
    }

    const sheets = await loadCombatSheets(deps.ctx.prisma, [combatant]);
    const inputs = initiativeInputsOf(combatant, deps.ctx.cpred, sheets);
    const gesture = sanitizeGesture(payload?.gesture);
    const { result } = rollInitiative(inputs.modifier, gesture?.entropy);

    const breakdown: RollBreakdownEntry[] = [];
    if (inputs.label !== null) {
      breakdown.push({ label: inputs.label, value: inputs.modifier, kind: 'stat' });
    }
    result.title = 'Inicjatywa';
    result.actor = combatantTableName(combatant);
    if (breakdown.length > 0) result.breakdown = breakdown;
    if (gesture && gesture.strength > 0) result.tossStrength = gesture.strength;
    if (gesture?.toss) result.toss = gesture.toss;

    await keepQueueForActiveSeat(deps.ctx.prisma, combat, combatant.id);
    await deps.ctx.prisma.combatant.update({
      where: { id: combatant.id },
      data: { initiative: result.total, tieBreak: inputs.tieBreak },
    });

    const stored = await deps.ctx.prisma.chatMessage.create({
      data: {
        campaignId,
        authorId: user.id,
        kind: 'roll',
        text: 'Inicjatywa',
        payload: JSON.stringify(result),
        figure: await chatFigure(deps, { tokenId: combatant.tokenId }),
        sceneId: scene.id,
      },
      include: INCLUDE_CHAT_NAMES,
    });
    const view: ChatMessageView = toChatMessageView(stored);
    await deliverRollMessage(deps, campaignId, user.id, view);

    const reloaded = await loadCombatById(deps.ctx.prisma, combat.id);
    await renumberOrder(deps.ctx.prisma, reloaded);
    await emitReloaded(deps, campaignId, scene, combat.id);
    return { initiative: result.total };
  },
});

export const combatSetInitiativeEvent = defineEvent<CombatInitiativePayload, CombatView>({
  name: 'combat:set-initiative',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const { combat, combatant, scene } = await requireCombatant(
      deps.ctx.prisma,
      campaignId,
      payload?.combatantId,
    );
    const value = payload?.initiative;
    if (value !== null) {
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        throw new RealtimeError('BAD_REQUEST');
      }
      if (value < COMBAT_INITIATIVE_MIN || value > COMBAT_INITIATIVE_MAX) {
        throw new RealtimeError('BAD_REQUEST');
      }
    }
    await keepQueueForActiveSeat(deps.ctx.prisma, combat, combatant.id);
    await deps.ctx.prisma.combatant.update({
      where: { id: combatant.id },
      data: { initiative: value },
    });
    // A typed-in value slots the participant into the order the same way a
    // rolled one does (REF resolving equal totals).
    await renumberOrder(deps.ctx.prisma, await loadCombatById(deps.ctx.prisma, combat.id));
    return emitReloadedFor(deps, campaignId, scene, combat.id, user);
  },
});

export const combatOrderEvent = defineEvent<CombatOrderPayload, CombatView>({
  name: 'combat:order',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const ids = requireIdList(payload?.combatantIds);
    const { combat, scene } = await requireCombatant(deps.ctx.prisma, campaignId, ids[0]);
    // The drag must arrive as a permutation of exactly this fight's roster.
    const known = new Set(combat.combatants.map((c) => c.id));
    if (ids.length !== known.size || ids.some((id) => !known.has(id))) {
      throw new RealtimeError('BAD_REQUEST');
    }
    await Promise.all(
      ids.map((id, index) =>
        deps.ctx.prisma.combatant.update({ where: { id }, data: { order: index } }),
      ),
    );
    return emitReloadedFor(deps, campaignId, scene, combat.id, user);
  },
});

/**
 * `combat:next`, `combat:previous`, `combat:remove` and `combat:end` all live
 * in `combat-actions.ts`, not here.
 *
 * Every one of them now has consequences on the *map* — a Hold that ends has to
 * take the „Pochwycony" sticker off the token (stage 14d), and a turn that ends
 * burns whoever is on fire (stage 14e) — and the token layer already imports
 * this module, so the tracker cannot import it back. What stays here is the
 * pointer arithmetic itself (`applyTurnPointer`, `dueHold`, `fireHeldAction`),
 * which the events above call.
 */
