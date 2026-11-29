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
  SceneView,
  SocketAck,
  StateSyncPayload,
  ThermalSyncBroadcast,
  TokenView,
} from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';

/**
 * Termowizja na mapie (etap 75b) na żywych gniazdach.
 *
 * Posiadacz cyberoka „Widzenie w ciemności/podczerwieni/UV” na ciemnej scenie
 * Dynamicznej dostaje sygnatury ciepłych figur dalej niż noktowizja (zasięg
 * dzienny, ściany zatrzymują) — bez nazw i id figur. Kolega, także przy
 * „Gracze dzielą się widokiem”, i MG nie dostają nic.
 *
 * Mapa 3000 × 1000, jedno pole to 100 px i 2 m. Środki figur: Sowa (posiadacz)
 * (50, 450), Kolega (50, 650), „Blisko” (750, 450) — 14 m, „Daleko” (1250, 450)
 * — 24 m, za ścianą x = 1800 — „Zaścienny” (1950, 450). Figury stoją na
 * kratkach (setki), bo serwer je przyciąga. Żadnej lampy.
 */

const TEST_DB = `./.test-${randomBytes(6).toString('hex')}.db`;
const GM_PASSWORD = 'test-haslo';
const CHROME = {
  id: 'cw-eyes',
  name: 'Widzenie w ciemności/podczerwieni/UV',
  notes: '',
  compendiumId: 'cyberware.widzenie-w-ciemnosci-podczerwieni-uv',
};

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
let mateCookie: string;
let mateId: string;
const openSockets: ClientSocket[] = [];

function cookieOf(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!raw) throw new Error('missing set-cookie header');
  return raw.split(';')[0]!;
}

function createSocket(cookie: string): {
  socket: ClientSocket;
  firstSync: Promise<StateSyncPayload>;
} {
  const socket = ioClient(baseUrl, {
    extraHeaders: { cookie },
    reconnection: false,
    timeout: 3000,
  });
  openSockets.push(socket);
  const firstSync = new Promise<StateSyncPayload>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('state:sync timeout')), 4000);
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    socket.once('state:sync', (payload: StateSyncPayload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
  return { socket, firstSync };
}

function emitAck<T = undefined>(
  socket: ClientSocket,
  event: string,
  payload?: unknown,
): Promise<SocketAck<T>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} ack timeout`)), 4000);
    const ack = (response: SocketAck<T>) => {
      clearTimeout(timer);
      resolve(response);
    };
    if (payload === undefined) socket.emit(event, ack);
    else socket.emit(event, payload, ack);
  });
}

function data<T>(ack: SocketAck<T>, what: string): T {
  if (!ack.ok) throw new Error(`${what} failed: ${ack.error}`);
  if (ack.data === undefined) throw new Error(`${what} returned no data`);
  return ack.data;
}

function waitFor<T>(socket: ClientSocket, event: string, ms = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} timeout`)), ms);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

async function roundTrip(socket: ClientSocket): Promise<StateSyncPayload> {
  const sync = waitFor<StateSyncPayload>(socket, 'state:sync');
  await emitAck(socket, 'state:request');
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
    payload: { name: 'Kampania termowizji' },
  });
  const campaignId = (campaignRes.json() as CampaignSummary).id;

  const ownerRes = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, campaignId, 'Sowa'),
  });
  ownerCookie = cookieOf(ownerRes.headers['set-cookie']);
  ownerId = (ownerRes.json() as { user: { id: string } }).user.id;

  const mateRes = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, campaignId, 'Kolega'),
  });
  mateCookie = cookieOf(mateRes.headers['set-cookie']);
  mateId = (mateRes.json() as { user: { id: string } }).user.id;
}, 60_000);

afterAll(async () => {
  for (const socket of openSockets) socket.disconnect();
  await built.app.close();
  try {
    unlinkSync(TEST_DB);
  } catch {
    // Windows may still hold the file; nothing to clean up.
  }
});

