import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import type {
  CampaignSummary,
  CharacterView,
  ChatMessageBroadcast,
  CombatView,
  CpredCharacterData,
  SceneView,
  TokenView,
  SocketAck,
  StateSyncPayload,
} from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';

/**
 * Stage 23a smoke tests: chrome in, chrome out, therapy.
 *
 * What they are really guarding is the one thing the client must never decide —
 * how much Humanity a piece of cyberware took. Every assertion below reads the
 * number back off the sheet the server saved, not off the payload that asked
 * for the install.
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
let vexCookie: string;
let vexId: string;
let rogueCookie: string;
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

function waitFor<T>(socket: ClientSocket, event: string, ms = 3000): Promise<T> {
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} timeout`)), ms);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolvePromise(payload);
    });
  });
}

function emitAck<T = undefined>(
  socket: ClientSocket,
  event: string,
  payload?: unknown,
): Promise<SocketAck<T>> {
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} ack timeout`)), 3000);
    const ack = (response: SocketAck<T>) => {
      clearTimeout(timer);
      resolvePromise(response);
    };
    if (payload === undefined) socket.emit(event, ack);
    else socket.emit(event, payload, ack);
  });
}

/** The sheet as the server has it right now. */
async function sheetOf(socket: ClientSocket, characterId: string): Promise<CpredCharacterData> {
  const ack = await emitAck<CharacterView>(socket, 'character:update', {
    characterId,
    patch: {},
  });
  if (!ack.ok || !ack.data) throw new Error('character:update failed');
  return ack.data.data as CpredCharacterData;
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
    payload: { name: 'Klinika' },
  });
  const campaignId = (campaignRes.json() as CampaignSummary).id;

  // Etap 44b: linki są imienne — wystawia je `joinUrl` przy każdym wejściu.
  const token = campaignId;

  const joinVex = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, token, 'Vex'),
  });
  vexCookie = cookieOf(joinVex.headers['set-cookie']);
  vexId = (joinVex.json() as { user: { id: string } }).user.id;

  const joinRogue = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, token, 'Rogue'),
  });
  rogueCookie = cookieOf(joinRogue.headers['set-cookie']);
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

