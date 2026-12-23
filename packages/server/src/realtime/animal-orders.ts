import type {
  AnimalCommandPayload,
  AnimalCommandResult,
  AnimalModePayload,
  CheckCallEntry,
  CreatureCommandKind,
  SessionUser,
} from '@vtt/shared';
import {
  CREATURE_COMMAND_LABELS,
  ROLE_GM,
  applyCreatureCommand,
  cpredCommandGate,
  cpredCommandRequest,
  cpredSheetWoundState,
  cpredWithCommandCheck,
  creatureCommandTakesTarget,
  detectCreatureCommand,
  isCheckCallOpen,
  isCreatureCommandKind,
  isCreatureMode,
  parseCharacterData,
  tokenTableName,
} from '@vtt/shared';
import type { Character, Scene, Token } from '../generated/prisma/client.js';
import { sheetTurnForfeit } from '../sheets.js';
import { requireOwnAnimal, syncAnimalBrain, updateCreature } from './animal-brain.js';
import { fightAttacks } from './animal-fight.js';
import { animalOrdered, animalRoamingMode } from './animal-roam.js';
import { isPackFigure } from './animal-senses.js';
import { animalModeChanged } from './animal-turn.js';
import { createCheckCall, emitCheckCallUpdate } from './checks.js';
import { findCombatantForToken, readTokenStatuses, type CombatRow } from './combat.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { getActiveScene } from './scenes.js';
import { currentTargetOf } from './target.js';
import { fetchSceneTokensFor } from './token-rows.js';

/**
 * Rozkazy dla psa i przełącznik trybu (etap 83d).
 *
 * Dwie drogi, jeden skutek: wiersz „Rozkaz” w belce (`animal:command`) i wiersz
 * czatu właściciela („Reks, bierz go!”). Poza walką pies słucha od razu;
 * w walce rozkaz — także MG (decyzja z 12.12.2026) — wystawia **właścicielowi**
 * wezwanie do Testu INT + Opieka nad zwierzętami, jedno na rundę. „Cicho”
 * i „Wolny” idą bez Testu. Do rzutu pies działa według poprzedniego rozkazu.
 *
 * Rozkaz żyje na karcie psa (`creature.order`), więc przeżywa restart serwera.
 */

/** Adres rozkazu na zapisanym wezwaniu — nigdy z drutu. */
export interface AnimalOrderAddress {
  characterId: string;
  command: CreatureCommandKind;
  targetId?: string;
}

export function isAnimalOrderAddress(raw: unknown): raw is AnimalOrderAddress {
  if (typeof raw !== 'object' || raw === null) return false;
  const value = raw as Record<string, unknown>;
  return (
    typeof value.characterId === 'string' &&
    isCreatureCommandKind(value.command) &&
    (value.targetId === undefined || typeof value.targetId === 'string')
  );
}

interface DogOnScene {
  token: Token;
  scene: Scene;
  /** Trwająca walka (runda ≥ 1), w której pies bierze udział. */
  combat: CombatRow | null;
}

async function dogOnScene(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
): Promise<DogOnScene | null> {
  const scene = await getActiveScene(deps.ctx.prisma, campaignId);
  if (!scene) return null;
  const token = await deps.ctx.prisma.token.findFirst({
    where: { sceneId: scene.id, characterId },
  });
  if (!token) return null;
  const found = await findCombatantForToken(deps.ctx.prisma, scene.id, token.id);
  return { token, scene, combat: found && found.combat.round >= 1 ? found.combat : null };
}

/**
 * Cel rozkazu tak, jak go widzi rozkazujący: figura spoza jego widoku odmawia
 * się jak nieistniejąca, a na stado psa poszczuć się nie da.
 */
async function requireOrderTarget(
  deps: RealtimeDeps,
  user: SessionUser,
  dog: DogOnScene,
  command: CreatureCommandKind,
  targetId: string,
): Promise<string> {
  const seen = await fetchSceneTokensFor(deps.ctx.prisma, deps.ctx.cpred, dog.scene, user);
  const target = seen.find((row) => row.id === targetId);
  if (!target || target.container || target.id === dog.token.id) {
    throw new RealtimeError('TOKEN_NOT_FOUND');
  }
  if (command === 'attack' && isPackFigure(target)) throw new RealtimeError('ANIMAL_BAD_TARGET');
  return target.id;
}

