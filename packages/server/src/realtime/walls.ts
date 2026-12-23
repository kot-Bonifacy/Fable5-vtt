import type {
  OpeningTogglePayload,
  SessionUser,
  WallClearPayload,
  WallCreatePayload,
  WallDeletePayload,
  WallSyncBroadcast,
  WallUpdatePayload,
  WallView,
} from '@vtt/shared';
import {
  ROLE_GM,
  WALL_MAX_PER_SCENE,
  isBarrier,
  isOpening,
  isWallKind,
  sanitizeWallArmor,
  sanitizeConcealPenalty,
  sanitizeWallChain,
  sanitizeWallSegment,
  netSceneWallDeviceId,
} from '@vtt/shared';
import type { Scene, Wall } from '../generated/prisma/client.js';
import { keyHolderAtOpening } from './opening-locks.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { rememberDeletion, scalarRow } from './undo-buffer.js';
import { requireCampaignScene } from './scenes.js';
import { gmRoom } from './state.js';
import { emitSceneTokensToPlayers } from './tokens/emit.js';
import { emitBlockersToPlayers } from './blockers.js';
import { fetchSceneWalls, toWallView } from './walls-io.js';
import { adoptSceneDeviceLive, releaseSceneDevice } from './net-scene.js';
import {
  emitVisionToPlayers,
  isWallInReach,
  loadVisionContext,
  playerOpeningView,
  usesDynamicVision,
  type SceneVisionContext,
  visibleOpeningsFor,
  viewerSightFor,
} from './vision.js';

/**
 * Wall, door and window events (stage 18a) — core VTT, no game system involved.
 *
 * The geometry lives in `@vtt/shared` (`walls.ts`, `vision.ts`); this module
 * stores it, guards who may edit it and — the part that matters — makes sure it
 * never reaches a player socket.
 *
 * Every mutation here ends the same way: push the walls to the GM, then push
 * each player the *result* — a fresh field of view and a fresh token list.
 * Doing both from one place is what keeps the map and the data in step. A door
 * that opened without a token push would show a player a lit room with nobody
 * in it; a token push without the vision would do the reverse.
 */

/** The wall list goes to the GM room and nowhere else. */
async function emitWallsToGm(deps: RealtimeDeps, campaignId: string, sceneId: string) {
  const walls = await fetchSceneWalls(deps.ctx.prisma, sceneId);
  deps.io.to(gmRoom(campaignId)).emit('wall:sync', { sceneId, walls } satisfies WallSyncBroadcast);
}

/**
 * The full round trip of a wall change: the GM gets the new geometry, every
 * player gets what that geometry now lets them see.
 */
export async function afterWallChange(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
): Promise<void> {
  await emitWallsToGm(deps, campaignId, scene.id);
  if (!usesDynamicVision(scene)) {
    // Non-dynamic route blockers are independent of the figure mask (42c).
    await emitBlockersToPlayers(deps, campaignId, scene);
  }
  await emitVisionToPlayers(deps, campaignId, scene);
  await emitSceneTokensToPlayers(deps, campaignId, scene);
}

function requireCampaignId(socketData: { campaign: { id: string } | null }): string {
  if (!socketData.campaign) throw new RealtimeError('NO_CAMPAIGN');
  return socketData.campaign.id;
}

export const wallCreateEvent = defineEvent<WallCreatePayload, WallView[]>({
  name: 'wall:create',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const scene = await requireCampaignScene(deps.ctx.prisma, campaignId, payload?.sceneId);
    const segments = sanitizeWallChain(payload?.points);
    if (!segments) throw new RealtimeError('BAD_REQUEST');
    const kind = isWallKind(payload?.kind) ? payload.kind : 'wall';
    // The player flag belongs to openings; on a plain wall it would be a promise
    // the UI never keeps.
    const playerToggle = isOpening({ kind }) && payload?.playerToggle === true;
    // A barrier's armour (stage 42b). A malformed number is refused whatever the
    // kind; a good one on anything but a barrier or a gate is simply not kept.
    let armor = 0;
    if (payload.hidesFigures !== undefined && typeof payload.hidesFigures !== 'boolean')
      throw new RealtimeError('BAD_REQUEST');
    const hidesFigures = isBarrier({ kind }) && payload.hidesFigures === true;
    const concealPenalty = sanitizeConcealPenalty(payload.concealPenalty ?? -4);
    if (concealPenalty === null) throw new RealtimeError('BAD_REQUEST');
    if (payload?.armor !== undefined) {
      const sanitized = sanitizeWallArmor(payload.armor);
      if (sanitized === null) throw new RealtimeError('BAD_REQUEST');
      if (isBarrier({ kind })) armor = sanitized;
    }

    const stored = await deps.ctx.prisma.wall.count({ where: { sceneId: scene.id } });
    if (stored + segments.length > WALL_MAX_PER_SCENE) {
      throw new RealtimeError('WALL_LIMIT_REACHED');
    }

    // One drawn chain is one transaction: a half-written wall would leave a
    // gap, and a gap in a wall is a hole light pours through.
    const created = await deps.ctx.prisma.$transaction(
      segments.map((segment) =>
        deps.ctx.prisma.wall.create({
          data: {
            sceneId: scene.id,
            kind,
            playerToggle,
            armor,
            hidesFigures,
            concealPenalty,
            ...segment,
          },
        }),
      ),
    );

    await afterWallChange(deps, campaignId, scene);
    return created.map(toWallView);
  },
});

