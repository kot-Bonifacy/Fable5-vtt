import type { ChaseBody, ChaseControl, ChaseSettings } from '@vtt/shared';
import {
  cpredDriverIncapable,
  cpredStartSpeed,
  cpredVehicleTopSpeed,
  cpredVehicleWrecked,
  isVehicleLayoutId,
  readCpredVehicle,
} from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { Scene, SceneVehicle, Token, Vehicle } from '../generated/prisma/client.js';
import { chaseSettingsOf } from './scene-rows.js';

/**
 * Auto w pościgu odczytane z wiersza (etap 92j) — bryła, ruch, kto siedzi i geometria
 * sceny. Bez importów z reszty stołu; zmiany i rozgłoszenia stoją w `chase.ts`.
 */

/**
 * Scena pościgu (etap 65b): auta na bieżni i figury w fotelach.
 *
 * Auto na scenie to wiersz `SceneVehicle` (środek bryły w pikselach sceny),
 * a figura w fotelu wskazuje go `Token.sceneVehicleId` + `vehicleSeat`.
 * **Każdy ruch auta przelicza `x`, `y` figur w fotelach i zapisuje je jak
 * zwykły ruch** (`emitTokensById` z `moved`) — zasięg, linia strzału, PT,
 * auto-unik i boty liczą z figur, nic nie wiedząc o pojazdach.
 *
 * Kierownica (decyzja MG 11): fotel 0 bierze właściciel auta albo karta, której
 * on (lub MG) dał zgodę (`vehicle:allow-driver`); MG sadza każdego. Gracz
 * przesiada się w obrębie auta albo wsiada z drogi; przeskok do innego auta
 * i wyskok na jezdnię — tylko MG (decyzja 4).
 */

export type PlacedVehicle = SceneVehicle & { vehicle: Vehicle };

export function chaseBodyOf(vehicle: Vehicle): ChaseBody {
  return {
    widthSq: vehicle.widthSq,
    lengthSq: vehicle.lengthSq,
    layout: isVehicleLayoutId(vehicle.layout) ? vehicle.layout : 'car-4',
  };
}

function readStatuses(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** Czy figura za kierownicą panuje nad autem (Nieprzytomny, Martwy, Śmiertelnie Ranny — nie). */
export function driverCapable(token: Pick<Token, 'statuses'>): boolean {
  return !cpredDriverIncapable(readStatuses(token.statuses));
}

/**
 * Ruch auta w pościgu (etap 72): kto prowadzi, czy wiezie drużynę i jak szybko
 * jedzie. W walce prędkość to `SceneVehicle.speed` (trwa między turami), poza
 * nią — prędkość, z którą auto ruszy na starcie walki (`cpredStartSpeed`).
 */
export interface VehicleMotion {
  control: ChaseControl;
  party: boolean;
  /** Prędkość w punktach Ruchu. */
  speed: number;
}

/** Figura w fotelu — tyle, ile ruch auta o niej musi wiedzieć. */
export type SeatedToken = Pick<Token, 'sceneVehicleId' | 'vehicleSeat' | 'statuses' | 'ownerId'>;

/** Ruch auta z jego wiersza i figur w fotelach. */
export function vehicleMotion(
  row: PlacedVehicle,
  seated: readonly SeatedToken[],
  scene: Pick<Scene, 'chasePursuitSpeed' | 'chaseTempo'>,
): VehicleMotion {
  const stats = readCpredVehicle(row.vehicle.system);
  const inside = seated.filter((token) => token.sceneVehicleId === row.id);
  const driver = inside.find((token) => token.vehicleSeat === 0) ?? null;
  const control: ChaseControl = row.lostControl
    ? 'lost'
    : driver && driverCapable(driver)
      ? 'driver'
      : 'none';
  const speed =
    scene.chasePursuitSpeed !== null
      ? Math.max(0, row.speed)
      : cpredStartSpeed(cpredVehicleTopSpeed(stats), row.startSpeed ?? scene.chaseTempo, {
          started: row.started,
          driven: control !== 'none',
          wrecked: cpredVehicleWrecked(stats),
        });
  const party =
    row.vehicle.ownerCharacterId !== null || inside.some((token) => token.ownerId !== null);
  return { control, party, speed };
}

/** Figury w fotelach aut tej sceny. */
export async function seatedOnScene(
  prisma: PrismaClient,
  rows: readonly Pick<SceneVehicle, 'id'>[],
): Promise<SeatedToken[]> {
  if (rows.length === 0) return [];
  return prisma.token.findMany({
    where: { sceneVehicleId: { in: rows.map((row) => row.id) } },
    select: { sceneVehicleId: true, vehicleSeat: true, statuses: true, ownerId: true },
  });
}

/** Geometria sceny potrzebna do przycięcia auta i foteli. */
export function chaseGeometry(scene: Scene): {
  settings: ChaseSettings;
  frame: {
    width: number;
    height: number;
    gridSizePx: number;
    gridOffsetX: number;
    gridOffsetY: number;
  };
} {
  return {
    settings: chaseSettingsOf(scene),
    frame: {
      width: scene.width,
      height: scene.height,
      gridSizePx: scene.gridSizePx,
      gridOffsetX: scene.gridOffsetX,
      gridOffsetY: scene.gridOffsetY,
    },
  };
}

/** Czy przed tym autem czeka przeszkoda — kierowca-gracz najpierw odpowiada. */
export async function obstaclePendingFor(
  prisma: PrismaClient,
  sceneVehicleId: string,
): Promise<boolean> {
  const row = await prisma.chaseObstacle.findFirst({
    where: { blockingId: sceneVehicleId },
    select: { id: true },
  });
  if (row !== null) return true;
  // Stojące auto przed zderzakiem (przegląd 03.11) czeka tak samo.
  const stalled = await prisma.sceneVehicle.findFirst({
    where: { blockingId: sceneVehicleId },
    select: { id: true },
  });
  return stalled !== null;
}

export function readDrivers(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is string => typeof entry === 'string')
      : [];
  } catch {
    return [];
  }
}

/**
 * Runda walki, w której scena pościgu ostatnio zaczęła rundę modelu jazdy
 * (etap 72, `startChaseRound`) — `null` poza walką. Siedzi w `chaseRace`, bo
 * Wyścig (72c) i tak jest stanem rundy.
 */
export function chaseRoundOf(scene: Pick<Scene, 'chaseRace' | 'chasePursuitSpeed'>): number | null {
  if (scene.chasePursuitSpeed === null || !scene.chaseRace) return null;
  try {
    const parsed: unknown = JSON.parse(scene.chaseRace);
    const round =
      typeof parsed === 'object' && parsed !== null ? (parsed as { round?: unknown }).round : null;
    return typeof round === 'number' && Number.isInteger(round) ? round : null;
  } catch {
    return null;
  }
}

export async function placedOnScene(
  prisma: PrismaClient,
  sceneId: string,
): Promise<PlacedVehicle[]> {
  return prisma.sceneVehicle.findMany({
    where: { sceneId },
    include: { vehicle: true },
    orderBy: { createdAt: 'asc' },
  });
}
