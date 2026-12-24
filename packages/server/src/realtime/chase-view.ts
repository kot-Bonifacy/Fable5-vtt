import {
  chaseLaneOf,
  CPRED_ACTION_NITRO,
  cpredManeuversFor,
  cpredMountDefinition,
  cpredVehicleDerived,
  cpredVehicleHasPlow,
  cpredVehicleManeuver,
  cpredVehicleSeatBehindGlass,
  cpredVehicleSpikesLeft,
  cpredVehicleTopSpeed,
  cpredVehicleUpgradeNames,
  cpredVehicleWheels,
  cpredVehicleWindows,
  cpredVehicleWrecked,
  isChaseObstacleKind,
  isSceneVehicleStatus,
  parseChasePlan,
  readCpredTurn,
  readCpredVehicle,
  ROLE_GM,
  VEHICLE_LAYOUTS,
  type ChaseObstacleView,
  type ChaseSyncBroadcast,
  type CpredVehicleStats,
  type SceneVehicleView,
  type SessionUser,
  type VehicleLayoutId,
} from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { ChaseObstacle, Scene, Token } from '../generated/prisma/client.js';
import { nudgeChaseCoast } from './chase-crew.js';
import { autopilotPlan, intentViewOf, playerVehicleView } from './chase-pilot.js';
import {
  chaseBodyOf,
  chaseGeometry,
  chaseRoundOf,
  placedOnScene,
  readDrivers,
  seatedOnScene,
  vehicleMotion,
  type PlacedVehicle,
  type SeatedToken,
  type VehicleMotion,
} from './chase-rows.js';
import { RealtimeError, type RealtimeDeps } from './registry.js';
import { campaignRoom, gmRoom } from './state.js';

/**
 * Auta i przeszkody sceny w oczach widza i ich rozesłanie (etap 92p, jak
 * `combat-view.ts`). `emitChase` jest jedyną drogą, którą widok pościgu idzie do
 * stołu.
 */

/**
 * Widok auta. `driverTokens` to figury sceny z kartą z listy zgód, a `driver`
 * — figura w fotelu kierowcy; podaje je `placedViews`, który zna figury.
 */
/**
 * Fotele bez osłony szyb (motocykl: kierowca i tandem) — do strzału w auto
 * „Bez celowania” u klienta (`vehiclePlainShot`, 29.11.2026). Bez szyb albo
 * gdy osłaniają każdy fotel — bez pola.
 */
function unglazedSeatsOf(
  stats: CpredVehicleStats,
  layout: VehicleLayoutId,
): { unglazedSeats?: number[] } {
  if (!cpredVehicleWindows(stats)) return {};
  const seats = VEHICLE_LAYOUTS[layout].map((_, seat) => seat);
  const open = seats.filter((seat) => !cpredVehicleSeatBehindGlass(stats, seat));
  return open.length > 0 ? { unglazedSeats: open } : {};
}

