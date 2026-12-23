import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import type {
  AnimalBubblePush,
  AnimalBuyResult,
  BotActionTraceBroadcast,
  CampaignSummary,
  CharacterView,
  ChatMessageBroadcast,
  ChatMessageView,
  CombatView,
  CpredCharacterData,
  SceneView,
  SocketAck,
  TokenMoveBroadcast,
  TokenView,
} from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { forgetStrangerCooldown, forgetStrangers } from './realtime/animal-alert.js';
import { forgetIdle } from './realtime/animal-idle.js';
import { forgetRoaming } from './realtime/animal-roam.js';
import { dogForSale } from './test-animals.js';
import { joinUrl } from './test-join.js';

/**
 * Etap 83e na żywych gniazdach: pies poza walką — za panem, obcy, węch, rozkazy
 * wykonywane od razu. Atrapa gatewaya i skrypt kości jak w `animal-brain.test.ts`;
 * klatka marszu psa trwa tu 5 ms zamiast 100.
 */

const TEST_DB = `./.test-${randomBytes(6).toString('hex')}.db`;
const GM_PASSWORD = 'test-haslo';
const DICE = join(mkdtempSync(join(tmpdir(), 'vtt-dog-dice-')), 'dice.txt');
/** Spokój psa w ms (88c); pusty plik — bez inicjatywy. */
const IDLE = join(mkdtempSync(join(tmpdir(), 'vtt-dog-idle-')), 'idle.txt');
writeFileSync(IDLE, '');
/** Własny katalog: Bijatyka, na której stoją Kły i pięści (próbka z repo jej nie ma). */
const PRIVATE_DIR = mkdtempSync(join(tmpdir(), 'vtt-dog-data-'));
mkdirSync(join(PRIVATE_DIR, 'cpred', 'compendium'), { recursive: true });
writeFileSync(
  join(PRIVATE_DIR, 'cpred', 'compendium', 'brawling.json'),
  JSON.stringify({
    source: 'test',
    weaponTypes: [
      {
        id: 'weapon-type.brawling',
        name: 'Bijatyka',
        skillId: 'brawling',
        melee: true,
        damage: '2k6',
        magazine: null,
        rof: 2,
        hands: 1,
        concealable: false,
      },
    ],
    entries: [
      {
        id: 'weapon.brawling',
        category: 'weapon',
        name: 'Bijatyka',
        weaponTypeId: 'weapon-type.brawling',
        quality: 'standard',
        cost: 0,
      },
    ],
  }),
);
/** Krótkie odliczanie na „Wstrzymaj” — dość długie, żeby test zdążył kliknąć. */
const DELAY_MS = 250;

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
  dataPrivateDir: PRIVATE_DIR,
  aiGatewayUrl: 'http://gateway.test',
  aiGatewayApiKey: 'test-key',
  aiHealthIntervalMs: 5000,
  aiRequestTimeoutMs: 5000,
  animalTurnDelayMs: DELAY_MS,
  animalFrameMs: 5,
  animalIdleScript: IDLE,
};

type ChatBody = {
  messages: { role: string; content: string }[];
  json_schema: { properties: Record<string, { enum: string[] }> } | null;
};

const gateway = {
  up: true,
  answers: [] as string[],
  bodies: [] as ChatBody[],
};

const answer = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ action: 'stay', target: 'none', sound: 'none', body: 'none', ...over });

const aiFetch: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!gateway.up) throw new TypeError('fetch failed');
  if (url.endsWith('/health')) {
    return Response.json({
      status: 'ok',
      llama: 'ready',
      model: 'test',
      context_size: 32768,
      queue_length: 0,
      busy: false,
      managed: true,
      restarts: 0,
      last_error: null,
      gpu: null,
    });
  }
  if (url.endsWith('/tokenize')) return Response.json({ count: 10, context_size: 32768 });
  if (!url.endsWith('/chat')) return new Response('not found', { status: 404 });
  gateway.bodies.push(JSON.parse(String(init?.body ?? '{}')) as ChatBody);
  const text = gateway.answers.shift() ?? answer();
  const sse =
    `event: start\ndata: {"reasoning":false}\n\n` +
    `event: delta\ndata: ${JSON.stringify({ text })}\n\n` +
    `event: done\ndata: {"usage":{"prompt_tokens":9,"completion_tokens":9,"generation_ms":9}}\n\n`;
  return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
};

let built: BuiltApp;
let baseUrl: string;
let gm: ClientSocket;
let player: ClientSocket;
let playerCookie: string;
let playerId: string;
let sceneId: string;
let heroId: string;
let heroToken: string;
let dogId: string;
let dogToken: string;
let gangerToken: string;
let gangerCard: string;
let lenaToken: string;
const sockets: ClientSocket[] = [];
const messages: ChatMessageView[] = [];
const traces: BotActionTraceBroadcast[] = [];

const cookieOf = (header: string | string[] | undefined): string =>
  (Array.isArray(header) ? header[0] : header)!.split(';')[0]!;

