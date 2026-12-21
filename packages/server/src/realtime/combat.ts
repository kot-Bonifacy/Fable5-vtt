import { chatFigure } from './chat-figure.js';
import { drivingMoveBudget } from './chase-budget.js';
import { deferView } from './presentation.js';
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
  CombatAttackSighting,
  CombatNetSighting,
  CombatSightingView,
  CombatStartPayload,
  CombatUpdateBroadcast,
  CombatView,
  CombatantView,
  GrappleView,
  RollBreakdownEntry,
  RollFormula,
  RollResult,
  SessionUser,
  TurnPointer,
} from '@vtt/shared';
import {
  COMBAT_INITIATIVE_MAX,
  COMBAT_INITIATIVE_MIN,
  MAX_COMBATANTS,
  ROLE_GM,
  filterCombatForPlayer,
  nextTurn,
  parseBotData,
  resolveInitiativeOrder,
  rollFormula,
  sortCombatants,
  tokenTableName,
  turnFrom,
} from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { Combat, Combatant, Scene, Token } from '../generated/prisma/client.js';
import {
  applyMoveBudget,
  freshTurnState,
  readSheetCarry,
  sheetActionBlock,
  sheetOutOfFight,
  readSheetInitiative,
  readSheetMoveBudget,
  sheetSlowedMoveModifier,
  sheetTurnOpening,
  spendTurnState,
  spendUsesAction,
  reinforcementsOf,
  turnDistanceRefusal,
  turnProblemMessage,
  turnSpendTookExtra,
  turnBudgetOf,
  type SheetMoveBudget,
  type SheetRegistry,
  type SheetTurnCarry,
  type SheetTurnProblem,
  type SheetTurnSpend,
} from '../sheets.js';
import { createMixedRng } from './dice-rng.js';
import {
  OverspendAsk,
  RealtimeError,
  asksBeforeOverspend,
  defineEvent,
  type RealtimeDeps,
} from './registry.js';
import { containerTokenIds } from './containers.js';
import { offstageVehicleIds, resetChaseCombat } from './chase-offstage.js';
import { cancelChasePlanCards } from './chase-plan.js';
import { refreshChaseOnTurn } from './chase-crew.js';
import { campaignRoom, gmRoom, sceneRoom } from './state.js';
import { emitSceneView, requireCampaignScene } from './scenes.js';
import { INCLUDE_CHAT_NAMES, deliverRollMessage, toChatMessageView } from './chat-io.js';
import { sanitizeGesture } from './chat.js';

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
 * A combatant row together with everything needed to render and roll it.
 *
 * `token` is nullable since stage 26c: a Black ICE „zajmuje pierwsze miejsce
 * w Kolejce Inicjatywy" (s. 205) without ever standing anywhere on the map. It
 * is the only bodiless participant so far, and every rule that reaches for a
 * figure — moving, being shot at, catching fire, being held — simply skips a
 * row that has none. `combatantName` is what the tracker paints instead.
 */
/**
 * The sheet behind a participant's figure. `bots` are the live bot profiles
 * on it — only `COMBAT_INCLUDE` loads them, and only to tell a companion from
 * the GM's NPCs (`party` in the view).
 */
type CombatantCard = { id: string; ownerId: string | null; bots?: { data: string }[] };

export type CombatantRow = Combatant & {
  token: (Token & { character: CombatantCard | null }) | null;
};

/** The same row, narrowed to the participants that have a figure on the map. */
export type FiguredCombatantRow = CombatantRow & {
  tokenId: string;
  token: Token & { character: CombatantCard | null };
};

export function hasFigure(row: CombatantRow): row is FiguredCombatantRow {
  return row.token !== null && row.tokenId !== null;
}

/** „Kraken" — the name of a participant with no token to read it off. */
export function combatantName(row: CombatantRow): string {
  return row.token?.name ?? row.label ?? 'Uczestnik';
}

/**
 * The same participant as a chat card names it — the figure's alias when the GM
 * gave it one (13.09). The tracker keeps `combatantName`: there
 * `filterCombatForPlayer` swaps the name per viewer, and a stored card cannot.
 */
export function combatantTableName(row: CombatantRow): string {
  return row.token ? tokenTableName(row.token, row.token.name) : combatantName(row);
}

export type CombatRow = Combat & { combatants: CombatantRow[] };

