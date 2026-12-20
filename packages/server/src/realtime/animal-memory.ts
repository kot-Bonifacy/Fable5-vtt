import type {
  AnimalMemoryPayload,
  BotProfileData,
  CreatureFeeling,
  CreatureMemory,
  CreatureMemoryCause,
} from '@vtt/shared';
import {
  ROLE_GM,
  creatureFeelingAfter,
  creatureMemoryKey,
  forgetPerson,
  isCreatureFeeling,
  parseCharacterData,
  rememberPerson,
} from '@vtt/shared';
import type { BotProfile, Character, Token } from '../generated/prisma/client.js';
import { animalBrainOf, requireOwnAnimal, syncAnimalBrain } from './animal-brain.js';
import { damageAttacker, fightWounders } from './animal-fight.js';
import { provideAnimalHealed, provideAnimalHurt } from './animal-hooks.js';
import { isPackFigure } from './animal-senses.js';
import { emitBotUpsert, toBotView } from './bots.js';
import { loadCombat } from './combat.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { toTokenView } from './tokens.js';

/**
 * Pamięć osób psa (etap 88b, decyzje MG z 20.12.2026).
 *
 * Wpisy dopisują zdarzenia przy stole — rana psa albo pana (wpis obrażeń
 * z kartą ataku, hak w `logDamage`), udane Ustabilizowanie albo Leczenie psa
 * (hak w `character-rolls.ts`, także zabiegi kliniki) i cios w kogoś, kto w tej
 * walce zranił psa albo pana (walka u boku) — oraz MG zdarzeniem `animal:memory`.
 * Pamięć leży w profilu mózgu (`BotAnimal.memory`), który dostaje tylko MG;
 * czyta ją `lookAround` (walka i spotkanie). Pamięć działa w obu trybach
 * prowadzenia: pies prowadzony ręką też pamięta, a korzysta z tego, gdy
 * przejdzie na „Samodzielnie”.
 */

/** Pamięć psa z profilu — pusta, gdy profilu jeszcze nie ma. */
export async function dogMemoryOf(
  deps: RealtimeDeps,
  card: Pick<Character, 'id' | 'campaignId'>,
): Promise<CreatureMemory[]> {
  return (await animalBrainOf(deps, card))?.data.animal?.memory ?? [];
}

async function saveMemory(
  deps: RealtimeDeps,
  campaignId: string,
  brain: { row: BotProfile; data: BotProfileData },
  memory: CreatureMemory[],
): Promise<void> {
  const animal = brain.data.animal;
  if (!animal) return;
  const { memory: _old, ...rest } = animal;
  const data: BotProfileData = {
    ...brain.data,
    animal: memory.length > 0 ? { ...rest, memory } : rest,
  };
  const row = await deps.ctx.prisma.botProfile.update({
    where: { id: brain.row.id },
    data: { data: JSON.stringify(data) },
  });
  emitBotUpsert(deps, campaignId, toBotView(row));
}

/** Dopisuje (albo odświeża) osobę w pamięci psa. Uczucie z charakteru, chyba że daje je MG. */
export async function rememberForDog(
  deps: RealtimeDeps,
  card: Character,
  entry: { who: string; label: string } & (
    { cause: Exclude<CreatureMemoryCause, 'gm'> } | { cause: 'gm'; feeling: CreatureFeeling }
  ),
): Promise<void> {
  const creature = parseCharacterData(card.data, deps.ctx.cpred).creature;
  if (!creature) return;
  // Pana pies nie „pamięta” — kocha go z założenia.
  if (creature.ownerCharacterId && entry.who === `c:${creature.ownerCharacterId}`) return;
  if (entry.who === `c:${card.id}`) return;
  const brain = await syncAnimalBrain(deps, card);
  if (!brain?.data.animal) return;
  const feeling =
    entry.cause === 'gm' ? entry.feeling : creatureFeelingAfter(creature.temperament, entry.cause);
  const before = brain.data.animal.memory ?? [];
  const memory = rememberPerson(before, {
    who: entry.who,
    label: entry.label,
    feeling,
    cause: entry.cause,
  });
  if (JSON.stringify(memory) === JSON.stringify(before)) return;
  await saveMemory(deps, card.campaignId, brain, memory);
}

type DogRow = Token & { character: Character | null };