function connect(cookie: string): Promise<ClientSocket> {
  const socket = ioClient(baseUrl, { extraHeaders: { cookie }, reconnection: false });
  sockets.push(socket);
  return new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error('state:sync timeout')), 5000);
    socket.once('connect_error', fail);
    socket.once('state:sync', () => {
      clearTimeout(timer);
      done(socket);
    });
  });
}

function emitAck<T = undefined>(
  socket: ClientSocket,
  event: string,
  payload?: unknown,
): Promise<SocketAck<T>> {
  return new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error(`${event} ack timeout`)), 8000);
    const ack = (response: SocketAck<T>) => {
      clearTimeout(timer);
      done(response);
    };
    if (payload === undefined) socket.emit(event, ack);
    else socket.emit(event, payload, ack);
  });
}

async function ok<T = undefined>(
  socket: ClientSocket,
  event: string,
  payload?: unknown,
): Promise<T> {
  const ack = await emitAck<T>(socket, event, payload);
  if (!ack.ok) throw new Error(`${event} failed: ${ack.error}`);
  return ack.data as T;
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

// Pies chodzi w prawdziwym czasie, a `until` czeka do 6 s — domyślne 5 s na test
// kończyło się pod obciążeniem wcześniej niż ono.
vi.setConfig({ testTimeout: 20_000 });

async function until<T>(
  what: string,
  check: () => T | undefined | false | Promise<T | undefined | false>,
  ms = 6000,
): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value !== undefined && value !== false) return value;
    if (Date.now() > deadline) throw new Error(`not met in time: ${what}`);
    await sleep(20);
  }
}

const dice = (...faces: number[]) => writeFileSync(DICE, faces.join(' '));

async function creatureOf() {
  const row = await built.prisma.character.findUniqueOrThrow({ where: { id: dogId } });
  return (JSON.parse(row.data) as CpredCharacterData).creature!;
}

const combatRow = () =>
  built.prisma.combat.findUnique({ where: { sceneId }, include: { combatants: true } });

/** Ustawia figury i zaczyna walkę: kolejność inicjatywy jak na liście. */
async function fight(order: string[], at: Record<string, [number, number]> = {}): Promise<void> {
  const spots: Record<string, [number, number]> = {
    [heroToken]: [500, 500],
    [dogToken]: [600, 500],
    [gangerToken]: [700, 500],
    [lenaToken]: [500, 700],
    ...at,
  };
  for (const [id, [x, y]] of Object.entries(spots)) {
    await built.prisma.token.update({ where: { id }, data: { x, y, statuses: '[]' } });
  }
  const started = await ok<CombatView>(gm, 'combat:start', { sceneId, tokenIds: order });
  for (const row of started.combatants) {
    await ok(gm, 'combat:set-initiative', {
      combatantId: row.id,
      initiative: 30 - order.indexOf(row.tokenId!),
    });
  }
  await ok(gm, 'combat:next');
}

const setCreature = async (patch: Record<string, unknown>) => {
  const row = await built.prisma.character.findUniqueOrThrow({ where: { id: dogId } });
  const sheet = JSON.parse(row.data) as CpredCharacterData;
  const { orderCheck: _check, ...creature } = sheet.creature!;
  await built.prisma.character.update({
    where: { id: dogId },
    data: {
      data: JSON.stringify({ ...sheet, hpCurrent: 25, creature: { ...creature, ...patch } }),
    },
  });
};

/** Karta ataku psa z bieżącego testu. */
const bite = () => messages.find((row) => row.roll?.attack?.label.includes('Kły'));
/** Najdalszy krok psa w prawo, jaki widział stół w tym teście. */
let dogSteps: number[] = [];
const lastDogStep = () => dogSteps.at(-1) ?? 0;
/** Pan drgnie w miejscu — „ktoś się ruszył”, po którym pies się rozgląda. */
const nudge = async () => {
  const hero = await built.prisma.token.findUniqueOrThrow({ where: { id: heroToken } });
  await ok(gm, 'token:move', {
    tokenId: heroToken,
    x: hero.x,
    y: hero.y,
    final: true,
    dragged: true,
  });
};
/** Mija 30 s, ale pies pamięta, kogo już poznał. */
const resetCooldown = () => forgetStrangerCooldown();

/** Pole figury w bazie. */
const at = async (tokenId: string): Promise<[number, number]> => {
  const row = await built.prisma.token.findUniqueOrThrow({ where: { id: tokenId } });
  return [row.x, row.y];
};
const squaresApart = (a: [number, number], b: [number, number]) =>
  Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) / 100;
const place = (id: string, x: number, y: number, over: Record<string, unknown> = {}) =>
  built.prisma.token.update({
    where: { id },
    data: { x, y, statuses: '[]', sneak: null, hidden: false, sightings: '{}', ...over },
  });

