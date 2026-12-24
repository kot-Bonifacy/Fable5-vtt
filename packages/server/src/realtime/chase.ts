import type {
  ChasePlacePayload,
  ChaseRemovePayload,
  SceneVehicleView,
  SessionUser,
  VehicleAllowDriverPayload,
  VehicleExitPayload,
  VehicleSeatPayload,
} from '@vtt/shared';
import {
  CPRED_ACTION_MOVE,
  CPRED_ACTION_VEHICLE_ENTER,
  ROLE_GM,
  VEHICLE_LAYOUTS,
  cpredSpeedMph,
  cpredVehicleWrecked,
  readCpredVehicle,
  chaseBodyContains,
  chaseIsHorizontal,
  chaseLaneOf,
  chaseSnapToLane,
  clampChaseVehicle,
  seatAtPoint,
  seatedTokenPosition,
  vehicleExitCentres,
  vehicleSeatCentre,
  chaseBodyHalfExtents,
  snapTokenPosition,
  type ChaseBody,
  type ScenePoint,
} from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { Scene, SceneVehicle, Token, Vehicle } from '../generated/prisma/client.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { refuseAnimalCard } from './animal-guard.js';
import { requireCampaignScene } from './scenes.js';
import { provideChaseEmitter } from './chase-crew.js';
import { requireCampaignToken, toSnapScene } from './token-rows.js';
import { emitTokensById } from './tokens/emit.js';
import {
  chaseBodyOf,
  chaseGeometry,
  seatedOnScene,
  vehicleMotion,
  readDrivers,
  placedOnScene,
  type PlacedVehicle,
} from './chase-rows.js';
import { requireTurnSpend } from './turn-spend.js';
import { emitChase, placedView, placedViews, visibleToPlayers } from './chase-view.js';

// Stary adres: treść stoi w osobnym pliku (etap 92j).
export {
  chaseBodyOf,
  driverCapable,
  vehicleMotion,
  seatedOnScene,
  chaseGeometry,
  type PlacedVehicle,
  type VehicleMotion,
  type SeatedToken,
} from './chase-rows.js';

export function requireChaseCampaignId(socketData: { campaign: { id: string } | null }): string {
  if (!socketData.campaign) throw new RealtimeError('NO_CAMPAIGN');
  return socketData.campaign.id;
}

/** Auto jedzie: silnik pracuje, droga jedzie i auto nie jest wrakiem (65d2). */
export function vehicleMoving(
  row: Pick<SceneVehicle, 'started'>,
  stats: ReturnType<typeof readCpredVehicle>,
  running: boolean,
): boolean {
  return row.started && running && !cpredVehicleWrecked(stats);
}

/**
 * Auta sceny dla widza: MG wszystkie, gracz — te w kadrze (`racing`
 * i `wrecked`). Auto, które odpadło z pościgu (65c), znika graczom z oczu.
 */
export async function fetchSceneVehiclesFor(
  prisma: PrismaClient,
  sceneId: string,
  user: SessionUser,
): Promise<SceneVehicleView[]> {
  const gm = user.role === ROLE_GM;
  const views = await placedViews(prisma, sceneId, { gm });
  return gm ? views : views.filter(visibleToPlayers);
}

// Stan kierowcy z karty i obrażeń odświeża auta przez liść (05.11).
provideChaseEmitter(emitChase);

function clampOnScene(scene: Scene, body: ChaseBody, point: ScenePoint): ScenePoint {
  const { settings, frame } = chaseGeometry(scene);
  return clampChaseVehicle(point, body, settings, frame);
}

/** Lewy górny róg figury w fotelu `seat` auta stojącego w `centre`. */
function seatPosition(
  scene: Scene,
  body: ChaseBody,
  centre: ScenePoint,
  seat: number,
  size: number,
): ScenePoint | null {
  const { settings } = chaseGeometry(scene);
  const at = vehicleSeatCentre(centre, body, seat, settings.direction, scene.gridSizePx);
  return at ? seatedTokenPosition(at, size, scene.gridSizePx) : null;
}

/**
 * Przesadza figury z foteli auta na jego obecne miejsce. Figura w fotelu,
 * którego układ już nie ma (mniejszy pojazd), wysiada na miejscu.
 * Zwraca figury, które trzeba rozesłać.
 */
export async function carryPassengers(
  prisma: PrismaClient,
  scene: Scene,
  placed: PlacedVehicle,
): Promise<string[]> {
  const body = chaseBodyOf(placed.vehicle);
  const passengers = await prisma.token.findMany({ where: { sceneVehicleId: placed.id } });
  const changed: string[] = [];
  for (const token of passengers) {
    const at =
      token.vehicleSeat === null
        ? null
        : seatPosition(scene, body, placed, token.vehicleSeat, token.size);
    if (!at) {
      await prisma.token.update({
        where: { id: token.id },
        data: { sceneVehicleId: null, vehicleSeat: null },
      });
      changed.push(token.id);
      continue;
    }
    if (at.x === token.x && at.y === token.y) continue;
    await prisma.token.update({ where: { id: token.id }, data: { x: at.x, y: at.y } });
    changed.push(token.id);
  }
  return changed;
}

