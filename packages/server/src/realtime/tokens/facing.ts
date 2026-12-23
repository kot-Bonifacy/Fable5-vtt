import type { ScenePoint, TokenFacingPayload, TokenView } from '@vtt/shared';
import {
  facingFromDelta,
  pointAlongRoute,
  projectOntoRoute,
  sanitizeFacing,
  tokenCentre,
} from '@vtt/shared';
import type { Scene, Token } from '../../generated/prisma/client.js';
import { readSheetSenses } from '../../sheets.js';
import { requireCampaignId } from '../combat-rows.js';
import type { RealtimeDeps } from '../registry.js';
import { RealtimeError, defineEvent } from '../registry.js';
import {
  requireCampaignToken,
  requireTokenControl,
  toGridScene,
  toTokenView,
} from '../token-rows.js';
import { emitVisionToPlayers, usesDarkness } from '../vision.js';
import { emitSceneTokensToPlayers, emitTokenUpsert } from './emit.js';

/**
 * Dokąd figura patrzy (etap 92k).
 */

/**
 * Dokąd patrzy figura w połowie marszu (etap 86): baza dostaje kierunek dopiero
 * na mecie, a kamera i optyka wroga patrzą w stożku — strażnik idący na wschód
 * nie wypatruje nikogo na północy, gdzie stał zwrócony na starcie.
 */
export function marchFacing(
  scene: Pick<Scene, 'gridSizePx'>,
  token: Pick<Token, 'x' | 'y'>,
  walk: { route: ScenePoint[] } | null | undefined,
  at: ScenePoint,
): { facing?: number } {
  const behind = walk
    ? pointAlongRoute(
        walk.route,
        Math.max(0, projectOntoRoute(walk.route, at).distance - scene.gridSizePx / 2),
      )
    : token;
  const facing = facingFromDelta(at.x - behind.x, at.y - behind.y);
  return facing === null ? {} : { facing };
}

/**
 * Turns a figure to look at a point (stage 27j) — what shooting does to the one
 * who fired.
 *
 * Called after the card is on the table, never before: an attack that is
 * refused (no line of fire, an empty magazine, a cover the shooter decided not
 * to shoot through) must not leave the figure staring at somebody it never
 * fired at. Silent when the angle is unchanged — a burst of ten is one turn,
 * not ten broadcasts.
 */
export async function turnTokenToward(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  token: Token,
  aim: ScenePoint,
): Promise<void> {
  const centre = tokenCentre(toTokenView(token, false), toGridScene(scene));
  const facing = facingFromDelta(aim.x - centre.x, aim.y - centre.y);
  if (facing === null || facing === token.facing) return;
  const updated = await deps.ctx.prisma.token.update({
    where: { id: token.id },
    data: { facing },
  });
  await emitTokenUpsert(deps, campaignId, scene, updated);
  if (!updated.hidden) await emitSightAfterTurn(deps, campaignId, scene, updated);
}

/**
 * Noktowizja i termowizja patrzą w stożku wzdłuż grotu (01.12.2026): obrót
 * figury, która ma włączony któryś z tych trybów, zmienia, co widzi jej
 * prowadzący — pole widzenia i sygnatury ciepła (te idą za listą figur).
 * Zwykły wzrok jest dookolny, więc obrót innych figur niczego nie rusza.
 */
async function emitSightAfterTurn(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  token: Pick<Token, 'characterId'>,
): Promise<void> {
  if (!scene.active || !usesDarkness(scene) || !token.characterId) return;
  const character = await deps.ctx.prisma.character.findUnique({
    where: { id: token.characterId },
    select: { data: true },
  });
  if (!character) return;
  const senses = readSheetSenses(character);
  if (!senses.night && !senses.thermal) return;
  await emitVisionToPlayers(deps, campaignId, scene);
  await emitSceneTokensToPlayers(deps, campaignId, scene);
}

/**
 * Turning a figure by hand (stage 27j) — the second token operation a *player*
 * performs, and it is here for the reason `token:light` is not in
 * `token:update`: deciding which way you are looking is a tactical choice made
 * during a fight, and routing it through the GM would turn it into paperwork.
 *
 * The automatic facing (walking, shooting) covers the common case; this covers
 * the one it cannot — a sentry watching a corridor nobody has walked down yet.
 * A hand-set angle holds until the next *move*, which then overwrites it: the
 * GM's decision of 21.08, and the honest one, since a figure that walked
 * backwards while still „facing" the door would be a lie the map told.
 */
export const tokenFacingEvent = defineEvent<TokenFacingPayload, TokenView>({
  name: 'token:facing',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const { token, scene } = await requireCampaignToken(
      deps.ctx.prisma,
      campaignId,
      payload?.tokenId,
    );
    await requireTokenControl(deps.ctx.prisma, user, token);
    const facing = sanitizeFacing(payload?.facing);
    if (facing === undefined) throw new RealtimeError('BAD_REQUEST');

    const updated = await deps.ctx.prisma.token.update({
      where: { id: token.id },
      data: { facing },
    });
    await emitTokenUpsert(deps, campaignId, scene, updated);
    // Ukryta kamera przejęta w Sieci (20.10) obraca stożek netrunnera, a upsert
    // ukrytej figury idzie tylko do MG — widok graczy trzeba popchnąć osobno.
    if (updated.hidden && scene.active) {
      await emitSceneTokensToPlayers(deps, campaignId, scene);
      await emitVisionToPlayers(deps, campaignId, scene);
    } else {
      await emitSightAfterTurn(deps, campaignId, scene, updated);
    }
    return toTokenView(updated, true);
  },
});