describe('cyborgizacje i człowieczeństwo', () => {
  let gm: ClientSocket;
  let vex: ClientSocket;
  let rogue: ClientSocket;
  let characterId: string;

  it('zakłada postać z EMP 6, czyli 60 punktami Człowieczeństwa', async () => {
    const gmConn = createSocket(gmCookie);
    const vexConn = createSocket(vexCookie);
    const rogueConn = createSocket(rogueCookie);
    gm = gmConn.socket;
    vex = vexConn.socket;
    rogue = rogueConn.socket;
    await Promise.all([gmConn.firstSync, vexConn.firstSync, rogueConn.firstSync]);

    const ack = await emitAck<CharacterView>(gm, 'character:create', {
      name: 'Kai',
      ownerId: vexId,
    });
    if (!ack.ok || !ack.data) throw new Error('character:create failed');
    characterId = ack.data.id;

    const stats = (ack.data.data as CpredCharacterData).stats;
    const updated = await emitAck<CharacterView>(gm, 'character:update', {
      characterId,
      patch: {
        data: {
          stats: { ...stats, emp: 6 },
          humanityCurrent: 60,
          skills: { empathy: 4 },
          // Stage 23b: chrome costs money, so a ripperdoc's client needs some.
          eddies: 20_000,
        },
      },
    });
    if (!updated.ok || !updated.data) throw new Error('character:update failed');
    expect((updated.data.data as CpredCharacterData).humanityCurrent).toBe(60);
    expect((updated.data.data as CpredCharacterData).eddies).toBe(20_000);
  });

  it('nie instaluje chromu, na który postaci nie stać (etap 23b)', async () => {
    const broke = await emitAck<CharacterView>(gm, 'character:create', { name: 'Bez grosza' });
    if (!broke.ok || !broke.data) throw new Error('character:create failed');
    // Ramownica: 1000 ed wszczepu (operacja w cenie) — na koncie zero.
    const ack = await emitAck(gm, 'character:cyberware', {
      characterId: broke.data.id,
      action: 'install',
      entryId: 'cyberware.ramownica-przykladowa',
    });
    expect(ack).toEqual({ ok: false, error: 'NOT_ENOUGH_EDDIES' });
    // Odmowa przyszła PRZED rzutem: karta pozostała bez wszczepu.
    const sheet = await sheetOf(gm, broke.data.id);
    expect(sheet.cyberware).toHaveLength(0);
    await emitAck(gm, 'character:delete', { characterId: broke.data.id });
  });

  it('instaluje wszczep: rzut na czacie, wiersz na karcie, Człowieczeństwo w dół', async () => {
    const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    // MG montuje bez Testu — gracz od 24.10 tylko z Testem (osobny test niżej).
    const ack = await emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId,
      action: 'install',
      entryId: 'cyberware.oko-przykladowe',
    });
    expect(ack.ok).toBe(true);

    const roll = (await card).message.roll;
    expect(roll?.title).toBe('Utrata Człowieczeństwa — Cyberoko przykładowe');
    expect(roll?.actor).toBe('Kai');
    expect(roll?.notation).toBe('2d6');
    const rolled = roll?.total ?? 0;
    expect(rolled).toBeGreaterThanOrEqual(2);
    expect(rolled).toBeLessThanOrEqual(12);

    const data = await sheetOf(vex, characterId);
    expect(data.cyberware).toHaveLength(1);
    // Karta niesie własną kopię zasad wpisu — nie odsyła do katalogu.
    expect(data.cyberware[0]).toMatchObject({
      compendiumId: 'cyberware.oko-przykladowe',
      type: 'cyberoptics',
      install: 'clinic',
      foundation: true,
      slots: 3,
      humanityMaxPenalty: 2,
      humanityLoss: rolled,
    });
    // Sufit spadł o 2, a pula o tyle, ile padło na kościach.
    expect(data.humanityCurrent).toBe(Math.min(60 - rolled, 58));
    // 1000 ed za oko (100 w danych próbki, ×10 w cenniku domowym z etapu 47a)
    // i nic za klinikę: „Koszt operacji […] jest wliczony w cenę" (s. 111).
    // Opłata z s. 375 dotyczy wyłącznie znalezionego wszczepu — do 17.09 pełny
    // montaż pobierał obie.
    expect(data.eddies).toBe(20_000 - 1000);
    expect(roll?.outcome?.detail).toMatch(/1\s000 ed/u);
  });

  it('nie pozwala instalować cudzego chromu', async () => {
    const ack = await emitAck(rogue, 'character:cyberware', {
      characterId,
      action: 'install',
      entryId: 'cyberware.oko-przykladowe',
    });
    expect(ack).toEqual({ ok: false, error: 'CHARACTER_NOT_FOUND' });
  });

  it('odrzuca istniejący wpis, który nie jest cyborgizacją', async () => {
    const ack = await emitAck(gm, 'character:cyberware', {
      characterId,
      action: 'install',
      entryId: 'weapon.zgrzyt-9',
    });
    expect(ack).toEqual({ ok: false, error: 'ENTRY_NOT_FOUND' });
  });

  it('połowi utratę w górę, gdy wpis tak każe', async () => {
    const before = await sheetOf(vex, characterId);
    const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    const ack = await emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId,
      action: 'install',
      entryId: 'cyberware.wkladka-teleoptyczna',
    });
    expect(ack.ok).toBe(true);
    const roll = (await card).message.roll;
    expect(roll?.notation).toBe('1d6');
    const expected = Math.ceil((roll?.total ?? 0) / 2);
    expect(roll?.outcome?.detail).toContain('1k6 / 2 w górę');

    const after = await sheetOf(vex, characterId);
    // Pula spada o wynik rzutu, ALE nigdy nie zostaje nad sufitem, a sufit
    // zjeżdża o 2 za każdy wszczep kosztujący Człowieczeństwo (oko + wkładka
    // = 60 − 4). Porównywanie samej różnicy pękało raz na ~sto przebiegów:
    // przy 2k6 = 2 pula stała równo na suficie i to sufit ciągnął ją w dół,
    // a nie rzut (znalezione 19.08 przy etapie 27d).
    const ceiling = 60 - 2 - 2;
    expect(after.humanityCurrent).toBe(Math.min(before.humanityCurrent - expected, ceiling));
    expect(after.cyberware[1]?.slotCost).toBe(2);
  });

  it('ozdoba bez UC nie rusza ani puli, ani sufitu', async () => {
    const before = await sheetOf(vex, characterId);
    const ack = await emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId,
      action: 'install',
      entryId: 'cyberware.tatuaz-przykladowy',
    });
    expect(ack.ok).toBe(true);
    const after = await sheetOf(vex, characterId);
    expect(after.humanityCurrent).toBe(before.humanityCurrent);
    expect(after.cyberware.at(-1)?.humanityMaxPenalty).toBeUndefined();
  });

  it('etap 48c: „Znaleziony” montuje tylko wszczep z Wyposażenia i go zdejmuje', async () => {
    const install = () =>
      emitAck<{ messageId: number }>(gm, 'character:cyberware', {
        characterId,
        action: 'install',
        entryId: 'cyberware.tatuaz-przykladowy',
        payment: 'installOnly',
      });
    expect(await install()).toEqual({ ok: false, error: 'CYBERWARE_NOT_IN_GEAR' });
    // Gracz łatą karty go sobie nie dopisze — daje go MG („Do Wyposażenia”).
    const before = await sheetOf(gm, characterId);
    const found = {
      id: 'found-tattoo',
      name: 'Tatuaż',
      notes: '',
      compendiumId: 'cyberware.tatuaz-przykladowy',
      qty: 1,
    };
    expect(
      await emitAck(vex, 'character:update', {
        characterId,
        patch: { data: { gear: [...before.gear, found] } },
      }),
    ).toEqual({ ok: false, error: 'ITEM_LOCKED' });
    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId,
          patch: { data: { gear: [...before.gear, found] } },
        })
      ).ok,
    ).toBe(true);
    expect((await install()).ok).toBe(true);
    const after = await sheetOf(gm, characterId);
    expect(after.cyberware).toHaveLength(before.cyberware.length + 1);
    expect(after.gear.some((row) => row.id === 'found-tattoo')).toBe(false);
    // Robocizna zeszła z konta; dalsze testy liczą na stare saldo.
    expect(after.eddies).toBeLessThan(before.eddies);
    await emitAck(gm, 'character:update', {
      characterId,
      patch: { data: { eddies: before.eddies } },
    });
  });

  it('etap 71d1: „Łagodniejsza cyborgizacja” Technika zdejmuje 1k6 z UC przy montażu', async () => {
    const before = await sheetOf(gm, characterId);
    const plain = {
      id: 'eye-plain',
      name: 'Cyberoko',
      notes: '',
      compendiumId: 'cyberware.oko-przykladowe',
      qty: 1,
    };
    // Stempel jest mechaniką wiersza — gracz go sobie nie dopisze (48c).
    expect(
      await emitAck(vex, 'character:update', {
        characterId,
        patch: { data: { gear: [...before.gear, { ...plain, upgrade: 'humanity' }] } },
      }),
    ).toEqual({ ok: false, error: 'ITEM_LOCKED' });
    // MG: zwykłe oko i ulepszone obok siebie — dwa osobne wiersze, nie stos.
    await emitAck(gm, 'character:update', {
      characterId,
      patch: {
        data: {
          gear: [...before.gear, plain, { ...plain, id: 'eye-soft', upgrade: 'humanity' }],
        },
      },
    });
    const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    const ack = await emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId,
      action: 'install',
      entryId: 'cyberware.oko-przykladowe',
      payment: 'installOnly',
    });
    expect(ack.ok).toBe(true);
    const roll = (await card).message.roll;
    // 2k6 → 1k6: jedna kość, a montaż wziął ulepszoną sztukę, nie pierwszą z brzegu.
    expect(roll?.notation).toBe('1d6');
    expect(roll?.outcome?.detail).toContain('Łagodniejsza cyborgizacja: 2k6 → 1k6');
    const after = await sheetOf(gm, characterId);
    expect(after.gear.some((row) => row.id === 'eye-soft')).toBe(false);
    expect(after.gear.some((row) => row.id === 'eye-plain')).toBe(true);
    // Sprzątanie: dalsze testy liczą wszczepy i saldo od stanu sprzed.
    await emitAck(gm, 'character:update', {
      characterId,
      patch: {
        data: {
          gear: before.gear,
          cyberware: before.cyberware,
          eddies: before.eddies,
          humanityCurrent: before.humanityCurrent,
        },
      },
    });
  });

  it('borgizacja kosztuje sufit podwójnie', async () => {
    const before = await sheetOf(vex, characterId);
    const beforeCeiling =
      60 - before.cyberware.reduce((s, r) => s + (r.humanityMaxPenalty ?? 0), 0);
    const ack = await emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId,
      action: 'install',
      entryId: 'cyberware.ramownica-przykladowa',
    });
    expect(ack.ok).toBe(true);
    const after = await sheetOf(vex, characterId);
    expect(after.cyberware.at(-1)?.humanityMaxPenalty).toBe(4);
    const afterCeiling = 60 - after.cyberware.reduce((s, r) => s + (r.humanityMaxPenalty ?? 0), 0);
    expect(beforeCeiling - afterCeiling).toBe(4);
  });

  it('usunięcie oddaje sufit, ale nie oddaje punktów', async () => {
    const before = await sheetOf(vex, characterId);
    const rowId = before.cyberware.at(-1)?.id;
    const ack = await emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId,
      action: 'remove',
      rowId,
    });
    expect(ack.ok).toBe(true);
    const after = await sheetOf(vex, characterId);
    expect(after.cyberware.some((row) => row.id === rowId)).toBe(false);
    expect(after.humanityCurrent).toBe(before.humanityCurrent);
  });

  it('odmawia usunięcia wiersza, którego na karcie nie ma', async () => {
    const ack = await emitAck(gm, 'character:cyberware', {
      characterId,
      action: 'remove',
      rowId: 'nie-ma-takiego',
    });
    expect(ack).toEqual({ ok: false, error: 'ROW_NOT_FOUND' });
  });

  it('terapia oddaje 2k6 i nigdy nie przekracza sufitu', async () => {
    // Najpierw zjedź nisko, żeby terapia miała co odrabiać.
    await emitAck<CharacterView>(vex, 'character:update', {
      characterId,
      patch: { data: { humanityCurrent: 10 } },
    });
    const before = await sheetOf(vex, characterId);
    const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    const ack = await emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId,
      action: 'therapy',
      therapy: 'ordinary',
    });
    expect(ack.ok).toBe(true);
    const roll = (await card).message.roll;
    expect(roll?.notation).toBe('2d6');
    expect(roll?.title).toContain('Terapia');

    const after = await sheetOf(vex, characterId);
    expect(after.humanityCurrent).toBe(10 + (roll?.total ?? 0));
    // Etap 23b: tydzień u Medyka to 500 ed (s. 375) — ×2 w cenniku domowym (47a).
    expect(before.eddies - after.eddies).toBe(1000);

    // Druga tura terapii z poziomu tuż pod sufitem — nadwyżka przepada.
    const ceiling = 60 - after.cyberware.reduce((s, r) => s + (r.humanityMaxPenalty ?? 0), 0);
    await emitAck<CharacterView>(gm, 'character:update', {
      characterId,
      patch: { data: { humanityCurrent: ceiling - 1 } },
    });
    const second = await emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId,
      action: 'therapy',
      therapy: 'extreme',
    });
    expect(second.ok).toBe(true);
    const capped = await sheetOf(vex, characterId);
    expect(capped.humanityCurrent).toBe(ceiling);
  });

  it('odrzuca nieznaną terapię', async () => {
    const ack = await emitAck(gm, 'character:cyberware', {
      characterId,
      action: 'therapy',
      therapy: 'cudowna',
    });
    expect(ack).toEqual({ ok: false, error: 'BAD_REQUEST' });
  });

  it('rzut na EMP idzie z Człowieczeństwa, nie z cechy na karcie', async () => {
    await emitAck<CharacterView>(vex, 'character:update', {
      characterId,
      patch: { data: { humanityCurrent: 34 } },
    });
    // Od 19.10 gracz rzuca Test tylko na wezwanie MG; liczy się rozbicie, więc rzuca MG.
    const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    const ack = await emitAck<{ messageId: number }>(gm, 'character:roll', {
      characterId,
      visibility: 'public',
      request: { kind: 'stat', statId: 'emp' },
    });
    expect(ack.ok).toBe(true);
    const roll = (await card).message.roll;
    // EMP bazowe 6, Człowieczeństwo 34 → EMP bieżące 3.
    expect(roll?.notation).toBe('1d10+3');
    expect(roll?.breakdown?.[0]?.label).toContain('obniżona Człowieczeństwem');
  });

  it('Człowieczeństwo poniżej zera przechodzi przez zapis i daje ostrą cyberpsychozę', async () => {
    const ack = await emitAck<CharacterView>(gm, 'character:update', {
      characterId,
      patch: { data: { humanityCurrent: -4 } },
    });
    expect(ack.ok).toBe(true);
    const data = await sheetOf(gm, characterId);
    expect(data.humanityCurrent).toBe(-4);
  });
});

/**
 * Odmowy montażu i Test operacji (04.09.2026, s. 111 i s. 226).
 *
 * Osobne `describe`, bo te testy potrzebują **czystej karty** — zestaw wyżej
 * kończy pracę z okiem, wkładką i ramownicą w ciele, a cała treść tych
 * asercji to pytanie „czy jest gdzie to wszczepić".
 */
