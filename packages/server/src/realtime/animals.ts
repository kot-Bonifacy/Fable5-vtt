import { randomInt } from 'node:crypto';
import type {
  AnimalBuyPayload,
  AnimalBuyResult,
  AnimalLogEntry,
  AnimalTemperamentPayload,
  AnimalVoicePayload,
  CreatureBody,
  CreatureSound,
  CreatureSpecies,
  CreatureTemperament,
} from '@vtt/shared';
import {
  CPRED_ANIMALS_PER_OWNER,
  CREATURE_SPECIES_LABELS,
  CREATURE_TEMPERAMENT_LABELS,
  LEDGER_KIND_LABELS,
  ROLE_GM,
  composeCreatureLine,
  cpredAnimalEntrySpecies,
  cpredAnimalSheet,
  cpredSheetHpMax,
  cpredVehicleQuote,
  formatEddies,
  isCreatureBody,
  isCreatureSound,
  isCreatureTemperament,
  mergeCharacterData,
  readCpredCreature,
  readCreatureName,
  tokenCondition,
} from '@vtt/shared';
import type { Character, Prisma } from '../generated/prisma/client.js';
import { emitCharacterUpsert, refuseAwaitingGm, toCharacterView } from './character-io.js';
import { broadcastChatMessage, insertChatMessage } from './chat-io.js';
import { refuseInCombat } from './combat-lock.js';
import { campaignEntry } from './compendium.js';
import { postEconomyCard, requireWallet } from './economy.js';
import { conditionsOf } from './inventory.js';
import { requireVehicleCounter, withCampaignLock } from './merchant.js';
import { requireOwnAnimal, syncAnimalBrain } from './animal-brain.js';
import { refuseAnimalCard } from './animal-guard.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { getActiveScene } from './scenes.js';
import { createCharacterToken, emitTokensOfCharacter, toTokenView } from './tokens.js';
import { payAtCounter, requireCatalogPurchase, requireExpectPrice } from './vehicle-shop.js';

/**
 * Pies na stole (etap 83c1, zlecenie MG z 11.12.2026): zakup, głos i charakter.
 *
 * Pies to **karta z polem `creature`** (`cpredAnimalSheet`) z tym samym
 * właścicielem-graczem co postać, która go kupiła, i jedną figurą. Dzięki temu
 * „pełna kontrola” jest za darmo: gracz rusza figurą psa, atakuje Kłami i dostaje
 * jego turę w walce jak każdej swojej figury. Czego pies nie robi, pilnują
 * blokady `ANIMAL_*` na ścieżkach chromu, ekwipunku, handlu, Sieci, foteli i PD
 * (`refuseAnimal` niżej).
 */

type Tx = Prisma.TransactionClient;

/** Psy, które ta postać już ma (`creature.ownerCharacterId`). */
async function dogsOf(tx: Tx, campaignId: string, ownerCharacterId: string): Promise<number> {
  const rows = await tx.character.findMany({
    where: { campaignId, data: { contains: '"creature"' } },
    select: { data: true },
  });
  let count = 0;
  for (const row of rows) {
    let raw: unknown;
    try {
      raw = (JSON.parse(row.data) as { creature?: unknown }).creature;
    } catch {
      continue;
    }
    if (readCpredCreature(raw)?.ownerCharacterId === ownerCharacterId) count += 1;
  }
  return count;
}

/**
 * Figura psa obok figury kupującego na aktywnej scenie. Ciche, gdy kupujący na
 * niej nie stoi — karta czeka wtedy w „Postaciach”, a figurę stawia MG albo
 * przejście drużyny na nową scenę (`bringPartyToScene`).
 */
async function placeBesideOwner(
  deps: RealtimeDeps,
  campaignId: string,
  ownerCardId: string,
  dog: Character,
): Promise<string | null> {
  try {
    const scene = await getActiveScene(deps.ctx.prisma, campaignId);
    if (!scene) return null;
    const owner = await deps.ctx.prisma.token.findFirst({
      where: { sceneId: scene.id, characterId: ownerCardId },
      select: { x: true, y: true },
    });
    if (!owner) return null;
    const token = await createCharacterToken(deps, campaignId, scene, dog, false, owner);
    return token.id;
  } catch (error) {
    deps.log.error({ err: error, characterId: dog.id }, 'dog placement failed');
    return null;
  }
}

/**
 * Zakup psa — `animal:buy`, wzorem `vehicle:buy`: portfel karty, poza walką,
 * Kompendium (bramki „Kup: wszędzie” i poziomu sklepu) albo lada handlarza
 * z kategorią „Zwierzęta”. Imię i charakter jadą w żądaniu — okno „Nowy pies”
 * stoi przed zapłatą, więc nie ma psa bez imienia. Jeden pies na postać.
 */