export const wallUpdateEvent = defineEvent<WallUpdatePayload, WallView>({
  name: 'wall:update',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const wallId = payload?.wallId;
    if (typeof wallId !== 'number' || !Number.isInteger(wallId)) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const row = await deps.ctx.prisma.wall.findUnique({
      where: { id: wallId },
      include: { scene: true },
    });
    if (!row || row.scene.campaignId !== campaignId) throw new RealtimeError('WALL_NOT_FOUND');

    const patch = payload?.patch ?? {};
    const data: Record<string, unknown> = {};
    // Geometria (etap 27l): uchwyt na końcu ściany i przeciągnięcie całego
    // odcinka. Sprawdzana **w całości**, jak prostokąt osłony — segment, który
    // przyjechał w połowie, jest tym samym chybionym gestem, czy przyszedł
    // w jednym polu, czy w czterech.
    if (
      patch.x1 !== undefined ||
      patch.y1 !== undefined ||
      patch.x2 !== undefined ||
      patch.y2 !== undefined
    ) {
      const segment = sanitizeWallSegment({
        x1: patch.x1 ?? row.x1,
        y1: patch.y1 ?? row.y1,
        x2: patch.x2 ?? row.x2,
        y2: patch.y2 ?? row.y2,
      });
      if (!segment) throw new RealtimeError('BAD_REQUEST');
      Object.assign(data, segment);
    }
    if (patch.kind !== undefined) {
      if (!isWallKind(patch.kind)) throw new RealtimeError('BAD_REQUEST');
      data.kind = patch.kind;
      // Retyping an opening into a plain wall takes its player flag and its bolt
      // with it, and closes it: an „open wall" is a state nothing in the UI could
      // explain. Door ↔ window keeps all three — the mechanism is the same one.
      if (!isOpening({ kind: patch.kind })) {
        data.playerToggle = false;
        data.open = false;
        data.locked = false;
        data.lockRule = null;
        // Ściana nie jest urządzeniem Sieci (70d) — urządzenie schodzi niżej.
        data.netControlled = false;
      }
      // Armour belongs to a see-through partition (stage 42b). Barrier ↔ gate
      // keeps it; a fence retyped into masonry or glass loses it.
      if (!isBarrier({ kind: patch.kind })) data.armor = 0;
    }
    const barrierKind = isBarrier({ kind: (patch.kind ?? row.kind) as WallView['kind'] });
    if (patch.hidesFigures !== undefined && typeof patch.hidesFigures !== 'boolean')
      throw new RealtimeError('BAD_REQUEST');
    if (patch.hidesFigures !== undefined || !barrierKind)
      data.hidesFigures = barrierKind && patch.hidesFigures === true;
    if (patch.concealPenalty !== undefined) {
      const penalty = sanitizeConcealPenalty(patch.concealPenalty);
      if (penalty === null) throw new RealtimeError('BAD_REQUEST');
      data.concealPenalty = barrierKind ? penalty : -4;
    }
    if (!barrierKind) data.concealPenalty = -4;
    if (patch.armor !== undefined) {
      const armor = sanitizeWallArmor(patch.armor);
      if (armor === null) throw new RealtimeError('BAD_REQUEST');
      const kind = ((data.kind as string | undefined) ?? row.kind) as WallView['kind'];
      data.armor = isBarrier({ kind }) ? armor : 0;
    }
    if (patch.playerToggle !== undefined) {
      if (typeof patch.playerToggle !== 'boolean') throw new RealtimeError('BAD_REQUEST');
      const kind = ((data.kind as string | undefined) ?? row.kind) as WallView['kind'];
      data.playerToggle = isOpening({ kind }) && patch.playerToggle;
    }
    if (patch.locked !== undefined) {
      if (typeof patch.locked !== 'boolean') throw new RealtimeError('BAD_REQUEST');
      const kind = ((data.kind as string | undefined) ?? row.kind) as WallView['kind'];
      const locked = isOpening({ kind }) && patch.locked;
      data.locked = locked;
      // Bolting a door shuts it. „Open and locked" is a real thing — a door
      // wedged so it cannot be closed — but it is not what a GM means when they
      // click the padlock in the middle of a scene, and the state that click was
      // reaching for would otherwise need a second one.
      if (locked) data.open = false;
    }

    if (patch.netControlled !== undefined) {
      if (typeof patch.netControlled !== 'boolean') throw new RealtimeError('BAD_REQUEST');
      const kind = ((data.kind as string | undefined) ?? row.kind) as WallView['kind'];
      data.netControlled = isOpening({ kind }) && patch.netControlled;
    }

    const updated = await deps.ctx.prisma.wall.update({ where: { id: row.id }, data });
    await afterWallChange(deps, campaignId, row.scene);
    // Etap 70d: drzwi „Sterowane z Sieci” wchodzą do Sieci ze sceny (od razu,
    // gdy na scenie trwa run), a odhaczone — schodzą z niej.
    if (updated.netControlled && !row.netControlled) {
      await adoptSceneDeviceLive(deps, campaignId, row.sceneId);
    } else if (!updated.netControlled && row.netControlled) {
      await releaseSceneDevice(deps, campaignId, netSceneWallDeviceId(row.id));
    }
    return toWallView(updated);
  },
});

