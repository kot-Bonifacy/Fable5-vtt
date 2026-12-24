import { randomInt } from 'node:crypto';
import type {
  BotActionTraceBroadcast,
  BotProfileData,
  CpredCharacterData,
  CreatureBody,
  CreatureCommandKind,
  CreatureDecision,
  CreatureSound,
  ScenePoint,
  SessionUser,
  TokenView,
} from '@vtt/shared';
import {
  CPRED_MELEE_REACH_M,
  CREATURE_FOLLOW_DISTANCE_M,
  CREATURE_IDLE_REACH_M,
  CREATURE_SEARCH_RADIUS_M,
  creatureFollowsOwner,
  creatureQuietSound,
  defaultCreatureExpression,
  metresBetweenTokens,
  metresForRules,
  metresPerPixel,
  parseCharacterData,
  pointAlongRoute,
  reachMetresBetweenTokens,
  tokenCentre,
  tokenDisposition,
} from '@vtt/shared';
import type { BotProfile, Character, Scene, Token } from '../generated/prisma/client.js';
import { sheetMovementBlock, sheetTurnForfeit } from '../sheets.js';
import {
  animalOwnerUser,
  detached,
  seatedAtTable,
  syncAnimalBrain,
  updateCreature,
} from './animal-brain.js';
import { provideAnimalHandMoved, provideAnimalOwnerMoved } from './animal-hooks.js';
import {
  actAsDog,
  besideFigure,
  dogRefusalText,
  lookAround,
  planDogRoute,
  type DogScene,
} from './animal-senses.js';
import { animalFrameMs, walkDogRoute } from './animal-walk.js';
import { postAnimalVoice } from './animals.js';
import { loadCombat, readTokenStatuses } from './combat-rows.js';
import { checkSighting, outsideSighting, sightedFightPending } from './foe-sighting.js';
import { RealtimeError, type RealtimeDeps } from './registry.js';
import { getActiveScene, toSceneView } from './scene-rows.js';
import { gmRoom } from './state.js';
import { walksOnScene } from './walks.js';

/**
 * Pies poza walką w trybie „Samodzielnie” (etap 83e, decyzje MG z 11.12
 * i 12.12.2026): chodzi za właścicielem i wykonuje rozkazy od razu.
 *
 * Wszystko, co pies robi nogami, jest **sprawą** (`Errand`) — najwyżej jedną
 * naraz na figurę. Sprawa idzie odcinkami: droga z planera → `approveWalk` →
 * klatki `performTokenMove` kontem właściciela → lądowanie. To ta sama droga co
 * marsz gracza, więc mgła, ściany, figury, strefy, „Ruch graczy: Stop”
 * i zauważenie wroga pilnują psa same. Przed każdym odcinkiem `roamingDog`
 * sprawdza od nowa, czy pies w ogóle jeszcze chodzi sam.
 *
 * Ręka na psie wygrywa (`animalHandMoved` z `token:walk` i `token:move`): sprawa
 * się kończy, a pies zostaje tam, gdzie go postawiono, do następnego kroku pana.
 * Węch i obcy: `animal-alert.ts`.
 */

/** Pies rusza za panem po tylu klatkach i tyle czeka między spojrzeniami. */
const REACTION_FRAMES = 8;
/** Tyle klatek stoi przy obcym, zanim wróci, i tyle wskazuje wyczutego. */
const LINGER_FRAMES = 60;
/** Odcinek za panem: dość krótki, żeby pies skręcał razem z nim. */
const FOLLOW_LEG_M = 6;
const CHASE_LEG_M = 4;
/** Po tylu nieudanych próbach pies czeka na następny krok pana. */
const STUCK_MAX = 4;
/** Dłużej pies nie goni — cel, który ucieka przez pół mapy, zgubił go. */
const CHASE_LEGS_MAX = 40;
/** Klatki marszu pana sprawdza się najwyżej co tyle. */
const OWNER_FRAME_GAP_MS = 300;

type ErrandKind = 'follow' | 'attack' | 'search' | 'visit' | 'shelter' | 'explore';