/**
 * Przy starcie serwera stawia auta scen pościgu na środku najbliższego pasa
 * (etap 72) — stare sceny i wzorce sprzed pasów miały auta w dowolnym miejscu
 * jezdni. Wzdłuż drogi nic się nie rusza. Figury w fotelach przesadza potem
 * `reseatChasePassengers`. Zwraca liczbę przestawionych aut.
 */
export async function snapChaseVehiclesToLanes(prisma: PrismaClient): Promise<number> {
  const placed = await prisma.sceneVehicle.findMany({
    where: { scene: { kind: 'chase' } },
    include: { scene: true },
  });
  let moved = 0;
  for (const row of placed) {
    const { settings, frame } = chaseGeometry(row.scene);
    const lane = chaseLaneOf(row, settings.lanes, settings, frame);
    const centre = chaseSnapToLane(row, lane, settings.lanes, settings, frame);
    if (Math.abs(centre.x - row.x) < 0.5 && Math.abs(centre.y - row.y) < 0.5) continue;
    await prisma.sceneVehicle.update({ where: { id: row.id }, data: centre });
    moved += 1;
  }
  return moved;
}

/**
 * Przy starcie serwera przesadza figury w fotelach wszystkich aut na drogach
 * według bieżącego układu foteli. `x`, `y` figury w fotelu są zapisane, a
 * `carryPassengers` woła tylko ruch auta — po zmianie `VEHICLE_LAYOUTS`
 * (06.11: furgony za kabiną) figury w stojącym aucie, np. we wraku, zostawały
 * na starych miejscach (kierowca na masce). Zwraca liczbę przesadzonych figur.
 */
export async function reseatChasePassengers(prisma: PrismaClient): Promise<number> {
  const placed = await prisma.sceneVehicle.findMany({
    where: { passengers: { some: {} } },
    include: { vehicle: true, scene: true },
  });
  let moved = 0;
  for (const { scene, ...row } of placed) {
    moved += (await carryPassengers(prisma, scene, row)).length;
  }
  return moved;
}

/**
 * Po zmianie sceny (rodzaj, kierunek, pas, tło, kratka): `chase → map` zdejmuje
 * auta z drogi i wysadza figury na miejscu, reszta przycina auta do nowej
 * geometrii i przesadza figury w fotelach.
 */
export async function settleChaseAfterSceneChange(
  deps: RealtimeDeps,
  campaignId: string,
  after: Scene,
): Promise<void> {
  if (after.kind !== 'chase') {
    // Przeszkody (65e) żyją tylko na drodze pościgu.
    const cleared = await deps.ctx.prisma.chaseObstacle.deleteMany({
      where: { sceneId: after.id },
    });
    if (cleared.count > 0) await emitChase(deps, campaignId, after.id);
  }
  const placed = await placedOnScene(deps.ctx.prisma, after.id);
  if (placed.length === 0) return;
  if (after.kind !== 'chase') {
    const passengers = await deps.ctx.prisma.token.findMany({
      where: { sceneVehicleId: { in: placed.map((row) => row.id) } },
      select: { id: true },
    });
    await deps.ctx.prisma.sceneVehicle.deleteMany({ where: { sceneId: after.id } });
    await emitTokensById(
      deps,
      campaignId,
      passengers.map((row) => row.id),
    );
    await emitChase(deps, campaignId, after.id);
    return;
  }
  const moved: string[] = [];
  const { settings, frame } = chaseGeometry(after);
  for (const row of placed) {
    // Nowa geometria (pas, liczba pasów, kratka) — auto staje na środku
    // najbliższego pasa, jak przy starcie serwera (72f1).
    const clamped = clampOnScene(after, chaseBodyOf(row.vehicle), row);
    const lane = chaseLaneOf(clamped, settings.lanes, settings, frame);
    const snapped = chaseSnapToLane(clamped, lane, settings.lanes, settings, frame);
    const centre = clampOnScene(after, chaseBodyOf(row.vehicle), snapped);
    const current =
      centre.x === row.x && centre.y === row.y
        ? row
        : {
            ...row,
            ...(await deps.ctx.prisma.sceneVehicle.update({ where: { id: row.id }, data: centre })),
          };
    moved.push(...(await carryPassengers(deps.ctx.prisma, after, current)));
  }
  await emitTokensById(deps, campaignId, moved, { moved: true });
  await emitChase(deps, campaignId, after.id);
}

/**
 * Pojazd zmienił się w kampanii (nazwa, grafika, bryła, układ foteli) — jego
 * miejsce na drodze idzie za nim: przycięcie do pasa, fotele, lista aut.
 * Woła to `emitVehicleUpsert`, czyli każda droga zmiany pojazdu.
 */
