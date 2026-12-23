import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import type {
  AnimalBuyResult,
  AnimalCommandResult,
  AnimalTurnState,
  BotActionTraceBroadcast,
  BotView,
  CampaignSummary,
  CharacterView,
  ChatMessageBroadcast,
  ChatMessageView,
  CombatView,
  CpredCharacterData,
  CreatureMemory,
  DamageLogEntry,
  SceneView,
  SocketAck,
  StateSyncPayload,
  TokenMoveBroadcast,
  TokenView,
} from '@vtt/shared';
import { parseBotData } from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { dogForSale } from './test-animals.js';
import { applyDamageToFigure, logDamage } from './realtime/damage.js';
import { forgetHeard, heardBy } from './realtime/animal-heard.js';
import { animalHearsNoise } from './realtime/animal-hooks.js';
import { animalNoiseSettled, forgetNoiseCooldown } from './realtime/animal-noise.js';
import { joinUrl } from './test-join.js';

/**
 * Etap 83d na żywych gniazdach: mózg psa w walce. Atrapa gatewaya odpowiada tym,
 * co skryptuje test — także tym, czego prawdziwa gramatyka by nie wypuściła
 * (cel spoza enumu, gryzienie bez rozkazu) — a kości bierze się ze skryptu, więc
 * Test rozkazu zdaje i oblewa na życzenie.
 */

const TEST_DB = `./.test-${randomBytes(6).toString('hex')}.db`;
const GM_PASSWORD = 'test-haslo';
const DICE = join(mkdtempSync(join(tmpdir(), 'vtt-dog-dice-')), 'dice.txt');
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
let lenaToken: string;
const sockets: ClientSocket[] = [];
const messages: ChatMessageView[] = [];
const traces: BotActionTraceBroadcast[] = [];
const gmTurns: AnimalTurnState[] = [];
const playerTurns: AnimalTurnState[] = [];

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

async function activeToken(): Promise<string | null> {
  const combat = await combatRow();
  return combat?.combatants.find((row) => row.id === combat.activeCombatantId)?.tokenId ?? null;
}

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

/**
 * Pies oddał turę **i** stół już o tym wie. Sama baza nie wystarcza: serwer stoi
 * w tym samym procesie i kończy turę jednym ciągiem, więc wiersz widać, zanim
 * gniazdo dostarczy ślad decyzji i karty.
 */
async function dogTurnOver(): Promise<void> {
  await until('next turn', async () => (await activeToken()) === heroToken);
  await until('turn over at the table', () => gmTurns.at(-1)?.phase === 'done');
}

/** Karta ataku psa z bieżącego testu. */
const bite = () => messages.find((row) => row.roll?.attack?.label.includes('Kły'));
const dogLine = () => messages.find((row) => row.kind === 'animal');
const openCall = () =>
  messages.findLast((row) => row.kind === 'check' && row.check && !row.check.cancelled);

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
  gm.on('animal:turn', (state: AnimalTurnState) => gmTurns.push(state));
  player.on('animal:turn', (state: AnimalTurnState) => playerTurns.push(state));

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
  gateway.up = true;
  gateway.answers = [];
  gateway.bodies = [];
  dice();
  await ok(gm, 'ai:refresh');
  if (await combatRow()) await ok(gm, 'combat:end', { sceneId });
  await setCreature({ mode: 'auto', order: null, quiet: false });
  await built.prisma.token.updateMany({ where: { sceneId }, data: { disposition: null } });
  forgetNoiseCooldown();
  forgetHeard();
  // Dług czasu: spóźnione karty poprzedniego testu nie mogą wejść do tego.
  await sleep(60);
  messages.length = 0;
  traces.length = 0;
  gmTurns.length = 0;
  playerTurns.length = 0;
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

describe('profil mózgu', () => {
  it('powstaje przy zakupie, widzi go MG, a edytor nie rusza tego, co jest z karty', async () => {
    const sync = new Promise<StateSyncPayload>((done) => gm.once('state:sync', done));
    await emitAck(gm, 'state:request');
    const bot = (await sync).bots.find((row) => row.characterId === dogId)!;
    expect(bot).toMatchObject({ name: 'Reks', active: true });
    expect(bot.data).toMatchObject({
      type: 'companion',
      controllerUserId: playerId,
      animal: { species: 'dog', temperament: 'alert' },
    });
    for (const [event, payload] of [
      ['bot:delete', { botId: bot.id }],
      ['bot:duplicate', { botId: bot.id }],
      ['bot:update', { botId: bot.id, patch: { name: 'Burek' } }],
      ['bot:update', { botId: bot.id, patch: { data: { autonomy: 'proposal' } } }],
    ] as const) {
      expect(await emitAck(gm, event, payload)).toEqual({ ok: false, error: 'ANIMAL_BOT_LOCKED' });
    }
    expect(await emitAck(gm, 'bot:say', { botId: bot.id, text: 'Dzień dobry' })).toEqual({
      ok: false,
      error: 'ANIMAL_NO_SPEECH',
    });
    const lessons = [
      { id: 'l1', text: 'Boi się huku.', source: 'gm', enabled: true, createdAt: 'x' },
    ];
    const taught = await ok<BotView>(gm, 'bot:update', {
      botId: bot.id,
      patch: { data: { lessons } },
    });
    expect(taught.data.lessons).toHaveLength(1);
    expect(taught.data.animal).toEqual({ species: 'dog', temperament: 'alert' });
  });

  it('tryb przełącza właściciel; „Ręcznie” nie przyjmuje rozkazów', async () => {
    await ok(player, 'animal:mode', { characterId: dogId, mode: 'manual' });
    expect((await creatureOf()).mode).toBe('manual');
    expect(
      await emitAck(player, 'animal:command', { characterId: dogId, command: 'heel' }),
    ).toEqual({ ok: false, error: 'ANIMAL_MANUAL' });
    expect(await emitAck(player, 'animal:mode', { characterId: heroId, mode: 'auto' })).toEqual({
      ok: false,
      error: 'NOT_AN_ANIMAL',
    });
    await ok(player, 'animal:mode', { characterId: dogId, mode: 'auto' });
    const brain = await built.prisma.botProfile.findFirstOrThrow({ where: { characterId: dogId } });
    expect(JSON.parse(brain.data)).toMatchObject({ autonomy: 'auto' });
  });
});