interface Errand {
  kind: ErrandKind;
  campaignId: string;
  sceneId: string;
  tokenId: string;
  controller: AbortController;
  /** Ile zapachów pies złapał, zanim zaczął — nowy przerywa sprawę. */
  scentMark: number;
  done: Promise<void>;
}

/** Sprawy psów po id figury. Stan stołu, nie bazy — po restarcie pies czeka na krok pana. */
const errands = new Map<string, Errand>();
/** Licznik złapanych zapachów i chwila, do której pies wskazuje ukrytego. */
const scents = new Map<string, number>();
const pointing = new Map<string, number>();
/** Psy w trakcie „Szukaj” — mają dodatkową próbę węchu. */
const searching = new Set<string>();
const ownerFrames = new Map<string, number>();
/**
 * Kiedy pies ostatnio coś robił: sprawa, głos, ruch pana (88c). Od tej chwili
 * liczy się spokój, po którym pies sam coś zrobi (`animal-idle.ts`).
 */
const stirred = new Map<string, number>();

/** Zapomina wszystko, co psy robiły — dla testów. */
export async function forgetRoaming(): Promise<void> {
  const running = [...errands.values()];
  for (const errand of running) errand.controller.abort();
  await Promise.all(running.map((errand) => errand.done));
  scents.clear();
  pointing.clear();
  ownerFrames.clear();
  stirred.clear();
}

/** Pies coś zrobił — spokój liczy się od nowa. */
export function animalStirred(tokenId: string): void {
  stirred.set(tokenId, Date.now());
}

/** Od kiedy pies nic nie robi; `null` — jeszcze nie wiadomo (pierwsze spojrzenie). */
export function animalCalmSince(tokenId: string): number | null {
  return stirred.get(tokenId) ?? null;
}

/** Pies wskazuje wyczutego — to nie spokój. */
export function animalPointing(tokenId: string): boolean {
  return Date.now() < (pointing.get(tokenId) ?? 0);
}

export function animalSearching(tokenId: string): boolean {
  return searching.has(tokenId);
}

export function animalOnErrand(tokenId: string): boolean {
  return errands.has(tokenId);
}

function pause(deps: RealtimeDeps, frames: number): Promise<void> {
  return new Promise((done) => {
    setTimeout(done, frames * animalFrameMs(deps)).unref();
  });
}

/** Pies złapał zapach: staje, a za panem rusza dopiero po chwili. */
export function animalCaughtScent(deps: RealtimeDeps, tokenId: string): void {
  scents.set(tokenId, (scents.get(tokenId) ?? 0) + 1);
  pointing.set(tokenId, Date.now() + LINGER_FRAMES * animalFrameMs(deps));
}

/** Psa, który biegnie ugryźć, zapach nie zatrzymuje. */
function caughtScent(errand: Errand): boolean {
  return errand.kind !== 'attack' && (scents.get(errand.tokenId) ?? 0) !== errand.scentMark;
}

/** Pies, który poza walką żyje sam. */
export interface RoamingDog {
  scene: Scene;
  token: Token;
  card: Character;
  creature: NonNullable<CpredCharacterData['creature']>;
  owner: SessionUser;
  brain: { row: BotProfile; data: BotProfileData };
  /** Wolno mu chodzić; „Stop” i „Przed walką” zabierają nogi, ale nie głos. */
  canWalk: boolean;
}

/**
 * Czy ten pies działa teraz sam: aktywna mapa, nie trwa walka, tryb
 * „Samodzielnie”, mózg niezatrzymany przez MG, właściciel przy stole, pies na
 * nogach i poza autem.
 */
export async function roamingDog(
  deps: RealtimeDeps,
  campaignId: string,
  tokenId: string,
): Promise<RoamingDog | null> {
  const row = await deps.ctx.prisma.token.findUnique({
    where: { id: tokenId },
    include: { scene: true, character: true },
  });
  if (!row?.character?.ownerId) return null;
  const { scene, character: card, ...token } = row;
  if (!scene.active || scene.kind === 'chase' || scene.campaignId !== campaignId) return null;
  if (token.sceneVehicleId !== null) return null;
  const creature = parseCharacterData(card.data, deps.ctx.cpred).creature;
  if (creature?.mode !== 'auto') return null;
  const statuses = readTokenStatuses(token.statuses);
  if (sheetTurnForfeit(statuses) !== null) return null;
  const combat = await loadCombat(deps.ctx.prisma, scene.id);
  if (combat && combat.round >= 1) return null;
  const owner = await animalOwnerUser(deps, card);
  if (!owner || !(await seatedAtTable(deps, campaignId, owner.id))) return null;
  const brain = await syncAnimalBrain(deps, card);
  if (!brain?.row.active || brain.row.archived) return null;
  const canWalk =
    scene.playerMove !== 'stop' &&
    sheetMovementBlock(statuses) === null &&
    !(await sightedFightPending(deps, scene.id));
  return { scene, token, card, creature, owner, brain, canWalk };
}