/** Stare, nierzucone wezwanie tego psa schodzi — nowy rozkaz je zastępuje. */
async function withdrawOpenCall(
  deps: RealtimeDeps,
  campaignId: string,
  dogId: string,
  byName: string,
): Promise<void> {
  const rows = await deps.ctx.prisma.chatMessage.findMany({
    where: {
      campaignId,
      kind: 'check',
      AND: [{ payload: { contains: '"animalOrder"' } }, { payload: { contains: dogId } }],
    },
    orderBy: { id: 'desc' },
    take: 5,
    select: { id: true, payload: true },
  });
  for (const row of rows) {
    const entry = JSON.parse(row.payload ?? '{}') as CheckCallEntry;
    const address = entry.system?.animalOrder;
    if (!isCheckCallOpen(entry)) continue;
    if (!isAnimalOrderAddress(address) || address.characterId !== dogId) continue;
    entry.cancelled = { byName };
    await emitCheckCallUpdate(deps, campaignId, row.id, entry);
  }
}

/** Wspólny środek obu dróg: odmowy, Test albo od razu zapis rozkazu. */
async function giveCommand(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  card: Character,
  command: CreatureCommandKind,
  pickTarget: (dog: DogOnScene) => Promise<string | undefined>,
): Promise<AnimalCommandResult> {
  const data = parseCharacterData(card.data, deps.ctx.cpred);
  const creature = data.creature;
  if (!creature) throw new RealtimeError('NOT_AN_ANIMAL');
  if (creature.mode !== 'auto') throw new RealtimeError('ANIMAL_MANUAL');
  const dog = await dogOnScene(deps, campaignId, card.id);
  if (dog && sheetTurnForfeit(readTokenStatuses(dog.token.statuses)) !== null) {
    throw new RealtimeError('ANIMAL_DOWN');
  }
  const targetId = dog && creatureCommandTakesTarget(command) ? await pickTarget(dog) : undefined;
  const combat = dog?.combat ? { combatKey: dog.combat.id, round: dog.combat.round } : null;
  const gate = cpredCommandGate(creature, combat, cpredSheetWoundState(data), command);
  const owner = creature.ownerCharacterId
    ? await deps.ctx.prisma.character.findUnique({ where: { id: creature.ownerCharacterId } })
    : null;

  if (gate.kind === 'test' && owner?.ownerId) {
    await withdrawOpenCall(deps, campaignId, card.id, user.name);
    const target = targetId
      ? await deps.ctx.prisma.token.findUnique({ where: { id: targetId } })
      : null;
    await createCheckCall(deps, {
      campaignId,
      user,
      characterId: owner.id,
      request: cpredCommandRequest(),
      frame: { dv: gate.dv, modifier: 0, visibility: 'public' },
      prompt: `${card.name}: ${CREATURE_COMMAND_LABELS[command]}${
        target ? ` → ${tokenTableName(target, target.name)}` : ''
      }`,
      animalOrder: { characterId: card.id, command, ...(targetId ? { targetId } : {}) },
      // Na karcie „wzywa” postać, nie konto (04.11.2026) — albo MG swoim imieniem.
      ...(user.role === ROLE_GM ? {} : { calledByName: owner.name }),
    });
    return { outcome: 'test' };
  }
  const obeys = gate.kind === 'settled' ? gate.obeys : true;
  await updateCreature(deps, card.id, (current) => ({
    ...current,
    ...applyCreatureCommand(current, command, { obeys, ...(targetId ? { targetId } : {}) }),
  }));
  // Poza walką pies rusza od razu (83e); w walce rozkaz czeka na jego turę.
  await animalOrdered(deps, campaignId, card.id, command);
  return { outcome: 'done' };
}

/**
 * Rzut właściciela z kubka rozstrzyga rozkaz. Wynik zostaje na karcie do końca
 * rundy (jeden Test na rundę), a gdy walka w międzyczasie się skończyła — pies
 * słucha, bo poza walką słucha zawsze.
 */
export async function settleAnimalOrder(
  deps: RealtimeDeps,
  campaignId: string,
  address: AnimalOrderAddress,
  success: boolean,
): Promise<void> {
  const combat = (await dogOnScene(deps, campaignId, address.characterId))?.combat ?? null;
  const obeys = combat ? success : true;
  await updateCreature(deps, address.characterId, (creature) => {
    const next = {
      ...creature,
      ...applyCreatureCommand(creature, address.command, {
        obeys,
        ...(address.targetId ? { targetId: address.targetId } : {}),
      }),
    };
    return combat
      ? cpredWithCommandCheck(next, { combatKey: combat.id, round: combat.round }, success)
      : next;
  });
  await animalOrdered(deps, campaignId, address.characterId, address.command);
}