describe('rozkazy', () => {
  it('poza walką słucha od razu — z belki i z czatu, ale tylko swoich', async () => {
    expect(
      await ok<AnimalCommandResult>(player, 'animal:command', {
        characterId: dogId,
        command: 'stay',
      }),
    ).toEqual({ outcome: 'done' });
    expect((await creatureOf()).order).toEqual({ kind: 'stay', obeys: true });

    await ok(player, 'chat:send', { text: 'Reks, do nogi!' });
    await until('order from chat', async () => (await creatureOf()).order?.kind === 'heel');
    // Wiersz z imieniem, który nie jest rozkazem, niczego nie zmienia i nikogo nie woła.
    await ok(player, 'chat:send', { text: 'Reks to dobry pies.' });
    await sleep(80);
    expect((await creatureOf()).order?.kind).toBe('heel');
    expect(gateway.bodies).toHaveLength(0);
  });

  it('na stado psa nie poszczujesz, a nieznana figura odmawia jak brak', async () => {
    for (const [targetTokenId, error] of [
      [lenaToken, 'ANIMAL_BAD_TARGET'],
      [dogToken, 'TOKEN_NOT_FOUND'],
      ['nie-ma', 'TOKEN_NOT_FOUND'],
    ]) {
      expect(
        await emitAck(player, 'animal:command', {
          characterId: dogId,
          command: 'attack',
          targetTokenId,
        }),
      ).toEqual({ ok: false, error });
    }
  });

  it('w walce wzywa właściciela do Testu PT 13; jeden Test na rundę', async () => {
    await fight([heroToken, dogToken, gangerToken]);
    expect(
      await ok<AnimalCommandResult>(player, 'animal:command', {
        characterId: dogId,
        command: 'attack',
        targetTokenId: gangerToken,
      }),
    ).toEqual({ outcome: 'test' });
    const first = await until('check call', openCall);
    expect(first.check).toMatchObject({
      characterId: heroId,
      ownerId: playerId,
      dv: 13,
      prompt: 'Reks: Bierz go → Ganger',
    });
    // Do rzutu pies działa według poprzedniego rozkazu — czyli żadnego.
    expect((await creatureOf()).order).toBeNull();

    // Nowy rozkaz przed rzutem zastępuje wezwanie, a nie dokłada drugiego.
    await ok(player, 'chat:send', { text: 'Reks, zostań!' });
    const second = await until('second call', () => {
      const call = openCall();
      return call && call.id !== first.id ? call : undefined;
    });
    expect(messages.find((row) => row.id === first.id)?.check?.cancelled).toBeDefined();

    dice(3); // 3 + INT 6 + 4 = 13 — remis to porażka.
    await ok(player, 'character:roll', { characterId: heroId, callMessageId: second.id });
    expect((await creatureOf()).order).toEqual({ kind: 'stay', obeys: false });
    // Drugi rozkaz w tej rundzie bierze wynik pierwszego Testu.
    expect(
      await ok<AnimalCommandResult>(player, 'animal:command', {
        characterId: dogId,
        command: 'heel',
      }),
    ).toEqual({ outcome: 'done' });
    expect((await creatureOf()).order).toEqual({ kind: 'heel', obeys: false });
    // „Cicho” i „Wolny” bez Testu.
    await ok(player, 'animal:command', { characterId: dogId, command: 'quiet' });
    await ok(player, 'animal:command', { characterId: dogId, command: 'free' });
    expect(await creatureOf()).toMatchObject({ order: null, quiet: false });
  });

  it('rozkaz MG też wymaga Testu właściciela', async () => {
    await fight([heroToken, dogToken, gangerToken]);
    expect(
      await ok<AnimalCommandResult>(gm, 'animal:command', { characterId: dogId, command: 'stay' }),
    ).toEqual({ outcome: 'test' });
    expect((await until('check call', openCall)).check).toMatchObject({ ownerId: playerId });
  });

  it('„Bierz go!” z czatu bierze figurę, w którą mierzy właściciel', async () => {
    await fight([heroToken, dogToken, gangerToken]);
    await ok(player, 'token:target', { tokenId: heroToken, targetId: gangerToken });
    await ok(player, 'chat:send', { text: 'Bierz go, Reks!' });
    const call = await until('check call', openCall);
    dice(6); // 6 + 10 = 16 > 13
    await ok(player, 'character:roll', { characterId: heroId, callMessageId: call.id });
    expect((await creatureOf()).order).toEqual({
      kind: 'attack',
      targetId: gangerToken,
      obeys: true,
    });
  });
});