/** Wiersz psa; głośny dźwięk uciszonego psa zamienia się w ciszę. */
export async function speakAsDog(
  deps: RealtimeDeps,
  dog: Pick<RoamingDog, 'card' | 'creature' | 'owner' | 'token' | 'scene'>,
  voice: { sound: CreatureSound; body: CreatureBody },
): Promise<void> {
  animalStirred(dog.token.id);
  await postAnimalVoice(deps, {
    card: dog.card,
    species: dog.creature.species,
    sound: creatureQuietSound(voice.sound, dog.creature.quiet),
    body: voice.body,
    authorId: dog.owner.id,
    tokenId: dog.token.id,
    sceneId: dog.scene.id,
  });
}

/** Ślad decyzji psa poza walką — tylko MG. */
export function traceRoaming(
  deps: RealtimeDeps,
  dog: Pick<RoamingDog, 'brain' | 'scene'>,
  trace: Pick<BotActionTraceBroadcast, 'decision' | 'optionLabel' | 'reason' | 'refusal'> & {
    decisionMs?: number;
    retried?: boolean;
  },
): void {
  deps.io.to(gmRoom(dog.scene.campaignId)).emit('bot:action-trace', {
    botId: dog.brain.row.id,
    botName: dog.brain.row.name,
    autonomy: 'auto',
    outcome: trace.refusal ? 'refused' : 'executed',
    decisionMs: 0,
    retried: false,
    ...trace,
  } satisfies BotActionTraceBroadcast);
}

// ── Sprawy ───────────────────────────────────────────────────────────────

/** Zaczyna sprawę; poprzednia najpierw dochodzi do najbliższego pola. */
function startErrand(
  deps: RealtimeDeps,
  at: { campaignId: string; sceneId: string; tokenId: string },
  kind: ErrandKind,
  body: (own: RealtimeDeps, errand: Errand) => Promise<void>,
): void {
  const own = detached(deps);
  animalStirred(at.tokenId);
  const previous = errands.get(at.tokenId);
  previous?.controller.abort();
  const errand: Errand = {
    ...at,
    kind,
    controller: new AbortController(),
    scentMark: scents.get(at.tokenId) ?? 0,
    done: Promise.resolve(),
  };
  errands.set(at.tokenId, errand);
  // Poza kontekstem zauważenia: sprawa zaczęta z jego wnętrza inaczej nigdy
  // sama nie zobaczyłaby wroga (`checkSighting` wraca od razu z wnętrza siebie).
  errand.done = outsideSighting(async () => {
    try {
      await previous?.done;
      if (!errand.controller.signal.aborted) await body(own, errand);
    } catch (error) {
      deps.log.warn({ err: error, tokenId: at.tokenId, kind }, 'animal errand failed');
    } finally {
      if (errands.get(at.tokenId) === errand) errands.delete(at.tokenId);
      animalStirred(at.tokenId);
    }
  });
}

/** Pies zostaje tam, gdzie jest: „Zostań”, „Pilnuj”, tryb „Ręcznie”. */
function stopErrand(tokenId: string): void {
  errands.get(tokenId)?.controller.abort();
}

interface Standing {
  dog: DogScene;
  roaming: RoamingDog;
}

