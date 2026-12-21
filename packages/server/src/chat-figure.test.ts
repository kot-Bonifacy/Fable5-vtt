import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import type {
  CampaignSummary,
  ChatMessageView,
  ChatMessageBroadcast,
  SocketAck,
  StateSyncPayload,
} from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';

/**
 * Etap 89: avatar figury na czacie. Obrazek dostaje ten, kto figurę widzi na
 * mapie, reszta sylwetkę — na żywo i w historii tak samo, a lista widzących
 * nie wychodzi z serwera.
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
let olaCookie: string;
let marekCookie: string;
let olaId: string;
let marekId: string;
let campaignId: string;
const openSockets: ClientSocket[] = [];

function cookieOf(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!raw) throw new Error('missing set-cookie header');
  return raw.split(';')[0]!;
}

async function listen(app: BuiltApp): Promise<string> {
  await app.app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.app.server.address();
  if (address === null || typeof address === 'string') throw new Error('no server address');
  return `http://127.0.0.1:${address.port}`;
}

/** Świeże gniazdo i jego pierwszy `state:sync` — tak klient dostaje historię. */
function connect(
  cookie: string,
  url = baseUrl,
  ms = 4000,
): Promise<{ socket: ClientSocket; sync: StateSyncPayload }> {
  const socket = ioClient(url, { extraHeaders: { cookie }, reconnection: false, timeout: ms });
  openSockets.push(socket);
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error('state:sync timeout'));
    }, ms);
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    socket.once('state:sync', (sync: StateSyncPayload) => {
      clearTimeout(timer);
      resolvePromise({ socket, sync });
    });
  });
}

function emitAck(socket: ClientSocket, event: string, payload: unknown): Promise<SocketAck> {
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} ack timeout`)), 3000);
    socket.emit(event, payload, (response: SocketAck) => {
      clearTimeout(timer);
      resolvePromise(response);
    });
  });
}

function nextEvent<T>(socket: ClientSocket, event: string, ms = 3000): Promise<T> {
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} timeout`)), ms);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolvePromise(payload);
    });
  });
}

beforeAll(async () => {
  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: config.databaseUrl },
    stdio: 'pipe',
  });
  built = await buildApp(config, { logger: false });
  baseUrl = await listen(built);

  const login = await built.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { login: 'MG', password: GM_PASSWORD },
  });
  gmCookie = cookieOf(login.headers['set-cookie']);
  const created = await built.app.inject({
    method: 'POST',
    url: '/api/campaigns',
    headers: { cookie: gmCookie },
    payload: { name: 'Avatary Night City' },
  });
  campaignId = (created.json() as CampaignSummary).id;

  const join = async (name: string) =>
    cookieOf(
      (await built.app.inject({ method: 'POST', url: await joinUrl(built, campaignId, name) }))
        .headers['set-cookie'],
    );
  olaCookie = await join('Ola');
  marekCookie = await join('Marek');
  const members = await built.prisma.campaignMember.findMany({
    where: { campaignId },
    include: { user: true },
  });
  olaId = members.find((member) => member.user.name === 'Ola')!.userId;
  marekId = members.find((member) => member.user.name === 'Marek')!.userId;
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

const IMG = '/public/portrety/zbir.webp';
const DOG = '/public/portrety/bot.webp';