const COMBAT_INCLUDE = {
  combatants: {
    include: {
      token: {
        include: {
          character: {
            select: {
              id: true,
              ownerId: true,
              bots: { where: { archived: false }, select: { data: true } },
            },
          },
        },
      },
    },
  },
} as const;

/**
 * Who controls a participant: the token's owner, or the linked sheet's. A
 * bodiless one is the GM's — „LOD-y zawsze kontroluje MG" (s. 205).
 */
export function combatantOwnerId(row: CombatantRow): string | null {
  return row.token?.ownerId ?? row.token?.character?.ownerId ?? null;
}

/**
 * Whether the participant fights for the party — a player's or a companion
 * bot's (the same team as `teamCardsWhere`). Everyone else is the GM's side.
 */
function combatantInParty(row: CombatantRow): boolean {
  if (combatantOwnerId(row) !== null) return true;
  return (row.token?.character?.bots ?? []).some(
    (bot) => parseBotData(bot.data).type === 'companion',
  );
}

/**
 * The debt a participant's next turn starts with (stage 14e). Opaque to the
 * tracker like `turnState` itself: the core stores what the system wrote and
 * hands it straight back when the turn begins.
 */
function readTurnCarry(raw: string | null): SheetTurnCarry | null {
  return readSheetCarry(raw);
}

/** Status ids of a token, forgiving of a column somebody hand-edited. */
export function readTokenStatuses(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ *
 * The Hold (stage 14d). Tracker state, like the initiative queue: it is
 * a statement about participants and it dies with the fight. Stored once
 * — on the Held row, pointing at the Attacker — so „kto kogo" has exactly
 * one place to be wrong.
 * ------------------------------------------------------------------ */

/** Both ends of one Hold, resolved against the roster. */
export interface GrapplePair {
  attacker: CombatantRow;
  defender: CombatantRow;
}

/** The Hold this participant is in, from either end; null when free. */
export function findGrapple(combat: CombatRow, combatant: CombatantRow): GrapplePair | null {
  if (combatant.grappledById) {
    const attacker = combat.combatants.find((row) => row.id === combatant.grappledById);
    // A dangling pointer means the Attacker left the fight; the Hold left with
    // them, and the row is tidied up the next time anything writes to it.
    return attacker ? { attacker, defender: combatant } : null;
  }
  const defender = combat.combatants.find((row) => row.grappledById === combatant.id);
  return defender ? { attacker: combatant, defender } : null;
}

/** What the tracker paints for one participant's Hold. */
function grappleViewFor(combat: CombatRow, combatant: CombatantRow): GrappleView | undefined {
  const pair = findGrapple(combat, combatant);
  if (!pair) return undefined;
  const attacking = pair.attacker.id === combatant.id;
  const other = attacking ? pair.defender : pair.attacker;
  return {
    role: attacking ? 'attacker' : 'defender',
    otherId: other.id,
    otherName: combatantName(other),
    ...(pair.defender.humanShield ? { shield: true } : {}),
    ...(pair.defender.chokeStreak > 0 ? { chokeStreak: pair.defender.chokeStreak } : {}),
  };
}

export function toCombatantView(row: CombatantRow, combat: CombatRow): CombatantView {
  const view: CombatantView = {
    id: row.id,
    tokenId: row.tokenId,
    name: combatantName(row),
    // Carried, not applied: `filterCombatForPlayer` decides who gets which
    // name. A participant with no figure (a Black ICE) has no alias to carry.
    ...(row.token?.publicName !== null && row.token?.publicName !== undefined
      ? { publicName: row.token.publicName }
      : {}),
    imageUrl: row.token?.imageUrl ?? null,
    initiative: row.initiative,
    tieBreak: row.tieBreak,
    order: row.order,
    ownerId: combatantOwnerId(row),
  };
  if (row.token?.hidden) view.hidden = true;
  if (combatantInParty(row)) view.party = true;
  // Read fresh with every load, so the queue skips the dead whichever path put
  // the status on them — and a GM who takes it off gets the row back.
  if (row.token && sheetOutOfFight(readTokenStatuses(row.token.statuses))) view.out = true;
  // The budget is the system's projection (stage 14b) — the tracker only paints
  // it. Absent until the participant's turn has actually begun.
  const budget = turnBudgetOf(row.turnState);
  if (budget) view.turn = row.actionBypass ? { ...budget, bypass: true } : budget;
  if (row.held) {
    view.held = { trigger: row.heldTrigger, initiative: row.heldInitiative };
    if (row.heldReady) view.held.ready = true;
  }
  const grapple = grappleViewFor(combat, row);
  if (grapple) view.grapple = grapple;
  // What their next turn already owes (stage 14e) — a wound that landed on
  // somebody else's turn is invisible until this row says so.
  const carry = readTurnCarry(row.nextTurnState);
  if (carry) {
    const owes = [carry.noAction, carry.noMove].filter((line): line is string => Boolean(line));
    if (owes.length > 0) view.owes = owes;
  }
  return view;
}

/** The GM's full view — sorted, with hidden participants included. */
export function toCombatView(row: CombatRow): CombatView {
  // Who is still on their way (stage 30c). The system reads its own column and
  // hands back rows; the tracker paints them and counts the rounds down.
  const reinforcements = reinforcementsOf(row.systemState);
  const sighting = readCombatSighting(row.sighting);
  return {
    id: row.id,
    sceneId: row.sceneId,
    round: row.round,
    activeCombatantId: row.activeCombatantId,
    combatants: sortCombatants(row.combatants.map((combatant) => toCombatantView(combatant, row))),
    ...(reinforcements.length > 0 ? { reinforcements } : {}),
    ...(sighting ? { sighting } : {}),
  };
}

/** `Combat.sighting` (etap 56) — JSON, który pisze wyłącznie `sighting.ts`. */
export function readCombatSighting(raw: string | null): CombatSightingView | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CombatSightingView>;
    const ids = (value: unknown): string[] =>
      Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
    const net = readNetSighting(parsed.net);
    const attacks = Array.isArray(parsed.attacks)
      ? parsed.attacks.flatMap((raw: unknown): CombatAttackSighting[] => {
          if (!raw || typeof raw !== 'object') return [];
          const entry = raw as Partial<CombatAttackSighting>;
          const targetIds = ids(entry.targetIds);
          if (targetIds.length === 0) return [];
          const attackerId = typeof entry.attackerId === 'string' ? entry.attackerId : null;
          return [{ attackerId, targetIds }];
        })
      : [];
    return {
      spotterIds: ids(parsed.spotterIds),
      foeIds: ids(parsed.foeIds),
      ...(net ? { net } : {}),
      ...(attacks.length > 0 ? { attacks } : {}),
    };
  } catch {
    return null;
  }
}