/** Pies między odcinkami; `null` — sprawa się skończyła. */
async function standing(deps: RealtimeDeps, errand: Errand): Promise<Standing | null> {
  if (errand.controller.signal.aborted || caughtScent(errand)) return null;
  const roaming = await roamingDog(deps, errand.campaignId, errand.tokenId);
  if (!roaming?.canWalk || roaming.scene.id !== errand.sceneId) return null;
  const dog = await lookAround(deps, roaming.owner, {
    campaignId: errand.campaignId,
    sceneId: errand.sceneId,
    tokenId: errand.tokenId,
    fight: null,
  });
  return dog && !errand.controller.signal.aborted ? { dog, roaming } : null;
}

function near(dog: DogScene, other: Pick<TokenView, 'x' | 'y' | 'size'>): boolean {
  const sceneView = toSceneView(dog.scene);
  return (
    metresForRules(metresBetweenTokens(dog.view, other, sceneView)) <= CREATURE_FOLLOW_DISTANCE_M ||
    metresForRules(reachMetresBetweenTokens(dog.view, other, sceneView)) <= CPRED_MELEE_REACH_M
  );
}

/** Gdzie pan jest **teraz**: w marszu dalej niż w bazie, bo ta zna dopiero lądowanie. */
function liveOwner(dog: DogScene): { view: TokenView; walking: boolean; reached: number } | null {
  const owner = dog.ownerToken;
  if (!owner) return null;
  const walk = walksOnScene(dog.scene.id).find(([id]) => id === owner.id)?.[1];
  if (!walk) return { view: owner, walking: false, reached: 0 };
  const at = pointAlongRoute(walk.route, walk.reached);
  return { view: { ...owner, x: at.x, y: at.y }, walking: true, reached: walk.reached };
}

/**
 * Jeden odcinek marszu: plan, klatki i lądowanie na wolnym polu. `false` — nie
 * ma drogi, kroku nie przyjęto albo psa przejęła ręka.
 */
async function walkLeg(
  deps: RealtimeDeps,
  errand: Errand,
  { dog, roaming }: Standing,
  aim: ScenePoint,
  options: {
    maxM?: number;
    occupied?: readonly Pick<TokenView, 'x' | 'y' | 'size'>[];
    /** Figura do ugryzienia — droga kończy się w zasięgu kłów. */
    prey?: TokenView;
  } = {},
): Promise<boolean> {
  const occupied = options.occupied ?? [];
  const route = await planDogRoute(deps, roaming.owner, dog, aim, {
    occupied,
    ...(options.prey ? { prey: options.prey } : {}),
  });
  if (!route || route.length < 2 || errand.controller.signal.aborted) return false;

  try {
    return await walkDogRoute(deps, roaming.owner, dog, route, {
      ...(options.maxM === undefined ? {} : { maxM: options.maxM }),
      occupied,
      interrupted: () => errand.controller.signal.aborted || caughtScent(errand),
    });
  } catch (error) {
    if (!(error instanceof RealtimeError)) throw error;
    return false;
  }
}

/**
 * Za panem: rusza chwilę po nim i biegnie tam, dokąd pan już doszedł, odcinek po
 * odcinku, aż stanie obok. Skradający się pan każe psu czekać (decyzja MG).
 */
async function follow(deps: RealtimeDeps, errand: Errand): Promise<void> {
  await pause(deps, REACTION_FRAMES);
  while (Date.now() < (pointing.get(errand.tokenId) ?? 0)) {
    if (errand.controller.signal.aborted) return;
    await pause(deps, REACTION_FRAMES);
  }
  let stuck = 0;
  let seenReached = -1;
  for (;;) {
    const now = await standing(deps, errand);
    if (!now || !creatureFollowsOwner(now.roaming.creature.order)) return;
    const owner = liveOwner(now.dog);
    if (!owner || owner.view.sneaking || owner.view.vehicleSeat) return;
    if (near(now.dog, owner.view)) {
      if (!owner.walking) return;
      // Pan przerwał marsz bez lądowania (rozłączył się) — pies nie czeka wiecznie.
      stuck = owner.reached === seenReached ? stuck + 1 : 0;
      seenReached = owner.reached;
      if (stuck > STUCK_MAX) return;
      await pause(deps, REACTION_FRAMES);
      continue;
    }
    const dog: DogScene = {
      ...now.dog,
      seen: now.dog.seen.map((row) => (row.id === owner.view.id ? owner.view : row)),
    };
    const arrived = await walkLeg(
      deps,
      errand,
      { roaming: now.roaming, dog },
      besideFigure(dog, owner.view),
      // Baza trzyma pana na starcie jego marszu, więc serwer nie puści tam psa.
      { maxM: FOLLOW_LEG_M, ...(owner.walking ? { occupied: [now.dog.ownerToken!] } : {}) },
    );
    if (arrived) {
      stuck = 0;
      continue;
    }
    stuck += 1;
    if (stuck > STUCK_MAX) return;
    await pause(deps, REACTION_FRAMES);
  }
}