describe('montaż: gniazda i Test operacji', () => {
  let gm: ClientSocket;
  let vex: ClientSocket;
  let patientId: string;
  let medicId: string;

  it('zakłada pacjenta z pieniędzmi i Medyka z Chirurgią', async () => {
    const gmConn = createSocket(gmCookie);
    const vexConn = createSocket(vexCookie);
    gm = gmConn.socket;
    vex = vexConn.socket;
    await Promise.all([gmConn.firstSync, vexConn.firstSync]);

    const patient = await emitAck<CharacterView>(gm, 'character:create', {
      name: 'Pacjent',
      ownerId: vexId,
    });
    if (!patient.ok || !patient.data) throw new Error('character:create failed');
    patientId = patient.data.id;
    await emitAck(gm, 'character:update', {
      characterId: patientId,
      patch: { data: { eddies: 50_000, humanityCurrent: 60 } },
    });

    // Medyk rangi 3 z trzema punktami w Chirurgii: Umiejętność Chirurgia 6.
    const medic = await emitAck<CharacterView>(gm, 'character:create', {
      name: 'Doktor',
      ownerId: vexId,
    });
    if (!medic.ok || !medic.data) throw new Error('character:create failed');
    medicId = medic.data.id;
    const patched = await emitAck<CharacterView>(gm, 'character:update', {
      characterId: medicId,
      patch: {
        data: { roleId: 'medtech', roleAbilityRank: 3, medicine: { surgery: 3 }, eddies: 50_000 },
      },
    });
    expect(patched.ok).toBe(true);
  });

  it('MG przechodzi przez odmowę, ale karta czatu ją zapisuje', async () => {
    const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    const ack = await emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId: patientId,
      action: 'install',
      entryId: 'cyberware.wkladka-teleoptyczna',
      payment: 'none',
    });
    expect(ack.ok).toBe(true);
    const roll = (await card).message.roll;
    expect(roll?.outcome?.detail).toContain('cyborgizacji podstawowej');
    expect(roll?.outcome?.detail).toContain('montaż MG');
    const sheet = await sheetOf(gm, patientId);
    expect(sheet.cyberware).toHaveLength(1);
    // Sprzątamy po wyjątku MG — reszta zestawu liczy gniazda od zera.
    await emitAck(gm, 'character:cyberware', {
      characterId: patientId,
      action: 'remove',
      rowId: sheet.cyberware[0]?.id,
    });
  });

  it('borgizacja wchodzi bez podstawy — ramownica jest podstawą sama dla siebie', async () => {
    // Odpowiedź `ok` przychodzi i po nieudanym Teście — liczy się brak odmowy.
    const ack = await emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId: patientId,
      action: 'install',
      entryId: 'cyberware.ramownica-przykladowa',
      surgeon: { kind: 'character', characterId: medicId },
    });
    expect(ack.ok).toBe(true);
  });

  it('Test montażu: wynik decyduje, czy wszczep wchodzi, czy przepada (s. 226)', async () => {
    const before = await sheetOf(gm, patientId);
    const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    const ack = await emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId: patientId,
      action: 'install',
      entryId: 'cyberware.sprzeg-neuralny-przykladowy',
      // Ripperdoc bez umiejętności, klinika PT 15 — porażka jest niemal pewna,
      // ale „niemal" nie wystarczy na asercję: 1k10 wybucha na dziesiątce.
      surgeon: { kind: 'gm', skill: 0 },
    });
    expect(ack.ok).toBe(true);
    const roll = (await card).message.roll;
    expect(roll?.title).toBe('Montaż — Sprzęg neuralny przykładowy');
    expect(roll?.actor).toBe('Ripperdoc');
    expect(roll?.outcome?.detail).toContain('vs PT 15');

    const after = await sheetOf(gm, patientId);
    if (roll?.outcome?.success) {
      expect(after.cyberware.length).toBe(before.cyberware.length + 1);
    } else {
      // „Cyborgizacja ulega zniszczeniu" — wiersz nie powstaje, pieniądze schodzą,
      // a Człowieczeństwa nikt nie traci, bo nic nie zostało wszczepione.
      expect(roll?.outcome?.label).toBe('Wszczep zniszczony');
      expect(after.cyberware.length).toBe(before.cyberware.length);
      expect(after.humanityCurrent).toBe(before.humanityCurrent);
      expect(after.eddies).toBe(before.eddies - 5000);
    }
  });

  it('Medyk z karty rzuca własną Chirurgią', async () => {
    const before = await sheetOf(gm, patientId);
    const surgeryCard = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    const ack = await emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId: patientId,
      action: 'install',
      entryId: 'cyberware.tatuaz-przykladowy',
      surgeon: { kind: 'character', characterId: medicId },
    });
    expect(ack.ok).toBe(true);
    const roll = (await surgeryCard).message.roll;
    expect(roll?.title).toBe('Montaż — Tatuaż świecący przykładowy');
    expect(roll?.actor).toBe('Doktor');
    // TECHNIKA + Chirurgia 6 vs PT 13 (galeria) — porażka wymagałaby jedynki.
    expect(roll?.breakdown?.some((row) => row.label === 'Chirurgia')).toBe(true);
    if (roll?.outcome?.success) {
      const after = await sheetOf(gm, patientId);
      expect(after.cyberware.length).toBe(before.cyberware.length + 1);
    }
  });

  it('sam sobie nie wszczepi tego, czego nie ma w galerii (s. 226)', async () => {
    const ack = await emitAck(gm, 'character:cyberware', {
      characterId: medicId,
      action: 'install',
      entryId: 'cyberware.oko-przykladowe',
      surgeon: { kind: 'character', characterId: medicId },
    });
    expect(ack).toEqual({ ok: false, error: 'SELF_INSTALL' });
  });

  it('sam sobie wszczepia to, co galeria wydaje przez ladę', async () => {
    const ack = await emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId: medicId,
      action: 'install',
      entryId: 'cyberware.tatuaz-przykladowy',
      surgeon: { kind: 'character', characterId: medicId },
    });
    expect(ack.ok).toBe(true);
  });

  it('postać bez Chirurgii nie operuje — od tego jest ripperdoc MG', async () => {
    const ack = await emitAck(gm, 'character:cyberware', {
      characterId: patientId,
      action: 'install',
      entryId: 'cyberware.tatuaz-przykladowy',
      surgeon: { kind: 'character', characterId: patientId },
    });
    expect(ack).toEqual({ ok: false, error: 'NO_SURGERY_SKILL' });
  });

  it('gracz nie montuje wprost — od etapu 77 wyłącznie u Medyka przy figurze', async () => {
    const before = await sheetOf(gm, patientId);
    for (const surgeon of [
      { kind: 'character', characterId: medicId },
      { kind: 'gm', skill: 12 },
      { kind: 'none' },
    ]) {
      const ack = await emitAck(vex, 'character:cyberware', {
        characterId: patientId,
        action: 'install',
        entryId: 'cyberware.tatuaz-przykladowy',
        surgeon,
      });
      expect(ack).toEqual({ ok: false, error: 'CHROME_AT_MEDTECH' });
    }
    // Odmowa przed rzutem i przed pieniędzmi — karta nietknięta.
    const after = await sheetOf(gm, patientId);
    expect(after.cyberware).toHaveLength(before.cyberware.length);
    expect(after.eddies).toBe(before.eddies);
  });

  it('odrzuca poziom chirurga spoza skali', async () => {
    const ack = await emitAck(gm, 'character:cyberware', {
      characterId: patientId,
      action: 'install',
      entryId: 'cyberware.tatuaz-przykladowy',
      surgeon: { kind: 'gm', skill: 99 },
    });
    expect(ack).toEqual({ ok: false, error: 'BAD_SURGEON' });
  });
});

/**
 * Etap 59a: chrom i sprzęt, które zmieniają liczby karty. Serwer pilnuje trzech
 * rzeczy, których klient nie rozstrzyga: przycinania PW do maksimum z wszczepem,
 * łaty gracza podłączającej egzoszkielet i czipu nazywanego raz.
 */
describe('chrom zmieniający liczby karty (etap 59a)', () => {
  let gm: ClientSocket;
  let vex: ClientSocket;
  let id: string;
  const lace = { id: 'lace-1', name: 'Przeszczep splotu mięśniowo-kostnego', notes: '' };
  const chip = { id: 'chip-1', name: 'Czip Umiejętności', notes: '' };
  const exo = { id: 'exo-1', name: 'Ramownica linearna ∑ (Sigma)', notes: '', qty: 1 };

  it('zakłada postać gracza z BC 5 (35 PW)', async () => {
    const gmConn = createSocket(gmCookie);
    const vexConn = createSocket(vexCookie);
    gm = gmConn.socket;
    vex = vexConn.socket;
    await Promise.all([gmConn.firstSync, vexConn.firstSync]);
    const created = await emitAck<CharacterView>(gm, 'character:create', {
      name: 'Hydraulik',
      ownerId: vexId,
    });
    if (!created.ok || !created.data) throw new Error('character:create failed');
    id = created.data.id;
    expect((await sheetOf(gm, id)).hpCurrent).toBe(35);
  });

  it('przeszczep splotu podnosi sufit PW, a jego wyjęcie ścina pulę', async () => {
    const withLace = await emitAck<CharacterView>(gm, 'character:update', {
      characterId: id,
      patch: { data: { cyberware: [lace], hpCurrent: 40 } },
    });
    expect(withLace.ok).toBe(true);
    // 10 + 5 × ⌈(7 + 5) / 2⌉ — bez wszczepu zapis przyciąłby do 35.
    expect((await sheetOf(gm, id)).hpCurrent).toBe(40);
    await emitAck(gm, 'character:update', { characterId: id, patch: { data: { cyberware: [] } } });
    expect((await sheetOf(gm, id)).hpCurrent).toBe(35);
  });

  it('gracz sam podłącza egzoszkielet, ale nie dopisze go sobie', async () => {
    await emitAck(gm, 'character:update', { characterId: id, patch: { data: { gear: [exo] } } });
    const connect = await emitAck(vex, 'character:update', {
      characterId: id,
      patch: { data: { gear: [{ ...exo, connected: true }] } },
    });
    expect(connect.ok).toBe(true);
    expect((await sheetOf(vex, id)).gear[0]?.connected).toBe(true);
    const second = await emitAck(vex, 'character:update', {
      characterId: id,
      patch: {
        data: {
          gear: [
            { ...exo, connected: true },
            { ...exo, id: 'exo-2' },
          ],
        },
      },
    });
    expect(second).toEqual({ ok: false, error: 'ITEM_LOCKED' });
  });

  it('gracz nazywa czip raz, drugą zmianę robi już tylko MG', async () => {
    await emitAck(gm, 'character:update', {
      characterId: id,
      patch: { data: { cyberware: [chip] } },
    });
    const named = await emitAck(vex, 'character:update', {
      characterId: id,
      patch: { data: { cyberware: [{ ...chip, skillId: 'perception' }] } },
    });
    expect(named.ok).toBe(true);
    expect((await sheetOf(vex, id)).cyberware[0]?.skillId).toBe('perception');
    const renamed = await emitAck(vex, 'character:update', {
      characterId: id,
      patch: { data: { cyberware: [{ ...chip, skillId: 'handgun' }] } },
    });
    expect(renamed).toEqual({ ok: false, error: 'ITEM_LOCKED' });
    const byGm = await emitAck(gm, 'character:update', {
      characterId: id,
      patch: { data: { cyberware: [{ ...chip, skillId: 'handgun' }] } },
    });
    expect(byGm.ok).toBe(true);
  });
});