beforeAll(async () => {
  process.env.VTT_DICE_SCRIPT = DICE;
  dice();
  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: config.databaseUrl },
    stdio: 'pipe',
  });
  built = await buildApp(config, { logger: false, aiFetch });
  await built.app.listen({ port: 0, host: '127.0.0.1' });
  const address = built.app.server.address();
  if (address === null || typeof address === 'string') throw new Error('no server address');
  baseUrl = `http://127.0.0.1:${address.port}`;
  const login = await built.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { login: 'MG', password: GM_PASSWORD },
  });
  const gmCookie = cookieOf(login.headers['set-cookie']);
  const campaign = await built.app.inject({
    method: 'POST',
    url: '/api/campaigns',
    headers: { cookie: gmCookie },
    payload: { name: 'Psi patrol' },
  });
  const campaignId = (campaign.json() as CampaignSummary).id;
  const join = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, campaignId, 'Kord'),
  });
  playerCookie = cookieOf(join.headers['set-cookie']);
  playerId = (join.json() as { user: { id: string } }).user.id;

  gm = await connect(gmCookie);
  await ok(gm, 'session:start', { campaignId });
  player = await connect(playerCookie);
  gm.on('chat:message', (b: ChatMessageBroadcast) => messages.push(b.message));
  gm.on('chat:update', (b: ChatMessageBroadcast) => {
    const index = messages.findIndex((row) => row.id === b.message.id);
    if (index >= 0) messages[index] = b.message;
  });
  gm.on('bot:action-trace', (trace: BotActionTraceBroadcast) => traces.push(trace));
  gm.on('token:move', (move: TokenMoveBroadcast) => {
    if (move.tokenId === dogToken) dogSteps.push(move.x);
  });

  sceneId = (await ok<SceneView>(gm, 'scene:create', { name: 'Zaułek' })).id;
  await ok(gm, 'scene:visibility', { sceneId, visibility: 'open' });
  await ok(gm, 'scene:activate', { sceneId });
  await ok(gm, 'scene:update', { sceneId, patch: { playerMove: 'explore' } });

  const hero = await ok<CharacterView>(gm, 'character:create', {
    name: 'Iskra',
    ownerId: playerId,
  });
  heroId = hero.id;
  await ok(gm, 'character:update', {
    characterId: heroId,
    patch: {
      data: {
        stats: { ...(hero.data as CpredCharacterData).stats, int: 6 },
        skills: { 'animal-handling': 4, brawling: 4 },
      },
    },
  });
  await ok(gm, 'economy:adjust', { characterId: heroId, balance: 25_000 });
  const token = (body: Record<string, unknown>) =>
    ok<TokenView>(gm, 'token:create', { sceneId, x: 100, y: 100, ...body });
  heroToken = (await token({ name: 'Iskra', characterId: heroId, ownerId: playerId })).id;
  const ganger = await ok<CharacterView>(gm, 'character:create', { name: 'Ganger' });
  gangerCard = ganger.id;
  gangerToken = (await token({ name: 'Ganger', characterId: ganger.id })).id;
  lenaToken = (await token({ name: 'Lena', ownerId: playerId })).id;
  await ok(gm, 'shop:tier', { tier: 4 });
  const bought = await ok<AnimalBuyResult>(player, 'animal:buy', {
    characterId: heroId,
    ...(await dogForSale(built, campaignId)),
    expectPrice: 10_000,
    name: 'Reks',
  });
  dogId = bought.characterId;
  dogToken = bought.tokenId!;
  await ok(gm, 'ai:refresh');
}, 60_000);

beforeEach(async () => {
  writeFileSync(IDLE, '');
  forgetIdle();
  gateway.up = true;
  gateway.answers = [];
  gateway.bodies = [];
  dice();
  await ok(gm, 'ai:refresh');
  if (await combatRow()) await ok(gm, 'combat:end', { sceneId });
  // Psa trzyma „Ręcznie”, aż stół stoi — inaczej reagowałby na układanie figur.
  await setCreature({ mode: 'manual', order: null, quiet: false });
  await forgetRoaming();
  await place(heroToken, 500, 500);
  await place(dogToken, 600, 500, { facing: null });
  await place(lenaToken, 500, 700);
  // Ganger poza zasięgiem wzroku i nosa, póki test go nie postawi.
  await place(gangerToken, 3000, 2400, {
    characterId: gangerCard,
    spotDv: null,
    disposition: null,
    statuses: '["unconscious"]',
  });
  await sleep(60);
  await forgetRoaming();
  forgetStrangers();
  await setCreature({ mode: 'auto', order: null, quiet: false });
  messages.length = 0;
  traces.length = 0;
  dogSteps = [];
});

afterAll(async () => {
  delete process.env.VTT_DICE_SCRIPT;
  for (const socket of sockets) socket.disconnect();
  await built.app.close();
  try {
    unlinkSync(TEST_DB);
  } catch {
    // best effort — Windows may still hold the file
  }
});

