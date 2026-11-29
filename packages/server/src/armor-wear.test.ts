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
  CombatantView,
  CpredCharacterData,
  SceneView,
  SocketAck,
  StateSyncPayload,
  TokenView,
} from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';

/**
 * Zakładanie i zdejmowanie pancerza (zlecenie MG z 29.11.2026, `armorwear.ts`).
 *
 * Szew na żywych gniazdach: gest jedzie własnym zdarzeniem `armor:wear`, łata
 * karty `equipped` nie zmieni, poza walką jest darmowo, w walce każdy gest to
 * Akcja — więc zamiana pancerza to dwie tury — a na zajęte miejsce się nie
 * zakłada. Tarcza płaci „Przygotuj/upuść tarczę".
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
    const timer = setTimeout(() => reject(new Error(`${event} ack timeout`)), 5000);
    const ack = (response: SocketAck<T>) => {
      clearTimeout(timer);
      resolve(response);
    };
    if (payload === undefined) socket.emit(event, ack);
    else socket.emit(event, payload, ack);
  });
}

/** Unwraps an ack that must have succeeded. */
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
    payload: { name: 'Kampania pancerza' },
  });
  const campaignId = (campaignRes.json() as CampaignSummary).id;

  // Etap 44b: linki są imienne — wystawia je `joinUrl` przy każdym wejściu.
  const invite = campaignId;

  const joinRes = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, invite, 'Kelsa'),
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