function toSceneVehicleView(
  row: PlacedVehicle,
  context: {
    scene: Scene;
    driverTokens: readonly Pick<Token, 'id' | 'characterId'>[];
    motion: VehicleMotion;
  },
): SceneVehicleView {
  const { scene, motion } = context;
  const body = chaseBodyOf(row.vehicle);
  const drivers = new Set(readDrivers(row.drivers));
  const driverTokens = context.driverTokens;
  const stats = readCpredVehicle(row.vehicle.system);
  const derived = cpredVehicleDerived(stats);
  const { settings, frame } = chaseGeometry(scene);
  const stored = isSceneVehicleStatus(row.status) ? row.status : 'racing';
  // Wrak (65d1) to PUK 0, nie kolumna: auto w kadrze z zerem pokazuje się jako
  // `wrecked`, a za krawędzią zostaje `behind` / `escaped` jak każde inne.
  const status = stored === 'racing' && cpredVehicleWrecked(stats) ? 'wrecked' : stored;
  const round = chaseRoundOf(scene);
  return {
    id: row.id,
    sceneId: row.sceneId,
    vehicleId: row.vehicleId,
    x: row.x,
    y: row.y,
    status,
    name: row.vehicle.name,
    imageUrl: row.vehicle.imageUrl,
    widthSq: body.widthSq,
    lengthSq: body.lengthSq,
    layout: body.layout,
    ownerCharacterId: row.vehicle.ownerCharacterId,
    driverTokenIds: driverTokens
      .filter((token) => token.characterId !== null && drivers.has(token.characterId))
      .map((token) => token.id),
    started: row.started,
    control: motion.control,
    lane: chaseLaneOf(row, settings.lanes, settings, frame),
    maxSpeed: cpredVehicleTopSpeed(stats),
    raceBonus: row.raceBonus,
    moved: round !== null && row.movedRound >= round,
    swerveReady: round !== null && row.swerveRound === round && row.movedRound < round,
    straightNext: round !== null && row.straightRound > round,
    nitroArmed: false,
    nitroLeft: Math.max(0, derived.nitroTanks - row.nitroUsed),
    spikesLeft: cpredVehicleSpikesLeft(stats, row.spikesUsed),
    refillable:
      (row.nitroUsed > 0 && derived.nitroTanks > 0) ||
      (row.spikesUsed > 0 && (derived.counts.spikes ?? 0) > 0),
    hp: stats.hp,
    hpMax: derived.hpMax,
    armorSp: derived.hullSp,
    windows: cpredVehicleWindows(stats),
    ...unglazedSeatsOf(stats, body.layout),
    ...(cpredVehicleWheels(stats.kind) > 0
      ? { wheels: { shot: stats.wheelsShot, total: cpredVehicleWheels(stats.kind) } }
      : {}),
    upgrades: cpredVehicleUpgradeNames(stats),
    ramPlow: cpredVehicleHasPlow(stats),
    maneuvers: cpredManeuversFor(stats.kind).map(maneuverOption),
    maneuverCall: maneuverCallOf(row.maneuverCall),
    mounts: stats.upgrades
      .filter((upgrade) => cpredMountDefinition(upgrade.upgradeId) !== null)
      .map((upgrade) => ({
        id: upgrade.id,
        upgradeId: upgrade.upgradeId,
        ...(stats.mountAmmo[upgrade.id] !== undefined ? { ammo: stats.mountAmmo[upgrade.id] } : {}),
      })),
    moving: scene.chaseRunning && motion.speed > 0,
    speed: motion.speed,
    startSpeed: row.startSpeed,
    party: motion.party,
    blockingVehicleId: row.blockingId,
  };
}

/** Manewr jako pozycja menu auta: „Gwałtowny skręt (PT 13)”. */
function maneuverOption(maneuver: { id: string; name: string; dv: number }): {
  id: string;
  label: string;
} {
  return { id: maneuver.id, label: `${maneuver.name} (PT ${maneuver.dv})` };
}

function maneuverCallOf(raw: string | null): { id: string; label: string } | null {
  const maneuver = raw ? cpredVehicleManeuver(raw) : null;
  return maneuver ? maneuverOption(maneuver) : null;
}

/** Ruch wszystkich aut sceny. */
export function sceneMotion(
  rows: readonly PlacedVehicle[],
  seated: readonly SeatedToken[],
  scene: Pick<Scene, 'chasePursuitSpeed' | 'chaseTempo'>,
): Map<string, VehicleMotion> {
  return new Map(rows.map((row) => [row.id, vehicleMotion(row, seated, scene)] as const));
}

/**
 * Auta sceny jako widoki, z figurami, którym wolno prowadzić, i kierowcami.
 * `gm` dokłada zamiar auta i plan autopilota (etap 72e) — tylko do widoku MG.
 */
export async function placedViews(
  prisma: PrismaClient,
  sceneId: string,
  options: { gm?: boolean } = {},
): Promise<SceneVehicleView[]> {
  const rows = await placedOnScene(prisma, sceneId);
  if (rows.length === 0) return [];
  const scene = await prisma.scene.findUnique({ where: { id: sceneId } });
  if (!scene) return [];
  const allowed = new Set(rows.flatMap((row) => readDrivers(row.drivers)));
  const tokens =
    allowed.size === 0
      ? []
      : await prisma.token.findMany({
          where: { sceneId, characterId: { in: [...allowed] } },
          select: { id: true, characterId: true },
        });
  const seated = await seatedOnScene(prisma, rows);
  const motions = sceneMotion(rows, seated, scene);
  const active =
    scene.chasePursuitSpeed !== null ? await activeDriverVehicle(prisma, sceneId) : null;
  const nitro = active?.nitro ? active.vehicleId : null;
  // Plan autopilota liczy się tylko dla auta, którego kierowca ma turę.
  const pilotRow =
    options.gm && active ? rows.find((row) => row.id === active.vehicleId) : undefined;
  const plan = pilotRow
    ? await autopilotPlan(
        prisma,
        { ...pilotRow, scene },
        active?.nitro ? cpredVehicleTopSpeed(readCpredVehicle(pilotRow.vehicle.system)) : 0,
      )
    : null;
  return rows.map((row) => {
    const view = toSceneVehicleView(row, {
      scene,
      driverTokens: tokens,
      motion: motions.get(row.id)!,
    });
    return {
      ...view,
      nitroArmed: row.id === nitro && !view.moved,
      ...(options.gm ? { intent: intentViewOf(row, row.id === pilotRow?.id ? plan : null) } : {}),
    };
  });
}