/** `animal:command` — wiersz „Rozkaz” w belce, droga pewna. */
export const animalCommandEvent = defineEvent<AnimalCommandPayload, AnimalCommandResult>({
  name: 'animal:command',
  handler: async ({ deps, socket, user, payload }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    const command: unknown = payload?.command;
    if (!isCreatureCommandKind(command)) throw new RealtimeError('BAD_REQUEST');
    const { card } = await requireOwnAnimal(deps, campaign.id, user, payload?.characterId);
    const targetId: unknown = payload?.targetTokenId;
    if (targetId !== undefined && typeof targetId !== 'string') {
      throw new RealtimeError('BAD_REQUEST');
    }
    return giveCommand(deps, campaign.id, user, card, command, async (dog) =>
      targetId === undefined ? undefined : requireOrderTarget(deps, user, dog, command, targetId),
    );
  },
});

/** Cel „Bierz go!” z czatu: w kogo mierzy pan, a jak w nikogo — kogo ostatnio atakował. */
async function spokenTarget(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  dog: DogOnScene,
  command: CreatureCommandKind,
  ownerCharacterId: string | null,
): Promise<string | undefined> {
  // „Reks, pilnuj!” bez wskazania to „pilnuj mnie”.
  if (command !== 'attack' || !ownerCharacterId) return undefined;
  const owner = await deps.ctx.prisma.token.findFirst({
    where: { sceneId: dog.scene.id, characterId: ownerCharacterId },
    select: { id: true },
  });
  if (!owner) return undefined;
  const attacked = dog.combat
    ? (await fightAttacks(deps.ctx.prisma, campaignId, dog.combat))
        .filter((attack) => attack.attackerTokenId === owner.id)
        .flatMap((attack) => attack.targetTokenIds)
        .reverse()
    : [];
  const aimed = currentTargetOf(owner.id);
  for (const id of [...(aimed ? [aimed] : []), ...attacked]) {
    try {
      const target = await deps.ctx.prisma.token.findUnique({ where: { id } });
      if (!target || sheetTurnForfeit(readTokenStatuses(target.statuses)) !== null) continue;
      return await requireOrderTarget(deps, user, dog, command, id);
    } catch (error) {
      if (!(error instanceof RealtimeError)) throw error;
    }
  }
  return undefined;
}

/**
 * Wiersz czatu, który jest rozkazem. Słucha się właściciela i MG; cudze „Reks,
 * bierz go!” zostaje zwykłą rozmową. Cicho: wiersz już padł, a pies w trybie
 * „Ręcznie” albo leżący po prostu nie reaguje.
 */
export async function hearAnimalCommand(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  text: string,
): Promise<void> {
  const dogs = await deps.ctx.prisma.character.findMany({
    where: {
      campaignId,
      data: { contains: '"creature"' },
      ...(user.role === ROLE_GM ? {} : { ownerId: user.id }),
    },
  });
  for (const card of dogs) {
    const command = detectCreatureCommand(text, card.name);
    const creature = command ? parseCharacterData(card.data, deps.ctx.cpred).creature : null;
    if (!command || creature?.mode !== 'auto') continue;
    try {
      await giveCommand(deps, campaignId, user, card, command, (dog) =>
        spokenTarget(deps, campaignId, user, dog, command, creature.ownerCharacterId),
      );
    } catch (error) {
      if (!(error instanceof RealtimeError)) throw error;
      deps.log.info({ code: error.code, characterId: card.id }, 'spoken animal command ignored');
    }
    return;
  }
}

/** `animal:mode` — „✋ Ręcznie / 🐾 Samodzielnie”, właściciel i MG. */
export const animalModeEvent = defineEvent<AnimalModePayload>({
  name: 'animal:mode',
  handler: async ({ deps, socket, user, payload }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    const mode: unknown = payload?.mode;
    if (!isCreatureMode(mode)) throw new RealtimeError('BAD_REQUEST');
    const { card, data } = await requireOwnAnimal(deps, campaign.id, user, payload?.characterId);
    // Psa bez gracza prowadzi MG ręką — pies stróżujący NPC-a jest poza zakresem 83.
    if (mode === 'auto' && (!card.ownerId || !data.creature!.ownerCharacterId)) {
      throw new RealtimeError('ANIMAL_NO_OWNER');
    }
    if (data.creature!.mode === mode) return;
    const saved = await updateCreature(deps, card.id, (creature) => ({ ...creature, mode }));
    if (!saved) return;
    await syncAnimalBrain(deps, saved);
    await animalModeChanged(deps, campaign.id, card.id, mode === 'auto');
    await animalRoamingMode(deps, campaign.id, card.id, mode === 'auto');
  },
});
