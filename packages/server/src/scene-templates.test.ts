import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, mkdtempSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import type {
  CampaignSummary,
  CombatView,
  SceneTemplateCreateResult,
  SceneVehicleView,
  SceneViewBroadcast,
  StateSyncPayload,
  TokenSyncBroadcast,
  SceneTemplateSummary,
  SocketAck,
} from '@vtt/shared';
import type { CpredCharacterData } from '@vtt/shared';
import {
  parseChasePlan,
  readCpredAnimalStock,
  readCpredVehicle,
  seatedTokenPosition,
  vehicleSeatCentre,
} from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';
import { chaseBodyOf } from './realtime/chase.js';

/**
 * Etap 66: sceny przykładowe z `data/public/scenes`. MG widzi listę wzorców
 * i zakłada z nich zwykłą scenę kampanii — z autami, kartami NPC-ów, figurami
 * w fotelach i notatkami MG. Testy chodzą na próbce kompendium (bez
 * `data/private`), więc wzorzec musi stanąć z alternatyw z próbki.
 *
 * Katalog wzorców to kopia scen z repo plus fikstura pościgu
 * (`fixtures/scene-templates/test-poscig`) — testy auta i foteli nie zależą
 * od tego, jakie pościgi akurat leżą w przykładowych (04.11 MG skasował
 * „Pościg na wiadukcie”, z którego fikstura powstała).
 */

const SCENE_TEMPLATES_DIR = mkdtempSync(join(tmpdir(), 'vtt-scene-templates-'));
cpSync(resolve(import.meta.dirname, '../../../data/public/scenes'), SCENE_TEMPLATES_DIR, {
  recursive: true,
});
cpSync(resolve(import.meta.dirname, 'fixtures/scene-templates'), SCENE_TEMPLATES_DIR, {
  recursive: true,
});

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
  sceneTemplatesDir: SCENE_TEMPLATES_DIR,
  // Portrety figur „Reklamacji” (21.11) pochodzą z zestawu przykładowego.
  samplePortraitsDir: resolve(import.meta.dirname, '../assets/sample-portraits'),
  dataPrivateDir: resolve(import.meta.dirname, 'fixtures/no-private-data'),
  aiGatewayUrl: 'http://127.0.0.1:1',
  aiGatewayApiKey: '',
  aiHealthIntervalMs: 60_000,
  aiRequestTimeoutMs: 1000,
};

let built: BuiltApp;
let baseUrl: string;
let gmCookie: string;
let playerCookie: string;
let campaignId: string;
const openSockets: ClientSocket[] = [];

function cookieOf(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!raw) throw new Error('missing set-cookie header');
  return raw.split(';')[0]!;
}

function connectWithSync(
  cookie: string,
): Promise<{ socket: ClientSocket; sync: StateSyncPayload }> {
  const socket = ioClient(baseUrl, {
    extraHeaders: { cookie },
    reconnection: false,
    timeout: 3000,
  });
  openSockets.push(socket);
  return new Promise((resolveSocket, reject) => {
    const timer = setTimeout(() => reject(new Error('state:sync timeout')), 4000);
    socket.once('connect_error', reject);
    socket.once('state:sync', (sync: StateSyncPayload) => {
      clearTimeout(timer);
      resolveSocket({ socket, sync });
    });
  });
}

async function connect(cookie: string): Promise<ClientSocket> {
  return (await connectWithSync(cookie)).socket;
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
    const timer = setTimeout(() => reject(new Error(`${event} ack timeout`)), 8000);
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
    payload: { name: 'Przykłady' },
  });
  campaignId = (campaignRes.json() as CampaignSummary).id;
  const playerRes = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, campaignId, 'Kord'),
  });
  playerCookie = cookieOf(playerRes.headers['set-cookie']);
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

