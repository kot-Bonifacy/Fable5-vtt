import type { CoverView, CpredRegistry, ScenePoint } from '@vtt/shared';
import { nearestPointOfCover, parseCharacterData, passiveEvasionDv } from '@vtt/shared';
import type { Token } from '../../generated/prisma/client.js';
import { sheetForRoll } from '../../sheets.js';
import { toCoverView } from '../covers-io.js';
import { RealtimeError, type RealtimeDeps } from '../registry.js';

/**
 * W co idzie atak (etap 92j): figura, osłona, auto albo pole.
 */

/** Name of a target that is a patch of ground rather than somebody (stage 16d). */
export const POINT_TARGET_NAME = 'wybrane pole';

/**
 * Stand-in evasion DV of the defender.
 *
 * Jedno źródło od etapu 38a: karta figury. Figura bez karty wraca `undefined`
 * i spada na codzienne PT — przed 16b robił tak **każdy** statysta, cokolwiek
 * MG dla niego wymyślił. Wartość bojowa wchodzi tu przez `sheetForRoll`, więc
 * funkcjonariusz Wsparcia broni się czternastką, a nie Unikiem 0.
 */
export async function targetEvasionDv(
  deps: RealtimeDeps,
  registry: CpredRegistry,
  token: Token,
): Promise<number | undefined> {
  if (!token.characterId) return undefined;
  const character = await deps.ctx.prisma.character.findUnique({
    where: { id: token.characterId },
  });
  if (!character) return undefined;
  const data = sheetForRoll(parseCharacterData(character.data, registry), null);
  return passiveEvasionDv(data, registry);
}

/**
 * Where a shot at a cover lands: the point of the rectangle nearest the
 * shooter. „Aim at the middle of the car" would send the line through the near
 * half of the bodywork and let the car block a shot at itself.
 */
export function coverAimPoint(origin: ScenePoint, cover: CoverView): ScenePoint {
  return nearestPointOfCover(origin, cover);
}

/** Loads a cover row and proves it belongs to this campaign. */
export async function requireCampaignCover(
  deps: RealtimeDeps,
  campaignId: string,
  coverId: unknown,
) {
  if (typeof coverId !== 'number' || !Number.isInteger(coverId)) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const row = await deps.ctx.prisma.cover.findUnique({
    where: { id: coverId },
    include: { scene: true },
  });
  if (!row || row.scene.campaignId !== campaignId) throw new RealtimeError('COVER_NOT_FOUND');
  return { ...toCoverView(row), scene: row.scene };
}
