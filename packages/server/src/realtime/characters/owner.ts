import type { CharacterGmHoldPayload, CharacterPlayReadyPayload, CharacterView } from '@vtt/shared';
import {
  ROLE_GM,
  characterDataIsCreature,
  cyberpsychosisFor,
  parseCharacterData,
} from '@vtt/shared';
import type { Character } from '../../generated/prisma/client.js';
import { syncAnimalBrain } from '../animal-brain.js';
import { emitCharacterUpsert, toCharacterView } from '../character-io.js';
import { requireCampaignCharacter, requireValidOwner } from '../character-rows.js';
import { requireCampaignId } from '../combat-rows.js';
import { placeApprovedCreationToken } from '../creation.js';
import type { RealtimeDeps } from '../registry.js';
import { RealtimeError, defineEvent } from '../registry.js';
import { emitTokensOfCharacter, moveCharacterTokensToOwner } from '../tokens.js';
import { reseatCharacterVehicles } from '../vehicles.js';

/**
 * Kto prowadzi postać: przyjęcie do gry, „Przejmij / Oddaj” i to, co idzie
 * za nowym właścicielem (etap 92k).
 */

/**
 * Znacznik gotowości do gry (naprawa 3c, decyzja MG z 17.09).
 *
 * Postać wychodząca z kreatora z właścicielem czeka na MG: on widzi w zakładce
 * „Postacie", co po Roli jeszcze zostało (`cpredRoleChores` liczy to z karty),
 * i przyjmuje ją do gry przyciskiem. Do 24.09 znacznik niczego nie blokował;
 * **od decyzji MG z 24.09 blokuje**: dopóki MG nie przyjmie postaci, gracz ma
 * kartę tylko do podglądu (`refuseAwaitingGm`), a żeton z kreatora staje na
 * mapie dopiero przy przyjęciu (`placeApprovedCreationToken`).
 *
 * Zdarzenie jest osobne, a nie polem `character:update`, z tego samego powodu,
 * co `eddies` z 23b: to decyzja MG, a nie wartość, którą zapisuje autozapis
 * karty. Cofnięcie idzie tą samą drogą — MG bywa szybszy niż gracz.
 */
export const characterPlayReadyEvent = defineEvent<CharacterPlayReadyPayload, CharacterView>({
  name: 'character:play-ready',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireCampaignCharacter(
      deps.ctx.prisma,
      campaignId,
      payload?.characterId,
    );
    if (typeof payload?.ready !== 'boolean') throw new RealtimeError('BAD_REQUEST');
    if (character.playReady === payload.ready) {
      return toCharacterView(character, deps.ctx.cpred);
    }
    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: { playReady: payload.ready },
    });
    if (payload.ready) await placeApprovedCreationToken(deps, campaignId, saved);
    const view = toCharacterView(saved, deps.ctx.cpred);
    await emitCharacterUpsert(deps, campaignId, view);
    return view;
  },
});

/**
 * Figury i pojazdy karty idą za jej nowym właścicielem — wspólne dla zmiany
 * właściciela z ręki MG (`character:update`) i dla „Przejmij / Oddaj” (B6).
 */
export async function followNewOwner(
  deps: RealtimeDeps,
  campaignId: string,
  before: Character,
  after: Character,
): Promise<void> {
  if (after.ownerId !== before.ownerId) {
    // Etap 65a: pojazdy karty idą za nią do nowego gracza.
    const vehicles = await deps.ctx.prisma.vehicle.findMany({
      where: { ownerCharacterId: before.id },
      select: { id: true },
    });
    await reseatCharacterVehicles(
      deps,
      campaignId,
      vehicles.map((row) => row.id),
      before.ownerId,
    );
  }
  await moveCharacterTokensToOwner(deps, campaignId, before.id, before.ownerId, after.ownerId);
}

/**
 * „Przejmij” / „Oddaj” (etap 79d2, B6 — decyzje MG z 04.12): przy ostrej
 * cyberpsychozie (Człowieczeństwo poniżej zera, s. 232) „MG przejmuje kontrolę
 * nad Postacią”. Przejęcie to zmiana właściciela na MG — karta i figury stają
 * się jego jak NPC-a, więc każde sprawdzenie właściciela w serwerze odmawia
 * graczowi samo — z zapamiętanym graczem (`heldOwnerId`), który dalej dostaje
 * kartę do wglądu i patrzy oczami figury (`fetchVisionTokens`). „Oddaj”
 * przepisuje postać z powrotem; powrót Człowieczeństwa nad zero niczego sam
 * nie oddaje — MG dostaje tylko przypomnienie w panelu decyzji.
 */
export const characterGmHoldEvent = defineEvent<CharacterGmHoldPayload, CharacterView>({
  name: 'character:gm-hold',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireCampaignCharacter(
      deps.ctx.prisma,
      campaignId,
      payload?.characterId,
    );
    if (typeof payload?.hold !== 'boolean') throw new RealtimeError('BAD_REQUEST');
    let data: { ownerId: string | null; heldOwnerId: string | null };
    if (payload.hold) {
      if (character.ownerId === null) throw new RealtimeError('HOLD_NOT_PLAYER');
      const sheet = parseCharacterData(character.data, deps.ctx.cpred);
      // Decyzja MG z 05.12: „Przejmij” tylko przy ostrej cyberpsychozie.
      if (cyberpsychosisFor(sheet.humanityCurrent).level !== 'severe') {
        throw new RealtimeError('HOLD_NOT_PSYCHOTIC');
      }
      data = { ownerId: null, heldOwnerId: character.ownerId };
    } else {
      if (character.heldOwnerId === null) throw new RealtimeError('HOLD_NOT_HELD');
      await requireValidOwner(deps.ctx.prisma, campaignId, character.heldOwnerId);
      data = { ownerId: character.heldOwnerId, heldOwnerId: null };
    }
    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data,
    });
    const view = toCharacterView(saved, deps.ctx.cpred);
    await emitCharacterUpsert(deps, campaignId, view);
    await followNewOwner(deps, campaignId, character, saved);
    await emitTokensOfCharacter(deps, campaignId, saved);
    if (characterDataIsCreature(saved.data)) await syncAnimalBrain(deps, saved);
    return view;
  },
});