/**
 * Auto, którego kierowca ma trwającą turę, i czy odpalił w niej Nitro (Akcja
 * tury to Nitro, etap 72d) — kokpit dolicza wtedy `Ruch / CHASE_MOVE_PER_SQUARE` do „Po ruchu”,
 * jak serwer do „Jedź” (`nitroThisTurn`); autopilot (72e) liczy plan właśnie
 * dla tego auta. `null` — nikt w fotelu kierowcy nie ma tury.
 */
async function activeDriverVehicle(
  prisma: PrismaClient,
  sceneId: string,
): Promise<{ vehicleId: string; nitro: boolean } | null> {
  const combat = await prisma.combat.findUnique({
    where: { sceneId },
    select: { activeCombatantId: true },
  });
  if (!combat?.activeCombatantId) return null;
  const row = await prisma.combatant.findUnique({
    where: { id: combat.activeCombatantId },
    select: { tokenId: true, turnState: true },
  });
  if (!row?.tokenId) return null;
  const token = await prisma.token.findUnique({
    where: { id: row.tokenId },
    select: { sceneVehicleId: true, vehicleSeat: true },
  });
  if (token?.vehicleSeat !== 0 || !token.sceneVehicleId) return null;
  return {
    vehicleId: token.sceneVehicleId,
    nitro: readCpredTurn(row.turnState ?? undefined).action?.id === CPRED_ACTION_NITRO,
  };
}

/** Widok jednego auta tej sceny — odpowiedź zdarzeń, które je zmieniły. */
export async function placedView(
  prisma: PrismaClient,
  sceneId: string,
  sceneVehicleId: string,
): Promise<SceneVehicleView> {
  const views = await placedViews(prisma, sceneId);
  const view = views.find((entry) => entry.id === sceneVehicleId);
  if (!view) throw new RealtimeError('VEHICLE_NOT_FOUND');
  return view;
}

export function visibleToPlayers(view: SceneVehicleView): boolean {
  return view.status === 'racing' || view.status === 'wrecked';
}

/** Przeszkoda sceny pościgu (65e) jako widok — jawna dla całego stołu. */
export function toObstacleView(row: ChaseObstacle): ChaseObstacleView {
  return {
    id: row.id,
    sceneId: row.sceneId,
    kind: isChaseObstacleKind(row.kind) ? row.kind : 'custom',
    name: row.name,
    x: row.x,
    y: row.y,
    widthSq: row.widthSq,
    lengthSq: row.lengthSq,
    hp: row.hp,
    hpMax: row.hpMax,
    imageUrl: row.imageUrl,
    wreckTint: row.kind === 'wreck',
    blockingVehicleId: row.blockingId,
  };
}

/** Przeszkody sceny po kolei wstawienia. */
export async function obstacleViews(
  prisma: PrismaClient,
  sceneId: string,
): Promise<ChaseObstacleView[]> {
  const rows = await prisma.chaseObstacle.findMany({
    where: { sceneId },
    orderBy: { createdAt: 'asc' },
  });
  return rows.map(toObstacleView);
}

/**
 * Rozsyła listę aut sceny: MG całą, graczom oglądającym scenę — przyciętą.
 * Przeszkody (65e) jadą tym samym zdarzeniem, całe do wszystkich.
 */
export async function emitChase(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string,
): Promise<void> {
  const views = await placedViews(deps.ctx.prisma, sceneId, { gm: true });
  const obstacles = await obstacleViews(deps.ctx.prisma, sceneId);
  // Plan rund (72f3) to tajemnica MG — jedzie wyłącznie do pokoju MG.
  const scene = await deps.ctx.prisma.scene.findUnique({
    where: { id: sceneId },
    select: { chasePlan: true },
  });
  const plan = parseChasePlan(scene?.chasePlan);
  deps.io.to(gmRoom(campaignId)).emit('chase:sync', {
    sceneId,
    vehicles: views,
    obstacles,
    plan,
  } satisfies ChaseSyncBroadcast);
  // Zamiar auta NPC-a (72e) to tajemnica MG — graczom jedzie widok bez niego.
  const players = views.filter(visibleToPlayers).map(playerVehicleView);
  const sockets = await deps.io.in(campaignRoom(campaignId)).fetchSockets();
  for (const member of sockets) {
    const data = member.data as { user: SessionUser; viewedSceneId: string | null };
    if (data.user.role === ROLE_GM || data.viewedSceneId !== sceneId) continue;
    member.emit('chase:sync', {
      sceneId,
      vehicles: players,
      obstacles,
    } satisfies ChaseSyncBroadcast);
  }
  nudgeChaseCoast(deps, campaignId, sceneId);
}
