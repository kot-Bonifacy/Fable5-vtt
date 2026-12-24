import type { CreatureNoise, ScenePoint } from '@vtt/shared';
import {
  CREATURE_NOISE_COOLDOWN_MS,
  CREATURE_NOISE_HEAR_M,
  buildNoiseSchema,
  compileNoisePrompt,
  creatureNoiseReflex,
  describeCreatureNoise,
  metresPerPixel,
  parseCharacterData,
  parseNoiseDecision,
  tokenCentre,
  tokenTableName,
} from '@vtt/shared';
import type { Scene, Token } from '../generated/prisma/client.js';
import { sheetTurnForfeit } from '../sheets.js';
import { animalOwnerUser, detached, seatedAtTable, syncAnimalBrain } from './animal-brain.js';
import { rememberHeard } from './animal-heard.js';
import { provideAnimalNoise } from './animal-hooks.js';
import { askAnimal } from './animal-mind.js';
import { isPackFigure } from './animal-senses.js';
import { postAnimalVoice } from './animals.js';
import { logBotDecision } from './bot-runtime.js';
import { readTokenStatuses } from './combat-rows.js';
import type { RealtimeDeps } from './registry.js';
import { toSceneView } from './scene-rows.js';
import { toTokenView } from './token-rows.js';

/**
 * Pies słyszy huk (etap 88a, decyzja MG z 20.12.2026): strzał z broni palnej
 * albo wybuch w promieniu `CREATURE_NOISE_HEAR_M` od psa w trybie
 * „Samodzielnie”. Pies odzywa się od razu głosem i gestem — model wybiera je
 * z enumów, bez modelu odruch charakteru — a zdanie o huku czeka w
 * `animal-heard.ts` na prompt jego najbliższej tury. Nóg ani zębów huk nie
 * rusza: CP RED nie daje akcji poza turą.
 *
 * Pies prowadzony ręką milczy (głosem steruje wtedy MG), schowany przez MG
 * i leżący też. Huk słychać przez ściany — odległość, nie linia wzroku.
 */

/** Ostatnia reakcja psa na huk — po id figury. */
const reactedAt = new Map<string, number>();

/** Pytania do modelu w toku — testy czekają na nie `animalNoiseSettled`. */
const pending = new Set<Promise<void>>();

export function forgetNoiseCooldown(): void {
  reactedAt.clear();
}

export async function animalNoiseSettled(): Promise<void> {
  while (pending.size > 0) await Promise.all([...pending]);
}

function metresTo(scene: Scene, from: ScenePoint, to: ScenePoint): number {
  return Math.hypot(from.x - to.x, from.y - to.y) * metresPerPixel(toSceneView(scene));
}

provideAnimalNoise(async (deps, campaignId, scene, event) => {
  const dogs = await deps.ctx.prisma.token.findMany({
    where: { sceneId: scene.id, character: { data: { contains: '"creature"' } } },
    include: { character: true },
  });
  for (const row of dogs) {
    const { character: card, ...token } = row;
    if (!card?.ownerId || token.id === event.attacker.id || token.hidden) continue;
    const creature = parseCharacterData(card.data, deps.ctx.cpred).creature;
    if (creature?.mode !== 'auto') continue;
    if (sheetTurnForfeit(readTokenStatuses(token.statuses)) !== null) continue;
    const sceneView = toSceneView(scene);
    const ear = tokenCentre(toTokenView(token, true), sceneView);
    const distanceM = Math.min(metresTo(scene, ear, event.origin), metresTo(scene, ear, event.aim));
    if (distanceM > CREATURE_NOISE_HEAR_M) continue;
    const owner = await animalOwnerUser(deps, card);
    if (!owner || !(await seatedAtTable(deps, campaignId, owner.id))) continue;
    const brain = await syncAnimalBrain(deps, card);
    if (!brain?.row.active || brain.row.archived) continue;

    const shooterView = toTokenView(event.attacker, false);
    const ownerToken = creature.ownerCharacterId
      ? await deps.ctx.prisma.token.findFirst({
          where: { sceneId: scene.id, characterId: creature.ownerCharacterId },
          select: { id: true },
        })
      : null;
    const noise: CreatureNoise = {
      name: card.name,
      temperament: creature.temperament,
      quiet: creature.quiet,
      kind: event.blast ? 'blast' : 'shot',
      distanceM: Math.max(1, distanceM),
      // Strzelca schowanego przez MG pies „nie widzi” — słyszy tylko huk.
      shooter: event.attacker.hidden
        ? null
        : {
            label: tokenTableName(event.attacker, event.attacker.name),
            pack: isPackFigure(shooterView),
            owner:
              creature.ownerCharacterId !== null &&
              event.attacker.characterId === creature.ownerCharacterId,
          },
      atHerd: event.targetTokenIds.some((id) => id === token.id || id === ownerToken?.id),
      lessons: brain.data.lessons.filter((lesson) => lesson.enabled).map((lesson) => lesson.text),
    };
    rememberHeard(token.id, describeCreatureNoise(noise));
    const now = Date.now();
    if (now - (reactedAt.get(token.id) ?? 0) < CREATURE_NOISE_COOLDOWN_MS) continue;
    reactedAt.set(token.id, now);
    const work = react(detached(deps), campaignId, token, brain.row, owner.id, noise)
      .catch((error: unknown) =>
        deps.log.warn({ err: error, tokenId: token.id }, 'animal noise reaction failed'),
      )
      .finally(() => pending.delete(work));
    pending.add(work);
  }
});

async function react(
  deps: RealtimeDeps,
  campaignId: string,
  token: Token,
  brain: { id: string; name: string },
  authorId: string,
  noise: CreatureNoise,
): Promise<void> {
  const asked = await askAnimal(deps, {
    campaignId,
    botId: brain.id,
    prompt: compileNoisePrompt(noise),
    schema: buildNoiseSchema(noise),
    parse: (raw) => parseNoiseDecision(raw, noise),
    signal: new AbortController().signal,
  });
  const decision = asked.decision ?? creatureNoiseReflex(noise);
  void logBotDecision(deps, {
    kind: 'animal-noise',
    campaignId,
    botId: brain.id,
    botName: brain.name,
    noise: describeCreatureNoise(noise),
    raw: asked.raw,
    error: asked.error,
    reflex: asked.decision ? false : (asked.detail ?? true),
    decision,
    tookMs: asked.tookMs,
  });
  if (decision.sound === 'none' && decision.body === 'none') return;
  // Zanim model odpowiedział, pies mógł paść albo zniknąć ze sceny.
  const now = await deps.ctx.prisma.token.findUnique({
    where: { id: token.id },
    include: { character: true },
  });
  if (!now?.character || now.hidden || now.sceneId !== token.sceneId) return;
  if (sheetTurnForfeit(readTokenStatuses(now.statuses)) !== null) return;
  const creature = parseCharacterData(now.character.data, deps.ctx.cpred).creature;
  if (creature?.mode !== 'auto') return;
  await postAnimalVoice(deps, {
    card: now.character,
    species: creature.species,
    sound: decision.sound,
    body: decision.body,
    authorId,
    tokenId: now.id,
    sceneId: now.sceneId,
  });
}
