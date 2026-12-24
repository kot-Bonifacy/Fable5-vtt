import {
  chaseAlongFromRear,
  chaseBodyHalfExtents,
  chaseIntentNeedsTarget,
  chaseIsHorizontal,
  chaseLaneOf,
  chaseLaneSpanPx,
  CPRED_MOVE_PER_SQUARE,
  cpredChaseAutopilot,
  cpredVehicleTopSpeed,
  cpredVehicleWrecked,
  isChaseIntent,
  readCpredVehicle,
  type ChaseAutopilotPlan,
  type ChaseIntent,
  type ChaseIntentView,
  type ChaseObstacleBox,
  type ChaseSettings,
  type CpredPilotBody,
  type SceneVehicleView,
} from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type {
  ChaseObstacle as ObstacleRow,
  Scene,
  SceneVehicle,
  Token,
} from '../generated/prisma/client.js';
import {
  chaseBodyOf,
  chaseGeometry,
  chaseRoundOf,
  driverCapable,
  obstaclePendingFor,
  placedOnScene,
  type PlacedVehicle,
} from './chase-rows.js';

/**
 * Autopilot pościgu (etap 92p): plan jazdy auta bez kierowcy i zamiar, który widać
 * w ramie. Samo liczenie; ruch wykonuje `chase-drive.ts`, a zdarzenia i alarm stoją
 * w `chase-autopilot.ts`.
 */

type PlacedWithScene = PlacedVehicle & { scene: Scene };

/** Bryła ruchu ulicznego bliżej niż tyle kratek od sąsiedniego pasa tylko o niego ociera. */
const LANE_GRAZE_SQ = 0.15;

function readIntent(raw: string): ChaseIntent {
  return isChaseIntent(raw) ? raw : 'manual';
}

/** Zamiar auta w widoku MG — plan dokłada `placedViews` dla auta w turze. */
export function intentViewOf(
  row: Pick<SceneVehicle, 'intent' | 'intentTargetId' | 'intentGapSq'>,
  plan: ChaseAutopilotPlan | null,
): ChaseIntentView {
  const intent = readIntent(row.intent);
  return {
    intent,
    targetId: chaseIntentNeedsTarget(intent) ? row.intentTargetId : null,
    gapSq: intent === 'keep' ? row.intentGapSq : null,
    plan,
  };
}

/** Widok auta dla gracza: bez zamiaru (tajemnica MG). */
export function playerVehicleView(view: SceneVehicleView): SceneVehicleView {
  if (view.intent === undefined) return view;
  const { intent: _intent, ...rest } = view;
  return rest;
}

/** Środek wzdłuż drogi w kratkach (większe — dalej z przodu). */
export function alongSq(
  point: { x: number; y: number },
  scene: Pick<Scene, 'width' | 'height' | 'gridSizePx'>,
  settings: Pick<ChaseSettings, 'direction'>,
): number {
  return chaseAlongFromRear(point, settings.direction, scene) / scene.gridSizePx;
}

/** Bryła na drodze w oczach autopilota: położenie wzdłuż, długość i pasy, na które zachodzi. */
function pilotBody(
  box: ChaseObstacleBox,
  scene: Scene,
  speed: number,
  pending: number,
): CpredPilotBody {
  const { settings, frame } = chaseGeometry(scene);
  const grid = scene.gridSizePx;
  const horizontal = chaseIsHorizontal(settings.direction);
  const across = horizontal ? box.centre.y : box.centre.x;
  const half = horizontal ? box.hy : box.hx;
  const lanes: number[] = [];
  for (let lane = 0; lane < settings.lanes; lane += 1) {
    const span = chaseLaneSpanPx(lane, settings.lanes, settings, frame);
    const overlap = Math.min(span.to, across + half) - Math.max(span.from, across - half);
    if (overlap > LANE_GRAZE_SQ * grid) lanes.push(lane);
  }
  const lane = chaseLaneOf(box.centre, settings.lanes, settings, frame);
  return {
    id: box.id,
    along: alongSq(box.centre, scene, settings),
    lengthSq: (2 * (horizontal ? box.hx : box.hy)) / grid,
    lane,
    lanes: lanes.length > 0 ? lanes : [lane],
    speed,
    pending,
  };
}

/** Czy autopilot prowadzi to auto w tej chwili (bez planu — sam warunek). */
async function pilotDrives(prisma: PrismaClient, placed: PlacedWithScene): Promise<boolean> {
  const scene = placed.scene;
  if (scene.kind !== 'chase' || !scene.chaseAutopilot) return false;
  if (readIntent(placed.intent) === 'manual') return false;
  const round = chaseRoundOf(scene);
  if (round === null || placed.movedRound >= round) return false;
  if (placed.status !== 'racing' || !placed.started || placed.lostControl) return false;
  if (cpredVehicleWrecked(readCpredVehicle(placed.vehicle.system))) return false;
  const driver = await prisma.token.findFirst({
    where: { sceneVehicleId: placed.id, vehicleSeat: 0 },
    select: { ownerId: true, statuses: true },
  });
  // Auto prowadzone przez figurę gracza jedzie wyłącznie jego kokpitem.
  if (!driver || driver.ownerId !== null || !driverCapable(driver)) return false;
  // Przeszkoda przed zderzakiem czeka na odpowiedź MG — autopilot jej nie daje.
  return !(await obstaclePendingFor(prisma, placed.id));
}

