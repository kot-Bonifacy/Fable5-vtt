import {
  cpredHasKey,
  isWallWithinReach,
  parseCharacterData,
  readCpredLock,
  tokenCentre,
  type CpredLock,
  type SessionUser,
  type WallView,
} from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { Character, Scene } from '../generated/prisma/client.js';
import type { RealtimeDeps } from './registry.js';
import { toSceneView } from './scene-rows.js';
import type { SceneVisionContext } from './vision.js';

/**
 * Kto przy tych drzwiach ma klucz (etap 92p) — pod ścianami i pod zamkami.
 */

/** Zamek otworu jako CP RED — brak zapisu to zamek domyślny. */
export function openingLock(wall: Pick<WallView, 'lockRule'>): CpredLock {
  return readCpredLock(wall.lockRule);
}

/**
 * Moje karty, których figura stoi przy tym otworze. Mierzy się środek figury
 * do odcinka, jak w `isWallInReach` — ta sama miara, którą przeszedł strażnik.
 */
export async function charactersAtOpening(
  prisma: PrismaClient,
  campaignId: string,
  user: SessionUser,
  scene: Scene,
  wall: WallView,
  context: SceneVisionContext,
): Promise<Character[]> {
  const cards = await prisma.character.findMany({
    where: { campaignId, ownerId: user.id },
    orderBy: { createdAt: 'asc' },
  });
  if (cards.length === 0) return [];
  const tokens = await prisma.token.findMany({
    where: { sceneId: scene.id, characterId: { in: cards.map((card) => card.id) } },
    select: { characterId: true, x: true, y: true, size: true },
  });
  const view = toSceneView(scene);
  const near = new Set(
    tokens
      .filter((token) => isWallWithinReach(wall, [tokenCentre(token, view)], context.reachPx))
      .map((token) => token.characterId),
  );
  return cards.filter((card) => near.has(card.id));
}

export function holdsKey(card: Character, deps: RealtimeDeps, lock: CpredLock): boolean {
  return cpredHasKey(parseCharacterData(card.data, deps.ctx.cpred), lock.keyId);
}

/**
 * Czy któraś z moich postaci przy klamce ma klucz do tego zamka — pyta
 * `opening:toggle` w kroku 4, zanim powie „zamknięte na klucz”.
 */
export async function keyHolderAtOpening(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  scene: Scene,
  wall: WallView,
  context: SceneVisionContext,
): Promise<boolean> {
  const lock = openingLock(wall);
  if (lock.keyId === null) return false;
  const cards = await charactersAtOpening(deps.ctx.prisma, campaignId, user, scene, wall, context);
  return cards.some((card) => holdsKey(card, deps, lock));
}
