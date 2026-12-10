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
  CombatJoinedBroadcast,
  CombatView,
  CpredCharacterData,
  SceneView,
  SocketAck,
  StateSyncPayload,
  TokenView,
} from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';
import { holdFiredWeapon } from './test-hands.js';

/**
 * Atak poza walką zakłada starcie (etap 82, decyzja MG z 10.12.2026), na
 * prawdziwych gniazdach.
 *
 * Plan (kratka 100 px = 2 m, bez ścian, jasno): Vex (gracz) na (100, 100),
 * Mama Rdza (statystka, postawa „samo” = Neutralna) na (500, 100), Trup
 * (Martwy) na (100, 500). Starcie liczy się tylko na aktywnej scenie trwającej
 * sesji — w testach dymnych sesja trwa od założenia kampanii.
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
let playerCookie: string;
let playerId: string;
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

function waitFor<T>(socket: ClientSocket, event: string, ms = 3000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} timeout`)), ms);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

function emitAck<T = undefined>(
  socket: ClientSocket,
  event: string,
  payload?: unknown,
): Promise<SocketAck<T>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} ack timeout`)), 3000);
    const ack = (response: SocketAck<T>) => {
      clearTimeout(timer);
      resolve(response);
    };
    if (payload === undefined) socket.emit(event, ack);
    else socket.emit(event, payload, ack);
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
    payload: { name: 'Kampania strzelaniny' },
  });
  const campaignId = (campaignRes.json() as CampaignSummary).id;

  const joinRes = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, campaignId, 'Vex'),
  });
  playerCookie = cookieOf(joinRes.headers['set-cookie']);
  playerId = (joinRes.json() as { user: { id: string } }).user.id;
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

describe('atak poza walką zakłada starcie (etap 82)', () => {
  let gm: ClientSocket;
  let vex: ClientSocket;
  let sceneId: string;
  let characterId: string;
  let vexTokenId: string;
  let mamaTokenId: string;
  let corpseTokenId: string;

  async function stateOf(socket: ClientSocket): Promise<StateSyncPayload> {
    const sync = waitFor<StateSyncPayload>(socket, 'state:sync');
    await emitAck(socket, 'state:request');
    return sync;
  }

  async function combatOf(socket: ClientSocket): Promise<CombatView | null> {
    return (await stateOf(socket)).combat;
  }

  async function dispositionOf(tokenId: string): Promise<string | null | undefined> {
    return (await stateOf(gm)).tokens.find((token) => token.id === tokenId)?.disposition;
  }

  async function shoot(socket: ClientSocket, targetTokenId: string) {
    const payload = {
      characterId,
      targetTokenId,
      attackerTokenId: vexTokenId,
      request: { weaponRowId: 'w-pistol', mode: 'single' },
    };
    await holdFiredWeapon(built, payload);
    return emitAck<{ messageId: number }>(socket, 'attack:roll', payload);
  }

  it('zakłada stół: aktywna scena, Vex z pistoletem, Mama Rdza i Trup', async () => {
    const gmConn = createSocket(gmCookie);
    const vexConn = createSocket(playerCookie);
    gm = gmConn.socket;
    vex = vexConn.socket;
    await Promise.all([gmConn.firstSync, vexConn.firstSync]);

    sceneId = data(await emitAck<SceneView>(gm, 'scene:create', { name: 'Kryjówka' }), 'scene').id;
    await emitAck(gm, 'scene:update', {
      sceneId,
      patch: { width: 2000, height: 2000, grid: { sizePx: 100 }, metersPerSquare: 2 },
    });
    const activated = waitFor(vex, 'scene:activate');
    await emitAck(gm, 'scene:activate', { sceneId });
    await activated;

    const card = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Vex', ownerId: playerId }),
      'character:create',
    );
    characterId = card.id;
    await emitAck(gm, 'character:update', {
      characterId,
      patch: {
        data: {
          stats: { ...(card.data as CpredCharacterData).stats, ref: 6, body: 6 },
          skills: { handgun: 5 },
          weapons: [
            {
              id: 'w-pistol',
              name: 'Zgrzyt 9',
              notes: '',
              compendiumId: 'weapon.zgrzyt-9',
              damage: '2k6',
              ammoCurrent: 10,
              ammoMax: 10,
              ammoType: '',
              rof: '2',
            },
          ],
        },
      },
    });
    const create = async (name: string, at: { x: number; y: number }, character?: string) =>
      data(
        await emitAck<TokenView>(gm, 'token:create', {
          sceneId,
          name,
          ...at,
          ...(character ? { characterId: character } : {}),
        }),
        `token:create ${name}`,
      ).id;
    vexTokenId = await create('Vex', { x: 100, y: 100 }, characterId);
    mamaTokenId = await create('Mama Rdza', { x: 500, y: 100 });
    corpseTokenId = await create('Trup', { x: 100, y: 500 });
    expect(
      (await emitAck(gm, 'token:update', { tokenId: corpseTokenId, patch: { statuses: ['dead'] } }))
        .ok,
    ).toBe(true);
    // Neutralna Mama Rdza na widoku nie zaczyna walki sama.
    expect(await combatOf(gm)).toBeNull();
    expect(await dispositionOf(mamaTokenId)).toBeNull();
  });

  it('strzał w trupa walki nie zaczyna', async () => {
    const ack = await shoot(vex, corpseTokenId);
    expect(ack.ok).toBe(true);
    expect(await combatOf(gm)).toBeNull();
  });

  it('strzał gracza w Neutralną zakłada starcie „Przed walką”, a ona staje się Wrogiem', async () => {
    const ack = await shoot(vex, mamaTokenId);
    expect(ack.ok).toBe(true);
    const combat = await combatOf(gm);
    expect(combat?.round).toBe(0);
    expect(combat?.sighting).toEqual({
      spotterIds: [],
      foeIds: [],
      attacks: [{ attackerId: vexTokenId, targetIds: [mamaTokenId] }],
    });
    expect(combat?.combatants.map((row) => row.tokenId).sort()).toEqual(
      [vexTokenId, mamaTokenId].sort(),
    );
    expect(await dispositionOf(mamaTokenId)).toBe('hostile');
    // Gracz wie, że trwa „Przed walką”, ale nie, kto co zaczął.
    expect(await combatOf(vex)).not.toHaveProperty('sighting');
  });

  it('drużyna stoi: drugi strzał przed decyzją MG odmawia', async () => {
    expect(await shoot(vex, mamaTokenId)).toEqual({ ok: false, error: 'COMBAT_PENDING' });
  });

  it('„Odwołaj” kończy starcie i uspokaja zaatakowaną', async () => {
    expect((await emitAck(gm, 'combat:end')).ok).toBe(true);
    expect(await combatOf(gm)).toBeNull();
    expect(await dispositionOf(mamaTokenId)).toBe('neutral');
  });

  it('w trwającej walce zaatakowany spoza kolejki dołącza z inicjatywą od serwera', async () => {
    data(await emitAck<CombatView>(gm, 'combat:start', { tokenIds: [vexTokenId] }), 'start');
    expect((await emitAck(gm, 'combat:next')).ok).toBe(true);
    const joined = waitFor<CombatJoinedBroadcast>(gm, 'combat:joined');
    // MG rzuca za Vexa — poza kolejnością tury, bo to ręka MG.
    expect((await shoot(gm, mamaTokenId)).ok).toBe(true);
    expect(await joined).toEqual({ sceneId, tokenIds: [mamaTokenId] });
    const row = (await combatOf(gm))?.combatants.find((c) => c.tokenId === mamaTokenId);
    expect(row?.initiative).toEqual(expect.any(Number));
    expect((await emitAck(gm, 'combat:end')).ok).toBe(true);
  });

  it('scena nieaktywna — atak niczego nie zakłada', async () => {
    const other = data(await emitAck<SceneView>(gm, 'scene:create', { name: 'Zaplecze' }), 'scene');
    const place = async (name: string, x: number, character?: string) =>
      data(
        await emitAck<TokenView>(gm, 'token:create', {
          sceneId: other.id,
          name,
          x,
          y: 100,
          ...(character ? { characterId: character } : {}),
        }),
        `token:create ${name}`,
      ).id;
    const shooter = await place('Vex', 100, characterId);
    const guard = await place('Ochroniarz', 500);
    const payload = {
      characterId,
      targetTokenId: guard,
      attackerTokenId: shooter,
      request: { weaponRowId: 'w-pistol', mode: 'single' },
    };
    await holdFiredWeapon(built, payload);
    const ack = await emitAck<{ messageId: number }>(gm, 'attack:roll', payload);
    expect(ack.ok).toBe(true);
    expect(await built.prisma.combat.findUnique({ where: { sceneId: other.id } })).toBeNull();
    const row = await built.prisma.token.findUnique({ where: { id: guard } });
    expect(row?.disposition).toBeNull();
  });
});