export const wallDeleteEvent = defineEvent<WallDeletePayload>({
  name: 'wall:delete',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const wallId = payload?.wallId;
    if (typeof wallId !== 'number' || !Number.isInteger(wallId)) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const row = await deps.ctx.prisma.wall.findUnique({
      where: { id: wallId },
      include: { scene: true },
    });
    if (!row || row.scene.campaignId !== campaignId) throw new RealtimeError('WALL_NOT_FOUND');

    // Odłożone **przed** usunięciem — po `delete` wiersza już nie ma czego
    // zapamiętać, a `Ctrl+Z` ma wstawić dokładnie ten sam segment z tym samym
    // id, zamkiem i flagą „gracze mogą" (etap 27k).
    rememberDeletion({
      campaignId,
      userId: user.id,
      sceneId: row.sceneId,
      kind: 'wall',
      rows: [scalarRow(row)],
    });
    await deps.ctx.prisma.wall.delete({ where: { id: row.id } });
    await afterWallChange(deps, campaignId, row.scene);
    if (row.netControlled) {
      await releaseSceneDevice(deps, campaignId, netSceneWallDeviceId(row.id));
    }
  },
});

export const wallClearEvent = defineEvent<WallClearPayload>({
  name: 'wall:clear',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const scene = await requireCampaignScene(deps.ctx.prisma, campaignId, payload?.sceneId);
    // Kosz odkłada **całą grupę jako jedną pozycję**, więc jedno `Ctrl+Z` cofa
    // cały kosz — to jest to, co zastąpiło okna potwierdzenia (etap 27k).
    const doomed = await deps.ctx.prisma.wall.findMany({ where: { sceneId: scene.id } });
    rememberDeletion({
      campaignId,
      userId: user.id,
      sceneId: scene.id,
      kind: 'wall',
      rows: doomed.map(scalarRow),
    });
    await deps.ctx.prisma.wall.deleteMany({ where: { sceneId: scene.id } });
    await afterWallChange(deps, campaignId, scene);
  },
});