export async function refreshVehiclePlacement(
  deps: RealtimeDeps,
  campaignId: string,
  vehicleId: string,
): Promise<void> {
  const placed = await deps.ctx.prisma.sceneVehicle.findUnique({
    where: { vehicleId },
    include: { vehicle: true, scene: true },
  });
  if (!placed) return;
  const { scene, ...row } = placed;
  const centre = clampOnScene(scene, chaseBodyOf(row.vehicle), row);
  const current =
    centre.x === row.x && centre.y === row.y
      ? row
      : {
          ...row,
          ...(await deps.ctx.prisma.sceneVehicle.update({ where: { id: row.id }, data: centre })),
        };
  await emitTokensById(deps, campaignId, await carryPassengers(deps.ctx.prisma, scene, current), {
    moved: true,
  });
  await emitChase(deps, campaignId, scene.id);
}

/**
 * Pojazd zniknął z kampanii — jego miejsce zeszło kaskadą, a figury z foteli
 * zostały na miejscu (`SetNull`). Odświeża sceny pościgu kampanii.
 */
export async function refreshChaseScenes(deps: RealtimeDeps, campaignId: string): Promise<void> {
  const scenes = await deps.ctx.prisma.scene.findMany({
    where: { campaignId, kind: 'chase' },
    select: { id: true },
  });
  for (const scene of scenes) {
    const orphans = await deps.ctx.prisma.token.findMany({
      where: { sceneId: scene.id, sceneVehicleId: null, vehicleSeat: { not: null } },
      select: { id: true },
    });
    if (orphans.length > 0) {
      await deps.ctx.prisma.token.updateMany({
        where: { id: { in: orphans.map((row) => row.id) } },
        data: { vehicleSeat: null },
      });
      await emitTokensById(
        deps,
        campaignId,
        orphans.map((row) => row.id),
      );
    }
    await emitChase(deps, campaignId, scene.id);
  }
}

export async function requirePlaced(
  prisma: PrismaClient,
  campaignId: string,
  sceneVehicleId: unknown,
): Promise<PlacedVehicle & { scene: Scene }> {
  if (typeof sceneVehicleId !== 'string' || sceneVehicleId.length === 0) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const row = await prisma.sceneVehicle.findUnique({
    where: { id: sceneVehicleId },
    include: { vehicle: true, scene: true },
  });
  if (!row || row.scene.campaignId !== campaignId) throw new RealtimeError('VEHICLE_NOT_FOUND');
  return row;
}

export function requirePoint(payload: { x?: unknown; y?: unknown } | undefined): ScenePoint {
  const x = payload?.x;
  const y = payload?.y;
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    !Number.isFinite(x) ||
    !Number.isFinite(y)
  ) {
    throw new RealtimeError('BAD_REQUEST');
  }
  return { x, y };
}

/**
 * Przesuwa auto na scenie i figury w jego fotelach. `free` — jazda w turze
 * kierowcy (etap 72): wzdłuż drogi bez przycięcia do sceny, bo auto, które
 * wyjedzie za krawędź, odpada z pościgu; w poprzek dalej w pasie jezdni.
 */
export async function moveSceneVehicle(
  deps: RealtimeDeps,
  campaignId: string,
  placed: PlacedVehicle & { scene: Scene },
  target: ScenePoint,
  options: { free?: boolean } = {},
): Promise<SceneVehicleView> {
  const { scene, ...row } = placed;
  const clamped = clampOnScene(scene, chaseBodyOf(row.vehicle), target);
  const horizontal = chaseIsHorizontal(chaseGeometry(scene).settings.direction);
  const centre = !options.free
    ? clamped
    : horizontal
      ? { x: target.x, y: clamped.y }
      : { x: clamped.x, y: target.y };
  const shifted = Math.hypot(centre.x - row.x, centre.y - row.y) >= 0.5;
  const updated = await deps.ctx.prisma.sceneVehicle.update({
    where: { id: row.id },
    // Auto stojące na drodze, które ktoś przestawił, nikogo już nie blokuje.
    data: { ...centre, ...(shifted ? { blockingId: null } : {}) },
  });
  if (shifted) await releaseBlocking(deps.ctx.prisma, row.id);
  const current = { ...updated, vehicle: row.vehicle };
  const moved = await carryPassengers(deps.ctx.prisma, scene, current);
  await emitChase(deps, campaignId, scene.id);
  await emitTokensById(deps, campaignId, moved, { moved: true });
  return placedView(deps.ctx.prisma, scene.id, row.id);
}

/**
 * Auto, które ruszyło (MG przeciągnął je w walce), zostawia przeszkody i stojące
 * auta, które czekały przed jego zderzakiem — inaczej zostałyby w kadrze tam,
 * gdzie stanęły, z wezwaniem do kierowcy, którego już przed nimi nie ma
 * (przegląd 03.11). Jeśli dalej stoją mu na torze, następna runda zawoła znowu.
 */
export async function releaseBlocking(prisma: PrismaClient, sceneVehicleId: string): Promise<void> {
  await prisma.chaseObstacle.updateMany({
    where: { blockingId: sceneVehicleId },
    data: { blockingId: null },
  });
  await prisma.sceneVehicle.updateMany({
    where: { blockingId: sceneVehicleId },
    data: { blockingId: null },
  });
}