describe('etap 76a: montaż w miejsce na ciele, czipy i Uchwyt', () => {
  let gm: ClientSocket;
  let vex: ClientSocket;
  let id: string;

  const install = (socket: ClientSocket, entryId: string, bodySlot?: unknown) =>
    emitAck<{ messageId: number }>(socket, 'character:cyberware', {
      characterId: id,
      action: 'install',
      entryId,
      ...(bodySlot !== undefined ? { bodySlot } : {}),
    });

  it('zakłada postać gracza z pieniędzmi i Człowieczeństwem', async () => {
    const gmConn = createSocket(gmCookie);
    const vexConn = createSocket(vexCookie);
    gm = gmConn.socket;
    vex = vexConn.socket;
    await Promise.all([gmConn.firstSync, vexConn.firstSync]);
    const created = await emitAck<CharacterView>(gm, 'character:create', {
      name: 'Chrom',
      ownerId: vexId,
    });
    if (!created.ok || !created.data) throw new Error('character:create failed');
    id = created.data.id;
    const stats = (created.data.data as CpredCharacterData).stats;
    const updated = await emitAck(gm, 'character:update', {
      characterId: id,
      patch: { data: { eddies: 500_000, stats: { ...stats, emp: 8 }, humanityCurrent: 80 } },
    });
    expect(updated.ok).toBe(true);
  });

  it('„+” w prawej ręce: podstawa ląduje z bodySlot i limb', async () => {
    expect((await install(gm, 'cyberware.reka-przykladowa', 'armRight')).ok).toBe(true);
    const sheet = await sheetOf(gm, id);
    expect(sheet.cyberware[0]).toMatchObject({
      compendiumId: 'cyberware.reka-przykladowa',
      bodySlot: 'armRight',
      limb: 'arm',
      foundation: true,
      slots: 4,
    });
  });

  it('wszczepu do ręki nie wstawi w nogę nikt, także MG; bzdura to BAD_REQUEST', async () => {
    expect(await install(gm, 'cyberware.ostrza-przykladowe', 'legRight')).toEqual({
      ok: false,
      error: 'BODY_SLOT_MISMATCH',
    });
    expect(await install(gm, 'cyberware.ostrza-przykladowe', 'ogon')).toEqual({
      ok: false,
      error: 'BAD_REQUEST',
    });
  });

  // Odmowy gniazd w pudełku (NO_SLOTS_HERE, PLACE_TAKEN, MISSING_FOUNDATION)
  // dla gracza sprawdza od etapu 77 okno Medyka (`chrome-clinic.test.ts`,
  // `chromeclinic.test.ts`) — tędy montuje już tylko MG.
  it('cztery ostrza wypełniają prawą rękę', async () => {
    for (let n = 0; n < 4; n += 1) {
      expect((await install(gm, 'cyberware.ostrza-przykladowe', 'armRight')).ok).toBe(true);
    }
    const sheet = await sheetOf(gm, id);
    expect(sheet.cyberware.filter((row) => row.bodySlot === 'armRight')).toHaveLength(5);
  });

  it('MG przechodzi przez NO_SLOTS_HERE, a karta czatu mówi, w którym miejscu', async () => {
    const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    expect((await install(gm, 'cyberware.ostrza-przykladowe', 'armRight')).ok).toBe(true);
    expect((await card).message.roll?.outcome?.detail).toContain(
      'W prawej cyberręce nie ma wolnych gniazd',
    );
  });

  it('Sprzęg neuralny wchodzi jako podstawa', async () => {
    expect((await install(gm, 'cyberware.sprzeg-neuralny-przykladowy')).ok).toBe(true);
  });

  it('po Gnieździe czip wchodzi; Gniazdo i Uchwyt zajmują gniazda Sprzęgu', async () => {
    expect((await install(gm, 'cyberware.gniazdo-czipow-przykladowe')).ok).toBe(true);
    // Czip „Bez operacji” gracz wkłada sam, bez Medyka i bez Testu — ale
    // z Wyposażenia (zmiana decyzji MG z 03.12, etap 77a).
    const chip = 'cyberware.czip-przykladowy';
    const plug = (payment?: string) =>
      emitAck(vex, 'character:cyberware', {
        characterId: id,
        action: 'install',
        entryId: chip,
        ...(payment ? { payment } : {}),
      });
    expect(await plug()).toEqual({ ok: false, error: 'CHIP_FROM_GEAR' });
    expect(await plug('installOnly')).toEqual({ ok: false, error: 'CYBERWARE_NOT_IN_GEAR' });
    const gearAck = await emitAck(gm, 'character:update', {
      characterId: id,
      patch: {
        data: { gear: [{ id: 'chip1', name: 'Czip', notes: '', compendiumId: chip, qty: 1 }] },
      },
    });
    expect(gearAck.ok).toBe(true);
    const before = (await sheetOf(gm, id)).eddies;
    expect((await plug('installOnly')).ok).toBe(true);
    const plugged = await sheetOf(gm, id);
    expect(plugged.gear.some((row) => row.compendiumId === chip)).toBe(false);
    expect(plugged.eddies).toBe(before);
    // Wszczepu z PT gracz z plecaka sam nie wstawi — to robota Medyka.
    expect(
      await emitAck(vex, 'character:cyberware', {
        characterId: id,
        action: 'install',
        entryId: 'cyberware.ostrza-przykladowe',
        payment: 'installOnly',
        bodySlot: 'armRight',
      }),
    ).toEqual({ ok: false, error: 'CHROME_AT_MEDTECH' });
    expect((await install(gm, 'cyberware.uchwyt-przykladowy', 'neural')).ok).toBe(true);
    const sheet = await sheetOf(gm, id);
    const byEntry = (entryId: string) =>
      sheet.cyberware.find((row) => row.compendiumId === entryId);
    expect(byEntry('cyberware.gniazdo-czipow-przykladowe')).toMatchObject({ chipSockets: 1 });
    expect(byEntry('cyberware.czip-przykladowy')).toMatchObject({ chip: true });
    expect(byEntry('cyberware.uchwyt-przykladowy')).toMatchObject({
      slotFamily: 'neuralware',
      bodySlot: 'neural',
    });
  });

  it('gracz wyjmuje czip sam do Wyposażenia, ale wszczepu z PT — nie', async () => {
    const sheet = await sheetOf(gm, id);
    const chipRow = sheet.cyberware.find(
      (row) => row.compendiumId === 'cyberware.czip-przykladowy',
    )!;
    const link = sheet.cyberware.find(
      (row) => row.compendiumId === 'cyberware.sprzeg-neuralny-przykladowy',
    )!;
    expect(
      await emitAck(vex, 'character:cyberware', {
        characterId: id,
        action: 'remove',
        rowId: link.id,
      }),
    ).toEqual({ ok: false, error: 'CHROME_AT_MEDTECH' });
    expect(
      (
        await emitAck(vex, 'character:cyberware', {
          characterId: id,
          action: 'remove',
          rowId: chipRow.id,
        })
      ).ok,
    ).toBe(true);
    const after = await sheetOf(gm, id);
    expect(after.cyberware.some((row) => row.id === chipRow.id)).toBe(false);
    expect(
      after.gear.filter((row) => row.compendiumId === 'cyberware.czip-przykladowy'),
    ).toHaveLength(1);
  });

  it('gracz nie przestawi ostrza do nogi łatą karty', async () => {
    const sheet = await sheetOf(gm, id);
    const blade = sheet.cyberware.find(
      (row) => row.compendiumId === 'cyberware.ostrza-przykladowe',
    )!;
    const moved = sheet.cyberware.map((row) =>
      row.id === blade.id ? { ...row, bodySlot: 'legLeft' } : row,
    );
    expect(
      await emitAck(vex, 'character:update', {
        characterId: id,
        patch: { data: { cyberware: moved } },
      }),
    ).toEqual({ ok: false, error: 'BODY_SLOT_MISMATCH' });
  });
});

/**
 * Etap 79d1 — błędy chromu z bramki MG (04.12): pamięć czipów (B4, #92), czip
 * w walce za Akcję (G17), chrom statysty tylko dla MG (B7, #94) i Rana
 * Krytyczna w pudełku (G8). Ręka biologiczna (B3) i System nasłuchowy (B5) —
 * `shared` (`chrome-79d.test.ts`) i E2E `t79-k04-k20-rece` / `t79-k09-borgizacje`.
 */
