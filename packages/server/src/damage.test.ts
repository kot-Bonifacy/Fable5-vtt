import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import type {
  CampaignSummary,
  ChatMessageBroadcast,
  CharacterView,
  CpredCharacterData,
  DamageLogEntry,
  SceneView,
  SocketAck,
  StateSyncPayload,
  TokenView,
  CombatView,
} from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';

/**
 * Smoke tests of the damage flow (stage 15) on real sockets: what the numbers
 * do to a sheet, what a player is allowed to see of someone else's HP, that
 * only the GM may apply damage, and that „Cofnij" really puts everything back.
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

/**
 * Resolves on the first chat message matching `match`.
 *
 * Filtering matters even when a test expects exactly one message: every
 * broadcast goes to both sockets, so a message an earlier test only consumed on
 * `player` is still queued on `gm` and a bare `once('chat:message')` would pick
 * that one up instead.
 */
function waitForMessage(
  socket: ClientSocket,
  match: (payload: ChatMessageBroadcast) => boolean,
  ms = 3000,
): Promise<ChatMessageBroadcast> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('chat:message', onMessage);
      reject(new Error('chat:message timeout'));
    }, ms);
    const onMessage = (payload: ChatMessageBroadcast) => {
      if (!match(payload)) return;
      clearTimeout(timer);
      socket.off('chat:message', onMessage);
      resolve(payload);
    };
    socket.on('chat:message', onMessage);
  });
}

/** Resolves on the first chat message that carries an applied-damage entry. */
function waitForDamage(socket: ClientSocket, ms = 3000): Promise<ChatMessageBroadcast> {
  return waitForMessage(socket, (payload) => payload.message.damage !== undefined, ms);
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
    payload: { name: 'Kampania obrażeń' },
  });
  const campaignId = (campaignRes.json() as CampaignSummary).id;

  // Etap 44b: linki są imienne — wystawia je `joinUrl` przy każdym wejściu.
  const invite = campaignId;

  const joinRes = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, invite, 'Ziti'),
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

