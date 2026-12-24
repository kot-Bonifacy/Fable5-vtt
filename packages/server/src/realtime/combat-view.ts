import type {
  CombatantView,
  CombatAttackSighting,
  CombatNetSighting,
  CombatSightingView,
  CombatUpdateBroadcast,
  CombatView,
  GrappleView,
  SessionUser,
} from '@vtt/shared';
import { filterCombatForPlayer, parseBotData, ROLE_GM, sortCombatants } from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { Scene } from '../generated/prisma/client.js';
import type { SheetTurnCarry } from '../sheets.js';
import { readSheetCarry, reinforcementsOf, sheetOutOfFight, turnBudgetOf } from '../sheets.js';
import type { CombatantRow, CombatRow } from './combat-rows.js';
import {
  combatantName,
  combatantOwnerId,
  findGrapple,
  loadCombat,
  readTokenStatuses,
  loadCombatById,
} from './combat-rows.js';
import { deferView } from './presentation.js';
import type { RealtimeDeps } from './registry.js';
import { campaignRoom, gmRoom, sceneRoom } from './state.js';

/**
 * Kolejka walki w oczach widza i jej rozesłanie (etap 92k). Liść: figury
 * odświeżają kolejkę po ukryciu i usunięciu, nie wciągając całej walki.
 */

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
export function readTurnCarry(raw: string | null): SheetTurnCarry | null {
  return readSheetCarry(raw);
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
export function emitCombat(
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