describe('etap 66: sceny przykładowe', () => {
  let gm: ClientSocket;

  it('MG widzi wzorce, gracz nie', async () => {
    gm = await connect(gmCookie);
    const player = await connect(playerCookie);
    const list = data(await emitAck<SceneTemplateSummary[]>(gm, 'scene:templates'), 'templates');
    expect(list.find((row) => row.id === 'test-poscig')).toMatchObject({
      name: 'Pościg testowy',
      category: 'examples',
      kind: 'chase',
      backgroundUrl: null,
      vehicles: 3,
      figures: 5,
    });
    expect(await emitAck(player, 'scene:templates')).toMatchObject({ ok: false });
    expect(
      await emitAck(player, 'scene:from-template', { templateId: 'test-poscig' }),
    ).toMatchObject({ ok: false });
  });

  it('nieznany albo podejrzany wzorzec — TEMPLATE_NOT_FOUND', async () => {
    for (const templateId of ['nie-ma-takiego', '../private', 'Poscig']) {
      expect(await emitAck(gm, 'scene:from-template', { templateId })).toMatchObject({
        ok: false,
        error: 'TEMPLATE_NOT_FOUND',
      });
    }
  });

  it('wzorzec pościgu staje z autami, gangerami w fotelach i notatkami MG', async () => {
    const result = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:from-template', {
        templateId: 'test-poscig',
      }),
      'from-template',
    );
    // Próbka z `data/public` ma alternatywę dla każdego wpisu wzorca; nieznany
    // stan figury (66c) wypada i trafia na listę dla MG.
    expect(result.missing).toEqual(['status:nie-ma-takiego-stanu']);

    const scene = await built.prisma.scene.findUniqueOrThrow({ where: { id: result.sceneId } });
    expect(scene).toMatchObject({
      campaignId,
      name: 'Pościg testowy',
      active: false,
      kind: 'chase',
      chaseDirection: 'left',
      chaseTempo: 40,
      chaseRoadFrom: 3,
      chaseRoadTo: 9,
      // Etap 72f1: liczba pasów i rola z wzorca.
      chaseLanes: 2,
      chaseRole: 'pursue',
      visibility: 'open',
      metersPerSquare: 1,
      backgroundUrl: null,
      width: 1448,
      height: 1086,
    });
    expect(scene.spawnX).toBeCloseTo(6.5 * 60.333333);

    const placed = await built.prisma.sceneVehicle.findMany({
      where: { sceneId: scene.id },
      include: { vehicle: true },
    });
    expect(placed).toHaveLength(3);
    const taxi = placed.find((row) => row.vehicle.name === 'Kradziona taksówka')!;
    const pickup = placed.find((row) => row.vehicle.name === 'Pickup Maelstromu')!;
    const reserve = placed.find((row) => row.vehicle.name === 'Posiłki Maelstromu')!;
    expect([taxi.status, pickup.status, reserve.status]).toEqual(['racing', 'racing', 'behind']);
    // Zamiary (72f1): cel to nowe auto sceny, „Trzymaj dystans” z odstępem wzorca
    // (posiłki 4,5 kratki za pickupem — jazda w lewo).
    expect(taxi).toMatchObject({ intent: 'manual', intentTargetId: null });
    expect(pickup).toMatchObject({ intent: 'pursue', intentTargetId: taxi.id, intentGapSq: null });
    expect(reserve).toMatchObject({ intent: 'keep', intentTargetId: pickup.id });
    expect(reserve.intentGapSq).toBeCloseTo(-4.5);
    // Własna prędkość startowa (72f2) — tylko w aucie, które ją ma we wzorcu.
    expect(reserve.startSpeed).toBe(30);
    expect(taxi.startSpeed).toBeNull();
    // Plan rund (72f3): klucze aut wzorca zamienione na auta sceny, po rundach.
    expect(parseChasePlan(scene.chasePlan)).toMatchObject([
      { id: 'p2', round: 2, kind: 'obstacle', beforeId: taxi.id, status: 'planned', dueRound: 2 },
      { id: 'p1', round: 3, kind: 'reinforce', vehicleId: reserve.id, lane: 1, side: 'rear' },
      { id: 'p3', round: 4, kind: 'note', text: 'Pickup strzela z okna' },
    ]);
    // Auta stoją na środkach pasów: jezdnia 3–9 na dwa pasy — 4,5 i 7,5 kratki.
    for (const row of placed) {
      const lane = row.y / scene.gridSizePx;
      expect([4.5, 7.5].some((centre) => Math.abs(lane - centre) < 0.01)).toBe(true);
    }
    expect(taxi.vehicle).toMatchObject({ campaignId, ownerCharacterId: null });
    expect(taxi.vehicle.imageUrl).toBe('/art/vehicles/taksowka.webp');
    expect(readCpredVehicle(taxi.vehicle.system).upgrades.map((row) => row.upgradeId)).toEqual([
      'spikes',
    ]);
    const pickupStats = readCpredVehicle(pickup.vehicle.system);
    expect(pickupStats.catalogId).toBe('vehicle.sample-kompakt');
    expect(pickupStats.upgrades.map((row) => row.upgradeId)).toEqual(['reinforced', 'ram']);
    // Wzmocniona konstrukcja: PUK pełne z +20.
    expect(pickupStats.hp).toBe(pickupStats.hpMax + 20);
    // Taksówka z przodu (droga jedzie w lewo), pickup z tyłu, obie w pasie 3–9.
    expect(taxi.x).toBeLessThan(pickup.x);
    for (const row of placed) {
      expect(row.y - 1.5 * scene.gridSizePx).toBeGreaterThanOrEqual(3 * scene.gridSizePx - 0.01);
      expect(row.y + 1.5 * scene.gridSizePx).toBeLessThanOrEqual(9 * scene.gridSizePx + 0.01);
    }

    const all = await built.prisma.token.findMany({
      where: { sceneId: scene.id },
      include: { character: true },
      orderBy: { vehicleSeat: 'asc' },
    });
    expect(all).toHaveLength(5);
    const hostage = all.find((row) => row.name === 'Zakładnik')!;
    expect(hostage).toMatchObject({ sceneVehicleId: taxi.id, vehicleSeat: 3 });
    expect(JSON.parse(hostage.statuses)).toEqual(['unconscious']);
    const tokens = all.filter((row) => row.sceneVehicleId === pickup.id);
    expect(tokens.map((row) => [row.name, row.vehicleSeat])).toEqual([
      ['Szczęka', 0],
      ['Bolec', 1],
      ['Rdza', 2],
    ]);
    for (const token of tokens) {
      expect(token.sceneVehicleId).toBe(pickup.id);
      expect(token.disposition).toBe('hostile');
      const seat = vehicleSeatCentre(
        pickup,
        chaseBodyOf(pickup.vehicle),
        token.vehicleSeat!,
        'left',
        scene.gridSizePx,
      )!;
      expect({ x: token.x, y: token.y }).toEqual(seatedTokenPosition(seat, 1, scene.gridSizePx));
      expect(token.character).toMatchObject({ campaignId, ownerId: null });
    }
    // Karta zapisana tak, jak widzi ją stół (`mergeCharacterData`) — czytamy surowy JSON.
    const boss = JSON.parse(tokens[2]!.character!.data) as CpredCharacterData;
    expect(boss.stats.body).toBe(8);
    expect(boss.weapons.map((row) => row.name)).toEqual(
      expect.arrayContaining(['Zardzewiak', 'Szpon']),
    );
    expect(boss.armor.map((row) => row.location).sort()).toEqual(['body', 'head']);

    const notes = await built.prisma.mapNote.findMany({ where: { sceneId: scene.id } });
    expect(notes).toHaveLength(3);
    expect(notes.every((note) => note.text.length > 100)).toBe(true);
  });

  it('druga kopia tego samego wzorca dostaje numer w nazwie', async () => {
    const again = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:from-template', {
        templateId: 'test-poscig',
      }),
      'from-template 2',
    );
    const scene = await built.prisma.scene.findUniqueOrThrow({ where: { id: again.sceneId } });
    expect(scene.name).toBe('Pościg testowy 2');
    // Każda kopia ma własne auta i karty — nic nie jest dzielone między scenami.
    expect(await built.prisma.vehicle.count({ where: { campaignId } })).toBe(6);
    expect(await built.prisma.character.count({ where: { campaignId } })).toBe(10);
  });

  it('auto w rezerwie (66c): gracz nie widzi ani auta, ani załogi; załoga poza walką do „Przywróć”', async () => {
    const result = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:from-template', {
        templateId: 'test-poscig',
      }),
      'from-template 3',
    );
    const sceneId = result.sceneId;
    const reserve = await built.prisma.sceneVehicle.findFirstOrThrow({
      where: { sceneId, status: 'behind' },
    });
    const crew = await built.prisma.token.findFirstOrThrow({
      where: { sceneId, sceneVehicleId: reserve.id },
    });
    expect(crew.name).toBe('Gwint');

    expect((await emitAck(gm, 'scene:activate', { sceneId })).ok).toBe(true);
    const { socket: player, sync } = await connectWithSync(playerCookie);
    expect(sync.scene?.id).toBe(sceneId);
    expect(sync.sceneVehicles.map((row) => row.id)).not.toContain(reserve.id);
    expect(sync.tokens.map((row) => row.name).sort()).toEqual(
      ['Bolec', 'Rdza', 'Szczęka', 'Zakładnik'].sort(),
    );
    // MG widzi wszystko.
    const { sync: gmSync } = await connectWithSync(gmCookie);
    expect(gmSync.tokens.map((row) => row.id)).toContain(crew.id);

    // „Wszystkie figury na scenie” — załoga rezerwy zostaje poza kolejką.
    const everyone = await built.prisma.token.findMany({ where: { sceneId } });
    const combat = data(
      await emitAck<CombatView>(gm, 'combat:start', {
        sceneId,
        tokenIds: everyone.map((row) => row.id),
      }),
      'combat:start',
    );
    expect(combat.combatants.map((row) => row.tokenId)).not.toContain(crew.id);
    expect(combat.combatants).toHaveLength(4);

    // „Przywróć do pościgu” wprowadza auto i załogę na mapę gracza.
    const shown = waitForMatch<TokenSyncBroadcast>(player, 'token:sync', (payload) =>
      payload.tokens.some((row) => row.id === crew.id),
    );
    const back = data(
      await emitAck<SceneVehicleView>(gm, 'chase:restore', { sceneVehicleId: reserve.id }),
      'chase:restore',
    );
    expect(back.status).toBe('racing');
    expect((await shown).tokens.find((row) => row.id === crew.id)?.name).toBe('Gwint');
  });
});

