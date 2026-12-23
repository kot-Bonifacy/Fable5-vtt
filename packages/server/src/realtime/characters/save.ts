import type { CharacterView, CpredCharacterData } from '@vtt/shared';
import { emitCharacterUpsert, toCharacterView } from '../character-io.js';
import type { RealtimeDeps } from '../registry.js';
import { emitTokensOfCharacter } from '../tokens/emit.js';

/**
 * Zapis arkusza i to, co zawsze za nim idzie: karta do uprawnionych, a potem
 * jej figury — pasek PW, pancerz, RUCH i inicjatywa czytają kartę (etap 92k).
 * `sheet` ma już przejść przez `mergeCharacterData`.
 */
export async function saveCardSheet(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
  sheet: CpredCharacterData,
): Promise<CharacterView> {
  const saved = await deps.ctx.prisma.character.update({
    where: { id: characterId },
    data: { data: JSON.stringify(sheet) },
  });
  const view = toCharacterView(saved, deps.ctx.cpred);
  await emitCharacterUpsert(deps, campaignId, view);
  await emitTokensOfCharacter(deps, campaignId, saved);
  return view;
}