/** Marsz gracza jak w kliencie: trasa, klatki i lądowanie. */
async function march(
  tokenId: string,
  route: [number, number][],
  options: { frames?: number; land?: boolean } = {},
): Promise<void> {
  const points = route.map(([x, y]) => ({ x, y }));
  const [fromX, fromY] = await at(tokenId);
  await ok(player, 'token:walk', { tokenId, route: points });
  const legs = [{ x: fromX, y: fromY }, ...points];
  for (let leg = 1; leg < legs.length; leg += 1) {
    const a = legs[leg - 1]!;
    const b = legs[leg]!;
    const frames = options.frames ?? 4;
    for (let i = 1; i <= frames; i += 1) {
      const k = i / frames;
      player.emit('token:move', {
        tokenId,
        x: a.x + (b.x - a.x) * k,
        y: a.y + (b.y - a.y) * k,
        final: false,
      });
      await sleep(10);
    }
  }
  if (options.land === false) return;
  const last = points.at(-1)!;
  await ok(player, 'token:move', { tokenId, ...last, final: true, path: points });
}

const beside = (tokenId: string, other: string) =>
  until(`${tokenId} beside ${other}`, async () => {
    const distance = squaresApart(await at(tokenId), await at(other));
    return distance > 0 && distance <= 1;
  });
/** Dość długo, żeby pies ruszył, gdyby miał ruszyć. */
const settle = () => sleep(350);
const lines = () => messages.filter((row) => row.kind === 'animal');
const scentNotes = () =>
  messages.filter((row) => row.action?.actionName === 'Węch — ukryta figura w pobliżu');

describe('za panem', () => {
  it('rusza, zanim pan dojdzie, i staje obok — klatkami, nie skokiem', async () => {
    const order: string[] = [];
    const listen = (move: TokenMoveBroadcast) => {
      if (move.tokenId === dogToken && !move.final) order.push('dog-step');
      if (move.tokenId === heroToken && move.final) order.push('hero-lands');
    };
    gm.on('token:move', listen);
    await march(heroToken, [[1500, 500]], { frames: 40 });
    await beside(dogToken, heroToken);
    gm.off('token:move', listen);
    expect(order.indexOf('dog-step')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('dog-step')).toBeLessThan(order.indexOf('hero-lands'));
    expect(order.filter((row) => row === 'dog-step').length).toBeGreaterThan(5);
    // Chodzi kod, nie model.
    expect(gateway.bodies).toHaveLength(0);
  });

  it('„Zostań” i „Pilnuj” trzymają go w miejscu, „Do nogi” przywołuje od razu', async () => {
    for (const command of ['stay', 'guard']) {
      await place(dogToken, 600, 500);
      await place(heroToken, 500, 500);
      await ok(player, 'animal:command', { characterId: dogId, command });
      await march(heroToken, [[1000, 500]]);
      await settle();
      expect(await at(dogToken)).toEqual([600, 500]);
    }
    await ok(player, 'animal:command', { characterId: dogId, command: 'heel' });
    await beside(dogToken, heroToken);
  });

  it('„Ręcznie”, „Ruch graczy: Stop” i pies zatrzymany przez MG — stoi', async () => {
    await ok(player, 'animal:mode', { characterId: dogId, mode: 'manual' });
    await march(heroToken, [[1000, 500]]);
    await settle();
    expect(await at(dogToken)).toEqual([600, 500]);

    await setCreature({ mode: 'auto', order: null, quiet: false });
    await ok(gm, 'scene:update', { sceneId, patch: { playerMove: 'stop' } });
    await ok(gm, 'token:move', { tokenId: heroToken, x: 1200, y: 500, final: true, dragged: true });
    await settle();
    expect(await at(dogToken)).toEqual([600, 500]);
    await ok(gm, 'scene:update', { sceneId, patch: { playerMove: 'explore' } });

    const bot = await built.prisma.botProfile.findFirstOrThrow({ where: { characterId: dogId } });
    await ok(gm, 'bot:update', { botId: bot.id, patch: { active: false } });
    await march(heroToken, [[1000, 500]]);
    await settle();
    expect(await at(dogToken)).toEqual([600, 500]);
    await ok(gm, 'bot:update', { botId: bot.id, patch: { active: true } });
  });

  it('skradającego się pana nie goni, a dobiega, gdy ten skończy', async () => {
    await place(heroToken, 500, 500, {
      sneak: JSON.stringify({ dv: 30, modifier: 0, tried: [] }),
    });
    await march(heroToken, [[1100, 500]]);
    await settle();
    expect(await at(dogToken)).toEqual([600, 500]);
    await ok(player, 'sneak:stop', { tokenId: heroToken });
    await beside(dogToken, heroToken);
  });

  it('omija strefę, którą pan widzi', async () => {
    await built.prisma.defenseZone.create({
      data: {
        sceneId,
        entryId: 'net-defense.test',
        name: 'Podłoga',
        x: 800,
        y: 300,
        width: 100,
        height: 500,
        hidden: false,
      },
    });
    const walked: [number, number][] = [];
    const listen = (move: TokenMoveBroadcast) => {
      if (move.tokenId === dogToken) walked.push([move.x, move.y]);
    };
    gm.on('token:move', listen);
    await place(heroToken, 1000, 500);
    await ok(player, 'animal:command', { characterId: dogId, command: 'heel' });
    await beside(dogToken, heroToken);
    gm.off('token:move', listen);
    await built.prisma.defenseZone.deleteMany({});
    const centres = walked.map(([x, y]) => [x + 50, y + 50] as const);
    expect(centres.some(([x, y]) => x > 800 && x < 900 && y > 300 && y < 800)).toBe(false);
  });

  it('gracz, który ruszy psem ręką, wygrywa', async () => {
    await place(heroToken, 2500, 500);
    await ok(player, 'animal:command', { characterId: dogId, command: 'heel' });
    await until('dog on its way', () => lastDogStep() > 650);
    const start = await at(dogToken);
    await ok(player, 'token:walk', {
      tokenId: dogToken,
      route: [{ x: start[0], y: start[1] + 100 }],
    });
    await ok(player, 'token:move', {
      tokenId: dogToken,
      x: start[0],
      y: start[1] + 100,
      final: true,
    });
    await settle();
    expect(await at(dogToken)).toEqual([start[0], start[1] + 100]);
  });
});

