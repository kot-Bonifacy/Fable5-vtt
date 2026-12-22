import type { AttackBlocked, CoverView, ScenePoint } from '@vtt/shared';
import { ROLE_GM, tokenCentre, tokenTableName } from '@vtt/shared';
import type { Scene, Token } from '../../generated/prisma/client.js';
import { sheetHumanShieldCovers } from '../../sheets.js';
import { grappleStateForToken } from '../combat-rows.js';
import { emitCovers } from '../covers.js';
import type { RealtimeDeps } from '../registry.js';
import { toSceneView } from '../scene-rows.js';
import { toTokenView } from '../token-rows.js';
import { windowBlockFor } from '../vehicle-targets.js';
import {
  coverBetween,
  hasClearShot,
  hasLineOfFire,
  loadVisionContext,
  type SceneVisionContext,
} from '../vision.js';
import type { Shot } from './shot.js';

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

export async function sceneGeometry(
  deps: RealtimeDeps,
  scene: Scene,
  fire: FireContext,
): Promise<SceneVisionContext> {
  return (fire.loaded ??= await loadVisionContext(deps.ctx.prisma, scene));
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
  const context = await sceneGeometry(deps, scene, fire);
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
  const context = await sceneGeometry(deps, scene, fire);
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
async function blockingCoverFor(
  deps: RealtimeDeps,
  scene: Scene,
  from: ScenePoint,
  to: ScenePoint,
  fire: FireContext,
  exceptCoverId: number | null,
): Promise<CoverView | null> {
  const context = await sceneGeometry(deps, scene, fire);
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
async function humanShieldOf(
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

/**
 * Co zatrzyma ten strzał, zanim doleci — odpowiedź z wyborem, a nie odmowa.
 *
 * Cover, unlike a wall, *is* client-visible, so the obstacle is reported by name.
 * A wall outranks it: with both a wall and a car in the way, offering „ostrzelaj
 * samochód" would send somebody through a whole exchange to arrive at „cel za
 * przeszkodą" anyway. So the cover is only looked for once the geometry has
 * already said the shot could get there. And nothing blocks a grenade on the way
 * out (stage 16d): it is lobbed over the bonnet, and the car has its say where
 * the charge goes off instead.
 */
export async function obstacleOf(shot: Shot): Promise<AttackBlocked | null> {
  const { ask, target, scene, attacker, weapon, origin, aimPoint } = shot;
  const { deps, campaignId, request } = ask;
  const explosive = weapon.resolved?.explosive === true;
  const exceptCoverId = target.kind === 'cover' ? target.cover.id : null;
  const cover =
    shot.lineOfFire && !explosive
      ? await blockingCoverFor(deps, scene, origin, aimPoint, shot.fire, exceptCoverId)
      : null;
  // A cover the GM hid (21.10.2026) is found the hard way: the first player
  // shot it stops shows it to the table, since the card names it and offers it
  // as a target anyway.
  if (cover?.hidden && ask.user.role !== ROLE_GM) {
    await deps.ctx.prisma.cover.update({ where: { id: cover.id }, data: { hidden: false } });
    await emitCovers(deps, campaignId, scene);
  }
  if (request.ignoreCover === true) return null;
  if (cover) {
    const { id, name, hpCurrent, hpMax } = cover;
    return { kind: 'cover', coverId: id, name, hpCurrent, hpMax };
  }
  if (target.kind !== 'token') return null;

  // „Dopóki zasłaniasz się Ludzką tarczą, uznaje się, że jesteś za osłoną"
  // (s. 181). Since stage 16c that sentence has teeth: the shot is stopped by
  // the person in the way, and the card offers them as the target — their
  // body points are the cover's, because they *are* the cover.
  const shield = await humanShieldOf(deps, scene.id, target.token.id, {
    melee: weapon.resolved?.melee ?? false,
    // „nie można nimi zasłaniać się … przed atakami dystansowymi
    // wycelowanymi w twoją **głowę**" (s. 181) — a shot aimed at the leg
    // or at a held gun goes into the shield like any other.
    aimedAtHead: request.aimedAt === 'head',
  });
  if (shield) return { kind: 'shield', tokenId: shield.tokenId, name: shield.name };
  // Szyba kuloodporna burty zwróconej do strzelca (65d1) — osłona pasażera,
  // dopóki ma PW. Granat leci nad nią jak nad osłoną (16d).
  return explosive ? null : windowBlockFor(deps.ctx.prisma, target.token, attacker, origin);
}
