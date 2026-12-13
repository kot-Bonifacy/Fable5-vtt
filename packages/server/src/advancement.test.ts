import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import type {
  CampaignSummary,
  CharacterView,
  CharacterXpAwardedPush,
  CharacterXpAwardResult,
  CharacterXpHistoryResult,
  CpredCharacterData,
  SceneView,
  SocketAck,
  TokenView,
  StateSyncPayload,
} from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';

/**
 * Punkty Doświadczenia na żywych gniazdach (etap 29a).
 *
 * `advancement.test.ts` w `shared` liczy trzy drabinki i planer; tutaj
 * sprawdzany jest szew: że wydatek naprawdę schodzi z licznika i podnosi
 * poziom **jednym zapisem**, że rejestr zapamiętuje, co kupiono, że MG rozdaje
 * pulę całemu stołowi jednym zdarzeniem — i że gracz nie ma jak obejść ceny
 * łatą karty.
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
  const firstSync = new Promise<StateSyncPayload>((resolveSync, reject) => {
    const timer = setTimeout(() => reject(new Error('state:sync timeout')), 4000);
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    socket.once('state:sync', (payload: StateSyncPayload) => {
      clearTimeout(timer);
      resolveSync(payload);
    });
  });
  return { socket, firstSync };
}

function emitAck<T = undefined>(
  socket: ClientSocket,
  event: string,
  payload?: unknown,
): Promise<SocketAck<T>> {
  return new Promise((resolveAck, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} ack timeout`)), 6000);
    const ack = (response: SocketAck<T>) => {
      clearTimeout(timer);
      resolveAck(response);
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
    payload: { name: 'Awanse' },
  });
  const campaignId = (campaignRes.json() as CampaignSummary).id;

  // Etap 44b: linki są imienne — wystawia je `joinUrl` przy każdym wejściu.
  const invite = campaignId;

  const joinRes = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, invite, 'Cyra'),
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

describe('etap 29a: Punkty Doświadczenia', () => {
  let gm: ClientSocket;
  let player: ClientSocket;
  let soloId: string;
  let npcId: string;

  async function sheetOf(socket: ClientSocket, characterId: string): Promise<CpredCharacterData> {
    const sync = new Promise<StateSyncPayload>((resolveSync, reject) => {
      const timer = setTimeout(() => reject(new Error('state:sync timeout')), 4000);
      socket.once('state:sync', (payload: StateSyncPayload) => {
        clearTimeout(timer);
        resolveSync(payload);
      });
    });
    socket.emit('state:request');
    const found = (await sync).characters.find((entry) => entry.id === characterId);
    if (!found) throw new Error('character missing from sync');
    return found.data as CpredCharacterData;
  }

  it('stawia stół: Solo gracza i BN bez właściciela', async () => {
    const gmConn = createSocket(gmCookie);
    const playerConn = createSocket(playerCookie);
    gm = gmConn.socket;
    player = playerConn.socket;
    await Promise.all([gmConn.firstSync, playerConn.firstSync]);

    soloId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Kord', ownerId: playerId }),
      'character:create',
    ).id;
    npcId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Barman', ownerId: null }),
      'character:create',
    ).id;
    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId: soloId,
          patch: { data: { roleId: 'solo', roleAbilityRank: 3, skills: { perception: 4 } } },
        })
      ).ok,
    ).toBe(true);
  });

  it('MG rozdaje pulę całemu stołowi jednym zdarzeniem, BN-a pomijając', async () => {
    const result = data(
      await emitAck<CharacterXpAwardResult>(gm, 'character:xp-award', {
        everyone: true,
        amount: 60,
        label: 'sesja 30.08',
      }),
      'character:xp-award',
    );
    // „Po każdej sesji gry MG przyznaje wszystkim graczom" — postać bez
    // właściciela nie jest niczyim graczem.
    expect(result.awarded).toBe(1);
    expect((await sheetOf(player, soloId)).improvementPoints).toBe(60);
    expect((await sheetOf(gm, npcId)).improvementPoints).toBe(0);
  });

  it('gracz nie kupi poziomu, na który go nie stać', async () => {
    const ack = await emitAck(player, 'character:advance', {
      characterId: soloId,
      kind: 'skill',
      skillId: 'perception',
      to: 5,
    });
    expect(ack).toEqual({ ok: false, error: 'NO_POINTS' });
    expect((await sheetOf(player, soloId)).improvementPoints).toBe(60);
  });

  it('wydatek schodzi z licznika i podnosi poziom jednym zapisem', async () => {
    expect(
      (
        await emitAck(gm, 'character:xp-award', {
          characterId: soloId,
          amount: 240,
          label: 'dopłata',
        })
      ).ok,
    ).toBe(true);
    const view = data(
      await emitAck<CharacterView>(player, 'character:advance', {
        characterId: soloId,
        kind: 'skill',
        skillId: 'perception',
        to: 5,
      }),
      'character:advance',
    );
    const sheet = view.data as CpredCharacterData;
    expect(sheet.skills.perception).toBe(5);
    expect(sheet.improvementPoints).toBe(200);
  });

  it('odmawia przeskoku poziomu, choćby PD starczyło', async () => {
    expect(
      await emitAck(player, 'character:advance', {
        characterId: soloId,
        kind: 'skill',
        skillId: 'perception',
        to: 7,
      }),
    ).toEqual({ ok: false, error: 'LEVEL_SKIP' });
  });

  it('Zdolność Specjalna kupuje się drabinką 60/120/…, nie drabinką Umiejętności', async () => {
    // Ranga 3 → 4 kosztuje 240; w sakiewce jest 200, więc najpierw odmowa.
    expect(
      await emitAck(player, 'character:advance', { characterId: soloId, kind: 'ability', to: 4 }),
    ).toEqual({ ok: false, error: 'NO_POINTS' });
    expect((await emitAck(gm, 'character:xp-award', { characterId: soloId, amount: 40 })).ok).toBe(
      true,
    );
    const view = data(
      await emitAck<CharacterView>(player, 'character:advance', {
        characterId: soloId,
        kind: 'ability',
        to: 4,
      }),
      'character:advance',
    );
    const sheet = view.data as CpredCharacterData;
    expect(sheet.roleAbilityRank).toBe(4);
    expect(sheet.improvementPoints).toBe(0);
  });

  it('rejestr pamięta, co kupiono i ile zostało', async () => {
    const history = data(
      await emitAck<CharacterXpHistoryResult>(player, 'character:xp-history', {
        characterId: soloId,
      }),
      'character:xp-history',
    );
    const top = history.entries.slice(0, 4);
    expect(top.map((entry) => entry.kind)).toEqual(['spend', 'award', 'spend', 'award']);
    expect(top[0]).toMatchObject({ label: 'Zmysł Walki 3 → 4', amount: -240, balance: 0 });
    expect(top[2]).toMatchObject({ label: 'Percepcja 4 → 5', amount: -100, balance: 200 });
    // Najstarszy wiersz to pula rozdana całemu stołowi.
    expect(history.entries.at(-1)).toMatchObject({ kind: 'award', label: 'sesja 30.08' });
  });

  it('ręczna zmiana licznika przez MG też zostawia wiersz', async () => {
    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId: soloId,
          patch: { data: { improvementPoints: 25 } },
        })
      ).ok,
    ).toBe(true);
    const history = data(
      await emitAck<CharacterXpHistoryResult>(gm, 'character:xp-history', {
        characterId: soloId,
      }),
      'character:xp-history',
    );
    expect(history.entries[0]).toMatchObject({
      kind: 'adjust',
      amount: 25,
      balance: 25,
      label: 'ręczna zmiana licznika',
    });
  });

  it('cudzej karty gracz nie awansuje i nie widzi jej rejestru', async () => {
    expect(
      await emitAck(player, 'character:advance', {
        characterId: npcId,
        kind: 'skill',
        skillId: 'perception',
        to: 1,
      }),
    ).toEqual({ ok: false, error: 'CHARACTER_NOT_FOUND' });
    expect(await emitAck(player, 'character:xp-history', { characterId: npcId })).toEqual({
      ok: false,
      error: 'CHARACTER_NOT_FOUND',
    });
    expect(
      await emitAck(player, 'character:xp-award', { characterId: soloId, amount: 500 }),
    ).toEqual({ ok: false, error: 'FORBIDDEN' });
  });
});

/**
 * Wieloklasowość na żywych gniazdach (etap 29b, s. 143).
 *
 * `advancement.test.ts` w `shared` sprawdza bramkę i cenę; tutaj szew: że
 * zmiana Roli naprawdę schodzi z licznika **jednym zapisem**, że poprzednia
 * Rola zostaje na karcie i dalej rośnie, i że gracz nie obejdzie ani bramki,
 * ani ceny łatą karty.
 */
