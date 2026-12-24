import type { CharacterRollPayload, CpredRollRequest } from '@vtt/shared';
import { RealtimeError, defineEvent } from './registry.js';
import { passForfeitedTurnOf } from './combat-actions.js';
import { performCharacterRoll } from './rolls/perform.js';

/** Zdarzenie rzutu z karty (`character:roll`); sam rzut wykonuje `rolls/perform.ts`. */

export const characterRollEvent = defineEvent<
  CharacterRollPayload<CpredRollRequest>,
  { messageId: number }
>({
  name: 'character:roll',
  handler: async ({ deps, socket, user, payload }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    const rolled = await performCharacterRoll(deps, {
      campaignId: campaign.id,
      user,
      sceneId: socket.data.viewedSceneId ?? null,
      payload,
    });
    // Dead or still Unconscious after the save, the turn has nothing left to play.
    if (payload?.request?.kind === 'deathSave' && payload.characterId) {
      await passForfeitedTurnOf(deps, campaign.id, payload.characterId, user);
    }
    return rolled;
  },
});