/** MG stawia auto kampanii na drodze sceny pościgu (albo przestawia je z innej). */
export const chasePlaceEvent = defineEvent<ChasePlacePayload, SceneVehicleView>({
  name: 'chase:place',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireChaseCampaignId(socket.data);
    const scene = await requireCampaignScene(deps.ctx.prisma, campaignId, payload?.sceneId);
    if (scene.kind !== 'chase') throw new RealtimeError('NOT_A_CHASE');
    const point = requirePoint(payload);
    if (typeof payload?.vehicleId !== 'string') throw new RealtimeError('BAD_REQUEST');
    const vehicle = await deps.ctx.prisma.vehicle.findUnique({ where: { id: payload.vehicleId } });
    if (!vehicle || vehicle.campaignId !== campaignId) throw new RealtimeError('VEHICLE_NOT_FOUND');

    const existing = await deps.ctx.prisma.sceneVehicle.findUnique({
      where: { vehicleId: vehicle.id },
      include: { vehicle: true, scene: true },
    });
    if (existing && existing.sceneId === scene.id) {
      return moveSceneVehicle(deps, campaignId, existing, point);
    }
    // Jedno auto stoi na jednej scenie naraz: przestawienie z innej sceny
    // zostawia tam figury na miejscu, w którym siedziały.
    if (existing) {
      const passengers = await deps.ctx.prisma.token.findMany({
        where: { sceneVehicleId: existing.id },
        select: { id: true },
      });
      await deps.ctx.prisma.token.updateMany({
        where: { sceneVehicleId: existing.id },
        data: { sceneVehicleId: null, vehicleSeat: null },
      });
      await deps.ctx.prisma.sceneVehicle.delete({ where: { id: existing.id } });
      await emitTokensById(
        deps,
        campaignId,
        passengers.map((row) => row.id),
      );
      await emitChase(deps, campaignId, existing.sceneId);
    }
    const centre = clampOnScene(scene, chaseBodyOf(vehicle), point);
    const created = await deps.ctx.prisma.sceneVehicle.create({
      data: { sceneId: scene.id, vehicleId: vehicle.id, x: centre.x, y: centre.y },
    });
    await emitChase(deps, campaignId, scene.id);
    return placedView(deps.ctx.prisma, scene.id, created.id);
  },
});

/** MG zdejmuje auto z drogi — figury zostają tam, gdzie siedziały. */
export const chaseRemoveEvent = defineEvent<ChaseRemovePayload, void>({
  name: 'chase:remove',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireChaseCampaignId(socket.data);
    const placed = await requirePlaced(deps.ctx.prisma, campaignId, payload?.sceneVehicleId);
    const passengers = await deps.ctx.prisma.token.findMany({
      where: { sceneVehicleId: placed.id },
      select: { id: true },
    });
    await deps.ctx.prisma.token.updateMany({
      where: { sceneVehicleId: placed.id },
      data: { sceneVehicleId: null, vehicleSeat: null },
    });
    await deps.ctx.prisma.sceneVehicle.delete({ where: { id: placed.id } });
    await emitTokensById(
      deps,
      campaignId,
      passengers.map((row) => row.id),
    );
    await emitChase(deps, campaignId, placed.sceneId);
  },
});

/** Konto, które prowadzi kartę właściciela auta; `null` — auto MG albo NPC-a. */
export async function ownerUserOf(prisma: PrismaClient, vehicle: Vehicle): Promise<string | null> {
  if (!vehicle.ownerCharacterId) return null;
  const row = await prisma.character.findUnique({
    where: { id: vehicle.ownerCharacterId },
    select: { ownerId: true },
  });
  return row?.ownerId ?? null;
}

/**
 * Czy gracz może posadzić tę figurę za kierownicą: właściciel auta (konto jego
 * karty) albo karta figury z listy zgód. MG sadza zawsze.
 */
export async function mayTakeWheel(
  prisma: PrismaClient,
  placed: PlacedVehicle,
  token: Pick<Token, 'characterId'>,
  user: SessionUser,
): Promise<boolean> {
  if (user.role === ROLE_GM) return true;
  if ((await ownerUserOf(prisma, placed.vehicle)) === user.id) return true;
  return token.characterId !== null && readDrivers(placed.drivers).includes(token.characterId);
}

/** Sadza figurę w fotelu i ustawia ją na nim; zwraca nowy wiersz. */
async function seatToken(
  prisma: PrismaClient,
  scene: Scene,
  placed: PlacedVehicle,
  token: Token,
  seat: number,
): Promise<void> {
  const at = seatPosition(scene, chaseBodyOf(placed.vehicle), placed, seat, token.size);
  if (!at) throw new RealtimeError('SEAT_NOT_FOUND');
  await prisma.token.update({
    where: { id: token.id },
    data: { sceneVehicleId: placed.id, vehicleSeat: seat, x: at.x, y: at.y },
  });
}