/** Psy na scenie — figury z kartą zwierzęcia. */
async function dogsOnScene(deps: RealtimeDeps, sceneId: string): Promise<DogRow[]> {
  return deps.ctx.prisma.token.findMany({
    where: { sceneId, character: { data: { contains: '"creature":{' } } },
    include: { character: true },
  });
}

provideAnimalHurt(async (deps, campaignId, entry) => {
  const prisma = deps.ctx.prisma;
  const target = await prisma.token.findUnique({ where: { id: entry.targetTokenId! } });
  if (!target) return;
  const dogs = await dogsOnScene(deps, target.sceneId);
  if (dogs.length === 0) return;
  const attackerId = await damageAttacker(prisma, campaignId, entry);
  const attacker = attackerId ? await prisma.token.findUnique({ where: { id: attackerId } }) : null;
  if (!attacker || attacker.id === target.id) return;
  const who = creatureMemoryKey(attacker);
  const combat = await loadCombat(prisma, target.sceneId);
  for (const dog of dogs) {
    const card = dog.character;
    const creature = card ? parseCharacterData(card.data, deps.ctx.cpred).creature : null;
    if (!card || !creature || attacker.id === dog.id) continue;
    const ownerCard = creature.ownerCharacterId;
    let cause: Exclude<CreatureMemoryCause, 'gm'> | null = null;
    if (target.id === dog.id) cause = 'hurt-dog';
    else if (ownerCard && target.characterId === ownerCard) cause = 'hurt-owner';
    else if (combat && !isPackFigure(toTokenView(attacker, true))) {
      // Walka u boku pana: obcy uderzył kogoś, kto w tej walce zranił psa albo pana.
      const owner = ownerCard
        ? await prisma.token.findFirst({
            where: { sceneId: target.sceneId, characterId: ownerCard },
            select: { id: true },
          })
        : null;
      for (const hurtOne of [dog.id, ...(owner ? [owner.id] : [])]) {
        if ((await fightWounders(prisma, campaignId, combat, hurtOne)).has(target.id)) {
          cause = 'fought-beside';
          break;
        }
      }
    }
    if (cause) await rememberForDog(deps, card, { who, label: attacker.name, cause });
  }
});

provideAnimalHealed(async (deps, _campaignId, patientTokenId, healer) => {
  const patient = await deps.ctx.prisma.token.findUnique({
    where: { id: patientTokenId },
    include: { character: true },
  });
  if (!patient?.character) return;
  await rememberForDog(deps, patient.character, { ...healer, cause: 'healed' });
});

/**
 * MG dopisuje osobę z karty kampanii do pamięci psa albo kasuje wpis (88b).
 * Pamięć widzi tylko MG (decyzja z 20.12), więc i tylko on ją zmienia.
 */
export const animalMemoryEvent = defineEvent<AnimalMemoryPayload>({
  name: 'animal:memory',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    const { card, data } = await requireOwnAnimal(deps, campaign.id, user, payload?.characterId);
    if (payload?.op === 'remember') {
      const feeling: unknown = payload.feeling;
      if (!isCreatureFeeling(feeling) || typeof payload.personId !== 'string') {
        throw new RealtimeError('BAD_REQUEST');
      }
      const person = await deps.ctx.prisma.character.findUnique({
        where: { id: payload.personId },
      });
      if (!person || person.campaignId !== campaign.id) {
        throw new RealtimeError('CHARACTER_NOT_FOUND');
      }
      if (person.id === card.id || person.id === data.creature!.ownerCharacterId) {
        throw new RealtimeError('ANIMAL_MEMORY_SELF');
      }
      await rememberForDog(deps, card, {
        who: creatureMemoryKey({ id: '', characterId: person.id }),
        label: person.name,
        cause: 'gm',
        feeling,
      });
      return;
    }
    if (payload?.op === 'forget') {
      if (typeof payload.who !== 'string') throw new RealtimeError('BAD_REQUEST');
      const brain = await syncAnimalBrain(deps, card);
      const before = brain?.data.animal?.memory ?? [];
      if (!brain || !before.some((row) => row.who === payload.who)) return;
      await saveMemory(deps, campaign.id, brain, forgetPerson(before, payload.who));
      return;
    }
    throw new RealtimeError('BAD_REQUEST');
  },
});