describe('avatar figury na czacie (etap 89)', () => {
  let sceneId: string;
  let zbirId: string;
  let ola: ClientSocket;
  let marek: ClientSocket;
  let gm: ClientSocket;

  beforeAll(async () => {
    await built.prisma.campaign.update({
      where: { id: campaignId },
      data: { sessionStartedAt: new Date() },
    });
    await built.prisma.scene.updateMany({ where: { campaignId }, data: { active: false } });
    const scene = await built.prisma.scene.create({
      data: { campaignId, name: 'Zaułek', active: true, visibility: 'open' },
    });
    sceneId = scene.id;
    const iskra = await built.prisma.character.create({
      data: { campaignId, name: 'Iskra', ownerId: olaId, portraitUrl: '/public/iskra.webp' },
    });
    await built.prisma.token.create({
      data: { sceneId, name: 'Iskra', x: 100, y: 100, characterId: iskra.id, hidden: true },
    });
    zbirId = (
      await built.prisma.token.create({
        data: { sceneId, name: 'Zbir', x: 300, y: 100, imageUrl: IMG },
      })
    ).id;
    [ola, marek, gm] = (await Promise.all(
      [olaCookie, marekCookie, gmCookie].map(async (cookie) => (await connect(cookie)).socket),
    )) as [ClientSocket, ClientSocket, ClientSocket];
    await emitAck(gm, 'scene:view', { sceneId });
  });

  /** Ten sam wiersz trzema parami oczu: na żywo i po odświeżeniu strony. */
  async function said(from: ClientSocket, text: string) {
    const sockets = { ola, marek, gm };
    const live = Object.fromEntries(
      await Promise.all([
        ...Object.entries(sockets).map(async ([who, socket]) => {
          const push = await nextEvent<ChatMessageBroadcast>(socket, 'chat:message');
          return [who, push.message.figure] as const;
        }),
        emitAck(from, 'chat:send', { text }).then((ack) => {
          expect(ack).toMatchObject({ ok: true });
          return ['ack', undefined] as const;
        }),
      ]),
    );
    const cookies = { ola: olaCookie, marek: marekCookie, gm: gmCookie };
    for (const [who, cookie] of Object.entries(cookies)) {
      const { messages } = (await connect(cookie)).sync;
      expect(messages.at(-1)?.figure, `historia: ${who}`).toEqual(live[who]);
    }
    return live as Record<'ola' | 'marek' | 'gm', ChatMessageView['figure']>;
  }

  it('postać gracza: portret z karty dla całego stołu, MG od siebie bez avatara', async () => {
    const seen = await said(ola, 'Jestem.');
    const portrait = { imageUrl: '/public/iskra.webp', glyph: null };
    expect(seen).toMatchObject({ ola: portrait, marek: portrait, gm: portrait });
    expect((await said(gm, 'Zapada noc.')).ola).toBeUndefined();
  });

  it('widoczny NPC: obrazek figury u wszystkich', async () => {
    const seen = await said(gm, '/jako Zbir Stać!');
    const shown = { imageUrl: IMG, glyph: null };
    expect(seen).toMatchObject({ ola: shown, marek: shown, gm: shown });
  });

  it('ukryty NPC: sylwetka u gracza, obrazek u tego, kto go wypatrzył, i u MG', async () => {
    await built.prisma.token.update({
      where: { id: zbirId },
      data: { hidden: true, sightings: JSON.stringify({ users: [marekId], tried: [] }) },
    });
    const seen = await said(gm, '/jako Zbir Psst.');
    expect(seen.ola).toEqual({ imageUrl: null, glyph: null, concealed: true });
    expect(seen.marek).toEqual({ imageUrl: IMG, glyph: null });
    expect(seen.gm).toEqual({ imageUrl: IMG, glyph: null });

    // Wyjście z ukrycia nie odsłania starego wiersza.
    await built.prisma.token.update({ where: { id: zbirId }, data: { hidden: false } });
    const old = (await connect(olaCookie)).sync.messages.at(-1);
    expect(old?.figure).toEqual({ imageUrl: null, glyph: null, concealed: true });
  });

  it('bot z ukrytą figurą nie pokazuje portretu z profilu', async () => {
    const card = await built.prisma.character.create({ data: { campaignId, name: 'Cień' } });
    await built.prisma.botProfile.create({
      data: { campaignId, name: 'Cień', portraitUrl: DOG, characterId: card.id },
    });
    const token = await built.prisma.token.create({
      data: { sceneId, name: 'Cień', x: 500, y: 100, characterId: card.id, hidden: true },
    });
    await said(gm, '/jako Cień Nie widzisz mnie.');
    const last = async (cookie: string) => (await connect(cookie)).sync.messages.at(-1);
    expect((await last(olaCookie))?.portraitUrl).toBeNull();
    expect((await last(gmCookie))?.portraitUrl).toBe(DOG);

    // Bez figury na scenie bot rozmawia portretem, jak dotąd.
    await built.prisma.token.delete({ where: { id: token.id } });
    await said(gm, '/jako Cień Dzwonię.');
    expect((await last(olaCookie))?.portraitUrl).toBe(DOG);
  });
});
