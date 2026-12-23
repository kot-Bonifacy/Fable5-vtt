import type { SessionUser, TokenMoveBroadcast, TokenSyncBroadcast } from '@vtt/shared';
import { ROLE_GM, figureBarriers, isTokenInFog } from '@vtt/shared';
import type { Scene, Token } from '../../generated/prisma/client.js';
import { fetchFogState } from '../fog-io.js';
import { operatorIdsOf } from '../net-control.js';
import type { RealtimeDeps } from '../registry.js';
import { campaignRoom, emitToCampaignUser, gmRoom, sceneRoom } from '../state.js';
import { emitDragThermalFrames } from '../thermal.js';
import {
  concealedFrom,
  concealmentFor,
  controllerIds,
  fetchSceneTokensFor,
  sharesVision,
  toGridScene,
} from '../token-rows.js';
import {
  emitDragVision,
  emitVisionToPlayers,
  loadVisionContext,
  usesDynamicVision,
} from '../vision.js';
import { emitSceneTokensToPlayers, loadLinkedSheet } from './emit.js';

/**
 * Jedna klatka ruchu i komu się należy (etap 92k).
 */

/**
 * A move on a scene where walls decide visibility (stage 18a).
 *
 * There is no room that could carry this: two players standing on opposite
 * sides of a door have different answers to „does that token exist?", so each
 * socket is asked separately. The GM and whoever controls the token always get
 * the frame; anybody else gets it only while the token is inside their own
 * field of view — which is why an intermediate frame costs a raycast per
 * watching player, and why the drop is what reconciles everyone.
 *
 * The mover also gets their *own* view back, throttled, so the darkness travels
 * with the token instead of snapping into place when they let go.
 */
async function emitDynamicMove(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  token: Token,
  move: Omit<TokenMoveBroadcast, 'seq'>,
  position: { x: number; y: number },
  final: boolean,
): Promise<void> {
  const linked = await loadLinkedSheet(deps, token);
  // Etap 70c: netrunner prowadzący przejętego drona dostaje każdą klatkę jak
  // właściciel — figura jedzie jego ręką, choć `ownerId` się nie zmienia.
  const controllers = new Set([
    ...controllerIds(token, linked),
    ...(await operatorIdsOf(deps.ctx.prisma, campaignId, token.id)),
  ]);
  // Czyj wzrok ten ruch zmienia: „oczy drużyny" (etap 45) patrzą za wszystkich
  // graczy, więc ich krok przelicza widok całej drużyny, nie tylko prowadzącego.
  const party = sharesVision(token, linked, scene);
  const sightOwners = new Set(controllers);
  deps.io.to(gmRoom(campaignId)).emit('token:move', move);

  const context = await loadVisionContext(deps.ctx.prisma, scene);
  // Urządzenie przejęte w Sieci (20.10, 70c): jego ruch zmienia to, co widzi netrunner.
  for (const eye of context.borrowed) {
    if (eye.token.id === token.id) for (const viewer of eye.viewers) sightOwners.add(viewer);
  }
  const moved = { ...token, x: position.x, y: position.y };
  const hasFigureBarriers = figureBarriers(context.walls).length > 0;
  const sockets = await deps.io.in(campaignRoom(campaignId)).fetchSockets();
  for (const member of sockets) {
    const data = member.data as { user: SessionUser; viewedSceneId: string | null };
    if (data.user.role === ROLE_GM || data.viewedSceneId !== scene.id) continue;
    if (party) sightOwners.add(data.user.id);
    if (!final && hasFigureBarriers) {
      member.emit('token:sync', {
        sceneId: scene.id,
        tokens: await fetchSceneTokensFor(
          deps.ctx.prisma,
          deps.ctx.cpred,
          scene,
          data.user,
          context,
          { tokenId: token.id, ...position },
        ),
      } satisfies TokenSyncBroadcast);
    }
    if (controllers.has(data.user.id)) {
      member.emit('token:move', move);
      continue;
    }
    // The watcher's own sight, cast from where *their* tokens are — including
    // the light they are carrying, which is why the token being dragged is
    // handed in: its torch has to have moved with it.
    const concealment = await concealmentFor(deps.ctx.prisma, scene, data.user, context, {
      tokenId: token.id,
      x: position.x,
      y: position.y,
    });
    if (!concealedFrom(moved, scene, concealment, linked, data.user.id)) {
      member.emit('token:move', move);
    }
  }

  if (final) {
    // The drop is the moment everything is re-derived from the database: who
    // may see which token, and what the mover's own tokens now light up.
    await emitSceneTokensToPlayers(deps, campaignId, scene);
    await emitVisionToPlayers(deps, campaignId, scene, { onlyUserIds: sightOwners });
    return;
  }
  for (const userId of sightOwners) {
    await emitDragVision(
      deps,
      campaignId,
      scene,
      userId,
      { tokenId: token.id, x: position.x, y: position.y },
      false,
    );
  }
  // Termowizja w marszu (etap 75b) — plama sunie w mroku, sygnatury idą za
  // figurą posiadacza.
  await emitDragThermalFrames(deps.ctx.prisma, sockets, scene, context, {
    tokenId: token.id,
    x: position.x,
    y: position.y,
  });
}