/**
 * Plan autopilota dla auta w turze jego kierowcy: pedał i zmiana pasa albo
 * `null`, gdy autopilot nie prowadzi (zamiar „Ręcznie”, hamulec sceny, gracz
 * za kierownicą, cel poza kadrem…). `nitroMove` — Ruch pojazdu, gdy kierowca
 * odpalił w tej turze Nitro.
 */
export async function autopilotPlan(
  prisma: PrismaClient,
  placed: PlacedWithScene,
  nitroMove = 0,
): Promise<ChaseAutopilotPlan | null> {
  if (!(await pilotDrives(prisma, placed))) return null;
  const intent = readIntent(placed.intent);
  if (intent === 'manual') return null;
  const scene = placed.scene;
  const { settings, frame } = chaseGeometry(scene);
  const pursuit = scene.chasePursuitSpeed ?? 0;
  const round = chaseRoundOf(scene) ?? 0;
  const { boxes, byId } = await chaseObstaclesFor(prisma, placed);
  const bodies = boxes.map((box) => {
    const entry = byId.get(box.id);
    if (entry?.kind !== 'vehicle') return pilotBody(box, scene, 0, 0);
    const row = entry.vehicle;
    const wreck = cpredVehicleWrecked(readCpredVehicle(row.vehicle.system));
    const speed = wreck ? 0 : Math.max(0, row.speed);
    // Auto, które jeszcze nie jechało w tej rundzie, pojedzie swoją prędkością.
    const pending =
      row.movedRound >= round ? 0 : (speed - pursuit) / CPRED_MOVE_PER_SQUARE + row.raceBonus;
    return pilotBody(box, scene, speed, pending);
  });
  const targetId = chaseIntentNeedsTarget(intent) ? placed.intentTargetId : null;
  const target = targetId ? (bodies.find((body) => body.id === targetId) ?? null) : null;
  if (chaseIntentNeedsTarget(intent) && !target) return null;
  const stats = readCpredVehicle(placed.vehicle.system);
  return cpredChaseAutopilot({
    intent,
    self: {
      along: alongSq(placed, scene, settings),
      lengthSq: placed.vehicle.lengthSq,
      lane: chaseLaneOf(placed, settings.lanes, settings, frame),
      speed: Math.max(0, placed.speed),
      maxSpeed: cpredVehicleTopSpeed(stats),
      raceBonus: placed.raceBonus,
      nitroMove,
    },
    pursuitSpeed: pursuit,
    lanes: settings.lanes,
    target,
    keepGapSq: placed.intentGapSq,
    others: bodies.filter((body) => body !== target),
  });
}

export type Placed = PlacedVehicle & { scene: Scene };

/** Przeszkoda na drodze: auto z tej sceny, pieszy albo przeszkoda MG (65e). */
export type ChaseObstacle =
  | { kind: 'vehicle'; id: string; vehicle: PlacedVehicle }
  | { kind: 'token'; id: string; token: Token }
  | { kind: 'obstacle'; id: string; obstacle: ObstacleRow };

/** Id pudełka przeszkody MG w geometrii zderzenia — obok id aut i `token:<id>`. */
export function obstacleBoxId(obstacleId: string): string {
  return `obstacle:${obstacleId}`;
}

/**
 * Co stoi na jezdni dla tego auta: inne auta w kadrze (także wraki — kadłub
 * dalej jest na drodze) i jawne figury spoza foteli, które mają kartę albo PW.
 */
export async function chaseObstaclesFor(
  prisma: PrismaClient,
  placed: Placed,
): Promise<{ boxes: ChaseObstacleBox[]; byId: Map<string, ChaseObstacle> }> {
  const { settings } = chaseGeometry(placed.scene);
  const grid = placed.scene.gridSizePx;
  const boxes: ChaseObstacleBox[] = [];
  const byId = new Map<string, ChaseObstacle>();
  for (const other of await placedOnScene(prisma, placed.sceneId)) {
    if (other.id === placed.id || other.status !== 'racing') continue;
    const { hx, hy } = chaseBodyHalfExtents(chaseBodyOf(other.vehicle), settings.direction, grid);
    boxes.push({ id: other.id, centre: { x: other.x, y: other.y }, hx, hy });
    byId.set(other.id, { kind: 'vehicle', id: other.id, vehicle: other });
  }
  const walkers = await prisma.token.findMany({
    where: { sceneId: placed.sceneId, sceneVehicleId: null, hidden: false },
  });
  for (const token of walkers) {
    if (!token.characterId && token.hpMax === null) continue;
    const half = (Math.max(1, token.size) * grid) / 2;
    boxes.push({
      id: `token:${token.id}`,
      centre: { x: token.x + half, y: token.y + half },
      hx: half,
      hy: half,
    });
    byId.set(`token:${token.id}`, { kind: 'token', id: token.id, token });
  }
  // Przeszkody MG (65e) poza kolczatką — po niej się przejeżdża (`chaseSpikesCrossed`).
  const obstacles = await prisma.chaseObstacle.findMany({ where: { sceneId: placed.sceneId } });
  for (const obstacle of obstacles) {
    if (obstacle.kind === 'spikes') continue;
    const { hx, hy } = chaseBodyHalfExtents(obstacle, settings.direction, grid);
    const id = obstacleBoxId(obstacle.id);
    boxes.push({ id, centre: { x: obstacle.x, y: obstacle.y }, hx, hy });
    byId.set(id, { kind: 'obstacle', id: obstacle.id, obstacle });
  }
  return { boxes, byId };
}