describe('etap 72g: „Reklamacja” — scena przykładowa pościgu w modelu prędkości i pasów', () => {
  it('staje na Neonowej ulicy bez braków: kombi, furgon z zamiarem, radiowóz w rezerwie, plan rund, Piotrówna skuta', async () => {
    const gm = await connect(gmCookie);
    const list = data(await emitAck<SceneTemplateSummary[]>(gm, 'scene:templates'), 'templates');
    expect(list.find((row) => row.id === 'reklamacja')).toMatchObject({
      name: 'Reklamacja',
      kind: 'chase',
      backgroundUrl: '/art/roads/neon-street.webp',
      vehicles: 3,
      figures: 5,
    });
    // Stare wzorce pościgu zniknęły (MG 21.11).
    expect(list.map((row) => row.id)).not.toContain('zastaw');
    expect(list.map((row) => row.id)).not.toContain('ostatni-zjazd');
    const result = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:from-template', {
        templateId: 'reklamacja',
      }),
      'from-template',
    );
    expect(result.missing).toEqual([]);

    const scene = await built.prisma.scene.findUniqueOrThrow({ where: { id: result.sceneId } });
    expect(scene).toMatchObject({
      kind: 'chase',
      backgroundUrl: '/art/roads/neon-street.webp',
      chaseDirection: 'left',
      // Prędkość startowa 100 mil/h — oba kompakty od razu przy maksimum.
      chaseTempo: 20,
      chaseRunning: true,
      chaseRoadFrom: 6,
      chaseRoadTo: 18,
      chaseRole: 'pursue',
      // Neonowa ulica niesie trzy namalowane pasy — wzorzec nie wpisuje liczby.
      chaseLanes: null,
      spawnX: 2950,
      spawnY: 1600,
    });

    const placed = await built.prisma.sceneVehicle.findMany({
      where: { sceneId: scene.id },
      include: { vehicle: true },
    });
    const byName = new Map(placed.map((row) => [row.vehicle.name, row]));
    expect([...byName.keys()].sort()).toEqual(
      ['Furgon Militechu', 'Kombi z dziupli', 'Radiowóz NCPD'].sort(),
    );
    const van = byName.get('Furgon Militechu')!;
    const party = byName.get('Kombi z dziupli')!;
    const police = byName.get('Radiowóz NCPD')!;
    expect(van.vehicle).toMatchObject({
      layout: 'van-6',
      imageUrl: '/art/vehicles/militech-furgon.webp',
    });
    expect(readCpredVehicle(van.vehicle.system).upgrades.map((row) => row.upgradeId)).toEqual([
      'armoredHull',
      'bulletproofGlass',
      'nitro',
      'spikes',
    ]);
    expect(readCpredVehicle(party.vehicle.system)).toMatchObject({ catalogId: 'vehicle.wloczega' });
    expect(readCpredVehicle(party.vehicle.system).upgrades.map((row) => row.upgradeId)).toEqual([
      'ram',
      'nitro',
    ]);
    // Zamiary: furgon ucieka, radiowóz blokuje kombi; auto drużyny prowadzi gracz.
    expect(van).toMatchObject({
      status: 'racing',
      intent: 'cruise',
      intentTargetId: null,
      startSpeed: 10,
    });
    expect(party).toMatchObject({ status: 'racing', intent: 'manual' });
    expect(police).toMatchObject({ status: 'behind', intent: 'block', intentTargetId: party.id });
    // Furgon z przodu (jazda w lewo) na środkowym pasie, kombi w miejscu kadru
    // (30% od tylnej krawędzi), radiowóz w rezerwie na górnym pasie.
    expect(van.x).toBe(1200);
    expect(van.y).toBe(1200);
    expect(party.x).toBe(2450);
    expect(party.y).toBe(1200);
    expect(police.y).toBe(800);

    // Plan rund: klucze aut wzorca zamienione na auta sceny, po rundach.
    expect(parseChasePlan(scene.chasePlan)).toMatchObject([
      { id: 'r2-cywil', round: 2, kind: 'obstacle', obstacle: 'civilian-car', beforeId: van.id },
      // Posiłki z 200 mil/h — z prędkością pościgu zostawały za kadrem (rozegranie 21.11).
      { id: 'r5-ncpd', round: 5, kind: 'reinforce', vehicleId: police.id, lane: 2, speed: 40 },
      { id: 'r7-kolczatka', round: 7, kind: 'note' },
      { id: 'r10-tlok', round: 10, kind: 'note' },
      { id: 'r12-roboty', round: 12, kind: 'obstacle', obstacle: 'roadwork', lane: 0 },
      { id: 'r14-barykada-srodek', round: 14, kind: 'obstacle', obstacle: 'barricade', lane: 1 },
      { id: 'r14-barykada-dol', round: 14, kind: 'obstacle', obstacle: 'barricade', lane: 2 },
    ]);

    const tokens = await built.prisma.token.findMany({ where: { sceneId: scene.id } });
    expect(tokens).toHaveLength(5);
    expect(tokens.some((row) => row.sceneVehicleId === party.id)).toBe(false);
    const seats = Object.fromEntries(
      tokens.map((row) => [
        row.name,
        [placed.find((car) => car.id === row.sceneVehicleId)?.vehicle.name, row.vehicleSeat],
      ]),
    );
    expect(seats).toEqual({
      Wektor: ['Furgon Militechu', 0],
      Kamień: ['Furgon Militechu', 1],
      Piotrówna: ['Furgon Militechu', 5],
      Gil: ['Radiowóz NCPD', 0],
      Szpak: ['Radiowóz NCPD', 1],
    });
    const hostage = tokens.find((row) => row.name === 'Piotrówna')!;
    expect(hostage.disposition).toBe('neutral');
    expect(JSON.parse(hostage.statuses)).toEqual(['immobilized']);
    // MG 21.11 (72g2): Kamień z pistoletem maszynowym, a nie z karabinem — karabin 5k6
    // robił z dwóch startowych postaci bez pancerza Poważnie rannych jednym trafieniem.
    const guard = await built.prisma.token.findFirstOrThrow({
      where: { sceneId: scene.id, name: 'Kamień' },
      include: { character: true },
    });
    const guardSheet = JSON.parse(guard.character!.data) as CpredCharacterData;
    expect(guardSheet.weapons.map((row) => row.compendiumId)).not.toContain('weapon.assault-rifle');
    expect(guardSheet.weapons.map((row) => row.name)).not.toContain('Grzechotnik');
    expect(await built.prisma.mapNote.count({ where: { sceneId: scene.id } })).toBe(5);

    // Portrety (21.11): z puli kampanii, po nazwie przykładu — karta i figura.
    const pool = new Map(
      (await built.prisma.portraitAsset.findMany({ where: { campaignId } })).map((row) => [
        row.name,
        row.url,
      ]),
    );
    const faces = await built.prisma.token.findMany({
      where: { sceneId: scene.id },
      include: { character: true },
    });
    expect(
      Object.fromEntries(
        faces.map((row) => [row.name, [row.imageUrl, row.character!.portraitUrl]]),
      ),
    ).toEqual({
      Wektor: [pool.get('Avatar 14'), pool.get('Avatar 14')],
      Kamień: [pool.get('Avatar 44'), pool.get('Avatar 44')],
      Piotrówna: [pool.get('Avatar 34'), pool.get('Avatar 34')],
      Gil: [pool.get('Avatar 45'), pool.get('Avatar 45')],
      Szpak: [pool.get('Avatar 49'), pool.get('Avatar 49')],
    });
  });

  it('portret, którego pula już nie ma, wraca do niej kopią z zestawu — z kadrem i „tylko MG”', async () => {
    const gm = await connect(gmCookie);
    await built.prisma.portraitAsset.deleteMany({ where: { campaignId, name: 'Avatar 34' } });
    const result = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:from-template', {
        templateId: 'reklamacja',
      }),
      'from-template',
    );
    expect(result.missing).toEqual([]);
    const restored = await built.prisma.portraitAsset.findMany({
      where: { campaignId, name: 'Avatar 34' },
    });
    expect(restored).toHaveLength(1);
    // Piotrówna (MG 21.11): głowa i ramiona, twarz tylko dla MG.
    expect(restored[0]).toMatchObject({
      gmOnly: true,
      retired: false,
      cropX: 0.465,
      cropY: 0.19,
      cropZoom: 1.9,
    });
    const hostage = await built.prisma.token.findFirstOrThrow({
      where: { sceneId: result.sceneId, name: 'Piotrówna' },
      include: { character: true },
    });
    expect(hostage.imageUrl).toBe(restored[0]!.url);
    expect(hostage.character!.portraitUrl).toBe(restored[0]!.url);
    // Druga kopia nie mnoży twarzy, które pula ma.
    expect(
      await built.prisma.portraitAsset.count({ where: { campaignId, name: 'Avatar 45' } }),
    ).toBe(1);
  });
});

