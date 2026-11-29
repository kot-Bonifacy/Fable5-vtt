import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import type {
  CharacterView,
  ChatMessageBroadcast,
  ChatMessageView,
  CpredCharacterData,
  RepairShopOfferResult,
  SceneView,
  SocketAck,
  StateSyncPayload,
  TokenView,
  VehicleView,
} from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';

/**
 * Płatna naprawa u technika-NPC-a (29.11, decyzje MG).
 *
 * Gracz przy figurze technika z włączonym `repairService`: oferta liczy się
 * z karty i aut klienta (pancerz — połowa ceny, auto — cena warsztatu),
 * zapłata schodzi z góry, Testy rzuca serwer z karty technika (kości
 * z `VTT_DICE_SCRIPT`) i poprawia do skutku, a po pięciu porażkach oddaje
 * pieniądze za tę rzecz.
 */

const TEST_DB = `./.test-${randomBytes(6).toString('hex')}.db`;
const GM_PASSWORD = 'test-haslo';
const PX_PER_M = 50;
const DICE = join(mkdtempSync(join(tmpdir(), 'vtt-repairshop-dice-')), 'dice.txt');
const previousDiceScript = process.env.VTT_DICE_SCRIPT;
function scriptDice(faces: number[]): void {
  writeFileSync(DICE, faces.join(' '));
}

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
  const firstSync = new Promise<StateSyncPayload>((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error('state:sync timeout')), 4000);
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    socket.once('state:sync', (payload: StateSyncPayload) => {
      clearTimeout(timer);
      resolvePromise(payload);
    });
  });
  return { socket, firstSync };
}

function emitAck<T = undefined>(
  socket: ClientSocket,
  event: string,
  payload?: unknown,
): Promise<SocketAck<T>> {
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} ack timeout`)), 8000);
    const ack = (response: SocketAck<T>) => {
      clearTimeout(timer);
      resolvePromise(response);
    };
    if (payload === undefined) socket.emit(event, ack);
    else socket.emit(event, payload, ack);
  });
}

function data<T>(ack: SocketAck<T>, what: string): T {
  if (!ack.ok || ack.data === undefined) throw new Error(`${what} failed: ${JSON.stringify(ack)}`);
  return ack.data;
}

function waitFor<T>(socket: ClientSocket, event: string, ms = 4000): Promise<T> {
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} timeout`)), ms);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolvePromise(payload);
    });
  });
}

function collectChat(socket: ClientSocket): { messages: ChatMessageView[]; stop: () => void } {
  const messages: ChatMessageView[] = [];
  const listener = (payload: ChatMessageBroadcast) => messages.push(payload.message);
  socket.on('chat:message', listener);
  return { messages, stop: () => socket.off('chat:message', listener) };
}

beforeAll(async () => {
  process.env.VTT_DICE_SCRIPT = DICE;
  scriptDice([]);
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
    payload: { name: 'Klucz i Chrom' },
  });
  const join = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, (campaignRes.json() as { id: string }).id, 'Marek'),
  });
  playerCookie = cookieOf(join.headers['set-cookie']);
  playerId = (join.json() as { user: { id: string } }).user.id;
}, 60_000);

afterAll(async () => {
  if (previousDiceScript === undefined) delete process.env.VTT_DICE_SCRIPT;
  else process.env.VTT_DICE_SCRIPT = previousDiceScript;
  for (const socket of openSockets) socket.disconnect();
  await built.app.close();
  try {
    unlinkSync(TEST_DB);
  } catch {
    // best effort — Windows may still hold the file
  }
});

