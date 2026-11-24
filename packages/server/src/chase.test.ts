import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import type {
  CampaignSummary,
  CharacterView,
  ChaseSyncBroadcast,
  CombatOverspendAsk,
  SceneVehicleView,
  SceneView,
  SocketAck,
  StateSyncPayload,
  TokenView,
  VehicleView,
} from '@vtt/shared';
import {
  CPRED_INTERFACE_PLUGS_NAME,
  GM_OVER_BUDGET,
  chaseRoadByUrl,
  chaseRoadPatch,
  parseChasePlan,
  seatedTokenPosition,
  vehicleSeatCentre,
} from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';
import { exportCampaign } from './archive.js';
import { importCampaign } from './archive-campaign.js';
import { loadCpredRegistry } from './cpred.js';
import { drivesMovingByHand } from './realtime/chase-budget.js';
import { reseatChasePassengers, snapChaseVehiclesToLanes } from './realtime/chase.js';

/**
 * Etap 65b na żywych gniazdach: scena pościgu. MG zakłada scenę „Pościg”, stawia
 * auta na drodze (przycięte do pasa jezdni), gracze sami siadają w fotelach —
 * kierownica tylko dla właściciela auta albo za jego zgodą — a ruch auta niesie
 * figury z foteli. Figura w fotelu nie chodzi, a z auta wyciąga ją tylko MG.
 */

const TEST_DB = `./.test-${randomBytes(6).toString('hex')}.db`;
const GM_PASSWORD = 'test-haslo';

const config: ServerConfig = {
  port: 0,
  host: '127.0.0.1',
  clientOrigin: 'http://localhost:5173',
  databaseUrl: `file:${TEST_DB}`,
  gmName: 'MG',
  gmPassword: GM_PASSWORD,
  cookieSecret: 'test-cookie-secret',
  sessionTtlDays: 1,
  uploadsDir: mkdtempSync(join(tmpdir(), 'vtt-uploads-')),
  dataPublicDir: resolve(import.meta.dirname, '../../../data/public'),
  dataPrivateDir: resolve(import.meta.dirname, 'fixtures/no-private-data'),
  aiGatewayUrl: 'http://127.0.0.1:1',
  aiGatewayApiKey: '',
  aiHealthIntervalMs: 60_000,
  aiRequestTimeoutMs: 1000,
};

let built: BuiltApp;
let baseUrl: string;
let gmCookie: string;
let ownerCookie: string;
let ownerId: string;
let riderCookie: string;
let riderId: string;
let campaignId: string;
const openSockets: ClientSocket[] = [];

function cookieOf(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!raw) throw new Error('missing set-cookie header');
  return raw.split(';')[0]!;
}

function connect(cookie: string): Promise<ClientSocket> {
  const socket = ioClient(baseUrl, {
    extraHeaders: { cookie },
    reconnection: false,
    timeout: 3000,
  });
  openSockets.push(socket);
  return new Promise((resolveSocket, reject) => {
    const timer = setTimeout(() => reject(new Error('state:sync timeout')), 4000);
    socket.once('connect_error', reject);
    socket.once('state:sync', () => {
      clearTimeout(timer);
      resolveSocket(socket);
    });
  });
}

function waitForMatch<T>(
  socket: ClientSocket,
  event: string,
  matches: (payload: T) => boolean,
  ms = 4000,
): Promise<T> {
  return new Promise((resolveEvent, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, listener);
      reject(new Error(`${event} timeout`));
    }, ms);
    const listener = (payload: T) => {
      if (!matches(payload)) return;
      clearTimeout(timer);
      socket.off(event, listener);
      resolveEvent(payload);
    };
    socket.on(event, listener);
  });
}

function emitAck<T = undefined>(
  socket: ClientSocket,
  event: string,
  payload?: unknown,
): Promise<SocketAck<T>> {
  return new Promise((resolveAck, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} ack timeout`)), 6000);
    socket.emit(event, payload, (response: SocketAck<T>) => {
      clearTimeout(timer);
      resolveAck(response);
    });
  });
}

function data<T>(ack: SocketAck<T>, what: string): T {
  if (!ack.ok || ack.data === undefined) throw new Error(`${what} failed: ${JSON.stringify(ack)}`);
  return ack.data;
}

async function syncOf(socket: ClientSocket): Promise<StateSyncPayload> {
  const sync = waitForMatch<StateSyncPayload>(socket, 'state:sync', () => true);
  socket.emit('state:request');
  return sync;
}

beforeAll(async () => {
  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: config.databaseUrl },
    stdio: 'pipe',
  });
  built = await buildApp(config, { logger: false });
  await built.app.listen({ port: 0, host: '127.0.0.1' });
  const address = built.app.server.address();
  if (address === null || typeof address === 'string') throw new Error('no server address');
  baseUrl = `http://127.0.0.1:${address.port}`;

  const login = await built.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { login: 'MG', password: GM_PASSWORD },
  });
  gmCookie = cookieOf(login.headers['set-cookie']);
  const campaignRes = await built.app.inject({
    method: 'POST',
    url: '/api/campaigns',
    headers: { cookie: gmCookie },
    payload: { name: 'Wiadukt' },
  });
  campaignId = (campaignRes.json() as CampaignSummary).id;
  const ownerRes = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, campaignId, 'Kord'),
  });
  ownerCookie = cookieOf(ownerRes.headers['set-cookie']);
  ownerId = (ownerRes.json() as { user: { id: string } }).user.id;
  const riderRes = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, campaignId, 'Wega'),
  });
  riderCookie = cookieOf(riderRes.headers['set-cookie']);
  riderId = (riderRes.json() as { user: { id: string } }).user.id;
}, 60_000);

