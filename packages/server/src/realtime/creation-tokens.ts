import type { Character, Scene } from '../generated/prisma/client.js';
import type { RealtimeDeps } from './registry.js';
import { createCharacterToken } from './tokens/spawn.js';

/**
 * Figury należne gotowym postaciom z kreatora (etap 92p) — spłaca je też
 * uruchomienie sceny.
 */

/**
 * Every figure still owed to a character let into play without an active
 * scene (#9), placed on the scene the GM has just activated. A character still
 * waiting for „Przyjmij do gry" is not owed yet — its figure walks on then.
 */
export async function placeOwedCreationTokens(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
): Promise<void> {
  const owed = await deps.ctx.prisma.character.findMany({
    where: {
      campaignId,
      playReady: true,
      creationTokenDone: false,
      creationDraftId: { not: null },
    },
    orderBy: { createdAt: 'asc' },
  });
  for (const character of owed) await payCreationToken(deps, campaignId, scene, character);
}

export async function payCreationToken(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  character: Character,
): Promise<void> {
  // A figure that already stands somewhere (the GM placed it by hand before
  // `token:create` started paying the debt) closes it without a second one.
  if (await deps.ctx.prisma.token.findFirst({ where: { characterId: character.id } })) {
    await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: { creationTokenDone: true },
    });
    return;
  }
  try {
    await createCharacterToken(deps, campaignId, scene, character, true);
  } catch (error) {
    deps.log.error({ err: error, characterId: character.id }, 'approved token placement failed');
  }
}