function startFollow(
  deps: RealtimeDeps,
  at: { campaignId: string; sceneId: string; tokenId: string },
): void {
  startErrand(deps, at, 'follow', follow);
}

function isHostile(dog: DogScene, tokenId: string): boolean {
  const view = dog.seen.find((row) => row.id === tokenId);
  return (
    tokenDisposition({ disposition: view?.disposition, playerControlled: false }) === 'hostile'
  );
}

/**
 * „Bierz go!” poza walką (decyzja MG 12.12): dobiega i gryzie od razu. Ugryzienie
 * to zwykły atak gracza, więc samo zakłada starcie (etap 82), a rozkaz zostaje
 * na walkę.
 */
async function attack(deps: RealtimeDeps, errand: Errand): Promise<void> {
  let spoken = false;
  for (let legs = 0; legs < CHASE_LEGS_MAX; legs += 1) {
    const now = await standing(deps, errand);
    const order = now?.roaming.creature.order;
    if (!now || order?.kind !== 'attack') return;
    const { dog, roaming } = now;
    // Bez wskazanej figury pies rzuca się tylko na Wroga — barmana nie tknie.
    const target = dog.figures.find((row) =>
      order.targetId ? row.id === order.targetId : !row.pack && isHostile(dog, row.id),
    );
    if (!spoken) {
      spoken = true;
      await speakAsDog(
        deps,
        roaming,
        target
          ? defaultCreatureExpression('bite', roaming.creature.temperament)
          : { sound: 'bark', body: 'none' },
      );
    }
    const tell = (refusal?: string) =>
      traceRoaming(deps, roaming, {
        decision: 'bite',
        optionLabel: `Gryzie: ${target?.label ?? 'nikogo'}`,
        reason: 'Rozkaz „Bierz go” poza walką',
        ...(refusal ? { refusal } : {}),
      });
    if (!target) return tell('Nie widzi nikogo, kogo miałby ugryźć.');
    if (target.adjacent) {
      const bite: CreatureDecision = {
        action: 'bite',
        target: target.id,
        sound: 'none',
        body: 'none',
      };
      try {
        await actAsDog(deps, roaming.owner, dog, bite);
        tell();
      } catch (error) {
        if (!(error instanceof RealtimeError)) throw error;
        tell(dogRefusalText(error.code));
      }
      return;
    }
    const goal = dog.seen.find((row) => row.id === target.id)!;
    const arrived = await walkLeg(deps, errand, now, besideFigure(dog, goal), {
      maxM: CHASE_LEG_M,
      prey: goal,
    });
    if (errand.controller.signal.aborted) return;
    if (!arrived) return tell('Nie może do niego dojść.');
  }
}

/**
 * „Szukaj!” poza walką (decyzja MG 12.12): krótki obchód z jedną dodatkową próbą
 * węchu na każdą kryjówkę, potem powrót do pana. Rzuca `animal-alert.ts` — po
 * każdym kroku, jak zawsze; tu pies tylko chodzi.
 */
async function search(deps: RealtimeDeps, errand: Errand): Promise<void> {
  searching.add(errand.tokenId);
  try {
    await searchRound(deps, errand);
  } finally {
    searching.delete(errand.tokenId);
  }
  if (errand.controller.signal.aborted) return;
  // Rozkaz jednorazowy: po obchodzie pies wraca do zwykłego chodzenia za panem.
  const token = await deps.ctx.prisma.token.findUnique({ where: { id: errand.tokenId } });
  if (token?.characterId) {
    await updateCreature(deps, token.characterId, (creature) =>
      creature.order?.kind === 'search' ? { ...creature, order: null } : creature,
    );
  }
  await follow(deps, errand);
}