describe('obcy', () => {
  it('Neutralnego ocenia model — raz na figurę', async () => {
    gateway.answers = [answer({ action: 'approach', target: 'f1', sound: 'bark', body: 'wag' })];
    await place(gangerToken, 900, 500);
    await nudge();
    await until('bark', () => lines().length > 0);
    expect(gateway.bodies).toHaveLength(1);
    expect(gateway.bodies[0]!.messages[1]!.content).toContain('f1: Ganger, nieznajomy');
    expect(gateway.bodies[0]!.json_schema!.properties.action!.enum).not.toContain('bite');
    expect(lines()[0]).toMatchObject({ animal: { sound: 'bark', body: 'wag' } });
    await beside(dogToken, gangerToken);
    expect(traces[0]).toMatchObject({ decision: 'approach', outcome: 'executed' });
    // Po chwili wraca do nogi, a drugi raz tej figury nie zgłasza.
    await beside(dogToken, heroToken);
    resetCooldown();
    await nudge();
    await settle();
    expect(gateway.bodies).toHaveLength(1);
  });

  it('dwóch nowych naraz to jedna reakcja, a następny czeka 30 s', async () => {
    await place(gangerToken, 1000, 500);
    await nudge();
    await until('answer', () => gateway.bodies.length === 1);
    const late = (
      await ok<TokenView>(gm, 'token:create', { sceneId, x: 1000, y: 800, name: 'Spóźniony' })
    ).id;
    await nudge();
    await settle();
    expect(gateway.bodies).toHaveLength(1);
    resetCooldown();
    await nudge();
    await until('second answer', () => gateway.bodies.length === 2);
    expect(gateway.bodies[1]!.messages[1]!.content).toContain('Spóźniony');
    expect(gateway.bodies[1]!.messages[1]!.content).not.toContain('Ganger');
    await ok(gm, 'token:delete', { tokenId: late });
  });

  it('na Wroga warczy od razu, bez modelu, i czeka na decyzję MG', async () => {
    await built.prisma.token.update({
      where: { id: gangerToken },
      data: { x: 1000, y: 500, disposition: 'hostile', statuses: '[]' },
    });
    await nudge();
    await until('growl', () => lines().length > 0);
    expect(lines()[0]!.animal!.sound).toBe('growl');
    expect((await combatRow())?.round).toBe(0);
    expect(gateway.bodies).toHaveLength(0);
    await settle();
    expect(await at(dogToken)).toEqual([600, 500]);
  });

  it('Przyjaznego wita ogonem, a za ścianą nikogo nie widzi', async () => {
    await built.prisma.wall.create({
      data: { sceneId, kind: 'wall', x1: 800, y1: 0, x2: 800, y2: 3000 },
    });
    await ok(gm, 'scene:visibility', { sceneId, visibility: 'dynamic' });
    await built.prisma.token.update({
      where: { id: gangerToken },
      data: { x: 1000, y: 500, disposition: 'friendly', statuses: '[]' },
    });
    await nudge();
    await settle();
    expect(lines()).toHaveLength(0);
    await built.prisma.wall.deleteMany({});
    await ok(gm, 'scene:visibility', { sceneId, visibility: 'open' });
    await nudge();
    await until('wag', () => lines().length > 0);
    expect(lines()[0]).toMatchObject({ animal: { sound: 'none', body: 'wag' } });
    expect(gateway.bodies).toHaveLength(0);
  });

  it('milczy, póki pan się skrada; bez modelu działa odruchem', async () => {
    gateway.up = false;
    await ok(gm, 'ai:refresh');
    await place(heroToken, 500, 500, {
      sneak: JSON.stringify({ dv: 30, modifier: 0, tried: [] }),
    });
    await place(gangerToken, 1000, 500);
    await nudge();
    await settle();
    expect(lines()).toHaveLength(0);
    await ok(player, 'sneak:stop', { tokenId: heroToken });
    await until('bark', () => lines().length > 0);
    expect(lines()[0]!.animal!.sound).toBe('bark');
    expect((await until('trace', () => traces[0])).reason).toContain('odruch');
  });
});