describe('etap 79d1: czipy, statysta, rana', () => {
  let gm: ClientSocket;
  let vex: ClientSocket;
  let id: string;
  const chip = 'cyberware.czip-przykladowy';

  const plug = () =>
    emitAck<{ messageId: number }>(vex, 'character:cyberware', {
      characterId: id,
      action: 'install',
      entryId: chip,
      payment: 'installOnly',
    });
  const unplug = async () => {
    const row = (await sheetOf(gm, id)).cyberware.find((entry) => entry.compendiumId === chip)!;
    return emitAck(vex, 'character:cyberware', {
      characterId: id,
      action: 'remove',
      rowId: row.id,
    });
  };
  const gmInstall = (characterId: string, entryId: string, bodySlot?: string) =>
    emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId,
      action: 'install',
      entryId,
      ...(bodySlot ? { bodySlot } : {}),
    });

  it('zakłada postać gracza ze Sprzęgiem, Gniazdem i czipem w Wyposażeniu', async () => {
    const gmConn = createSocket(gmCookie);
    const vexConn = createSocket(vexCookie);
    gm = gmConn.socket;
    vex = vexConn.socket;
    await Promise.all([gmConn.firstSync, vexConn.firstSync]);
    const created = await emitAck<CharacterView>(gm, 'character:create', {
      name: 'Czipiarz',
      ownerId: vexId,
    });
    if (!created.ok || !created.data) throw new Error('character:create failed');
    id = created.data.id;
    const stats = (created.data.data as CpredCharacterData).stats;
    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId: id,
          patch: {
            data: {
              eddies: 50_000,
              stats: { ...stats, emp: 8 },
              humanityCurrent: 80,
              gear: [{ id: 'chip1', name: 'Czip', notes: '', compendiumId: chip, qty: 1 }],
            },
          },
        })
      ).ok,
    ).toBe(true);
    expect((await gmInstall(id, 'cyberware.sprzeg-neuralny-przykladowy')).ok).toBe(true);
    expect((await gmInstall(id, 'cyberware.gniazdo-czipow-przykladowe')).ok).toBe(true);
  });

  it('B4: pierwszy raz czip kosztuje UC, ponowne włożenie — nie; karta go pamięta', async () => {
    const before = (await sheetOf(gm, id)).humanityCurrent;
    expect((await plug()).ok).toBe(true);
    const first = await sheetOf(gm, id);
    expect(first.humanityCurrent).toBeLessThan(before);
    expect(first.knownChips).toEqual([chip]);

    expect((await unplug()).ok).toBe(true);
    const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    expect((await plug()).ok).toBe(true);
    const second = await sheetOf(gm, id);
    expect(second.humanityCurrent).toBe(first.humanityCurrent);
    expect(second.knownChips).toEqual([chip]);
    const message = (await card).message;
    expect(message.roll?.outcome?.label).toBe('Bez utraty Człowieczeństwa');
    expect(message.roll?.outcome?.detail).toContain('znany czip');
  });

  it('B4: gracz nie dopisze sobie znanego czipu łatą karty, MG może', async () => {
    expect(
      await emitAck(vex, 'character:update', {
        characterId: id,
        patch: { data: { knownChips: [chip, 'cyberware.inny'] } },
      }),
    ).toEqual({ ok: false, error: 'FORBIDDEN' });
    const ack = await emitAck<CharacterView>(gm, 'character:update', {
      characterId: id,
      patch: { data: { knownChips: [chip] } },
    });
    expect(ack.ok).toBe(true);
  });

  it('G17: w walce czip zmienia się za Akcję, tylko w swojej turze', async () => {
    const scene = await emitAck<SceneView>(gm, 'scene:create', { name: 'Zaplecze' });
    if (!scene.ok || !scene.data) throw new Error('scene:create failed');
    const sceneId = scene.data.id;
    const activated = waitFor(vex, 'scene:activate');
    await emitAck(gm, 'scene:activate', { sceneId });
    await activated;
    const mine = await emitAck<TokenView>(gm, 'token:create', {
      sceneId,
      name: 'Czipiarz',
      x: 0,
      y: 0,
      ownerId: vexId,
      characterId: id,
    });
    const foe = await emitAck<TokenView>(gm, 'token:create', {
      sceneId,
      name: 'Ochroniarz',
      x: 200,
      y: 0,
    });
    if (!mine.ok || !mine.data || !foe.ok || !foe.data) throw new Error('token:create failed');
    const started = await emitAck<CombatView>(gm, 'combat:start', {
      sceneId,
      tokenIds: [mine.data.id, foe.data.id],
    });
    if (!started.ok || !started.data) throw new Error('combat:start failed');
    const rowOf = (view: CombatView, tokenId: string) =>
      view.combatants.find((row) => row.tokenId === tokenId)!;
    await emitAck(gm, 'combat:set-initiative', {
      combatantId: rowOf(started.data, foe.data.id).id,
      initiative: 20,
    });
    await emitAck(gm, 'combat:set-initiative', {
      combatantId: rowOf(started.data, mine.data.id).id,
      initiative: 5,
    });
    // Runda 1: tura ochroniarza — czipu nie ruszy się poza swoją turą.
    expect((await emitAck<CombatView>(gm, 'combat:next', {})).ok).toBe(true);
    expect(await unplug()).toEqual({ ok: false, error: 'NOT_YOUR_TURN' });
    // Tura czipiarza: wyjęcie za Akcję, a drugi ruch czipem w tej turze — już nie.
    const turn = await emitAck<CombatView>(gm, 'combat:next', {});
    if (!turn.ok || !turn.data) throw new Error('combat:next failed');
    expect(turn.data.activeCombatantId).toBe(rowOf(turn.data, mine.data.id).id);
    expect((await unplug()).ok).toBe(true);
    const refused = await plug();
    expect(refused.ok).toBe(false);
    expect((await sheetOf(gm, id)).cyberware.some((row) => row.compendiumId === chip)).toBe(false);
    expect((await emitAck(gm, 'combat:end', {})).ok).toBe(true);
    // Poza walką czip wchodzi bez Akcji (i bez UC — jest znany).
    expect((await plug()).ok).toBe(true);
  });

  it('B7: chrom statysty bez właściciela — karta UC tylko u MG', async () => {
    const created = await emitAck<CharacterView>(gm, 'character:create', { name: 'Rębajło' });
    if (!created.ok || !created.data) throw new Error('character:create failed');
    const npcId = created.data.id;
    const seen: ChatMessageBroadcast[] = [];
    const listen = (payload: ChatMessageBroadcast) => seen.push(payload);
    vex.on('chat:message', listen);
    const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    const gift = await emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId: npcId,
      action: 'install',
      entryId: 'cyberware.sprzeg-neuralny-przykladowy',
      payment: 'none',
    });
    expect(gift.ok).toBe(true);
    expect((await card).message.kind).toBe('gmroll');
    // Karta gracza dostaje swoje karty natychmiast; chwila zapasu na spóźnioną.
    await new Promise((done) => setTimeout(done, 200));
    vex.off('chat:message', listen);
    expect(seen).toHaveLength(0);
  });

  it('G8: Rana Krytyczna ręki — MG przechodzi, a karta czatu zapisuje odmowę', async () => {
    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId: id,
          patch: {
            data: {
              criticalInjuries: [
                { id: 'injury.body-zlamana-reka', name: 'Złamana ręka', effect: 'Ręka bezwładna.' },
              ],
            },
          },
        })
      ).ok,
    ).toBe(true);
    const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    expect((await gmInstall(id, 'cyberware.reka-przykladowa', 'armLeft')).ok).toBe(true);
    expect((await card).message.roll?.outcome?.detail).toContain('Rana Krytyczna');
  });
});