describe('etap 66b: wzorzec zwykłej mapy — „Fabryka dronów”', () => {
  it('staje ciemna, ze ścianami, osłonami, urządzeniami, gniazdami i Siecią z uśpionymi dronami', async () => {
    const gm = await connect(gmCookie);
    const list = data(await emitAck<SceneTemplateSummary[]>(gm, 'scene:templates'), 'templates');
    expect(list.find((row) => row.id === 'fabryka-dronow')).toMatchObject({
      kind: 'map',
      vehicles: 0,
      figures: 19,
    });
    const result = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:from-template', {
        templateId: 'fabryka-dronow',
      }),
      'from-template',
    );
    // Próbka ma alternatywę dla broni dronów i Czarnego LOD-u.
    expect(result.missing).toEqual([]);

    const scene = await built.prisma.scene.findUniqueOrThrow({ where: { id: result.sceneId } });
    expect(scene).toMatchObject({
      kind: 'map',
      visibility: 'dynamic',
      dark: true,
      darkSightM: 4,
      explore: true,
      partySight: false,
      playerMove: 'explore',
      metersPerSquare: 2,
    });

    const walls = await built.prisma.wall.findMany({ where: { sceneId: scene.id } });
    expect(walls).toHaveLength(82);
    const doors = walls.filter((wall) => wall.kind === 'door');
    expect(doors).toHaveLength(4);
    expect(doors.filter((door) => door.locked)).toHaveLength(1);
    expect(walls.filter((wall) => wall.kind === 'barrier').every((wall) => wall.armor === 10)).toBe(
      true,
    );
    expect(await built.prisma.cover.count({ where: { sceneId: scene.id } })).toBe(10);

    const tokens = await built.prisma.token.findMany({
      where: { sceneId: scene.id },
      include: { character: true },
    });
    expect(tokens).toHaveLength(19);
    expect(tokens.filter((token) => token.glyph === 'camera')).toHaveLength(4);
    const camera = tokens.find((token) => token.name === 'Kamera lądowisk')!;
    expect(camera).toMatchObject({ facing: 90, visionRange: 60, disposition: 'neutral' });
    // Środek kratki ze wzorca to środek figury: lewy górny róg o pół kratki wcześniej.
    expect(camera.x + scene.gridSizePx / 2).toBeCloseTo(880, 0);

    const prototype = tokens.find((token) => token.name === 'Prototyp „Sowa”')!;
    // Chłodzony prototyp (etap 75b): termowizja go nie widzi; kamery same zimne.
    expect(prototype.heat).toBe('cold');
    expect(camera.heat).toBeNull();
    const sheet = JSON.parse(prototype.character!.data) as CpredCharacterData;
    expect(sheet.gear.map((row) => row.name)).toContain('Drzazga z danymi „Sowa”');
    expect(sheet.statBlock).toMatchObject({ combatValue: 14, hpMax: 30 });
    expect(sheet.weapons.map((row) => row.name)).toContain('Zardzewiak');

    const points = await built.prisma.netAccessPoint.findMany({ where: { sceneId: scene.id } });
    expect(points).toHaveLength(5);
    expect(points.every((point) => point.hidden && point.architectureId)).toBe(true);
    const architecture = await built.prisma.netArchitecture.findUniqueOrThrow({
      where: { id: points[0]!.architectureId! },
    });
    expect(architecture).toMatchObject({ campaignId, name: 'Sieć fabryki dronów' });
    const floors = (JSON.parse(architecture.data) as { branches: { floors: unknown[] }[] })
      .branches[0]!.floors as {
      kind: string;
      devices?: { tokenId: string }[];
      programIds?: string[];
    }[];
    expect(floors).toHaveLength(8);
    const tokenIds = new Set(tokens.map((token) => token.id));
    const wired = floors.flatMap((floor) => floor.devices ?? []);
    expect(wired).toHaveLength(19);
    expect(wired.every((device) => tokenIds.has(device.tokenId))).toBe(true);
    expect(floors.find((floor) => floor.kind === 'ice')!.programIds).toEqual(['program.osa']);
    const runtime = JSON.parse(architecture.runtime) as { devices: { on: boolean }[] };
    expect(runtime.devices.filter((device) => !device.on)).toHaveLength(11);

    // 70f: uśpione drony mają naklejkę „Wyłączony” od razu po założeniu sceny,
    // a Sowa — obszar straży na swoim lądowisku (PW liczy figura).
    const statusesOf = async (name: string) =>
      JSON.parse(
        (await built.prisma.token.findFirstOrThrow({ where: { sceneId: scene.id, name } }))
          .statuses,
      ) as string[];
    const sleeping = await built.prisma.token.findMany({
      where: { sceneId: scene.id, statuses: { contains: 'net-off' } },
    });
    expect(sleeping).toHaveLength(11);
    const [pad] = await built.prisma.defenseZone.findMany({ where: { sceneId: scene.id } });
    expect(pad).toMatchObject({
      name: 'Lądowisko Sowy',
      entryId: 'defense.grzechot',
      tokenId: prototype.id,
      hidden: false,
      hpMax: 0,
      architectureId: null,
    });

    // 70f: „⏻ Włącz w Sieci” MG budzi uśpionego Szerszenia bez runu netrunnera.
    const g1 = tokens.find((token) => token.name === 'Szerszeń G1')!;
    expect(await emitAck(gm, 'net:device:switch', { tokenId: g1.id, on: true })).toEqual({
      ok: true,
    });
    expect(await statusesOf('Szerszeń G1')).not.toContain('net-off');
    const woken = JSON.parse(
      (await built.prisma.netArchitecture.findUniqueOrThrow({ where: { id: architecture.id } }))
        .runtime,
    ) as { devices: { on: boolean }[] };
    expect(woken.devices.filter((device) => !device.on)).toHaveLength(10);
    expect(await emitAck(gm, 'net:device:switch', { tokenId: g1.id, on: false })).toEqual({
      ok: true,
    });
    expect(await statusesOf('Szerszeń G1')).toContain('net-off');
    // Figura spoza Sieci — odmowa zdaniem; gracz — odmowa roli.
    const crate = await built.prisma.token.create({
      data: { sceneId: scene.id, name: 'Skrzynka', x: 0, y: 0, glyph: 'drone' },
    });
    expect(await emitAck(gm, 'net:device:switch', { tokenId: crate.id, on: false })).toEqual({
      ok: false,
      error: 'NET_DEVICE_NOT_WIRED',
    });
    const player = await connect(playerCookie);
    expect(await emitAck(player, 'net:device:switch', { tokenId: g1.id, on: true })).toMatchObject({
      ok: false,
    });
    expect(await statusesOf('Szerszeń G1')).toContain('net-off');
  });
});

describe('etap 66e: „Po zamknięciu” — światła, zamki, strefa w Sieci, pojemnik z kluczem', () => {
  it('staje na próbce bez braków, a gracz nie dostaje ukrytych kamer, strefy ani notatek', async () => {
    const gm = await connect(gmCookie);
    const result = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:from-template', {
        templateId: 'po-zamknieciu',
      }),
      'from-template',
    );
    // Próbka ma alternatywy: strzelbę, pistolety, PM, kurtkę i wymyśloną podłogę.
    expect(result.missing).toEqual([]);
    const sceneId = result.sceneId;
    const scene = await built.prisma.scene.findUniqueOrThrow({ where: { id: sceneId } });
    expect(scene).toMatchObject({ dark: true, darkSightM: 4, playerMove: 'explore' });

    // Ściany ze sceny MG (32 ściany, 11 drzwi, okno, 2 bramy) + drzwi z kuchni na salę; cztery zamki.
    const walls = await built.prisma.wall.findMany({ where: { sceneId } });
    expect(walls).toHaveLength(47);
    const locked = walls.filter((wall) => wall.locked);
    expect(locked).toHaveLength(4);
    expect(locked.map((wall) => (JSON.parse(wall.lockRule!) as { dv: number }).dv).sort()).toEqual([
      13, 13, 15, 17,
    ]);
    expect(await built.prisma.mapLight.count({ where: { sceneId } })).toBe(11);
    expect(await built.prisma.cover.count({ where: { sceneId } })).toBe(6);

    const tokens = await built.prisma.token.findMany({
      where: { sceneId },
      include: { character: true },
    });
    expect(tokens).toHaveLength(10);
    const cameras = tokens.filter((token) => token.glyph === 'camera');
    expect(cameras).toHaveLength(5);
    expect(cameras.every((token) => token.hidden)).toBe(true);
    const sheetOf = (name: string) =>
      JSON.parse(
        tokens.find((token) => token.name === name)!.character!.data,
      ) as CpredCharacterData;
    expect(sheetOf('Bogdan „Kucharz” Rataj').eddies).toBe(300);

    // Szafka: zamknięta na zamek PT 13, klucz w plecaku Małego, PM i 200 ed w środku.
    const szafka = sheetOf('Szafka ochrony');
    expect(szafka.container).toMatchObject({ lock: 'locked', dv: 13 });
    expect(szafka.container!.keyId).toBeTruthy();
    expect(szafka.weapons.map((row) => row.name)).toEqual(['Zardzewiak']);
    expect(szafka.eddies).toBe(200);
    const key = sheetOf('Ochroniarz „Mały”').gear.find((row) => row.key);
    expect(key).toMatchObject({ name: 'Klucz: Szafka ochrony', key: szafka.container!.keyId });

    // Sieć (70f): węzły wg rodzaju — Monitoring, Obrona (wieżyczka), Instalacje
    // (podłoga i drzwi gabinetu).
    const points = await built.prisma.netAccessPoint.findMany({ where: { sceneId } });
    expect(points).toHaveLength(2);
    const architecture = await built.prisma.netArchitecture.findUniqueOrThrow({
      where: { id: points[0]!.architectureId! },
    });
    const floors = (
      JSON.parse(architecture.data) as {
        branches: {
          floors: {
            id: string;
            devices?: { id: string; deviceKind: string; tokenId?: string; wallId?: number }[];
          }[];
        }[];
      }
    ).branches[0]!.floors;
    expect(floors).toHaveLength(5);
    expect(floors[1]!.devices).toHaveLength(5);
    expect(floors[2]!.devices!.map((device) => device.deviceKind)).toEqual(['turret']);
    const installations = floors[3]!.devices!;
    expect(installations.map((device) => device.deviceKind)).toEqual(['environment', 'door']);
    const office = walls.find((wall) => wall.id === installations[1]!.wallId)!;
    expect(office).toMatchObject({ kind: 'door', locked: true, netControlled: true });
    expect((JSON.parse(office.lockRule!) as { dv: number }).dv).toBe(17);

    const zones = await built.prisma.defenseZone.findMany({ where: { sceneId } });
    const zone = zones.find((row) => row.name === 'Podłoga elektryczna');
    expect(zone).toMatchObject({
      entryId: 'defense.iskrownik',
      hidden: true,
      armed: true,
      hpMax: 20,
      tokenId: null,
      netExcluded: false,
      architectureId: architecture.id,
      floorId: floors[3]!.id,
      deviceId: installations[0]!.id,
    });
    expect(zone!.width).toBeCloseTo(4 * scene.gridSizePx, 3);
    // 70f: obszar straży wieżyczki — cały gabinet, PW na figurze, poza węzłem.
    const turret = tokens.find((token) => token.name === 'Automatyczna wieżyczka')!;
    const guard = zones.find((row) => row.tokenId === turret.id);
    expect(guard).toMatchObject({
      name: 'Straż wieżyczki',
      entryId: 'defense.grzechot',
      hidden: true,
      hpMax: 0,
      architectureId: null,
    });
    expect(guard!.width).toBeCloseTo(7 * scene.gridSizePx, 3);
    // Balans 70f: wieżyczka z karabinem i Wartością bojową 14, Kucharz w Kevlarze.
    const turretSheet = JSON.parse(turret.character!.data) as CpredCharacterData;
    expect(turretSheet.statBlock).toMatchObject({ combatValue: 14 });
    expect(turretSheet.weapons.map((row) => row.name)).toContain('Grzechotnik');

    // Kanarek: gracz na aktywnej scenie nie dostaje ukrytych kamer, strefy,
    // zamków ani notatek MG.
    const player = await connect(playerCookie);
    const activated = waitForMatch(player, 'scene:activate', () => true);
    await emitAck(gm, 'scene:activate', { sceneId });
    await activated;
    const { sync } = await connectWithSync(playerCookie);
    expect(sync.scene?.id).toBe(sceneId);
    const seen = JSON.stringify(sync);
    for (const secret of ['Kamera — gabinet', 'Podłoga elektryczna', 'PO ZAMKNIĘCIU', 'lockRule']) {
      expect(seen.includes(secret), secret).toBe(false);
    }
    expect(sync.notes).toEqual([]);
  });
});