async function seatTaken(
  prisma: PrismaClient,
  placed: PlacedVehicle,
  seat: number,
  tokenId: string,
): Promise<boolean> {
  const other = await prisma.token.findFirst({
    where: { sceneVehicleId: placed.id, vehicleSeat: seat, id: { not: tokenId } },
    select: { id: true },
  });
  return other !== null;
}

/**
 * Czym figura płaci za fotel w aucie `sceneVehicleId`: przesiadka w tym samym
 * aucie to Akcja Ruchu, wejście z jezdni (albo z innego auta, co umie tylko MG)
 * to Akcja „Wejście do pojazdu” (s. 191).
 */
function seatActionId(token: Pick<Token, 'sceneVehicleId'>, sceneVehicleId: string): string {
  return token.sceneVehicleId === sceneVehicleId ? CPRED_ACTION_MOVE : CPRED_ACTION_VEHICLE_ENTER;
}

/**
 * Figura siada w fotelu. Gracz: własna, jawna figura, wolny fotel tego auta,
 * w którym już siedzi, albo dowolnego, gdy stoi na drodze; kierownica tylko
 * z `mayTakeWheel`. MG: każda figura, każdy fotel.
 */
export const vehicleSeatEvent = defineEvent<VehicleSeatPayload, void>({
  name: 'vehicle:seat',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireChaseCampaignId(socket.data);
    const { token, scene } = await requireCampaignToken(
      deps.ctx.prisma,
      campaignId,
      payload?.tokenId,
    );
    const isGm = user.role === ROLE_GM;
    if (!isGm && token.hidden) throw new RealtimeError('TOKEN_NOT_FOUND');
    if (!isGm && token.ownerId !== user.id) throw new RealtimeError('FORBIDDEN');
    const placed = await requirePlaced(deps.ctx.prisma, campaignId, payload?.sceneVehicleId);
    if (placed.sceneId !== scene.id || scene.kind !== 'chase') {
      throw new RealtimeError('VEHICLE_NOT_FOUND');
    }
    const seat = payload?.seat;
    const layout = chaseBodyOf(placed.vehicle).layout;
    if (typeof seat !== 'number' || !Number.isInteger(seat) || !VEHICLE_LAYOUTS[layout][seat]) {
      throw new RealtimeError('SEAT_NOT_FOUND');
    }
    if (!isGm && token.sceneVehicleId !== null && token.sceneVehicleId !== placed.id) {
      throw new RealtimeError('VEHICLE_SWITCH_GM_ONLY');
    }
    if (token.sceneVehicleId === placed.id && token.vehicleSeat === seat) return;
    if (await seatTaken(deps.ctx.prisma, placed, seat, token.id)) {
      throw new RealtimeError('SEAT_TAKEN');
    }
    if (seat === 0 && (await isBotFigure(deps.ctx.prisma, campaignId, token))) {
      throw new RealtimeError('BOT_CANNOT_DRIVE');
    }
    // Etap 83c1: pies jedzie tylko jako pasażer — także gdy sadza go MG.
    if (seat === 0 && token.characterId) {
      refuseAnimalCard(
        deps.ctx.cpred,
        await deps.ctx.prisma.character.findUnique({
          where: { id: token.characterId },
          select: { data: true },
        }),
        'drive',
      );
    }
    if (seat === 0 && !(await mayTakeWheel(deps.ctx.prisma, placed, token, user))) {
      throw new RealtimeError('DRIVER_SEAT_FORBIDDEN');
    }
    // Etap 65c: w walce figura płaci za fotel — przesiadka w aucie to Akcja
    // Ruchu, wejście z jezdni to Akcja („Wejście do pojazdu”, s. 191).
    // 24.11.2026 (MG): także wtedy, gdy sadza MG — jego NPC płaci jak gracz,
    // a poza turą albo ponad budżet pyta pasek „Poza zasadami”.
    const actionId = seatActionId(token, placed.id);
    await requireTurnSpend(
      deps,
      campaignId,
      scene,
      token.id,
      { kind: 'action', actionId },
      user,
      actionId,
    );
    await seatToken(deps.ctx.prisma, scene, placed, token, seat);
    await emitTokensById(deps, campaignId, [token.id], { moved: true });
    await emitChase(deps, campaignId, scene.id);
  },
});

/**
 * Lewy górny róg pola, na które figura wysiądzie z fotela: pierwsze
 * z `vehicleExitCentres` po przyciągnięciu do kratki, które leży w całości
 * na scenie i nie nachodzi na żadne auto. `null` — auto obstawione ze
 * wszystkich stron (wysadzi ją MG ręką).
 */
