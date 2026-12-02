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
  CpredCharacterData,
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
    const ack = await emitAck(vex, 'character:cyberware', {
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
    const ack = await emitAck<{ messageId: number }>(vex, 'character:cyberware', {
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
    const ack = await emitAck(vex, 'character:cyberware', {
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

  it('nie wszczepia wkładki, gdy nie ma cyberoka (s. 111)', async () => {
    const ack = await emitAck(vex, 'character:cyberware', {
      characterId: patientId,
      action: 'install',
      entryId: 'cyberware.wkladka-teleoptyczna',
    });
    expect(ack).toEqual({ ok: false, error: 'MISSING_FOUNDATION' });
    // Odmowa przed rzutem i przed pieniędzmi — karta nietknięta.
    const sheet = await sheetOf(gm, patientId);
    expect(sheet.cyberware).toHaveLength(0);
    expect(sheet.eddies).toBe(50_000);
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

  it('liczy wolne gniazda: dwie wkładki po 2 nie mieszczą się w oku o 3', async () => {
    // Oko i pierwsza wkładka od MG bez Testu — nieudany Test montażu zostawiłby
    // gniazda wolne i odmowa niżej nie miałaby czego liczyć.
    const eye = await emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId: patientId,
      action: 'install',
      entryId: 'cyberware.oko-przykladowe',
    });
    expect(eye.ok).toBe(true);
    const first = await emitAck<{ messageId: number }>(gm, 'character:cyberware', {
      characterId: patientId,
      action: 'install',
      entryId: 'cyberware.wkladka-teleoptyczna',
    });
    expect(first.ok).toBe(true);
    // Zostało jedno gniazdo z trzech, a wkładka bierze dwa.
    const second = await emitAck(vex, 'character:cyberware', {
      characterId: patientId,
      action: 'install',
      entryId: 'cyberware.wkladka-teleoptyczna',
      surgeon: { kind: 'character', characterId: medicId },
    });
    expect(second).toEqual({ ok: false, error: 'NO_SLOTS' });
  });

  it('borgizacja wchodzi bez podstawy — ramownica jest podstawą sama dla siebie', async () => {
    // Odpowiedź `ok` przychodzi i po nieudanym Teście — liczy się brak odmowy.
    const ack = await emitAck<{ messageId: number }>(vex, 'character:cyberware', {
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
    const ack = await emitAck<{ messageId: number }>(vex, 'character:cyberware', {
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
    const ack = await emitAck(vex, 'character:cyberware', {
      characterId: medicId,
      action: 'install',
      entryId: 'cyberware.oko-przykladowe',
      surgeon: { kind: 'character', characterId: medicId },
    });
    expect(ack).toEqual({ ok: false, error: 'SELF_INSTALL' });
  });

  it('sam sobie wszczepia to, co galeria wydaje przez ladę', async () => {
    const ack = await emitAck<{ messageId: number }>(vex, 'character:cyberware', {
      characterId: medicId,
      action: 'install',
      entryId: 'cyberware.tatuaz-przykladowy',
      surgeon: { kind: 'character', characterId: medicId },
    });
    expect(ack.ok).toBe(true);
  });

  it('postać bez Chirurgii nie operuje — od tego jest ripperdoc MG', async () => {
    const ack = await emitAck(vex, 'character:cyberware', {
      characterId: patientId,
      action: 'install',
      entryId: 'cyberware.tatuaz-przykladowy',
      surgeon: { kind: 'character', characterId: patientId },
    });
    expect(ack).toEqual({ ok: false, error: 'NO_SURGERY_SKILL' });
  });

  it('gracz nie wszczepia bez Testu montażu — to zostaje MG (24.10)', async () => {
    const before = await sheetOf(gm, patientId);
    for (const payment of ['full', 'installOnly'] as const) {
      const ack = await emitAck(vex, 'character:cyberware', {
        characterId: patientId,
        action: 'install',
        entryId: 'cyberware.tatuaz-przykladowy',
        payment,
        ...(payment === 'full' ? { surgeon: { kind: 'none' } } : {}),
      });
      expect(ack).toEqual({ ok: false, error: 'SURGEON_REQUIRED' });
    }
    // Odmowa przed rzutem i przed pieniędzmi — karta nietknięta.
    const after = await sheetOf(gm, patientId);
    expect(after.cyberware).toHaveLength(before.cyberware.length);
    expect(after.eddies).toBe(before.eddies);
  });

  it('gracz nie rzuca ripperdokiem MG', async () => {
    const ack = await emitAck(vex, 'character:cyberware', {
      characterId: patientId,
      action: 'install',
      entryId: 'cyberware.tatuaz-przykladowy',
      surgeon: { kind: 'gm', skill: 12 },
    });
    expect(ack).toEqual({ ok: false, error: 'FORBIDDEN' });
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

  it('pełna prawa ręka: NO_SLOTS_HERE, druga podstawa w niej: PLACE_TAKEN', async () => {
    for (let n = 0; n < 4; n += 1) {
      expect((await install(gm, 'cyberware.ostrza-przykladowe', 'armRight')).ok).toBe(true);
    }
    expect(await install(vex, 'cyberware.ostrza-przykladowe', 'armRight')).toEqual({
      ok: false,
      error: 'NO_SLOTS_HERE',
    });
    expect(await install(vex, 'cyberware.reka-przykladowa', 'armRight')).toEqual({
      ok: false,
      error: 'PLACE_TAKEN',
    });
    // Lewa ręka bez podstawy — nie ma w czym.
    expect(await install(vex, 'cyberware.ostrza-przykladowe', 'armLeft')).toEqual({
      ok: false,
      error: 'MISSING_FOUNDATION',
    });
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

  it('Uchwyt bez Sprzęgu: MISSING_FOUNDATION; czip bez Gniazda: NO_CHIP_SOCKET', async () => {
    expect(await install(vex, 'cyberware.uchwyt-przykladowy')).toEqual({
      ok: false,
      error: 'MISSING_FOUNDATION',
    });
    expect((await install(gm, 'cyberware.sprzeg-neuralny-przykladowy')).ok).toBe(true);
    expect(await install(vex, 'cyberware.czip-przykladowy')).toEqual({
      ok: false,
      error: 'NO_CHIP_SOCKET',
    });
  });

  it('po Gnieździe czip wchodzi; Gniazdo i Uchwyt zajmują gniazda Sprzęgu', async () => {
    expect((await install(gm, 'cyberware.gniazdo-czipow-przykladowe')).ok).toBe(true);
    // Czip „Bez operacji” gracz wkłada sam, bez Testu.
    expect((await install(vex, 'cyberware.czip-przykladowy')).ok).toBe(true);
    expect(await install(vex, 'cyberware.czip-przykladowy')).toEqual({
      ok: false,
      error: 'NO_CHIP_SOCKET',
    });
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
