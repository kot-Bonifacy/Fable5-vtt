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
  TokenView,
} from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';

/**
 * Noktowizor broni w ręku (zlecenie MG z 29.11.2026) na żywych gniazdach.
 *
 * Sowa nie ma cyberoka, tylko pistolet z celownikiem noktowizyjnym (dodatek
 * z kompendium przykładowego) i drugi pistolet bez niego. Tryb noktowizji
 * (`vision:mode`) z tą bronią w rękach daje jej noktowizję na ciemnej scenie
 * Dynamicznej, a termowizja — plamy ciepła (celownik daje oba tryby, druga
 * decyzja MG z 29.11); schowana broń i zwykłe widzenie — nic. Kolega widzi tyle, co zawsze.
 *
 * Mapa 3000 × 1000, jedno pole to 100 px i 2 m. Sowa (50, 450), „Blisko”
 * (800, 450) — 15 m od Sowy. Żadnej lampy.
 */

const TEST_DB = `./.test-${randomBytes(6).toString('hex')}.db`;
const GM_PASSWORD = 'test-haslo';
const PISTOL = {
  id: 'w-pistol',
  name: 'Zgrzyt 9',
  damage: '2k6',
  ammoCurrent: 12,
  ammoMax: 12,
  ammoType: 'Pistoletowa',
  rof: '2',
  notes: '',
  compendiumId: 'weapon.zgrzyt-9',
  attachmentIds: ['attachment.sample-night-sight'],
};
const PLAIN = {
  ...PISTOL,
  id: 'w-plain',
  name: 'Zardzewiak',
  compendiumId: 'weapon.zardzewiak',
  attachmentIds: [],
};
const HEAT = {
  ...PISTOL,
  id: 'w-heat',
  name: 'Zgrzyt z termowizorem',
  attachmentIds: ['attachment.sample-thermal-sight'],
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
    payload: { name: 'Kampania noktowizora' },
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

describe('noktowizor broni w ręku (29.11.2026)', () => {
  let gm: ClientSocket;
  let owner: ClientSocket;
  let mate: ClientSocket;
  let sceneId: string;
  let characterId: string;
  let ownerTokenId: string;

  const names = (sync: StateSyncPayload) => sync.tokens.map((token) => token.name).sort();
  const ownSenses = (sync: StateSyncPayload) =>
    sync.tokens.find((token) => token.id === ownerTokenId)?.senses;
  const pistolRow = async () => {
    const sync = await roundTrip(owner);
    const sheet = sync.characters.find((character) => character.id === characterId);
    return (sheet?.data as { weapons: { id: string; sightOn?: string }[] }).weapons.find(
      (row) => row.id === PISTOL.id,
    );
  };

  it('stawia ciemną scenę: Sowa z pistoletem z noktowizorem w rękach, figura w mroku', async () => {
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
        patch: { data: { weapons: [PISTOL, PLAIN] } },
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
  });

  it('wyłączony noktowizor nie daje niczego ponad zwykły wzrok', async () => {
    const sync = await roundTrip(owner);
    expect(names(sync)).not.toContain('Blisko');
    expect(sync.vision?.light?.night).toBeUndefined();
    expect(ownSenses(sync)?.night ?? false).toBe(false);
  });

  it('gracz nie włącza go łatą karty — ITEM_LOCKED i FORBIDDEN', async () => {
    const ack = await emitAck(owner, 'character:update', {
      characterId,
      patch: { data: { weapons: [{ ...PISTOL, sightOn: 'night' }, PLAIN] } },
    });
    expect(ack).toEqual({ ok: false, error: 'ITEM_LOCKED' });
    const mode = await emitAck(owner, 'character:update', {
      characterId,
      patch: { data: { visionMode: 'night' } },
    });
    expect(mode).toEqual({ ok: false, error: 'FORBIDDEN' });
  });

  it('noktowizor broni nie daje termowizji — VISION_MODE_UNAVAILABLE (etap 85)', async () => {
    expect(await emitAck(owner, 'vision:mode', { characterId, mode: 'thermal' })).toEqual({
      ok: false,
      error: 'VISION_MODE_UNAVAILABLE',
    });
    expect((await pistolRow())?.sightOn).toBeUndefined();
  });

  it('noktowizja z bronią w rękach działa tylko u Sowy — za darmo, bez plam ciepła', async () => {
    const seen = waitFor<StateSyncPayload['vision']>(owner, 'vision:sync');
    const ack = await emitAck(owner, 'vision:mode', { characterId, mode: 'night' });
    expect(ack).toEqual({ ok: true, data: { mode: 'night' } });
    // Widok liczy się na nowo bez ruchu figury.
    expect((await seen)?.light?.night).toBeDefined();
    expect((await pistolRow())?.sightOn).toBe('night');
    const sync = await roundTrip(owner);
    expect(names(sync)).toContain('Blisko');
    expect(ownSenses(sync)).toEqual({ night: true, thermal: false });
    const mateSync = await roundTrip(mate);
    expect(names(mateSync)).not.toContain('Blisko');
    expect(mateSync.vision?.light?.night).toBeUndefined();
  });

  it('broń upuszczona gasi efekt, dobyta przywraca — tryb zostaje', async () => {
    data(
      await emitAck(owner, 'weapon:draw', { characterId, weaponRowId: PISTOL.id, mode: 'drop' }),
      'weapon:draw drop',
    );
    let sync = await roundTrip(owner);
    expect(names(sync)).not.toContain('Blisko');
    expect(ownSenses(sync)?.night ?? false).toBe(false);

    data(
      await emitAck(owner, 'weapon:draw', { characterId, weaponRowId: PISTOL.id }),
      'weapon:draw',
    );
    sync = await roundTrip(owner);
    expect(names(sync)).toContain('Blisko');
  });

  it('broń bez noktowizora w rękach nie daje noktowizji', async () => {
    data(
      await emitAck(owner, 'weapon:draw', { characterId, weaponRowId: PLAIN.id }),
      'weapon:draw plain',
    );
    let sync = await roundTrip(owner);
    expect(names(sync)).not.toContain('Blisko');
    // Tryb noktowizji został, ale bez noktowizora w rękach nie ma czym patrzeć.
    for (const mode of ['night', 'thermal'] as const) {
      expect(await emitAck(owner, 'vision:mode', { characterId, mode })).toEqual({
        ok: false,
        error: 'VISION_MODE_UNAVAILABLE',
      });
    }
    data(
      await emitAck(owner, 'weapon:draw', { characterId, weaponRowId: PISTOL.id }),
      'weapon:draw back',
    );
    sync = await roundTrip(owner);
    expect(names(sync)).toContain('Blisko');
  });

  it('zwykłe widzenie gasi noktowizję i flagę', async () => {
    const ack = await emitAck(owner, 'vision:mode', { characterId, mode: 'normal' });
    expect(ack).toEqual({ ok: true, data: { mode: 'normal' } });
    expect((await pistolRow())?.sightOn).toBeUndefined();
    const sync = await roundTrip(owner);
    expect(names(sync)).not.toContain('Blisko');
  });

  it('dobycie broni z noktowizorem w trybie noktowizji zapala ją od razu', async () => {
    data(await emitAck(owner, 'vision:mode', { characterId, mode: 'night' }), 'night');
    data(
      await emitAck(owner, 'weapon:draw', { characterId, weaponRowId: PLAIN.id }),
      'swap to plain',
    );
    // Przy zwykłym pistolecie w rękach tryb i tak zostaje na karcie.
    data(
      await emitAck(owner, 'vision:mode', { characterId, mode: 'normal' }),
      'normal while plain',
    );
    data(await emitAck(owner, 'weapon:draw', { characterId, weaponRowId: PISTOL.id }), 'draw');
    expect((await pistolRow())?.sightOn).toBeUndefined();
    data(await emitAck(owner, 'vision:mode', { characterId, mode: 'night' }), 'night again');
    data(await emitAck(owner, 'weapon:draw', { characterId, weaponRowId: PLAIN.id }), 'plain');
    data(await emitAck(owner, 'weapon:draw', { characterId, weaponRowId: PISTOL.id }), 'pistol');
    expect((await pistolRow())?.sightOn).toBe('night');
    expect(names(await roundTrip(owner))).toContain('Blisko');
  });

  it('celownik termowizyjny: dobyty przy zapisanej termowizji patrzy od razu (etap 85)', async () => {
    data(
      await emitAck(gm, 'character:update', {
        characterId,
        patch: { data: { weapons: [PISTOL, PLAIN, HEAT] } },
      }),
      'add heat',
    );
    const heatRow = async () => {
      const sheet = (await roundTrip(owner)).characters.find((entry) => entry.id === characterId);
      return (sheet?.data as { weapons: { id: string; sightOn?: string }[] }).weapons.find(
        (row) => row.id === HEAT.id,
      );
    };
    data(await emitAck(owner, 'weapon:draw', { characterId, weaponRowId: HEAT.id }), 'draw heat');
    expect(await emitAck(owner, 'vision:mode', { characterId, mode: 'night' })).toEqual({
      ok: false,
      error: 'VISION_MODE_UNAVAILABLE',
    });
    data(await emitAck(owner, 'vision:mode', { characterId, mode: 'thermal' }), 'thermal');
    expect((await heatRow())?.sightOn).toBe('thermal');
    const sync = await roundTrip(owner);
    expect(ownSenses(sync)).toEqual({ night: false, thermal: true });
    // Termowizja to same plamy ciepła — teren i figury w mroku zostają niewidoczne.
    expect(names(sync)).not.toContain('Blisko');
    // Pistolet z noktowizorem w tym trybie nie patrzy.
    data(await emitAck(owner, 'weapon:draw', { characterId, weaponRowId: PISTOL.id }), 'pistol');
    expect((await pistolRow())?.sightOn).toBeUndefined();
    expect(ownSenses(await roundTrip(owner))?.thermal ?? false).toBe(false);
    data(await emitAck(owner, 'weapon:draw', { characterId, weaponRowId: HEAT.id }), 'heat back');
    expect(ownSenses(await roundTrip(owner))).toEqual({ night: false, thermal: true });
  });

  it('gogle noktowizyjne: gracz zakłada je z karty i widzi z każdą bronią (etap 85)', async () => {
    const goggles = { id: 'g-nvg', name: 'Gogle noktowizyjne', notes: '', qty: 1 };
    data(
      await emitAck(gm, 'character:update', {
        characterId,
        patch: { data: { gear: [goggles] } },
      }),
      'give goggles',
    );
    data(await emitAck(owner, 'weapon:draw', { characterId, weaponRowId: PLAIN.id }), 'plain');
    expect(await emitAck(owner, 'vision:mode', { characterId, mode: 'night' })).toEqual({
      ok: false,
      error: 'VISION_MODE_UNAVAILABLE',
    });
    const wear = async (connected: boolean) =>
      data(
        await emitAck(owner, 'character:update', {
          characterId,
          patch: { data: { gear: [{ ...goggles, ...(connected ? { connected } : {}) }] } },
        }),
        'wear goggles',
      );
    await wear(true);
    data(await emitAck(owner, 'vision:mode', { characterId, mode: 'night' }), 'night');
    let sync = await roundTrip(owner);
    expect(ownSenses(sync)).toEqual({ night: true, thermal: false });
    expect(names(sync)).toContain('Blisko');
    // Zdjęte — widok liczy się na nowo bez żadnego innego zdarzenia.
    const dark = waitFor<StateSyncPayload['vision']>(owner, 'vision:sync');
    await wear(false);
    expect((await dark)?.light?.night).toBeUndefined();
    sync = await roundTrip(owner);
    expect(ownSenses(sync)?.night ?? false).toBe(false);
    expect(names(sync)).not.toContain('Blisko');
  });

  it('cudza postać i zły tryb odmawiają', async () => {
    const ack = await emitAck(mate, 'vision:mode', { characterId, mode: 'night' });
    expect(ack.ok).toBe(false);
    expect(await emitAck(owner, 'vision:mode', { characterId, mode: 'x-ray' })).toEqual({
      ok: false,
      error: 'BAD_REQUEST',
    });
  });
});
