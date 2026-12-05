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
  ChatMessageBroadcast,
  RadarPingBroadcast,
  SceneView,
  SocketAck,
  StateSyncPayload,
  TokenView,
} from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';

/**
 * Radar/Sonar (etap 79h1, G10; decyzje MG z 05.12) na żywych gniazdach.
 *
 * Ucho (gracz Sowa) ma Radar/Sonar. Ruch figury, której Sowa nie widzi (ukryta
 * przez MG), w 50 m i bez ściany po drodze daje **jeden** pik („nowy
 * kontakt”): `radar:ping` tylko do gniazd Sowy i wiersz czatu dla niej i MG.
 * Dalszy ruch tego kontaktu — cisza; wyjście z zasięgu i powrót — pik znowu.
 * Kolega nic nie dostaje. Ściana zatrzymuje wiązkę.
 *
 * Mapa 6000 × 1000, pole 100 px i 2 m. Ucho (0, 400) — środek (50, 450).
 */

const TEST_DB = `./.test-${randomBytes(6).toString('hex')}.db`;
const GM_PASSWORD = 'test-haslo';
const RADAR = {
  id: 'cw-radar',
  name: 'Radar/Sonar',
  notes: '',
  compendiumId: 'cyberware.radar-sonar',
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

/** Zbiera zdarzenie, póki `run` pracuje, i chwilę po nim. */
async function collect<T>(socket: ClientSocket, event: string, run: () => Promise<unknown>) {
  const seen: T[] = [];
  const listener = (payload: T) => seen.push(payload);
  socket.on(event, listener);
  await run();
  await new Promise((resolve) => setTimeout(resolve, 300));
  socket.off(event, listener);
  return seen;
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
    payload: { name: 'Kampania radaru' },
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

describe('Radar/Sonar (etap 79h1, G10)', () => {
  let gm: ClientSocket;
  let owner: ClientSocket;
  let mate: ClientSocket;
  let sceneId: string;
  let shadowId: string;

  const move = (x: number) =>
    emitAck(gm, 'token:move', { tokenId: shadowId, x, y: 400, final: true });

  it('stawia scenę: Ucho z radarem, Kolega bez, ukryty Cień 20 m na wschód', async () => {
    const gmConn = createSocket(gmCookie);
    const ownerConn = createSocket(ownerCookie);
    const mateConn = createSocket(mateCookie);
    gm = gmConn.socket;
    owner = ownerConn.socket;
    mate = mateConn.socket;
    await Promise.all([gmConn.firstSync, ownerConn.firstSync, mateConn.firstSync]);

    const characterId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Ucho', ownerId }),
      'character:create',
    ).id;
    data(
      await emitAck(gm, 'character:update', {
        characterId,
        patch: { data: { cyberware: [RADAR] } },
      }),
      'character:update',
    );
    sceneId = data(await emitAck<SceneView>(gm, 'scene:create', { name: 'Hangar' }), 'scene').id;
    await emitAck(gm, 'scene:update', {
      sceneId,
      patch: { width: 6000, height: 1000, grid: { sizePx: 100 }, metersPerSquare: 2 },
    });
    const activated = waitFor(owner, 'scene:activate');
    await emitAck(gm, 'scene:activate', { sceneId });
    await activated;
    data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId,
        name: 'Ucho',
        x: 0,
        y: 400,
        ownerId,
        characterId,
      }),
      'token:create',
    );
    data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId,
        name: 'Kolega',
        x: 0,
        y: 600,
        ownerId: mateId,
      }),
      'token:create',
    );
    shadowId = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId,
        name: 'Cień',
        x: 1000,
        y: 400,
        hidden: true,
      }),
      'token:create',
    ).id;
  });

  it('pierwszy ruch niewidzianej figury w zasięgu pika: strzałka i wiersz czatu tylko dla Sowy', async () => {
    const chat: ChatMessageBroadcast[] = [];
    const onChat = (broadcast: ChatMessageBroadcast) => chat.push(broadcast);
    owner.on('chat:message', onChat);
    const mateSaw = collect<RadarPingBroadcast>(mate, 'radar:ping', async () => {});
    const pings = await collect<RadarPingBroadcast>(owner, 'radar:ping', () => move(1100));
    owner.off('chat:message', onChat);
    expect(pings).toHaveLength(1);
    expect(pings[0]).toMatchObject({ sceneId, direction: 'wschód' });
    // Ani id, ani pozycji figury — sam kierunek.
    expect(JSON.stringify(pings[0])).not.toContain(shadowId);
    expect(chat.map((entry) => entry.message.text)).toContain('📡 Radar/Sonar: ruch — wschód');
    expect(await mateSaw).toEqual([]);
  });

  it('ten sam kontakt idący dalej nie pika', async () => {
    const pings = await collect<RadarPingBroadcast>(owner, 'radar:ping', async () => {
      await move(1200);
      await move(1300);
    });
    expect(pings).toEqual([]);
  });

  it('poza 50 m cisza, powrót w zasięg — znowu pik', async () => {
    const away = await collect<RadarPingBroadcast>(owner, 'radar:ping', () => move(3000));
    expect(away).toEqual([]);
    const back = await collect<RadarPingBroadcast>(owner, 'radar:ping', () => move(1500));
    expect(back).toHaveLength(1);
  });

  it('ściana zatrzymuje wiązkę', async () => {
    await move(3000);
    data(
      await emitAck(gm, 'wall:create', {
        sceneId,
        kind: 'wall',
        points: [
          { x: 800, y: 0 },
          { x: 800, y: 1000 },
        ],
      }),
      'wall:create',
    );
    const pings = await collect<RadarPingBroadcast>(owner, 'radar:ping', () => move(1500));
    expect(pings).toEqual([]);
  });
});
