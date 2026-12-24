import { randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type {
  AnimalBubblePush,
  CreatureIdle,
  CreatureIdleAct,
  CreatureIdleDecision,
  CreatureIdleFigure,
  CreatureSpot,
  CreatureSpotKind,
  ScenePoint,
} from '@vtt/shared';
import {
  CREATURE_FEAR_DISTANCE_M,
  CREATURE_IDLE_ACT_LABELS,
  CREATURE_IDLE_RECENT,
  CREATURE_LEASH_M,
  buildIdleSchema,
  compileIdlePrompt,
  composeIdleLine,
  creatureFollowsOwner,
  creatureIdleDelayMs,
  creatureIdleReflex,
  creatureIdleSpots,
  creatureIdleVisitable,
  creatureQuietSound,
  creatureRecollectionThreat,
  metresForRules,
  metresPerPixel,
  parseIdleDecision,
  tokenCentre,
  tokenDisposition,
} from '@vtt/shared';
import { askAnimal } from './animal-mind.js';
import {
  actOnIdle,
  animalCalmSince,
  animalOnErrand,
  animalPointing,
  animalStirred,
  roamingDog,
  traceRoaming,
  type RoamingDog,
} from './animal-roam.js';
import { besideFigure, isPackFigure, lookAround, type DogScene } from './animal-senses.js';
import { logBotDecision } from './bot-runtime.js';
import { loadCombat } from './combat-rows.js';
import type { RealtimeDeps } from './registry.js';
import { toSceneView } from './scene-rows.js';
import { sceneRoom } from './state.js';
import { walksOnScene } from './walks.js';

/**
 * Inicjatywa psa w spokoju (etap 88c, decyzje MG z 20.12.2026): po 8–12 minutach,
 * w których samodzielny pies nic nie robił, robi coś sam — obwąchuje miejsce,
 * podchodzi do kogoś albo robi gest na miejscu. Wybiera model, bez niego odruch
 * (`shared/creatures/idle.ts`). Stół widzi to **tylko dymkiem** (`animal:bubble`
 * do widzów sceny), bez wiersza czatu; MG — śladem decyzji.
 *
 * Zegar: `animalStirred` (sprawa, głos psa) zeruje spokój, a jedna pętla co
 * `IDLE_SWEEP_MS` patrzy, któremu psu spokój już minął. Spokój przerywa też
 * wszystko, co psa wyłącza z chodzenia samemu (walka, „Przed walką”, tryb
 * „Ręcznie”, pan poza stołem), ruch i skradanie pana, a Wróg albo ktoś, kogo
 * pies się boi lub nienawidzi, w 4 m od psa — wtedy czeka się od nowa. Nogi idą sprawami
 * w `animal-roam.ts` — jak każde zachowanie psa poza walką.
 *
 * Testy i E2E: `config.animalIdleScript` wskazuje plik z liczbą milisekund
 * spokoju; pusty plik wyłącza inicjatywę, a pętla chodzi wtedy częściej.
 */

/** Pętla spokoju przy stole i w testach (plik skryptu). */
const IDLE_SWEEP_MS = 10_000;
const SCRIPTED_SWEEP_MS = 250;
/** Z bliższa pies miejsca nie „idzie obwąchać” — już przy nim stoi. */
const SPOT_MIN_M = 1.5;
/** Punkt miejsca odsunięty od ściany i krawędzi osłony w stronę psa (pola siatki). */
const SPOT_NUDGE_CELLS = 0.35;

/** Kiedy który pies zrobi coś sam: od której chwili spokoju i o której. */
const dues = new Map<string, { since: number; at: number }>();
/** Ostatnie czynności psa, najnowsza pierwsza. */
const recents = new Map<string, CreatureIdleAct[]>();

const rng = (sides: number) => randomInt(1, sides + 1);

const SPOT_TRACE: Record<CreatureSpotKind, string> = {
  door: 'drzwi',
  gate: 'brama',
  container: 'skrzynia',
  pile: 'stos',
  cover: 'osłona',
};

/** Zapomina zegary i ostatnie czynności — dla testów. */
export function forgetIdle(): void {
  dues.clear();
  recents.clear();
}

/**
 * Milisekundy spokoju z pliku skryptu: liczba albo `null` (pusty plik — bez
 * inicjatywy). Bez skryptu — losowo 8–12 min.
 */
function idleDelayMs(deps: RealtimeDeps): number | null {
  const path = deps.ctx.config.animalIdleScript;
  if (!path) return creatureIdleDelayMs(rng);
  let text = '';
  try {
    text = readFileSync(path, 'utf8').trim();
  } catch {
    return null;
  }
  const value = Number(text);
  return text.length > 0 && Number.isFinite(value) && value >= 0 ? value : null;
}

/** Pętla spokoju; zwraca wyłącznik. */
export function startAnimalIdle(deps: RealtimeDeps): () => void {
  let busy = false;
  const timer = setInterval(
    () => {
      if (busy) return;
      busy = true;
      sweepIdleDogs(deps)
        .catch((error: unknown) => deps.log.warn({ err: error }, 'animal idle sweep failed'))
        .finally(() => {
          busy = false;
        });
    },
    deps.ctx.config.animalIdleScript ? SCRIPTED_SWEEP_MS : IDLE_SWEEP_MS,
  );
  timer.unref();
  return () => clearInterval(timer);
}

async function sweepIdleDogs(deps: RealtimeDeps): Promise<void> {
  // Pusty plik skryptu: testy bez inicjatywy — pętla nawet nie patrzy na psy.
  if (deps.ctx.config.animalIdleScript && idleDelayMs(deps) === null) return;
  const rows = await deps.ctx.prisma.token.findMany({
    where: {
      sceneVehicleId: null,
      hidden: false,
      scene: { active: true, campaign: { sessionStartedAt: { not: null } } },
      character: { ownerId: { not: null }, data: { contains: '"creature":{' } },
    },
    select: { id: true, scene: { select: { campaignId: true } } },
  });
  for (const row of rows) {
    const dog = await calmDog(deps, row.scene.campaignId, row.id);
    const since = animalCalmSince(row.id);
    if (!dog || since === null) {
      animalStirred(row.id);
      continue;
    }
    let due = dues.get(row.id);
    if (!due || due.since !== since) {
      const delay = idleDelayMs(deps);
      if (delay === null) continue;
      due = { since, at: since + delay };
      dues.set(row.id, due);
    }
    if (Date.now() < due.at) continue;
    dues.delete(row.id);
    await takeInitiative(deps, dog, since);
    animalStirred(row.id);
  }
}

/** Pies w spokoju: chodzi sam, nie ma sprawy ani walki, pan stoi i się nie skrada. */
async function calmDog(
  deps: RealtimeDeps,
  campaignId: string,
  tokenId: string,
): Promise<RoamingDog | null> {
  if (animalOnErrand(tokenId) || animalPointing(tokenId)) return null;
  const dog = await roamingDog(deps, campaignId, tokenId);
  if (!dog || dog.token.hidden) return null;
  if (await loadCombat(deps.ctx.prisma, dog.scene.id)) return null;
  const ownerCharacterId = dog.creature.ownerCharacterId;
  if (ownerCharacterId) {
    const owner = await deps.ctx.prisma.token.findFirst({
      where: { sceneId: dog.scene.id, characterId: ownerCharacterId },
      select: { id: true, sneak: true },
    });
    if (owner?.sneak) return null;
    if (owner && walksOnScene(dog.scene.id).some(([id]) => id === owner.id)) return null;
  }
  return dog;
}

/** Odległość dwóch punktów sceny w metrach zasad. */
function metresBetween(dog: DogScene, a: ScenePoint, b: ScenePoint): number {
  return metresForRules(Math.hypot(a.x - b.x, a.y - b.y) * metresPerPixel(toSceneView(dog.scene)));
}

/** Punkt przesunięty o kawałek pola w stronę psa — ze ściany na podłogę. */
function towardDog(dog: DogScene, point: ScenePoint, from: ScenePoint): ScenePoint {
  const length = Math.hypot(from.x - point.x, from.y - point.y) || 1;
  const step = SPOT_NUDGE_CELLS * dog.scene.gridSizePx;
  return {
    x: point.x + ((from.x - point.x) / length) * step,
    y: point.y + ((from.y - point.y) / length) * step,
  };
}

interface Place extends CreatureSpot {
  aim: ScenePoint;
}

/**
 * Miejsca, które pies widzi i które gracz też zna: drzwi i bramy, które gracz
 * sam otwiera (innych nie widzi), skrzynie i stosy z jego widoku, jawne osłony.
 */
function placesAround(dog: DogScene, threatM: (point: ScenePoint) => number | null): Place[] {
  const sceneView = toSceneView(dog.scene);
  const centre = tokenCentre(dog.view, sceneView);
  const owner = dog.ownerToken ? tokenCentre(dog.ownerToken, sceneView) : null;
  const places: Place[] = [];
  const add = (
    id: string,
    kind: CreatureSpotKind,
    label: string,
    point: ScenePoint,
    aim: ScenePoint,
  ) => {
    const distanceM = metresBetween(dog, centre, point);
    if (distanceM < SPOT_MIN_M || !dog.sees(point)) return;
    if (!owner || metresBetween(dog, owner, point) > CREATURE_LEASH_M) return;
    places.push({ id, kind, label, distanceM, threatM: threatM(point), aim });
  };
  for (const wall of dog.vision.walls) {
    if ((wall.kind !== 'door' && wall.kind !== 'gate') || !wall.playerToggle) continue;
    const middle = { x: (wall.x1 + wall.x2) / 2, y: (wall.y1 + wall.y2) / 2 };
    const point = towardDog(dog, middle, centre);
    add(`wall:${wall.id}`, wall.kind, '', point, point);
  }
  for (const row of dog.seen) {
    if (!row.container || row.hidden) continue;
    add(
      `token:${row.id}`,
      row.container.pile ? 'pile' : 'container',
      row.name,
      tokenCentre(row, sceneView),
      besideFigure(dog, row),
    );
  }
  for (const cover of dog.vision.covers) {
    if (cover.hidden) continue;
    const edge = {
      x: Math.min(Math.max(centre.x, cover.x), cover.x + cover.width),
      y: Math.min(Math.max(centre.y, cover.y), cover.y + cover.height),
    };
    const point = towardDog(dog, edge, centre);
    add(`cover:${cover.id}`, 'cover', cover.name, point, point);
  }
  return places.sort((a, b) => a.distanceM - b.distanceM);
}

async function takeInitiative(deps: RealtimeDeps, seen: RoamingDog, since: number): Promise<void> {
  const campaignId = seen.scene.campaignId;
  const view = await lookAround(deps, seen.owner, {
    campaignId,
    sceneId: seen.scene.id,
    tokenId: seen.token.id,
    fight: null,
  });
  if (!view) return;
  const sceneView = toSceneView(view.scene);
  const { creature } = seen;
  const owner = view.ownerToken;
  const ownerAt = owner ? tokenCentre(owner, sceneView) : null;
  const threats = view.figures
    .filter((figure) => !figure.pack && (figure.foe || creatureRecollectionThreat(figure.memory)))
    .flatMap((figure) => view.seen.filter((row) => row.id === figure.id))
    .map((row) => tokenCentre(row, sceneView));
  const threatM = (point: ScenePoint) =>
    threats.length === 0
      ? null
      : Math.min(...threats.map((threat) => metresBetween(view, point, threat)));
  // Wróg albo ktoś, kogo pies się boi lub nienawidzi, tuż obok — to nie spokój.
  const nearest = threatM(tokenCentre(view.view, sceneView));
  if (nearest !== null && nearest <= CREATURE_FEAR_DISTANCE_M) return;
  const canWander =
    seen.canWalk &&
    owner !== null &&
    creatureFollowsOwner(creature.order) &&
    creature.order?.kind !== 'heel';
  const places = canWander ? placesAround(view, threatM) : [];
  const figures: CreatureIdleFigure[] = [];
  for (const figure of view.figures) {
    const row = view.seen.find((other) => other.id === figure.id);
    if (!row) continue;
    const fromOwner = ownerAt ? metresBetween(view, ownerAt, tokenCentre(row, sceneView)) : 0;
    figures.push({
      id: figure.id,
      label: figure.label,
      distanceM: figure.distanceM,
      attitude: tokenDisposition({ disposition: row.disposition, playerControlled: false }),
      pack: isPackFigure(row),
      approachable: !figure.adjacent && fromOwner <= CREATURE_LEASH_M,
      ...(figure.memory ? { memory: figure.memory } : {}),
    });
  }
  const idle: CreatureIdle = {
    name: seen.card.name,
    temperament: creature.temperament,
    quiet: creature.quiet,
    canWander,
    calmMinutes: Math.max(1, Math.round((Date.now() - since) / 60_000)),
    owner: ownerAt
      ? { distanceM: metresBetween(view, tokenCentre(view.view, sceneView), ownerAt) }
      : null,
    spots: places,
    figures,
    recent: recents.get(seen.token.id) ?? [],
    lessons: seen.brain.data.lessons
      .filter((lesson) => lesson.enabled)
      .map((lesson) => lesson.text),
  };

  const asked = await askAnimal<CreatureIdleDecision>(deps, {
    campaignId,
    botId: seen.brain.row.id,
    prompt: compileIdlePrompt(idle),
    schema: buildIdleSchema(idle),
    parse: (raw) => parseIdleDecision(raw, idle),
    signal: new AbortController().signal,
  });
  const decision = asked.decision ?? creatureIdleReflex(idle, rng);
  // Zanim model odpowiedział, pies mógł ruszyć za panem, wejść w walkę albo stracić pana.
  const dog = await calmDog(deps, campaignId, seen.token.id);
  if (!dog) return;
  recents.set(
    dog.token.id,
    [decision.act, ...idle.recent.filter((act) => act !== decision.act)].slice(
      0,
      CREATURE_IDLE_RECENT,
    ),
  );

  const place = places.find((row) => row.id === decision.target);
  const figure = figures.find((row) => row.id === decision.target);
  const reason = `Spokój od ${idle.calmMinutes} min`;
  const trace = (refusal?: string) =>
    traceRoaming(deps, dog, {
      decision: decision.act,
      optionLabel: `${CREATURE_IDLE_ACT_LABELS[decision.act]}${
        place ? `: ${place.label || SPOT_TRACE[place.kind]} (${Math.round(place.distanceM)} m)` : ''
      }${figure ? `: ${figure.label}` : ''}`,
      reason: asked.decision ? reason : `${reason} · odruch: ${asked.detail ?? 'błąd odpowiedzi'}`,
      decisionMs: asked.tookMs,
      retried: asked.retried,
      ...(refusal ? { refusal } : {}),
    });
  const bubble = () => bubbleAsDog(deps, dog, decision, place?.kind ?? null);

  if (decision.act === 'explore' && place) {
    const started = dog.canWalk
      ? actOnIdle(deps, dog, {
          kind: 'explore',
          aim: place.aim,
          arrived: async () => bubble(),
          refused: () => trace('Nie może tam dojść.'),
        })
      : false;
    if (!started) return trace('Pies jest już czymś zajęty.');
  } else if (decision.act === 'visit' && figure) {
    if (!dog.canWalk || !actOnIdle(deps, dog, { kind: 'visit', targetId: figure.id })) {
      return trace('Pies jest już czymś zajęty.');
    }
    bubble();
  } else {
    bubble();
  }
  trace();
  void logBotDecision(deps, {
    kind: 'animal-idle',
    campaignId,
    botId: dog.brain.row.id,
    botName: dog.brain.row.name,
    temperament: idle.temperament,
    calmMinutes: idle.calmMinutes,
    spots: creatureIdleSpots(idle).map((spot) => `${spot.kind} ${spot.label} ${spot.distanceM} m`),
    figures: creatureIdleVisitable(idle).map(
      (row) =>
        `${row.label} (${row.pack ? 'pack' : row.attitude}${row.memory ? `, ${row.memory.feeling}` : ''}) ${row.distanceM} m`,
    ),
    recent: idle.recent,
    raw: asked.raw,
    error: asked.error,
    reflex: asked.decision ? false : (asked.detail ?? true),
    decision,
    targetLabel: place ? place.label || SPOT_TRACE[place.kind] : (figure?.label ?? null),
    tookMs: asked.tookMs,
  });
}

/** Dymek nad psem bez wiersza czatu — do widzów sceny; uciszony pies nie szczeka. */
function bubbleAsDog(
  deps: RealtimeDeps,
  dog: RoamingDog,
  decision: CreatureIdleDecision,
  spotKind: CreatureSpotKind | null,
): void {
  const sound = creatureQuietSound(decision.sound, dog.creature.quiet);
  const push: AnimalBubblePush = {
    tokenId: dog.token.id,
    species: dog.creature.species,
    sound,
    text: composeIdleLine(dog.creature.species, { act: decision.act, sound }, spotKind, rng),
  };
  animalStirred(dog.token.id);
  deps.io.to(sceneRoom(dog.scene.id)).emit('animal:bubble', push);
}