/**
 * Rozsyła jedną klatkę ruchu figury wszystkim, którym się należy — mgła,
 * widzenie dynamiczne, ukrycie. `token` to wiersz sprzed ruchu (granica mgły
 * liczy się z obu pozycji). Poza `performTokenMove` woła ją zatrzymanie
 * marszu z etapu 56: pole zatrzymania musi dojść do stołu jako lądowanie
 * (`final`), bo lista figur nie przesuwa figury, która przed chwilą szła (#47).
 */
export async function emitTokenMoveFrame(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  token: Token,
  move: Omit<TokenMoveBroadcast, 'seq'>,
): Promise<void> {
  const position = { x: move.x, y: move.y };
  const isFinal = move.final;
  // Crossing the fog boundary changes *who the token exists for*, which a
  // move broadcast cannot express — so those frames go to the GM and the
  // controllers only, and the players get a reconciling list on the drop.
  const fog = await fetchFogState(deps.ctx.prisma, scene);
  const grid = toGridScene(scene);
  const fogMatters =
    fog.enabled &&
    (isTokenInFog(token, grid, fog) || isTokenInFog({ ...token, ...position }, grid, fog));
  const fogLinked = fogMatters ? await loadLinkedSheet(deps, token) : null;

  if (
    scene.active &&
    !token.hidden &&
    (usesDynamicVision(scene) ||
      (await deps.ctx.prisma.wall.count({
        where: { sceneId: scene.id, hidesFigures: true, kind: { in: ['barrier', 'gate'] } },
      })) > 0)
  ) {
    await emitDynamicMove(deps, campaignId, scene, token, move, position, isFinal);
    return;
  }

  if (!scene.active) {
    deps.io.to(sceneRoom(scene.id)).emit('token:move', move);
  } else if (token.hidden) {
    deps.io.to(gmRoom(campaignId)).emit('token:move', move);
    // Etap 70c: ukryty dron przejęty w Sieci jedzie u netrunnera, który go
    // prowadzi (on jeden z graczy go widzi), a jego oczy idą razem z nim.
    const operators = await operatorIdsOf(deps.ctx.prisma, campaignId, token.id);
    for (const userId of operators) {
      await emitToCampaignUser(deps.io, campaignId, userId, 'token:move', move);
      if (isFinal) continue;
      const live = { tokenId: token.id, ...position };
      await emitDragVision(deps, campaignId, scene, userId, live, false);
    }
    if (isFinal && operators.size > 0) {
      await emitSceneTokensToPlayers(deps, campaignId, scene);
      await emitVisionToPlayers(deps, campaignId, scene, { onlyUserIds: operators });
    }
  } else if (fogMatters && !sharesVision(token, fogLinked, scene)) {
    // „Oczy drużyny" (etap 45) idą gałęzią niżej: drużyna widzi je zawsze,
    // więc granica mgły nie zmienia, dla kogo figura istnieje.
    deps.io.to(gmRoom(campaignId)).emit('token:move', move);
    const movers = new Set([
      ...controllerIds(token, fogLinked),
      ...(await operatorIdsOf(deps.ctx.prisma, campaignId, token.id)),
    ]);
    for (const userId of movers) {
      await emitToCampaignUser(deps.io, campaignId, userId, 'token:move', move);
    }
    if (isFinal) await emitSceneTokensToPlayers(deps, campaignId, scene);
  } else {
    const room = campaignRoom(campaignId);
    // Only the persisted final position consumes a seq — intermediate drag
    // frames are ephemeral and a missed one must not trigger a resync.
    if (isFinal) {
      deps.io.to(room).emit('token:move', { ...move, seq: deps.seqs.next(room) });
    } else {
      deps.io.to(room).emit('token:move', move);
    }
  }
}