export function exitPosition(
  scene: Scene,
  placedAll: readonly PlacedVehicle[],
  own: PlacedVehicle,
  token: Pick<Token, 'size' | 'vehicleSeat'>,
): ScenePoint | null {
  if (token.vehicleSeat === null) return null;
  const { settings } = chaseGeometry(scene);
  const grid = scene.gridSizePx;
  const extent = token.size * grid;
  const snapScene = toSnapScene(scene);
  const centres = vehicleExitCentres(
    own,
    chaseBodyOf(own.vehicle),
    token.vehicleSeat,
    settings.direction,
    grid,
    token.size,
  );
  const overlapsCar = (x: number, y: number): boolean =>
    placedAll.some((placed) => {
      const { hx, hy } = chaseBodyHalfExtents(
        chaseBodyOf(placed.vehicle),
        settings.direction,
        grid,
      );
      // Pół piksela luzu: figura stykająca się z burtą nie nachodzi na auto.
      return (
        x < placed.x + hx - 0.5 &&
        x + extent > placed.x - hx + 0.5 &&
        y < placed.y + hy - 0.5 &&
        y + extent > placed.y - hy + 0.5
      );
    });
  for (const centre of centres) {
    const raw = { x: centre.x - extent / 2, y: centre.y - extent / 2 };
    if (raw.x < 0 || raw.y < 0 || raw.x + extent > scene.width || raw.y + extent > scene.height) {
      continue;
    }
    const snapped = snapTokenPosition(raw.x, raw.y, token.size, snapScene);
    if (!overlapsCar(snapped.x, snapped.y)) return snapped;
    // Kratka przyciągnęła figurę na burtę — o kratkę dalej od auta.
    const awayX = Math.sign(raw.x + extent / 2 - own.x);
    const awayY = Math.sign(raw.y + extent / 2 - own.y);
    const horizontalStep =
      Math.abs(raw.x + extent / 2 - own.x) > Math.abs(raw.y + extent / 2 - own.y);
    const pushed = snapTokenPosition(
      snapped.x + (horizontalStep ? awayX * grid : 0),
      snapped.y + (horizontalStep ? 0 : awayY * grid),
      token.size,
      snapScene,
    );
    if (!overlapsCar(pushed.x, pushed.y)) return pushed;
  }
  return null;
}

/**
 * Figura wysiada ze stojącego auta na jezdnię obok swojego fotela (24.11.2026,
 * zlecenie MG: gracze wysiadają sami, gdy auto stoi). Gracz: własna, jawna
 * figura; w walce płaci Akcją Ruchu („Opuszczenie pojazdu jest częścią Akcji
 * Ruchu”, s. 191). Z jadącego auta wysadza tylko ręka MG, przeciągnięciem
 * z paskiem „Poza zasadami” (`movingVehicleExitReason`).
 */
export const vehicleExitEvent = defineEvent<VehicleExitPayload, void>({
  name: 'vehicle:exit',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireChaseCampaignId(socket.data);
    const { token, scene } = await requireCampaignToken(
      deps.ctx.prisma,
      campaignId,
      payload?.tokenId,
    );
    const isGm = user.role === ROLE_GM;
    if (!isGm && token.hidden) throw new RealtimeError('TOKEN_NOT_FOUND');
    if (!isGm && token.ownerId !== user.id) throw new RealtimeError('FORBIDDEN');
    if (scene.kind !== 'chase' || token.sceneVehicleId === null) {
      throw new RealtimeError('NOT_IN_VEHICLE');
    }
    const placedAll = await placedOnScene(deps.ctx.prisma, scene.id);
    const own = placedAll.find((row) => row.id === token.sceneVehicleId);
    if (!own) throw new RealtimeError('NOT_IN_VEHICLE');
    // Auto poza kadrem (zostało w tyle, uciekło) — jego załogi nie ma na drodze.
    if (own.status !== 'racing' && own.status !== 'wrecked') {
      throw new RealtimeError('VEHICLE_NOT_RACING');
    }
    const seated = await seatedOnScene(deps.ctx.prisma, [own]);
    if (cpredSpeedMph(vehicleMotion(own, seated, scene).speed) > 0) {
      throw new RealtimeError('VEHICLE_MOVING');
    }
    const at = exitPosition(scene, placedAll, own, token);
    if (!at) throw new RealtimeError('EXIT_BLOCKED');
    // 24.11.2026 (MG): wysadzenie z menu przez MG też kosztuje figurę Akcję Ruchu.
    await requireTurnSpend(
      deps,
      campaignId,
      scene,
      token.id,
      { kind: 'action', actionId: CPRED_ACTION_MOVE },
      user,
      CPRED_ACTION_MOVE,
    );
    await deps.ctx.prisma.token.update({
      where: { id: token.id },
      data: { sceneVehicleId: null, vehicleSeat: null, x: at.x, y: at.y },
    });
    await emitTokensById(deps, campaignId, [token.id], { moved: true });
    // Kierowca, drużyna i prędkość auta zależą od foteli (`vehicleMotion`).
    await emitChase(deps, campaignId, scene.id);
  },
});

/**
 * Bot-towarzysz jedzie tylko jako pasażer (decyzja MG 9): strzela i unika,
 * ale nie prowadzi (`BOT_CANNOT_DRIVE`). Rozpoznaje go karta przypięta do
 * profilu bota, jak w `autoEvasionHandsOf`.
 */