describe('tura psa', () => {
  it('rozkaz zdany: podchodzi, gryzie, serwer rzuca obrażenia, a tura kończy się sama', async () => {
    await setCreature({ order: { kind: 'attack', targetId: gangerToken, obeys: true } });
    // Model uparcie wybiera co innego — o akcji i tak decyduje kod.
    gateway.answers = [answer({ action: 'guard', target: 'owner', sound: 'growl', body: 'teeth' })];
    const vest = { id: 'a1', name: 'Kurtka', notes: '', sp: 11, spCurrent: 11, penalty: 0 };
    const ganger = await built.prisma.token.findUniqueOrThrow({ where: { id: gangerToken } });
    await ok(gm, 'character:update', {
      characterId: ganger.characterId,
      patch: { data: { armor: [{ ...vest, location: 'body' }] } },
    });
    dice(9); // atak: 9 + ZW 7 + Bijatyka 6
    await fight([dogToken, heroToken, gangerToken], { [gangerToken]: [1100, 500] });

    expect(gmTurns[0]).toMatchObject({ phase: 'waiting', name: 'Reks' });
    expect(gmTurns[0]!.remainingMs).toBeGreaterThan(0);
    const attack = await until('bite', bite);
    expect(gateway.bodies).toHaveLength(1);
    expect(gateway.bodies[0]!.json_schema!.properties.action!.enum).toEqual(['approach']);
    const dog = await built.prisma.token.findUniqueOrThrow({ where: { id: dogToken } });
    expect(Math.max(Math.abs(dog.x - 1100), Math.abs(dog.y - 500))).toBeLessThanOrEqual(100);
    expect(dogLine()).toMatchObject({ authorName: 'Reks', animal: { sound: 'growl' } });

    await dogTurnOver();
    expect(traces.map((trace) => trace.decision)).toEqual(['approach', 'bite']);
    expect(traces[0]!.reason).toContain('Rozkaz „Bierz go” → Ganger — pies słucha');

    // Trafiony Ganger może unikać, więc obrażenia czekają na MG — bez kubka gracza.
    expect(attack.roll!.attack).toMatchObject({ hit: true, autoDamage: true });
    expect(attack.roll!.attack!.damageRollId).toBeUndefined();
    dice(4, 5);
    await ok(gm, 'attack:no-evade', { messageId: attack.id });
    await until('damage roll', () => bite()?.roll?.attack?.damageRollId !== undefined);
    const bitten = messages.find((row) => row.roll?.damage?.weaponName === 'Kły')!;
    // Kły mają własne kości — nie tabelę BC pięści, na której wpisie stoją.
    expect(bitten.roll!.notation).toBe('2d6');
    // Kurtka OB 11 nie zatrzymuje nic i się nie ściera — pies gryzie obok niej.
    const landed = await until('damage entry', () => messages.find((row) => row.damage)?.damage);
    expect(landed).toMatchObject({
      targetName: 'Ganger',
      damageRolled: 9,
      armorSp: 0,
      armorIgnored: true,
      damageThrough: 9,
    });
    expect(landed.armor).toBeUndefined();
  });

  it('biegnie do celu klatkami, a nie skokiem — widzi to gracz i MG', async () => {
    await setCreature({ order: { kind: 'attack', targetId: gangerToken, obeys: true } });
    const seen: Record<'gm' | 'player', TokenMoveBroadcast[]> = { gm: [], player: [] };
    const onGm = (move: TokenMoveBroadcast) => seen.gm.push(move);
    const onPlayer = (move: TokenMoveBroadcast) => seen.player.push(move);
    gm.on('token:move', onGm);
    player.on('token:move', onPlayer);
    try {
      await fight([dogToken, heroToken, gangerToken], { [gangerToken]: [1100, 500] });
      await until('bite', bite);
      for (const moves of [seen.gm, seen.player]) {
        const run = moves.filter((move) => move.tokenId === dogToken);
        expect(run.filter((move) => move.final)).toHaveLength(1);
        expect(run.at(-1)!.final).toBe(true);
        // 4,5 m/s przy 20 klatkach na sekundę to drobny krok, dużo mniej niż pole.
        let from = { x: 600, y: 500 };
        for (const move of run) {
          expect(Math.hypot(move.x - from.x, move.y - from.y)).toBeLessThan(50);
          from = move;
        }
        expect(from.x).toBeGreaterThan(900);
      }
    } finally {
      gm.off('token:move', onGm);
      player.off('token:move', onPlayer);
    }
  });

  it('„Wstrzymaj” w biegu: pies staje po drodze i nie gryzie', async () => {
    await setCreature({ order: { kind: 'attack', targetId: gangerToken, obeys: true } });
    let running = false;
    const onMove = (move: TokenMoveBroadcast) => {
      if (move.tokenId === dogToken && !move.final) running = true;
    };
    player.on('token:move', onMove);
    try {
      await fight([dogToken, heroToken, gangerToken], { [gangerToken]: [1100, 500] });
      await until('dog running', () => running);
      await ok(player, 'animal:turn', { characterId: dogId, action: 'hold' });
      const at = () => built.prisma.token.findUniqueOrThrow({ where: { id: dogToken } });
      const dog = await until('dog stopped', async () => {
        const row = await at();
        return row.x > 600 && row;
      });
      expect(dog.x).toBeLessThan(1000);
      await sleep(DELAY_MS);
      expect((await at()).x).toBe(dog.x);
      expect(bite()).toBeUndefined();
      expect(await activeToken()).toBe(dogToken);
    } finally {
      player.off('token:move', onMove);
    }
  });

  it('bez rozkazu nie gryzie: zła odpowiedź dwa razy z rzędu kończy się odruchem', async () => {
    gateway.answers = [
      answer({ action: 'bite', target: 'f1' }),
      answer({ action: 'bite', target: 'f99' }),
    ];
    await fight([dogToken, heroToken, gangerToken]);
    await dogTurnOver();
    expect(gateway.bodies).toHaveLength(2);
    expect(gateway.bodies[0]!.json_schema!.properties.action!.enum).not.toContain('bite');
    expect(gateway.bodies[1]!.messages[1]!.content).toContain('odrzucona');
    expect(bite()).toBeUndefined();
    expect(traces).toHaveLength(1);
    expect(traces[0]).toMatchObject({ decision: 'stay', retried: true });
    expect(traces[0]!.reason).toContain('odruch');
  });

  it('z własnej woli gryzie tego, kto zaatakował pana', async () => {
    await fight([gangerToken, dogToken, heroToken], { [heroToken]: [700, 600] });
    dice(1, 1); // Ganger pudłuje (krytyczna porażka) — liczy się sam atak.
    const ganger = await built.prisma.token.findUniqueOrThrow({ where: { id: gangerToken } });
    const swung = await emitAck(gm, 'attack:roll', {
      characterId: ganger.characterId,
      attackerTokenId: gangerToken,
      targetTokenId: heroToken,
      request: { weaponRowId: 'bare-hands.brawling', mode: 'single' },
    });
    expect(swung).toMatchObject({ ok: true });
    gateway.answers = [answer({ action: 'bite', target: 'f1', sound: 'bark_loud', body: 'teeth' })];
    dice(9);
    await ok(gm, 'combat:next');
    await until('bite', bite);
    expect(gateway.bodies[0]!.messages[1]!.content).toContain('ZAATAKOWAŁ');
    expect(traces[0]).toMatchObject({ decision: 'bite', outcome: 'executed' });
    expect(traces[0]!.reason).toBe('Bez rozkazu');
  });

  it('bez modelu gra odruchem, a powód zna tylko MG', async () => {
    await setCreature({ order: { kind: 'attack', targetId: gangerToken, obeys: true } });
    gateway.up = false;
    dice(9);
    await fight([dogToken, heroToken, gangerToken]);
    await until('bite', bite);
    const done = await until('gm state', () => gmTurns.find((turn) => turn.phase === 'done'));
    expect(done).toMatchObject({ reflex: true });
    expect(done.detail).toBeTruthy();
    const mine = await until('own state', () => playerTurns.find((turn) => turn.phase === 'done'));
    expect(mine).toMatchObject({ reflex: true });
    expect(mine.detail).toBeUndefined();
  });

  it('„Wstrzymaj” oddaje turę właścicielowi, „Dalej” puszcza psa', async () => {
    await fight([dogToken, heroToken, gangerToken]);
    await ok(player, 'animal:turn', { characterId: dogId, action: 'hold' });
    await sleep(DELAY_MS * 2);
    expect(await activeToken()).toBe(dogToken);
    expect(gateway.bodies).toHaveLength(0);
    expect(playerTurns.at(-1)).toMatchObject({ phase: 'held' });
    await ok(player, 'animal:turn', { characterId: dogId, action: 'go' });
    await dogTurnOver();
    expect(gateway.bodies).toHaveLength(1);
  });

  it('tryb „Ręcznie” w turze psa zabiera ją, „Samodzielnie” zaczyna odliczanie', async () => {
    await fight([dogToken, heroToken, gangerToken]);
    await ok(player, 'animal:mode', { characterId: dogId, mode: 'manual' });
    await sleep(DELAY_MS * 2);
    expect(await activeToken()).toBe(dogToken);
    await ok(player, 'animal:mode', { characterId: dogId, mode: 'auto' });
    await dogTurnOver();
  });

  it('„Ręcznie”: pies sam warczy przy ugryzieniu i skowyczy z bólu, właściciel nic nie wybiera', async () => {
    await setCreature({ mode: 'manual', temperament: 'fearful' });
    await fight([dogToken, gangerToken, heroToken]);
    dice(9);
    await ok(player, 'attack:roll', {
      characterId: dogId,
      attackerTokenId: dogToken,
      targetTokenId: gangerToken,
      request: { weaponRowId: 'natural.fangs', mode: 'single' },
    });
    const growl = await until('growl', dogLine);
    expect(growl.animal).toMatchObject({ tokenId: dogToken, sound: 'growl', body: 'teeth' });
    expect(growl.id).toBeGreaterThan(bite()!.id);
    expect(messages.filter((row) => row.kind === 'animal')).toHaveLength(1);

    const dogRow = await built.prisma.token.findUniqueOrThrow({
      where: { id: dogToken },
      include: { character: true, scene: true },
    });
    const { character, scene, ...token } = dogRow;
    const hurt = (damage: number) =>
      applyDamageToFigure(built.realtime.deps, scene.campaignId, scene, token, {
        damage,
        criticalInjury: false,
        location: 'body',
      });
    expect(character).not.toBeNull();
    messages.length = 0;
    await hurt(5);
    const pain = await until('yelp', dogLine);
    expect(pain.animal).toMatchObject({ tokenId: dogToken, sound: 'yelp', body: 'tail_tucked' });

    // Cios, który go kładzie, jeszcze słychać; leżący już milczy.
    await hurt(100);
    await until('last yelp', () => messages.filter((row) => row.kind === 'animal').length === 2);
    await hurt(5);
    // Samodzielny odzywa się w swojej turze, nie przy ranie.
    await setCreature({ mode: 'auto' });
    await hurt(5);
    await sleep(100);
    expect(messages.filter((row) => row.kind === 'animal')).toHaveLength(2);
    await setCreature({ temperament: 'alert' });
  });

  it('„Ruch graczy: Stop” trzyma też psa — stoi i oddaje turę', async () => {
    await setCreature({ order: { kind: 'attack', targetId: gangerToken, obeys: true } });
    await ok(gm, 'scene:update', { sceneId, patch: { playerMove: 'stop' } });
    await fight([dogToken, heroToken, gangerToken], { [gangerToken]: [1100, 500] });
    await dogTurnOver();
    await ok(gm, 'scene:update', { sceneId, patch: { playerMove: 'explore' } });
    const dog = await built.prisma.token.findUniqueOrThrow({ where: { id: dogToken } });
    expect([dog.x, dog.y]).toEqual([600, 500]);
    expect(traces[0]).toMatchObject({ outcome: 'refused' });
  });

  it('ściana na drodze: pies obchodzi ją, a nie przechodzi', async () => {
    await built.prisma.wall.create({
      data: { sceneId, kind: 'wall', x1: 800, y1: 300, x2: 800, y2: 700 },
    });
    await setCreature({ order: { kind: 'attack', targetId: gangerToken, obeys: true } });
    await fight([dogToken, heroToken, gangerToken], { [gangerToken]: [1000, 500] });
    await dogTurnOver();
    await built.prisma.wall.deleteMany({});
    expect(traces[0]).toMatchObject({ decision: 'approach', outcome: 'executed' });
    const dog = await built.prisma.token.findUniqueOrThrow({ where: { id: dogToken } });
    expect(dog.x !== 600 || dog.y !== 500).toBe(true);
  });

  it('mebel przed celem: pies idzie na pole, z którego sięgnie, i gryzie w tej samej turze', async () => {
    await built.prisma.cover.createMany({
      data: [
        { sceneId, name: 'Kanapa', x: 910, y: 430, width: 360, height: 135 },
        { sceneId, name: 'Stolik', x: 995, y: 615, width: 200, height: 105 },
      ].map((row) => ({ ...row, typeId: 'generic', hpMax: 20, hpCurrent: 20 })),
    });
    await built.prisma.wall.create({
      data: { sceneId, kind: 'wall', x1: 850, y1: 320, x2: 1530, y2: 320 },
    });
    try {
      await setCreature({ order: { kind: 'attack', targetId: gangerToken, obeys: true } });
      dice(9, 4, 4);
      await fight([dogToken, heroToken, gangerToken], {
        [dogToken]: [800, 700],
        [gangerToken]: [1100, 440],
      });
      await dogTurnOver();
      expect(traces.map((trace) => trace.decision)).toEqual(['approach', 'bite']);
      expect(bite()).toBeDefined();
      const dog = await built.prisma.token.findUniqueOrThrow({ where: { id: dogToken } });
      expect([dog.x, dog.y]).toEqual([1200, 600]);
    } finally {
      await built.prisma.cover.deleteMany({});
      await built.prisma.wall.deleteMany({});
    }
  });

  it('zatrzymany przez MG albo bez właściciela przy stole pies nie gra sam', async () => {
    const bot = await built.prisma.botProfile.findFirstOrThrow({ where: { characterId: dogId } });
    await ok(gm, 'bot:update', { botId: bot.id, patch: { active: false } });
    await fight([dogToken, heroToken, gangerToken]);
    await sleep(DELAY_MS * 2);
    expect(await activeToken()).toBe(dogToken);
    expect(gmTurns).toHaveLength(0);
    await ok(gm, 'bot:update', { botId: bot.id, patch: { active: true } });

    await ok(gm, 'combat:end', { sceneId });
    player.disconnect();
    await sleep(100);
    await fight([dogToken, heroToken, gangerToken]);
    await sleep(DELAY_MS * 2);
    expect(await activeToken()).toBe(dogToken);
    player = await connect(playerCookie);
  });
});

