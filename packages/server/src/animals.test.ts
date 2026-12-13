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
  MerchantUpdateBroadcast,
  MerchantViewResult,
  PortraitAssetView,
  SceneView,
  SocketAck,
  TokenView,
} from '@vtt/shared';
import { CPRED_DOG_ENTRY_ID, CPRED_DOG_HP, DOG_VOICE } from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';

/**
 * Etap 83c1 na żywych gniazdach: pies na stole. Zakup konkretnego zwierzęcia
 * z lady (etap 87: portret i charakter egzemplarza, imię w żądaniu, jeden pies
 * na postać, figura obok kupującego),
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

  let breederId: string;
  let merchantId: string;

  const buy = (socket: ClientSocket, body: Record<string, unknown>) =>
    emitAck<AnimalBuyResult>(socket, 'animal:buy', {
      characterId: heroId,
      merchantId,
      expectPrice: 10_000,
      name: 'Reks',
      ...body,
    });

  /** Portret NPC w puli kampanii — sam wiersz, pliku test nie potrzebuje. */
  const portrait = async (name: string, gmOnly = true) =>
    (
      await built.prisma.portraitAsset.create({
        data: {
          campaignId,
          name,
          url: `/uploads/campaigns/${campaignId}/portraits/${name}.webp`,
          width: 600,
          height: 800,
          gmOnly,
        },
      })
    ).url;

  const counter = async (socket: ClientSocket) =>
    data(await emitAck<MerchantViewResult>(socket, 'merchant:view', { merchantId }), 'view')
      .merchant.animals!;

  /** MG wykłada zwierzę; wynik to jego oferta oczami MG. */
  const stock = async (name: string, animal: Record<string, unknown> = {}) => {
    const portraitUrl = await portrait(name);
    const ack = await emitAck(gm, 'merchant:animal', {
      merchantId,
      animal: { entryId: CPRED_DOG_ENTRY_ID, portraitUrl, ...animal },
    });
    expect(ack).toMatchObject({ ok: true });
    return (await counter(gm)).find((offer) => offer.portraitUrl === portraitUrl)!;
  };

  it('gracz kupuje zwierzę z lady: portret i charakter egzemplarza na karcie, figura obok, lada pusta', async () => {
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

    breederId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Hodowla Wilka' }),
      'breeder',
    ).id;
    merchantId = data(
      await emitAck<MerchantConfigResult>(gm, 'merchant:config', {
        characterId: breederId,
        merchant: { access: 'remote', open: true },
        assortment: { base: 0, categories: { animal: 4 } },
      }),
      'merchant:config',
    ).merchantId!;
    const offer = await stock('wilczur', { temperament: 'aggressive' });

    // Gracz widzi portret i charakter, zanim zapłaci — i nic z ustawień MG.
    expect(await counter(player)).toEqual([
      {
        id: offer.id,
        entryId: CPRED_DOG_ENTRY_ID,
        name: 'Pies bojowy',
        species: 'dog',
        text: expect.any(String),
        temperament: 'aggressive',
        portraitUrl: offer.portraitUrl,
        price: 10_000,
      },
    ]);

    // Z Kompendium zwierzęcia się nie kupuje — także MG (decyzja z 13.12).
    for (const socket of [player, gm]) {
      expect(await buy(socket, { merchantId: undefined, animalId: offer.id })).toEqual({
        ok: false,
        error: 'ANIMAL_COUNTER_ONLY',
      });
    }
    const pay = (body: Record<string, unknown>) => buy(player, { animalId: offer.id, ...body });
    expect(await pay({ name: '   ' })).toEqual({ ok: false, error: 'BAD_NAME' });
    // Nieudana zapłata nie zabiera zwierzęcia z lady.
    expect(await pay({ expectPrice: 9_000 })).toEqual({ ok: false, error: 'QUOTE_CHANGED' });
    expect(await counter(player)).toHaveLength(1);

    const seen = waitForMatch<{ character: CharacterView }>(
      player,
      'character:upsert',
      (payload) => payload.character.name === 'Reks',
    );
    const emptied = waitForMatch<MerchantUpdateBroadcast>(
      player,
      'merchant:update',
      (payload) => payload.merchant.animals?.length === 0,
    );
    const bought = data(await pay({ name: '  Reks  ' }), 'animal:buy');
    await emptied;
    expect(await counter(player)).toEqual([]);
    expect(bought).toMatchObject({ balance: 15_000, price: 10_000 });
    dogId = bought.characterId;
    dogTokenId = bought.tokenId;
    expect((await seen).character.id).toBe(dogId);

    const row = await built.prisma.character.findUniqueOrThrow({ where: { id: dogId } });
    expect(row).toMatchObject({
      name: 'Reks',
      ownerId: playerId,
      campaignId,
      portraitUrl: offer.portraitUrl,
    });
    const sheet = await sheetOf(dogId);
    expect(sheet.creature).toMatchObject({
      kind: 'animal',
      species: 'dog',
      temperament: 'aggressive',
      ownerCharacterId: heroId,
      order: null,
    });
    expect(sheet.hpCurrent).toBe(CPRED_DOG_HP);
    expect(sheet.eddies).toBe(0);

    // Figura psa stoi na aktywnej scenie, tuż obok figury Iskry.
    expect(dogTokenId).not.toBeNull();
    const token = await built.prisma.token.findUniqueOrThrow({ where: { id: dogTokenId! } });
    expect(token).toMatchObject({
      sceneId,
      characterId: dogId,
      ownerId: playerId,
      imageUrl: offer.portraitUrl,
    });
    const hero = await built.prisma.token.findUniqueOrThrow({ where: { id: heroTokenId } });
    expect(Math.hypot(token.x - hero.x, token.y - hero.y)).toBeLessThanOrEqual(
      Math.SQRT2 * 100 + 1,
    );
  });

  it('jeden pies na postać', async () => {
    const { id: animalId } = await stock('kundel');
    expect(await buy(player, { animalId, name: 'Burek' })).toEqual({
      ok: false,
      error: 'ANIMAL_LIMIT',
    });
    expect((await counter(player)).map((offer) => offer.id)).toEqual([animalId]);
    await emitAck(gm, 'merchant:animal', { merchantId, animalId, animal: null });
    expect(await counter(player)).toEqual([]);
  });

  it('portret zwierzęcia jest jeden: noszony, wyłożony i obcy odpadają', async () => {
    const put = (portraitUrl: string) =>
      emitAck(gm, 'merchant:animal', {
        merchantId,
        animal: { entryId: CPRED_DOG_ENTRY_ID, portraitUrl },
      });
    const worn = (await built.prisma.character.findUniqueOrThrow({ where: { id: dogId } }))
      .portraitUrl!;
    expect(await put(worn)).toEqual({ ok: false, error: 'PORTRAIT_TAKEN' });
    const { id: animalId, portraitUrl } = await stock('owczarek');
    expect(await put(portraitUrl!)).toEqual({ ok: false, error: 'PORTRAIT_TAKEN' });
    expect(await put(`/uploads/campaigns/${campaignId}/portraits/nie-ma.webp`)).toEqual({
      ok: false,
      error: 'BAD_REQUEST',
    });
    expect(
      await emitAck(player, 'merchant:animal', { merchantId, animalId, animal: null }),
    ).toEqual({ ok: false, error: 'FORBIDDEN' });

    // Galeria: MG widzi „Zajęty”, gracz nie dowiaduje się o portrecie z lady nic.
    const pool = async (cookie: string) =>
      (
        await built.app.inject({ url: '/api/portrait-assets', headers: { cookie } })
      ).json() as PortraitAssetView[];
    expect((await pool(gmCookie)).find((row) => row.url === portraitUrl)?.assigned).toBe(true);
    expect((await pool(playerCookie)).some((row) => row.url === portraitUrl)).toBe(false);
    await emitAck(gm, 'merchant:animal', { merchantId, animalId, animal: null });
  });

  it('poziom „Zwierzęta” i własna cena; ostatnia sztuka idzie do jednego z dwóch kupujących', async () => {
    await emitAck(gm, 'merchant:config', {
      characterId: breederId,
      merchant: { priceMul: 90 },
      // „Pozostałe” 4 nie obejmują zwierząt — kategoria jest na życzenie MG.
      assortment: { base: 4, categories: {} },
    });
    const { id: animalId } = await stock('chart');
    expect(await counter(player)).toEqual([]);
    expect(await counter(gm)).toEqual([
      expect.objectContaining({ id: animalId, price: 9_000, belowTier: true }),
    ]);
    const cardOf = async (name: string) => {
      const { id } = data(
        await emitAck<CharacterView>(gm, 'character:create', { name, ownerId: playerId }),
        name,
      );
      await emitAck(gm, 'economy:adjust', { characterId: id, balance: 9_500 });
      return id;
    };
    const secondId = await cardOf('Szron');
    const thirdId = await cardOf('Mgła');
    expect(await buy(player, { characterId: secondId, animalId, expectPrice: 9_000 })).toEqual({
      ok: false,
      error: 'NOT_IN_RANGE',
    });

    await emitAck(gm, 'merchant:config', {
      characterId: breederId,
      merchant: {},
      assortment: { base: 1, categories: { animal: 4 } },
    });
    expect((await counter(player))[0]).toMatchObject({ price: 9_000, temperament: 'alert' });
    // Własna cena MG jedzie bez mnożnika sklepu, a gracz nie wie, że jest własna.
    await emitAck(gm, 'merchant:animal', {
      merchantId,
      animalId,
      animal: { price: 8_000, temperament: 'fearful' },
    });
    expect((await counter(player))[0]).toMatchObject({ price: 8_000, temperament: 'fearful' });
    expect((await counter(player))[0]).not.toHaveProperty('ownPrice');
    expect(
      await emitAck(gm, 'merchant:animal', { merchantId, animalId, animal: { price: -1 } }),
    ).toEqual({ ok: false, error: 'BAD_REQUEST' });

    // Pies nie kupuje psa.
    expect(await buy(player, { characterId: dogId, animalId, expectPrice: 8_000 })).toEqual({
      ok: false,
      error: 'ANIMAL_NO_GEAR',
    });
    const before = (await sheetOf(breederId)).eddies;
    const results = await Promise.all(
      [secondId, thirdId].map((characterId) =>
        buy(player, { characterId, animalId, expectPrice: 8_000, name: 'Kieł' }),
      ),
    );
    expect(results.filter((ack) => ack.ok)).toHaveLength(1);
    expect(results.find((ack) => !ack.ok)).toEqual({ ok: false, error: 'ANIMAL_SOLD' });
    const bought = data(
      results.find((ack) => ack.ok)!,
      'counter buy',
    );
    expect(bought.balance).toBe(1_500);
    // Kupujący nie stoi na scenie — karta psa czeka bez figury.
    expect(bought.tokenId).toBeNull();
    expect((await sheetOf(bought.characterId)).creature?.temperament).toBe('fearful');
    expect((await sheetOf(breederId)).eddies - before).toBe(8_000);
    await emitAck(gm, 'merchant:config', { characterId: breederId, merchant: { priceMul: 100 } });
  });

  it('głos z belki ma tylko MG: serwer składa wiersz ze słownika, tekstu nie przyjmuje', async () => {
    // Właściciel psa odgłosami ani mową ciała nie steruje (13.12).
    for (const voice of [
      { sound: 'bark', body: 'none' },
      { sound: 'none', body: 'wag' },
    ]) {
      expect(await emitAck(player, 'animal:voice', { characterId: dogId, ...voice })).toEqual({
        ok: false,
        error: 'FORBIDDEN',
      });
    }

    const heard = waitForMatch<ChatMessageBroadcast>(
      gm,
      'chat:message',
      (payload) => payload.message.kind === 'animal',
    );
    expect(
      (
        await emitAck(gm, 'animal:voice', {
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
      await emitAck(gm, 'animal:voice', { characterId: dogId, sound: 'growl', body: 'none' }),
    ).toEqual({ ok: false, error: 'TOO_FAST' });
    expect(
      await emitAck(gm, 'animal:voice', { characterId: dogId, sound: 'none', body: 'none' }),
    ).toEqual({ ok: false, error: 'BAD_REQUEST' });
    expect(
      await emitAck(gm, 'animal:voice', { characterId: heroId, sound: 'bark', body: 'none' }),
    ).toEqual({ ok: false, error: 'NOT_AN_ANIMAL' });

    // Pies NPC-a (MG kupuje za kartę bez gracza) — szczeka nim MG.
    const keeperId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Stróż' }),
      'keeper',
    ).id;
    await emitAck(gm, 'economy:adjust', { characterId: keeperId, balance: 10_000 });
    npcDogId = data(
      await buy(gm, {
        characterId: keeperId,
        name: 'Cerber',
        animalId: (await stock('cerber')).id,
      }),
      'npc dog',
    ).characterId;
    expect(
      await emitAck(gm, 'animal:voice', { characterId: npcDogId, sound: 'bark', body: 'none' }),
    ).toEqual({ ok: true });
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
