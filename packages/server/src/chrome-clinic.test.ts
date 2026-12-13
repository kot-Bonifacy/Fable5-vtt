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
  ChromeOfferResult,
  ChromeOperateResult,
  CpredCharacterData,
  CpredGearRow,
  ExchangeCounterpartsResult,
  SceneView,
  SocketAck,
  StateSyncPayload,
  TokenView,
} from '@vtt/shared';
import { CYBERWARE_INSTALL_COST, HUMANITY_THERAPY_DEFINITIONS, ITEM_ROWS_MAX } from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';

/**
 * Chrom u Medyka (etap 77a), na żywych gniazdach.
 *
 * Kowal (gracz Marek) stoi przy Doktor Wróbel (NPC, „Przyjmuje pacjentów”,
 * sklep z kategorią „Cyborgizacje”) i przy Iskrze (Medyczka graczki Oli).
 * U Wróbel: wszczep z półki z Testem montażu z jej karty, montaż z plecaka za
 * robociznę, wyjęcie do Wyposażenia (najpierw opcje), terapia z Testem
 * Technologii Medycznej. U Iskry: zamówienie czeka na „Operuję” Oli, a Iskra bez
 * Technologii Medycznej terapii nie prowadzi. Kości — `VTT_DICE_SCRIPT`.
 */

const TEST_DB = `./.test-${randomBytes(6).toString('hex')}.db`;
const GM_PASSWORD = 'test-haslo';
const PX_PER_M = 50;
const DICE = join(mkdtempSync(join(tmpdir(), 'vtt-chrome-dice-')), 'dice.txt');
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
const cookies: Record<'gm' | 'marek' | 'ola', string> = { gm: '', marek: '', ola: '' };
const userIds: Record<'marek' | 'ola', string> = { marek: '', ola: '' };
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
  cookies.gm = cookieOf(login.headers['set-cookie']);
  const campaignRes = await built.app.inject({
    method: 'POST',
    url: '/api/campaigns',
    headers: { cookie: cookies.gm },
    payload: { name: 'Chrom u Medyka' },
  });
  const campaignId = (campaignRes.json() as { id: string }).id;
  for (const name of ['Marek', 'Ola'] as const) {
    const join = await built.app.inject({
      method: 'POST',
      url: await joinUrl(built, campaignId, name),
    });
    const key = name.toLowerCase() as 'marek' | 'ola';
    cookies[key] = cookieOf(join.headers['set-cookie']);
    userIds[key] = (join.json() as { user: { id: string } }).user.id;
  }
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

const EYE = 'cyberware.oko-przykladowe';
const LENS = 'cyberware.wkladka-teleoptyczna';
const CHIP = 'cyberware.czip-umiejetnosci';
const PAIRED_FILTER = 'cyberware.filtr-kolorow-przykladowy';

