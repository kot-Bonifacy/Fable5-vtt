import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import type {
  AnimalBuyResult,
  CampaignSummary,
  CharacterView,
  ChatMessageBroadcast,
  CpredCharacterData,
  MerchantConfigResult,
  MerchantViewResult,
  SceneView,
  SocketAck,
  TokenView,
} from '@vtt/shared';
import { CPRED_DOG_ENTRY_ID, CPRED_DOG_HP, DOG_VOICE } from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';

/**
 * Etap 83c1 na żywych gniazdach: pies na stole. Zakup z Kompendium i u lady
 * (imię i charakter w żądaniu, jeden pies na postać, figura obok kupującego),
 * głos ze słownika (serwer nie przyjmuje tekstu), charakter tylko MG i blokady
 * `ANIMAL_*` na ścieżkach portfela, ekwipunku, karty, PD i czatu.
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
let campaignId: string;
const openSockets: ClientSocket[] = [];

function cookieOf(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!raw) throw new Error('missing set-cookie header');
  return raw.split(';')[0]!;
}

function connect(cookie: string): Promise<ClientSocket> {
  const socket = ioClient(baseUrl, {
    extraHeaders: { cookie },
    reconnection: false,
    timeout: 3000,
  });
  openSockets.push(socket);
  return new Promise((resolveSocket, reject) => {
    const timer = setTimeout(() => reject(new Error('state:sync timeout')), 4000);
    socket.once('connect_error', reject);
    socket.once('state:sync', () => {
      clearTimeout(timer);
      resolveSocket(socket);
    });
  });
}

function waitForMatch<T>(
  socket: ClientSocket,
  event: string,
  matches: (payload: T) => boolean,
  ms = 4000,
): Promise<T> {
  return new Promise((resolveEvent, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, listener);
      reject(new Error(`${event} timeout`));
    }, ms);
    const listener = (payload: T) => {
      if (!matches(payload)) return;
      clearTimeout(timer);
      socket.off(event, listener);
      resolveEvent(payload);
    };
    socket.on(event, listener);
  });
}

function emitAck<T = undefined>(
  socket: ClientSocket,
  event: string,
  payload?: unknown,
): Promise<SocketAck<T>> {
  return new Promise((resolveAck, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} ack timeout`)), 6000);
    socket.emit(event, payload, (response: SocketAck<T>) => {
      clearTimeout(timer);
      resolveAck(response);
    });
  });
}

function data<T>(ack: SocketAck<T>, what: string): T {
  if (!ack.ok || ack.data === undefined) throw new Error(`${what} failed: ${JSON.stringify(ack)}`);
  return ack.data;
}

async function sheetOf(characterId: string): Promise<CpredCharacterData> {
  const row = await built.prisma.character.findUniqueOrThrow({ where: { id: characterId } });
  return JSON.parse(row.data) as CpredCharacterData;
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
    payload: { name: 'Psiarnia' },
  });
  campaignId = (campaignRes.json() as CampaignSummary).id;
  const joinRes = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, campaignId, 'Kord'),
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

describe('etap 83c1: pies na stole', () => {
  let gm: ClientSocket;
  let player: ClientSocket;
  let heroId: string;
  let heroTokenId: string;
  let sceneId: string;
  let dogId: string;
  let dogTokenId: string | null;
  let npcDogId: string;

  const buy = (socket: ClientSocket, body: Record<string, unknown>) =>
    emitAck<AnimalBuyResult>(socket, 'animal:buy', {
      characterId: heroId,
      entryId: CPRED_DOG_ENTRY_ID,
      expectPrice: 10_000,
      name: 'Reks',
      temperament: 'alert',
      ...body,
    });

  it('gracz kupuje psa z Kompendium: karta psa z jego właścicielem i figura obok', async () => {
    gm = await connect(gmCookie);
    expect((await emitAck(gm, 'session:start', { campaignId })).ok).toBe(true);
    player = await connect(playerCookie);
    heroId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Iskra', ownerId: playerId }),
      'character:create',
    ).id;
    await emitAck(gm, 'economy:adjust', { characterId: heroId, balance: 25_000 });
    const scene = data(await emitAck<SceneView>(gm, 'scene:create', { name: 'Ulica' }), 'scene');
    sceneId = scene.id;
    await emitAck(gm, 'scene:visibility', { sceneId, visibility: 'open' });
    await emitAck(gm, 'scene:activate', { sceneId });
    heroTokenId = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId,
        name: 'Iskra',
        x: 500,
        y: 500,
        ownerId: playerId,
        characterId: heroId,
      }),
      'token:create',
    ).id;

    // Cena 10 000 ed stawia psa na poziomie 4 (decyzja MG 11.12) — nowa kampania ma 1.
    const locked = await buy(player, {});
    expect(locked.ok).toBe(false);
    expect(!locked.ok && locked.error).toMatch(/^SHOP_TIER_LOCKED:4:/);
    expect((await emitAck(gm, 'shop:tier', { tier: 4 })).ok).toBe(true);

    expect(await buy(player, { name: '   ' })).toEqual({ ok: false, error: 'BAD_NAME' });
    expect(await buy(player, { temperament: 'leniwy' })).toEqual({
      ok: false,
      error: 'BAD_REQUEST',
    });
    expect(await buy(player, { expectPrice: 9_000 })).toEqual({
      ok: false,
      error: 'QUOTE_CHANGED',
    });

    const seen = waitForMatch<{ character: CharacterView }>(
      player,
      'character:upsert',
      (payload) => payload.character.name === 'Reks',
    );
    const bought = data(await buy(player, { name: '  Reks  ' }), 'animal:buy');
    expect(bought).toMatchObject({ balance: 15_000, price: 10_000 });
    dogId = bought.characterId;
    dogTokenId = bought.tokenId;
    expect((await seen).character.id).toBe(dogId);

    const row = await built.prisma.character.findUniqueOrThrow({ where: { id: dogId } });
    expect(row).toMatchObject({ name: 'Reks', ownerId: playerId, campaignId });
    const sheet = await sheetOf(dogId);
    expect(sheet.creature).toMatchObject({
      kind: 'animal',
      species: 'dog',
      temperament: 'alert',
      ownerCharacterId: heroId,
      order: null,
    });
    expect(sheet.hpCurrent).toBe(CPRED_DOG_HP);
    expect(sheet.eddies).toBe(0);

    // Figura psa stoi na aktywnej scenie, tuż obok figury Iskry.
    expect(dogTokenId).not.toBeNull();
    const token = await built.prisma.token.findUniqueOrThrow({ where: { id: dogTokenId! } });
    expect(token).toMatchObject({ sceneId, characterId: dogId, ownerId: playerId });
    const hero = await built.prisma.token.findUniqueOrThrow({ where: { id: heroTokenId } });
    expect(Math.hypot(token.x - hero.x, token.y - hero.y)).toBeLessThanOrEqual(
      Math.SQRT2 * 100 + 1,
    );
  });

  it('jeden pies na postać', async () => {
    expect(await buy(player, { name: 'Burek' })).toEqual({ ok: false, error: 'ANIMAL_LIMIT' });
  });

  it('u lady: tylko hodowca z kategorią „Zwierzęta”', async () => {
    const breederId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Hodowla Wilka' }),
      'breeder',
    ).id;
    const merchantId = data(
      await emitAck<MerchantConfigResult>(gm, 'merchant:config', {
        characterId: breederId,
        merchant: { access: 'remote', open: true, priceMul: 90 },
        // „Pozostałe” 4 nie obejmują zwierząt — kategoria jest na życzenie MG.
        assortment: { base: 4, categories: {} },
      }),
      'merchant:config',
    ).merchantId!;
    const view = async () =>
      data(await emitAck<MerchantViewResult>(player, 'merchant:view', { merchantId }), 'view')
        .merchant;
    expect((await view()).animals).toEqual([]);

    await emitAck(gm, 'merchant:config', {
      characterId: breederId,
      merchant: {},
      assortment: { base: 1, categories: { animal: 4 } },
    });
    expect((await view()).animals).toEqual([
      expect.objectContaining({ entryId: CPRED_DOG_ENTRY_ID, species: 'dog', price: 9_000 }),
    ]);

    // Druga postać gracza kupuje u lady; pies nie kupuje psa.
    const secondId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Szron', ownerId: playerId }),
      'second',
    ).id;
    await emitAck(gm, 'economy:adjust', { characterId: secondId, balance: 9_500 });
    expect(
      await buy(player, { characterId: dogId, merchantId, expectPrice: 9_000, name: 'Szczeniak' }),
    ).toEqual({ ok: false, error: 'ANIMAL_NO_GEAR' });
    const bought = data(
      await buy(player, {
        characterId: secondId,
        merchantId,
        expectPrice: 9_000,
        name: 'Kieł',
        temperament: 'aggressive',
      }),
      'counter buy',
    );
    expect(bought.balance).toBe(500);
    // Szron nie stoi na scenie — karta psa czeka bez figury.
    expect(bought.tokenId).toBeNull();
    expect((await sheetOf(breederId)).eddies).toBe(9_000);
  });

  it('głos ze słownika: serwer składa wiersz, tekstu nie przyjmuje', async () => {
    const heard = waitForMatch<ChatMessageBroadcast>(
      gm,
      'chat:message',
      (payload) => payload.message.kind === 'animal',
    );
    expect(
      (
        await emitAck(player, 'animal:voice', {
          characterId: dogId,
          sound: 'bark',
          body: 'none',
          text: 'Jestem psem, który mówi',
        })
      ).ok,
    ).toBe(true);
    const { message } = await heard;
    expect(message.authorName).toBe('Reks');
    expect(DOG_VOICE.sounds.bark).toContain(message.text);
    expect(message.animal).toMatchObject({
      characterId: dogId,
      tokenId: dogTokenId,
      species: 'dog',
      sound: 'bark',
      body: 'none',
    });

    expect(
      await emitAck(player, 'animal:voice', { characterId: dogId, sound: 'growl', body: 'none' }),
    ).toEqual({ ok: false, error: 'TOO_FAST' });
    expect(
      await emitAck(player, 'animal:voice', { characterId: dogId, sound: 'none', body: 'none' }),
    ).toEqual({ ok: false, error: 'BAD_REQUEST' });
    expect(
      await emitAck(player, 'animal:voice', { characterId: heroId, sound: 'bark', body: 'none' }),
    ).toEqual({ ok: false, error: 'NOT_AN_ANIMAL' });

    // Pies NPC-a (MG kupuje za kartę bez gracza) — gracz nim nie szczeka.
    const keeperId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Stróż' }),
      'keeper',
    ).id;
    await emitAck(gm, 'economy:adjust', { characterId: keeperId, balance: 10_000 });
    npcDogId = data(
      await buy(gm, { characterId: keeperId, name: 'Cerber' }),
      'npc dog',
    ).characterId;
    expect(
      await emitAck(player, 'animal:voice', { characterId: npcDogId, sound: 'bark', body: 'none' }),
    ).toEqual({ ok: false, error: 'ANIMAL_NOT_OWNER' });
  });

  it('gracz z psem dalej mówi postacią; `/jako` za psa odmawia', async () => {
    const heard = waitForMatch<ChatMessageBroadcast>(
      gm,
      'chat:message',
      (payload) => payload.message.kind === 'say' && payload.message.text === 'Siad.',
    );
    // Pies jest świeższą kartą gracza niż Iskra — `speakingCharacter` go pomija.
    expect((await emitAck(player, 'chat:send', { text: 'Siad.' })).ok).toBe(true);
    expect((await heard).message.authorName).toBe('Iskra');

    await emitAck(gm, 'token:create', {
      sceneId,
      name: 'Cerber',
      x: 900,
      y: 900,
      characterId: npcDogId,
    });
    await emitAck(gm, 'scene:view', { sceneId });
    expect(await emitAck(gm, 'chat:send', { text: '/jako Cerber Wynocha!' })).toEqual({
      ok: false,
      error: 'ANIMAL_NO_SPEECH',
    });
  });

  it('charakter zmienia tylko MG; `creature` nie jedzie łatą karty', async () => {
    expect(
      await emitAck(player, 'animal:temperament', { characterId: dogId, temperament: 'clingy' }),
    ).toEqual({ ok: false, error: 'FORBIDDEN' });
    expect(
      (await emitAck(gm, 'animal:temperament', { characterId: dogId, temperament: 'clingy' })).ok,
    ).toBe(true);
    expect((await sheetOf(dogId)).creature?.temperament).toBe('clingy');

    for (const socket of [player, gm]) {
      expect(
        await emitAck(socket, 'character:update', {
          characterId: dogId,
          patch: {
            data: { creature: { kind: 'animal', species: 'dog', temperament: 'aggressive' } },
          },
        }),
      ).toEqual({ ok: false, error: 'FORBIDDEN' });
    }
    // Imię gracz zmienia jak u swojej postaci (decyzja MG 11.12).
    expect(
      (
        await emitAck(player, 'character:update', {
          characterId: dogId,
          patch: { name: 'Reksio' },
        })
      ).ok,
    ).toBe(true);
    // Figura idzie za kartą (83f) — gracz jej nie edytuje, więc sama by nie poszła.
    const figures = await built.prisma.token.findMany({ where: { characterId: dogId } });
    expect(figures.length).toBeGreaterThan(0);
    expect(figures.map((row) => row.name)).toEqual(figures.map(() => 'Reksio'));
  });

  it('blokady: broń, pancerz, Wyposażenie, zakupy, przekazanie i PD', async () => {
    expect(
      await emitAck(gm, 'character:update', {
        characterId: dogId,
        patch: {
          data: {
            weapons: [
              {
                id: 'w1',
                name: 'Pistolet',
                compendiumId: '',
                notes: '',
                damage: '2d6',
                ammoCurrent: 0,
                ammoMax: 0,
                ammoType: '',
              },
            ],
          },
        },
      }),
    ).toEqual({ ok: false, error: 'ANIMAL_NO_WEAPONS' });
    expect(
      await emitAck(gm, 'character:update', {
        characterId: dogId,
        patch: { data: { gear: [{ id: 'g1', name: 'Obroża', qty: 1, notes: '' }] } },
      }),
    ).toEqual({ ok: false, error: 'ANIMAL_NO_GEAR' });
    expect(
      await emitAck(player, 'economy:buy', {
        characterId: dogId,
        entryId: 'gear.latarka-taktyczna',
      }),
    ).toEqual({ ok: false, error: 'ANIMAL_NO_GEAR' });
    expect(
      await emitAck(player, 'economy:transfer', {
        fromCharacterId: heroId,
        toCharacterId: dogId,
        amount: 10,
      }),
    ).toEqual({ ok: false, error: 'ANIMAL_NO_GEAR' });
    expect(
      await emitAck(player, 'inventory:give', {
        fromCharacterId: heroId,
        toCharacterId: dogId,
        eddies: 5,
        items: [],
      }),
    ).toEqual({ ok: false, error: 'ANIMAL_NO_GEAR' });
    expect(
      await emitAck(player, 'character:advance', {
        characterId: dogId,
        kind: 'skill',
        skillId: 'perception',
        to: 7,
      }),
    ).toEqual({ ok: false, error: 'ANIMAL_NO_ADVANCEMENT' });

    // PD „wszystkim” omijają psa; wprost psu — odmowa.
    const before = (await sheetOf(dogId)).improvementPoints;
    expect((await emitAck(gm, 'character:xp-award', { everyone: true, amount: 10 })).ok).toBe(true);
    expect((await sheetOf(dogId)).improvementPoints).toBe(before);
    expect((await sheetOf(heroId)).improvementPoints).toBeGreaterThan(0);
    expect(await emitAck(gm, 'character:xp-award', { characterId: dogId, amount: 10 })).toEqual({
      ok: false,
      error: 'ANIMAL_NO_ADVANCEMENT',
    });
  });
});
