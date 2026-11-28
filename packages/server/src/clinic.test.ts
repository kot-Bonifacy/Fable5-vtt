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
  ClinicOfferResult,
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
 * Płatne leczenie u lekarza-NPC-a (etap 66h2, s. 225).
 *
 * Gracz przy figurze lekarki z włączonym `medicalService`: oferta liczy się
 * z kart (PT z ran pacjenta, gałąź z Umiejętności lekarki), cena idzie
 * z najwyższego PT zaznaczonych zabiegów, zapłata schodzi przed Testem i nie
 * wraca przy porażce, brak gotówki to odmowa. Testy rzuca serwer z karty
 * lekarki (kości z `VTT_DICE_SCRIPT`), nocleg to dzień odpoczynku.
 */

const TEST_DB = `./.test-${randomBytes(6).toString('hex')}.db`;
const GM_PASSWORD = 'test-haslo';
const PX_PER_M = 50;
const DICE = join(mkdtempSync(join(tmpdir(), 'vtt-clinic-dice-')), 'dice.txt');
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
    const timer = setTimeout(() => reject(new Error(`${event} ack timeout`)), 5000);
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

/** Zbiera wiersze czatu, które przyszły na gniazdo, póki `stop` nie zostanie wywołane. */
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
    payload: { name: 'Łapa i Chrom' },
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