async function searchRound(deps: RealtimeDeps, errand: Errand): Promise<void> {
  const first = await standing(deps, errand);
  if (!first) return;
  await speakAsDog(deps, first.roaming, { sound: 'none', body: 'sniff_air' });
  // Najpierw to, co czuć z miejsca — dwa razy: zwykła próba i ta z rozkazu.
  await checkSighting(deps, errand.campaignId, first.dog.scene);
  if (!caughtScent(errand)) await checkSighting(deps, errand.campaignId, first.dog.scene);
  const sceneView = toSceneView(first.dog.scene);
  const centre = tokenCentre(first.dog.view, sceneView);
  const radius = CREATURE_SEARCH_RADIUS_M / metresPerPixel(sceneView);
  const turn = (randomInt(0, 360) * Math.PI) / 180;
  for (let side = 0; side < 3; side += 1) {
    const now = await standing(deps, errand);
    if (!now || now.roaming.creature.order?.kind !== 'search') return;
    const angle = turn + (side * 2 * Math.PI) / 3;
    const aim = {
      x: centre.x + Math.cos(angle) * radius,
      y: centre.y + Math.sin(angle) * radius,
    };
    await walkLeg(deps, errand, now, aim, { maxM: CREATURE_SEARCH_RADIUS_M * 2 });
    await pause(deps, REACTION_FRAMES);
  }
}

/** Podejście do obcego albo ucieczka za pana — po chwili pies wraca do nogi. */
function reaction(
  strangerId: string,
  hide: boolean,
): (deps: RealtimeDeps, errand: Errand) => Promise<void> {
  return async (deps, errand) => {
    for (let legs = 0; legs < 4; legs += 1) {
      const now = await standing(deps, errand);
      if (!now) return;
      const { dog } = now;
      const stranger = dog.seen.find((row) => row.id === strangerId);
      if (!stranger || (!hide && near(dog, stranger))) break;
      const aim = hide ? behindOwner(dog, stranger) : besideFigure(dog, stranger);
      if (!aim) break;
      const arrived = await walkLeg(deps, errand, now, aim, hide ? {} : { maxM: CHASE_LEG_M });
      if (!arrived || hide) break;
    }
    await pause(deps, LINGER_FRAMES);
    await follow(deps, errand);
  };
}

/** Punkt po drugiej stronie pana, patrząc od obcego. */
function behindOwner(dog: DogScene, stranger: TokenView): ScenePoint | null {
  if (!dog.ownerToken) return null;
  const sceneView = toSceneView(dog.scene);
  const owner = tokenCentre(dog.ownerToken, sceneView);
  const threat = tokenCentre(stranger, sceneView);
  const length = Math.hypot(owner.x - threat.x, owner.y - threat.y) || 1;
  const gap = ((dog.ownerToken.size + dog.view.size) * dog.scene.gridSizePx) / 2;
  return {
    x: owner.x + ((owner.x - threat.x) / length) * gap,
    y: owner.y + ((owner.y - threat.y) / length) * gap,
  };
}

/**
 * Z nudów do miejsca (88c): dobiega, obwąchuje — dymek dopiero na miejscu —
 * stoi chwilę i wraca do pana. Nie doszedł — bez dymka, MG widzi powód.
 */
function explore(
  aim: ScenePoint,
  arrived: () => Promise<void>,
  refused: () => void,
): (deps: RealtimeDeps, errand: Errand) => Promise<void> {
  return async (deps, errand) => {
    const now = await standing(deps, errand);
    if (!now) return;
    const reached = await walkLeg(deps, errand, now, aim, { maxM: CREATURE_IDLE_REACH_M * 2 });
    if (errand.controller.signal.aborted) return;
    if (!reached) {
      refused();
    } else {
      await arrived();
    }
    await pause(deps, LINGER_FRAMES);
    await follow(deps, errand);
  };
}

// ── Kto psa rusza ────────────────────────────────────────────────────────

/**
 * Nogi inicjatywy w spokoju (`animal-idle.ts`): podejście do figury albo
 * obwąchanie miejsca. Rozkazu i innej sprawy nie przerywa — `false`, gdy pies
 * jest już czymś zajęty.
 */
