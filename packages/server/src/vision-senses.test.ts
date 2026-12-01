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
  ExplorationMask,
  SceneView,
  SocketAck,
  StateSyncPayload,
  TokenView,
} from '@vtt/shared';
import { decodeFlagRuns } from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';

/**
 * Noktowizja na mapie (etap 75a) na żywych gniazdach.
 *
 * Posiadacz cyberoka „Widzenie w ciemności/podczerwieni/UV” na ciemnej scenie
 * Dynamicznej widzi teren i figury do 20 m — i tylko on: kolega, także przy
 * „Gracze dzielą się widokiem”, widzi tyle, co przed etapem, a pamięć drużyny
 * nie dostaje kratek z noktowizji.
 *
 * Mapa 3000 × 1000, jedno pole to 100 px i 2 m (50 px na metr). Środki figur:
 * Sowa (posiadacz) (50, 450), Kolega (50, 650), „Blisko” (800, 450) — 15 m od
 * Sowy, „Daleko” (1300, 450) — 25 m. Drzwi od (950, 0) do (950, 250), środek
 * ~19 m od Sowy i ~21 m od Kolegi. Żadnej lampy.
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

/** Czy pamięć mapy zna komórkę z tym punktem świata. */
function remembers(mask: ExplorationMask | null, point: { x: number; y: number }): boolean {
  if (!mask) return false;
  const col = Math.floor(point.x / mask.cell);
  const row = Math.floor(point.y / mask.cell);
  return decodeFlagRuns(mask.runs, mask.cols * mask.rows)[row * mask.cols + col] === 1;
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
    payload: { name: 'Kampania noktowizji' },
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

describe('noktowizja na mapie (etap 75a)', () => {
  let gm: ClientSocket;
  let owner: ClientSocket;
  let mate: ClientSocket;
  let sceneId: string;
  let characterId: string;
  let ownerTokenId: string;
  let doorId: number;

  const names = (sync: StateSyncPayload) => sync.tokens.map((token) => token.name).sort();

  it('stawia ciemną scenę: Sowa z cyberokiem, Kolega bez, dwie figury w mroku, drzwi', async () => {
    const gmConn = createSocket(gmCookie);
    const ownerConn = createSocket(ownerCookie);
    const mateConn = createSocket(mateCookie);
    gm = gmConn.socket;
    owner = ownerConn.socket;
    mate = mateConn.socket;
    await Promise.all([gmConn.firstSync, ownerConn.firstSync, mateConn.firstSync]);

    characterId = data(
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
    // Od 29.11.2026 (MG) cyberoko patrzy w trybie z kafla „Wzrok” — domyślnie zwykłym.
    data(await emitAck(owner, 'vision:mode', { characterId, mode: 'night' }), 'vision:mode');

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
    await emitAck(gm, 'scene:explore', { sceneId, explore: true });
    doorId = data(
      await emitAck<{ id: number }[]>(gm, 'wall:create', {
        sceneId,
        kind: 'door',
        playerToggle: true,
        points: [
          { x: 950, y: 0 },
          { x: 950, y: 250 },
        ],
      }),
      'wall:create',
    )[0]!.id;

    ownerTokenId = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId,
        name: 'Sowa',
        x: 0,
        y: 400,
        ownerId,
        characterId,
      }),
      'token:create',
    ).id;
    // Noktowizja i termowizja patrzą w stożku wzdłuż grotu (01.12) — na cele.
    await emitAck(gm, 'token:update', { tokenId: ownerTokenId, patch: { facing: 90 } });
    await emitAck(gm, 'token:create', { sceneId, name: 'Kolega', x: 0, y: 600, ownerId: mateId });
    await emitAck(gm, 'token:create', { sceneId, name: 'Blisko', x: 750, y: 400 });
    await emitAck(gm, 'token:create', { sceneId, name: 'Daleko', x: 1250, y: 400 });
  });

  it('posiadacz widzi figurę w ciemności w 15 m, nie w 25 m — z kratkami noktowizji w masce', async () => {
    const sync = await roundTrip(owner);
    expect(names(sync)).toContain('Blisko');
    expect(names(sync)).not.toContain('Daleko');
    expect(sync.vision?.light?.night).toBeDefined();
    // Noktowizja to nie lampa: żadnej poświaty na warstwie świateł.
    expect(sync.vision?.glows ?? []).toEqual([]);
    // Znaczek gogli: zmysły jadą w prywatnej części własnej figury.
    const own = sync.tokens.find((token) => token.id === ownerTokenId);
    // Tryb noktowizji (29.11.2026, MG): bez termowizji — tryby są rozłączne.
    expect(own?.senses).toEqual({ night: true, thermal: false });
  });

  it('01.12.2026: noktowizja patrzy w stożku 45° wzdłuż grotu — obrót sam przysyła nowy widok', async () => {
    // Sowa odwraca się plecami do „Bliska” — zwykły wzrok jest dookolny, noktowizja nie.
    const turned = new Promise<unknown>((resolve) => owner.once('vision:sync', resolve));
    data(
      await emitAck(owner, 'token:facing', { tokenId: ownerTokenId, facing: 270 }),
      'token:facing',
    );
    await turned;
    expect(names(await roundTrip(owner))).not.toContain('Blisko');
    // Ćwierć obrotu w bok też wystarcza: stożek ma 45°, nie 180°.
    data(
      await emitAck(owner, 'token:facing', { tokenId: ownerTokenId, facing: 0 }),
      'token:facing',
    );
    expect(names(await roundTrip(owner))).not.toContain('Blisko');
    data(
      await emitAck(owner, 'token:facing', { tokenId: ownerTokenId, facing: 90 }),
      'token:facing',
    );
    expect(names(await roundTrip(owner))).toContain('Blisko');
  });

  it('kolega bez cyberoka nie widzi ani figury, ani kratek, ani zmysłów Sowy', async () => {
    const sync = await roundTrip(mate);
    expect(names(sync)).not.toContain('Blisko');
    expect(sync.vision?.light?.night).toBeUndefined();
    expect(JSON.stringify(sync.vision)).not.toContain('night');
    const sowa = sync.tokens.find((token) => token.id === ownerTokenId);
    if (sowa) expect(sowa.senses).toBeUndefined();
  });

  it('drzwi 19 m w ciemności są na liście otwieranych posiadacza, kolegi — nie', async () => {
    const ownerSync = await roundTrip(owner);
    expect(ownerSync.openings.map((door) => door.id)).toContain(doorId);
    const mateSync = await roundTrip(mate);
    expect(mateSync.openings.map((door) => door.id)).not.toContain(doorId);
  });

  it('pamięć: własna Sowy zna kratkę „Bliska”, pamięć drużyny — nie', async () => {
    // Ruch Sowy o krok w tę i z powrotem dopisuje wzrok do obu pamięci.
    await emitAck(gm, 'token:move', { tokenId: ownerTokenId, x: 0, y: 300 });
    await emitAck(gm, 'token:move', { tokenId: ownerTokenId, x: 0, y: 400 });
    // Krok w dół obrócił Sowę na południe — z powrotem na cele.
    await emitAck(gm, 'token:update', { tokenId: ownerTokenId, patch: { facing: 90 } });
    const own = (await roundTrip(owner)).exploration;
    expect(remembers(own, { x: 800, y: 450 })).toBe(true);
    // MG dostaje pamięć drużyny.
    const party = (await roundTrip(gm)).exploration;
    expect(remembers(party, { x: 50, y: 450 })).toBe(true);
    expect(remembers(party, { x: 800, y: 450 })).toBe(false);
  });

  it('przy „Gracze dzielą się widokiem” kolega dalej nie widzi tego, co tylko noktowizja', async () => {
    await emitAck(gm, 'scene:party-sight', { sceneId, partySight: true });
    const mateSync = await roundTrip(mate);
    expect(names(mateSync)).toContain('Sowa');
    expect(names(mateSync)).not.toContain('Blisko');
    expect(mateSync.vision?.light?.night).toBeUndefined();
    expect(mateSync.openings.map((door) => door.id)).not.toContain(doorId);
    // Pamięć drużyny (teraz także na ekranie Sowy) dalej bez kratek z noktowizji.
    expect(remembers(mateSync.exploration, { x: 800, y: 450 })).toBe(false);
    const ownerSync = await roundTrip(owner);
    expect(names(ownerSync)).toContain('Blisko');
    await emitAck(gm, 'scene:party-sight', { sceneId, partySight: false });
  });

  it('ukryta figura z lampą w zasięgu noktowizji dalej nie istnieje dla posiadacza', async () => {
    const lurker = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId,
        name: 'Czatownik',
        x: 400,
        y: 400,
        hidden: true,
      }),
      'token:create',
    ).id;
    await emitAck(gm, 'token:update', {
      tokenId: lurker,
      patch: { light: { brightM: 2, dimM: 4, color: '#ffd9a0', flicker: false, on: true } },
    });
    const sync = await roundTrip(owner);
    expect(names(sync)).not.toContain('Czatownik');
    expect(sync.vision?.glows ?? []).toEqual([]);
    await emitAck(gm, 'token:delete', { tokenId: lurker });
  });

  it('ten sam gracz bez cyberoka nie widzi figury w 15 m', async () => {
    await emitAck(gm, 'character:update', { characterId, patch: { data: { cyberware: [] } } });
    const sync = await roundTrip(owner);
    expect(names(sync)).not.toContain('Blisko');
    expect(sync.vision?.light?.night).toBeUndefined();
    expect(sync.tokens.find((token) => token.id === ownerTokenId)?.senses).toEqual({
      night: false,
      thermal: false,
    });
  });

  // Etap 75d — „Stoisz w świetle”: serwer mówi graczowi, ile światła pada na
  // jego własne figury, i tylko o nich.
  const standingOf = (sync: StateSyncPayload, tokenId: string) =>
    sync.vision?.standingLight?.find((entry) => entry.tokenId === tokenId)?.level;

  it('„Stoisz w świetle”: w mroku ciemno, a o cudzej figurze gracz nic nie wie', async () => {
    const ownerSync = await roundTrip(owner);
    expect(ownerSync.vision?.standingLight).toEqual([{ tokenId: ownerTokenId, level: 0 }]);
    await emitAck(gm, 'scene:party-sight', { sceneId, partySight: true });
    const mateSync = await roundTrip(mate);
    // Kolega patrzy oczami Sowy, ale światło pod nią to jej sprawa.
    expect(standingOf(mateSync, ownerTokenId)).toBeUndefined();
    expect(mateSync.vision?.standingLight).toHaveLength(1);
    await emitAck(gm, 'scene:party-sight', { sceneId, partySight: false });
  });

  it('„Stoisz w świetle”: lampa 3 m od Sowy — jasno, Kolega 7 m od niej — półmrok', async () => {
    const lamp = data(
      await emitAck<{ id: number }>(gm, 'light:create', {
        sceneId,
        x: 50,
        y: 300,
        brightM: 4,
        dimM: 8,
      }),
      'light:create',
    );
    const ownerSync = await roundTrip(owner);
    expect(standingOf(ownerSync, ownerTokenId)).toBe(2);
    const mateSync = await roundTrip(mate);
    expect(mateSync.vision?.standingLight?.[0]?.level).toBe(1);
    await emitAck(gm, 'light:delete', { lightId: lamp.id });
  });

  it('„Stoisz w świetle”: latarka ukrytej figury obok nie zapala obwódki', async () => {
    const lurker = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId,
        name: 'Czatownik',
        x: 100,
        y: 400,
        hidden: true,
      }),
      'token:create',
    ).id;
    await emitAck(gm, 'token:update', {
      tokenId: lurker,
      patch: { light: { brightM: 2, dimM: 4, color: '#ffd9a0', flicker: false, on: true } },
    });
    const ownerSync = await roundTrip(owner);
    expect(standingOf(ownerSync, ownerTokenId)).toBe(0);
    await emitAck(gm, 'token:delete', { tokenId: lurker });
  });

  it('„Stoisz w świetle”: na jasnej scenie lista jest pusta', async () => {
    await emitAck(gm, 'scene:lighting', { sceneId, dark: false });
    const ownerSync = await roundTrip(owner);
    expect(ownerSync.vision?.standingLight ?? []).toEqual([]);
    await emitAck(gm, 'scene:lighting', { sceneId, dark: true, darkSightM: 2 });
  });
});
