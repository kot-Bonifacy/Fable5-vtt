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
  CombatView,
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
/** Etap 79f (G7): skutek tylko w parze oczu — druga sztuka w drugim oku. */
const CHROME_TWIN = { ...CHROME, id: 'cw-eyes-2', bodySlot: 'eyeRight' };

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
  let characterId: string;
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

    characterId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Sowa', ownerId }),
      'character:create',
    ).id;
    data(
      await emitAck(gm, 'character:update', {
        characterId,
        patch: { data: { cyberware: [CHROME, CHROME_TWIN] } },
      }),
      'character:update',
    );
    // Od 29.11.2026 (MG) cyberoko patrzy w trybie z kafla „Wzrok” — domyślnie zwykłym.
    data(await emitAck(gm, 'vision:mode', { characterId, mode: 'thermal' }), 'vision:mode');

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

    // Termowizja patrzy w stożku wzdłuż grotu (01.12) — na wschód, na cele.
    ownerTokenId = await figure('Sowa', 0, 400, { ownerId, characterId });
    await emitAck(gm, 'token:update', { tokenId: ownerTokenId, patch: { facing: 90 } });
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

  it('posiadacz w termowizji dostaje sygnatury w 24 m i tuż obok — bez noktowizji', async () => {
    const sync = await roundTrip(owner);
    expect(sync.thermal).not.toBeNull();
    const thermal = sync.thermal!;
    expect(sync.tokens.map((token) => token.name)).not.toContain('Daleko');
    expect(blipAt(thermal, 1200, 400)).toMatchObject({ size: 'medium', heat: 'warm' });
    expect(blipAt(thermal, 1200, 800)).toMatchObject({ heat: 'hot' });
    // Tryby są rozłączne (29.11.2026, MG): „Blisko” w 14 m też jest plamą, nie figurą.
    expect(sync.tokens.map((token) => token.name)).not.toContain('Blisko');
    expect(blipAt(thermal, 700, 400)).toMatchObject({ heat: 'warm' });
    expect(sync.vision?.light?.night).toBeUndefined();
    // Własne figury i figury drużyny nie dostają ani sygnatury, ani ciepła.
    expect(thermal.heat.map((entry) => entry.tokenId)).not.toContain(ownerTokenId);
    expect(thermal.heat.map((entry) => entry.tokenId)).not.toContain(ids.get('Kolega'));
    expect(thermal.blips).toHaveLength(3);
  });

  it('01.12.2026: termowizja patrzy w stożku 45° wzdłuż grotu — obrót sam przysyła nowe plamy', async () => {
    const turned = new Promise<ThermalSyncBroadcast>((resolve) =>
      owner.once('thermal:sync', resolve),
    );
    data(
      await emitAck(owner, 'token:facing', { tokenId: ownerTokenId, facing: 270 }),
      'token:facing',
    );
    expect((await turned).blips).toEqual([]);
    data(
      await emitAck(owner, 'token:facing', { tokenId: ownerTokenId, facing: 90 }),
      'token:facing',
    );
    expect(blipAt((await roundTrip(owner)).thermal!, 700, 400)).toBeDefined();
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

  it('01.12.2026: zwykły wzrok gasi obwódki ciepła i zieleń noktowizji od razu', async () => {
    const off = waitFor<ThermalSyncBroadcast>(owner, 'thermal:sync');
    data(await emitAck(owner, 'vision:mode', { characterId, mode: 'normal' }), 'vision:mode');
    expect(await off).toMatchObject({ blips: [], heat: [] });

    data(await emitAck(owner, 'vision:mode', { characterId, mode: 'night' }), 'vision:mode');
    expect((await roundTrip(owner)).vision?.light?.night).toBeDefined();
    const cleared = waitFor<{ light?: { night?: unknown } | null }>(owner, 'vision:sync');
    data(await emitAck(owner, 'vision:mode', { characterId, mode: 'normal' }), 'vision:mode');
    expect((await cleared).light?.night).toBeUndefined();
    expect((await roundTrip(owner)).vision?.light?.night).toBeUndefined();

    data(await emitAck(owner, 'vision:mode', { characterId, mode: 'thermal' }), 'vision:mode');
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

describe('gorące ślady: strzał i wrak (etap 75c)', () => {
  let gm: ClientSocket;
  let owner: ClientSocket;
  let mate: ClientSocket;
  let sceneId: string;
  let npcId: string;
  let shooterId: string;
  let droneId: string;
  let pushedToMate = 0;

  const blipAt = (sync: Pick<ThermalSyncBroadcast, 'blips'>, x: number, y: number) =>
    sync.blips.find((blip) => blip.x === x + 50 && blip.y === y + 50);
  // Strzelec stoi w 24 m, dron w 28 m — obaj poza noktowizją, w zasięgu dziennym.
  const SHOOTER = { x: 1200, y: 400 };
  const DRONE = { x: 1400, y: 400 };

  async function thermalNow(): Promise<ThermalSyncBroadcast> {
    const sync = await roundTrip(owner);
    if (!sync.thermal) throw new Error('posiadacz bez termowizji');
    return sync.thermal;
  }

  /** „Następna tura” MG, aż walka dojdzie do rundy `round`. */
  async function stepToRound(round: number): Promise<void> {
    for (let guard = 0; guard < 12; guard++) {
      const view = data(await emitAck<CombatView>(gm, 'combat:next', {}), 'combat:next');
      if (view.round >= round) return;
    }
    throw new Error(`walka nie doszła do rundy ${round}`);
  }

  async function shoot(): Promise<number> {
    const message = waitFor(gm, 'chat:message');
    const attack = data(
      await emitAck<{ messageId: number }>(gm, 'attack:roll', {
        characterId: npcId,
        attackerTokenId: shooterId,
        targetTokenId: droneId,
        request: { weaponRowId: 'w-pistol', mode: 'single', modifier: 20 },
      }),
      'attack:roll',
    );
    await message;
    return attack.messageId;
  }

  it('stawia ciemną halę: strzelec z pistoletem i dron w mroku, walka w rundzie 1', async () => {
    const gmConn = createSocket(gmCookie);
    const ownerConn = createSocket(ownerCookie);
    const mateConn = createSocket(mateCookie);
    gm = gmConn.socket;
    owner = ownerConn.socket;
    mate = mateConn.socket;
    await Promise.all([gmConn.firstSync, ownerConn.firstSync, mateConn.firstSync]);
    mate.on('thermal:sync', () => {
      pushedToMate += 1;
    });

    const eyes = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Sowa 2', ownerId }),
      'character:create',
    );
    data(
      await emitAck(gm, 'character:update', {
        characterId: eyes.id,
        patch: { data: { cyberware: [CHROME, CHROME_TWIN] } },
      }),
      'character:update',
    );
    data(
      await emitAck(gm, 'vision:mode', { characterId: eyes.id, mode: 'thermal' }),
      'vision:mode',
    );
    const npc = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Strzelec' }),
      'character:create',
    );
    npcId = npc.id;
    data(
      await emitAck(gm, 'character:update', {
        characterId: npcId,
        patch: {
          data: {
            stats: { ...(npc.data as { stats: object }).stats, ref: 6, dex: 5 },
            skills: { handgun: 4 },
            weapons: [
              {
                id: 'w-pistol',
                name: 'Zgrzyt 9',
                notes: '',
                compendiumId: 'weapon.zgrzyt-9',
                damage: '2k6',
                ammoCurrent: 8,
                ammoMax: 8,
                ammoType: '',
                rof: '2',
              },
            ],
          },
        },
      }),
      'character:update',
    );

    sceneId = data(
      await emitAck<SceneView>(gm, 'scene:create', { name: 'Hala w ogniu' }),
      'scene',
    ).id;
    await emitAck(gm, 'scene:update', {
      sceneId,
      patch: { width: 3000, height: 1000, grid: { sizePx: 100 }, metersPerSquare: 2 },
    });
    const activated = waitFor(owner, 'scene:activate');
    await emitAck(gm, 'scene:activate', { sceneId });
    await activated;
    await emitAck(gm, 'scene:visibility', { sceneId, visibility: 'dynamic' });
    await emitAck(gm, 'scene:lighting', { sceneId, dark: true, darkSightM: 2 });
    data(await emitAck(gm, 'scene:view', { sceneId }), 'scene:view');
    // Aktywacja przeniosła tu figurę Sowy z poprzedniej sceny (drużyna idzie za
    // sceną) — jej noktowizja widziałaby wszystko wprost.
    for (const token of (await roundTrip(gm)).tokens) {
      expect((await emitAck(gm, 'token:delete', { tokenId: token.id })).ok).toBe(true);
    }

    const create = async (payload: object) =>
      data(await emitAck<TokenView>(gm, 'token:create', { sceneId, ...payload }), 'token:create')
        .id;
    const watcherId = await create({ name: 'Sowa 2', x: 0, y: 400, ownerId, characterId: eyes.id });
    await emitAck(gm, 'token:update', { tokenId: watcherId, patch: { facing: 90 } });
    shooterId = await create({ name: 'Strzelec', ...SHOOTER, characterId: npcId });
    droneId = await create({ name: 'Dron', ...DRONE, glyph: 'drone', hp: { current: 1, max: 1 } });

    const started = data(
      await emitAck<CombatView>(gm, 'combat:start', { sceneId, tokenIds: [shooterId, droneId] }),
      'combat:start',
    );
    for (const [index, tokenId] of [shooterId, droneId].entries()) {
      await built.prisma.combatant.updateMany({
        where: { combatId: started.id, tokenId },
        data: { initiative: 20 - index },
      });
    }
    await stepToRound(1);
    const thermal = await thermalNow();
    expect(blipAt(thermal, SHOOTER.x, SHOOTER.y)?.heat).toBe('warm');
    expect(blipAt(thermal, DRONE.x, DRONE.y)).toMatchObject({ heat: 'warm', size: 'small' });
  });

  it('strzał z pistoletu w mroku daje posiadaczowi gorącą sygnaturę strzelca', async () => {
    const pushed = waitFor<ThermalSyncBroadcast>(owner, 'thermal:sync');
    const messageId = await shoot();
    expect(blipAt(await pushed, SHOOTER.x, SHOOTER.y)?.heat).toBe('hot');
    const row = await built.prisma.token.findUniqueOrThrow({ where: { id: shooterId } });
    expect(row.hotUntilRound).toBe(2);

    // Trafienie zdejmuje dronowi ostatni PW: gorący wrak do rundy 4.
    const wrecked = waitFor<ThermalSyncBroadcast>(owner, 'thermal:sync');
    data(
      await emitAck(gm, 'character:roll', {
        characterId: npcId,
        request: { kind: 'damage', weaponRowId: 'w-pistol', attackMessageId: messageId },
      }),
      'character:roll',
    );
    expect(blipAt(await wrecked, DRONE.x, DRONE.y)?.heat).toBe('hot');
    const drone = await built.prisma.token.findUniqueOrThrow({ where: { id: droneId } });
    expect(drone.hpCurrent).toBe(0);
    expect(drone.hotUntilRound).toBe(4);
  });

  it('strzelec stygnie po następnej rundzie, a wrak runda po rundzie', async () => {
    await stepToRound(2);
    expect(blipAt(await thermalNow(), SHOOTER.x, SHOOTER.y)?.heat).toBe('hot');
    // Nowa runda sama wysyła nowy obraz — gracz nie musi niczego ruszać.
    const cooled = waitFor<ThermalSyncBroadcast>(owner, 'thermal:sync');
    await stepToRound(3);
    expect(blipAt(await cooled, SHOOTER.x, SHOOTER.y)?.heat).toBe('warm');
    expect(blipAt(await thermalNow(), DRONE.x, DRONE.y)?.heat).toBe('hot');
    await stepToRound(5);
    expect(blipAt(await thermalNow(), DRONE.x, DRONE.y)?.heat).toBe('warm');
    await stepToRound(7);
    expect(blipAt(await thermalNow(), DRONE.x, DRONE.y)?.heat).toBe('warm');
    await stepToRound(8);
    expect(blipAt(await thermalNow(), DRONE.x, DRONE.y)).toBeUndefined();
  });

  it('koniec walki czyści ślady, a wrak poza walką jest zimny', async () => {
    // Świeży strzał w rundzie 8 — po końcu walki nie może grzać.
    await shoot();
    expect(blipAt(await thermalNow(), SHOOTER.x, SHOOTER.y)?.heat).toBe('hot');
    const ended = waitFor<ThermalSyncBroadcast>(owner, 'thermal:sync');
    await emitAck(gm, 'combat:end');
    expect(blipAt(await ended, SHOOTER.x, SHOOTER.y)?.heat).toBe('warm');
    const rows = await built.prisma.token.findMany({ where: { sceneId } });
    expect(rows.every((row) => row.hotUntilRound === null)).toBe(true);
    expect(blipAt(await thermalNow(), DRONE.x, DRONE.y)).toBeUndefined();
  });

  it('kolega nie dostał ani jednego obrazu termowizji', async () => {
    expect((await roundTrip(mate)).thermal).toBeNull();
    expect(pushedToMate).toBe(0);
  });
});