describe('płatna naprawa u technika-NPC-a (29.11)', () => {
  let gm: ClientSocket;
  let player: ClientSocket;
  let techId: string;
  let clientId: string;
  let techTokenId: string;
  let carId: string;

  const STATS = {
    int: 5,
    ref: 5,
    dex: 5,
    tech: 9,
    cool: 5,
    will: 6,
    luck: 5,
    move: 5,
    body: 6,
    emp: 5,
  };
  const jacket = {
    id: 'a1',
    name: 'Kurtka z łatami',
    notes: '',
    sp: 11,
    spCurrent: 4,
    location: 'body',
  };

  async function sync(socket: ClientSocket): Promise<StateSyncPayload> {
    const next = waitFor<StateSyncPayload>(socket, 'state:sync');
    await emitAck(socket, 'state:request');
    return next;
  }

  async function sheetOf(id: string): Promise<CpredCharacterData> {
    const character = (await sync(gm)).characters.find((row) => row.id === id);
    if (!character) throw new Error('character missing from sync');
    return character.data as CpredCharacterData;
  }

  async function setEddies(characterId: string, balance: number): Promise<void> {
    expect((await emitAck(gm, 'economy:adjust', { characterId, balance })).ok).toBe(true);
  }

  function offer(): Promise<SocketAck<RepairShopOfferResult>> {
    return emitAck<RepairShopOfferResult>(player, 'repairshop:offer', {
      techTokenId,
      characterId: clientId,
    });
  }

  function repair(items: string[], expectTotal: number): Promise<SocketAck<unknown>> {
    return emitAck(player, 'repairshop:repair', {
      techTokenId,
      characterId: clientId,
      items,
      expectTotal,
    });
  }

  async function damageJacket(): Promise<void> {
    const ack = await emitAck(gm, 'character:update', {
      characterId: clientId,
      patch: { data: { armor: [jacket] } },
    });
    expect(ack.ok).toBe(true);
  }

  it('stawia warsztat: Piotrówna przyjmuje, Kowal ze startą kurtką i obitym autem obok', async () => {
    const gmConn = createSocket(gmCookie);
    const playerConn = createSocket(playerCookie);
    gm = gmConn.socket;
    player = playerConn.socket;
    await Promise.all([gmConn.firstSync, playerConn.firstSync]);

    techId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Piotrówna' }),
      'character:create',
    ).id;
    clientId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Kowal', ownerId: playerId }),
      'character:create',
    ).id;
    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId: techId,
          patch: { data: { stats: STATS, repairService: true } },
        })
      ).ok,
    ).toBe(true);
    await damageJacket();
    await setEddies(clientId, 5000);

    carId = data(
      await emitAck<VehicleView>(gm, 'vehicle:create', {
        catalogId: 'vehicle.sample-kompakt',
        ownerCharacterId: clientId,
      }),
      'vehicle:create',
    ).id;
    expect(
      await emitAck(gm, 'vehicle:update', { vehicleId: carId, patch: { system: { hp: 35 } } }),
    ).toMatchObject({ ok: true });

    const sceneId = data(
      await emitAck<SceneView>(gm, 'scene:create', { name: 'Warsztat' }),
      'scene:create',
    ).id;
    await emitAck(gm, 'scene:visibility', { sceneId, visibility: 'open' });
    await emitAck(gm, 'scene:activate', { sceneId });
    techTokenId = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId,
        name: 'Piotrówna',
        x: 0,
        y: 0,
        characterId: techId,
      }),
      'token:create',
    ).id;
    await emitAck<TokenView>(gm, 'token:create', {
      sceneId,
      name: 'Kowal',
      x: 1 * PX_PER_M,
      y: 0,
      characterId: clientId,
      ownerId: playerId,
    });

    const tokens = (await sync(player)).tokens;
    expect(tokens.find((row) => row.id === techTokenId)?.repairShop).toBe(true);
  });

  it('oferta: kurtka za połowę ceny z PT pasma, auto ceną warsztatu', async () => {
    const result = data(await offer(), 'repairshop:offer');
    expect(result.techName).toBe('Piotrówna');
    expect(result.eddies).toBe(5000);
    const [armor, car] = result.items;
    // Wiersz bez wpisu Kompendium: szczebel „Drogi” — PT 13, 6 godzin.
    expect(armor).toMatchObject({ id: 'armor:a1', state: 'OB 4/11', dv: 13, minutes: 360 });
    expect(armor!.price).toBeGreaterThan(0);
    // 10 brakujących PUK × 50 ed, lekkie uszkodzenia: PT 9, 3 godziny.
    expect(car).toMatchObject({ id: `vehicle:${carId}`, kind: 'vehicle', dv: 9, price: 500 });
  });

  it('odmowy przed pieniędzmi: zła suma, brak gotówki, puste zlecenie', async () => {
    const armorPrice = data(await offer(), 'repairshop:offer').items[0]!.price;
    expect(await repair(['armor:a1'], armorPrice + 1)).toMatchObject({
      ok: false,
      error: 'QUOTE_CHANGED',
    });
    expect(await repair([], 0)).toMatchObject({ ok: false, error: 'NOTHING_SELECTED' });
    await setEddies(clientId, 10);
    expect(await repair([`vehicle:${carId}`], 500)).toMatchObject({
      ok: false,
      error: 'NOT_ENOUGH_EDDIES',
    });
    await setEddies(clientId, 5000);
    expect((await sheetOf(techId)).eddies).toBe(0);
  });

  it('oblany Test to próba od nowa: druga naprawia kurtkę, a auto idzie za nią', async () => {
    const armorPrice = data(await offer(), 'repairshop:offer').items[0]!.price;
    // TECH 9 + 1k10: 2 → 11 ≤ 13 (porażka), 5 → 14 > 13; auto: 5 → 14 > 9.
    scriptDice([2, 5, 5]);
    const chat = collectChat(player);
    const ack = await repair(['armor:a1', `vehicle:${carId}`], armorPrice + 500);
    expect(ack).toMatchObject({ ok: true, data: { total: armorPrice + 500, refunded: 0 } });
    await new Promise((done) => setTimeout(done, 300));
    chat.stop();

    const client = await sheetOf(clientId);
    expect(client.armor[0]).toMatchObject({ sp: 11, spCurrent: 11 });
    expect(client.eddies).toBe(5000 - armorPrice - 500);
    expect((await sheetOf(techId)).eddies).toBe(armorPrice + 500);
    const car = (await sync(gm)).vehicles.find((row) => row.id === carId)!;
    expect((car.system as { hp: number }).hp).toBe(45);

    const rolls = chat.messages.filter((row) => row.kind === 'roll');
    expect(rolls.map((row) => [row.roll?.actor, row.roll?.outcome?.label])).toEqual([
      ['Piotrówna', 'Trzeba zacząć od nowa'],
      ['Piotrówna', 'Naprawione'],
      ['Piotrówna', 'Naprawione'],
    ]);
    // Każda karta niesie propozycję zegara: połowa czasu za porażkę, całość za sukces.
    expect(rolls.map((row) => row.roll?.clock?.minutes)).toEqual([180, 360, 180]);
    const bill = chat.messages.find((row) => row.kind === 'economy');
    expect(bill?.economy?.title).toBe('Naprawa — Piotrówna');
  });

  it('po pięciu porażkach technik się poddaje i oddaje pieniądze', async () => {
    await damageJacket();
    const armorPrice = data(await offer(), 'repairshop:offer').items[0]!.price;
    const before = (await sheetOf(clientId)).eddies;
    scriptDice([2, 2, 2, 2, 2]);
    const ack = await repair(['armor:a1'], armorPrice);
    expect(ack).toMatchObject({
      ok: true,
      data: { total: armorPrice, refunded: armorPrice, gaveUp: ['armor:a1'] },
    });
    const client = await sheetOf(clientId);
    expect(client.armor[0]!.spCurrent).toBe(4);
    expect(client.eddies).toBe(before);
  });

  it('po wyłączeniu usługi — figura nie przyjmuje i oferta odmawia', async () => {
    await emitAck(gm, 'character:update', {
      characterId: techId,
      patch: { data: { repairService: false } },
    });
    expect(await offer()).toMatchObject({ ok: false, error: 'REPAIR_SHOP_CLOSED' });
    const tokens = (await sync(player)).tokens;
    expect(tokens.find((row) => row.id === techTokenId)?.repairShop).toBe(false);
  });
});