/** Etap 88a (decyzje MG z 20.12.2026): Wróg, rana pana i huk. */
describe('pies ciekawszy z modelem', () => {
  // Rana z poprzedniego testu mieści się w oknie ataku, który założył walkę.
  beforeEach(async () => {
    await built.prisma.chatMessage.deleteMany({
      where: {
        OR: [{ kind: 'damage' }, { payload: { contains: '"attackerTokenId"' } }],
      },
    });
  });

  /** Ślad ataku Gangera na Iskrę na czacie: karta ataku → rzut obrażeń → wpis obrażeń. */
  async function gangerWoundsHero(hpLost: number): Promise<void> {
    const scene = await built.prisma.scene.findUniqueOrThrow({ where: { id: sceneId } });
    const post = (kind: string, payload: unknown) =>
      built.prisma.chatMessage.create({
        data: {
          campaignId: scene.campaignId,
          authorId: playerId,
          kind,
          text: kind,
          payload: JSON.stringify(payload),
        },
      });
    const card = await post('roll', {
      attack: {
        label: 'Pięść',
        system: { attackerTokenId: gangerToken, targetTokenId: heroToken },
      },
    });
    const roll = await post('roll', { damage: { attackMessageId: card.id } });
    await post('damage', { targetTokenId: heroToken, sourceMessageId: roll.id, hpLost });
  }

  it('lękliwy bez rozkazu gryzie tego, kto zranił pana — o akcji decyduje kod', async () => {
    await setCreature({ temperament: 'fearful' });
    await fight([gangerToken, dogToken, heroToken], { [heroToken]: [700, 600] });
    await gangerWoundsHero(4);
    gateway.answers = [answer({ action: 'retreat', target: 'f1', sound: 'whine', body: 'crouch' })];
    dice(9);
    await ok(gm, 'combat:next');
    await until('bite', bite);
    expect(gateway.bodies[0]!.json_schema!.properties.action!.enum).toEqual(['bite']);
    expect(gateway.bodies[0]!.messages[1]!.content).toContain('ZRANIŁ właściciela');
    expect(traces[0]).toMatchObject({ decision: 'bite', outcome: 'executed' });
    await setCreature({ temperament: 'alert' });
  });

  it('pudło i pancerz, który zjadł cios, nie są raną pana', async () => {
    await setCreature({ temperament: 'fearful' });
    await fight([gangerToken, dogToken, heroToken], { [heroToken]: [700, 600] });
    await gangerWoundsHero(0);
    await ok(gm, 'combat:next');
    await dogTurnOver();
    expect(gateway.bodies[0]!.json_schema!.properties.action!.enum.length).toBeGreaterThan(1);
    expect(gateway.bodies[0]!.messages[1]!.content).not.toContain('ZRANIŁ');
    await setCreature({ temperament: 'alert' });
  });

  it('czujny Wroga, który nikogo nie zaatakował, tylko obwarkuje', async () => {
    await built.prisma.token.update({
      where: { id: gangerToken },
      data: { disposition: 'hostile' },
    });
    await fight([dogToken, heroToken, gangerToken]);
    await dogTurnOver();
    expect(gateway.bodies[0]!.json_schema!.properties.action!.enum).not.toContain('bite');
    expect(gateway.bodies[0]!.messages[1]!.content).toContain('Ganger, obcy, tuż obok, WRÓG');
  });

  it('agresywny gryzie Wroga, który nikogo nie zaatakował', async () => {
    await built.prisma.token.update({
      where: { id: gangerToken },
      data: { disposition: 'hostile' },
    });
    await setCreature({ temperament: 'aggressive' });
    gateway.answers = [answer({ action: 'bite', target: 'f1', sound: 'growl', body: 'teeth' })];
    dice(9);
    await fight([dogToken, heroToken, gangerToken]);
    await until('bite', bite);
    expect(gateway.bodies[0]!.messages[0]!.content).toContain('każdego WROGA');
    expect(traces[0]).toMatchObject({
      decision: 'bite',
      outcome: 'executed',
      reason: 'Bez rozkazu',
    });
    await setCreature({ temperament: 'alert' });
  });

  it('huk: pies odzywa się od razu, a zdanie czeka na jego turę', async () => {
    const scene = await built.prisma.scene.findUniqueOrThrow({ where: { id: sceneId } });
    await built.prisma.token.update({ where: { id: dogToken }, data: { x: 600, y: 500 } });
    const ganger = await built.prisma.token.update({
      where: { id: gangerToken },
      data: { x: 700, y: 500 },
    });
    const deps = built.realtime.deps;
    const shot = (aim = { x: 550, y: 550 }) =>
      animalHearsNoise(deps, scene.campaignId, scene, {
        attacker: ganger,
        origin: { x: 750, y: 550 },
        aim,
        blast: false,
        targetTokenIds: [heroToken],
      });
    gateway.answers = [JSON.stringify({ sound: 'howl', body: 'crouch' })];
    await shot();
    await animalNoiseSettled();
    const line = await until('dog line', dogLine);
    expect(line.animal).toMatchObject({ tokenId: dogToken, sound: 'howl', body: 'crouch' });
    const schema = gateway.bodies[0]!.json_schema!;
    expect(Object.keys(schema.properties)).toEqual(['sound', 'body']);
    expect(gateway.bodies[0]!.messages[1]!.content).toContain(
      'strzelał Ganger, w psa albo właściciela',
    );

    // Seria: przerwa 5 s — bez drugiego pytania, ale pies pamięta oba huki.
    await shot();
    await animalNoiseSettled();
    expect(gateway.bodies).toHaveLength(1);
    expect(heardBy(dogToken)).toHaveLength(2);

    // Tura psa: huki w prompcie, potem zapomniane.
    gateway.bodies = [];
    await fight([dogToken, heroToken, gangerToken]);
    await dogTurnOver();
    expect(gateway.bodies[0]!.messages[1]!.content).toContain('Od ostatniej tury: strzał');
    expect(heardBy(dogToken)).toEqual([]);
  });

  it('huku daleko i psa „Ręcznie” huk nie rusza; bez modelu — odruch charakteru', async () => {
    const scene = await built.prisma.scene.findUniqueOrThrow({ where: { id: sceneId } });
    await built.prisma.token.update({ where: { id: dogToken }, data: { x: 600, y: 500 } });
    const ganger = await built.prisma.token.findUniqueOrThrow({ where: { id: gangerToken } });
    const deps = built.realtime.deps;
    const shot = (origin: { x: number; y: number }) =>
      animalHearsNoise(deps, scene.campaignId, scene, {
        attacker: ganger,
        origin,
        aim: origin,
        blast: true,
        targetTokenIds: [],
      });
    await shot({ x: 600 + 1200, y: 500 }); // 24 m
    await setCreature({ mode: 'manual' });
    await shot({ x: 700, y: 500 });
    await animalNoiseSettled();
    expect(gateway.bodies).toHaveLength(0);
    expect(heardBy(dogToken)).toEqual([]);

    await setCreature({ mode: 'auto', temperament: 'fearful' });
    gateway.up = false;
    await ok(gm, 'ai:refresh');
    await shot({ x: 700, y: 500 });
    await animalNoiseSettled();
    const line = await until('dog line', dogLine);
    expect(line.animal).toMatchObject({ sound: 'whine', body: 'crouch' });
    await setCreature({ temperament: 'alert' });
  });
});

