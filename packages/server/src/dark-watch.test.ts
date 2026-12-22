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
  SceneView,
  SightNoticedBroadcast,
  SocketAck,
  StateSyncPayload,
  TokenView,
} from '@vtt/shared';
import { CPRED_OBSCUREMENT_KIND, readTokenSneak, writeTokenSneak } from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';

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
/** Ta sama broń bez celownika. Zwykłej jakości: słaba zacina się przy naturalnej 1. */
const PLAIN = { ...PISTOL, id: 'w-plain', attachmentIds: [] };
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
    payload: { name: 'Kampania w ciemności' },
  });
  const campaignId = (campaignRes.json() as CampaignSummary).id;

  const ownerRes = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, campaignId, 'Vex'),
  });
  ownerCookie = cookieOf(ownerRes.headers['set-cookie']);
  ownerId = (ownerRes.json() as { user: { id: string } }).user.id;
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

/**
 * Wzrok NPC-ów i urządzeń w ciemności (etap 86) na prawdziwych gniazdach.
 *
 * Ciemna hala, kratka 100 px i 2 m. Vex stoi po lewej w mroku; kto na nią
 * patrzył, mówi lista `tried` jej skradania: każdy NPC, którego oczy ją widzą,
 * rzuca Percepcję raz. Próg 99 nigdy nie pada, więc rzut niczego nie kończy.
 */