describe('etap 79d2: Umiejętność czipu przed zapłatą i „Przejmij” przy cyberpsychozie', () => {
  let gm: ClientSocket;
  let vex: ClientSocket;
  let id: string;
  let skillChip: string;

  const plug = (skillId?: string) =>
    emitAck<{ messageId: number }>(vex, 'character:cyberware', {
      characterId: id,
      action: 'install',
      entryId: skillChip,
      payment: 'installOnly',
      ...(skillId ? { skillId } : {}),
    });

  it('zakłada gracza ze Sprzęgiem, Gniazdem i Czipem Umiejętności w Wyposażeniu', async () => {
    const gmConn = createSocket(gmCookie);
    const vexConn = createSocket(vexCookie);
    gm = gmConn.socket;
    vex = vexConn.socket;
    await Promise.all([gmConn.firstSync, vexConn.firstSync]);
    // Wymyślony wpis próbki pod nazwą z tabeli chromu (`cpredIsSkillChip`).
    skillChip = 'cyberware.czip-umiejetnosci';
    const created = await emitAck<CharacterView>(gm, 'character:create', {
      name: 'Wariatka',
      ownerId: vexId,
    });
    if (!created.ok || !created.data) throw new Error('character:create failed');
    id = created.data.id;
    const stats = (created.data.data as CpredCharacterData).stats;
    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId: id,
          patch: {
            data: {
              eddies: 50_000,
              stats: { ...stats, emp: 8 },
              humanityCurrent: 80,
              gear: [
                {
                  id: 'sc1',
                  name: 'Czip Umiejętności',
                  notes: '',
                  compendiumId: skillChip,
                  qty: 1,
                },
              ],
            },
          },
        })
      ).ok,
    ).toBe(true);
    for (const entryId of [
      'cyberware.sprzeg-neuralny-przykladowy',
      'cyberware.gniazdo-czipow-przykladowe',
    ]) {
      expect(
        (await emitAck(gm, 'character:cyberware', { characterId: id, action: 'install', entryId }))
          .ok,
      ).toBe(true);
    }
  });

  it('B8: gracz nie włoży Czipu Umiejętności bez Umiejętności — odmowa przed UC', async () => {
    const before = (await sheetOf(gm, id)).humanityCurrent;
    expect(await plug()).toEqual({ ok: false, error: 'CHIP_SKILL_REQUIRED' });
    expect((await sheetOf(gm, id)).humanityCurrent).toBe(before);
  });

  it('B8: z Umiejętnością wchodzi; wyjęty leży w Wyposażeniu z Umiejętnością w nazwie', async () => {
    expect((await plug('perception')).ok).toBe(true);
    const plugged = await sheetOf(gm, id);
    const row = plugged.cyberware.find((entry) => entry.compendiumId === skillChip)!;
    expect(row.skillId).toBe('perception');
    expect(plugged.knownChips).toEqual([`${skillChip}|perception`]);

    expect(
      (
        await emitAck(vex, 'character:cyberware', {
          characterId: id,
          action: 'remove',
          rowId: row.id,
        })
      ).ok,
    ).toBe(true);
    const out = await sheetOf(gm, id);
    const gear = out.gear.find((entry) => entry.compendiumId === skillChip)!;
    expect(gear.skillId).toBe('perception');
    expect(gear.name).toMatch(/^Czip Umiejętności \(.+\)$/);
    // Nagrany czip wchodzi bez ponownego wyboru i bez UC (znany).
    expect((await plug()).ok).toBe(true);
    const again = await sheetOf(gm, id);
    expect(again.humanityCurrent).toBe(out.humanityCurrent);
    expect(again.cyberware.find((entry) => entry.compendiumId === skillChip)?.skillId).toBe(
      'perception',
    );
  });

  it('B6: „Przejmij” tylko przy Człowieczeństwie poniżej zera', async () => {
    expect(await emitAck(gm, 'character:gm-hold', { characterId: id, hold: true })).toEqual({
      ok: false,
      error: 'HOLD_NOT_PSYCHOTIC',
    });
    expect(await emitAck(vex, 'character:gm-hold', { characterId: id, hold: true })).toEqual({
      ok: false,
      error: 'FORBIDDEN',
    });
  });

  it('B6: przejęta postać jest u gracza do wglądu, ruch i karta — odmowa; „Oddaj” przywraca', async () => {
    const scene = await emitAck<SceneView>(gm, 'scene:create', { name: 'Klatka' });
    if (!scene.ok || !scene.data) throw new Error('scene:create failed');
    const sceneId = scene.data.id;
    const activated = waitFor(vex, 'scene:activate');
    await emitAck(gm, 'scene:activate', { sceneId });
    await activated;
    await emitAck(gm, 'scene:update', { sceneId, patch: { playerMove: 'explore' } });
    const token = await emitAck<TokenView>(gm, 'token:create', {
      sceneId,
      name: 'Wariatka',
      x: 0,
      y: 0,
      ownerId: vexId,
      characterId: id,
    });
    if (!token.ok || !token.data) throw new Error('token:create failed');
    const tokenId = token.data.id;
    expect((await emitAck(vex, 'token:move', { tokenId, x: 100, y: 0, final: true })).ok).toBe(
      true,
    );

    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId: id,
          patch: { data: { humanityCurrent: -3 } },
        })
      ).ok,
    ).toBe(true);
    const seen = new Promise<CharacterView>((done) => {
      const listen = ({ character }: { character: CharacterView }) => {
        if (character.id !== id || !character.heldOwnerId) return;
        vex.off('character:upsert', listen);
        done(character);
      };
      vex.on('character:upsert', listen);
    });
    const held = await emitAck<CharacterView>(gm, 'character:gm-hold', {
      characterId: id,
      hold: true,
    });
    if (!held.ok || !held.data) throw new Error('character:gm-hold failed');
    expect(held.data.ownerId).toBeNull();
    expect(held.data.heldOwnerId).toBe(vexId);
    // Gracz dostaje kartę dalej — do wglądu, z zapamiętanym sobą.
    expect((await seen).heldOwnerId).toBe(vexId);

    expect((await emitAck(vex, 'token:move', { tokenId, x: 200, y: 0, final: true })).ok).toBe(
      false,
    );
    expect(
      (await emitAck(vex, 'character:update', { characterId: id, patch: { name: 'Nie ja' } })).ok,
    ).toBe(false);
    // MG steruje sam.
    expect((await emitAck(gm, 'token:move', { tokenId, x: 200, y: 0, final: true })).ok).toBe(true);

    const back = await emitAck<CharacterView>(gm, 'character:gm-hold', {
      characterId: id,
      hold: false,
    });
    if (!back.ok || !back.data) throw new Error('character:gm-hold release failed');
    expect(back.data.ownerId).toBe(vexId);
    expect(back.data.heldOwnerId).toBeNull();
    expect((await emitAck(vex, 'token:move', { tokenId, x: 300, y: 0, final: true })).ok).toBe(
      true,
    );
    expect(await emitAck(gm, 'character:gm-hold', { characterId: id, hold: false })).toEqual({
      ok: false,
      error: 'HOLD_NOT_HELD',
    });
  });
});

describe('etap 79e1: cyberbroń jako stały wiersz broni', () => {
  let gm: ClientSocket;
  let vex: ClientSocket;
  let id: string;
  const claws = {
    id: 'cw-ros',
    name: 'Rosomaki',
    notes: '',
    type: 'cyberlimb',
    install: 'clinic',
    humanityLoss: 7,
  };

  it('wszczep w ciele daje wiersz broni `chrome:` poza limitem rąk', async () => {
    const gmConn = createSocket(gmCookie);
    const vexConn = createSocket(vexCookie);
    gm = gmConn.socket;
    vex = vexConn.socket;
    await Promise.all([gmConn.firstSync, vexConn.firstSync]);
    const created = await emitAck<CharacterView>(gm, 'character:create', {
      name: 'Szponiarz',
      ownerId: vexId,
    });
    if (!created.ok || !created.data) throw new Error('character:create failed');
    id = created.data.id;
    const ack = await emitAck(gm, 'character:update', {
      characterId: id,
      patch: { data: { cyberware: [claws] } },
    });
    expect(ack.ok).toBe(true);
    const sheet = await sheetOf(vex, id);
    expect(sheet.weapons.find((row) => row.id === 'chrome:cw-ros')).toMatchObject({
      name: 'Rosomaki',
      compendiumId: 'weapon.heavy-melee',
      damage: '3k6',
      chromeWeapon: 'rosomaki',
    });
  });

  it('gracz nie wyrzuci cyberbroni łatą karty (ITEM_LOCKED), uwagi zapisze', async () => {
    const sheet = await sheetOf(vex, id);
    const dropped = await emitAck(vex, 'character:update', {
      characterId: id,
      patch: { data: { weapons: sheet.weapons.filter((row) => row.id !== 'chrome:cw-ros') } },
    });
    expect(dropped).toMatchObject({ ok: false, error: 'ITEM_LOCKED' });
    const noted = await emitAck(vex, 'character:update', {
      characterId: id,
      patch: {
        data: {
          weapons: sheet.weapons.map((row) =>
            row.id === 'chrome:cw-ros' ? { ...row, notes: 'Szpony z Kabuki' } : row,
          ),
        },
      },
    });
    expect(noted.ok).toBe(true);
    expect((await sheetOf(vex, id)).weapons.find((row) => row.id === 'chrome:cw-ros')?.notes).toBe(
      'Szpony z Kabuki',
    );
  });

  it('wyjęty wszczep zabiera wiersz broni', async () => {
    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId: id,
          patch: { data: { cyberware: [] } },
        })
      ).ok,
    ).toBe(true);
    expect((await sheetOf(vex, id)).weapons.some((row) => row.id.startsWith('chrome:'))).toBe(
      false,
    );
  });
});