/**
 * Opening and closing a door **or a window** — the interaction that happens most
 * at the table, and the only one a player is allowed to perform on the wall
 * layer. One handler for both, because the guards are identical: what differs
 * between a shut door and a shut window is what they do to sight, not who is
 * allowed to touch them.
 *
 * A player has to clear four conditions, and the order they are checked in is
 * the point of this handler. Each one may only reveal what the previous one has
 * already conceded:
 *
 *  1. the GM flagged it as theirs (`playerToggle`) — else `FORBIDDEN`;
 *  2. they can see it right now — else `WALL_NOT_FOUND`, the same answer an
 *     unseen token gives, because a rejection must not become a way to learn
 *     that a door is there at all;
 *  3. one of their tokens stands within arm's reach — else `OPENING_OUT_OF_REACH`
 *     (stage 18d). Safe to name: they were already told it exists by being shown
 *     it;
 *  4. it is not bolted — else `OPENING_LOCKED`. Last on purpose. „Locked" is the
 *     one fact about a door that is learned by pulling the handle, so a player
 *     halfway across the room must not get it: they would be probing the map for
 *     which doors matter without their character touching anything. Since stage
 *     58c a character at the handle holding its key opens it anyway, and the
 *     refusal is where the client offers to pick the lock (`opening:pick`).
 *
 * What an *open* window then means for movement is the GM's ruling: this VTT has
 * no movement collisions yet, so nothing stops a token crossing a wall in the
 * first place (see POMYSLY.md). The state is here, honest and shared, ready for
 * the day the ruling becomes a rule.
 */
export const openingToggleEvent = defineEvent<OpeningTogglePayload, WallView>({
  name: 'opening:toggle',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const { row, wall } = await requireCampaignOpening(deps, campaignId, payload?.wallId);

    const isGm = user.role === ROLE_GM;
    let unbolt = false;
    if (!isGm) {
      const { context } = await requirePlayerOpening(deps, socket.data, user, row, wall);
      // A key in the pocket of a character at the handle opens the bolt without
      // a Test (stage 58c, the container's rule) — and only then is „locked"
      // never said: the character turned the key rather than found it shut.
      if (wall.locked) {
        if (!(await keyHolderAtOpening(deps, campaignId, user, row.scene, wall, context))) {
          throw new RealtimeError('OPENING_LOCKED');
        }
        unbolt = true;
      }
    }

    const open = unbolt || (typeof payload?.open === 'boolean' ? payload.open : !wall.open);
    const updated = await deps.ctx.prisma.wall.update({
      where: { id: row.id },
      data: unbolt ? { open, locked: false } : { open },
    });
    await afterWallChange(deps, campaignId, row.scene);
    const view = toWallView(updated);
    return isGm ? view : playerOpeningView(view);
  },
});

/** The opening row of this campaign — `WALL_NOT_FOUND` / `NOT_AN_OPENING` otherwise. */
export async function requireCampaignOpening(
  deps: RealtimeDeps,
  campaignId: string,
  wallId: unknown,
): Promise<{ row: Wall & { scene: Scene }; wall: WallView }> {
  if (typeof wallId !== 'number' || !Number.isInteger(wallId)) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const row = await deps.ctx.prisma.wall.findUnique({
    where: { id: wallId },
    include: { scene: true },
  });
  if (!row || row.scene.campaignId !== campaignId) throw new RealtimeError('WALL_NOT_FOUND');
  const wall = toWallView(row);
  if (!isOpening(wall)) throw new RealtimeError('NOT_AN_OPENING');
  return { row, wall };
}

/**
 * Conditions 1–3 of `opening:toggle`, in that order — shared with picking the
 * lock (`opening:pick`, stage 58c), which must not become a second way to learn
 * that a door is there or that it is bolted.
 */
export async function requirePlayerOpening(
  deps: RealtimeDeps,
  socketData: { viewedSceneId?: string | null },
  user: SessionUser,
  row: Wall & { scene: Scene },
  wall: WallView,
): Promise<{ context: SceneVisionContext }> {
  if (socketData.viewedSceneId !== row.sceneId) throw new RealtimeError('SCENE_NOT_VIEWED');
  if (!wall.playerToggle) throw new RealtimeError('FORBIDDEN');
  const context = await loadVisionContext(deps.ctx.prisma, row.scene);
  // The whole sight rather than just the origins: on a dark scene an opening
  // has to be lit to be worked, and the guard must agree with the list the
  // player was sent — or the handle they can see would refuse them.
  const sight = await viewerSightFor(deps.ctx.prisma, row.scene, user.id, context);
  const visible = visibleOpeningsFor(context, sight.sources, sight.ownLighting).some(
    (opening) => opening.id === wall.id,
  );
  if (!visible) throw new RealtimeError('WALL_NOT_FOUND');
  if (!isWallInReach(context, sight.sources, wall)) {
    throw new RealtimeError('OPENING_OUT_OF_REACH');
  }
  return { context };
}