afterAll(async () => {
  for (const socket of openSockets) socket.disconnect();
  await built.app.close();
  try {
    unlinkSync(TEST_DB);
  } catch {
    // best effort — Windows may still hold the file
  }
});

describe('etap 65b: scena pościgu, auta i fotele', () => {
  let gm: ClientSocket;
  let owner: ClientSocket;
  let rider: ClientSocket;
  let scene: SceneView;
  let carId: string;
  let npcCarId: string;
  let car: SceneVehicleView;
  let npcCar: SceneVehicleView;
  let heroToken: TokenView;
  let riderToken: TokenView;

  const tokenRow = (id: string) => built.prisma.token.findUniqueOrThrow({ where: { id } });

  it('„Pościg” startuje otwarty, w skali 1 m, a auto staje w pasie jezdni', async () => {
    gm = await connect(gmCookie);
    owner = await connect(ownerCookie);
    rider = await connect(riderCookie);

    scene = data(
      await emitAck<SceneView>(gm, 'scene:create', { name: 'Wiadukt', kind: 'chase' }),
      'scene:create',
    );
    expect(scene).toMatchObject({
      kind: 'chase',
      visibility: 'open',
      metersPerSquare: 1,
      ambience: 'car',
    });
    scene = data(
      await emitAck<SceneView>(gm, 'scene:update', {
        sceneId: scene.id,
        patch: {
          width: 2400,
          height: 1800,
          grid: { sizePx: 100 },
          chase: { direction: 'right', road: { from: 6, to: 12 }, tempo: 40 },
        },
      }),
      'scene:update',
    );
    expect(scene.chase).toEqual({
      direction: 'right',
      tempo: 40,
      running: true,
      road: { from: 6, to: 12 },
      // Etap 72: jezdnia 6 kratek bez wbudowanej drogi — round(6 / 4) = 2 pasy.
      lanes: 2,
      lanesFromRoad: true,
      role: 'pursue',
      anchorId: null,
      pursuitSpeed: null,
      race: null,
      shiftSq: 0,
      autopilot: true,
    });
    const activated = waitForMatch(owner, 'scene:activate', () => true);
    await emitAck(gm, 'scene:activate', { sceneId: scene.id });
    await activated;

    const plain = data(
      await emitAck<SceneView>(gm, 'scene:create', { name: 'Klub' }),
      'scene:create map',
    );
    expect(plain.kind).toBe('map');
    expect(plain.ambience).toBe('none');

    const hero = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Iskra', ownerId }),
      'character:create Iskra',
    );
    const pal = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Wega', ownerId: riderId }),
      'character:create Wega',
    );
    carId = data(
      await emitAck<VehicleView>(gm, 'vehicle:create', {
        catalogId: 'vehicle.sample-kompakt',
        ownerCharacterId: hero.id,
      }),
      'vehicle:create',
    ).id;
    npcCarId = data(
      await emitAck<VehicleView>(gm, 'vehicle:create', {
        catalogId: 'vehicle.sample-kompakt',
        ownerCharacterId: null,
        name: 'Wóz Maelstromu',
      }),
      'vehicle:create npc',
    ).id;

    expect(
      await emitAck(gm, 'chase:place', { sceneId: plain.id, vehicleId: carId, x: 1, y: 1 }),
    ).toMatchObject({ ok: false, error: 'NOT_A_CHASE' });
    expect(
      await emitAck(owner, 'chase:place', { sceneId: scene.id, vehicleId: carId, x: 1, y: 1 }),
    ).toMatchObject({ ok: false, error: 'FORBIDDEN' });

    const riderSees = waitForMatch<ChaseSyncBroadcast>(
      rider,
      'chase:sync',
      (payload) => payload.vehicles.length === 1,
    );
    car = data(
      await emitAck<SceneVehicleView>(gm, 'chase:place', {
        sceneId: scene.id,
        vehicleId: carId,
        x: 900,
        y: 100,
      }),
      'chase:place',
    );
    // Jazda w prawo: w poprzek (y) pas 600–1200, bryła 3 kratki → środek ≥ 750.
    expect(car).toMatchObject({ x: 900, y: 750, layout: 'car-4', status: 'racing' });
    expect((await riderSees).vehicles[0]!.name).toBe('Kompakt Zetka');
    npcCar = data(
      await emitAck<SceneVehicleView>(gm, 'chase:place', {
        sceneId: scene.id,
        vehicleId: npcCarId,
        x: 1600,
        y: 1050,
      }),
      'chase:place npc',
    );
    // Gracz dostaje auto NPC-a ze sceną, choć nie ma go w `vehicles`.
    const sync = await syncOf(rider);
    expect(sync.sceneVehicles.map((row) => row.name).sort()).toEqual(
      ['Kompakt Zetka', 'Wóz Maelstromu'].sort(),
    );
    expect(sync.vehicles).toEqual([]);

    heroToken = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId: scene.id,
        name: 'Iskra',
        x: 200,
        y: 200,
        ownerId,
        characterId: hero.id,
      }),
      'token:create Iskra',
    );
    riderToken = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId: scene.id,
        name: 'Wega',
        x: 300,
        y: 200,
        ownerId: riderId,
        characterId: pal.id,
      }),
      'token:create Wega',
    );
    expect(heroToken.vehicleSeat).toBeNull();
  });

  it('gracz siada w fotelu, a kierownicę bierze tylko właściciel albo za jego zgodą', async () => {
    expect(
      (
        await emitAck(rider, 'vehicle:seat', {
          tokenId: riderToken.id,
          sceneVehicleId: car.id,
          seat: 1,
        })
      ).ok,
    ).toBe(true);
    const seated = await tokenRow(riderToken.id);
    const seatAt = vehicleSeatCentre(car, car, 1, 'right', 100)!;
    expect({ x: seated.x, y: seated.y }).toEqual(seatedTokenPosition(seatAt, 1, 100));
    expect(seated).toMatchObject({ sceneVehicleId: car.id, vehicleSeat: 1 });

    expect(
      await emitAck(rider, 'vehicle:seat', {
        tokenId: riderToken.id,
        sceneVehicleId: car.id,
        seat: 0,
      }),
    ).toMatchObject({ ok: false, error: 'DRIVER_SEAT_FORBIDDEN' });
    expect(
      await emitAck(rider, 'vehicle:seat', {
        tokenId: heroToken.id,
        sceneVehicleId: car.id,
        seat: 2,
      }),
    ).toMatchObject({ ok: false, error: 'FORBIDDEN' });
    expect(
      await emitAck(owner, 'vehicle:seat', {
        tokenId: heroToken.id,
        sceneVehicleId: car.id,
        seat: 1,
      }),
    ).toMatchObject({ ok: false, error: 'SEAT_TAKEN' });
    expect(
      await emitAck(rider, 'vehicle:seat', {
        tokenId: riderToken.id,
        sceneVehicleId: npcCar.id,
        seat: 1,
      }),
    ).toMatchObject({ ok: false, error: 'VEHICLE_SWITCH_GM_ONLY' });

    // Właściciel siada za kierownicą swojego auta, potem przesiada się do tyłu.
    expect(
      (
        await emitAck(owner, 'vehicle:seat', {
          tokenId: heroToken.id,
          sceneVehicleId: car.id,
          seat: 0,
        })
      ).ok,
    ).toBe(true);
    expect(
      (
        await emitAck(owner, 'vehicle:seat', {
          tokenId: heroToken.id,
          sceneVehicleId: car.id,
          seat: 2,
        })
      ).ok,
    ).toBe(true);

    // Zgoda: tylko właściciel (albo MG), i trzyma się karty figury.
    expect(
      await emitAck(rider, 'vehicle:allow-driver', {
        sceneVehicleId: car.id,
        tokenId: riderToken.id,
        allow: true,
      }),
    ).toMatchObject({ ok: false, error: 'FORBIDDEN' });
    const granted = data(
      await emitAck<SceneVehicleView>(owner, 'vehicle:allow-driver', {
        sceneVehicleId: car.id,
        tokenId: riderToken.id,
        allow: true,
      }),
      'vehicle:allow-driver',
    );
    expect(granted.driverTokenIds).toEqual([riderToken.id]);
    expect(
      (
        await emitAck(rider, 'vehicle:seat', {
          tokenId: riderToken.id,
          sceneVehicleId: car.id,
          seat: 0,
        })
      ).ok,
    ).toBe(true);
    expect((await tokenRow(riderToken.id)).vehicleSeat).toBe(0);
  });

  it('kara za kierownicą tylko w jadącym aucie i bez złącz interfejsu (21.11)', async () => {
    const driver = await tokenRow(riderToken.id);
    expect(driver.vehicleSeat).toBe(0);
    const at = (speed: number) =>
      built.prisma.sceneVehicle.update({ where: { id: car.id }, data: { speed } });
    const before = await built.prisma.sceneVehicle.findUniqueOrThrow({ where: { id: car.id } });
    await at(0);
    expect(await drivesMovingByHand(built.prisma, driver, [])).toBe(false);
    await at(60);
    expect(await drivesMovingByHand(built.prisma, driver, [])).toBe(true);
    expect(await drivesMovingByHand(built.prisma, driver, [CPRED_INTERFACE_PLUGS_NAME])).toBe(
      false,
    );
    expect(await drivesMovingByHand(built.prisma, { ...driver, vehicleSeat: 1 }, [])).toBe(false);
    await at(before.speed);
  });

  it('gracz sam wysiada ze stojącego auta obok swojego fotela (24.11)', async () => {
    expect(await tokenRow(heroToken.id)).toMatchObject({ sceneVehicleId: car.id, vehicleSeat: 2 });
    const before = await built.prisma.sceneVehicle.findUniqueOrThrow({ where: { id: car.id } });
    const engine = (started: boolean) =>
      built.prisma.sceneVehicle.update({ where: { id: car.id }, data: { started } });

    // Auto z kierowcą i zapalonym silnikiem jedzie — wysiadka tylko ręką MG.
    await engine(true);
    expect(await emitAck(owner, 'vehicle:exit', { tokenId: heroToken.id })).toMatchObject({
      ok: false,
      error: 'VEHICLE_MOVING',
    });
    await engine(false);
    expect(await emitAck(rider, 'vehicle:exit', { tokenId: heroToken.id })).toMatchObject({
      ok: false,
      error: 'FORBIDDEN',
    });
    expect((await emitAck(owner, 'vehicle:exit', { tokenId: heroToken.id })).ok).toBe(true);
    const out = await tokenRow(heroToken.id);
    expect(out).toMatchObject({ sceneVehicleId: null, vehicleSeat: null });
    // Fotel 3 (lewy tylny) przy jeździe w prawo: lewa burta u góry. Bryła 3 × 5
    // kratek o środku (900, 750) — figura staje nad nią, przy jej górnej krawędzi.
    expect(out.y + 100).toBeLessThanOrEqual(600);
    expect(out.y).toBeGreaterThanOrEqual(500);
    expect(Math.abs(out.x + 50 - 900)).toBeLessThanOrEqual(250);
    expect(await emitAck(owner, 'vehicle:exit', { tokenId: heroToken.id })).toMatchObject({
      ok: false,
      error: 'NOT_IN_VEHICLE',
    });

    expect(
      (
        await emitAck(owner, 'vehicle:seat', {
          tokenId: heroToken.id,
          sceneVehicleId: car.id,
          seat: 2,
        })
      ).ok,
    ).toBe(true);
    await engine(before.started);
  });

  it('figura w fotelu nie chodzi — ani krokiem, ani marszem', async () => {
    await emitAck(gm, 'scene:update', { sceneId: scene.id, patch: { playerMove: 'explore' } });
    expect(
      await emitAck(rider, 'token:move', { tokenId: riderToken.id, x: 0, y: 0, final: true }),
    ).toMatchObject({ ok: false, error: 'IN_VEHICLE' });
    expect(
      await emitAck(rider, 'token:walk', {
        tokenId: riderToken.id,
        route: [{ x: 100, y: 100 }],
      }),
    ).toMatchObject({ ok: false, error: 'IN_VEHICLE' });
    // 04.11.2026: klik MG w jezdnię też nie wyprowadza figury marszem —
    // wysiadka to przeciągnięcie (`token:move` ręką MG).
    expect(
      await emitAck(gm, 'token:walk', { tokenId: riderToken.id, route: [{ x: 100, y: 100 }] }),
    ).toMatchObject({ ok: false, error: 'IN_VEHICLE' });
  });

  it('ruch auta niesie figury z foteli', async () => {
    const moved = waitForMatch<{ token: TokenView }>(
      owner,
      'token:upsert',
      (payload) => payload.token.id === heroToken.id && payload.token.x > 1000,
    );
    const after = data(
      await emitAck<SceneVehicleView>(gm, 'chase:move', {
        sceneVehicleId: car.id,
        x: 1300,
        y: 1000,
      }),
      'chase:move',
    );
    expect(after).toMatchObject({ x: 1300, y: 1000 });
    const expected = seatedTokenPosition(vehicleSeatCentre(after, after, 2, 'right', 100)!, 1, 100);
    const row = await tokenRow(heroToken.id);
    expect({ x: row.x, y: row.y }).toEqual(expected);
    expect((await moved).token.vehicleSeat).toEqual({ sceneVehicleId: car.id, seat: 2 });
    expect(
      await emitAck(owner, 'chase:move', { sceneVehicleId: car.id, x: 0, y: 0 }),
    ).toMatchObject({ ok: false, error: 'NOT_DRIVER' });
  });

  it('start serwera przesadza figury stojącego auta na bieżący układ foteli', async () => {
    // 06.11: furgony siadają za kabiną — figura zapisana według starego układu
    // stała we wraku na masce, bo przesadza ją tylko ruch auta.
    const before = await tokenRow(heroToken.id);
    await built.prisma.token.update({
      where: { id: heroToken.id },
      data: { x: before.x - 200, y: before.y },
    });
    expect(await reseatChasePassengers(built.prisma)).toBe(1);
    const row = await tokenRow(heroToken.id);
    expect({ x: row.x, y: row.y }).toEqual({ x: before.x, y: before.y });
    expect(await reseatChasePassengers(built.prisma)).toBe(0);
  });

  it('start serwera stawia auto krzywo na jezdni na środku najbliższego pasa (etap 72)', async () => {
    // Jezdnia 6–12 kratek, 2 pasy: górny 600–900 (środek 750), dolny 900–1200 (1050).
    const before = await built.prisma.sceneVehicle.findUniqueOrThrow({ where: { id: car.id } });
    await built.prisma.sceneVehicle.update({ where: { id: car.id }, data: { y: 980 } });
    expect(await snapChaseVehiclesToLanes(built.prisma)).toBeGreaterThanOrEqual(1);
    const after = await built.prisma.sceneVehicle.findUniqueOrThrow({ where: { id: car.id } });
    expect({ x: after.x, y: after.y }).toEqual({ x: before.x, y: 1050 });
    expect(await snapChaseVehiclesToLanes(built.prisma)).toBe(0);
    await built.prisma.sceneVehicle.update({ where: { id: car.id }, data: { y: before.y } });
    await reseatChasePassengers(built.prisma);
  });

  it('MG przesadza do innego auta upuszczeniem i wysadza na jezdnię', async () => {
    const seat = vehicleSeatCentre(npcCar, npcCar, 1, 'right', 100)!;
    const corner = seatedTokenPosition(seat, 1, 100);
    expect(
      (
        await emitAck(gm, 'token:move', {
          tokenId: heroToken.id,
          x: corner.x,
          y: corner.y,
          final: true,
          dragged: true,
        })
      ).ok,
    ).toBe(true);
    expect(await tokenRow(heroToken.id)).toMatchObject({
      sceneVehicleId: npcCar.id,
      vehicleSeat: 1,
    });

    // 07.11.2026: lądowanie marszu MG (bez `dragged`) z auta nie wyprowadza.
    expect(
      await emitAck(gm, 'token:move', { tokenId: heroToken.id, x: 100, y: 100, final: true }),
    ).toMatchObject({ ok: false, error: 'IN_VEHICLE' });
    expect(await tokenRow(heroToken.id)).toMatchObject({ sceneVehicleId: npcCar.id });
    expect(
      (
        await emitAck(gm, 'token:move', {
          tokenId: heroToken.id,
          x: 100,
          y: 100,
          final: true,
          dragged: true,
        })
      ).ok,
    ).toBe(true);
    expect(await tokenRow(heroToken.id)).toMatchObject({ sceneVehicleId: null, vehicleSeat: null });
  });

  it('wysiadka z jadącego auta na jezdnię najpierw pyta MG (21.11)', async () => {
    const seat = vehicleSeatCentre(npcCar, npcCar, 1, 'right', 100)!;
    const corner = seatedTokenPosition(seat, 1, 100);
    const drop = (x: number, y: number) =>
      emitAck(gm, 'token:move', { tokenId: heroToken.id, x, y, final: true, dragged: true });
    expect((await drop(corner.x, corner.y)).ok).toBe(true);
    expect(await tokenRow(heroToken.id)).toMatchObject({ sceneVehicleId: npcCar.id });
    // Walka pościgu: prędkość auta to `SceneVehicle.speed` (10 = 50 mil/h).
    await built.prisma.scene.update({ where: { id: scene.id }, data: { chasePursuitSpeed: 10 } });
    await built.prisma.sceneVehicle.update({ where: { id: npcCar.id }, data: { speed: 10 } });
    try {
      const asked = waitForMatch<CombatOverspendAsk>(gm, 'combat:overspend-ask', () => true);
      expect(await drop(100, 100)).toEqual({ ok: false, error: GM_OVER_BUDGET });
      const ask = await asked;
      expect(ask.reason).toContain('jedzie 50 mil/h');
      expect(await tokenRow(heroToken.id)).toMatchObject({ sceneVehicleId: npcCar.id });
      expect((await emitAck(gm, 'combat:overspend', { askId: ask.askId })).ok).toBe(true);
      expect(await tokenRow(heroToken.id)).toMatchObject({ sceneVehicleId: null });
    } finally {
      await built.prisma.scene.update({
        where: { id: scene.id },
        data: { chasePursuitSpeed: null },
      });
      await built.prisma.sceneVehicle.update({ where: { id: npcCar.id }, data: { speed: 0 } });
    }
  });

  it('ręka MG sadza kierowcę i wysadza go na jezdnię — stół dostaje nowy widok aut (24.11)', async () => {
    // Bez `chase:sync` stół do przeładowania widział auto prowadzone i jadące
    // po wysiadce kierowcy, a bieżnię przewijaną jego dawną prędkością.
    const wheel = vehicleSeatCentre(npcCar, npcCar, 0, 'right', 100)!;
    const corner = seatedTokenPosition(wheel, 1, 100);
    const driven = waitForMatch<ChaseSyncBroadcast>(rider, 'chase:sync', (sync) =>
      sync.vehicles.some((row) => row.id === npcCar.id && row.control === 'driver'),
    );
    const drop = (x: number, y: number) =>
      emitAck(gm, 'token:move', { tokenId: heroToken.id, x, y, final: true, dragged: true });
    expect((await drop(corner.x, corner.y)).ok).toBe(true);
    expect(await tokenRow(heroToken.id)).toMatchObject({
      sceneVehicleId: npcCar.id,
      vehicleSeat: 0,
    });
    await driven;

    const empty = waitForMatch<ChaseSyncBroadcast>(rider, 'chase:sync', (sync) =>
      sync.vehicles.some((row) => row.id === npcCar.id && row.control === 'none'),
    );
    const asked = waitForMatch<CombatOverspendAsk>(gm, 'combat:overspend-ask', () => true);
    const out = await drop(100, 100);
    if (!out.ok) {
      // Auto jedzie (poza walką prędkość startowa) — MG potwierdza wysiadkę w biegu.
      expect(out).toEqual({ ok: false, error: GM_OVER_BUDGET });
      expect((await emitAck(gm, 'combat:overspend', { askId: (await asked).askId })).ok).toBe(true);
    }
    expect(await tokenRow(heroToken.id)).toMatchObject({ sceneVehicleId: null });
    const sync = await empty;
    expect(sync.vehicles.find((row) => row.id === npcCar.id)).toMatchObject({
      control: 'none',
      speed: 0,
    });
  });

  it('poza walką zatrzymane auto zostaje w tyle za jadącym autem drużyny (24.11)', async () => {
    // Wega prowadzi „Kompakt Zetkę” (auto drużyny), wóz Maelstromu jest pusty — stoi.
    expect(await tokenRow(riderToken.id)).toMatchObject({ sceneVehicleId: car.id, vehicleSeat: 0 });
    const xOf = async (id: string) =>
      (await built.prisma.sceneVehicle.findUniqueOrThrow({ where: { id } })).x;
    const ownBefore = await xOf(car.id);
    const before = await xOf(npcCar.id);
    // Jazda w prawo: zatrzymane auto jedzie z asfaltem w lewo. Krok planuje
    // każde rozesłanie aut — tu silnik wozu Maelstromu, który MG gasi.
    const coasted = waitForMatch<ChaseSyncBroadcast>(
      rider,
      'chase:sync',
      (sync) => (sync.vehicles.find((row) => row.id === npcCar.id)?.x ?? before) < before,
    );
    expect((await emitAck(gm, 'vehicle:engine', { sceneVehicleId: npcCar.id, on: false })).ok).toBe(
      true,
    );
    const sync = await coasted;
    const own = sync.vehicles.find((row) => row.id === car.id)!;
    expect(own).toMatchObject({ party: true, control: 'driver', x: ownBefore });
    expect(own.speed).toBeGreaterThan(0);
    expect(sync.vehicles.find((row) => row.id === npcCar.id)).toMatchObject({
      speed: 0,
      status: 'racing',
    });

    // Wega wysiada: auto drużyny staje, droga staje, nic już nie jedzie w tył.
    const asked = waitForMatch<CombatOverspendAsk>(gm, 'combat:overspend-ask', () => true);
    const out = await emitAck(gm, 'token:move', {
      tokenId: riderToken.id,
      x: 100,
      y: 100,
      final: true,
      dragged: true,
    });
    if (!out.ok) {
      expect((await emitAck(gm, 'combat:overspend', { askId: (await asked).askId })).ok).toBe(true);
    }
    expect(await tokenRow(riderToken.id)).toMatchObject({ sceneVehicleId: null });
    await new Promise((resolveWait) => setTimeout(resolveWait, 1500));
    const stoppedAt = await xOf(npcCar.id);
    await new Promise((resolveWait) => setTimeout(resolveWait, 1500));
    expect(await xOf(npcCar.id)).toBe(stoppedAt);

    // Stan dla kolejnych testów.
    expect(
      (
        await emitAck(gm, 'vehicle:seat', {
          tokenId: riderToken.id,
          sceneVehicleId: car.id,
          seat: 0,
        })
      ).ok,
    ).toBe(true);
    await built.prisma.sceneVehicle.update({
      where: { id: npcCar.id },
      data: { x: npcCar.x, y: npcCar.y, started: true },
    });
  });

  it('portret upuszczony z panelu na wolny fotel sadza nową figurę (21.11)', async () => {
    // Fotel nie leży na kratce: z samego przyciągnięcia do kratki figura
    // stawała obok auta i nie siadała.
    const seat = vehicleSeatCentre(npcCar, npcCar, 2, 'right', 100)!;
    const created = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId: scene.id,
        name: 'Pasażer z panelu',
        x: seat.x - 50 + 7,
        y: seat.y - 50 - 9,
      }),
      'token:create',
    );
    expect(created.vehicleSeat).toEqual({ sceneVehicleId: npcCar.id, seat: 2 });
    const row = await tokenRow(created.id);
    expect(row).toMatchObject({ sceneVehicleId: npcCar.id, vehicleSeat: 2 });
    expect({ x: row.x, y: row.y }).toEqual(seatedTokenPosition(seat, 1, 100));
    await built.prisma.token.delete({ where: { id: created.id } });
  });

  it('kampania w paczce niesie auta na scenie i fotele', async () => {
    const file = await exportCampaign(built.prisma, campaignId, { includeChat: false });
    const chaseScene = file?.payload.scenes.find((row) => row.id === scene.id);
    expect(chaseScene?.sceneVehicles?.length).toBe(2);
    expect(chaseScene?.scene).toMatchObject({ kind: 'chase', chaseDirection: 'right' });
    const seatedRow = chaseScene?.tokens.find((row) => row.id === riderToken.id);
    expect(seatedRow).toMatchObject({ sceneVehicleId: car.id, vehicleSeat: 0 });
  });

  it('pościg zamieniony w mapę wysadza wszystkich na miejscu', async () => {
    const before = await tokenRow(riderToken.id);
    const emptied = waitForMatch<ChaseSyncBroadcast>(
      rider,
      'chase:sync',
      (payload) => payload.vehicles.length === 0,
    );
    const asMap = data(
      await emitAck<SceneView>(gm, 'scene:update', { sceneId: scene.id, patch: { kind: 'map' } }),
      'scene:update kind',
    );
    // Mapa nie słyszy jazdy, którą dał jej pościg.
    expect(asMap.ambience).toBe('none');
    await emptied;
    const after = await tokenRow(riderToken.id);
    expect(after).toMatchObject({ sceneVehicleId: null, x: before.x, y: before.y });
    expect(await built.prisma.sceneVehicle.count({ where: { sceneId: scene.id } })).toBe(0);
  });

  it('skasowany pojazd schodzi z drogi', async () => {
    const back = data(
      await emitAck<SceneView>(gm, 'scene:update', { sceneId: scene.id, patch: { kind: 'chase' } }),
      'scene:update kind chase',
    );
    expect(back.ambience).toBe('car');
    data(
      await emitAck<SceneVehicleView>(gm, 'chase:place', {
        sceneId: scene.id,
        vehicleId: npcCarId,
        x: 1000,
        y: 900,
      }),
      'chase:place again',
    );
    const gone = waitForMatch<ChaseSyncBroadcast>(
      gm,
      'chase:sync',
      (payload) => payload.sceneId === scene.id && payload.vehicles.length === 0,
    );
    expect((await emitAck(gm, 'vehicle:delete', { vehicleId: npcCarId })).ok).toBe(true);
    await gone;
  });
});