export const animalBuyEvent = defineEvent<AnimalBuyPayload, AnimalBuyResult>({
  name: 'animal:buy',
  handler: async ({ deps, socket, user, payload }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    const prisma = deps.ctx.prisma;
    const buyer = await requireWallet(deps, campaign.id, user, payload?.characterId);
    refuseAwaitingGm(buyer, user);
    // Pies nie kupuje psa (ani niczego innego) — nie ma portfela.
    refuseAnimalCard(deps.ctx.cpred, buyer, 'gear');
    await refuseInCombat(prisma, campaign.id, user);
    const entry = await campaignEntry(
      deps,
      campaign.id,
      typeof payload?.entryId === 'string' ? payload.entryId : '',
    );
    if (!entry) throw new RealtimeError('ENTRY_NOT_FOUND');
    const species = cpredAnimalEntrySpecies(entry);
    if (!species) throw new RealtimeError('NOT_PURCHASABLE');
    const name = readCreatureName(payload?.name);
    if (!name) throw new RealtimeError('BAD_NAME');
    const temperament: unknown = payload?.temperament;
    if (!isCreatureTemperament(temperament)) throw new RealtimeError('BAD_REQUEST');
    const expectPrice = requireExpectPrice(payload?.expectPrice);
    const atCounter = payload?.merchantId !== undefined;
    if (!atCounter) await requireCatalogPurchase(deps, campaign.id, user, entry);

    const outcome = await withCampaignLock(campaign.id, () =>
      prisma.$transaction(async (tx) => {
        if ((await dogsOf(tx, campaign.id, buyer.id)) >= CPRED_ANIMALS_PER_OWNER) {
          throw new RealtimeError('ANIMAL_LIMIT');
        }
        const counter = atCounter
          ? await requireVehicleCounter(
              deps,
              tx,
              socket,
              campaign.id,
              payload?.merchantId,
              buyer.id,
              entry,
            )
          : null;
        const paid = await payAtCounter(
          deps,
          tx,
          campaign.id,
          user,
          buyer.id,
          counter,
          expectPrice,
          `${entry.name} „${name}”`,
          (options) => cpredVehicleQuote(entry, options),
        );
        const dog = await tx.character.create({
          data: {
            campaignId: campaign.id,
            name,
            // Właściciel psa to właściciel karty, która za niego zapłaciła —
            // gracz dostaje jego figurę i turę jak każdej swojej. MG kupujący
            // NPC-owi daje psa bez gracza (prowadzi go sam).
            ownerId: buyer.ownerId,
            data: JSON.stringify(cpredAnimalSheet(species, temperament, buyer.id)),
          },
        });
        return { ...paid, counter, dog };
      }),
    );

    for (const id of [outcome.card.id, ...(outcome.counter ? [outcome.counter.card.id] : [])]) {
      const saved = await prisma.character.findUniqueOrThrow({ where: { id } });
      await emitCharacterUpsert(deps, campaign.id, toCharacterView(saved, deps.ctx.cpred));
      await emitTokensOfCharacter(deps, campaign.id, saved);
    }
    await emitCharacterUpsert(deps, campaign.id, toCharacterView(outcome.dog, deps.ctx.cpred));
    // Etap 83d: mózg psa — profil bota, który widzi i zatrzymuje MG.
    await syncAnimalBrain(deps, outcome.dog);
    const tokenId = await placeBesideOwner(deps, campaign.id, outcome.card.id, outcome.dog);

    const where = outcome.counter ? ` u: ${outcome.counter.name}` : '';
    await postEconomyCard(
      deps,
      campaign.id,
      user,
      {
        title: `${LEDGER_KIND_LABELS.purchase} — ${entry.name}`,
        lines: [
          `${outcome.card.name} — ${entry.name} „${name}” (${CREATURE_SPECIES_LABELS[species].toLowerCase()}, ${CREATURE_TEMPERAMENT_LABELS[temperament]})${where} · −${formatEddies(outcome.quote.price)} ed · saldo ${formatEddies(outcome.balance)} ed`,
          ...(outcome.discount > 0
            ? [`Targ Fixera −${outcome.discount}% · cena ${formatEddies(outcome.quote.listed)} ed`]
            : []),
          tokenId
            ? `${name} stoi obok: ${outcome.card.name}.`
            : `Karta psa czeka w „Postaciach” — figura stanie na mapie z drużyną.`,
        ],
      },
      [outcome.card.ownerId],
    );
    return {
      characterId: outcome.dog.id,
      tokenId,
      balance: outcome.balance,
      price: outcome.quote.price,
    };
  },
});

/** Najczęściej co tyle jeden pies szczeka z belki — sito na przytrzymany klawisz. */
export const ANIMAL_VOICE_COOLDOWN_MS = 1_000;
const lastVoice = new Map<string, number>();

/**
 * Wiersz `animal` ze słownika gatunku — z belki właściciela i z decyzji psa
 * w trybie „Samodzielnie” (83d). Cisza bez gestu nie zostawia wiersza.
 */