export async function isBotFigure(
  prisma: PrismaClient,
  campaignId: string,
  token: Pick<Token, 'characterId'>,
): Promise<boolean> {
  if (!token.characterId) return false;
  const bot = await prisma.botProfile.findFirst({
    where: { campaignId, archived: false, characterId: token.characterId },
    select: { id: true },
  });
  return bot !== null;
}

/** Właściciel auta (albo MG) daje karcie kierownicę albo ją odbiera. */
export const vehicleAllowDriverEvent = defineEvent<VehicleAllowDriverPayload, SceneVehicleView>({
  name: 'vehicle:allow-driver',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireChaseCampaignId(socket.data);
    const placed = await requirePlaced(deps.ctx.prisma, campaignId, payload?.sceneVehicleId);
    if (user.role !== ROLE_GM && (await ownerUserOf(deps.ctx.prisma, placed.vehicle)) !== user.id) {
      throw new RealtimeError('FORBIDDEN');
    }
    if (typeof payload.allow !== 'boolean') throw new RealtimeError('BAD_REQUEST');
    const { token } = await requireCampaignToken(deps.ctx.prisma, campaignId, payload.tokenId);
    if (token.hidden && user.role !== ROLE_GM) throw new RealtimeError('TOKEN_NOT_FOUND');
    // Zgoda trzyma się karty — figura bez karty kierownicę dostaje od MG ręką.
    if (!token.characterId) throw new RealtimeError('NO_CHARACTER');
    const drivers = new Set(readDrivers(placed.drivers));
    if (payload.allow) drivers.add(token.characterId);
    else drivers.delete(token.characterId);
    await deps.ctx.prisma.sceneVehicle.update({
      where: { id: placed.id },
      data: { drivers: JSON.stringify([...drivers]) },
    });
    await emitChase(deps, campaignId, placed.sceneId);
    return placedView(deps.ctx.prisma, placed.sceneId, placed.id);
  },
});

/** Co zrobi upuszczenie figury przez MG na scenie pościgu (`gmDropOutcome`). */
type GmDropOutcome =
  | { kind: 'seat'; placed: PlacedVehicle; seat: number }
  | { kind: 'back'; placed: PlacedVehicle; seat: number }
  | { kind: 'exit' }
  | { kind: 'none' };

/**
 * Rozstrzyga upuszczenie z ręki MG (65b): na wolnym fotelu — figura siada
 * (także w innym aucie), na kadłubie bez wolnego fotela — wraca na swój, poza
 * autem — wysiada. Czyta to i opłata przed zapisem lądowania
 * (`chargeGmSeatDrop`), i rozsadzenie po nim (`settleSeatAfterGmDrop`).
 */
async function gmDropOutcome(
  prisma: PrismaClient,
  campaignId: string,
  scene: Scene,
  token: Token,
  centre: ScenePoint,
): Promise<GmDropOutcome> {
  const { settings } = chaseGeometry(scene);
  const placedAll = await placedOnScene(prisma, scene.id);
  let onBody = false;
  for (const placed of placedAll) {
    const body = chaseBodyOf(placed.vehicle);
    if (!chaseBodyContains(placed, body, settings.direction, scene.gridSizePx, centre)) continue;
    onBody = true;
    const seat = seatAtPoint(placed, body, settings.direction, scene.gridSizePx, centre);
    if (seat === null || (await seatTaken(prisma, placed, seat, token.id))) continue;
    if (seat === 0 && (await isBotFigure(prisma, campaignId, token))) continue;
    return { kind: 'seat', placed, seat };
  }
  if (token.sceneVehicleId === null) return { kind: 'none' };
  const own = placedAll.find((row) => row.id === token.sceneVehicleId);
  if (onBody && own && token.vehicleSeat !== null) {
    return { kind: 'back', placed: own, seat: token.vehicleSeat };
  }
  return { kind: 'exit' };
}

/** Środek figury stojącej lewym górnym rogiem w `at`. */
function tokenCentreAt(scene: Scene, token: Pick<Token, 'size'>, at: ScenePoint): ScenePoint {
  return {
    x: at.x + (token.size * scene.gridSizePx) / 2,
    y: at.y + (token.size * scene.gridSizePx) / 2,
  };
}

/**
 * Ręka MG na fotelach płaci jak gracz (24.11.2026, zlecenie MG: „przesiadanie
 * NPC-ów powinno kosztować akcje, również jak robi to MG”). Przeciągnięcie
 * zostaje darmowe w metrach (`TokenMovePayload.dragged`), ale w trwającej walce
 * przesiadka w tym samym aucie i wysiadka na jezdnię kosztują figurę Akcję
 * Ruchu, a wejście z jezdni albo z innego auta — Akcję „Wejście do pojazdu”.
 * NPC poza swoją turą albo ponad budżet pyta paskiem „Poza zasadami”
 * (`applySpend`); powrót na swój fotel nic nie kosztuje. Woła `performTokenMove`
 * **przed** zapisem lądowania — odmowa albo pytanie cofa figurę.
 */