describe('etap 29b: wieloklasowość', () => {
  let gm: ClientSocket;
  let player: ClientSocket;
  let heroId: string;

  async function sheetOf(socket: ClientSocket, characterId: string): Promise<CpredCharacterData> {
    const sync = new Promise<StateSyncPayload>((resolveSync, reject) => {
      const timer = setTimeout(() => reject(new Error('state:sync timeout')), 4000);
      socket.once('state:sync', (payload: StateSyncPayload) => {
        clearTimeout(timer);
        resolveSync(payload);
      });
    });
    socket.emit('state:request');
    const found = (await sync).characters.find((entry) => entry.id === characterId);
    if (!found) throw new Error('character missing from sync');
    return found.data as CpredCharacterData;
  }

  it('stawia stół: Solo ze Zmysłem Walki 3', async () => {
    const gmConn = createSocket(gmCookie);
    const playerConn = createSocket(playerCookie);
    gm = gmConn.socket;
    player = playerConn.socket;
    await Promise.all([gmConn.firstSync, playerConn.firstSync]);
    // Kartę stawia gniazdo MG: od 29a łata gracza dotykająca Roli i rangi
    // dostaje FORBIDDEN, a przygotowanie stołu wygląda w teście jak tło.
    heroId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Wilk', ownerId: playerId }),
      'character:create',
    ).id;
    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId: heroId,
          patch: { data: { roleId: 'solo', roleAbilityRank: 3 } },
        })
      ).ok,
    ).toBe(true);
  });

  it('poniżej czwartego poziomu Zdolności Roli się nie zmienia', async () => {
    expect((await emitAck(gm, 'character:xp-award', { characterId: heroId, amount: 600 })).ok).toBe(
      true,
    );
    expect(
      await emitAck(player, 'character:role-change', { characterId: heroId, roleId: 'nomad' }),
    ).toEqual({ ok: false, error: 'RANK_TOO_LOW' });
  });

  it('kupiony czwarty poziom otwiera drzwi, a nowa Rola kosztuje 60 PD i startuje od 1', async () => {
    // Ranga 3 → 4 kosztuje 240; zostaje 360.
    expect(
      (await emitAck(player, 'character:advance', { characterId: heroId, kind: 'ability', to: 4 }))
        .ok,
    ).toBe(true);
    const view = data(
      await emitAck<CharacterView>(player, 'character:role-change', {
        characterId: heroId,
        roleId: 'nomad',
      }),
      'character:role-change',
    );
    const sheet = view.data as CpredCharacterData;
    expect(sheet.roleId).toBe('nomad');
    expect(sheet.roleAbilityRank).toBe(1);
    expect(sheet.formerRoles).toEqual([{ roleId: 'solo', rank: 4 }]);
    expect(sheet.improvementPoints).toBe(300);
  });

  it('poprzednia Rola rośnie dalej i płaci własnym szczeblem', async () => {
    // Zmysł Walki 4 → 5 kosztuje 300; Moto zostaje na jedynce.
    const view = data(
      await emitAck<CharacterView>(player, 'character:advance', {
        characterId: heroId,
        kind: 'ability',
        roleId: 'solo',
        to: 5,
      }),
      'character:advance',
    );
    const sheet = view.data as CpredCharacterData;
    expect(sheet.formerRoles).toEqual([{ roleId: 'solo', rank: 5 }]);
    expect(sheet.roleAbilityRank).toBe(1);
    expect(sheet.improvementPoints).toBe(0);
  });

  it('rejestr nazywa obie rzeczy po imieniu', async () => {
    const history = data(
      await emitAck<CharacterXpHistoryResult>(player, 'character:xp-history', {
        characterId: heroId,
      }),
      'character:xp-history',
    );
    expect(history.entries[0]).toMatchObject({
      kind: 'spend',
      label: 'Zmysł Walki 4 → 5',
      amount: -300,
    });
    expect(history.entries[1]).toMatchObject({
      kind: 'role',
      label: 'Nomada — nowa Rola (Moto 1)',
      amount: -60,
      balance: 300,
    });
  });

  it('bramka powrotu pyta bieżącą Rolę', async () => {
    // Moto stoi na jedynce, więc drzwi są zamknięte — mimo że Zmysł Walki na
    // liście poprzednich Ról ma pięć. „Poprzedniej Roli" z s. 143 znaczy „tej,
    // którą jesteś teraz", i to jest cała bramka trzeciej Roli.
    expect(
      await emitAck(player, 'character:role-change', { characterId: heroId, roleId: 'solo' }),
    ).toEqual({ ok: false, error: 'RANK_TOO_LOW' });
  });

  it('Moto doprowadzone do czwórki otwiera powrót — za 60 PD, jak nowa Rola (D3)', async () => {
    // 1 → 4 to 120 + 180 + 240 = 540 PD, powrót — 60 (bramka 15.11).
    expect((await emitAck(gm, 'character:xp-award', { characterId: heroId, amount: 600 })).ok).toBe(
      true,
    );
    for (const to of [2, 3, 4]) {
      expect(
        (await emitAck(player, 'character:advance', { characterId: heroId, kind: 'ability', to }))
          .ok,
      ).toBe(true);
    }
    const view = data(
      await emitAck<CharacterView>(player, 'character:role-change', {
        characterId: heroId,
        roleId: 'solo',
      }),
      'character:role-change',
    );
    const sheet = view.data as CpredCharacterData;
    expect(sheet.roleId).toBe('solo');
    expect(sheet.roleAbilityRank).toBe(5);
    expect(sheet.formerRoles).toEqual([{ roleId: 'nomad', rank: 4 }]);
    expect(sheet.improvementPoints).toBe(0);
  });

  it('zamiana ręką MG (G35): gracz jej nie wyśle, MG zamienia bez bramki i PD', async () => {
    expect(
      await emitAck(player, 'character:role-change', {
        characterId: heroId,
        roleId: 'nomad',
        gmSwap: true,
      }),
    ).toEqual({ ok: false, error: 'FORBIDDEN' });
    const view = data(
      await emitAck<CharacterView>(gm, 'character:role-change', {
        characterId: heroId,
        roleId: 'nomad',
        gmSwap: true,
      }),
      'character:role-change',
    );
    const sheet = view.data as CpredCharacterData;
    expect(sheet.roleId).toBe('nomad');
    expect(sheet.roleAbilityRank).toBe(4);
    expect(sheet.formerRoles).toEqual([{ roleId: 'solo', rank: 5 }]);
    expect(sheet.improvementPoints).toBe(0);
    // Nowej Roli tą drogą MG nie nadaje.
    expect(
      await emitAck(gm, 'character:role-change', {
        characterId: heroId,
        roleId: 'medtech',
        gmSwap: true,
      }),
    ).toEqual({ ok: false, error: 'NOT_HELD' });
    // Z powrotem — żeby reszta opisu zastała Solo jako bieżącą.
    expect(
      (
        await emitAck(gm, 'character:role-change', {
          characterId: heroId,
          roleId: 'solo',
          gmSwap: true,
        })
      ).ok,
    ).toBe(true);
  });

  it('gracz nie dopisze sobie Roli łatą karty', async () => {
    expect(
      await emitAck(player, 'character:update', {
        characterId: heroId,
        patch: { data: { formerRoles: [{ roleId: 'medtech', rank: 9 }] } },
      }),
    ).toEqual({ ok: false, error: 'FORBIDDEN' });
    expect((await sheetOf(player, heroId)).formerRoles).toEqual([{ roleId: 'nomad', rank: 4 }]);
  });

  it('nawet MG nie postawi tej samej Roli dwa razy', async () => {
    expect(
      await emitAck(gm, 'character:update', {
        characterId: heroId,
        patch: { data: { formerRoles: [{ roleId: 'solo', rank: 9 }] } },
      }),
    ).toEqual({ ok: false, error: 'ROLE_TWICE' });
    expect(
      await emitAck(gm, 'character:update', {
        characterId: heroId,
        patch: { data: { formerRoles: [{ roleId: 'zjadacz-ognia', rank: 2 }] } },
      }),
    ).toEqual({ ok: false, error: 'UNKNOWN_ROLE' });
  });
});

