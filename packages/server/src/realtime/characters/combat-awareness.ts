import type { CharacterCombatAwarenessPayload, CharacterView } from '@vtt/shared';
import {
  CPRED_ACTION_COMBAT_AWARENESS,
  CPRED_COMBAT_AWARENESS_ABILITY,
  ROLE_GM,
  cpredCombatAwarenessProblem,
  cpredRoleAbilityRank,
  describeCombatAwareness,
  mergeCharacterData,
  parseCharacterData,
  readCpredCombatAwareness,
} from '@vtt/shared';
import { emitCharacterUpsert, refuseAwaitingGm, toCharacterView } from '../character-io.js';
import { requireCampaignCharacter } from '../character-rows.js';
import { characterFigure, requireTurnSpend } from '../combat-actions.js';
import { requireCampaignId } from '../combat-rows.js';
import { RealtimeError, defineEvent } from '../registry.js';
import { emitTokensOfCharacter } from '../tokens.js';

/**
 * Rearranging a Solo's Zmysł Walki (stage 30a).
 *
 * „Poza walką, gdy rozpoczyna się walka albo w trakcie walki (w ramach Akcji)
 * Solo może rozdzielić punkty Zmysłu Walki pomiędzy różne zdolności bojowe"
 * (s. 146). Three moments, one of them priced — so the price is charged where
 * the tracker can see it, against the figure that is actually in the fight.
 *
 * A sheet standing on no scene, or on a scene with no combat running, pays
 * nothing: `requireTurnSpend` passes such a token straight through, which is
 * exactly „poza walką".
 */
export const characterCombatAwarenessEvent = defineEvent<
  CharacterCombatAwarenessPayload,
  CharacterView
>({
  name: 'character:combat-awareness',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireCampaignCharacter(
      deps.ctx.prisma,
      campaignId,
      payload?.characterId,
    );
    const isGm = user.role === ROLE_GM;
    if (!isGm && character.ownerId !== user.id) throw new RealtimeError('CHARACTER_NOT_FOUND');
    refuseAwaitingGm(character, user);

    const data = parseCharacterData(character.data, deps.ctx.cpred);
    const rank = cpredRoleAbilityRank(data, deps.ctx.cpred, CPRED_COMBAT_AWARENESS_ABILITY);
    const allocation = readCpredCombatAwareness(payload?.allocation);
    // The refusal codes *are* the engine's own (`NO_ABILITY`, `BAD_STEP`,
    // `NOT_ENOUGH_POINTS`, `BAD_VALUE`), so the client translates them with the
    // same table the panel greys its buttons out from — one list of sentences,
    // not two that can disagree.
    const problem = cpredCombatAwarenessProblem(allocation, rank);
    if (problem !== null) throw new RealtimeError(problem);
    // An unchanged allocation is not a reallocation, and must not cost an
    // Action: „Jeśli Solo nie zmieni przydziału tych punktów, zakłada się
    // przydział taki, jaki był do tej pory" (s. 146). Opening the panel and
    // closing it is free.
    const unchanged =
      JSON.stringify(readCpredCombatAwareness(data.combatAwareness)) === JSON.stringify(allocation);

    // Figurę w walce znajduje serwer (#84): ładunek bez `tokenId` nie omija Akcji.
    const figure = unchanged
      ? null
      : await characterFigure(
          deps,
          campaignId,
          character.id,
          payload?.tokenId,
          socket.data.viewedSceneId,
        );
    if (figure) {
      const { token, scene } = figure;
      await requireTurnSpend(
        deps,
        campaignId,
        scene,
        token.id,
        { kind: 'action', actionId: CPRED_ACTION_COMBAT_AWARENESS },
        user,
        CPRED_ACTION_COMBAT_AWARENESS,
        // The action log already says „Zmysł Walki"; the sentence below adds
        // what it was divided into, which is the part the table wants to read.
        { silent: false, note: describeCombatAwareness(allocation) },
      );
    }

    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: { data: JSON.stringify(mergeCharacterData(data, { combatAwareness: allocation })) },
    });
    const view = toCharacterView(saved, deps.ctx.cpred);
    await emitCharacterUpsert(deps, campaignId, view);
    // Błyskawiczna reakcja moves initiative and Precyzyjny atak moves every
    // attack, so the bar and the tracker both read a sheet that just changed.
    await emitTokensOfCharacter(deps, campaignId, saved);
    return view;
  },
});
