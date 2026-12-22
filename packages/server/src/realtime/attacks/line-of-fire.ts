import type { CoverView, ScenePoint } from '@vtt/shared';
import { tokenCentre, tokenTableName } from '@vtt/shared';
import type { Scene, Token } from '../../generated/prisma/client.js';
import { sheetHumanShieldCovers } from '../../sheets.js';
import { grappleStateForToken } from '../combat-rows.js';
import type { RealtimeDeps } from '../registry.js';
import { toSceneView } from '../scene-rows.js';
import { toTokenView } from '../token-rows.js';
import {
  coverBetween,
  hasClearShot,
  hasLineOfFire,
  loadVisionContext,
  type SceneVisionContext,
} from '../vision.js';

/**
 * Co stoi między strzelcem a celem (etap 92j): ściana, osłona, Ludzka tarcza.
 */

/**
 * The scene geometry an attack is judged against, loaded at most once per
 * attack. A cache rather than a plain call because suppressive fire asks the
 * same question of every token in a 25 m radius, and the wall list does not
 * change between those questions.
 */
export interface FireContext {
  loaded: SceneVisionContext | null;
}

/**
 * Can the volley reach that token at all — walls, shut doors *and* cover?
 *
 * Suppressive fire is the one place the two obstacles get the same answer
 * (stage 16c). It has no card to write and no target to offer instead: it
 * sprays a cone and asks each figure in it to keep its head down, and somebody
 * already behind a car is not going to be impressed. So a cover simply takes
 * them off the list, exactly as a wall does.
 */
export async function clearShotBetween(
  deps: RealtimeDeps,
  scene: Scene,
  from: Token,
  to: Token,
  fire: FireContext,
): Promise<boolean> {
  const context = fire.loaded ?? (await loadVisionContext(deps.ctx.prisma, scene));
  fire.loaded = context;
  if (context.walls.length === 0 && context.covers.length === 0) return true;
  const view = toSceneView(scene);
  return hasClearShot(
    context,
    tokenCentre(toTokenView(from, true), view),
    tokenCentre(toTokenView(to, true), view),
  );
}

/** The same question between two bare points — cover is a rectangle, not a token. */
export async function lineOfFireTo(
  deps: RealtimeDeps,
  scene: Scene,
  from: ScenePoint,
  to: ScenePoint,
  fire: FireContext,
): Promise<boolean> {
  const context = fire.loaded ?? (await loadVisionContext(deps.ctx.prisma, scene));
  fire.loaded = context;
  // A scene nobody has drawn walls on cannot block anything, and paying for the
  // raycast there would tax every attack in the campaign for nothing.
  if (context.walls.length === 0) return true;
  return hasLineOfFire(context, from, to);
}

/**
 * The cover standing in the way, if any (stage 16c).
 *
 * `exceptCoverId` takes the target itself out of the test: shooting *at* a car
 * would otherwise be refused because of the car, since a segment that ends
 * inside a rectangle counts as crossing it.
 */
export async function blockingCoverFor(
  deps: RealtimeDeps,
  scene: Scene,
  from: ScenePoint,
  to: ScenePoint,
  fire: FireContext,
  exceptCoverId: number | null,
): Promise<CoverView | null> {
  const context = fire.loaded ?? (await loadVisionContext(deps.ctx.prisma, scene));
  fire.loaded = context;
  if (context.covers.length === 0) return null;
  const found = coverBetween(context, from, to);
  if (!found || found.id === exceptCoverId) return null;
  return found;
}

/**
 * The Human Shield this target is hiding behind (stages 14d, 16c), or null.
 *
 * „Dopóki zasłaniasz się Ludzką tarczą, uznaje się, że jesteś za osłoną"
 * (s. 181) — and cover, in this project since stage 16c, means the shot has to
 * go through the thing in front. `sheetHumanShieldCovers` still decides *when*
 * the shield counts: it does nothing against a melee swing, and nothing against
 * a shot aimed at the head above it.
 */
export async function humanShieldOf(
  deps: RealtimeDeps,
  sceneId: string,
  targetTokenId: string,
  attack: { melee: boolean; aimedAtHead: boolean },
): Promise<{ tokenId: string; name: string } | null> {
  if (!sheetHumanShieldCovers({ melee: attack.melee, aimedAtHead: attack.aimedAtHead }))
    return null;
  const state = await grappleStateForToken(deps.ctx.prisma, sceneId, targetTokenId);
  const shield = state.shieldOf;
  if (!shield || !shield.token || !shield.tokenId) return null;
  return { tokenId: shield.tokenId, name: tokenTableName(shield.token, shield.token.name) };
}