/**
 * Komunikat o przyznanych PD (decyzja MG z 20.10.2026): właściciel karty
 * dostaje `character:xp-awarded` od razu, a nieobecny — z `character:xp-unseen`
 * po powrocie. Tylko przyznanie; zabranie punktów milczy.
 */
describe('komunikat o przyznanych PD', () => {
  let gm: ClientSocket;
  let player: ClientSocket;
  let iskraId: string;

  function nextAward(socket: ClientSocket): Promise<CharacterXpAwardedPush> {
    return new Promise((resolvePush, reject) => {
      const timer = setTimeout(() => reject(new Error('character:xp-awarded timeout')), 4000);
      socket.once('character:xp-awarded', (push: CharacterXpAwardedPush, ack: () => void) => {
        clearTimeout(timer);
        ack();
        resolvePush(push);
      });
    });
  }

  function silence(socket: ClientSocket, ms = 400): Promise<void> {
    return new Promise((resolveQuiet, reject) => {
      const heard = () => reject(new Error('character:xp-awarded should not arrive'));
      socket.once('character:xp-awarded', heard);
      setTimeout(() => {
        socket.off('character:xp-awarded', heard);
        resolveQuiet();
      }, ms);
    });
  }

  async function unseen(socket: ClientSocket): Promise<CharacterXpAwardedPush> {
    return data(
      await emitAck<CharacterXpAwardedPush>(socket, 'character:xp-unseen'),
      'character:xp-unseen',
    );
  }

  it('stawia stół: karta gracza bez PD', async () => {
    const gmConn = createSocket(gmCookie);
    const playerConn = createSocket(playerCookie);
    gm = gmConn.socket;
    player = playerConn.socket;
    await Promise.all([gmConn.firstSync, playerConn.firstSync]);
    // Przyznania z wcześniejszych bloków tego pliku nie należą do tego testu.
    await unseen(player);
    iskraId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Iskra', ownerId: playerId }),
      'character:create',
    ).id;
  });

  it('obecny gracz dostaje komunikat od razu — raz', async () => {
    const pushed = nextAward(player);
    const gmQuiet = silence(gm);
    expect(
      (
        await emitAck(gm, 'character:xp-award', {
          characterId: iskraId,
          amount: 50,
          label: 'sesja 20.10',
        })
      ).ok,
    ).toBe(true);
    expect((await pushed).awards).toEqual([
      {
        characterId: iskraId,
        characterName: 'Iskra',
        amount: 50,
        labels: ['sesja 20.10'],
        available: 50,
      },
    ]);
    await gmQuiet;
    // Potwierdzony komunikat nie wraca po odświeżeniu strony (serwer zapisuje
    // potwierdzenie bez czekania — stąd chwila zwłoki).
    await new Promise((settle) => setTimeout(settle, 200));
    expect((await unseen(player)).awards).toEqual([]);
  });

  it('zabranie punktów nie mówi nic', async () => {
    const quiet = silence(player);
    expect(
      (await emitAck(gm, 'character:xp-award', { characterId: iskraId, amount: -10 })).ok,
    ).toBe(true);
    await quiet;
    expect((await unseen(player)).awards).toEqual([]);
  });

  it('nieobecny dostaje po powrocie jeden komunikat ze wszystkiego, co przegapił', async () => {
    // Gracz z drugą kartą przeglądarki jest obecny — wychodzą wszystkie jego
    // gniazda, także te z wcześniejszych bloków tego pliku.
    for (const socket of openSockets) if (socket !== gm) socket.disconnect();
    await new Promise((settle) => setTimeout(settle, 200));
    for (const [amount, label] of [
      [30, 'sesja 27.10'],
      [20, 'sesja 03.11'],
    ] as const) {
      expect(
        (await emitAck(gm, 'character:xp-award', { characterId: iskraId, amount, label })).ok,
      ).toBe(true);
    }
    const back = createSocket(playerCookie);
    player = back.socket;
    await back.firstSync;
    expect((await unseen(player)).awards).toEqual([
      {
        characterId: iskraId,
        characterName: 'Iskra',
        amount: 50,
        labels: ['sesja 27.10', 'sesja 03.11'],
        available: 90,
      },
    ]);
    expect((await unseen(player)).awards).toEqual([]);
  });

  it('karta, która nie potwierdziła odbioru, nie zjada komunikatu', async () => {
    // Gniazdo „połączone", które nic nie odpowiada — jak laptop, któremu padło
    // Wi-Fi, zanim Socket.IO to zauważy.
    const silent = createSocket(playerCookie);
    await silent.firstSync;
    const heard = new Promise<void>((resolveHeard) =>
      silent.socket.once('character:xp-awarded', () => resolveHeard()),
    );
    expect(
      (
        await emitAck(gm, 'character:xp-award', {
          characterId: iskraId,
          amount: 15,
          label: 'cisza',
        })
      ).ok,
    ).toBe(true);
    await heard;
    expect((await unseen(silent.socket)).awards).toEqual([
      expect.objectContaining({ amount: 15, labels: ['cisza'] }),
    ]);
  });

  it('MG o nic nie pyta i nic nie dostaje', async () => {
    expect((await unseen(gm)).awards).toEqual([]);
  });
});