describe('węch', () => {
  /** PT 15 od MG: pies (INT 2 + Percepcja 6 + węch 2) potrzebuje 6 na kości. */
  const hide = (x: number, y: number) =>
    built.prisma.token.update({
      where: { id: gangerToken },
      data: { x, y, hidden: true, characterId: null, spotDv: 15, sightings: '{}' },
    });

  it('wyczuwa ukrytego: obraca się i warczy, ale nikogo nie odsłania', async () => {
    await hide(800, 500);
    const seen: string[] = [];
    player.on('hidden:spotted', () => seen.push('spotted'));
    player.on('tokens:sync', (list: { tokens: TokenView[] }) =>
      seen.push(...list.tokens.map((row) => row.id)),
    );
    await built.prisma.token.update({ where: { id: dogToken }, data: { facing: 180 } });
    dice(6);
    await nudge();
    await until('growl', () => lines().length > 0);
    expect(lines()[0]!.animal).toMatchObject({ sound: 'growl_low' });
    expect(scentNotes()).toHaveLength(1);
    expect(scentNotes()[0]!.action!.note).toContain('wynik 16 vs PT od MG 15 — wyczuwa: Ganger');
    const ganger = await built.prisma.token.findUniqueOrThrow({ where: { id: gangerToken } });
    expect(ganger.hidden).toBe(true);
    expect((JSON.parse(ganger.sightings) as { users: string[] }).users).toEqual([]);
    const dog = await built.prisma.token.findUniqueOrThrow({ where: { id: dogToken } });
    expect(dog.facing).not.toBe(180);
    // Ta sama kryjówka nie daje drugiego rzutu.
    await nudge();
    await settle();
    expect(scentNotes()).toHaveLength(1);
    expect(seen).not.toContain(gangerToken);
    expect(seen).not.toContain('spotted');
    player.off('hidden:spotted');
    player.off('tokens:sync');
  });

  it('prowadzony ręką też węszy, a zwykłej Percepcji nie rzuca', async () => {
    await setCreature({ mode: 'manual', order: null, quiet: false });
    await hide(1300, 500);
    dice(2);
    await march(dogToken, [[1100, 500]]);
    await until('note', () => scentNotes().length > 0);
    expect(scentNotes()[0]!.action!.note).toContain('nie wyczuwa');
    expect(lines()).toHaveLength(0);
    expect(
      messages.some((row) => row.action?.actionName === 'Percepcja — ukryta figura w pobliżu'),
    ).toBe(false);
  });

  it('ściana bez przejścia zatrzymuje zapach, a dalej niż 6 m nic nie czuć', async () => {
    await built.prisma.wall.create({
      data: { sceneId, kind: 'wall', x1: 800, y1: 0, x2: 800, y2: 3000 },
    });
    await hide(800, 500);
    await nudge();
    await settle();
    await built.prisma.wall.deleteMany({});
    await hide(1000, 500);
    await nudge();
    await settle();
    expect(scentNotes()).toHaveLength(0);
  });

  it('„Szukaj” daje jedną dodatkową próbę i wraca do pana', async () => {
    await hide(800, 500);
    dice(1, 1, 2);
    await nudge();
    await until('first try', () => scentNotes().length === 1);
    dice(9);
    await ok(player, 'animal:command', { characterId: dogId, command: 'search' });
    await until('growl', () => lines().some((row) => row.animal!.sound === 'growl_low'));
    expect(scentNotes()).toHaveLength(2);
    await until('order done', async () => (await creatureOf()).order === null);
    await ok(player, 'animal:command', { characterId: dogId, command: 'search' });
    await until('order done again', async () => (await creatureOf()).order === null);
    await beside(dogToken, heroToken);
    expect(scentNotes()).toHaveLength(2);
  });

  it('działa też w walce', async () => {
    await fight([heroToken, dogToken]);
    await hide(800, 500);
    dice(6);
    await nudge();
    await until('growl', () => lines().length > 0);
    expect(scentNotes()).toHaveLength(1);
  });
});