describe('armor:wear — pancerz w walce kosztuje Akcję', () => {
  let gm: ClientSocket;
  let player: ClientSocket;
  let sceneId: string;
  let characterId: string;
  let tokenId: string;
  let mookTokenId: string;

  function rowOf(view: CombatView, id: string): CombatantView {
    const row = view.combatants.find((c) => c.tokenId === id);
    if (!row) throw new Error('combatant missing from tracker');
    return row;
  }

  async function sync(): Promise<StateSyncPayload> {
    const next = waitFor<StateSyncPayload>(gm, 'state:sync');
    await emitAck(gm, 'state:request');
    return next;
  }

  async function sheet(): Promise<CpredCharacterData> {
    const character = (await sync()).characters.find((c) => c.id === characterId);
    if (!character) throw new Error('character missing from sync');
    return character.data as CpredCharacterData;
  }

  async function worn(): Promise<Record<string, boolean>> {
    return Object.fromEntries((await sheet()).armor.map((row) => [row.id, row.equipped !== false]));
  }

  async function actionUsed(): Promise<number | undefined> {
    const combat = (await sync()).combat as CombatView | null;
    if (!combat) throw new Error('no combat in sync');
    return rowOf(combat, tokenId).turn?.resources.find((r) => r.id === 'action')?.used;
  }

  function wear(armorRowId: string, mode: 'wear' | 'remove') {
    return emitAck(player, 'armor:wear', { characterId, armorRowId, mode });
  }

  it('stawia stół: kurtka na sobie, kamizelka, hełm i tarcza w plecaku', async () => {
    const gmConn = createSocket(gmCookie);
    const playerConn = createSocket(playerCookie);
    gm = gmConn.socket;
    player = playerConn.socket;
    await Promise.all([gmConn.firstSync, playerConn.firstSync]);

    characterId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Kelsa', ownerId: playerId }),
      'character:create',
    ).id;
    const piece = (id: string, name: string, location: string, equipped: boolean) => ({
      id,
      name,
      notes: '',
      sp: 11,
      spCurrent: 11,
      location,
      ...(equipped ? {} : { equipped: false }),
    });
    const setup = await emitAck(gm, 'character:update', {
      characterId,
      patch: {
        data: {
          armor: [
            piece('a1', 'Kurtka', 'body', true),
            piece('a2', 'Kamizelka', 'body', false),
            piece('a3', 'Hełm', 'head', false),
            piece('s1', 'Tarcza', 'shield', false),
          ],
        },
      },
    });
    expect(setup.ok).toBe(true);

    sceneId = data(
      await emitAck<SceneView>(gm, 'scene:create', { name: 'Zaułek' }),
      'scene:create',
    ).id;
    await emitAck(gm, 'scene:visibility', { sceneId, visibility: 'open' });
    const activated = waitFor(player, 'scene:activate');
    await emitAck(gm, 'scene:activate', { sceneId });
    await activated;

    tokenId = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId,
        name: 'Kelsa',
        x: 0,
        y: 0,
        ownerId: playerId,
        characterId,
      }),
      'token:create',
    ).id;
    mookTokenId = data(
      await emitAck<TokenView>(gm, 'token:create', { sceneId, name: 'Zbir', x: 200, y: 0 }),
      'token:create',
    ).id;
  });

  it('poza walką gest jest darmowy, a na zajęte miejsce wolno założyć słabszą', async () => {
    expect((await wear('a3', 'wear')).ok).toBe(true);
    expect((await wear('a2', 'wear')).ok).toBe(true);
    expect(await worn()).toMatchObject({ a1: true, a2: true, a3: true });
    expect((await wear('a2', 'remove')).ok).toBe(true);
    expect((await wear('a3', 'remove')).ok).toBe(true);
    expect(await worn()).toMatchObject({ a1: true, a2: false, a3: false });
  });

  it('łata karty nie zmieni, co postać ma na sobie — także u MG', async () => {
    const armor = (await sheet()).armor.map((row) =>
      row.id === 'a1' ? { ...row, equipped: false } : row,
    );
    for (const socket of [player, gm]) {
      const patched = await emitAck(socket, 'character:update', {
        characterId,
        patch: { data: { armor } },
      });
      expect(patched).toMatchObject({ ok: false, error: 'ARMOR_WEAR_VIA_EVENT' });
    }
    expect((await worn()).a1).toBe(true);
  });

  it('w walce zamiana to dwie Akcje: zdjęcie w jednej turze, założenie w następnej', async () => {
    const combat = data(
      await emitAck<CombatView>(gm, 'combat:start', { sceneId, tokenIds: [tokenId, mookTokenId] }),
      'combat:start',
    );
    await emitAck(gm, 'combat:set-initiative', {
      combatantId: rowOf(combat, tokenId).id,
      initiative: 20,
    });
    await emitAck(gm, 'combat:set-initiative', {
      combatantId: rowOf(combat, mookTokenId).id,
      initiative: 10,
    });
    const round1 = data(await emitAck<CombatView>(gm, 'combat:next', {}), 'combat:next');
    expect(round1.activeCombatantId).toBe(rowOf(round1, tokenId).id);

    // Kurtka siedzi na korpusie — kamizelki na nią w walce się nie wciągnie.
    expect(await wear('a2', 'wear')).toMatchObject({ ok: false, error: 'ARMOR_SLOT_TAKEN' });
    expect(await actionUsed()).toBe(0);

    expect((await wear('a1', 'remove')).ok).toBe(true);
    expect(await actionUsed()).toBe(1);
    // Omyłkowy gest nic nie kosztuje.
    expect((await wear('a1', 'remove')).ok).toBe(true);

    // Akcja tej tury poszła na zdjęcie — założenie musi poczekać.
    expect(await wear('a2', 'wear')).toMatchObject({ ok: false, error: 'NO_ACTION_LEFT' });
    expect(await worn()).toMatchObject({ a1: false, a2: false });

    await emitAck(gm, 'combat:next', {});
    const round2 = data(await emitAck<CombatView>(gm, 'combat:next', {}), 'combat:next');
    expect(round2.round).toBe(2);
    expect(round2.activeCombatantId).toBe(rowOf(round2, tokenId).id);
    expect((await wear('a2', 'wear')).ok).toBe(true);
    expect(await actionUsed()).toBe(1);
    expect(await worn()).toMatchObject({ a1: false, a2: true });
  });

  it('tarcza płaci Akcję „Przygotuj/upuść tarczę” w obie strony', async () => {
    const row = rowOf((await sync()).combat as CombatView, tokenId);
    await emitAck(gm, 'combat:reset-turn', { combatantId: row.id });
    expect((await wear('s1', 'wear')).ok).toBe(true);
    expect(await actionUsed()).toBe(1);
    expect(await wear('s1', 'remove')).toMatchObject({ ok: false, error: 'NO_ACTION_LEFT' });
    expect((await worn()).s1).toBe(true);

    await emitAck(gm, 'combat:reset-turn', { combatantId: row.id });
    expect((await wear('s1', 'remove')).ok).toBe(true);
    expect(await actionUsed()).toBe(1);
    expect((await worn()).s1).toBe(false);
  });
});