describe('chrom u Medyka (77a)', () => {
  let gm: ClientSocket;
  let marek: ClientSocket;
  let ola: ClientSocket;
  let wrobelId: string;
  let iskraId: string;
  let kowalId: string;
  let wrobelTokenId: string;
  let iskraTokenId: string;
  let kowalTokenId: string;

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
    emp: 6,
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

  async function update(characterId: string, patch: Partial<CpredCharacterData>): Promise<void> {
    const ack = await emitAck(gm, 'character:update', { characterId, patch: { data: patch } });
    expect(ack.ok, JSON.stringify(ack)).toBe(true);
  }

  function offer(surgeonTokenId: string, socket = marek): Promise<SocketAck<ChromeOfferResult>> {
    return emitAck<ChromeOfferResult>(socket, 'chrome:offer', {
      surgeonTokenId,
      characterId: kowalId,
    });
  }

  function operate(
    surgeonTokenId: string,
    itemId: string,
    expectPrice: number,
    bodySlot?: string,
  ): Promise<SocketAck<ChromeOperateResult>> {
    return emitAck<ChromeOperateResult>(marek, 'chrome:operate', {
      surgeonTokenId,
      characterId: kowalId,
      itemId,
      expectPrice,
      ...(bodySlot ? { bodySlot } : {}),
    });
  }

  async function priceOf(surgeonTokenId: string, itemId: string): Promise<number> {
    const item = data(await offer(surgeonTokenId), 'chrome:offer').items.find(
      (row) => row.id === itemId,
    );
    if (!item) throw new Error(`no ${itemId} in offer`);
    return item.price;
  }

  it('stawia Wróbel (NPC ze sklepem chromu), Iskrę (Medyczka Oli) i Kowala (Marek) obok', async () => {
    const conns = {
      gm: createSocket(cookies.gm),
      marek: createSocket(cookies.marek),
      ola: createSocket(cookies.ola),
    };
    gm = conns.gm.socket;
    marek = conns.marek.socket;
    ola = conns.ola.socket;
    await Promise.all(Object.values(conns).map((conn) => conn.firstSync));

    const create = async (name: string, ownerId?: string) =>
      data(
        await emitAck<CharacterView>(gm, 'character:create', {
          name,
          ...(ownerId ? { ownerId } : {}),
        }),
        'character:create',
      ).id;
    wrobelId = await create('Doktor Wróbel');
    kowalId = await create('Kowal', userIds.marek);
    iskraId = await create('Iskra', userIds.ola);
    // Wróbel: TECH 8, Chirurgia 4 pkt (poziom 8), Farmaceutyki 2 + Kriosystemy 2
    // (Technologia Medyczna 4).
    await update(wrobelId, {
      roleId: 'medtech',
      roleAbilityRank: 8,
      medicine: { surgery: 4, pharma: 2, cryo: 2 },
      stats: STATS,
      medicalService: true,
    });
    // Iskra: Chirurgia 3 pkt (poziom 6), bez Technologii Medycznej.
    await update(iskraId, {
      roleId: 'medtech',
      roleAbilityRank: 3,
      medicine: { surgery: 3 },
      stats: STATS,
    });
    await update(kowalId, { stats: STATS, humanityCurrent: 40 });
    await setEddies(kowalId, 100_000);
    expect(
      (
        await emitAck(gm, 'merchant:config', {
          characterId: wrobelId,
          merchant: { open: true },
          assortment: { base: 1, categories: { cyberware: 4 } },
        })
      ).ok,
    ).toBe(true);

    const sceneId = data(
      await emitAck<SceneView>(gm, 'scene:create', { name: 'Klinika' }),
      'scene:create',
    ).id;
    await emitAck(gm, 'scene:visibility', { sceneId, visibility: 'open' });
    await emitAck(gm, 'scene:activate', { sceneId });
    const token = async (
      name: string,
      x: number,
      y: number,
      characterId: string,
      ownerId?: string,
    ) =>
      data(
        await emitAck<TokenView>(gm, 'token:create', {
          sceneId,
          name,
          x: x * PX_PER_M,
          y: y * PX_PER_M,
          characterId,
          ...(ownerId ? { ownerId } : {}),
        }),
        'token:create',
      ).id;
    wrobelTokenId = await token('Doktor Wróbel', 0, 0, wrobelId);
    kowalTokenId = await token('Kowal', 1, 0, kowalId, userIds.marek);
    iskraTokenId = await token('Iskra', 1, 1, iskraId, userIds.ola);

    const tokens = (await sync(marek)).tokens;
    const flag = (id: string) => tokens.find((row) => row.id === id)?.chromeClinic;
    expect(flag(wrobelTokenId)).toBe(true);
    expect(flag(iskraTokenId)).toBe(true);
    expect(flag(kowalTokenId)).toBe(false);
  });

  it('gracz nie wszczepia i nie leczy się sam — tylko u Medyka (czipy: cyberware.test.ts)', async () => {
    for (const payload of [
      { action: 'install', entryId: EYE, bodySlot: 'eyeRight' },
      { action: 'install', entryId: EYE, bodySlot: 'eyeRight', payment: 'installOnly' },
      { action: 'therapy', therapy: 'ordinary' },
    ]) {
      expect(
        await emitAck(marek, 'character:cyberware', { characterId: kowalId, ...payload }),
      ).toEqual({ ok: false, error: 'CHROME_AT_MEDTECH' });
    }
  });

  it('oferta Wróbel: półka z ceną sklepu, pudełka do wyboru, terapie; bez zatwierdzania', async () => {
    const result = data(await offer(wrobelTokenId), 'chrome:offer');
    expect(result).toMatchObject({
      surgeonName: 'Doktor Wróbel',
      patientName: 'Kowal',
      eddies: 100_000,
      approval: false,
    });
    const eye = result.items.find((item) => item.id === `shelf:${EYE}`);
    expect(eye).toMatchObject({ service: 'shelf', dv: 15, place: 'Klinika' });
    expect(eye?.slots?.map((choice) => choice.slot)).toEqual(['eyeRight', 'eyeLeft']);
    // Wkładka bez cyberoka: na półce jest, ale wyszarzona.
    expect(result.items.find((item) => item.id === `shelf:${LENS}`)?.blocked).toBe(
      'MISSING_FOUNDATION',
    );
    expect(result.items.filter((item) => item.service === 'therapy')).toHaveLength(2);
    expect(result.items.some((item) => item.service === 'backpack')).toBe(false);
  });

  it('odmawia: za daleko, inna cena niż w oknie, bez wybranego oka, brak gotówki', async () => {
    const price = await priceOf(wrobelTokenId, `shelf:${EYE}`);
    await emitAck(gm, 'token:move', { tokenId: kowalTokenId, x: 9 * PX_PER_M, y: 0, final: true });
    expect(await offer(wrobelTokenId)).toMatchObject({ ok: false, error: 'CHROME_OUT_OF_REACH' });
    await emitAck(gm, 'token:move', { tokenId: kowalTokenId, x: 1 * PX_PER_M, y: 0, final: true });

    expect(await operate(wrobelTokenId, `shelf:${EYE}`, price + 1, 'eyeRight')).toMatchObject({
      ok: false,
      error: 'QUOTE_CHANGED',
    });
    expect(await operate(wrobelTokenId, `shelf:${EYE}`, price)).toMatchObject({
      ok: false,
      error: 'BODY_SLOT_REQUIRED',
    });
    expect(await operate(wrobelTokenId, `shelf:${EYE}`, price, 'armLeft')).toMatchObject({
      ok: false,
      error: 'BODY_SLOT_MISMATCH',
    });
    await setEddies(kowalId, price - 1);
    expect(await operate(wrobelTokenId, `shelf:${EYE}`, price, 'eyeRight')).toMatchObject({
      ok: false,
      error: 'NOT_ENOUGH_EDDIES',
    });
    await setEddies(kowalId, 100_000);
    expect((await sheetOf(kowalId)).cyberware).toHaveLength(0);
    expect((await sheetOf(wrobelId)).eddies).toBe(0);
  });

  it('z półki: Test montażu z karty Wróbel, wszczep w wybranym oku, pieniądze na jej kartę', async () => {
    const price = await priceOf(wrobelTokenId, `shelf:${EYE}`);
    // Test: 5 + TECH 8 + Chirurgia 8 = 21 > 15; Utrata Człowieczeństwa 2k6: 3 + 3.
    scriptDice([5, 3, 3]);
    const chat = collectChat(marek);
    const ack = await operate(wrobelTokenId, `shelf:${EYE}`, price, 'eyeRight');
    expect(ack).toMatchObject({ ok: true, data: { pending: false } });
    await new Promise((done) => setTimeout(done, 300));
    chat.stop();

    const kowal = await sheetOf(kowalId);
    expect(kowal.cyberware).toHaveLength(1);
    expect(kowal.cyberware[0]).toMatchObject({ compendiumId: EYE, bodySlot: 'eyeRight' });
    expect(kowal.humanityCurrent).toBe(34);
    expect(kowal.eddies).toBe(100_000 - price);
    expect((await sheetOf(wrobelId)).eddies).toBe(price);
    const rolls = chat.messages.filter((row) => row.kind === 'roll');
    expect(rolls.map((row) => [row.roll?.title, row.roll?.actor])).toEqual([
      ['Montaż — Cyberoko przykładowe', 'Doktor Wróbel'],
      ['Utrata Człowieczeństwa — Cyberoko przykładowe', 'Kowal'],
    ]);
  });

  it('z plecaka: robocizna s. 375, znaleziony wszczep schodzi z Wyposażenia', async () => {
    const gear: CpredGearRow[] = [
      { id: 'lens1', name: 'Wkładka teleoptyczna', notes: '', compendiumId: LENS, qty: 1 },
    ];
    await update(kowalId, { gear } as Partial<CpredCharacterData>);
    const result = data(await offer(wrobelTokenId), 'chrome:offer');
    const lens = result.items.find((item) => item.id === `gear:${LENS}`);
    expect(lens).toMatchObject({
      service: 'backpack',
      qty: 1,
      price: CYBERWARE_INSTALL_COST.clinic,
    });
    // Wolne jest tylko prawe oko — lewe nie ma podstawy.
    expect(lens?.slots).toEqual([
      { slot: 'eyeRight', refusal: null, slotsUsed: 0, slotsCapacity: 3 },
      { slot: 'eyeLeft', refusal: 'MISSING_FOUNDATION' },
    ]);

    const before = await sheetOf(kowalId);
    const wrobelBefore = (await sheetOf(wrobelId)).eddies;
    scriptDice([5, 2]);
    expect(
      await operate(wrobelTokenId, `gear:${LENS}`, CYBERWARE_INSTALL_COST.clinic, 'eyeRight'),
    ).toMatchObject({ ok: true, data: { pending: false } });
    const kowal = await sheetOf(kowalId);
    expect(kowal.gear.some((row) => row.compendiumId === LENS)).toBe(false);
    expect(kowal.cyberware.map((row) => row.compendiumId)).toEqual([EYE, LENS]);
    expect(kowal.eddies).toBe(before.eddies - CYBERWARE_INSTALL_COST.clinic);
    expect((await sheetOf(wrobelId)).eddies).toBe(wrobelBefore + CYBERWARE_INSTALL_COST.clinic);
  });

  it('wyjęcie: najpierw opcje; wkładka wraca do Wyposażenia za robociznę, bez Testu', async () => {
    const kowal = await sheetOf(kowalId);
    const eyeRow = kowal.cyberware.find((row) => row.compendiumId === EYE)!;
    const lensRow = kowal.cyberware.find((row) => row.compendiumId === LENS)!;
    const result = data(await offer(wrobelTokenId), 'chrome:offer');
    expect(result.items.find((item) => item.id === `remove:${eyeRow.id}`)?.blocked).toBe(
      'HAS_OPTIONS',
    );
    expect(
      await operate(wrobelTokenId, `remove:${eyeRow.id}`, CYBERWARE_INSTALL_COST.clinic),
    ).toMatchObject({ ok: false, error: 'HAS_OPTIONS' });

    const chat = collectChat(marek);
    expect(
      await operate(wrobelTokenId, `remove:${lensRow.id}`, CYBERWARE_INSTALL_COST.clinic),
    ).toMatchObject({ ok: true });
    await new Promise((done) => setTimeout(done, 300));
    chat.stop();
    const after = await sheetOf(kowalId);
    expect(after.cyberware.map((row) => row.compendiumId)).toEqual([EYE]);
    expect(after.gear.filter((row) => row.compendiumId === LENS)).toHaveLength(1);
    expect(after.humanityCurrent).toBe(kowal.humanityCurrent);
    expect(after.eddies).toBe(kowal.eddies - CYBERWARE_INSTALL_COST.clinic);
    const card = chat.messages.find((row) => row.kind === 'roll');
    expect(card?.roll?.outcome?.label).toBe('Wszczep wyjęty do Wyposażenia');
  });

  it('kupione w Kompendium: operacja w cenie (MG 13.12) — 0 ed u Medyka, także po oblanym Teście', async () => {
    const start = await sheetOf(kowalId);
    const lensRows = async () =>
      (await sheetOf(kowalId)).gear
        .filter((row) => row.compendiumId === LENS)
        .map((row) => [row.qty, row.fittingPaid ?? false]);
    expect(await lensRows()).toEqual([[1, false]]);
    const buy = async () => {
      const ack = await emitAck(gm, 'economy:buy', { characterId: kowalId, entryId: LENS });
      expect(ack.ok, JSON.stringify(ack)).toBe(true);
    };
    await buy();
    // Nowa sztuka nie wsiąka w wyjętą wcześniej — mają inną cenę montażu.
    expect(await lensRows()).toEqual([
      [1, false],
      [1, true],
    ]);
    const items = data(await offer(wrobelTokenId), 'chrome:offer').items;
    expect(items.find((item) => item.id === `gear:${LENS}`)?.price).toBe(
      CYBERWARE_INSTALL_COST.clinic,
    );
    expect(items.find((item) => item.id === `gear-paid:${LENS}`)).toMatchObject({
      price: 0,
      fittingPaid: true,
    });

    // Oblany Test niszczy opłaconą sztukę i nie zabiera niczego więcej.
    const paidAgain = (await sheetOf(kowalId)).eddies;
    scriptDice([1, 9]);
    expect((await operate(wrobelTokenId, `gear-paid:${LENS}`, 0, 'eyeRight')).ok).toBe(true);
    expect(await lensRows()).toEqual([[1, false]]);
    const failed = await sheetOf(kowalId);
    expect(failed.cyberware).toHaveLength(1);
    expect(failed.eddies).toBe(paidAgain);
    await buy();

    const before = await sheetOf(kowalId);
    const wrobelBefore = (await sheetOf(wrobelId)).eddies;
    scriptDice([5, 2]);
    expect(await operate(wrobelTokenId, `gear-paid:${LENS}`, 0, 'eyeRight')).toMatchObject({
      ok: true,
      data: { pending: false },
    });
    const fitted = await sheetOf(kowalId);
    expect(fitted.eddies).toBe(before.eddies);
    expect((await sheetOf(wrobelId)).eddies).toBe(wrobelBefore);
    expect(fitted.cyberware.map((row) => row.compendiumId)).toEqual([EYE, LENS]);
    expect(await lensRows()).toEqual([[1, false]]);

    // Porządek dla następnych testów: stan jak po wyjęciu wkładki.
    await update(kowalId, {
      cyberware: start.cyberware,
      humanityCurrent: start.humanityCurrent,
    } as Partial<CpredCharacterData>);
    await setEddies(kowalId, start.eddies);
  });

  it('terapia: Test Technologii Medycznej z karty Wróbel; porażka zabiera pieniądze, nie oddaje nic', async () => {
    const cost = HUMANITY_THERAPY_DEFINITIONS.ordinary.cost;
    const before = await sheetOf(kowalId);
    // Naturalna 1 i Krytyczna Porażka −5: 8 + 4 + 1 − 5 = 8 ≤ 15.
    scriptDice([1, 5]);
    expect(await operate(wrobelTokenId, 'therapy:ordinary', cost)).toMatchObject({ ok: true });
    const failed = await sheetOf(kowalId);
    expect(failed.humanityCurrent).toBe(before.humanityCurrent);
    expect(failed.eddies).toBe(before.eddies - cost);

    // 5 + 8 + 4 = 17 > 15; 2k6: 4 + 2.
    scriptDice([5, 4, 2]);
    const chat = collectChat(marek);
    expect(await operate(wrobelTokenId, 'therapy:ordinary', cost)).toMatchObject({ ok: true });
    await new Promise((done) => setTimeout(done, 300));
    chat.stop();
    const healed = await sheetOf(kowalId);
    expect(healed.humanityCurrent).toBe(before.humanityCurrent + 6);
    expect(healed.eddies).toBe(before.eddies - 2 * cost);
    const rolls = chat.messages.filter((row) => row.kind === 'roll');
    expect(rolls.map((row) => [row.roll?.actor, row.roll?.outcome?.label])).toEqual([
      ['Doktor Wróbel', 'Terapia udana'],
      ['Kowal', '+6 Człowieczeństwa'],
    ]);
  });

  it('Medyczka gracza: zamówienie czeka na „Operuję” Oli; bez półki i bez terapii', async () => {
    const result = data(await offer(iskraTokenId), 'chrome:offer');
    expect(result.approval).toBe(true);
    expect(result.items.some((item) => item.service === 'shelf')).toBe(false);
    expect(result.items.find((item) => item.id === 'therapy:ordinary')?.blocked).toBe(
      'NO_MEDTECH_SKILL',
    );

    const before = await sheetOf(kowalId);
    const lensPrice = CYBERWARE_INSTALL_COST.clinic;
    const request = waitFor<ChatMessageBroadcast>(ola, 'chat:message');
    const ordered = data(
      await operate(iskraTokenId, `gear:${LENS}`, lensPrice, 'eyeRight'),
      'chrome:operate',
    );
    expect(ordered.pending).toBe(true);
    const card = (await request).message;
    expect(card.kind).toBe('surgery');
    expect(card.surgery).toMatchObject({
      service: 'backpack',
      price: lensPrice,
      surgeonName: 'Iskra',
      patientName: 'Kowal',
    });
    // Nic jeszcze się nie stało.
    expect((await sheetOf(kowalId)).eddies).toBe(before.eddies);

    // Pacjent nie zatwierdza za Medyczkę.
    expect(
      await emitAck(marek, 'cyberware:respond', {
        messageId: ordered.messageId,
        action: 'operate',
      }),
    ).toEqual({ ok: false, error: 'SURGERY_NOT_YOURS' });

    // 5 + TECH 8 + Chirurgia 6 = 19 > 15; UC 1k6: 2.
    scriptDice([5, 2]);
    const closed = waitFor<ChatMessageBroadcast>(marek, 'chat:update');
    expect(
      await emitAck(ola, 'cyberware:respond', { messageId: ordered.messageId, action: 'operate' }),
    ).toMatchObject({ ok: true });
    expect((await closed).message.surgery?.resolution).toMatchObject({
      kind: 'operated',
      price: lensPrice,
    });
    const after = await sheetOf(kowalId);
    expect(after.cyberware.map((row) => row.compendiumId)).toEqual([EYE, LENS]);
    expect(after.eddies).toBe(before.eddies - lensPrice);
    expect((await sheetOf(iskraId)).eddies).toBe(lensPrice);
  });

  it('pacjent wycofuje zamówienie, zanim Medyczka zdąży', async () => {
    const lensRow = (await sheetOf(kowalId)).cyberware.find((row) => row.compendiumId === LENS)!;
    const ordered = data(
      await operate(iskraTokenId, `remove:${lensRow.id}`, CYBERWARE_INSTALL_COST.clinic),
      'chrome:operate',
    );
    expect(ordered.pending).toBe(true);
    expect(
      await emitAck(marek, 'cyberware:respond', { messageId: ordered.messageId, action: 'cancel' }),
    ).toMatchObject({ ok: true });
    expect(
      await emitAck(ola, 'cyberware:respond', { messageId: ordered.messageId, action: 'operate' }),
    ).toEqual({ ok: false, error: 'SURGERY_CLOSED' });
    expect((await sheetOf(kowalId)).cyberware.some((row) => row.id === lensRow.id)).toBe(true);
  });

  describe('79h2: chrom z ciała (G14), czipy w Przeszukaniu, schowek (G13)', () => {
    let zbirId: string;
    let zbirTokenId: string;

    function counterparts(socket: ClientSocket, characterId = kowalId) {
      return emitAck<ExchangeCounterpartsResult>(socket, 'exchange:counterparts', { characterId });
    }

    it('martwy Zbir z chromem leży przy Wróbel; okno ma pozycje „Z ciała”', async () => {
      zbirId = data(
        await emitAck<CharacterView>(gm, 'character:create', { name: 'Zbir' }),
        'character:create',
      ).id;
      await update(zbirId, {
        stats: STATS,
        hpCurrent: 0,
        cyberware: [
          {
            id: 'z-eye',
            name: 'Cyberoko przykładowe',
            notes: '',
            compendiumId: EYE,
            install: 'clinic',
            type: 'cyberoptics',
            foundation: true,
            slots: 3,
            bodySlot: 'eyeRight',
          },
          {
            id: 'z-lens',
            name: 'Wkładka teleoptyczna',
            notes: '',
            compendiumId: LENS,
            install: 'clinic',
            type: 'cyberoptics',
            slotCost: 1,
            bodySlot: 'eyeRight',
          },
          { id: 'z-chip', name: 'Czip z mapą', notes: '', install: 'none', chip: true },
          {
            id: 'z-pocket',
            name: 'Kieszeń podskórna',
            notes: '',
            compendiumId: 'cyberware.kieszen-podskorna',
            install: 'clinic',
            type: 'external',
          },
        ],
        gear: [
          { id: 'z-cash', name: 'Kredytówka', notes: '', qty: 1, stash: 'z-pocket' },
          { id: 'z-gum', name: 'Guma do żucia', notes: '', qty: 1 },
        ],
      } as Partial<CpredCharacterData>);
      const scene = (await sync(gm)).tokens.find((row) => row.id === wrobelTokenId)!.sceneId;
      zbirTokenId = data(
        await emitAck<TokenView>(gm, 'token:create', {
          sceneId: scene,
          name: 'Zbir',
          x: 0,
          y: PX_PER_M,
          characterId: zbirId,
        }),
        'token:create',
      ).id;

      const items = data(await offer(wrobelTokenId), 'chrome:offer').items.filter(
        (item) => item.service === 'harvest',
      );
      expect(items.map((item) => [item.id, item.dv, item.price, item.blocked ?? null])).toEqual([
        [`harvest:${zbirTokenId}:z-eye`, 15, CYBERWARE_INSTALL_COST.clinic, 'HAS_OPTIONS'],
        [`harvest:${zbirTokenId}:z-lens`, 15, CYBERWARE_INSTALL_COST.clinic, null],
        // Pusta Kieszeń z ciała — Medyk wytnie i ją (zawartość wypada do łupu).
        [`harvest:${zbirTokenId}:z-pocket`, 15, CYBERWARE_INSTALL_COST.clinic, null],
      ]);
      expect(items[0]).toMatchObject({ bodyName: 'Zbir' });
    });

    it('przeszukanie: czip z Gniazda jest, schowka nie ma i nie da się go wziąć', async () => {
      const loot = data(await counterparts(marek), 'exchange:counterparts').counterparts.find(
        (row) => row.kind === 'loot' && row.name === 'Zbir',
      );
      expect(loot?.items?.map((item) => item.rowId).sort()).toEqual(['chip:z-chip', 'z-gum']);
      expect(
        await emitAck(marek, 'inventory:take', {
          fromTokenId: zbirTokenId,
          toCharacterId: kowalId,
          items: [{ list: 'gear', rowId: 'z-cash' }],
        }),
      ).toMatchObject({ ok: false, error: 'ITEM_NOT_FOUND' });
    });

    it('czip z ciała bierze gracz w Przeszukaniu, bez Medyka i bez Testu', async () => {
      expect(
        await emitAck(marek, 'inventory:take', {
          fromTokenId: zbirTokenId,
          toCharacterId: kowalId,
          items: [{ list: 'gear', rowId: 'chip:z-chip' }],
        }),
      ).toMatchObject({ ok: true });
      expect((await sheetOf(zbirId)).cyberware.map((row) => row.id)).toEqual([
        'z-eye',
        'z-lens',
        'z-pocket',
      ]);
      expect((await sheetOf(kowalId)).gear.some((row) => row.name === 'Czip z mapą')).toBe(true);
    });

    it('porażka Testu niszczy wkładkę, robocizna i 2 godziny pracy przepadają', async () => {
      const before = await sheetOf(kowalId);
      const wrobelBefore = (await sheetOf(wrobelId)).eddies;
      // Naturalna 1 i Krytyczna Porażka −5: 1 + 8 + 8 − 5 = 12 ≤ 15.
      scriptDice([1, 5]);
      const chat = collectChat(marek);
      expect(
        await operate(
          wrobelTokenId,
          `harvest:${zbirTokenId}:z-lens`,
          CYBERWARE_INSTALL_COST.clinic,
        ),
      ).toMatchObject({ ok: true, data: { pending: false } });
      await new Promise((done) => setTimeout(done, 300));
      chat.stop();
      expect((await sheetOf(zbirId)).cyberware.map((row) => row.id)).toEqual(['z-eye', 'z-pocket']);
      const after = await sheetOf(kowalId);
      expect(after.gear.some((row) => row.compendiumId === LENS)).toBe(
        before.gear.some((row) => row.compendiumId === LENS),
      );
      expect(after.eddies).toBe(before.eddies - CYBERWARE_INSTALL_COST.clinic);
      expect((await sheetOf(wrobelId)).eddies).toBe(wrobelBefore + CYBERWARE_INSTALL_COST.clinic);
      const card = chat.messages.find((row) => row.kind === 'roll');
      expect(card?.roll).toMatchObject({
        title: 'Pozyskanie z ciała — Wkładka teleoptyczna',
        actor: 'Doktor Wróbel',
        outcome: { success: false, label: 'Wszczep zniszczony' },
        clock: { minutes: 120 },
      });
    });

    it('udany Test: cyberoko do Wyposażenia zamawiającego, 4 godziny na karcie', async () => {
      scriptDice([5]);
      const chat = collectChat(marek);
      expect(
        await operate(wrobelTokenId, `harvest:${zbirTokenId}:z-eye`, CYBERWARE_INSTALL_COST.clinic),
      ).toMatchObject({ ok: true });
      await new Promise((done) => setTimeout(done, 300));
      chat.stop();
      expect((await sheetOf(kowalId)).gear.filter((row) => row.compendiumId === EYE)).toHaveLength(
        1,
      );
      expect(chat.messages.find((row) => row.kind === 'roll')?.roll).toMatchObject({
        outcome: { success: true, label: 'Wszczep wyjęty z ciała' },
        clock: { minutes: 240 },
      });
    });

    it('wycięta Kieszeń wysypuje schowek do łupu', async () => {
      scriptDice([5]);
      expect(
        await operate(
          wrobelTokenId,
          `harvest:${zbirTokenId}:z-pocket`,
          CYBERWARE_INSTALL_COST.clinic,
        ),
      ).toMatchObject({ ok: true });
      const loot = data(await counterparts(marek), 'exchange:counterparts').counterparts.find(
        (row) => row.kind === 'loot' && row.name === 'Zbir',
      );
      expect(loot?.items?.map((item) => item.rowId).sort()).toEqual(['z-cash', 'z-gum']);
      // Puste ciało znika z zakładki „Z ciała”.
      expect(
        data(await offer(wrobelTokenId), 'chrome:offer').items.some(
          (item) => item.service === 'harvest',
        ),
      ).toBe(false);
    });

    it('schowek gracza: Kieszeń bierze jedną fiolkę, Wampirki — wstrzyknięcie bez Akcji', async () => {
      const kowal = await sheetOf(kowalId);
      await update(kowalId, {
        cyberware: [
          ...kowal.cyberware,
          {
            id: 'k-pocket',
            name: 'Kieszeń podskórna',
            notes: '',
            compendiumId: 'cyberware.kieszen-podskorna',
            install: 'clinic',
            type: 'external',
          },
          {
            id: 'k-fangs',
            name: 'Wampirki',
            notes: '',
            compendiumId: 'cyberware.wampirki',
            install: 'clinic',
            type: 'internal',
          },
        ],
        gear: [
          ...kowal.gear,
          {
            id: 'k-vial',
            name: 'Fiolka trucizny',
            notes: '',
            qty: 2,
            compendiumId: 'gear.fiolka-trucizny',
          },
        ],
      } as Partial<CpredCharacterData>);
      const stash = (payload: Record<string, unknown>) =>
        emitAck(marek, 'character:stash', { characterId: kowalId, ...payload });
      expect(
        await stash({
          stashRowId: 'k-pocket',
          action: 'put',
          item: { list: 'gear', rowId: 'k-vial' },
        }),
      ).toMatchObject({ ok: true });
      let sheet = await sheetOf(kowalId);
      const vials = sheet.gear.filter((row) => row.compendiumId === 'gear.fiolka-trucizny');
      expect(vials.map((row) => [row.qty, row.stash ?? null])).toEqual([
        [1, null],
        [1, 'k-pocket'],
      ]);
      expect(
        await stash({
          stashRowId: 'k-pocket',
          action: 'put',
          item: { list: 'gear', rowId: 'k-vial' },
        }),
      ).toMatchObject({ ok: false, error: 'STASH_FULL' });
      // Gracz nie przestawi schowka łatą.
      expect(
        await emitAck(marek, 'character:update', {
          characterId: kowalId,
          patch: { data: { gear: sheet.gear.map(({ stash: _s, ...row }) => row) } },
        }),
      ).toMatchObject({ ok: false });

      expect(
        await stash({
          stashRowId: 'k-fangs',
          action: 'put',
          item: { list: 'gear', rowId: 'k-vial' },
        }),
      ).toMatchObject({ ok: true });
      expect(await stash({ stashRowId: 'k-fangs', action: 'inject' })).toMatchObject({ ok: true });
      sheet = await sheetOf(kowalId);
      expect(sheet.gear.filter((row) => row.compendiumId === 'gear.fiolka-trucizny')).toHaveLength(
        1,
      );
      expect(sheet.chems.coatings.map((row) => [row.weaponRowId, row.toxinId])).toEqual([
        ['chrome:k-fangs', 'toxin.trucizna'],
      ]);
      expect(await stash({ stashRowId: 'k-fangs', action: 'inject' })).toMatchObject({
        ok: false,
        error: 'STASH_EMPTY',
      });
      expect(await stash({ stashRowId: 'k-pocket', action: 'take' })).toMatchObject({ ok: true });
      expect((await sheetOf(kowalId)).gear.every((row) => row.stash === undefined)).toBe(true);
    });
  });

  describe('80: chrom wycięty w terenie i Oczyszczenie u Medyka', () => {
    let gangId: string;
    let gangTokenId: string;

    function counterparts(socket: ClientSocket, characterId: string) {
      return emitAck<ExchangeCounterpartsResult>(socket, 'exchange:counterparts', { characterId });
    }

    async function lootChrome(socket: ClientSocket, characterId: string) {
      return data(
        await counterparts(socket, characterId),
        'exchange:counterparts',
      ).counterparts.find((row) => row.kind === 'loot' && row.name === 'Gangster')?.chrome;
    }

    function cut(socket: ClientSocket, characterId: string) {
      return emitAck<{ callMessageId: number }>(socket, 'chrome:cut', {
        characterId,
        tokenId: gangTokenId,
        rowId: 'g-lens',
      });
    }

    function rollCall(socket: ClientSocket, characterId: string, callMessageId: number) {
      return emitAck(socket, 'character:roll', {
        characterId,
        request: { kind: 'skill', skillId: 'concentration', luckSpent: 0 },
        callMessageId,
      });
    }

    it('martwy Gangster obok Kowala: Przeszukanie pokazuje wkładkę do wycięcia, PT montażu', async () => {
      gangId = data(
        await emitAck<CharacterView>(gm, 'character:create', { name: 'Gangster' }),
        'character:create',
      ).id;
      await update(gangId, {
        stats: STATS,
        hpCurrent: 0,
        cyberware: [
          {
            id: 'g-lens',
            name: 'Wkładka teleoptyczna',
            notes: '',
            compendiumId: LENS,
            install: 'clinic',
            type: 'cyberoptics',
          },
        ],
      } as Partial<CpredCharacterData>);
      const scene = (await sync(gm)).tokens.find((row) => row.id === kowalTokenId)!.sceneId;
      gangTokenId = data(
        await emitAck<TokenView>(gm, 'token:create', {
          sceneId: scene,
          name: 'Gangster',
          x: 2 * PX_PER_M,
          y: 0,
          characterId: gangId,
        }),
        'token:create',
      ).id;
      expect(await lootChrome(marek, kowalId)).toEqual([
        {
          rowId: 'g-lens',
          name: 'Wkładka teleoptyczna',
          compendiumId: LENS,
          dv: 15,
          place: 'Klinika',
        },
      ]);
    });

    it('oblany Test WOLA + Koncentracja: wkładka zostaje, Kowal drugi raz nie spróbuje', async () => {
      const call = data(await cut(marek, kowalId), 'chrome:cut').callMessageId;
      // Drugie „Wytnij” nie wystawia drugiego wezwania.
      expect(data(await cut(marek, kowalId), 'chrome:cut again').callMessageId).toBe(call);
      // WOLA 6 + Koncentracja 0 + 2 = 8 ≤ 15.
      scriptDice([2]);
      expect((await rollCall(marek, kowalId, call)).ok).toBe(true);
      await new Promise((done) => setTimeout(done, 300));
      const body = await sheetOf(gangId);
      expect(body.cyberware.map((row) => row.id)).toEqual(['g-lens']);
      expect(body.harvestTried).toEqual([kowalId]);
      expect(await cut(marek, kowalId)).toEqual({ ok: false, error: 'ALREADY_TRIED' });
      expect((await lootChrome(marek, kowalId))?.[0]?.blocked).toBe('ALREADY_TRIED');
    });

    it('zdany Test Iskry: wkładka brudna w jej Wyposażeniu, 30 minut na karcie rzutu', async () => {
      const call = data(await cut(ola, iskraId), 'chrome:cut').callMessageId;
      // 6 + 10 + 5 = 21 > 15.
      scriptDice([10, 5]);
      const chat = collectChat(ola);
      expect((await rollCall(ola, iskraId, call)).ok).toBe(true);
      await new Promise((done) => setTimeout(done, 300));
      chat.stop();
      expect((await sheetOf(gangId)).cyberware).toEqual([]);
      const lens = (await sheetOf(iskraId)).gear.filter((row) => row.compendiumId === LENS);
      expect(lens.map((row) => [row.qty, row.dirty ?? null])).toEqual([[1, true]]);
      expect(chat.messages.find((row) => row.kind === 'roll')?.roll).toMatchObject({
        outcome: { success: true, label: 'Wycina' },
        clock: { minutes: 30 },
      });
      expect(chat.messages.some((row) => row.kind === 'inventory')).toBe(true);
    });

    it('brudnej wkładki Wróbel nie wszczepi z plecaka — najpierw Oczyszczenie', async () => {
      await setEddies(iskraId, 10_000);
      const items = data(
        await emitAck<ChromeOfferResult>(ola, 'chrome:offer', {
          surgeonTokenId: wrobelTokenId,
          characterId: iskraId,
        }),
        'chrome:offer',
      ).items;
      expect(items.some((item) => item.service === 'backpack' && item.entryId === LENS)).toBe(
        false,
      );
      const clean = items.find((item) => item.service === 'clean');
      // MG 13.12: połowa robocizny, późniejszy montaż w tej cenie.
      const half = CYBERWARE_INSTALL_COST.clinic / 2;
      expect(clean).toMatchObject({ dv: 15, price: half });

      // Wróbel: TECH 8 + Cyberinżynieria 0 + 10 + 3 = 21 > 15.
      scriptDice([10, 3]);
      const chat = collectChat(ola);
      expect(
        await emitAck<ChromeOperateResult>(ola, 'chrome:operate', {
          surgeonTokenId: wrobelTokenId,
          characterId: iskraId,
          itemId: clean!.id,
          expectPrice: half,
        }),
      ).toMatchObject({ ok: true });
      await new Promise((done) => setTimeout(done, 300));
      chat.stop();
      const iskra = await sheetOf(iskraId);
      expect(
        iskra.gear
          .filter((row) => row.compendiumId === LENS)
          .map((row) => [row.dirty ?? null, row.fittingPaid ?? null]),
      ).toEqual([[null, true]]);
      expect(iskra.eddies).toBe(10_000 - half);
      expect(chat.messages.find((row) => row.kind === 'roll')?.roll).toMatchObject({
        title: 'Oczyszczenie — Wkładka teleoptyczna',
        outcome: { success: true },
        clock: { minutes: 60 },
      });
    });
  });

  describe('84a: rozszerzona oferta, czipy „do plecaka” i targ Fixera na Z półki', () => {
    it('chrome:offer zwraca Człowieczeństwo/EMP, sklep (merchantId/buyBackPct), parowanie i podstawy', async () => {
      const kowal = await sheetOf(kowalId);
      const result = data(await offer(wrobelTokenId), 'chrome:offer');
      expect(result.humanityCurrent).toBe(kowal.humanityCurrent);
      expect(result.humanityMax).toBeGreaterThan(0);
      expect(result.emp).toBe(Math.max(0, Math.floor(kowal.humanityCurrent / 10)));
      expect(typeof result.merchantId).toBe('string');
      expect(result.buyBackPct).toBe(50);

      // Kowal ma dokładnie 1 Cyberoko (prawe) → parowana opcja dostaje `pairedWarning`.
      const paired = result.items.find((item) => item.id === `shelf:${PAIRED_FILTER}`);
      expect(paired?.pairedWarning).toBe(true);
      // Czip na półce ma `canBuyToGear: true`, zwykły wszczep — nie.
      expect(result.items.find((item) => item.id === `shelf:${CHIP}`)?.canBuyToGear).toBe(true);
      expect(result.items.find((item) => item.id === `shelf:${EYE}`)?.canBuyToGear).toBeUndefined();
      // Czip bez Sprzęgu wskazuje brakującą podstawę.
      expect(
        result.items.find((item) => item.id === `shelf:${CHIP}`)?.missingFoundationIds,
      ).toContain('cyberware.sprzeg-neuralny-przykladowy');

      // Medyczka gracza (Iskra) nie zwraca merchantId ani buyBackPct.
      const iskraOffer = data(await offer(iskraTokenId), 'chrome:offer');
      expect(iskraOffer.merchantId).toBeUndefined();
      expect(iskraOffer.buyBackPct).toBeUndefined();
    });

    it('toGear: czip „Bez operacji” trafia do Wyposażenia bez Sprzęgu i bez rzutu na UC', async () => {
      await setEddies(kowalId, 100_000);
      const chipPrice = await priceOf(wrobelTokenId, `shelf:${CHIP}`);
      const before = await sheetOf(kowalId);
      const wrobelBefore = (await sheetOf(wrobelId)).eddies;

      // Normalny montaż czipu bez Sprzęgu odmawia; `toGear` na zwykłym wszczepie też odmawia.
      expect(await operate(wrobelTokenId, `shelf:${CHIP}`, chipPrice, 'neural')).toMatchObject({
        ok: false,
        error: 'MISSING_FOUNDATION',
      });
      const eyePrice = await priceOf(wrobelTokenId, `shelf:${EYE}`);
      expect(
        await emitAck<ChromeOperateResult>(marek, 'chrome:operate', {
          surgeonTokenId: wrobelTokenId,
          characterId: kowalId,
          itemId: `shelf:${EYE}`,
          toGear: true,
          expectPrice: eyePrice,
        }),
      ).toEqual({ ok: false, error: 'CANNOT_BUY_TO_GEAR' });

      const chat = collectChat(marek);
      const bought = await emitAck<ChromeOperateResult>(marek, 'chrome:operate', {
        surgeonTokenId: wrobelTokenId,
        characterId: kowalId,
        itemId: `shelf:${CHIP}`,
        toGear: true,
        expectPrice: chipPrice,
      });
      expect(bought).toMatchObject({ ok: true, data: { pending: false } });
      await new Promise((done) => setTimeout(done, 300));
      chat.stop();

      const after = await sheetOf(kowalId);
      expect(after.humanityCurrent).toBe(before.humanityCurrent);
      expect(after.eddies).toBe(before.eddies - chipPrice);
      expect((await sheetOf(wrobelId)).eddies).toBe(wrobelBefore + chipPrice);
      expect(after.gear.some((row) => row.compendiumId === CHIP)).toBe(true);
      expect(after.cyberware.some((row) => row.compendiumId === CHIP)).toBe(false);
      const eco = chat.messages.find((row) => row.kind === 'economy');
      expect(eco?.economy?.title).toContain('Czip Umiejętności');
    });

    it('targ Fixera na Z półki: rabat działa przy Kup i wszczep (sukces i porażka) oraz toGear, nie rusza robocizny', async () => {
      const firstOffer = data(await offer(wrobelTokenId), 'chrome:offer');
      const merchantId = firstOffer.merchantId!;
      const listedEye = firstOffer.items.find((item) => item.id === `shelf:${EYE}`)!.price;
      const listedChip = firstOffer.items.find((item) => item.id === `shelf:${CHIP}`)!.price;

      // Dajemy Kowalowi Fixera (Znajomości 4) i targujemy się przy ladzie Wróbel o −10%.
      await update(kowalId, {
        roleId: 'fixer',
        roleAbilityRank: 4,
        stats: { ...STATS, cool: 10 },
      });
      // Kowal: CHA 10 + Znajomości 4 + 9 = 23 vs Wróbel: CHA 5 + 2 = 7 → wygrana.
      scriptDice([9, 2]);
      expect(
        await emitAck(marek, 'character:haggle', {
          characterId: kowalId,
          merchantId,
          dealId: 'percent10',
        }),
      ).toMatchObject({ ok: true, data: { won: true, dealId: 'percent10' } });

      // Oferta: Z półki ma −10% i listedPrice; robocizna i terapia bez zmian.
      const discounted = data(await offer(wrobelTokenId), 'chrome:offer');
      expect(discounted.haggleDiscount).toBe(10);
      expect(discounted.haggleDealName).toBe('Dziesięć procent');
      const discEye = discounted.items.find((item) => item.id === `shelf:${EYE}`)!;
      const discChip = discounted.items.find((item) => item.id === `shelf:${CHIP}`)!;
      expect(discEye.price).toBe(Math.floor((listedEye * 90) / 100));
      expect(discEye.listedPrice).toBe(listedEye);
      expect(discChip.price).toBe(Math.floor((listedChip * 90) / 100));
      expect(discChip.listedPrice).toBe(listedChip);
      expect(discounted.items.find((item) => item.id === 'therapy:ordinary')?.price).toBe(
        HUMANITY_THERAPY_DEFINITIONS.ordinary.cost,
      );

      // Terapia NIE zużywa targu ani counterHaggle.
      scriptDice([1, 5]); // nieudana terapia — pieniądze schodzą, targ zostaje
      expect(
        await operate(
          wrobelTokenId,
          'therapy:ordinary',
          HUMANITY_THERAPY_DEFINITIONS.ordinary.cost,
        ),
      ).toMatchObject({ ok: true });
      const afterTherapy = await sheetOf(kowalId);
      expect(afterTherapy.haggle).toMatchObject({ dealId: 'percent10', discount: 10, merchantId });
      expect(afterTherapy.counterHaggle).toMatchObject({ merchantId, won: true });

      // Zakup czipu `toGear` zużywa targ i counterHaggle, dopisuje linię rabatu na karcie ekonomii.
      const beforeChip = afterTherapy.eddies;
      const chipChat = collectChat(marek);
      expect(
        await emitAck<ChromeOperateResult>(marek, 'chrome:operate', {
          surgeonTokenId: wrobelTokenId,
          characterId: kowalId,
          itemId: `shelf:${CHIP}`,
          toGear: true,
          expectPrice: discChip.price,
        }),
      ).toMatchObject({ ok: true });
      await new Promise((done) => setTimeout(done, 300));
      chipChat.stop();
      const afterChip = await sheetOf(kowalId);
      expect(afterChip.eddies).toBe(beforeChip - discChip.price);
      expect(afterChip.haggle).toBeNull();
      expect(afterChip.counterHaggle).toBeNull();
      expect(
        chipChat.messages.find((row) => row.kind === 'economy')?.economy?.lines.join(' '),
      ).toContain('Targ: Dziesięć procent −10%');

      // Drugi targ przy tej samej ladzie (counterHaggle zeszło!) i nieudany Test montażu:
      // mimo zniszczenia wszczepu targ i counterHaggle schodzą, a karta rzutu ma linię rabatu.
      scriptDice([9, 2]);
      expect(
        await emitAck(marek, 'character:haggle', {
          characterId: kowalId,
          merchantId,
          dealId: 'percent10',
        }),
      ).toMatchObject({ ok: true, data: { won: true } });
      const beforeFail = (await sheetOf(kowalId)).eddies;
      const failChat = collectChat(marek);
      // Naturalna 1 i −5: 8 + 8 + 1 − 5 = 12 ≤ 15 → nieudany montaż.
      scriptDice([1, 5]);
      expect(await operate(wrobelTokenId, `shelf:${EYE}`, discEye.price, 'eyeLeft')).toMatchObject({
        ok: true,
      });
      await new Promise((done) => setTimeout(done, 300));
      failChat.stop();
      const afterFail = await sheetOf(kowalId);
      expect(afterFail.eddies).toBe(beforeFail - discEye.price);
      expect(afterFail.haggle).toBeNull();
      expect(afterFail.counterHaggle).toBeNull();
      expect(failChat.messages.find((row) => row.kind === 'roll')?.roll?.outcome?.detail).toContain(
        'Targ: Dziesięć procent −10%',
      );

      // Trzeci targ i udany montaż Z półki: karta UC niesie linię rabatu, targ znika.
      scriptDice([9, 2]);
      expect(
        await emitAck(marek, 'character:haggle', {
          characterId: kowalId,
          merchantId,
          dealId: 'percent10',
        }),
      ).toMatchObject({ ok: true, data: { won: true } });
      const okChat = collectChat(marek);
      // Test: 5 + 8 + 8 = 21 > 15; UC 2k6: 2 + 2.
      scriptDice([5, 2, 2]);
      expect(await operate(wrobelTokenId, `shelf:${EYE}`, discEye.price, 'eyeLeft')).toMatchObject({
        ok: true,
      });
      await new Promise((done) => setTimeout(done, 300));
      okChat.stop();
      const afterOk = await sheetOf(kowalId);
      expect(afterOk.haggle).toBeNull();
      expect(afterOk.counterHaggle).toBeNull();
      const ucCard = okChat.messages
        .filter((row) => row.kind === 'roll')
        .find((row) => row.roll?.title?.startsWith('Utrata Człowieczeństwa'));
      expect(ucCard?.roll?.outcome?.detail).toContain('Targ: Dziesięć procent −10%');

      // Przegrany rzut przy ladzie: zakup po pełnej cenie zdejmuje `counterHaggle`.
      // Kowal: 1 − 5 + 14 = 10 vs Wróbel: 9 + 5 = 14 → przegrana.
      scriptDice([1, 5, 9]);
      expect(
        await emitAck(marek, 'character:haggle', {
          characterId: kowalId,
          merchantId,
          dealId: 'percent10',
        }),
      ).toMatchObject({ ok: true, data: { won: false } });
      expect((await sheetOf(kowalId)).counterHaggle).toMatchObject({ merchantId, won: false });
      expect(
        await emitAck<ChromeOperateResult>(marek, 'chrome:operate', {
          surgeonTokenId: wrobelTokenId,
          characterId: kowalId,
          itemId: `shelf:${CHIP}`,
          toGear: true,
          expectPrice: listedChip,
        }),
      ).toMatchObject({ ok: true });
      expect((await sheetOf(kowalId)).counterHaggle).toBeNull();
    });

    it('toGear przy pełnym plecaku (ITEM_ROWS_MAX) odmawia TOO_MANY_ROWS bez pobrania ed', async () => {
      const chipPrice = await priceOf(wrobelTokenId, `shelf:${CHIP}`);
      const before = await sheetOf(kowalId);
      const fullGear: CpredGearRow[] = Array.from({ length: ITEM_ROWS_MAX }, (_, idx) => ({
        id: `filler-${idx}`,
        name: `Drobiazg ${idx}`,
        notes: '',
        qty: 1,
      }));
      await update(kowalId, { gear: fullGear } as Partial<CpredCharacterData>);
      expect(
        await emitAck<ChromeOperateResult>(marek, 'chrome:operate', {
          surgeonTokenId: wrobelTokenId,
          characterId: kowalId,
          itemId: `shelf:${CHIP}`,
          toGear: true,
          expectPrice: chipPrice,
        }),
      ).toEqual({ ok: false, error: 'TOO_MANY_ROWS' });
      expect((await sheetOf(kowalId)).eddies).toBe(before.eddies);
      await update(kowalId, { gear: before.gear } as Partial<CpredCharacterData>);
    });
  });

  it('Wróbel bez „Przyjmuje pacjentów” nie wszczepia, a figura przestaje to ogłaszać', async () => {
    await update(wrobelId, { medicalService: false });
    expect(await offer(wrobelTokenId)).toMatchObject({ ok: false, error: 'CHROME_CLOSED' });
    const tokens = (await sync(marek)).tokens;
    expect(tokens.find((row) => row.id === wrobelTokenId)?.chromeClinic).toBe(false);
  });
});