describe('termowizja na mapie (etap 75b)', () => {
  let gm: ClientSocket;
  let owner: ClientSocket;
  let mate: ClientSocket;
  let sceneId: string;
  let ownerTokenId: string;
  const ids = new Map<string, string>();

  async function figure(name: string, x: number, y: number, extra: object = {}): Promise<string> {
    const id = data(
      await emitAck<TokenView>(gm, 'token:create', { sceneId, name, x, y, ...extra }),
      'token:create',
    ).id;
    ids.set(name, id);
    return id;
  }

  /** Sygnatura w środku figury o tym lewym górnym rogu (+ pół pola). */
  const blipAt = (sync: Pick<ThermalSyncBroadcast, 'blips'>, x: number, y: number) =>
    sync.blips.find((blip) => blip.x === x + 50 && blip.y === y + 50);

  it('stawia ciemną scenę: Sowa z cyberokiem, Kolega bez, figury w mroku i ściana', async () => {
    const gmConn = createSocket(gmCookie);
    const ownerConn = createSocket(ownerCookie);
    const mateConn = createSocket(mateCookie);
    gm = gmConn.socket;
    owner = ownerConn.socket;
    mate = mateConn.socket;
    await Promise.all([gmConn.firstSync, ownerConn.firstSync, mateConn.firstSync]);

    const characterId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Sowa', ownerId }),
      'character:create',
    ).id;
    data(
      await emitAck(gm, 'character:update', {
        characterId,
        patch: { data: { cyberware: [CHROME] } },
      }),
      'character:update',
    );

    sceneId = data(await emitAck<SceneView>(gm, 'scene:create', { name: 'Hala nocą' }), 'scene').id;
    await emitAck(gm, 'scene:update', {
      sceneId,
      patch: { width: 3000, height: 1000, grid: { sizePx: 100 }, metersPerSquare: 2 },
    });
    const activated = waitFor(owner, 'scene:activate');
    await emitAck(gm, 'scene:activate', { sceneId });
    await activated;
    await emitAck(gm, 'scene:visibility', { sceneId, visibility: 'dynamic' });
    await emitAck(gm, 'scene:lighting', { sceneId, dark: true, darkSightM: 2 });
    data(
      await emitAck(gm, 'wall:create', {
        sceneId,
        kind: 'wall',
        points: [
          { x: 1800, y: 0 },
          { x: 1800, y: 1000 },
        ],
      }),
      'wall:create',
    );

    ownerTokenId = await figure('Sowa', 0, 400, { ownerId, characterId });
    await figure('Kolega', 0, 600, { ownerId: mateId });
    await figure('Blisko', 700, 400);
    await figure('Daleko', 1200, 400);
    await figure('Zaścienny', 1900, 400);
    await figure('Ukryty', 1400, 400, { hidden: true });
    await figure('Kamera', 1400, 600, { glyph: 'camera' });
    await figure('Prototyp', 1500, 200);
    await figure('Piec', 1200, 800);
    data(
      await emitAck(gm, 'token:update', { tokenId: ids.get('Prototyp'), patch: { heat: 'cold' } }),
      'token:update',
    );
    data(
      await emitAck(gm, 'token:update', { tokenId: ids.get('Piec'), patch: { heat: 'hot' } }),
      'token:update',
    );
  });

  it('posiadacz dostaje sygnaturę ciepłej figury w 24 m, a „Blisko” widzi wprost z ciepłem', async () => {
    const sync = await roundTrip(owner);
    expect(sync.thermal).not.toBeNull();
    const thermal = sync.thermal!;
    expect(sync.tokens.map((token) => token.name)).not.toContain('Daleko');
    expect(blipAt(thermal, 1200, 400)).toMatchObject({ size: 'medium', heat: 'warm' });
    expect(blipAt(thermal, 1200, 800)).toMatchObject({ heat: 'hot' });
    // Widziana wprost (noktowizja do 20 m): bez sygnatury, z ciepłem pod obwódkę.
    expect(blipAt(thermal, 700, 400)).toBeUndefined();
    expect(thermal.heat).toContainEqual({ tokenId: ids.get('Blisko'), level: 'warm' });
    // Własne figury i figury drużyny nie dostają ani sygnatury, ani ciepła.
    expect(thermal.heat.map((entry) => entry.tokenId)).not.toContain(ownerTokenId);
    expect(thermal.heat.map((entry) => entry.tokenId)).not.toContain(ids.get('Kolega'));
    expect(thermal.blips).toHaveLength(2);
  });

  it('bez sygnatury: za ścianą, ukryta przez MG, kamera i „zimna” ręką MG', async () => {
    const thermal = (await roundTrip(owner)).thermal!;
    expect(blipAt(thermal, 1900, 400)).toBeUndefined();
    expect(blipAt(thermal, 1400, 400)).toBeUndefined();
    expect(blipAt(thermal, 1400, 600)).toBeUndefined();
    expect(blipAt(thermal, 1500, 200)).toBeUndefined();
  });

  it('sygnatura nie niesie nazwy ani id figury', async () => {
    const thermal = (await roundTrip(owner)).thermal!;
    const blips = JSON.stringify(thermal.blips);
    for (const [name, id] of ids) {
      expect(blips).not.toContain(id);
      expect(blips).not.toContain(name);
    }
    for (const blip of thermal.blips) {
      expect(Object.keys(blip).sort()).toEqual(['heat', 'id', 'size', 'x', 'y']);
    }
  });

  it('ruch figury w mroku przesyła posiadaczowi nową sygnaturę, z tym samym id', async () => {
    const before = blipAt((await roundTrip(owner)).thermal!, 1200, 400)!;
    const pushed = waitFor<ThermalSyncBroadcast>(owner, 'thermal:sync');
    await emitAck(gm, 'token:move', { tokenId: ids.get('Daleko'), x: 1300, y: 400 });
    const moved = await pushed;
    expect(blipAt(moved, 1200, 400)).toBeUndefined();
    expect(blipAt(moved, 1300, 400)?.id).toBe(before.id);
  });

  it('figura schowana albo skasowana przez MG zabiera swoją sygnaturę od razu', async () => {
    const piec = ids.get('Piec')!;
    const hidden = waitFor<ThermalSyncBroadcast>(owner, 'thermal:sync');
    await emitAck(gm, 'token:update', { tokenId: piec, patch: { hidden: true } });
    expect(blipAt(await hidden, 1200, 800)).toBeUndefined();
    const shown = waitFor<ThermalSyncBroadcast>(owner, 'thermal:sync');
    await emitAck(gm, 'token:update', { tokenId: piec, patch: { hidden: false } });
    expect(blipAt(await shown, 1200, 800)).toBeDefined();
    const placed = waitFor<ThermalSyncBroadcast>(owner, 'thermal:sync');
    const extra = await figure('Przechodzień', 1200, 600);
    expect(blipAt(await placed, 1200, 600)).toBeDefined();
    const deleted = waitFor<ThermalSyncBroadcast>(owner, 'thermal:sync');
    await emitAck(gm, 'token:delete', { tokenId: extra });
    expect(blipAt(await deleted, 1200, 600)).toBeUndefined();
  });

  it('pod pędzlem MG „ukryj” sygnatury nie ma', async () => {
    await emitAck(gm, 'fog:paint', {
      sceneId,
      shape: { kind: 'rect', mode: 'hide', x: 1250, y: 350, width: 200, height: 200 },
    });
    const thermal = (await roundTrip(owner)).thermal!;
    expect(blipAt(thermal, 1300, 400)).toBeUndefined();
    expect(blipAt(thermal, 1200, 800)).toBeDefined();
    await emitAck(gm, 'fog:reset', { sceneId, mode: 'clear' });
  });

  it('kolega — także przy „Gracze dzielą się widokiem” — i MG nie dostają termowizji', async () => {
    let pushedToMate = false;
    const onMate = () => {
      pushedToMate = true;
    };
    mate.on('thermal:sync', onMate);
    expect((await roundTrip(mate)).thermal).toBeNull();
    await emitAck(gm, 'scene:party-sight', { sceneId, partySight: true });
    const mateSync = await roundTrip(mate);
    expect(mateSync.thermal).toBeNull();
    expect(mateSync.tokens.map((token) => token.name)).not.toContain('Blisko');
    await emitAck(gm, 'token:move', { tokenId: ids.get('Daleko'), x: 1250, y: 400 });
    await roundTrip(mate);
    expect(pushedToMate).toBe(false);
    expect((await roundTrip(gm)).thermal).toBeNull();
    // Posiadacz przy wspólnym widoku dalej ma swoje.
    expect(blipAt((await roundTrip(owner)).thermal!, 1200, 400)).toBeDefined();
    await emitAck(gm, 'scene:party-sight', { sceneId, partySight: false });
    mate.off('thermal:sync', onMate);
  });

  it('MG widzi ciepło ustawione ręką w widoku figury', async () => {
    const tokens = (await roundTrip(gm)).tokens;
    expect(tokens.find((token) => token.name === 'Prototyp')?.heat).toBe('cold');
    expect(tokens.find((token) => token.name === 'Daleko')?.heat).toBeNull();
  });

  it('na jasnej scenie termowizji nie ma, a posiadacz dostaje puste listy', async () => {
    // Gaszą je zmiana oświetlenia albo pierwszy ruch po niej — co przyjdzie pierwsze.
    const pushed = waitFor<ThermalSyncBroadcast>(owner, 'thermal:sync');
    await emitAck(gm, 'scene:lighting', { sceneId, dark: false });
    await emitAck(gm, 'token:move', { tokenId: ids.get('Daleko'), x: 1300, y: 400 });
    expect(await pushed).toMatchObject({ blips: [], heat: [] });
    expect((await roundTrip(owner)).thermal).toBeNull();
  });
});