describe('„Bierz go!” poza walką', () => {
  it('dobiega, gryzie i zakłada starcie; rozkaz zostaje na walkę', async () => {
    await place(gangerToken, 1400, 500);
    dice(9, 4, 4);
    await ok(player, 'animal:command', {
      characterId: dogId,
      command: 'attack',
      targetTokenId: gangerToken,
    });
    const attack = await until('bite', bite);
    expect(attack.roll!.attack).toMatchObject({ autoDamage: true });
    expect(squaresApart(await at(dogToken), await at(gangerToken))).toBeLessThanOrEqual(1);
    const combat = await until('encounter', async () => (await combatRow()) ?? undefined);
    expect(combat.round).toBe(0);
    expect((await creatureOf()).order).toMatchObject({ kind: 'attack', targetId: gangerToken });
  });

  // Poczekalnia Kliniki weterynaryjnej (zgłoszenie MG z 12.12): cel siedzi na
  // kanapie, przed nią stolik. Pole najbliższe w linii prostej leży 4 m od celu,
  // a to, z którego kły sięgają, jest za stolikiem. Za oparciem kanapy też by
  // sięgnął, i o włos bliżej, ale stałby tam w ścianie.
  it('obchodzi meble i gryzie tego, kto siedzi na kanapie', async () => {
    await built.prisma.cover.createMany({
      data: [
        { sceneId, name: 'Kanapa', x: 910, y: 1630, width: 360, height: 135 },
        { sceneId, name: 'Stolik', x: 995, y: 1815, width: 200, height: 105 },
      ].map((row) => ({ ...row, typeId: 'generic', hpMax: 20, hpCurrent: 20 })),
    });
    await built.prisma.wall.create({
      data: { sceneId, kind: 'wall', x1: 850, y1: 1520, x2: 1530, y2: 1520 },
    });
    try {
      await place(heroToken, 500, 2000);
      await place(dogToken, 600, 2000);
      await place(gangerToken, 1100, 1640);
      dice(9, 4, 4);
      await ok(player, 'animal:command', {
        characterId: dogId,
        command: 'attack',
        targetTokenId: gangerToken,
      });
      const attack = await until('bite', bite);
      expect(attack.roll!.attack).toMatchObject({ autoDamage: true });
      expect(await at(dogToken)).toEqual([1200, 1800]);
    } finally {
      await built.prisma.cover.deleteMany({});
      await built.prisma.wall.deleteMany({});
    }
  });

  it('cel tuż obok, ale za ścianą: obchodzi ją, zamiast gryźć mur', async () => {
    await built.prisma.wall.create({
      data: { sceneId, kind: 'wall', x1: 700, y1: 400, x2: 700, y2: 700 },
    });
    try {
      await place(gangerToken, 700, 500);
      dice(9, 4, 4);
      await ok(player, 'animal:command', {
        characterId: dogId,
        command: 'attack',
        targetTokenId: gangerToken,
      });
      await until('bite', bite);
      expect(traces.some((trace) => trace.outcome === 'refused')).toBe(false);
      expect(await at(dogToken)).not.toEqual([600, 500]);
    } finally {
      await built.prisma.wall.deleteMany({});
    }
  });

  it('do zamurowanego nie dojdzie: nie gryzie, a powód zna MG', async () => {
    await built.prisma.wall.createMany({
      data: [
        { x1: 1000, y1: 400, x2: 1300, y2: 400 },
        { x1: 1300, y1: 400, x2: 1300, y2: 700 },
        { x1: 1300, y1: 700, x2: 1000, y2: 700 },
        { x1: 1000, y1: 700, x2: 1000, y2: 400 },
      ].map((row) => ({ sceneId, kind: 'barrier', ...row })),
    });
    try {
      await place(gangerToken, 1100, 500);
      await ok(player, 'animal:command', {
        characterId: dogId,
        command: 'attack',
        targetTokenId: gangerToken,
      });
      const refused = await until('trace', () =>
        traces.find((trace) => trace.outcome === 'refused'),
      );
      expect(refused.refusal).toBe('Nie może do niego dojść.');
      expect(bite()).toBeUndefined();
    } finally {
      await built.prisma.wall.deleteMany({});
    }
  });

  it('bez wskazania nie tyka Neutralnego', async () => {
    await place(gangerToken, 900, 500);
    await ok(player, 'animal:command', { characterId: dogId, command: 'attack' });
    await until('trace', () => traces.some((trace) => trace.outcome === 'refused'));
    expect(bite()).toBeUndefined();
    expect(await combatRow()).toBeNull();
  });
});