describe('blokada rozwoju w walce (21.10)', () => {
  let gm: ClientSocket;
  let player: ClientSocket;
  let medId: string;

  it('stawia Medyka gracza z PD i zakłada starcie na scenie', async () => {
    const gmConn = createSocket(gmCookie);
    const playerConn = createSocket(playerCookie);
    gm = gmConn.socket;
    player = playerConn.socket;
    await Promise.all([gmConn.firstSync, playerConn.firstSync]);

    medId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Szew', ownerId: playerId }),
      'character:create',
    ).id;
    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId: medId,
          patch: { data: { roleId: 'medtech', roleAbilityRank: 2, skills: { perception: 2 } } },
        })
      ).ok,
    ).toBe(true);
    expect((await emitAck(gm, 'character:xp-award', { characterId: medId, amount: 200 })).ok).toBe(
      true,
    );

    const sceneId = data(
      await emitAck<SceneView>(gm, 'scene:create', { name: 'Klinika' }),
      'scene',
    ).id;
    await emitAck(gm, 'scene:activate', { sceneId });
    const npc = data(
      await emitAck<TokenView>(gm, 'token:create', { sceneId, name: 'Ochroniarz', x: 0, y: 0 }),
      'token:create',
    );
    // Runda 0 też się liczy, a postaci gracza w trackerze nie ma — blokuje
    // każda walka na aktywnej scenie.
    expect((await emitAck(gm, 'combat:start', { sceneId, tokenIds: [npc.id] })).ok).toBe(true);
  });

  it('gracz nie wydaje PD, nie zmienia Roli ani Specjalizacji', async () => {
    const refused = { ok: false, error: 'COMBAT_LOCKED' };
    expect(
      await emitAck(player, 'character:advance', {
        characterId: medId,
        kind: 'skill',
        skillId: 'perception',
        to: 3,
      }),
    ).toEqual(refused);
    expect(
      await emitAck(player, 'character:role-change', { characterId: medId, roleId: 'solo' }),
    ).toEqual(refused);
    expect(
      await emitAck(player, 'character:update', {
        characterId: medId,
        patch: { data: { medicine: { surgery: 1 } } },
      }),
    ).toEqual(refused);
    expect(
      await emitAck(player, 'economy:buy', { characterId: medId, entryId: 'cokolwiek' }),
    ).toEqual(refused);
    expect(await emitAck(player, 'creation:start')).toEqual(refused);
  });

  it('łata bez rozwoju przechodzi, a MG poprawia kartę dalej', async () => {
    expect(
      (
        await emitAck(player, 'character:update', {
          characterId: medId,
          patch: { data: { medicine: {}, notes: 'w walce' } },
        })
      ).ok,
    ).toBe(true);
    expect(
      (
        await emitAck(gm, 'character:advance', {
          characterId: medId,
          kind: 'skill',
          skillId: 'perception',
          to: 3,
        })
      ).ok,
    ).toBe(true);
  });

  it('starcie zapomniane na nieaktywnej scenie nie blokuje, powrót na nią — tak', async () => {
    const active = await built.prisma.scene.findFirstOrThrow({ where: { name: 'Klinika' } });
    const other = data(
      await emitAck<SceneView>(gm, 'scene:create', { name: 'Ulica' }),
      'scene:create',
    ).id;
    const buy = () => emitAck(player, 'economy:buy', { characterId: medId, entryId: 'cokolwiek' });

    expect((await emitAck(gm, 'scene:activate', { sceneId: other })).ok).toBe(true);
    expect(await built.prisma.combat.count({ where: { sceneId: active.id } })).toBe(1);
    // Zakup odpada dopiero na wymyślonym wpisie, nie na blokadzie walki.
    expect(await buy()).not.toEqual({ ok: false, error: 'COMBAT_LOCKED' });

    expect((await emitAck(gm, 'scene:activate', { sceneId: active.id })).ok).toBe(true);
    expect(await buy()).toEqual({ ok: false, error: 'COMBAT_LOCKED' });
  });

  it('po końcu walki gracz wydaje PD jak zwykle', async () => {
    expect((await emitAck(gm, 'combat:end')).ok).toBe(true);
    const view = data(
      await emitAck<CharacterView>(player, 'character:advance', {
        characterId: medId,
        kind: 'skill',
        skillId: 'perception',
        to: 4,
      }),
      'character:advance',
    );
    expect((view.data as CpredCharacterData).skills.perception).toBe(4);
  });
});