describe('24.11: „Hacienda Malcolma” — fixer, sklep Jannet, dwie Sieci i wieżyczki w trybie gościa', () => {
  it('staje na próbce bez braków: Jannet ma sklep z lekami i dragami, wieżyczki fasady śpią, gracz nie widzi haków', async () => {
    const gm = await connect(gmCookie);
    const shops = waitForMatch(gm, 'merchant:shops', () => true);
    const result = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:from-template', {
        templateId: 'hacienda-malcolma',
      }),
      'from-template',
    );
    expect(result.missing).toEqual([]);
    // Nowy sklep idzie od razu na listę sklepów kampanii.
    await shops;
    const sceneId = result.sceneId;

    // Ściany 1:1 ze sceny MG na VPS (19 ścian, 6 drzwi, 7 okien, 14 barier mebli), cztery zamki.
    const walls = await built.prisma.wall.findMany({ where: { sceneId } });
    expect(walls).toHaveLength(46);
    const locked = walls.filter((wall) => wall.locked);
    expect(locked.map((wall) => (JSON.parse(wall.lockRule!) as { dv: number }).dv).sort()).toEqual([
      13, 13, 15, 17,
    ]);
    expect(locked.every((wall) => wall.netControlled && !wall.open)).toBe(true);

    const tokens = await built.prisma.token.findMany({
      where: { sceneId },
      include: { character: true },
    });
    const jannet = tokens.find((token) => token.name === 'Jannet')!;
    const merchant = await built.prisma.merchant.findUniqueOrThrow({
      where: { characterId: jannet.characterId! },
    });
    expect(merchant).toMatchObject({
      campaignId,
      sign: 'Apteczka Jannet',
      open: true,
      access: 'reach',
      priceMul: 100,
      buyBackPct: 50,
      cashInfinite: false,
    });
    expect(JSON.parse(merchant.assortment!)).toEqual({ base: 0, categories: { chems: 4 } });
    // Malcolm daje zlecenia, ale nie handluje.
    const malcolm = tokens.find((token) => token.name === 'Malcolm')!;
    expect(
      await built.prisma.merchant.count({ where: { characterId: malcolm.characterId! } }),
    ).toBe(0);
    expect(tokens.every((token) => token.disposition !== 'hostile')).toBe(true);

    // Dwie Sieci: domowa (domofon i kuchnia) i komputer Malcolma (tylko biurko).
    const points = await built.prisma.netAccessPoint.findMany({ where: { sceneId } });
    expect(points.map((point) => point.name).sort()).toEqual([
      'Domofon przy wejściu',
      'Komputer Malcolma',
      'Terminal w kuchni',
    ]);
    const computer = points.find((point) => point.name === 'Komputer Malcolma')!;
    const home = points.find((point) => point.name === 'Domofon przy wejściu')!;
    expect(computer.architectureId).not.toBe(home.architectureId);
    const house = await built.prisma.netArchitecture.findUniqueOrThrow({
      where: { id: home.architectureId! },
    });
    // Tryb gościa: sześć wieżyczek fasady wyłączonych w Sieci, sufitowa w gabinecie włączona.
    const runtime = JSON.parse(house.runtime) as { devices: { deviceId: string; on: boolean }[] };
    const off = runtime.devices.filter((device) => !device.on).map((device) => device.deviceId);
    expect(off).toHaveLength(6);
    expect(off).not.toContain('tpl-wiez-gabinet');
    const floors = (
      JSON.parse(house.data) as {
        branches: { floors: { kind: string; label: string; dv?: number }[] }[];
      }
    ).branches[0]!.floors;
    expect(floors.filter((floor) => floor.dv === 12).map((floor) => floor.label)).toEqual([
      'Hasło: tryb obronny',
      'Obrona: podjazd',
      'Obrona: taras',
      'Gabinet',
      'Instalacje',
    ]);

    // Obszary straży: siedem, PW na figurach wieżyczek; gabinet ukryty.
    const zones = await built.prisma.defenseZone.findMany({ where: { sceneId } });
    expect(zones).toHaveLength(7);
    expect(zones.every((zone) => zone.tokenId !== null && zone.armed)).toBe(true);
    expect(zones.find((zone) => zone.name === 'Straż gabinetu')!.hidden).toBe(true);

    // Sejf w gabinecie: klucz w plecaku Malcolma.
    const sheetOf = (name: string) =>
      JSON.parse(
        tokens.find((token) => token.name === name)!.character!.data,
      ) as CpredCharacterData;
    const safe = sheetOf('Sejf Malcolma');
    expect(safe.container).toMatchObject({ lock: 'locked', dv: 17 });
    expect(safe.eddies).toBe(3000);
    expect(sheetOf('Malcolm').gear.find((row) => row.key)).toMatchObject({
      key: safe.container!.keyId,
    });

    // Kanarek: gracz nie dostaje haków, ukrytych urządzeń, sejfu ani notatek MG.
    const player = await connect(playerCookie);
    const activated = waitForMatch(player, 'scene:activate', () => true);
    await emitAck(gm, 'scene:activate', { sceneId });
    await activated;
    const { sync } = await connectWithSync(playerCookie);
    expect(sync.scene?.id).toBe(sceneId);
    const seen = JSON.stringify(sync);
    for (const secret of [
      'Wieżyczka sufitowa',
      'Kamera — gabinet',
      'Straż gabinetu',
      'Sejf Malcolma',
      'Terminal w kuchni',
      'podwójne księgi',
      'Valentinos',
      'lockRule',
    ]) {
      expect(seen.includes(secret), secret).toBe(false);
    }
    expect(sync.notes).toEqual([]);
  });
});