export function actOnIdle(
  deps: RealtimeDeps,
  dog: RoamingDog,
  idle:
    | { kind: 'visit'; targetId: string }
    | { kind: 'explore'; aim: ScenePoint; arrived: () => Promise<void>; refused: () => void },
): boolean {
  if (errands.has(dog.token.id)) return false;
  const at = { campaignId: dog.scene.campaignId, sceneId: dog.scene.id, tokenId: dog.token.id };
  if (idle.kind === 'visit') {
    startErrand(deps, at, 'visit', reaction(idle.targetId, false));
  } else {
    startErrand(deps, at, 'explore', explore(idle.aim, idle.arrived, idle.refused));
  }
  return true;
}

/** Nogi decyzji po spotkaniu z obcym (`animal-alert.ts`). */
export function actOnMeeting(
  deps: RealtimeDeps,
  dog: RoamingDog,
  decision: CreatureDecision,
): void {
  const at = { campaignId: dog.scene.campaignId, sceneId: dog.scene.id, tokenId: dog.token.id };
  // Rozkaz jest ważniejszy niż ciekawość: goniącego ani szukającego nic nie odrywa.
  const busy = errands.get(dog.token.id)?.kind;
  if (busy === 'attack' || busy === 'search') return;
  if (decision.action === 'approach') {
    startErrand(deps, at, 'visit', reaction(decision.target, false));
  } else if (decision.action === 'retreat') {
    startErrand(deps, at, 'shelter', reaction(decision.target, true));
  } else if (decision.action === 'follow') {
    startFollow(deps, at);
  }
}

/**
 * Rozkaz przyjęty poza walką (`animal-orders.ts`) — pies robi to od razu. „Cicho”
 * niczego nie przerywa. W walce nic się nie dzieje: rozkaz czeka na turę psa.
 */
export async function animalOrdered(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
  command: CreatureCommandKind,
): Promise<void> {
  if (command === 'quiet') return;
  const scene = await getActiveScene(deps.ctx.prisma, campaignId);
  if (!scene) return;
  const token = await deps.ctx.prisma.token.findFirst({
    where: { sceneId: scene.id, characterId },
    select: { id: true },
  });
  const dog = token ? await roamingDog(deps, campaignId, token.id) : null;
  if (!dog) return;
  const at = { campaignId, sceneId: scene.id, tokenId: dog.token.id };
  switch (command) {
    case 'stay':
    case 'guard':
      stopErrand(dog.token.id);
      return;
    case 'attack':
      startErrand(deps, at, 'attack', attack);
      return;
    case 'search':
      startErrand(deps, at, 'search', search);
      return;
    default:
      startFollow(deps, at);
  }
}

/** Tryb „Ręcznie” zatrzymuje psa, „Samodzielnie” przywołuje go do pana. */
export async function animalRoamingMode(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
  auto: boolean,
): Promise<void> {
  if (auto) {
    await animalOrdered(deps, campaignId, characterId, 'free');
    return;
  }
  const tokens = await deps.ctx.prisma.token.findMany({
    where: { characterId },
    select: { id: true },
  });
  for (const token of tokens) stopErrand(token.id);
}

/** Gracz albo MG wziął psa w rękę. */
provideAnimalHandMoved(stopErrand);

/** Pan zrobił krok (klatka albo lądowanie) albo przestał się skradać. */
provideAnimalOwnerMoved(async (deps, campaignId, scene, token, final) => {
  if (!scene.active || scene.kind === 'chase' || !token.ownerId || !token.characterId) return;
  const now = Date.now();
  if (!final && now - (ownerFrames.get(token.id) ?? 0) < OWNER_FRAME_GAP_MS) return;
  ownerFrames.set(token.id, now);
  const dogs = await deps.ctx.prisma.token.findMany({
    where: {
      sceneId: scene.id,
      character: { data: { contains: `"ownerCharacterId":"${token.characterId}"` } },
    },
    select: { id: true },
  });
  for (const dog of dogs) {
    if (!errands.has(dog.id)) startFollow(deps, { campaignId, sceneId: scene.id, tokenId: dog.id });
  }
});