describe('damage, armor and Death Saves', () => {
  let gm: ClientSocket;
  let player: ClientSocket;
  let characterId: string;
  let playerTokenId: string;
  let npcTokenId: string;
  let statistTokenId: string;
  /** Every chat payload the player socket receives — the leak detector. */
  const playerChatTraffic: ChatMessageBroadcast[] = [];

  async function sheetOf(id: string): Promise<CpredCharacterData> {
    const sync = await roundTrip(gm);
    const character = sync.characters.find((c) => c.id === id);
    if (!character) throw new Error('character missing from sync');
    return character.data as CpredCharacterData;
  }

  async function roundTrip(socket: ClientSocket): Promise<StateSyncPayload> {
    const sync = waitFor<StateSyncPayload>(socket, 'state:sync');
    await emitAck(socket, 'state:request');
    return sync;
  }

  /** Rolls damage until the dice score a Critical Injury (or gives up). */
  async function rollUntilCritical(): Promise<number> {
    for (let attempt = 0; attempt < 25; attempt++) {
      const message = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
      const ack = data(
        await emitAck<{ messageId: number }>(gm, 'character:roll', {
          characterId,
          request: { kind: 'damage', weaponRowId: 'w-big' },
          visibility: 'public',
        }),
        'character:roll',
      );
      const broadcast = await message;
      if (broadcast.message.roll?.criticalDamage) return ack.messageId;
    }
    throw new Error('no critical damage in 25 rolls of 10k6');
  }

  it('sets the table: a wounded-able character with armor, a weapon and tokens', async () => {
    const gmConn = createSocket(gmCookie);
    const playerConn = createSocket(playerCookie);
    gm = gmConn.socket;
    player = playerConn.socket;
    player.on('chat:message', (payload: ChatMessageBroadcast) => playerChatTraffic.push(payload));
    await Promise.all([gmConn.firstSync, playerConn.firstSync]);

    const character = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Ziti', ownerId: playerId }),
      'character:create',
    );
    characterId = character.id;
    await emitAck(gm, 'character:update', {
      characterId,
      patch: {
        data: {
          weapons: [
            { id: 'w1', name: 'Zgrzyt-9', notes: '', damage: '3k6', ammo: '8', rof: '2' },
            { id: 'w-big', name: 'Grad', notes: '', damage: '10k6', ammo: '30', rof: '1' },
          ],
          armor: [
            {
              id: 'a1',
              name: 'Kurtka kuloodporna',
              notes: '',
              sp: 11,
              spCurrent: 11,
              location: 'body',
            },
            { id: 'a2', name: 'Hełm', notes: '', sp: 7, spCurrent: 7, location: 'head' },
          ],
        },
      },
    });

    const scene = data(await emitAck<SceneView>(gm, 'scene:create', { name: 'Zaułek' }), 'scene');
    // Stage 17: a fresh scene starts under fog, which would hide these
    // tokens from the player. This suite is not about fog — light it up.
    await emitAck(gm, 'scene:visibility', { sceneId: scene.id, visibility: 'open' });
    const activated = waitFor(player, 'scene:activate');
    await emitAck(gm, 'scene:activate', { sceneId: scene.id });
    await activated;

    playerTokenId = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId: scene.id,
        name: 'Ziti',
        x: 0,
        y: 0,
        ownerId: playerId,
        characterId,
      }),
      'token:create',
    ).id;
    npcTokenId = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId: scene.id,
        name: 'Bandzior',
        x: 200,
        y: 0,
        hp: { current: 25, max: 25 },
      }),
      'token:create',
    ).id;
    statistTokenId = npcTokenId;
    expect(statistTokenId).toBeTruthy();
  });

  it('lets the GM fill the missing Critical Injury table from the compendium editor', async () => {
    for (let roll = 2; roll <= 12; roll++) {
      const ack = await emitAck(gm, 'compendium:upsert', {
        entry: {
          category: 'criticalInjury',
          name: `Rana testowa ${roll}`,
          table: 'body',
          roll,
          description: `Efekt rany numer ${roll}.`,
          quickFix: 'Pierwsza pomoc PT 13',
          ...(roll === 2 ? { deathSavePenalty: 1 } : {}),
        },
      });
      expect(ack.ok).toBe(true);
    }
    const sync = await roundTrip(gm);
    const injuries = sync.compendium.entries.filter((e) => e.category === 'criticalInjury');
    expect(injuries).toHaveLength(11);
  });

  it('rolls weapon damage from the sheet and marks it applicable', async () => {
    const broadcast = waitFor<ChatMessageBroadcast>(player, 'chat:message');
    const ack = data(
      await emitAck<{ messageId: number }>(player, 'character:roll', {
        characterId,
        request: { kind: 'damage', weaponRowId: 'w1', location: 'head' },
        visibility: 'public',
      }),
      'character:roll',
    );
    const { message } = await broadcast;
    expect(message.id).toBe(ack.messageId);
    expect(message.roll?.notation).toBe('3d6');
    expect(message.roll?.title).toBe('Zgrzyt-9 — sam rzut obrażeń, bez ataku (Głowa)');
    expect(message.roll?.damage).toMatchObject({ location: 'head', locationLabel: 'Głowa' });
    // Damage is never a Check: a natural 10 must not explode (there is no d10).
    expect(message.roll?.critical).toBeUndefined();
  });

  it('applies damage: armor stops what it can, ablates, and HP follow the sheet', async () => {
    // A plain `/r` roll carries no damage metadata — applying it must fail.
    const chatRoll = waitForMessage(gm, (payload) => payload.message.roll?.notation === '6d6');
    await emitAck(gm, 'chat:send', { text: '/r 6d6 obrażenia' });
    const chatRollId = (await chatRoll).message.id;
    const rejected = await emitAck(gm, 'damage:apply', {
      messageId: chatRollId,
      tokenId: playerTokenId,
    });
    expect(rejected).toMatchObject({ ok: false, error: 'NOT_A_DAMAGE_ROLL' });

    // A real damage roll from the sheet, then applied to its own token.
    const rolled = data(
      await emitAck<{ messageId: number }>(gm, 'character:roll', {
        characterId,
        request: { kind: 'damage', weaponRowId: 'w1' },
        visibility: 'public',
      }),
      'character:roll',
    );
    const before = await sheetOf(characterId);
    const logged = waitForDamage(gm);
    const applied = await emitAck<{ messageId: number }>(gm, 'damage:apply', {
      messageId: rolled.messageId,
      tokenId: playerTokenId,
    });
    expect(applied.ok).toBe(true);
    const entry = (await logged).message.damage;
    expect(entry).toBeDefined();
    if (!entry) return;

    const after = await sheetOf(characterId);
    expect(entry.targetName).toBe('Ziti');
    expect(after.hpCurrent).toBe(before.hpCurrent - entry.hpLost);
    // 3k6 against SP 11 usually bounces; when it does, nothing ablates.
    const bodyArmor = after.armor.find((row) => row.id === 'a1');
    expect(bodyArmor?.spCurrent).toBe(entry.armor ? 10 : 11);
    expect(entry.hp).toEqual({
      before: before.hpCurrent,
      after: after.hpCurrent,
      max: 35,
    });
  });

  it('keeps a foreign target’s absolute HP away from players', async () => {
    const rolled = data(
      await emitAck<{ messageId: number }>(gm, 'character:roll', {
        characterId,
        request: { kind: 'damage', weaponRowId: 'w-big' },
        visibility: 'public',
      }),
      'character:roll',
    );
    const seenByPlayer = waitForDamage(player);
    const seenByGm = waitForDamage(gm);
    const appliedToNpc = await emitAck(gm, 'damage:apply', {
      messageId: rolled.messageId,
      tokenId: npcTokenId,
      armorSp: 4,
    });
    expect(appliedToNpc.ok).toBe(true);

    const gmEntry = (await seenByGm).message.damage;
    const playerEntry = (await seenByPlayer).message.damage;
    expect(gmEntry?.hp).toBeDefined();
    expect(gmEntry?.armorSp).toBe(4);
    // The player sees the hit but never the NPC's hit points.
    expect(playerEntry).toBeDefined();
    expect(playerEntry?.hp).toBeUndefined();
    expect(playerEntry?.characterId).toBeUndefined();
    expect(playerEntry?.damageThrough).toBe(gmEntry?.damageThrough);
    // Nothing in the whole player feed ever carried foreign HP.
    const npcEntries = playerChatTraffic
      .map((payload) => payload.message.damage)
      .filter((damage) => damage?.targetName === 'Bandzior');
    expect(npcEntries.length).toBeGreaterThan(0);
    expect(npcEntries.every((damage) => damage?.hp === undefined)).toBe(true);
  });

  it('draws a Critical Injury on two sixes and puts it on the sheet', async () => {
    const messageId = await rollUntilCritical();
    const logged = waitForDamage(gm);
    const appliedCrit = await emitAck(gm, 'damage:apply', { messageId, tokenId: playerTokenId });
    expect(appliedCrit.ok).toBe(true);
    const entry = (await logged).message.damage;
    expect(entry?.injury).toBeDefined();
    expect(entry?.bonusDamage).toBe(5);
    const sheet = await sheetOf(characterId);
    expect(sheet.criticalInjuries.map((injury) => injury.id)).toContain(entry?.injury?.id);
    expect(sheet.criticalInjuries[0]?.effect).toMatch(/^Efekt rany numer/);
  });

  /**
   * 29.08: dwie szóstki na kościach obrażeń przeciwko figurze bez karty
   * kończyły się zdaniem „ranę krytyczną rozegraj ręcznie". Figura z profilem
   * bojowym ma teraz gdzie ją trzymać — i nosi ją tym samym wierszem, co karta,
   * więc „Odcięta noga" naprawdę zabiera jej Unik.
   */
  describe('rana krytyczna u figury z profilem bojowym', () => {
    it('losuje ranę i zapisuje ją w profilu', async () => {
      await emitAck(gm, 'token:stat', {
        tokenId: npcTokenId,
        quick: {
          ref: 5,
          dex: 5,
          body: 5,
          will: 5,
          skillLevel: 4,
          evasion: 2,
          armorSp: 0,
          weaponId: null,
          weaponName: 'Pięści',
          weaponDamage: '1k6',
          ammoCurrent: 0,
          ammoMax: 0,
          hpCurrent: 25,
          hpMax: 25,
        },
      });
      const messageId = await rollUntilCritical();
      const logged = waitForDamage(gm);
      const ack = await emitAck(gm, 'damage:apply', { messageId, tokenId: npcTokenId });
      expect(ack.ok).toBe(true);
      const entry = (await logged).message.damage;
      expect(entry?.injury?.name).toMatch(/^Rana testowa/);
      expect(entry?.injuryNote).toBeUndefined();

      const sync = await roundTrip(gm);
      const token = sync.tokens.find((t) => t.id === npcTokenId);
      const card = sync.characters.find((entry) => entry.id === token?.characterId)?.data as
        CpredCharacterData | undefined;
      const wounds = (card?.criticalInjuries ?? []) as unknown as Record<string, unknown>[];
      expect(wounds.map((row) => row.name)).toContain(entry?.injury?.name);
    });

    it('wraca do zdania „rozegraj ręcznie", gdy figura nie ma nawet karty', async () => {
      await emitAck(gm, 'token:update', {
        tokenId: npcTokenId,
        patch: { characterId: null, hp: { current: 25, max: 25 } },
      });
      const messageId = await rollUntilCritical();
      const logged = waitForDamage(gm);
      await emitAck(gm, 'damage:apply', { messageId, tokenId: npcTokenId });
      const entry = (await logged).message.damage;
      expect(entry?.injury).toBeUndefined();
      expect(entry?.injuryNote).toContain('ranę krytyczną rozstrzyga MG');
    });
  });

  it('marks the wound thresholds on the token as HP fall', async () => {
    await emitAck(gm, 'token:update', {
      tokenId: playerTokenId,
      patch: { hp: { current: 10, max: 35 } },
    });
    const sync = await roundTrip(gm);
    const token = sync.tokens.find((t) => t.id === playerTokenId);
    expect(token?.statuses).toContain('seriously-wounded');

    await emitAck(gm, 'token:update', {
      tokenId: playerTokenId,
      patch: { hp: { current: 0, max: 35 } },
    });
    const dying = await roundTrip(gm);
    const dyingToken = dying.tokens.find((t) => t.id === playerTokenId);
    expect(dyingToken?.statuses).toContain('mortally-wounded');
    expect(dyingToken?.statuses).not.toContain('seriously-wounded');
  });

  it('rolls Death Saves that get harder each time', async () => {
    const presentation: string[] = [];
    const record = (event: string) => {
      if (event === 'chat:message' || event === 'character:upsert' || event === 'token:upsert') {
        presentation.push(event);
      }
    };
    player.onAny(record);
    const first = waitFor<ChatMessageBroadcast>(player, 'chat:message');
    await emitAck(player, 'character:roll', {
      characterId,
      request: { kind: 'deathSave' },
      visibility: 'public',
    });
    player.offAny(record);
    expect(presentation[0]).toBe('chat:message');
    expect(presentation).toContain('character:upsert');
    const firstRoll = (await first).message.roll;
    expect(firstRoll?.notation).toBe('1d10');
    expect(firstRoll?.title).toBe('Test Przeżywalności');
    expect(firstRoll?.outcome).toBeDefined();
    // Either the arithmetic, or the „natural 10 always dies" shortcut.
    expect(firstRoll?.outcome?.detail).toMatch(/próg BC|Naturalna 10/);

    const afterFirst = await sheetOf(characterId);
    expect(afterFirst.deathSaves).toBe(1);

    /*
     * The next save is „+1 per save already taken **plus** whatever the sheet's
     * Critical Injuries add" (RAW). Which injury the test above drew is a 2d6
     * roll, and one row of that table carries `deathSavePenalty: 1` — so the
     * expected modifier is *read off the sheet* rather than assumed to be 1.
     *
     * Assuming it is what made this test flake roughly once in eight full runs
     * (diagnosed and fixed in stage 14d): the failure was never a `waitFor`
     * race, it was the test disagreeing with the rules whenever the dice drew
     * the one injury that makes dying harder.
     */
    const injuryPenalty = afterFirst.criticalInjuries.reduce(
      (sum, injury) => sum + (injury.deathSavePenalty ?? 0),
      0,
    );
    const expectedModifier = afterFirst.deathSaves + injuryPenalty;

    const second = waitFor<ChatMessageBroadcast>(player, 'chat:message');
    await emitAck(player, 'character:roll', {
      characterId,
      request: { kind: 'deathSave' },
      visibility: 'public',
    });
    const secondRoll = (await second).message.roll;
    expect(secondRoll?.outcome?.detail).toMatch(new RegExp(`\\+ ${expectedModifier}|Naturalna 10`));
    const afterSecond = await sheetOf(characterId);
    expect(afterSecond.deathSaves).toBe(2);

    // Stabilizing (a single HP back) wipes the accumulated modifiers.
    await emitAck(gm, 'token:update', {
      tokenId: playerTokenId,
      patch: { hp: { current: 1, max: 35 } },
    });
    const stabilized = await sheetOf(characterId);
    expect(stabilized.deathSaves).toBe(0);
  });

  it('lets only the GM apply and undo damage', async () => {
    const rolled = data(
      await emitAck<{ messageId: number }>(player, 'character:roll', {
        characterId,
        request: { kind: 'damage', weaponRowId: 'w1' },
        visibility: 'public',
      }),
      'character:roll',
    );
    const denied = await emitAck(player, 'damage:apply', {
      messageId: rolled.messageId,
      tokenId: npcTokenId,
    });
    expect(denied).toMatchObject({ ok: false, error: 'FORBIDDEN' });
  });

  it('undoes an applied hit: HP, armor and the injury all come back', async () => {
    await emitAck(gm, 'character:update', {
      characterId,
      patch: {
        data: {
          hpCurrent: 35,
          criticalInjuries: [],
          armor: [
            {
              id: 'a1',
              name: 'Kurtka kuloodporna',
              notes: '',
              sp: 11,
              spCurrent: 11,
              location: 'body',
            },
          ],
        },
      },
    });
    const before = await sheetOf(characterId);
    const messageId = await rollUntilCritical();
    const logged = waitForDamage(gm);
    const applied = data(
      await emitAck<{ messageId: number }>(gm, 'damage:apply', {
        messageId,
        tokenId: playerTokenId,
      }),
      'damage:apply',
    );
    const entry = (await logged).message.damage;
    const hurt = await sheetOf(characterId);
    expect(hurt.hpCurrent).toBeLessThan(before.hpCurrent);
    expect(hurt.criticalInjuries).toHaveLength(1);

    const updated = waitFor<ChatMessageBroadcast>(gm, 'chat:update');
    const undone = await emitAck(gm, 'damage:undo', { messageId: applied.messageId });
    expect(undone.ok).toBe(true);
    const updatedEntry = (await updated).message.damage;
    expect(updatedEntry?.undone).toBe(true);
    expect(updatedEntry?.undoneByName).toBe('MG');

    const restored = await sheetOf(characterId);
    expect(restored.hpCurrent).toBe(before.hpCurrent);
    expect(restored.criticalInjuries).toHaveLength(0);
    expect(restored.armor.find((row) => row.id === 'a1')?.spCurrent).toBe(11);
    expect(entry?.injury).toBeDefined();

    // A second undo of the same entry is refused rather than applied twice.
    const again = await emitAck(gm, 'damage:undo', { messageId: applied.messageId });
    expect(again).toMatchObject({ ok: false, error: 'ALREADY_UNDONE' });
  });

  /**
   * Etap 79g1 (G1, #89, s. 363): Pancerz podskórny to wiersze pancerza głowy
   * i korpusu. Lokacja liczy najwyższą OB, a trafienie zdziera każde jej źródło
   * naraz; „Cofnij” oddaje OB wszystkim.
   */
  it('79g1: trafienie w korpus zdziera kurtkę i Pancerz podskórny, „Cofnij” oddaje oba', async () => {
    await emitAck(gm, 'character:update', {
      characterId,
      patch: {
        data: {
          hpCurrent: 35,
          criticalInjuries: [],
          cyberware: [
            {
              id: 'cw-sub',
              name: 'Pancerz podskórny',
              notes: '',
              compendiumId: 'cyberware.pancerz-podskorny',
              type: 'external',
              install: 'hospital',
            },
          ],
          armor: [
            {
              id: 'a1',
              name: 'Kurtka kuloodporna',
              notes: '',
              sp: 12,
              spCurrent: 12,
              location: 'body',
            },
          ],
        },
      },
    });
    const before = await sheetOf(characterId);
    expect(
      before.armor
        .map((row) => [row.id, row.sp])
        .sort(([a], [b]) => String(a).localeCompare(String(b))),
    ).toEqual([
      ['a1', 12],
      ['chrome:cw-sub/body', 11],
      ['chrome:cw-sub/head', 11],
    ]);

    const rolled = data(
      await emitAck<{ messageId: number }>(gm, 'character:roll', {
        characterId,
        request: { kind: 'damage', weaponRowId: 'w-big', location: 'body' },
        visibility: 'public',
      }),
      'character:roll',
    );
    const logged = waitForDamage(gm);
    const applied = data(
      await emitAck<{ messageId: number }>(gm, 'damage:apply', {
        messageId: rolled.messageId,
        tokenId: playerTokenId,
      }),
      'damage:apply',
    );
    const entry = (await logged).message.damage;
    // 10k6 przeciw OB 12 — przebija zawsze, poza dziesięcioma jedynkami.
    expect(entry?.armor).toMatchObject({ rowId: 'a1', before: 12, after: 11 });
    expect(entry?.armorAlso).toEqual([
      { rowId: 'chrome:cw-sub/body', name: 'Pancerz podskórny', before: 11, after: 10 },
    ]);
    const hurt = await sheetOf(characterId);
    expect(hurt.armor.find((row) => row.id === 'chrome:cw-sub/body')?.spCurrent).toBe(10);
    expect(hurt.armor.find((row) => row.id === 'chrome:cw-sub/head')?.spCurrent).toBe(11);

    await emitAck(gm, 'damage:undo', { messageId: applied.messageId });
    const restored = await sheetOf(characterId);
    expect(restored.armor.find((row) => row.id === 'a1')?.spCurrent).toBe(12);
    expect(restored.armor.find((row) => row.id === 'chrome:cw-sub/body')?.spCurrent).toBe(11);

    await emitAck(gm, 'character:update', {
      characterId,
      patch: { data: { cyberware: [], criticalInjuries: [] } },
    });
    const cleared = await sheetOf(characterId);
    expect(cleared.armor.map((row) => row.id)).toEqual(['a1']);
  });

  /**
   * #26: druga „Zastosuj" tej samej karty na tym samym celu odejmowała PW drugi
   * raz i losowała nową Ranę Krytyczną. Karta trafia cel raz — dopiero „Cofnij"
   * pozwala rozliczyć ją od nowa — a dwa kliknięcia naraz dają jedno trafienie.
   */
  it('applies one damage card to one target once (#26)', async () => {
    await emitAck(gm, 'character:update', {
      characterId,
      patch: { data: { hpCurrent: 35, criticalInjuries: [], armor: [] } },
    });
    const messageId = await rollUntilCritical();
    const [first, second] = await Promise.all([
      emitAck<{ messageId: number }>(gm, 'damage:apply', { messageId, tokenId: playerTokenId }),
      emitAck<{ messageId: number }>(gm, 'damage:apply', { messageId, tokenId: playerTokenId }),
    ]);
    expect([first.ok, second.ok].sort()).toEqual([false, true]);
    expect(first.ok ? second : first).toEqual({ ok: false, error: 'DAMAGE_ALREADY_APPLIED' });
    const hurt = await sheetOf(characterId);
    expect(hurt.criticalInjuries).toHaveLength(1);

    const again = await emitAck(gm, 'damage:apply', { messageId, tokenId: playerTokenId });
    expect(again).toEqual({ ok: false, error: 'DAMAGE_ALREADY_APPLIED' });
    expect((await sheetOf(characterId)).hpCurrent).toBe(hurt.hpCurrent);

    const applied = data(first.ok ? first : second, 'damage:apply');
    expect((await emitAck(gm, 'damage:undo', { messageId: applied.messageId })).ok).toBe(true);
    const redo = data(
      await emitAck<{ messageId: number }>(gm, 'damage:apply', {
        messageId,
        tokenId: playerTokenId,
      }),
      'damage:apply',
    );
    expect((await emitAck(gm, 'damage:undo', { messageId: redo.messageId })).ok).toBe(true);
  });

  /**
   * 29.08: „Pęknięta czaszka — pomnóż obrażenia głowy, które przejdą przez OB
   * pancerza, x 3 (a nie x 2)" (s. 188). Do tej sesji `CPRED_HEAD_DAMAGE_
   * MULTIPLIER` było stałą 2, a cały efekt rany stał w prozie wpisu.
   */
  describe('pęknięta czaszka mnoży trafienia w głowę ×3', () => {
    /** Rzuca w głowę i rozlicza, zwracając wpis z karty czatu. */
    async function hitTheHead(): Promise<DamageLogEntry> {
      const rolled = data(
        await emitAck<{ messageId: number }>(gm, 'character:roll', {
          characterId,
          request: { kind: 'damage', weaponRowId: 'w1', location: 'head' },
          visibility: 'public',
        }),
        'character:roll',
      );
      const logged = waitForDamage(gm);
      await emitAck(gm, 'damage:apply', {
        messageId: rolled.messageId,
        tokenId: playerTokenId,
        armorSp: 0,
      });
      const entry = (await logged).message.damage;
      if (!entry) throw new Error('brak wpisu obrażeń');
      return entry;
    }

    it('mnoży ×2, dopóki czaszka jest cała', async () => {
      await emitAck(gm, 'character:update', {
        characterId,
        patch: { data: { hpCurrent: 35, criticalInjuries: [] } },
      });
      const entry = await hitTheHead();
      expect(entry.doubled).toBe(true);
      expect(entry.headMultiplier).toBeUndefined();
      expect(entry.damageThrough).toBe(entry.damageRolled * 2);
    });

    it('mnoży ×3, gdy cel nosi już pękniętą czaszkę', async () => {
      await emitAck(gm, 'character:update', {
        characterId,
        patch: {
          data: {
            hpCurrent: 35,
            criticalInjuries: [
              {
                id: 'injury.head-pekknieta-czaszka',
                name: 'Pęknięta czaszka',
                effect: 'Pomnóż obrażenia głowy ×3.',
                headDamageMultiplier: 3,
              },
            ],
          },
        },
      });
      const entry = await hitTheHead();
      expect(entry.headMultiplier).toBe(3);
      expect(entry.damageThrough).toBe(entry.damageRolled * 3);
      await emitAck(gm, 'character:update', {
        characterId,
        patch: { data: { hpCurrent: 35, criticalInjuries: [] } },
      });
    });
  });

  /**
   * Rana nadana ręką MG (sesja naprawcza 22.08).
   *
   * Do tej pory rana wchodziła na kartę **wyłącznie** z rzutu z dwiema szóstkami
   * (1/36) albo z nietrafionego testu amunicji z 16h, a karta postaci potrafiła
   * je tylko usuwać — MG nie miał czym złamać komuś ręki fabularnie, choć RAW
   * mu na to pozwala.
   */
  describe('the GM assigns a Critical Injury by hand', () => {
    async function injuryEntryId(roll: number): Promise<string> {
      const sync = await roundTrip(gm);
      const entry = sync.compendium.entries.find(
        (row) => row.category === 'criticalInjury' && row.name === `Rana testowa ${roll}`,
      );
      if (!entry) throw new Error('brak rany testowej w kompendium');
      return entry.id;
    }

    it('puts the wound on the sheet with its full effect and posts an undoable card', async () => {
      await emitAck(gm, 'character:update', {
        characterId,
        patch: { data: { hpCurrent: 35, criticalInjuries: [] } },
      });
      // Rana 2 jest jedyną z dopłatą do Testu Przeżywalności — na niej widać,
      // że wchodzi z pełnymi liczbami, a nie jako sama nazwa.
      const injuryId = await injuryEntryId(2);

      const logged = waitForDamage(gm);
      expect(await emitAck(gm, 'character:injury', { characterId, injuryId })).toEqual({
        ok: true,
      });
      const card = (await logged).message.damage;
      expect(card?.injury?.id).toBe(injuryId);
      expect(card?.injuryNote).toContain('MG');
      // Nadanie rany nie jest obrażeniami: punkty życia zostają tam, gdzie były.
      expect(card?.hpLost).toBe(0);

      const hurt = await sheetOf(characterId);
      expect(hurt.hpCurrent).toBe(35);
      expect(hurt.criticalInjuries).toHaveLength(1);
      expect(hurt.criticalInjuries[0]?.deathSavePenalty).toBe(1);
      // Prowieniencja (naprawa 31.08): nikt nie rzucał, więc wiersz nie niesie
      // wyniku 2k6 — niesie znacznik, z którego karta robi chip „nadana".
      expect(hurt.criticalInjuries[0]?.rolled).toBeUndefined();
      expect(hurt.criticalInjuries[0]?.assigned).toBe(true);

      // „Cofnij" działa na tej karcie tak samo jak na karcie z rzutu.
      const messageId = (await logged).message.id;
      expect(await emitAck(gm, 'damage:undo', { messageId })).toEqual({ ok: true });
      expect((await sheetOf(characterId)).criticalInjuries).toHaveLength(0);
    });

    it('refuses a wound the character already has, an unknown one, and a player asking', async () => {
      const injuryId = await injuryEntryId(3);
      expect(await emitAck(gm, 'character:injury', { characterId, injuryId })).toEqual({
        ok: true,
      });
      expect(await emitAck(gm, 'character:injury', { characterId, injuryId })).toMatchObject({
        ok: false,
        error: 'INJURY_ALREADY_THERE',
      });
      expect(
        await emitAck(gm, 'character:injury', { characterId, injuryId: 'injury.nie-ma' }),
      ).toMatchObject({ ok: false, error: 'UNKNOWN_INJURY' });
      // Broń nie jest raną — kategoria wpisu decyduje, nie sama obecność id.
      expect(
        await emitAck(gm, 'character:injury', { characterId, injuryId: 'weapon.zgrzyt-9' }),
      ).toMatchObject({ ok: false, error: 'UNKNOWN_INJURY' });
      expect(await emitAck(player, 'character:injury', { characterId, injuryId })).toMatchObject({
        ok: false,
        error: 'FORBIDDEN',
      });

      await emitAck(gm, 'character:update', {
        characterId,
        patch: { data: { criticalInjuries: [] } },
      });
    });
  });

  /**
   * 17.10.2026 (decyzje MG): Śmiertelnie Ranny gra swoją turę, ale dopiero po
   * Teście Przeżywalności (s. 187), a każde trafienie atakiem daje mu Ranę
   * Krytyczną i +1 do kolejnych Testów.
   */
  describe('Śmiertelnie Ranny', () => {
    async function dying(): Promise<void> {
      await emitAck(gm, 'character:update', {
        characterId,
        patch: {
          data: { hpCurrent: 0, criticalInjuries: [], armor: [], deathSaves: 0, deathSaveHits: 0 },
        },
      });
      // Earlier saves in this suite may have failed — nobody here is dead yet.
      await emitAck(gm, 'token:update', {
        tokenId: playerTokenId,
        patch: { statuses: ['mortally-wounded'] },
      });
    }

    it('takes a Critical Injury and +1 from an attack, and „Cofnij" takes both back', async () => {
      await dying();
      const rolled = data(
        await emitAck<{ messageId: number }>(gm, 'character:roll', {
          characterId,
          request: { kind: 'damage', weaponRowId: 'w1' },
          visibility: 'public',
        }),
        'character:roll',
      );
      const logged = waitForMessage(
        gm,
        (payload) => payload.message.damage?.sourceMessageId === rolled.messageId,
      );
      const applied = data(
        await emitAck<{ messageId: number }>(gm, 'damage:apply', {
          messageId: rolled.messageId,
          tokenId: playerTokenId,
        }),
        'damage:apply',
      );
      const entry = (await logged).message.damage;
      expect(entry?.mortalHit).toBe(true);
      const mortalInjury = entry?.injuryMortal;
      expect(mortalInjury).toBeDefined();
      const hurt = await sheetOf(characterId);
      expect(hurt.deathSaveHits).toBe(1);
      expect(hurt.criticalInjuries.map((row) => row.id)).toContain(mortalInjury!.id);

      expect(await emitAck(gm, 'damage:undo', { messageId: applied.messageId })).toEqual({
        ok: true,
      });
      const restored = await sheetOf(characterId);
      expect(restored.deathSaveHits).toBe(0);
      expect(restored.criticalInjuries.map((row) => row.id)).not.toContain(mortalInjury!.id);
    });

    it('refuses a Death Save to a character who is not dying', async () => {
      await emitAck(gm, 'character:update', { characterId, patch: { data: { hpCurrent: 30 } } });
      expect(
        await emitAck(player, 'character:roll', {
          characterId,
          request: { kind: 'deathSave' },
          visibility: 'public',
        }),
      ).toMatchObject({ ok: false, error: 'NOT_MORTALLY_WOUNDED' });
    });

    it('opens the turn owing the save: no Action, no ending the turn, and one roll only', async () => {
      await dying();
      const sceneId = (await roundTrip(gm)).tokens.find((t) => t.id === playerTokenId)!.sceneId;
      const combat = data(
        await emitAck<CombatView>(gm, 'combat:start', { sceneId, tokenIds: [playerTokenId] }),
        'combat:start',
      );
      try {
        await emitAck(gm, 'combat:set-initiative', {
          combatantId: combat.combatants[0]!.id,
          initiative: 10,
        });
        await emitAck(gm, 'combat:next', {});
        const owing = (await roundTrip(player)).combat?.combatants[0]?.turn;
        expect(owing?.pendingRoll?.id).toBe('deathSave');

        expect(await emitAck(player, 'combat:action', { actionId: 'move' })).toMatchObject({
          ok: false,
        });
        expect(await emitAck(player, 'combat:next', {})).toMatchObject({
          ok: false,
          error: 'DEATH_SAVE_PENDING',
        });

        const save = {
          characterId,
          request: { kind: 'deathSave' },
          visibility: 'public',
        };
        expect((await emitAck(player, 'character:roll', save)).ok).toBe(true);
        expect((await sheetOf(characterId)).deathSaves).toBe(1);
        const settled = (await roundTrip(player)).combat?.combatants[0]?.turn;
        expect(settled?.pendingRoll).toBeUndefined();
        expect(await emitAck(player, 'character:roll', save)).toMatchObject({
          ok: false,
          error: 'DEATH_SAVE_NOT_DUE',
        });
      } finally {
        await emitAck(gm, 'combat:end', { sceneId });
      }
    });

    it('hands the turn on once an unconscious character has thrown the save', async () => {
      await dying();
      await emitAck(gm, 'token:update', {
        tokenId: playerTokenId,
        patch: { statuses: ['mortally-wounded', 'unconscious'] },
      });
      const sceneId = (await roundTrip(gm)).tokens.find((t) => t.id === playerTokenId)!.sceneId;
      const combat = data(
        await emitAck<CombatView>(gm, 'combat:start', { sceneId, tokenIds: [playerTokenId] }),
        'combat:start',
      );
      try {
        await emitAck(gm, 'combat:set-initiative', {
          combatantId: combat.combatants[0]!.id,
          initiative: 10,
        });
        await emitAck(gm, 'combat:next', {});
        // Still owing the save, the unconscious turn waits for the cup.
        expect((await roundTrip(player)).combat?.round).toBe(1);
        const forfeit = waitForMessage(gm, (p) => p.message.action?.actionId === 'turn-forfeit');
        expect(
          (
            await emitAck(player, 'character:roll', {
              characterId,
              request: { kind: 'deathSave' },
              visibility: 'public',
            })
          ).ok,
        ).toBe(true);
        const note = (await forfeit).message.action?.note;
        expect(note).toMatch(/^(Nieprzytomny|Martwy)$/);
        const after = (await roundTrip(player)).combat;
        // A failed save leaves nobody in play — the dead get no next turn.
        if (note === 'Martwy') expect(after?.activeCombatantId).toBeNull();
        else expect(after?.round).toBe(2);
      } finally {
        await emitAck(gm, 'combat:end', { sceneId });
        await emitAck(gm, 'token:update', { tokenId: playerTokenId, patch: { statuses: [] } });
      }
    });

    it('throws the save itself for an NPC nobody owns, behind the GM screen', async () => {
      const npc = data(
        await emitAck<CharacterView>(gm, 'character:create', { name: 'Gangus' }),
        'character:create',
      );
      await emitAck(gm, 'character:update', {
        characterId: npc.id,
        patch: { data: { hpCurrent: 0 } },
      });
      const sceneId = (await roundTrip(gm)).tokens.find((t) => t.id === playerTokenId)!.sceneId;
      const npcToken = data(
        await emitAck<TokenView>(gm, 'token:create', {
          sceneId,
          name: 'Gangus',
          x: 400,
          y: 0,
          characterId: npc.id,
        }),
        'token:create',
      );
      const combat = data(
        await emitAck<CombatView>(gm, 'combat:start', { sceneId, tokenIds: [npcToken.id] }),
        'combat:start',
      );
      try {
        await emitAck(gm, 'combat:set-initiative', {
          combatantId: combat.combatants[0]!.id,
          initiative: 10,
        });
        const before = playerChatTraffic.length;
        const card = waitForMessage(gm, (p) => p.message.roll?.title === 'Test Przeżywalności');
        await emitAck(gm, 'combat:next', {});
        expect((await card).message.roll?.outcome).toBeDefined();
        expect((await sheetOf(npc.id)).deathSaves).toBe(1);
        const turn = (await roundTrip(gm)).combat?.combatants[0]?.turn;
        expect(turn?.pendingRoll).toBeUndefined();
        // The card prints the BODY it was judged against — the player never gets it.
        expect(
          playerChatTraffic
            .slice(before)
            .some((p) => p.message.roll?.title === 'Test Przeżywalności'),
        ).toBe(false);
      } finally {
        await emitAck(gm, 'combat:end', { sceneId });
      }
    });
  });
});