describe('25.11: „Sklep Piotrówny” — Technik R10 z Twórcą, sklep z bronią i warsztatem aut', () => {
  it('staje na próbce bez braków: Piotrówna ma przydział Twórcy i sklep z warsztatem, wieżyczki sklepu śpią', async () => {
    const gm = await connect(gmCookie);
    const shops = waitForMatch(gm, 'merchant:shops', () => true);
    const result = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:from-template', {
        templateId: 'sklep-piotrowny',
      }),
      'from-template',
    );
    expect(result.missing).toEqual([]);
    await shops;
    const sceneId = result.sceneId;

    const tokens = await built.prisma.token.findMany({
      where: { sceneId },
      include: { character: true },
    });
    const sheetOf = (name: string) =>
      JSON.parse(
        tokens.find((token) => token.name === name)!.character!.data,
      ) as CpredCharacterData;

    // Technik Ranga 10: 20 punktów Twórcy rozdzielonych na karcie, która przeszła zapis.
    const piotrowna = sheetOf('Piotrówna');
    expect(piotrowna.roleId).toBe('tech');
    expect(piotrowna.fabrication).toEqual({ upgrade: 10, repair: 6, fabricate: 2, invent: 2 });
    // 29.11: Piotrówna przyjmuje naprawy („🔧 Naprawa…”) od startu sceny.
    expect(piotrowna.repairService).toBe(true);
    expect(sheetOf('Gwint').fabrication).toEqual({ repair: 2, upgrade: 2 });

    const piotrownaToken = tokens.find((token) => token.name === 'Piotrówna')!;
    const merchant = await built.prisma.merchant.findUniqueOrThrow({
      where: { characterId: piotrownaToken.characterId! },
    });
    expect(merchant).toMatchObject({
      sign: 'U Piotra — broń i tuning',
      open: true,
      access: 'reach',
      betweenSessions: true,
    });
    expect(JSON.parse(merchant.assortment!)).toEqual({
      base: 0,
      categories: { weapon: 3, attachment: 3, armor: 3, gear: 3, vehicle: 3, vehicleUpgrade: 4 },
    });
    expect(
      await built.prisma.merchant.count({
        where: { campaignId, sign: 'U Piotra — broń i tuning' },
      }),
    ).toBe(1);
    // Strzelba, pistolet i kurtka Piotrówny są na karcie, ale nie na półce.
    const hidden = JSON.parse(merchant.rows) as Record<string, { hidden?: true }>;
    expect(piotrowna.weapons.length + piotrowna.armor.length).toBeGreaterThanOrEqual(3);
    for (const row of piotrowna.weapons)
      expect(hidden[`weapons:${row.id}`]).toEqual({ hidden: true });
    for (const row of piotrowna.armor) expect(hidden[`armor:${row.id}`]).toEqual({ hidden: true });

    // Godziny otwarcia: hala i parking wyłączone w Sieci, zbrojownia czuwa.
    const points = await built.prisma.netAccessPoint.findMany({ where: { sceneId } });
    expect(points.map((point) => point.name).sort()).toEqual([
      'Kasa na ladzie',
      'Komputer w biurze',
    ]);
    const net = await built.prisma.netArchitecture.findUniqueOrThrow({
      where: { id: points[0]!.architectureId! },
    });
    const runtime = JSON.parse(net.runtime) as { devices: { deviceId: string; on: boolean }[] };
    expect(
      runtime.devices
        .filter((device) => !device.on)
        .map((device) => device.deviceId)
        .sort(),
    ).toEqual(['tpl-wiez-hala', 'tpl-wiez-parking']);

    const walls = await built.prisma.wall.findMany({ where: { sceneId } });
    expect(walls.filter((wall) => wall.netControlled)).toHaveLength(4);
    expect(walls.filter((wall) => wall.kind === 'gate')).toHaveLength(1);
    expect(await built.prisma.defenseZone.count({ where: { sceneId } })).toBe(3);

    // Kanarek: gracz nie widzi ukrytej wieżyczki, kamer zaplecza, skrzyni ani notatek MG.
    const player = await connect(playerCookie);
    const activated = waitForMatch(player, 'scene:activate', () => true);
    await emitAck(gm, 'scene:activate', { sceneId });
    await activated;
    const { sync } = await connectWithSync(playerCookie);
    expect(sync.scene?.id).toBe(sceneId);
    const seen = JSON.stringify(sync);
    for (const secret of [
      'Wieżyczka sufitowa — zbrojownia',
      'Kamera — magazyn',
      'Kamera — tylny korytarz',
      'Skrzynia z logo Militechu',
      'Kasetka pod ladą',
      'Straż zbrojowni',
      'lockRule',
    ]) {
      expect(seen.includes(secret), secret).toBe(false);
    }
    expect(sync.notes).toEqual([]);
  });
});