describe('kreator pościgu (03.11): wbudowana droga jako tło', () => {
  it('MG kładzie drogę z listy jedną łatą, a adres spoza listy odpada', async () => {
    const gm = await connect(gmCookie);
    const created = data(
      await emitAck<SceneView>(gm, 'scene:create', { name: 'Neonowa ulica', kind: 'chase' }),
      'scene:create',
    );
    // Domyślnie auta jadą w lewo (decyzja MG z 04.11).
    expect(created.chase.direction).toBe('left');
    const preset = chaseRoadByUrl('/art/roads/neon-street.webp')!;
    // Rozmiar z drutu się nie liczy — serwer bierze go z listy dróg.
    const patch = chaseRoadPatch(preset);
    const view = data(
      await emitAck<SceneView>(gm, 'scene:update', {
        sceneId: created.id,
        patch: { ...patch, background: { url: preset.url, width: 10, height: 10 } },
      }),
      'scene:update road',
    );
    expect(view.background).toEqual({ url: preset.url, width: 3500, height: 2400 });
    expect(view).toMatchObject({ width: 3500, height: 2400, metersPerSquare: 1 });
    expect(view.grid).toMatchObject({ sizePx: 100, offsetX: 0, offsetY: 0 });
    expect(view.chase).toMatchObject({ direction: 'left', road: { from: 6, to: 18 } });

    const fake = await emitAck(gm, 'scene:update', {
      sceneId: created.id,
      patch: { background: { url: '/art/roads/nope.webp', width: 3500, height: 1800 } },
    });
    expect(fake).toMatchObject({ ok: false, error: 'UPLOAD_NOT_FOUND' });

    // Mapa zamieniona w pościg też rusza w lewo, choć kolumna stoi na „w prawo”.
    const plain = data(
      await emitAck<SceneView>(gm, 'scene:create', { name: 'Parking' }),
      'scene:create map',
    );
    const switched = data(
      await emitAck<SceneView>(gm, 'scene:update', {
        sceneId: plain.id,
        patch: { kind: 'chase' },
      }),
      'scene:update kind',
    );
    expect(switched.chase.direction).toBe('left');

    const file = await exportCampaign(built.prisma, campaignId, { includeChat: false });
    expect(JSON.stringify(file)).toContain('/art/roads/neon-street.webp');
  });
});