describe('koszyk awansów i cofanie wpisu przez MG (24.10)', () => {
  let gm: ClientSocket;
  let player: ClientSocket;
  let heroId: string;

  async function sheetOf(socket: ClientSocket, characterId: string): Promise<CpredCharacterData> {
    const sync = new Promise<StateSyncPayload>((resolveSync, reject) => {
      const timer = setTimeout(() => reject(new Error('state:sync timeout')), 4000);
      socket.once('state:sync', (payload: StateSyncPayload) => {
        clearTimeout(timer);
        resolveSync(payload);
      });
    });
    socket.emit('state:request');
    const found = (await sync).characters.find((entry) => entry.id === characterId);
    if (!found) throw new Error('character missing from sync');
    return found.data as CpredCharacterData;
  }

  async function historyOf(socket: ClientSocket): Promise<CharacterXpHistoryResult['entries']> {
    return data(
      await emitAck<CharacterXpHistoryResult>(socket, 'character:xp-history', {
        characterId: heroId,
      }),
      'character:xp-history',
    ).entries;
  }

  it('stawia stół: Solo z Percepcją 4 i 300 PD', async () => {
    const gmConn = createSocket(gmCookie);
    const playerConn = createSocket(playerCookie);
    gm = gmConn.socket;
    player = playerConn.socket;
    await Promise.all([gmConn.firstSync, playerConn.firstSync]);
    heroId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Szron', ownerId: playerId }),
      'character:create',
    ).id;
    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId: heroId,
          patch: { data: { roleId: 'solo', roleAbilityRank: 3, skills: { perception: 4 } } },
        })
      ).ok,
    ).toBe(true);
    expect((await emitAck(gm, 'character:xp-award', { characterId: heroId, amount: 300 })).ok).toBe(
      true,
    );
  });

  it('koszyk za drogi nie wydaje ani punktu', async () => {
    // 100 + 120 + 240 = 460 > 300: trzeci krok pada, dwa pierwsze też nie lądują.
    const ack = await emitAck(player, 'character:advance', {
      characterId: heroId,
      steps: [
        { kind: 'skill', skillId: 'perception', to: 5 },
        { kind: 'skill', skillId: 'perception', to: 6 },
        { kind: 'ability', to: 4 },
      ],
    });
    expect(ack).toEqual({ ok: false, error: 'NO_POINTS' });
    const sheet = await sheetOf(player, heroId);
    expect(sheet.skills.perception).toBe(4);
    expect(sheet.improvementPoints).toBe(300);
  });

  it('koszyk ląduje cały, wiersz rejestru na każdy szczebel', async () => {
    const view = data(
      await emitAck<CharacterView>(player, 'character:advance', {
        characterId: heroId,
        steps: [
          { kind: 'skill', skillId: 'perception', to: 5 },
          { kind: 'skill', skillId: 'perception', to: 6 },
          { kind: 'skill', skillId: 'athletics', to: 1 },
        ],
      }),
      'character:advance',
    );
    const sheet = view.data as CpredCharacterData;
    expect(sheet.skills.perception).toBe(6);
    expect(sheet.skills.athletics).toBe(1);
    expect(sheet.improvementPoints).toBe(300 - 100 - 120 - 20);
    const top = (await historyOf(player)).slice(0, 3);
    expect(top.map((entry) => entry.label)).toEqual([
      'Atletyka 0 → 1',
      'Percepcja 5 → 6',
      'Percepcja 4 → 5',
    ]);
    // Gracz nie dostaje stanu „Cofnij” — to sprawa MG.
    expect(top.every((entry) => entry.undo === undefined && !entry.undone)).toBe(true);
  });

  it('MG cofa awans dopiero od najpóźniejszego szczebla', async () => {
    const entries = await historyOf(gm);
    const first = entries.find((entry) => entry.label === 'Percepcja 4 → 5')!;
    const second = entries.find((entry) => entry.label === 'Percepcja 5 → 6')!;
    expect(first.undo).toBe('UNDO_STALE');
    expect(second.undo).toBe('ok');
    expect(
      await emitAck(gm, 'character:xp-undo', { characterId: heroId, entryId: first.id }),
    ).toEqual({ ok: false, error: 'UNDO_STALE' });

    const view = data(
      await emitAck<CharacterView>(gm, 'character:xp-undo', {
        characterId: heroId,
        entryId: second.id,
      }),
      'character:xp-undo',
    );
    const sheet = view.data as CpredCharacterData;
    expect(sheet.skills.perception).toBe(5);
    expect(sheet.improvementPoints).toBe(60 + 120);

    const after = await historyOf(gm);
    expect(after[0]).toMatchObject({
      kind: 'undo',
      label: 'Cofnięte: Percepcja 5 → 6',
      amount: 120,
      balance: 180,
    });
    expect(after.find((entry) => entry.id === second.id)).toMatchObject({
      undone: true,
      undo: 'UNDO_DONE',
    });
    expect(after.find((entry) => entry.id === first.id)?.undo).toBe('ok');
    expect(
      await emitAck(gm, 'character:xp-undo', { characterId: heroId, entryId: second.id }),
    ).toEqual({ ok: false, error: 'UNDO_DONE' });
  });

  it('przyznanie cofa się tylko, póki PD leżą w puli', async () => {
    const award = (await historyOf(gm)).find((entry) => entry.kind === 'award')!;
    // 300 przyznane, w puli 180: najpierw trzeba cofnąć zakupy.
    expect(award.undo).toBe('UNDO_SPENT');
    for (const label of ['Atletyka 0 → 1', 'Percepcja 4 → 5']) {
      const entry = (await historyOf(gm)).find((row) => row.label === label)!;
      expect(
        (await emitAck(gm, 'character:xp-undo', { characterId: heroId, entryId: entry.id })).ok,
      ).toBe(true);
    }
    expect(
      (await emitAck(gm, 'character:xp-undo', { characterId: heroId, entryId: award.id })).ok,
    ).toBe(true);
    const sheet = await sheetOf(gm, heroId);
    expect(sheet.improvementPoints).toBe(0);
    expect(sheet.skills.perception).toBe(4);
    expect(sheet.skills.athletics ?? 0).toBe(0);
  });

  it('gracz nie cofa wpisów', async () => {
    const entry = (await historyOf(player))[0]!;
    const ack = await emitAck(player, 'character:xp-undo', {
      characterId: heroId,
      entryId: entry.id,
    });
    expect(ack.ok).toBe(false);
  });
});