describe('etap 79e2: broń wbudowana, tarcza z ręki, Cyberdek', () => {
  let gm: ClientSocket;
  let vex: ClientSocket;
  let id: string;

  const install = (entryId: string, extra: Record<string, unknown> = {}) =>
    emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId: id,
      action: 'install',
      entryId,
      bodySlot: 'armRight',
      ...extra,
    });

  it('zakłada postać z cyberręką, Szponem, Zgrzytem, dekiem z Programem i Tarczą kuloodporną', async () => {
    const gmConn = createSocket(gmCookie);
    const vexConn = createSocket(vexCookie);
    gm = gmConn.socket;
    vex = vexConn.socket;
    await Promise.all([gmConn.firstSync, vexConn.firstSync]);
    const created = await emitAck<CharacterView>(gm, 'character:create', {
      name: 'Składak',
      ownerId: vexId,
    });
    if (!created.ok || !created.data) throw new Error('character:create failed');
    id = created.data.id;
    const stats = (created.data.data as CpredCharacterData).stats;
    const weapon = (rowId: string, compendiumId: string, name: string) => ({
      id: rowId,
      name,
      notes: '',
      compendiumId,
      damage: '3k6',
      ammoCurrent: 0,
      ammoMax: 0,
      ammoType: '',
      rof: '2',
    });
    const ack = await emitAck(gm, 'character:update', {
      characterId: id,
      patch: {
        data: {
          eddies: 50_000,
          stats: { ...stats, emp: 8 },
          humanityCurrent: 80,
          cyberware: [
            {
              id: 'cw-arm',
              name: 'Cyberręka przykładowa',
              notes: '',
              compendiumId: 'cyberware.reka-przykladowa',
              type: 'cyberlimb',
              install: 'hospital',
              foundation: true,
              slots: 4,
              limb: 'arm',
              bodySlot: 'armRight',
              humanityLoss: 7,
            },
          ],
          weapons: [
            weapon('w-szpon', 'weapon.szpon', 'Szpon'),
            weapon('w-zgrzyt', 'weapon.zgrzyt-9', 'Zgrzyt 9'),
          ],
          armor: [
            {
              id: 'a-bp',
              name: 'Tarcza kuloodporna',
              notes: '',
              compendiumId: 'armor.bulletproof-shield',
              sp: 10,
              spCurrent: 10,
              location: 'shield',
              equipped: false,
            },
          ],
          gear: [
            {
              id: 'g-dek',
              name: 'Dek przykładowy',
              notes: '',
              compendiumId: 'gear.dek-przykladowy',
              qty: 1,
            },
            { id: 'g-iskra', name: 'Iskra', notes: '', compendiumId: 'program.iskra', qty: 1 },
          ],
        },
      },
    });
    expect(ack).toMatchObject({ ok: true });
    // Ręce ustawia wyłącznie `weapon:draw` (pułapka 79e1).
    expect(
      await emitAck(vex, 'weapon:draw', { characterId: id, weaponRowId: 'w-szpon', mode: 'draw' }),
    ).toMatchObject({ ok: true });
    expect(
      (await emitAck(vex, 'character:deck', { characterId: id, action: 'plug', rowId: 'g-dek' }))
        .ok,
    ).toBe(true);
    const plugged = await sheetOf(vex, id);
    const iskra = plugged.gear.find((row) => row.compendiumId === 'program.iskra')!;
    expect(
      (
        await emitAck(vex, 'character:deck', {
          characterId: id,
          action: 'install',
          rowId: iskra.id,
        })
      ).ok,
    ).toBe(true);
  });

  it('G3a: Wysuwana broń biała bez broni — odmowa przed rzutem (także u MG)', async () => {
    expect(await install('cyberware.wysuwana-bron-biala')).toEqual({
      ok: false,
      error: 'BUILT_IN_REQUIRED',
    });
    // Pistolet nie jest bronią białą.
    expect(await install('cyberware.wysuwana-bron-biala', { builtInRowId: 'w-zgrzyt' })).toEqual({
      ok: false,
      error: 'BUILT_IN_MISMATCH',
    });
    expect((await sheetOf(gm, id)).cyberware).toHaveLength(1);
  });

  it('G3a: Szpon wchodzi w rękę — wiersz `chrome:` z liczbami Szponu, z rąk wypada', async () => {
    const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    expect((await install('cyberware.wysuwana-bron-biala', { builtInRowId: 'w-szpon' })).ok).toBe(
      true,
    );
    expect((await card).message.roll?.outcome?.detail).toContain('w ręce: Szpon');
    const sheet = await sheetOf(vex, id);
    const piece = sheet.cyberware.find(
      (row) => row.compendiumId === 'cyberware.wysuwana-bron-biala',
    )!;
    expect(sheet.weapons.find((row) => row.id === `chrome:${piece.id}`)).toMatchObject({
      name: 'Szpon',
      compendiumId: 'weapon.szpon',
      chromeWeapon: 'wysuwana-bron-biala',
    });
    expect(sheet.weapons.some((row) => row.id === 'w-szpon')).toBe(false);
    expect(sheet.drawnWeaponRowIds ?? []).not.toContain('w-szpon');
  });

  it('G3a: wyjęcie wszczepu oddaje Szpon na listę broni', async () => {
    const before = await sheetOf(gm, id);
    const piece = before.cyberware.find(
      (row) => row.compendiumId === 'cyberware.wysuwana-bron-biala',
    )!;
    const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    expect(
      (
        await emitAck(gm, 'character:cyberware', {
          characterId: id,
          action: 'remove',
          rowId: piece.id,
        })
      ).ok,
    ).toBe(true);
    expect((await card).message.roll?.outcome?.detail).toContain(
      'Broń wraca do Wyposażenia: Szpon',
    );
    const after = await sheetOf(gm, id);
    expect(after.weapons.find((row) => row.id === `${piece.id}-bron`)).toMatchObject({
      name: 'Szpon',
      compendiumId: 'weapon.szpon',
    });
    expect(after.weapons.some((row) => row.id.startsWith('chrome:'))).toBe(false);
  });

  it('G4: Wysuwana tarcza przychodzi złożona, rozkłada się `armor:wear`, wymienia na kuloodporną', async () => {
    expect((await install('cyberware.wysuwana-tarcza')).ok).toBe(true);
    const sheet = await sheetOf(vex, id);
    const piece = sheet.cyberware.find((row) => row.compendiumId === 'cyberware.wysuwana-tarcza')!;
    const rowId = `chrome:${piece.id}`;
    expect(sheet.armor.find((row) => row.id === rowId)).toMatchObject({
      location: 'shield',
      sp: 10,
      spCurrent: 10,
      equipped: false,
    });
    // Gracz nie wyrzuci jej łatą.
    expect(
      await emitAck(vex, 'character:update', {
        characterId: id,
        patch: { data: { armor: sheet.armor.filter((row) => row.id !== rowId) } },
      }),
    ).toMatchObject({ ok: false, error: 'ITEM_LOCKED' });
    expect(
      (await emitAck(vex, 'armor:wear', { characterId: id, armorRowId: rowId, mode: 'wear' })).ok,
    ).toBe(true);
    expect((await sheetOf(vex, id)).armor.find((row) => row.id === rowId)?.equipped).toBe(true);
    // MG psuje tarczę do 0 — zniszczonej nie złożysz.
    const worn = await sheetOf(gm, id);
    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId: id,
          patch: {
            data: {
              armor: worn.armor.map((row) => (row.id === rowId ? { ...row, spCurrent: 0 } : row)),
            },
          },
        })
      ).ok,
    ).toBe(true);
    expect((await sheetOf(vex, id)).armor.find((row) => row.id === rowId)).toMatchObject({
      spCurrent: 0,
      equipped: true,
    });
    expect(
      await emitAck(vex, 'armor:wear', { characterId: id, armorRowId: rowId, mode: 'remove' }),
    ).toEqual({ ok: false, error: 'SHIELD_BROKEN' });
    // Wymiana: ręka bierze Tarczę kuloodporną, zniszczona wraca odłożona.
    expect(
      (
        await emitAck(vex, 'armor:shield-swap', {
          characterId: id,
          armorRowId: rowId,
          shieldRowId: 'a-bp',
        })
      ).ok,
    ).toBe(true);
    const swapped = await sheetOf(vex, id);
    expect(swapped.armor.find((row) => row.id === rowId)).toMatchObject({
      spCurrent: 10,
      equipped: true,
    });
    expect(swapped.armor.find((row) => row.id === 'a-bp')).toMatchObject({
      spCurrent: 0,
      equipped: false,
    });
  });

  it('REK-03: Cyberdek bierze podpięty dek z Programem, +1 gniazdo; odpiąć się nie da', async () => {
    expect(await install('cyberware.cyberdek', { builtInRowId: 'g-nie-ma' })).toEqual({
      ok: false,
      error: 'BUILT_IN_MISMATCH',
    });
    expect(await install('cyberware.cyberdek', { builtInRowId: 'plugged' })).toMatchObject({
      ok: true,
    });
    const sheet = await sheetOf(vex, id);
    const piece = sheet.cyberware.find((row) => row.compendiumId === 'cyberware.cyberdek')!;
    expect(sheet.cyberdeck).toMatchObject({ name: 'Dek przykładowy', slots: 7, builtIn: piece.id });
    expect(sheet.cyberdeck?.installed.map((row) => row.compendiumId)).toEqual(['program.iskra']);
    expect(await emitAck(vex, 'character:deck', { characterId: id, action: 'unplug' })).toEqual({
      ok: false,
      error: 'DECK_BUILT_IN',
    });
  });

  it('REK-03: wyjęcie Cyberdeku niszczy dek, Program wraca do Wyposażenia', async () => {
    const before = await sheetOf(gm, id);
    const piece = before.cyberware.find((row) => row.compendiumId === 'cyberware.cyberdek')!;
    const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    expect(
      (
        await emitAck(gm, 'character:cyberware', {
          characterId: id,
          action: 'remove',
          rowId: piece.id,
        })
      ).ok,
    ).toBe(true);
    expect((await card).message.roll?.outcome?.detail).toContain('Dek Dek przykładowy zniszczony');
    const after = await sheetOf(gm, id);
    expect(after.cyberdeck).toBeNull();
    expect(after.gear.some((row) => row.compendiumId === 'program.iskra')).toBe(true);
    expect(after.gear.some((row) => row.compendiumId === 'gear.dek-przykladowy')).toBe(false);
  });
});

/**
 * Etap 79f — Sandevistan (G5), Rolki (G6) i skutek „w parze” (G7). Decyzje MG
 * z 05.12: przed własnym rzutem Inicjatywy włączenie nic nie kosztuje, po rzucie
 * — Akcja w swojej turze; minuta działania, godzina przerwy na zegarze świata.
 */
