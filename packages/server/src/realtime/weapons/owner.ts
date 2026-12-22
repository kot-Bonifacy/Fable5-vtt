import type { CpredCharacterData, CpredWeaponRow, SessionUser } from '@vtt/shared';
import { CPRED_ACTION_RELOAD, parseCharacterData } from '@vtt/shared';
import type { Character } from '../../generated/prisma/client.js';
import { requireTurnSpend } from '../combat-actions.js';
import { RealtimeError, type RealtimeDeps } from '../registry.js';
import { requireRollableCharacter } from '../rolls/roller.js';

/**
 * Czyja to broń i kto płaci za czynność przy niej (etap 92j) — wspólne wejście
 * wszystkich zdarzeń `weapon:*`.
 */
export interface CardWeapon {
  character: Character;
  data: CpredCharacterData;
  row: CpredWeaponRow;
}

export async function requireCardWeapon(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  payload: { characterId?: unknown; weaponRowId?: unknown } | undefined,
): Promise<CardWeapon> {
  const character = await requireRollableCharacter(deps, campaignId, user, payload?.characterId);
  const data = parseCharacterData(character.data, deps.ctx.cpred);
  const row = data.weapons.find((weapon) => weapon.id === payload?.weaponRowId);
  if (!row) throw new RealtimeError('UNKNOWN_WEAPON');
  return { character, data, row };
}

/**
 * Charges an Action to whichever token the character is playing on the scene
 * this socket is looking at. Outside a running fight — and for a character with
 * no token on that scene — there is no budget to charge and nothing happens.
 */
export async function spendCharacterAction(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string | null,
  character: Character,
  user: SessionUser,
  actionId: string = CPRED_ACTION_RELOAD,
  options: { actionName?: string; note?: string } = {},
): Promise<void> {
  if (!sceneId) return;
  const scene = await deps.ctx.prisma.scene.findUnique({ where: { id: sceneId } });
  if (!scene || scene.campaignId !== campaignId) return;
  const token = await deps.ctx.prisma.token.findFirst({
    where: { characterId: character.id, sceneId },
  });
  if (!token) return;
  await requireTurnSpend(
    deps,
    campaignId,
    scene,
    token.id,
    { kind: 'action', actionId },
    user,
    actionId,
    options,
  );
}