describe('inicjatywa w spokoju (88c)', () => {
  const bubbles: AnimalBubblePush[] = [];
  const hear = (push: AnimalBubblePush) => bubbles.push(push);
  beforeEach(() => {
    bubbles.length = 0;
    player.on('animal:bubble', hear);
  });
  afterEach(() => {
    player.off('animal:bubble', hear);
    writeFileSync(IDLE, '');
  });
  const idleAnswer = (over: Record<string, unknown> = {}) =>
    JSON.stringify({ act: 'yawn', target: 'none', sound: 'none', ...over });
  const idleBodies = () =>
    gateway.bodies.filter((body) => body.json_schema?.properties.act !== undefined);

  it('po spokoju pies sam robi gest: model wybiera, stół widzi tylko dymek', async () => {
    await ok(player, 'animal:command', { characterId: dogId, command: 'stay' });
    await settle();
    const chatBefore = lines().length;
    gateway.answers = [idleAnswer({ sound: 'whine' })];
    writeFileSync(IDLE, '100');
    const bubble = await until('bubble', () => bubbles[0]);
    expect(bubble.tokenId).toBe(dogToken);
    expect(bubble.sound).toBe('whine');
    expect(bubble.text).toMatch(/ziewa/);
    // „Zostań” trzyma w miejscu: w menu same gesty.
    expect(idleBodies()[0]!.json_schema!.properties.act!.enum).toEqual([
      'yawn',
      'scratch',
      'stretch',
      'shake',
      'roll',
    ]);
    // Bez wiersza czatu — dymek i ślad dla MG.
    expect(lines()).toHaveLength(chatBefore);
    const trace = await until('trace', () => traces.find((row) => row.decision === 'yawn'));
    expect(trace.optionLabel).toBe('Ziewa');
    expect(trace.reason).toMatch(/^Spokój od \d+ min$/);
    expect(await at(dogToken)).toEqual([600, 500]);
  });

  it('obwąchuje skrzynię, którą wybrał model: idzie do niej, dymek dopiero na miejscu', async () => {
    const crate = await ok<{ tokenId: string }>(gm, 'container:create', {
      sceneId,
      x: 900,
      y: 500,
      preset: 'chest',
    });
    try {
      await settle();
      gateway.answers = [idleAnswer({ act: 'explore', target: 'p1' })];
      writeFileSync(IDLE, '100');
      const bubble = await until('bubble', () => bubbles[0], 8000);
      expect(bubble.text).toMatch(/skrzyni/);
      // Nazwa skrzyni idzie do modelu, do dymka nie.
      expect(idleBodies()[0]!.messages.at(-1)!.content).toMatch(/p1: skrzynia „Skrzynia”/);
      expect(squaresApart(await at(dogToken), [900, 500])).toBeLessThanOrEqual(1);
    } finally {
      writeFileSync(IDLE, '');
      await forgetRoaming();
      await built.prisma.token.delete({ where: { id: crate.tokenId } });
    }
  });

  it('bez modelu gra odruch i nie powtarza ostatniej czynności; powód zna MG', async () => {
    await ok(player, 'animal:command', { characterId: dogId, command: 'stay' });
    await settle();
    gateway.up = false;
    await ok(gm, 'ai:refresh');
    writeFileSync(IDLE, '100');
    await until('two bubbles', () => bubbles.length >= 2 && bubbles, 8000);
    writeFileSync(IDLE, '');
    const acts = traces
      .filter((row) => row.reason?.startsWith('Spokój'))
      .map((row) => row.decision);
    expect(acts.length).toBeGreaterThanOrEqual(2);
    expect(acts[1]).not.toBe(acts[0]);
    expect(traces.find((row) => row.reason?.startsWith('Spokój'))!.reason).toMatch(/odruch/);
    expect(idleBodies()).toHaveLength(0);
  });

  it('lękliwy podchodzi do swoich, a do obcego nie: Lena w menu, Ganger nie', async () => {
    await setCreature({ mode: 'auto', order: null, quiet: false, temperament: 'fearful' });
    try {
      await place(gangerToken, 800, 700, { characterId: gangerCard });
      await place(lenaToken, 500, 900);
      await settle();
      gateway.answers = [idleAnswer({ act: 'visit', target: 'f1' })];
      writeFileSync(IDLE, '100');
      const bubble = await until('bubble', () => bubbles[0], 8000);
      expect(bubble.text).toMatch(/podchodzi|przywitać/);
      const body = idleBodies()[0]!;
      expect(
        body.json_schema!.properties.target!.enum.filter((key) => key.startsWith('f')),
      ).toEqual(['f1']);
      expect(body.messages.at(-1)!.content).toMatch(/f1: Lena, swój/);
      expect(body.messages.at(-1)!.content).not.toMatch(/Ganger/);
      await beside(dogToken, lenaToken);
    } finally {
      writeFileSync(IDLE, '');
      await forgetRoaming();
      await setCreature({ temperament: 'alert' });
    }
  });

  it('przy Wrogu obok nie ma spokoju', async () => {
    await ok(player, 'animal:command', { characterId: dogId, command: 'stay' });
    await place(gangerToken, 700, 500, { characterId: gangerCard, disposition: 'hostile' });
    await settle();
    writeFileSync(IDLE, '100');
    await sleep(900);
    expect(bubbles).toHaveLength(0);
    expect(idleBodies()).toHaveLength(0);
  });

  it('w walce i „Przed walką” nie ma spokoju', async () => {
    await ok(gm, 'combat:start', { sceneId, tokenIds: [heroToken, dogToken] });
    writeFileSync(IDLE, '100');
    await sleep(900);
    expect(bubbles).toHaveLength(0);
  });
});
