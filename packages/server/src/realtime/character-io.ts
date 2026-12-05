import { deferView } from './presentation.js';
import type {
  CharacterDeleteBroadcast,
  CharacterUpsertBroadcast,
  CharacterView,
  CpredRegistry,
  SessionUser,
} from '@vtt/shared';
import { ROLE_GM, parseCharacterData } from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { Character } from '../generated/prisma/client.js';
import { RealtimeError, type RealtimeDeps } from './registry.js';
import { emitToCampaignUser, gmRoom } from './state.js';
import { notifyMerchantCard } from './merchant-watch.js';

/**
 * Reading and delivering characters, split out of the event handlers so the
 * token layer can reuse it without importing them (and without an import
 * cycle: tokens → character-io, characters → tokens).
 *
 * Visibility rule: a character travels to its owner, to the GM — and, od etapu
 * 38a, do właściciela **figury**, która jest z tą kartą związana. Ostatnie jest
 * następstwem zniknięcia profilu bojowego: do 38a gracz, któremu MG oddał
 * gangera, dostawał jego liczby w prywatnej części żetonu, a od 38a te liczby
 * mieszkają na karcie. Bez tej trzeciej drogi taki gracz sterowałby figurą,
 * której statystyk nie widzi — a podgląd rzutu liczyłby się z niczego.
 *
 * Every emission is targeted and carries no room seq — the whisper pattern.
 */

export function toCharacterView(character: Character, registry: CpredRegistry): CharacterView {
  return {
    id: character.id,
    name: character.name,
    ownerId: character.ownerId,
    portraitUrl: character.portraitUrl,
    data: parseCharacterData(character.data, registry),
    playReady: character.playReady,
    template: character.template,
    templateId: character.templateId,
    pendingOwner: character.pendingOwnerName,
    heldOwnerId: character.heldOwnerId,
    revision: character.revision,
    updatedAt: character.updatedAt.toISOString(),
  };
}

/** Characters as one viewer sees them: the GM gets all, a player their own. */
export async function fetchCharactersFor(
  prisma: PrismaClient,
  registry: CpredRegistry,
  campaignId: string,
  user: SessionUser,
): Promise<CharacterView[]> {
  const rows = await prisma.character.findMany({
    where: {
      campaignId,
      ...(user.role === ROLE_GM
        ? {}
        : {
            OR: [
              { ownerId: user.id },
              { tokens: { some: { ownerId: user.id } } },
              // Etap 79d2 (B6): postać odebrana przy cyberpsychozie — do wglądu.
              { heldOwnerId: user.id },
            ],
          }),
    },
    orderBy: { createdAt: 'asc' },
  });
  return rows.map((row) => toCharacterView(row, registry));
}

export async function emitCharacterUpsert(
  deps: RealtimeDeps,
  campaignId: string,
  view: CharacterView,
): Promise<void> {
  if (deferView(deps, (ready) => emitCharacterUpsert(ready, campaignId, view))) return;
  const payload: CharacterUpsertBroadcast = { character: view };
  deps.io.to(gmRoom(campaignId)).emit('character:upsert', payload);
  for (const userId of await characterAudience(
    deps,
    view.id,
    view.ownerId,
    view.heldOwnerId ?? null,
  )) {
    await emitToCampaignUser(deps.io, campaignId, userId, 'character:upsert', payload);
  }
  // Etap 46a: towar handlarza to ekwipunek jego karty — każdy zapis karty
  // odświeża półkę u tych, którzy ją oglądają.
  await notifyMerchantCard(deps, campaignId, view.id);
}

/**
 * Kto poza MG dostaje tę kartę: jej właściciel i właściciele figur, które są
 * z nią związane (etap 38a — patrz reguła widoczności na górze pliku).
 */
async function characterAudience(
  deps: RealtimeDeps,
  characterId: string,
  ownerId: string | null,
  /** Etap 79d2 (B6): gracz, któremu MG odebrał postać — dalej ją ogląda. */
  heldOwnerId: string | null,
): Promise<string[]> {
  const steering = await deps.ctx.prisma.token.findMany({
    where: { characterId, ownerId: { not: null } },
    select: { ownerId: true },
    distinct: ['ownerId'],
  });
  const ids = new Set<string>(ownerId ? [ownerId] : []);
  if (heldOwnerId) ids.add(heldOwnerId);
  for (const row of steering) if (row.ownerId) ids.add(row.ownerId);
  return [...ids];
}

export async function emitCharacterDelete(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
  ownerId: string | null,
): Promise<void> {
  const payload: CharacterDeleteBroadcast = { characterId };
  deps.io.to(gmRoom(campaignId)).emit('character:delete', payload);
  // Skasowana karta jest już poza bazą, gdy to leci, więc figur nie ma jak
  // dopytać — kasowanie idzie do właściciela i do MG, tak jak przed 38a.
  // Gracz sterujący figurą i tak dostaje `token:delete` albo `token:upsert`.
  if (ownerId) {
    await emitToCampaignUser(deps.io, campaignId, ownerId, 'character:delete', payload);
  }
}

/**
 * A player's character fresh from the creator that the GM has not let into
 * play yet is a card to look at, not to use (decyzja MG z 24.09): every write
 * and every roll from it is refused until „Przyjmij do gry". The GM is never
 * held back — he is the one reviewing and fixing it.
 */
export function refuseAwaitingGm(
  character: Pick<Character, 'playReady' | 'ownerId'>,
  user: { id: string; role: string },
): void {
  if (user.role !== ROLE_GM && !character.playReady && character.ownerId === user.id)
    throw new RealtimeError('CHARACTER_AWAITING_GM');
}
