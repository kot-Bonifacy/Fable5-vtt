import type { BotProfileData, CpredCharacterData, SessionUser } from '@vtt/shared';
import {
  ROLE_GM,
  createDefaultBotData,
  mergeCharacterData,
  parseBotData,
  parseCharacterData,
} from '@vtt/shared';
import { toSessionUser } from '../auth/sessions.js';
import type { BotProfile, Character } from '../generated/prisma/client.js';
import { emitBotDelete, emitBotUpsert, toBotView } from './bots.js';
import { emitCharacterUpsert, toCharacterView } from './character-io.js';
import { RealtimeError, type RealtimeDeps } from './registry.js';
import { campaignRoom } from './state.js';

/**
 * Mózg psa jako profil bota (etap 83d).
 *
 * Profil zakłada serwer — przy zakupie, a psom sprzed 83d przy pierwszym użyciu —
 * i to serwer trzyma go w zgodzie z kartą: imię, charakter, właściciel i tryb
 * mają jedno źródło prawdy, `creature` na karcie. W profilu żyje to, co należy
 * do MG: lekcje, zatrzymanie („nie w sesji”) i ślad decyzji.
 */

/** Profil mózgu tej karty albo null (pies sprzed 83d, jeszcze nieużyty). */
export async function animalBrainOf(
  deps: RealtimeDeps,
  card: Pick<Character, 'id' | 'campaignId'>,
): Promise<{ row: BotProfile; data: BotProfileData } | null> {
  const rows = await deps.ctx.prisma.botProfile.findMany({
    where: { campaignId: card.campaignId, characterId: card.id },
    orderBy: { createdAt: 'asc' },
  });
  for (const row of rows) {
    const data = parseBotData(row.data);
    if (data.animal) return { row, data };
  }
  return null;
}

/** Zakłada profil albo dociąga go do karty. Zapis i rozgłoszenie tylko przy zmianie. */
export async function syncAnimalBrain(
  deps: RealtimeDeps,
  card: Character,
): Promise<{ row: BotProfile; data: BotProfileData } | null> {
  const creature = parseCharacterData(card.data, deps.ctx.cpred).creature;
  if (!creature) return null;
  const found = await animalBrainOf(deps, card);
  const base = found?.data ?? createDefaultBotData('companion');
  const data: BotProfileData = {
    ...base,
    type: 'companion',
    autonomy: creature.mode === 'auto' ? 'auto' : 'controlled',
    controllerUserId: card.ownerId,
    animal: {
      species: creature.species,
      temperament: creature.temperament,
      // Pamięć osób (88b) należy do MG, jak lekcje — karta jej nie zna.
      ...(base.animal?.memory?.length ? { memory: base.animal.memory } : {}),
    },
  };
  if (!found) {
    const row = await deps.ctx.prisma.botProfile.create({
      data: {
        campaignId: card.campaignId,
        name: card.name,
        characterId: card.id,
        active: true,
        data: JSON.stringify(data),
      },
    });
    emitBotUpsert(deps, card.campaignId, toBotView(row));
    return { row, data };
  }
  if (found.row.name === card.name && JSON.stringify(found.data) === JSON.stringify(data)) {
    return found;
  }
  const row = await deps.ctx.prisma.botProfile.update({
    where: { id: found.row.id },
    data: { name: card.name, data: JSON.stringify(data) },
  });
  emitBotUpsert(deps, card.campaignId, toBotView(row));
  return { row, data };
}

/** Mózg znika razem z kartą psa — wołane **przed** skasowaniem karty. */
export async function dropAnimalBrain(deps: RealtimeDeps, card: Character): Promise<void> {
  const found = await animalBrainOf(deps, card);
  if (!found) return;
  await deps.ctx.prisma.botProfile.delete({ where: { id: found.row.id } });
  emitBotDelete(deps, card.campaignId, found.row.id);
}

/** Karta psa, którą ten użytkownik prowadzi (właściciel albo MG). */
export async function requireOwnAnimal(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  characterId: unknown,
): Promise<{ card: Character; data: CpredCharacterData }> {
  if (typeof characterId !== 'string' || characterId.length === 0) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const card = await deps.ctx.prisma.character.findUnique({ where: { id: characterId } });
  if (!card || card.campaignId !== campaignId) throw new RealtimeError('CHARACTER_NOT_FOUND');
  const data = parseCharacterData(card.data, deps.ctx.cpred);
  if (!data.creature) throw new RealtimeError('NOT_AN_ANIMAL');
  if (user.role !== ROLE_GM && card.ownerId !== user.id) {
    throw new RealtimeError('ANIMAL_NOT_OWNER');
  }
  return { card, data };
}

/** Zapis stanu psa na **świeżej** karcie i rozgłoszenie. */
export async function updateCreature(
  deps: RealtimeDeps,
  characterId: string,
  change: (
    creature: NonNullable<CpredCharacterData['creature']>,
  ) => NonNullable<CpredCharacterData['creature']>,
): Promise<Character | null> {
  const card = await deps.ctx.prisma.character.findUnique({ where: { id: characterId } });
  if (!card) return null;
  const data = parseCharacterData(card.data, deps.ctx.cpred);
  if (!data.creature) return null;
  const saved = await deps.ctx.prisma.character.update({
    where: { id: card.id },
    data: {
      data: JSON.stringify(mergeCharacterData(data, { creature: change(data.creature) })),
    },
  });
  await emitCharacterUpsert(deps, card.campaignId, toCharacterView(saved, deps.ctx.cpred));
  return saved;
}

/** Konto właściciela psa — jego ręką pies chodzi i gryzie; null — pies MG. */
export async function animalOwnerUser(
  deps: RealtimeDeps,
  card: Pick<Character, 'ownerId'>,
): Promise<SessionUser | null> {
  if (!card.ownerId) return null;
  const owner = await deps.ctx.prisma.user.findUnique({ where: { id: card.ownerId } });
  return owner ? toSessionUser(owner) : null;
}

/** Czy ten gracz siedzi teraz przy stole — bez właściciela psa prowadzi MG. */
export async function seatedAtTable(
  deps: RealtimeDeps,
  campaignId: string,
  userId: string,
): Promise<boolean> {
  const sockets = await deps.io.in(campaignRoom(campaignId)).fetchSockets();
  return sockets.some((socket) => (socket.data as { user: SessionUser }).user.id === userId);
}

/** Praca psa żyje dłużej niż zdarzenie, które ją zaczęło — bez jego kolejki widoków. */
export function detached(deps: RealtimeDeps): RealtimeDeps {
  const { presentation: _handler, ...own } = deps;
  return own;
}