function readNetSighting(raw: unknown): CombatNetSighting | null {
  if (!raw || typeof raw !== 'object') return null;
  const entry = raw as Partial<CombatNetSighting>;
  return {
    foes: Array.isArray(entry.foes)
      ? entry.foes.filter((name): name is string => typeof name === 'string')
      : [],
    traces: entry.traces === true,
  };
}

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

/**
 * Is this token in a Hold, and is it being used as cover? Read by the attack
 * paths, which need the −2, the two-handed refusal and „Ludzka tarcza nie może
 * unikać" without dragging the whole grapple module in behind them.
 *
 * A token outside a running fight is never in a Hold: the relation only exists
 * inside combat, and ending the fight clears it (`clearGrapplesOfCombat`).
 */
export async function grappleStateForToken(
  prisma: PrismaClient,
  sceneId: string,
  tokenId: string,
): Promise<{ grappled: boolean; humanShield: boolean; shieldOf: CombatantRow | null }> {
  const free = { grappled: false, humanShield: false, shieldOf: null };
  const combat = await loadCombat(prisma, sceneId);
  if (!combat) return free;
  const combatant = combat.combatants.find((row) => row.tokenId === tokenId);
  if (!combatant) return free;
  const pair = findGrapple(combat, combatant);
  if (!pair) return free;
  return {
    grappled: true,
    // Only the Held one is ever the shield; the Attacker is the one behind it.
    humanShield: pair.defender.id === combatant.id && pair.defender.humanShield,
    shieldOf: pair.defender.humanShield && pair.attacker.id === combatant.id ? pair.defender : null,
  };
}

export async function loadCombat(prisma: PrismaClient, sceneId: string): Promise<CombatRow | null> {
  return prisma.combat.findUnique({ where: { sceneId }, include: COMBAT_INCLUDE });
}

export async function loadCombatById(prisma: PrismaClient, combatId: string): Promise<CombatRow> {
  const combat = await prisma.combat.findUnique({
    where: { id: combatId },
    include: COMBAT_INCLUDE,
  });
  if (!combat) throw new RealtimeError('COMBAT_NOT_FOUND');
  return combat;
}