describe('płatne leczenie u lekarki-NPC-a (66h2)', () => {
  let gm: ClientSocket;
  let player: ClientSocket;
  let doctorId: string;
  let patientId: string;
  let doctorTokenId: string;
  let patientTokenId: string;

  const STATS = {
    int: 5,
    ref: 5,
    dex: 5,
    tech: 8,
    cool: 5,
    will: 6,
    luck: 5,
    move: 5,
    body: 6,
    emp: 5,
  };
  /** Ratownictwo PT 15 albo Chirurgia PT 13 — lekarka bierze Chirurgię (zapas +3). */
  const brokenRibs = {
    id: 'injury.body-zlamane-zebra',
    name: 'Złamane żebra',
    effect: 'Otrzymujesz status Poważnie Ranny.',
    quickFix: 'Ratownictwo medyczne PT 13',
    treatment: 'Ratownictwo medyczne PT 15 lub Chirurgia PT 13',
  };
  const severedArm = {
    id: 'injury.body-odcieta-reka',
    name: 'Odcięta ręka',
    effect: 'Ręka zostaje odseparowana od ciała.',
    quickFix: 'Nd.',
    treatment: 'Chirurgia PT 17',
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

  function offer(socket: ClientSocket = player): Promise<SocketAck<ClinicOfferResult>> {
    return emitAck<ClinicOfferResult>(socket, 'clinic:offer', {
      doctorTokenId,
      characterId: patientId,
    });
  }

  function treat(items: string[], expectTotal: number, night = false): Promise<SocketAck<unknown>> {
    return emitAck(player, 'clinic:treat', {
      doctorTokenId,
      characterId: patientId,
      items,
      night,
      expectTotal,
    });
  }

  it('stawia klinikę: Doktor Wróbel przyjmuje, Kowal ranny obok', async () => {
    const gmConn = createSocket(gmCookie);
    const playerConn = createSocket(playerCookie);
    gm = gmConn.socket;
    player = playerConn.socket;
    await Promise.all([gmConn.firstSync, playerConn.firstSync]);

    doctorId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Doktor Wróbel' }),
      'character:create',
    ).id;
    patientId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Kowal', ownerId: playerId }),
      'character:create',
    ).id;
    // TECH 8, Pierwsza pomoc 8, Ratownictwo 6, Chirurgia 4 pkt (poziom 8).
    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId: doctorId,
          patch: {
            data: {
              roleId: 'medtech',
              roleAbilityRank: 8,
              medicine: { surgery: 4 },
              stats: STATS,
              skills: { 'first-aid': 8, paramedic: 6 },
              medicalService: true,
            },
          },
        })
      ).ok,
    ).toBe(true);
    // BC 6 i SW 6 → 40 PW, obity do 15 (Poważnie Ranny, PT Ustabilizowania 13).
    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId: patientId,
          patch: {
            data: { stats: STATS, hpCurrent: 15, criticalInjuries: [brokenRibs, severedArm] },
          },
        })
      ).ok,
    ).toBe(true);
    await setEddies(patientId, 650);

    const sceneId = data(
      await emitAck<SceneView>(gm, 'scene:create', { name: 'Gabinet' }),
      'scene:create',
    ).id;
    await emitAck(gm, 'scene:visibility', { sceneId, visibility: 'open' });
    await emitAck(gm, 'scene:activate', { sceneId });
    doctorTokenId = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId,
        name: 'Doktor Wróbel',
        x: 0,
        y: 0,
        characterId: doctorId,
      }),
      'token:create',
    ).id;
    patientTokenId = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId,
        name: 'Kowal',
        x: 1 * PX_PER_M,
        y: 0,
        characterId: patientId,
        ownerId: playerId,
      }),
      'token:create',
    ).id;

    // Gracz widzi, że figura lekarki przyjmuje — i nic więcej z jej karty.
    const tokens = (await sync(player)).tokens;
    expect(tokens.find((row) => row.id === doctorTokenId)?.clinic).toBe(true);
    expect(tokens.find((row) => row.id === patientTokenId)?.clinic).toBe(false);
  });

  it('oferta: Ustabilizowanie z progu ran i każda Rana gałęzią, którą lekarka zna najlepiej', async () => {
    const result = data(await offer(), 'clinic:offer');
    expect(result).toMatchObject({
      doctorName: 'Doktor Wróbel',
      patientName: 'Kowal',
      nightPrice: 100,
      eddies: 650,
    });
    expect(result.items.map((item) => [item.id, item.skillName, item.dv])).toEqual([
      ['stabilize', 'Pierwsza pomoc', 13],
      [`injury:${brokenRibs.id}`, 'Chirurgia', 13],
      [`injury:${severedArm.id}`, 'Chirurgia', 17],
    ]);
    expect(result.skipped).toEqual([]);
  });

  it('odmawia: za daleko, inna suma niż w oknie, brak gotówki — pieniądze zostają', async () => {
    await emitAck(gm, 'token:move', {
      tokenId: patientTokenId,
      x: 9 * PX_PER_M,
      y: 0,
      final: true,
    });
    expect(await offer()).toMatchObject({ ok: false, error: 'CLINIC_OUT_OF_REACH' });
    await emitAck(gm, 'token:move', {
      tokenId: patientTokenId,
      x: 1 * PX_PER_M,
      y: 0,
      final: true,
    });

    expect(await treat(['stabilize'], 50)).toMatchObject({ ok: false, error: 'QUOTE_CHANGED' });
    // Całość to 1000 ed (Odcięta ręka PT 17), a Kowal ma 650.
    expect(
      await treat(['stabilize', `injury:${brokenRibs.id}`, `injury:${severedArm.id}`], 1000),
    ).toMatchObject({ ok: false, error: 'NOT_ENOUGH_EDDIES' });
    expect(await treat([], 0)).toMatchObject({ ok: false, error: 'NOTHING_SELECTED' });
    expect((await sheetOf(patientId)).eddies).toBe(650);
    expect((await sheetOf(doctorId)).eddies).toBe(0);
  });

  it('zapłata i zabiegi: płaci się za najwyższe PT, reszta w cenie; noc to dzień odpoczynku', async () => {
    // Ustabilizowanie: 5 → 8 + 8 + 5 = 21 > 13; żebra Chirurgią: 5 → 21 > 13.
    scriptDice([5, 5]);
    const chat = collectChat(player);
    const ack = await treat(['stabilize', `injury:${brokenRibs.id}`], 200, true);
    expect(ack).toMatchObject({ ok: true, data: { total: 200 } });
    await new Promise((done) => setTimeout(done, 300));
    chat.stop();

    const patient = await sheetOf(patientId);
    expect(patient.eddies).toBe(450);
    expect(patient.recovery.stabilized).toBe(true);
    expect(patient.criticalInjuries.map((row) => row.id)).toEqual([severedArm.id]);
    // Noc w klinice: +BC 6 PW po Ustabilizowaniu.
    expect(patient.hpCurrent).toBe(21);
    expect((await sheetOf(doctorId)).eddies).toBe(200);

    const bill = chat.messages.find((row) => row.kind === 'economy');
    expect(bill?.economy?.title).toBe('Leczenie — Doktor Wróbel');
    expect(bill?.economy?.lines.join('\n')).toContain('Złamane żebra — Chirurgia PT 13');
    const rolls = chat.messages.filter((row) => row.kind === 'roll');
    expect(rolls.map((row) => [row.roll?.actor, row.roll?.outcome?.label])).toEqual([
      ['Doktor Wróbel', 'Ustabilizowany'],
      ['Doktor Wróbel', 'Wyleczona'],
    ]);
    // Jedna propozycja zegara na wizytę — przy ostatnim Leczeniu.
    expect(rolls[0]!.roll?.clock).toBeUndefined();
    expect(rolls[1]!.roll?.clock?.minutes).toBe(240);
    const night = chat.messages.find((row) => row.kind === 'recovery');
    expect(night?.recovery).toMatchObject({ title: 'Noc w klinice', hp: 6, actor: 'Kowal' });
  });

  it('nieudana operacja nie zwraca pieniędzy i zostawia Ranę', async () => {
    await setEddies(patientId, 1000);
    // Naturalna 1 i Krytyczna Porażka −5: 16 + 1 − 5 = 12 ≤ 17.
    scriptDice([1, 5]);
    const ack = await treat([`injury:${severedArm.id}`], 1000);
    expect(ack).toMatchObject({ ok: true, data: { total: 1000 } });
    const patient = await sheetOf(patientId);
    expect(patient.eddies).toBe(0);
    expect(patient.criticalInjuries.map((row) => row.id)).toEqual([severedArm.id]);
    expect((await sheetOf(doctorId)).eddies).toBe(1200);
  });

  it('zamknięta klinika nie przyjmuje, a figura przestaje to ogłaszać', async () => {
    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId: doctorId,
          patch: { data: { medicalService: false } },
        })
      ).ok,
    ).toBe(true);
    expect(await offer()).toMatchObject({ ok: false, error: 'CLINIC_CLOSED' });
    const tokens = (await sync(player)).tokens;
    expect(tokens.find((row) => row.id === doctorTokenId)?.clinic).toBe(false);
  });
});