describe('wzrok NPC-ów i urządzeń w ciemności (etap 86)', () => {
  let gm: ClientSocket;
  let vex: ClientSocket;
  let sceneId: string;
  let vexId: string;
  let guardId: string;
  let guardCard: string;
  /** Co doszło do gracza o optyce wroga — nic nie ma prawa. */
  const leaked: unknown[] = [];

  const goggles = (kind: 'noktowizyjne' | 'termowizyjne') => ({
    id: 'g-eyes',
    name: `Gogle ${kind}`,
    notes: '',
    qty: 1,
    connected: true,
  });

  async function card(name: string, patch: Record<string, unknown> = {}): Promise<string> {
    const id = data(
      await emitAck<CharacterView>(gm, 'character:create', { name }),
      `character:create ${name}`,
    ).id;
    if (Object.keys(patch).length > 0) await equip(id, patch);
    return id;
  }

  async function equip(characterId: string, patch: Record<string, unknown>): Promise<void> {
    data(
      await emitAck(gm, 'character:update', { characterId, patch: { data: patch } }),
      'character:update',
    );
  }

  async function figure(name: string, extra: Record<string, unknown>): Promise<string> {
    return data(
      await emitAck<TokenView>(gm, 'token:create', { sceneId, name, ...extra }),
      `token:create ${name}`,
    ).id;
  }

  async function face(tokenId: string, facing: number): Promise<void> {
    data(await emitAck(gm, 'token:facing', { tokenId, facing }), 'token:facing');
  }

  /** Czy oczy tej figury widzą skradającą się Vex — od nowa, bez śladu po poprzednich. */
  async function watches(tokenId: string, nudge = 270): Promise<boolean> {
    await built.prisma.token.update({
      where: { id: vexId },
      data: { sneak: writeTokenSneak({ dv: 99, modifier: 0, tried: [] }) },
    });
    // Obrót figury woła to samo sprawdzenie co ruch (`checkSighting`).
    await face(tokenId, nudge);
    const row = await built.prisma.token.findUniqueOrThrow({ where: { id: vexId } });
    const tried = readTokenSneak(row.sneak)?.tried ?? [];
    await built.prisma.token.update({ where: { id: vexId }, data: { sneak: null } });
    return tried.includes(tokenId);
  }

  const gmView = async (tokenId: string) =>
    (await roundTrip(gm)).tokens.find((token) => token.id === tokenId);

  const distance = async (tokenId: string, x: number) =>
    void data(await emitAck(gm, 'token:move', { tokenId, x, y: 400, final: true }), 'token:move');

  it('stawia ciemną halę: Vex w mroku, Strażnik 12 m od niej', async () => {
    const gmConn = createSocket(gmCookie);
    const vexConn = createSocket(ownerCookie);
    gm = gmConn.socket;
    vex = vexConn.socket;
    await Promise.all([gmConn.firstSync, vexConn.firstSync]);
    vex.on('sight:noticed', (payload) => leaked.push(payload));
    vex.onAny((_event: string, payload: unknown) => {
      if (JSON.stringify(payload ?? null).includes('"thermal":true')) leaked.push(payload);
    });

    const vexCard = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Vex', ownerId }),
      'character:create Vex',
    ).id;
    guardCard = await card('Strażnik');
    sceneId = data(await emitAck<SceneView>(gm, 'scene:create', { name: 'Hala nocą' }), 'scene').id;
    await emitAck(gm, 'scene:update', {
      sceneId,
      patch: { width: 4000, height: 1000, grid: { sizePx: 100 }, metersPerSquare: 2 },
    });
    const activated = waitFor(vex, 'scene:activate');
    await emitAck(gm, 'scene:activate', { sceneId });
    await activated;
    await emitAck(gm, 'scene:visibility', { sceneId, visibility: 'dynamic' });
    await emitAck(gm, 'scene:lighting', { sceneId, dark: true, darkSightM: 2 });
    vexId = await figure('Vex', { x: 400, y: 400, ownerId, characterId: vexCard });
    guardId = await figure('Strażnik', { x: 1000, y: 400, characterId: guardCard });
  });

  it('bez optyki ciemność chroni Vex jak dotąd', async () => {
    expect(await watches(guardId)).toBe(false);
    expect((await gmView(guardId))?.senses).toEqual({ night: false, thermal: false });
  });

  it('gogle noktowizyjne NPC włącza sam: 20 m w stożku przed nim', async () => {
    await equip(guardCard, { gear: [goggles('noktowizyjne')] });
    expect(await watches(guardId)).toBe(true);
    expect((await gmView(guardId))?.senses).toEqual({ night: true, thermal: false });
    // Plecami i bokiem do niej — nie.
    expect(await watches(guardId, 90)).toBe(false);
    expect(await watches(guardId, 0)).toBe(false);
    // 26 m — poza zasięgiem noktowizji.
    await distance(guardId, 1700);
    expect(await watches(guardId)).toBe(false);
  });

  it('termowizja sięga dalej, ale zimnego nie widzi', async () => {
    await equip(guardCard, { gear: [goggles('termowizyjne')] });
    expect(await watches(guardId)).toBe(true);
    expect(await watches(guardId, 90)).toBe(false);
    await emitAck(gm, 'token:update', { tokenId: vexId, patch: { heat: 'cold' } });
    expect(await watches(guardId)).toBe(false);
    await emitAck(gm, 'token:update', { tokenId: vexId, patch: { heat: null } });
    expect(await watches(guardId)).toBe(true);
  });

  it('MG wyłącza optykę wroga z rządka „Wzrok” i włącza ją z powrotem', async () => {
    data(
      await emitAck(gm, 'vision:mode', { characterId: guardCard, mode: 'normal' }),
      'vision:mode normal',
    );
    expect(await watches(guardId)).toBe(false);
    expect((await gmView(guardId))?.senses).toEqual({ night: false, thermal: false });
    data(
      await emitAck(gm, 'vision:mode', { characterId: guardCard, mode: 'thermal' }),
      'vision:mode thermal',
    );
    expect(await watches(guardId)).toBe(true);
  });

  it('celownik na broni w rękach NPC-a działa bez klikania, schowany — nie', async () => {
    const shooterCard = await card('Strzelec', { weapons: [PISTOL, PLAIN] });
    const shooterId = await figure('Strzelec', { x: 1000, y: 400, characterId: shooterCard });
    expect(await watches(shooterId)).toBe(true);
    expect((await gmView(shooterId))?.senses).toEqual({ night: true, thermal: false });
    await emitAck(gm, 'weapon:draw', {
      characterId: shooterCard,
      weaponRowId: PISTOL.id,
      mode: 'drop',
    });
    expect(await watches(shooterId)).toBe(false);
    await emitAck(gm, 'token:delete', { tokenId: shooterId });
  });

  it('dron ma noktowizję z góry, w stożku 90°, i żadnej innej', async () => {
    const droneCard = await card('Szerszeń');
    const droneId = await figure('Szerszeń', {
      x: 1000,
      y: 400,
      glyph: 'drone',
      characterId: droneCard,
    });
    expect(await watches(droneId)).toBe(true);
    // 40° od osi: człowiek w goglach (45°) by nie widział, dron widzi.
    expect(await watches(droneId, 310)).toBe(true);
    expect(await watches(droneId, 320)).toBe(false);
    expect(await emitAck(gm, 'vision:mode', { characterId: droneCard, mode: 'thermal' })).toEqual({
      ok: false,
      error: 'VISION_MODE_UNAVAILABLE',
    });
    data(await emitAck(gm, 'vision:mode', { characterId: droneCard, mode: 'normal' }), 'zwykłe');
    expect(await watches(droneId)).toBe(false);
    await emitAck(gm, 'token:delete', { tokenId: droneId });
  });

  it('kamera patrzy stożkiem także w świetle — za plecami ma martwe pole', async () => {
    const cameraId = await figure('Kamera', {
      x: 1000,
      y: 400,
      glyph: 'camera',
      characterId: await card('Kamera'),
    });
    expect(await watches(cameraId)).toBe(true);
    const lamp = data(
      await emitAck<{ id: number }>(gm, 'light:create', {
        sceneId,
        x: 450,
        y: 450,
        brightM: 6,
        dimM: 8,
      }),
      'light:create',
    );
    expect(await watches(cameraId, 90)).toBe(false);
    expect(await watches(cameraId, 270)).toBe(true);
    // Człowiek w tym samym miejscu widzi oświetloną Vex dookoła, także bez optyki.
    data(
      await emitAck(gm, 'vision:mode', { characterId: guardCard, mode: 'normal' }),
      'vision:mode normal',
    );
    expect(await watches(guardId, 90)).toBe(true);
    await emitAck(gm, 'light:delete', { lightId: lamp.id });
    await emitAck(gm, 'token:delete', { tokenId: cameraId });
  });

  it('zgaszenie i zapalenie świateł samo odświeża znaczek gogli u MG', async () => {
    await emitAck(gm, 'vision:mode', { characterId: guardCard, mode: 'thermal' });
    const droneId = await figure('Szerszeń', { x: 3000, y: 100, glyph: 'drone' });
    const senses = (sync: { tokens: TokenView[] }) =>
      sync.tokens.find((token) => token.id === droneId)?.senses;
    let sync = waitFor<{ tokens: TokenView[] }>(gm, 'token:sync');
    await emitAck(gm, 'scene:lighting', { sceneId, dark: false });
    expect(senses(await sync)).toEqual({ night: false, thermal: false });
    sync = waitFor<{ tokens: TokenView[] }>(gm, 'token:sync');
    await emitAck(gm, 'scene:lighting', { sceneId, dark: true });
    expect(senses(await sync)).toEqual({ night: true, thermal: false });
    await emitAck(gm, 'token:delete', { tokenId: droneId });
  });

  it('wróg z optyką widzi Vex, która się nie skrada: pasek tylko u MG, bez starcia', async () => {
    const notices: SightNoticedBroadcast[] = [];
    gm.on('sight:noticed', (notice: SightNoticedBroadcast) => notices.push(notice));
    await face(guardId, 90);
    await emitAck(gm, 'token:update', { tokenId: guardId, patch: { disposition: 'hostile' } });
    expect(notices).toEqual([]);
    await face(guardId, 270);
    await roundTrip(gm);
    expect(notices).toEqual([
      {
        sceneId,
        pairs: [{ observerId: guardId, targetId: vexId }],
        text: 'Strażnik widzi w ciemności: Vex. Drużyna o tym nie wie.',
      },
    ]);
    // Ta sama para przy następnym ruchu milczy, także po chwili za plecami.
    await face(guardId, 90);
    await face(guardId, 270);
    await roundTrip(gm);
    expect(notices).toHaveLength(1);
    expect((await roundTrip(gm)).combat).toBeNull();
    await roundTrip(vex);
    expect(leaked).toEqual([]);
  });

  it('NPC z optyką strzela w ciemność bez kary, z wyłączoną — z karą', async () => {
    await equip(guardCard, { weapons: [PLAIN] });
    const penalties = async () => {
      const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
      data(
        await emitAck(gm, 'attack:roll', {
          characterId: guardCard,
          attackerTokenId: guardId,
          targetTokenId: vexId,
          request: { weaponRowId: PLAIN.id },
        }),
        'attack:roll',
      );
      const roll = (await card).message.roll;
      return (roll?.breakdown ?? []).filter((row) => row.kind === CPRED_OBSCUREMENT_KIND);
    };
    expect(await penalties()).toEqual([]);
    await emitAck(gm, 'vision:mode', { characterId: guardCard, mode: 'normal' });
    expect((await penalties()).map((row) => row.value)).toEqual([-4]);
  });
});