export async function postAnimalVoice(
  deps: RealtimeDeps,
  voice: {
    card: Character;
    species: CreatureSpecies;
    sound: CreatureSound;
    body: CreatureBody;
    authorId: string;
    tokenId: string | null;
    sceneId: string | null;
  },
): Promise<void> {
  const { card, species, sound, body } = voice;
  // Wariant wiersza to nie kość — losuje się poza skryptem kości testów.
  const line = composeCreatureLine(species, { sound, body }, (sides) => randomInt(1, sides + 1));
  if (!line) return;
  const entry: AnimalLogEntry = {
    characterId: card.id,
    tokenId: voice.tokenId,
    species,
    sound,
    body,
    portraitUrl: card.portraitUrl,
  };
  const message = await insertChatMessage(deps.ctx.prisma, {
    campaignId: card.campaignId,
    authorId: voice.authorId,
    kind: 'animal',
    text: line,
    payload: JSON.stringify(entry),
    sceneId: voice.sceneId,
    speakerName: card.name,
  });
  broadcastChatMessage(deps, card.campaignId, message);
}

/**
 * Głos psa — `animal:voice { sound, body }` (83c1). Serwer **nie przyjmuje
 * tekstu**: wiersz składa `composeCreatureLine` ze słownika gatunku, losując
 * wariant RNG serwera. Wiersz `animal` jest jawny jak `say`; dymek rysuje
 * klient, który ma figurę psa (`tokenId`). Leżący albo martwy pies milczy.
 */
export const animalVoiceEvent = defineEvent<AnimalVoicePayload>({
  name: 'animal:voice',
  handler: async ({ deps, socket, user, payload }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    // Szczekanie należy do gry — w poczekalni gracz pisze, ale pies śpi.
    if (user.role !== ROLE_GM && socket.data.atTable !== true) {
      throw new RealtimeError('SESSION_NOT_RUNNING');
    }
    const sound: unknown = payload?.sound;
    const body: unknown = payload?.body;
    if (!isCreatureSound(sound) || !isCreatureBody(body)) throw new RealtimeError('BAD_REQUEST');
    if (sound === 'none' && body === 'none') throw new RealtimeError('BAD_REQUEST');
    const { card, data } = await requireOwnAnimal(deps, campaign.id, user, payload?.characterId);
    const creature = data.creature!;

    const now = Date.now();
    if (now - (lastVoice.get(card.id) ?? 0) < ANIMAL_VOICE_COOLDOWN_MS) {
      throw new RealtimeError('TOO_FAST');
    }

    // Figura psa: na scenie, którą mówiący ogląda, inaczej na aktywnej.
    const sceneId: string | null = socket.data.viewedSceneId ?? null;
    const tokens = await deps.ctx.prisma.token.findMany({ where: { characterId: card.id } });
    const token =
      tokens.find((row) => row.sceneId === sceneId) ??
      (await (async () => {
        const active = await getActiveScene(deps.ctx.prisma, campaign.id);
        return tokens.find((row) => row.sceneId === active?.id) ?? null;
      })());
    if (token) {
      const condition = tokenCondition(
        {
          statuses: toTokenView(token, true).statuses,
          hp: { current: data.hpCurrent, max: cpredSheetHpMax(data) },
        },
        conditionsOf(deps.ctx.statuses.list),
      );
      if (condition === 'down' || condition === 'dead') throw new RealtimeError('ANIMAL_SILENT');
    } else if (data.hpCurrent < 1) {
      throw new RealtimeError('ANIMAL_SILENT');
    }

    lastVoice.set(card.id, now);
    await postAnimalVoice(deps, {
      card,
      species: creature.species,
      sound,
      body,
      authorId: user.id,
      tokenId: token?.id ?? null,
      sceneId: token?.sceneId ?? sceneId,
    });
  },
});

/**
 * Charakter psa zmienia wyłącznie MG (decyzja z 11.12) — osobnym zdarzeniem,
 * bo `creature` nie jedzie łatą karty (stan rozkazu pisze serwer).
 */
export const animalTemperamentEvent = defineEvent<AnimalTemperamentPayload>({
  name: 'animal:temperament',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    const temperament: unknown = payload?.temperament;
    if (!isCreatureTemperament(temperament)) throw new RealtimeError('BAD_REQUEST');
    const { card, data } = await requireOwnAnimal(deps, campaign.id, user, payload?.characterId);
    const next: CreatureTemperament = temperament;
    if (data.creature!.temperament === next) return;
    const saved = await deps.ctx.prisma.character.update({
      where: { id: card.id },
      data: {
        data: JSON.stringify(
          mergeCharacterData(data, { creature: { ...data.creature!, temperament: next } }),
        ),
      },
    });
    await emitCharacterUpsert(deps, campaign.id, toCharacterView(saved, deps.ctx.cpred));
    await syncAnimalBrain(deps, saved);
  },
});