/** Combat of a scene as one viewer sees it — used by `state:sync`. */
export async function fetchCombatFor(
  prisma: PrismaClient,
  sceneId: string,
  user: SessionUser,
): Promise<CombatView | null> {
  const row = await loadCombat(prisma, sceneId);
  if (!row) return null;
  const view = toCombatView(row);
  return user.role === ROLE_GM ? view : filterCombatForPlayer(view);
}

/**
 * Emits the current combat of a scene.
 *
 * Same shape as token emissions (stage 05): the active scene gets a sequenced
 * campaign-wide broadcast carrying the player-safe view, followed by the full
 * view targeted at the GM room (no seq — targeted emissions must not create
 * gaps). A non-active scene only reaches its viewers, i.e. a GM previewing it.
 */
function emitCombat(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  combat: CombatView | null,
): void {
  if (deferView(deps, (ready) => emitCombat(ready, campaignId, scene, combat))) return;
  const full: CombatUpdateBroadcast = { sceneId: scene.id, combat };
  if (!scene.active) {
    deps.io.to(sceneRoom(scene.id)).emit('combat:update', full);
    return;
  }
  const room = campaignRoom(campaignId);
  const publicPayload: CombatUpdateBroadcast = {
    seq: deps.seqs.next(room),
    sceneId: scene.id,
    combat: combat ? filterCombatForPlayer(combat) : null,
  };
  deps.io.to(room).emit('combat:update', publicPayload);
  deps.io.to(gmRoom(campaignId)).emit('combat:update', full);
}

/**
 * Reloads and re-emits the combat of a scene. Called by the token layer after
 * a change that alters the tracker: a hidden token has to vanish from the
 * players' tracker as well as from their map, a renamed one has to update its
 * row, and a deleted one is cascaded out of the fight by the database.
 */
export async function emitCombatOfScene(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
): Promise<void> {
  const row = await loadCombat(deps.ctx.prisma, scene.id);
  emitCombat(deps, campaignId, scene, row ? toCombatView(row) : null);
}

export function requireCampaignId(socketData: { campaign: { id: string } | null }): string {
  if (!socketData.campaign) throw new RealtimeError('NO_CAMPAIGN');
  return socketData.campaign.id;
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

/** What a combatant row looks like with no „Wstrzymanie Akcji" on it. */
export const CLEARED_HOLD = {
  held: false,
  heldTrigger: null,
  heldInitiative: null,
  heldReady: false,
} as const;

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

/** Reloads a combat and broadcasts it — each room gets the view it may see. */
export async function emitReloaded(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  combatId: string,
): Promise<void> {
  await emitReloadedFor(deps, campaignId, scene, combatId, null);
}

/**
 * The same broadcast, plus the tracker as `viewer` may see it — the shape an
 * ack carries back. The ack goes to one socket past the room filter, so the
 * GM's full view (hidden participants, a clone's real name) must never ride on
 * a player's answer (#19: „Kończę turę" leaked it).
 */
export async function emitReloadedFor(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  combatId: string,
  viewer: SessionUser,
): Promise<CombatView>;
export async function emitReloadedFor(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  combatId: string,
  viewer: SessionUser | null,
): Promise<CombatView | null>;
export async function emitReloadedFor(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  combatId: string,
  viewer: SessionUser | null,
): Promise<CombatView | null> {
  const row = await loadCombatById(deps.ctx.prisma, combatId);
  const view = toCombatView(row);
  emitCombat(deps, campaignId, scene, view);
  if (!viewer) return null;
  return viewer.role === ROLE_GM ? view : filterCombatForPlayer(view);
}

/* ------------------------------------------------------------------ *
 * Turn budget (stage 14b)
 * ------------------------------------------------------------------ */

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

/** The participant a token is playing in the fight running on its scene. */
export async function findCombatantForToken(
  prisma: PrismaClient,
  sceneId: string,
  tokenId: string,
): Promise<{ combat: CombatRow; combatant: CombatantRow } | null> {
  const combat = await loadCombat(prisma, sceneId);
  // Before round 1 the GM is still setting the fight up: there is no turn to
  // be outside of, so nothing is enforced yet.
  if (!combat || combat.round < 1) return null;
  const combatant = combat.combatants.find((row) => row.tokenId === tokenId);
  return combatant ? { combat, combatant } : null;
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