describe('etap 79f: Sandevistan, Rolki, pary', () => {
  let gm: ClientSocket;
  let vex: ClientSocket;
  let id: string;
  const START = 41_000_000;
  const piece = (rowId: string, name: string, compendiumId: string, extra: object = {}) => ({
    id: rowId,
    name,
    notes: '',
    compendiumId,
    ...extra,
  });
  const NEURAL = piece('n1', 'Sprzęg neuralny', 'cyberware.sprzeg-neuralny', {
    type: 'neuralware',
    foundation: true,
    slots: 5,
    bodySlot: 'neural',
  });
  const SANDY = piece('s1', 'Sandevistan', 'cyberware.sandevistan', {
    type: 'neuralware',
    bodySlot: 'neural',
  });
  const on = () =>
    emitAck<{ spentAction: boolean; countsNow: boolean }>(vex, 'character:sandevistan', {
      characterId: id,
    });

  it('zakłada postać gracza z Sandevistanem; zegar świata na znanej minucie', async () => {
    const gmConn = createSocket(gmCookie);
    const vexConn = createSocket(vexCookie);
    gm = gmConn.socket;
    vex = vexConn.socket;
    await Promise.all([gmConn.firstSync, vexConn.firstSync]);
    const created = await emitAck<CharacterView>(gm, 'character:create', {
      name: 'Dopalacz',
      ownerId: vexId,
    });
    if (!created.ok || !created.data) throw new Error('character:create failed');
    id = created.data.id;
    expect(
      (
        await emitAck(gm, 'character:update', {
          characterId: id,
          patch: { data: { cyberware: [NEURAL, SANDY] } },
        })
      ).ok,
    ).toBe(true);
    expect((await emitAck(gm, 'time:set', { minutes: START })).ok).toBe(true);
  });

  it('G5: poza walką włączenie bez Akcji, minuta działania, godzina przerwy; łata — FORBIDDEN', async () => {
    const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    expect(await on()).toEqual({ ok: true, data: { spentAction: false, countsNow: true } });
    expect((await card).message.kind).toBe('recovery');
    expect((await sheetOf(gm, id)).sandevistan).toEqual({
      on: true,
      expiresAtMinute: START + 1,
      readyAtMinute: START + 61,
    });
    expect(await on()).toEqual({ ok: false, error: 'SANDEVISTAN_ON' });
    for (const socket of [vex, gm]) {
      expect(
        await emitAck(socket, 'character:update', {
          characterId: id,
          patch: { data: { sandevistan: null } },
        }),
      ).toEqual({ ok: false, error: 'FORBIDDEN' });
    }
  });

  it('G5: zegar gasi po minucie, przerwa trzyma do godziny, potem znów wolno', async () => {
    expect((await emitAck(gm, 'time:set', { step: 'min10' })).ok).toBe(true);
    expect((await sheetOf(gm, id)).sandevistan).toEqual({ on: false, readyAtMinute: START + 61 });
    expect(await on()).toEqual({ ok: false, error: 'SANDEVISTAN_COOLDOWN' });
    expect((await emitAck(gm, 'time:set', { step: 'hour' })).ok).toBe(true);
    expect((await sheetOf(gm, id)).sandevistan).toBeNull();
    expect((await on()).ok).toBe(true);
    // MG zdejmuje stan — gracz nie.
    expect(
      await emitAck(vex, 'character:sandevistan', { characterId: id, action: 'reset' }),
    ).toEqual({ ok: false, error: 'FORBIDDEN' });
    expect(
      (await emitAck(gm, 'character:sandevistan', { characterId: id, action: 'reset' })).ok,
    ).toBe(true);
    expect((await sheetOf(gm, id)).sandevistan).toBeNull();
  });

  it('G5: w walce przed rzutem Inicjatywy bez Akcji, po rzucie — Akcja w swojej turze', async () => {
    const scene = await emitAck<SceneView>(gm, 'scene:create', { name: 'Klub' });
    if (!scene.ok || !scene.data) throw new Error('scene:create failed');
    const sceneId = scene.data.id;
    const activated = waitFor(vex, 'scene:activate');
    await emitAck(gm, 'scene:activate', { sceneId });
    await activated;
    await emitAck(gm, 'scene:view', { sceneId });
    const mine = await emitAck<TokenView>(gm, 'token:create', {
      sceneId,
      name: 'Dopalacz',
      x: 0,
      y: 0,
      ownerId: vexId,
      characterId: id,
    });
    const foe = await emitAck<TokenView>(gm, 'token:create', {
      sceneId,
      name: 'Bramkarz',
      x: 200,
      y: 0,
    });
    if (!mine.ok || !mine.data || !foe.ok || !foe.data) throw new Error('token:create failed');
    const started = await emitAck<CombatView>(gm, 'combat:start', {
      sceneId,
      tokenIds: [mine.data.id, foe.data.id],
    });
    if (!started.ok || !started.data) throw new Error('combat:start failed');
    const rowOf = (view: CombatView, tokenId: string) =>
      view.combatants.find((row) => row.tokenId === tokenId)!;
    // Inicjatywy jeszcze nie ma — włączenie darmowe, +3 wejdzie do rzutu.
    expect(await on()).toEqual({ ok: true, data: { spentAction: false, countsNow: true } });
    await emitAck(gm, 'character:sandevistan', { characterId: id, action: 'reset' });
    await emitAck(gm, 'combat:set-initiative', {
      combatantId: rowOf(started.data, foe.data.id).id,
      initiative: 20,
    });
    await emitAck(gm, 'combat:set-initiative', {
      combatantId: rowOf(started.data, mine.data.id).id,
      initiative: 5,
    });
    expect((await emitAck<CombatView>(gm, 'combat:next', {})).ok).toBe(true);
    expect(await on()).toEqual({ ok: false, error: 'NOT_YOUR_TURN' });
    expect((await sheetOf(gm, id)).sandevistan).toBeNull();
    const turn = await emitAck<CombatView>(gm, 'combat:next', {});
    if (!turn.ok || !turn.data) throw new Error('combat:next failed');
    expect(await on()).toEqual({ ok: true, data: { spentAction: true, countsNow: false } });
    const state = (await sheetOf(gm, id)).sandevistan;
    expect(state?.on).toBe(true);
    // Termin rundowy: runda 1 + 20 rund (minuta).
    expect(state?.expiresAtRound).toBe(21);
    expect((await emitAck(gm, 'combat:end', {})).ok).toBe(true);
    await emitAck(gm, 'character:sandevistan', { characterId: id, action: 'reset' });
  });

  it('G6/G7: Rolki w parze nóg dokładają 6 m do Biegu; jedna noga — nic', async () => {
    const legs = [
      piece('l1', 'Cybernoga', 'cyberware.cybernoga', {
        type: 'cyberlimb',
        foundation: true,
        slots: 3,
        bodySlot: 'legLeft',
      }),
      piece('l2', 'Cybernoga', 'cyberware.cybernoga', {
        type: 'cyberlimb',
        foundation: true,
        slots: 3,
        bodySlot: 'legRight',
      }),
    ];
    const skate = (rowId: string, bodySlot: string) =>
      piece(rowId, 'Rolki', 'cyberware.rolki', { type: 'cyberlimb', paired: true, bodySlot });
    const scene = await emitAck<SceneView>(gm, 'scene:create', { name: 'Parking' });
    if (!scene.ok || !scene.data) throw new Error('scene:create failed');
    const sceneId = scene.data.id;
    const activated = waitFor(vex, 'scene:activate');
    await emitAck(gm, 'scene:activate', { sceneId });
    await activated;
    await emitAck(gm, 'scene:view', { sceneId });
    const mine = await emitAck<TokenView>(gm, 'token:create', {
      sceneId,
      name: 'Dopalacz',
      x: 0,
      y: 0,
      ownerId: vexId,
      characterId: id,
    });
    const foe = await emitAck<TokenView>(gm, 'token:create', {
      sceneId,
      name: 'Parkingowy',
      x: 400,
      y: 0,
    });
    if (!mine.ok || !mine.data || !foe.ok || !foe.data) throw new Error('token:create failed');
    const runMetres = async (cyberware: unknown[]) => {
      expect(
        (await emitAck(gm, 'character:update', { characterId: id, patch: { data: { cyberware } } }))
          .ok,
      ).toBe(true);
      const started = await emitAck<CombatView>(gm, 'combat:start', {
        sceneId,
        tokenIds: [mine.data!.id, foe.data!.id],
      });
      if (!started.ok || !started.data) throw new Error('combat:start failed');
      const row = (view: CombatView) => view.combatants.find((r) => r.tokenId === mine.data!.id)!;
      await emitAck(gm, 'combat:set-initiative', {
        combatantId: row(started.data).id,
        initiative: 30,
      });
      const turn = await emitAck<CombatView>(gm, 'combat:next', {});
      if (!turn.ok || !turn.data) throw new Error(`combat:next failed: ${JSON.stringify(turn)}`);
      const distance = row(turn.data).turn?.distance;
      expect((await emitAck(gm, 'combat:end', {})).ok).toBe(true);
      return { max: distance?.max, run: distance?.extra?.max };
    };
    const plain = await runMetres([NEURAL, ...legs, skate('r1', 'legLeft')]);
    const paired = await runMetres([
      NEURAL,
      ...legs,
      skate('r1', 'legLeft'),
      skate('r2', 'legRight'),
    ]);
    expect(paired.max).toBe(plain.max);
    expect(paired.run).toBe((plain.run ?? 0) + 6);
  });
});