describe('pamięć osób (88b)', () => {
  beforeEach(async () => {
    await built.prisma.chatMessage.deleteMany({
      where: { OR: [{ kind: 'damage' }, { payload: { contains: '"attackerTokenId"' } }] },
    });
    await forgetAll();
  });

  async function brainRow() {
    return built.prisma.botProfile.findFirstOrThrow({ where: { characterId: dogId } });
  }

  async function memory(): Promise<CreatureMemory[]> {
    return parseBotData((await brainRow()).data).animal?.memory ?? [];
  }

  async function forgetAll(): Promise<void> {
    for (const row of await memory()) {
      await ok(gm, 'animal:memory', { characterId: dogId, op: 'forget', who: row.who });
    }
  }

  async function cardOf(tokenId: string): Promise<string> {
    return (await built.prisma.token.findUniqueOrThrow({ where: { id: tokenId } })).characterId!;
  }

  /** Cios jak przy stole: karta ataku → rzut obrażeń → wpis obrażeń przez `logDamage`. */
  async function wound(attacker: string, target: string, hpLost = 4): Promise<void> {
    const scene = await built.prisma.scene.findUniqueOrThrow({ where: { id: sceneId } });
    const post = (payload: unknown) =>
      built.prisma.chatMessage.create({
        data: {
          campaignId: scene.campaignId,
          authorId: playerId,
          kind: 'roll',
          text: 'roll',
          payload: JSON.stringify(payload),
        },
      });
    const card = await post({
      attack: { label: 'Pięść', system: { attackerTokenId: attacker, targetTokenId: target } },
    });
    const roll = await post({ damage: { attackMessageId: card.id } });
    await logDamage(built.realtime.deps, scene.campaignId, playerId, {
      targetTokenId: target,
      targetName: 'cel',
      locationLabel: 'Ciało',
      sourceMessageId: roll.id,
      hpLost,
    } as unknown as DamageLogEntry);
  }

  it('rana psa i pana: czujny nienawidzi, lękliwy się boi; pana i pudła nie pamięta', async () => {
    const ganger = await cardOf(gangerToken);
    await wound(gangerToken, dogToken);
    expect(await memory()).toEqual([
      { who: `c:${ganger}`, label: 'Ganger', feeling: 'hates', cause: 'hurt-dog' },
    ]);
    await setCreature({ temperament: 'fearful' });
    await wound(gangerToken, heroToken);
    expect((await memory())[0]).toMatchObject({ feeling: 'fears', cause: 'hurt-owner' });
    // Pan, który trafił psa, i cios zjedzony przez pancerz — bez wpisu.
    await wound(heroToken, dogToken);
    await wound(lenaToken, heroToken, 0);
    expect(await memory()).toHaveLength(1);
    // Figura bez karty (Lena, stado) — klucz figury.
    await wound(lenaToken, dogToken);
    expect((await memory())[0]).toMatchObject({ who: `t:${lenaToken}`, feeling: 'fears' });
    await setCreature({ temperament: 'alert' });
  });

  it('walka u boku pana: obcy, który bije sprawcę, jest lubiany; stado nie', async () => {
    const barman = (
      await ok<TokenView>(gm, 'token:create', { sceneId, x: 800, y: 500, name: 'Barman' })
    ).id;
    await fight([gangerToken, dogToken, heroToken, barman]);
    await wound(gangerToken, heroToken);
    await wound(barman, gangerToken);
    await wound(lenaToken, gangerToken);
    const rows = await memory();
    expect(rows.find((row) => row.who === `t:${barman}`)).toMatchObject({
      feeling: 'likes',
      cause: 'fought-beside',
    });
    expect(rows.some((row) => row.who === `t:${lenaToken}`)).toBe(false);
    // Uraza zostaje: Ganger bije sprawcę rany Barmana, ale psu zranił pana.
    await wound(barman, heroToken);
    await wound(gangerToken, barman);
    expect((await memory()).find((row) => row.who === `t:${barman}`)?.feeling).toBe('hates');
    await ok(gm, 'combat:end', { sceneId });
    await built.prisma.token.delete({ where: { id: barman } });
  });

  it('kto psa udanie opatrzy, tego pies lubi', async () => {
    const dog = await built.prisma.character.findUniqueOrThrow({ where: { id: dogId } });
    const sheet = JSON.parse(dog.data) as CpredCharacterData;
    await built.prisma.character.update({
      where: { id: dogId },
      data: { data: JSON.stringify({ ...sheet, hpCurrent: 5 }) },
    });
    // Ganger (NPC z kartą) stoi obok psa; kości: 10 + 9 — z każdą Umiejętnością ponad PT.
    dice(10, 9);
    await ok(gm, 'character:roll', {
      characterId: await cardOf(gangerToken),
      visibility: 'public',
      request: { kind: 'stabilize', stabilizeTokenId: dogToken, skillId: 'first-aid' },
    });
    expect((await memory())[0]).toMatchObject({
      label: 'Ganger',
      feeling: 'likes',
      cause: 'healed',
    });
  });

  it('MG dopisuje i kasuje osoby; gracz pamięci nie widzi ani nie zmienia', async () => {
    const ganger = await cardOf(gangerToken);
    await ok(gm, 'animal:memory', {
      characterId: dogId,
      op: 'remember',
      personId: ganger,
      feeling: 'fears',
    });
    expect(await memory()).toEqual([
      { who: `c:${ganger}`, label: 'Ganger', feeling: 'fears', cause: 'gm' },
    ]);
    expect(
      await emitAck(gm, 'animal:memory', {
        characterId: dogId,
        op: 'remember',
        personId: heroId,
        feeling: 'likes',
      }),
    ).toMatchObject({ ok: false, error: 'ANIMAL_MEMORY_SELF' });
    expect(
      await emitAck(player, 'animal:memory', {
        characterId: dogId,
        op: 'forget',
        who: `c:${ganger}`,
      }),
    ).toMatchObject({ ok: false });
    // Karta psa (jedzie do gracza) pamięci nie niesie.
    expect(
      (await built.prisma.character.findUniqueOrThrow({ where: { id: dogId } })).data,
    ).not.toContain('fears');
    // Zmiana charakteru (synchro profilu z kartą) pamięci nie zmazuje.
    await ok(gm, 'animal:temperament', { characterId: dogId, temperament: 'clingy' });
    expect(await memory()).toHaveLength(1);
    await ok(gm, 'animal:temperament', { characterId: dogId, temperament: 'alert' });
    await ok(gm, 'animal:memory', { characterId: dogId, op: 'forget', who: `c:${ganger}` });
    expect(await memory()).toEqual([]);
  });

  it('w walce: nienawidzonego gryzie sam, a prompt mówi dlaczego', async () => {
    await wound(gangerToken, dogToken);
    await built.prisma.chatMessage.deleteMany({
      where: { OR: [{ kind: 'damage' }, { payload: { contains: '"attackerTokenId"' } }] },
    });
    gateway.answers = [answer({ action: 'bite', target: 'f1', sound: 'growl', body: 'teeth' })];
    dice(9);
    await fight([dogToken, heroToken, gangerToken]);
    await until('bite', bite);
    expect(gateway.bodies[0]!.messages[1]!.content).toContain(
      'Ganger, obcy, tuż obok, pies go NIENAWIDZI (zranił psa)',
    );
    expect(traces[0]).toMatchObject({ decision: 'bite', outcome: 'executed' });
  });
});