export async function chargeGmSeatDrop(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  token: Token,
  landing: ScenePoint,
  user: SessionUser,
): Promise<void> {
  if (scene.kind !== 'chase') return;
  const outcome = await gmDropOutcome(
    deps.ctx.prisma,
    campaignId,
    scene,
    token,
    tokenCentreAt(scene, token, landing),
  );
  const actionId =
    outcome.kind === 'seat'
      ? seatActionId(token, outcome.placed.id)
      : outcome.kind === 'exit'
        ? CPRED_ACTION_MOVE
        : null;
  if (!actionId) return;
  await requireTurnSpend(
    deps,
    campaignId,
    scene,
    token.id,
    { kind: 'action', actionId },
    user,
    actionId,
  );
}

/**
 * MG upuścił figurę na scenie pościgu (65b): na wolnym fotelu — figura siada
 * (także w innym aucie), poza fotelem — wysiada na jezdnię tam, gdzie stanęła.
 * Wołane po zapisanym lądowaniu z ręki MG (`token:move`, `final`) i po
 * postawieniu nowej figury (`token:create`, z punktem upuszczenia).
 */
export async function settleSeatAfterGmDrop(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  tokenId: string,
  dropCentre?: ScenePoint,
): Promise<void> {
  if (scene.kind !== 'chase') return;
  const token = await deps.ctx.prisma.token.findUnique({ where: { id: tokenId } });
  if (!token) return;
  // Nowa figura z panelu (21.11): fotel liczy się z punktu upuszczenia, nie z pola
  // po przyciągnięciu do kratki — fotele nie leżą na kratkach.
  const centre = dropCentre ?? tokenCentreAt(scene, token, token);
  const outcome = await gmDropOutcome(deps.ctx.prisma, campaignId, scene, token, centre);
  if (outcome.kind === 'none') return;
  if (outcome.kind === 'seat') {
    await seatToken(deps.ctx.prisma, scene, outcome.placed, token, outcome.seat);
    await emitTokensById(deps, campaignId, [token.id], { moved: true });
    // Kierowca, drużyna i prędkość auta zależą od foteli (`vehicleMotion`) —
    // `emitTokensById` z `moved` nie odświeża aut, a z ręki MG nikt inny tego nie zrobi.
    await emitChase(deps, campaignId, scene.id);
    return;
  }
  // Upuszczona na auto, ale nie na wolny fotel — wraca na swój. Wysiada tylko
  // ta, którą MG postawił na jezdni.
  if (outcome.kind === 'back') {
    await seatToken(deps.ctx.prisma, scene, outcome.placed, token, outcome.seat);
    await emitTokensById(deps, campaignId, [token.id], { moved: true });
    return;
  }
  await deps.ctx.prisma.token.update({
    where: { id: token.id },
    data: { sceneVehicleId: null, vehicleSeat: null },
  });
  await emitTokensById(deps, campaignId, [token.id]);
  // 24.11.2026: bez tego po wysiadce kierowcy stół do przeładowania widział auto
  // prowadzone i jadące, a bieżnię przewijaną jego dawną prędkością.
  await emitChase(deps, campaignId, scene.id);
}

/**
 * Zdanie ostrzeżenia, gdy MG wysadza figurę z jadącego auta na jezdnię (21.11,
 * zlecenie MG) — `null`, gdy auto stoi albo figura ląduje na kadłubie auta
 * (fotel albo powrót na swój rozstrzyga `settleSeatAfterGmDrop`). Pyta
 * `performTokenMove` przed zapisem lądowania, tym samym paskiem „Poza
 * zasadami”, co przekroczenie budżetu tury.
 */
export async function movingVehicleExitReason(
  prisma: PrismaClient,
  scene: Scene,
  token: Pick<Token, 'sceneVehicleId' | 'size'>,
  landing: ScenePoint,
): Promise<string | null> {
  if (scene.kind !== 'chase' || token.sceneVehicleId === null) return null;
  const centre = {
    x: landing.x + (token.size * scene.gridSizePx) / 2,
    y: landing.y + (token.size * scene.gridSizePx) / 2,
  };
  const { settings } = chaseGeometry(scene);
  const placedAll = await placedOnScene(prisma, scene.id);
  const onBody = placedAll.some((placed) =>
    chaseBodyContains(
      placed,
      chaseBodyOf(placed.vehicle),
      settings.direction,
      scene.gridSizePx,
      centre,
    ),
  );
  if (onBody) return null;
  const own = placedAll.find((row) => row.id === token.sceneVehicleId);
  if (!own) return null;
  const seated = await seatedOnScene(prisma, [own]);
  const { speed } = vehicleMotion(own, seated, scene);
  const mph = cpredSpeedMph(speed);
  if (mph <= 0) return null;
  return `${own.vehicle.name} jedzie ${mph} mil/h — wysiadka w biegu jest poza zasadami pościgu.`;
}