describe('28.11: „Klinika weterynaryjna” — Medyk R8, ranny pacjent na stole, depozyt broni', () => {
  it('staje na próbce: Doktor z przydziałem Medycyny, Kolec ranny i nieprzytomny, bez Sieci i obrony', async () => {
    // Próbka z repo nie ma Ran Krytycznych — jedną wpisuje MG kampanii (wymyślona
    // treść testu), druga musi trafić do braków, a nie zniknąć po cichu.
    await built.prisma.compendiumEntry.create({
      data: {
        campaignId,
        slug: 'injury.body-cialo-obce',
        category: 'criticalInjury',
        data: JSON.stringify({
          id: 'injury.body-cialo-obce',
          category: 'criticalInjury',
          name: 'Kula w boku (test)',
          description: 'Opis wymyślony na potrzeby testu.',
          cost: null,
          table: 'body',
          roll: 7,
          quickFix: 'Pierwsza pomoc PT 13',
          treatment: 'Łatanie trwale usuwa Efekt tej Rany.',
        }),
      },
    });
    const gm = await connect(gmCookie);
    const result = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:from-template', {
        templateId: 'klinika-weterynaryjna',
      }),
      'from-template',
    );
    // Farmaceutyki dokłada serwer tylko obok danych z podręcznika (`loadCompendium`),
    // więc na próbce szafa z lekami zostaje z zamiennikami — leki sprawdza E2E.
    expect([...result.missing].sort()).toEqual([
      'gear.antybiotyk',
      'gear.dynadetoks',
      'gear.stym',
      'gear.turbo-uzdrawiacz',
      'injury.body-zapadniete-pluco',
    ]);
    const sceneId = result.sceneId;

    const tokens = await built.prisma.token.findMany({
      where: { sceneId },
      include: { character: true },
    });
    const sheetOf = (name: string) =>
      JSON.parse(
        tokens.find((token) => token.name === name)!.character!.data,
      ) as CpredCharacterData;

    // Medyk R8: przydział Medycyny na karcie, środki Farmaceutyków z tabeli.
    const wrobel = sheetOf('Doktor Wróbel');
    expect(wrobel).toMatchObject({ roleId: 'medtech', roleAbilityRank: 8 });
    expect(wrobel.medicine).toEqual({ surgery: 4, pharma: 2, cryo: 2 });
    expect(wrobel.pharmaPicks).toEqual(['pharma.antybiotyk', 'pharma.dynadetoks']);
    // Etap 66h2: Doktor przyjmuje pacjentów od startu sceny.
    expect(wrobel.medicalService).toBe(true);
    // Od 09.12 (MG) Doktor chromu nie sprzedaje — półkę ma Kostka z „Zakładu ripperdoca”;
    // montaż z plecaka, wyjęcie i terapia zostają (sklep do tego niepotrzebny).
    // Od etapu 87 sprzedaje spod lady jedno zwierzę, poziom „Czarny rynek”.
    const wrobelToken = tokens.find((token) => token.name === 'Doktor Wróbel')!;
    const shop = await built.prisma.merchant.findFirstOrThrow({
      where: { characterId: wrobelToken.characterId! },
    });
    expect(shop).toMatchObject({ open: true, access: 'reach', buyBackPct: 0 });
    expect(JSON.parse(shop.assortment!)).toEqual({ base: 0, categories: { animal: 4 } });
    for (const row of wrobel.gear) {
      expect(JSON.parse(shop.rows)[`gear:${row.id}`]).toEqual({ hidden: true });
    }
    const animals = readCpredAnimalStock(shop.animals);
    const avatar = await built.prisma.portraitAsset.findFirstOrThrow({
      where: { campaignId, name: 'Avatar 57' },
    });
    expect(animals).toEqual([
      {
        id: expect.any(String),
        entryId: 'animal.pies-bojowy',
        temperament: 'alert',
        portraitUrl: avatar.url,
      },
    ]);
    expect(result.takenAnimals).toEqual([]);

    // Zwierzę jest niepowtarzalne: druga kopia sceny go nie ma, a po zakupie
    // nie wraca też z resetem — MG dostaje imię właściciela portretu.
    const copy = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:from-template', {
        templateId: 'klinika-weterynaryjna',
      }),
      'second copy',
    );
    expect(copy.takenAnimals).toEqual(['Łapa i Chrom — zwierzęta spod lady']);
    const reset = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:reset', { sceneId: copy.sceneId }),
      'reset of the copy',
    );
    expect(reset.takenAnimals).toHaveLength(1);
    await built.prisma.merchant.update({ where: { id: shop.id }, data: { animals: '[]' } });
    const dog = await built.prisma.character.create({
      data: { campaignId, name: 'Reks', portraitUrl: avatar.url, data: '{}' },
    });
    const sold = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:reset', { sceneId: reset.sceneId }),
      'reset after the purchase',
    );
    expect(sold.takenAnimals).toEqual(['Reks']);
    await built.prisma.character.delete({ where: { id: dog.id } });
    const back = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:reset', { sceneId: sold.sceneId }),
      'reset with the dog gone',
    );
    expect(back.takenAnimals).toEqual([]);
    await emitAck(gm, 'scene:delete', { sceneId: back.sceneId });

    // Pacjent: 6 PW, nieprzytomny, nieustabilizowany, z raną „nadaną” z wpisu kampanii.
    const kolec = sheetOf('Kolec');
    expect(kolec.hpCurrent).toBe(6);
    expect(kolec.recovery.stabilized).toBeFalsy();
    expect(kolec.criticalInjuries).toEqual([
      expect.objectContaining({
        id: 'injury.body-cialo-obce',
        name: 'Kula w boku (test)',
        assigned: true,
        treatment: 'Łatanie trwale usuwa Efekt tej Rany.',
      }),
    ]);
    expect(kolec.criticalInjuries[0]!.rolled).toBeUndefined();
    const kolecToken = tokens.find((token) => token.name === 'Kolec')!;
    expect(JSON.parse(kolecToken.statuses)).toEqual(['unconscious']);

    // Bez obrony: żadnej Sieci, gniazd ani stref; depozyt otwarty, szafa zamknięta, klucz u Doktor.
    expect(await built.prisma.netAccessPoint.count({ where: { sceneId } })).toBe(0);
    expect(await built.prisma.defenseZone.count({ where: { sceneId } })).toBe(0);
    expect(sheetOf('Depozyt broni').weapons).toHaveLength(2);
    // Depozyt otwarty dla wszystkich, bez klucza (28.11).
    expect(sheetOf('Depozyt broni').container).toMatchObject({ lock: 'open', keyId: null });
    expect(sheetOf('Szafa z lekami').gear.map((row) => row.name)).toEqual([
      'Apteczka polowa',
      'Apteczka polowa',
    ]);
    expect(sheetOf('Mira').gear.some((row) => row.name.includes('Depozyt broni'))).toBe(false);
    expect(wrobel.gear.some((row) => row.name.includes('Szafa z lekami'))).toBe(true);

    const walls = await built.prisma.wall.findMany({ where: { sceneId } });
    expect(walls.filter((wall) => wall.locked)).toHaveLength(2);
    expect(walls.filter((wall) => wall.kind === 'window')).toHaveLength(2);
  });
});

describe('09.12: „Kryjówka Maelstromu” — chrom i cyberdeki NPC-ów ze wzorca, chrom w skrzyni', () => {
  it('staje na próbce: wszczepy z utratą Człowieczeństwa, podpięte deki z Programami, Sandevistan w skrzyni', async () => {
    const gm = await connect(gmCookie);
    const result = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:from-template', {
        templateId: 'kryjowka-maelstromu',
      }),
      'from-template',
    );
    // Próbka z repo nie zna części chromu i dwóch Programów — idą do braków,
    // zamiast zniknąć po cichu (na E2E i u MG z `data/private` braków nie ma).
    expect([...result.missing].sort()).toEqual([
      'cyberware.kerenzikov',
      'cyberware.koder-dekoder',
      'cyberware.radiokomunikator',
      // Wszczep z zasad domowych (etap 86) — staje tylko obok danych grupy.
      'cyberware.termowizja',
      'cyberware.ulepszony-sluch',
      'cyberware.zestaw-cyberaudio',
      'cyberware.zlacza-interfejsu',
      'program.gumka',
      'program.robak',
    ]);
    const sceneId = result.sceneId;
    const tokens = await built.prisma.token.findMany({
      where: { sceneId },
      include: { character: true },
    });
    const sheetOf = (name: string) =>
      JSON.parse(
        tokens.find((token) => token.name === name)!.character!.data,
      ) as CpredCharacterData;

    // Mama: Sprzęg i cyberoko z celownikiem w lewym oku; stała utrata 7 + 7 + 2 = 16 z 70.
    const mama = sheetOf('Mama Rdza');
    expect(mama).toMatchObject({ roleId: 'solo', roleAbilityRank: 6 });
    // Zmysł Walki rozdzielony we wzorcu — karta nie czeka na MG z sześcioma punktami.
    expect(mama.combatAwareness).toEqual({ preciseAttack: 3, fastReflexes: 2, threatSense: 1 });
    expect(mama.cyberware.map((row) => [row.name, row.bodySlot ?? null])).toEqual([
      ['Sprzęg neuralny przykładowy', null],
      ['Cyberoko przykładowe', 'eyeLeft'],
      ['Wkładka teleoptyczna', 'eyeLeft'],
    ]);
    expect(mama.humanityCurrent).toBe(
      70 - mama.cyberware.reduce((sum, row) => sum + (row.humanityLoss ?? 0), 0),
    );
    expect(mama.weapons.slice(0, 3).map((row) => row.compendiumId)).toEqual([
      'weapon.grzechotnik',
      'weapon.zgrzyt-9',
      'weapon.puszka-hukowa',
    ]);

    // Bolec: cyberręka z ostrzami w prawej ręce.
    const bolec = sheetOf('Bolec');
    expect(bolec.cyberware.filter((row) => row.bodySlot === 'armRight')).toHaveLength(2);

    // Szpila: dek podpięty, Programy z próbki w gniazdach, Wyposażenie bez Programów.
    const szpila = sheetOf('Szpila');
    expect(szpila).toMatchObject({ roleId: 'netrunner', roleAbilityRank: 5 });
    expect(szpila.cyberdeck).toMatchObject({ compendiumId: 'gear.dek-przykladowy' });
    expect(szpila.cyberdeck!.installed.map((slot) => slot.compendiumId)).toEqual([
      'program.tasak',
      'program.dziurkacz',
      'program.iskra',
      'program.parasol',
    ]);
    expect(szpila.gear.some((row) => row.compendiumId?.startsWith('program.'))).toBe(false);
    expect(sheetOf('Głośnik').cyberdeck!.installed).toHaveLength(3);

    // Skrzynia: wszczep leży w Wyposażeniu (do montażu u Medyka), klucz u Mamy.
    const box = sheetOf('Skrzynka kurierska Arasaki');
    expect(box.container).toMatchObject({ lock: 'locked' });
    expect(box.gear).toEqual([
      expect.objectContaining({ compendiumId: 'cyberware.oko-przykladowe', qty: 1 }),
    ]);
    expect(mama.gear.some((row) => row.name.includes('Skrzynka kurierska Arasaki'))).toBe(true);

    // Wieżyczka, kamera hali i oba gniazda ukryte (21.12, MG) — na widoku zostaje kamera wejścia.
    const hiddenOf = (name: string) => tokens.find((token) => token.name === name)!.hidden;
    expect(hiddenOf('Wieżyczka sufitowa — hala')).toBe(true);
    expect(hiddenOf('Kamera — hala')).toBe(true);
    expect(hiddenOf('Kamera — biuro Mamy')).toBe(true);
    expect(hiddenOf('Kamera — wejście')).toBe(false);

    // Sieć kryjówki: dwa ukryte gniazda, a drzwi wejściowe zamknięte na zamek.
    expect(await built.prisma.netAccessPoint.count({ where: { sceneId, hidden: true } })).toBe(2);
    const walls = await built.prisma.wall.findMany({ where: { sceneId } });
    expect(walls.filter((wall) => wall.kind === 'door')).toHaveLength(2);
  });
});