describe('etap 72f1: pasy, rola drużyny i zamiar w paczce', () => {
  it('MG wpisuje liczbę pasów na własnej mapie, auta stają na pasach, a paczka niesie wszystko', async () => {
    const gm = await connect(gmCookie);
    const created = data(
      await emitAck<SceneView>(gm, 'scene:create', { name: 'Pasy', kind: 'chase' }),
      'scene:create',
    );
    // Jezdnia 4–16 (12 kratek) bez wbudowanej drogi — round(12 / 4) = 3 pasy.
    const roadView = data(
      await emitAck<SceneView>(gm, 'scene:update', {
        sceneId: created.id,
        patch: { chase: { direction: 'left', road: { from: 4, to: 16 } } },
      }),
      'scene:update road',
    );
    expect(roadView.chase).toMatchObject({ lanes: 3, lanesFromRoad: true, role: 'pursue' });

    const vehicleIds: string[] = [];
    for (const name of ['Furgon', 'Eskorta']) {
      vehicleIds.push(
        data(
          await emitAck<VehicleView>(gm, 'vehicle:create', {
            catalogId: 'vehicle.sample-kompakt',
            ownerCharacterId: null,
            name,
          }),
          `vehicle:create ${name}`,
        ).id,
      );
    }
    const [van, escort] = [
      data(
        await emitAck<SceneVehicleView>(gm, 'chase:place', {
          sceneId: created.id,
          vehicleId: vehicleIds[0],
          x: 1000,
          y: 800,
        }),
        'chase:place van',
      ),
      data(
        await emitAck<SceneVehicleView>(gm, 'chase:place', {
          sceneId: created.id,
          vehicleId: vehicleIds[1],
          x: 1800,
          y: 1500,
        }),
        'chase:place escort',
      ),
    ];

    // Dwa pasy po 6 kratek: środki 7 i 13 — auta przyciągają się do nich.
    const twoLanes = data(
      await emitAck<SceneView>(gm, 'scene:update', {
        sceneId: created.id,
        patch: { chase: { lanes: 2, role: 'flee' } },
      }),
      'scene:update lanes',
    );
    expect(twoLanes.chase).toMatchObject({ lanes: 2, lanesFromRoad: false, role: 'flee' });
    const rows = await built.prisma.sceneVehicle.findMany({ where: { sceneId: created.id } });
    expect(rows.find((row) => row.id === van.id)?.y).toBe(700);
    expect(rows.find((row) => row.id === escort.id)?.y).toBe(1300);

    expect(
      (
        await emitAck(gm, 'chase:intent', {
          sceneVehicleId: escort.id,
          intent: 'keep',
          targetId: van.id,
        })
      ).ok,
    ).toBe(true);
    // Własna prędkość startowa auta (72f2) jedzie w paczce.
    data(
      await emitAck(gm, 'chase:set-speed', { sceneVehicleId: van.id, speed: 30 }),
      'chase:set-speed',
    );
    // Plan rund (72f3) wskazuje auta tej sceny — w kopii wskaże nowe.
    data(
      await emitAck(gm, 'chase:plan', {
        sceneId: created.id,
        plan: [
          {
            id: 'p1',
            round: 2,
            text: null,
            kind: 'reinforce',
            vehicleId: escort.id,
            lane: 0,
            side: 'front',
            speed: 20,
          },
          { id: 'p2', round: 3, text: 'syrena', kind: 'note' },
        ],
      }),
      'chase:plan',
    );
    const file = await exportCampaign(built.prisma, campaignId, { includeChat: false });
    const packed = file?.payload.scenes.find((row) => row.id === created.id);
    expect(packed?.scene).toMatchObject({
      chaseLanes: 2,
      chaseRole: 'flee',
      chaseAutopilot: true,
    });
    expect(packed?.sceneVehicles?.find((row) => row.id === escort.id)).toMatchObject({
      intent: 'keep',
      intentTargetId: van.id,
      intentGapSq: -8,
    });

    // Wczytana kampania: zamiar wskazuje nowe auto, pasy i rola zostają.
    const registry = await loadCpredRegistry(
      config.dataPublicDir,
      config.dataPrivateDir,
      built.app.log,
    );
    const { gmId } = await built.prisma.campaign.findUniqueOrThrow({ where: { id: campaignId } });
    const copyId = `c${randomBytes(8).toString('hex')}`;
    const imported = await importCampaign(built.prisma, registry, file, {
      campaignId: copyId,
      gmId: gmId!,
      name: 'Pasy — kopia',
    });
    expect('code' in imported).toBe(false);
    const copy = await built.prisma.scene.findFirstOrThrow({
      where: { campaignId: copyId, name: 'Pasy' },
      include: { vehicles: { include: { vehicle: true } } },
    });
    expect(copy).toMatchObject({ chaseLanes: 2, chaseRole: 'flee' });
    const copyVan = copy.vehicles.find((row) => row.vehicle.name === 'Furgon')!;
    const copyEscort = copy.vehicles.find((row) => row.vehicle.name === 'Eskorta')!;
    expect(copyEscort).toMatchObject({
      intent: 'keep',
      intentTargetId: copyVan.id,
      intentGapSq: -8,
    });
    expect(copyVan.startSpeed).toBe(30);
    expect(copyEscort.startSpeed).toBeNull();
    expect(parseChasePlan(copy.chasePlan)).toMatchObject([
      { id: 'p1', vehicleId: copyEscort.id, speed: 20, status: 'planned' },
      { id: 'p2', text: 'syrena' },
    ]);

    // Powrót do „z drogi” i wbudowana droga: pasy namalowane, liczba MG odpada.
    const auto = data(
      await emitAck<SceneView>(gm, 'scene:update', {
        sceneId: created.id,
        patch: { chase: { lanesFromRoad: true } },
      }),
      'scene:update lanesFromRoad',
    );
    expect(auto.chase).toMatchObject({ lanes: 3, lanesFromRoad: true });
    const preset = chaseRoadByUrl('/art/roads/neon-street.webp')!;
    const neon = data(
      await emitAck<SceneView>(gm, 'scene:update', {
        sceneId: created.id,
        patch: { ...chaseRoadPatch(preset), chase: { ...chaseRoadPatch(preset).chase, lanes: 5 } },
      }),
      'scene:update neon',
    );
    expect(neon.chase).toMatchObject({ lanes: 3, lanesFromRoad: true });
    expect(
      (await built.prisma.scene.findUniqueOrThrow({ where: { id: created.id } })).chaseLanes,
    ).toBeNull();
  });
});