describe('etap 71g1 (G36): Wazeliniarz przy awansie Znajomości', () => {
  let gm: ClientSocket;
  let player: ClientSocket;
  let fixerId: string;

  it('Znajomości 3 przypomina o nowym języku kupującemu i MG; 4 — nie', async () => {
    const gmConn = createSocket(gmCookie);
    const playerConn = createSocket(playerCookie);
    gm = gmConn.socket;
    player = playerConn.socket;
    await Promise.all([gmConn.firstSync, playerConn.firstSync]);
    fixerId = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Paser', ownerId: playerId }),
      'character:create',
    ).id;
    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId: fixerId,
          patch: { data: { roleId: 'fixer', roleAbilityRank: 2, improvementPoints: 420 } },
        })
      ).ok,
    ).toBe(true);

    const heard: { player: string[]; gm: string[] } = { player: [], gm: [] };
    const listen = (socket: ClientSocket, into: string[]) =>
      socket.on('chat:message', (payload: { message: { kind: string; text: string } }) => {
        if (payload.message.kind === 'gmaction') into.push(payload.message.text);
      });
    listen(player, heard.player);
    listen(gm, heard.gm);

    // 2 → 3 kosztuje 180 PD (s. 411).
    expect(
      (await emitAck(player, 'character:advance', { characterId: fixerId, kind: 'ability', to: 3 }))
        .ok,
    ).toBe(true);
    await vi.waitFor(() => expect(heard.gm).toHaveLength(1));
    await vi.waitFor(() => expect(heard.player).toHaveLength(1));
    expect(heard.player[0]).toContain('Paser: Znajomości 3 — Wazeliniarz: nowa kultura');
    expect(heard.gm[0]).toBe(heard.player[0]);

    // 3 → 4 kosztuje 240 PD — bez nowej kultury, bez wiersza.
    expect(
      (await emitAck(player, 'character:advance', { characterId: fixerId, kind: 'ability', to: 4 }))
        .ok,
    ).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(heard.gm).toHaveLength(1);
  });
});