describe('09.12: „Zakład ripperdoca” — Kostka z półką wojskowego chromu i Siecią z długiem', () => {
  it('staje na próbce: Medyk R9 z chromem w prawym oku i ręce, sklep z samym chromem do poziomu 3', async () => {
    const gm = await connect(gmCookie);
    const result = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:from-template', {
        templateId: 'zaklad-ripperdoca',
      }),
      'from-template',
    );
    // Próbka z repo nie zna Złączy i skanera medycznego — idą do braków
    // (na E2E i u MG z `data/private` braków nie ma).
    expect([...result.missing].sort()).toEqual([
      'cyberware.skaner-medyczny',
      'cyberware.zlacza-interfejsu',
    ]);
    const sceneId = result.sceneId;
    const tokens = await built.prisma.token.findMany({
      where: { sceneId },
      include: { character: true },
    });
    const sheetOf = (name: string) =>
      JSON.parse(
        tokens.find((token) => token.name === name)!.character!.data,
      ) as CpredCharacterData;

    const kostka = sheetOf('Doktor Kostka');
    expect(kostka).toMatchObject({ roleId: 'medtech', roleAbilityRank: 9, medicalService: true });
    expect(kostka.medicine).toEqual({ surgery: 5, pharma: 2, cryo: 2 });
    // Prawe oko i prawa ręka jak na portrecie; na próbce zamienniki z repo.
    expect(kostka.cyberware.map((row) => [row.name, row.bodySlot ?? null])).toEqual([
      ['Sprzęg neuralny przykładowy', null],
      ['Cyberoko przykładowe', 'eyeRight'],
      ['Wkładka teleoptyczna', 'eyeRight'],
      ['Cyberręka przykładowa', 'armRight'],
      ['Dłoń przykładowa', 'armRight'],
    ]);
    expect(kostka.humanityCurrent).toBe(
      70 - kostka.cyberware.reduce((sum, row) => sum + (row.humanityLoss ?? 0), 0),
    );

    // Sklep przy karcie: sam chrom do poziomu 3 (Wojskowe), cena katalogowa.
    const kostkaToken = tokens.find((token) => token.name === 'Doktor Kostka')!;
    const shop = await built.prisma.merchant.findFirstOrThrow({
      where: { characterId: kostkaToken.characterId! },
    });
    expect(shop).toMatchObject({ sign: 'Kostka — chrom z demobilu', priceMul: 100, open: true });
    expect(JSON.parse(shop.assortment!)).toEqual({ base: 0, categories: { cyberware: 3 } });
    // Etap 84a: własna broń, pancerz i drobiazgi Kostki są ukryte poza półką „Wymiany”.
    const hiddenRows = JSON.parse(shop.rows) as Record<string, { hidden?: boolean }>;
    for (const weapon of kostka.weapons) {
      expect(hiddenRows[`weapons:${weapon.id}`]).toEqual({ hidden: true });
    }
    for (const armor of kostka.armor) {
      expect(hiddenRows[`armor:${armor.id}`]).toEqual({ hidden: true });
    }

    // Skrzynia z demobilu zamknięta, klucz u Kostki; Sieć z dwoma gniazdami.
    const crate = sheetOf('Skrzynia z demobilu');
    expect(crate.container).toMatchObject({ lock: 'locked' });
    expect(kostka.gear.some((row) => row.name.includes('Skrzynia z demobilu'))).toBe(true);
    expect(await built.prisma.netAccessPoint.count({ where: { sceneId } })).toBe(2);
    const doors = (await built.prisma.wall.findMany({ where: { sceneId } })).filter(
      (wall) => wall.kind === 'door',
    );
    expect(doors).toHaveLength(5);
  });
});

describe('29.11: „Resetuj scenę” i druga kopia sklepu między sesjami', () => {
  it('druga kopia „Sklepu Piotrówny” stoi bez „między sesjami”, a MG dostaje szyld w `quietShops`', async () => {
    const gm = await connect(gmCookie);
    const result = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:from-template', {
        templateId: 'sklep-piotrowny',
      }),
      'from-template',
    );
    expect(result.quietShops).toEqual(['U Piotra — broń i tuning']);
    const scene = await built.prisma.scene.findUniqueOrThrow({ where: { id: result.sceneId } });
    expect(scene.templateId).toBe('sklep-piotrowny');
    const merchants = await built.prisma.merchant.findMany({
      where: { campaignId, sign: 'U Piotra — broń i tuning' },
      orderBy: { createdAt: 'asc' },
    });
    expect(merchants.map((row) => row.betweenSessions)).toEqual([true, false]);
  });

  it('reset aktywnej sceny: nowa kopia pod tą samą nazwą i miejscem, bez kart starej, gracz na starcie', async () => {
    const gm = await connect(gmCookie);
    const old = await built.prisma.scene.findFirstOrThrow({
      where: { campaignId, templateId: 'sklep-piotrowny', active: true },
    });
    const oldRows = JSON.parse(old.templateRows!) as {
      characters: string[];
      architectures: string[];
    };
    expect(oldRows.characters.length).toBeGreaterThan(0);
    expect(oldRows.architectures.length).toBeGreaterThan(0);

    // Figura postaci gracza na starej scenie — po resecie ma stać na nowej.
    const kord = await built.prisma.user.findFirstOrThrow({ where: { name: 'Kord' } });
    const hero = await built.prisma.character.create({
      data: { campaignId, name: 'Bohater Korda', ownerId: kord.id, data: '{}' },
    });
    await built.prisma.token.create({
      data: {
        sceneId: old.id,
        name: hero.name,
        x: 0,
        y: 0,
        ownerId: kord.id,
        characterId: hero.id,
      },
    });

    const player = await connect(playerCookie);
    const moved = waitForMatch<SceneViewBroadcast>(player, 'scene:view', (b) => b.scene !== null);
    const result = data(
      await emitAck<SceneTemplateCreateResult>(gm, 'scene:reset', { sceneId: old.id }),
      'reset',
    );
    expect(result.quietShops).toEqual([]);
    expect((await moved).scene?.id).toBe(result.sceneId);

    expect(await built.prisma.scene.findUnique({ where: { id: old.id } })).toBeNull();
    const fresh = await built.prisma.scene.findUniqueOrThrow({ where: { id: result.sceneId } });
    expect(fresh).toMatchObject({
      name: old.name,
      createdAt: old.createdAt,
      active: true,
      templateId: 'sklep-piotrowny',
    });
    expect(await built.prisma.character.count({ where: { id: { in: oldRows.characters } } })).toBe(
      0,
    );
    expect(
      await built.prisma.netArchitecture.count({ where: { id: { in: oldRows.architectures } } }),
    ).toBe(0);
    // Sklep starej kopii zszedł z kartą, nowy znów czynny między sesjami — jeden taki.
    expect(
      await built.prisma.merchant.count({
        where: { campaignId, sign: 'U Piotra — broń i tuning', betweenSessions: true },
      }),
    ).toBe(1);
    const heroToken = await built.prisma.token.findFirstOrThrow({
      where: { characterId: hero.id },
    });
    expect(heroToken.sceneId).toBe(result.sceneId);
  });

  it('scena MG spoza wzorca nie ma resetu', async () => {
    const gm = await connect(gmCookie);
    const created = data(
      await emitAck<{ id: string }>(gm, 'scene:create', { name: 'Własna' }),
      'create',
    );
    expect(await emitAck(gm, 'scene:reset', { sceneId: created.id })).toMatchObject({
      ok: false,
      error: 'NOT_FROM_TEMPLATE',
    });
  });
});
