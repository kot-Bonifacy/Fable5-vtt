import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import type {
  CampaignSummary,
  ChatMessageBroadcast,
  CharacterView,
  CombatView,
  CompendiumEntry,
  CpredCharacterData,
  DefenseZoneView,
  NetAccessPointView,
  NetArchitectureView,
  NetRunAbilityResult,
  NetRunPayload,
  SceneView,
  SocketAck,
  StateSyncPayload,
  TokenView,
  WallView,
} from '@vtt/shared';
import type { ServerConfig } from './config.js';
import { buildApp, type BuiltApp } from './app.js';
import { joinUrl } from './test-join.js';
import { runFloor } from './test-net.js';

// Etap 82: atak poza walką zakłada starcie, a ten zestaw strzela seriami poza
// walką i nie jest o początku walki — automat sprawdza `attack-encounter.test.ts`.
vi.mock('./realtime/attack-encounter.js', () => ({ bringAttackIntoFight: async () => undefined }));

/**
 * Węzły kontrolne i urządzenia (etap 26d) na żywych gniazdach.
 *
 * Testy czyste w `shared` opisują same zasady; tutaj sprawdzane jest to, czego
 * one dosięgnąć nie mogą:
 *
 *  - **lista urządzeń nie istnieje w payloadzie**, dopóki węzeł nie zostanie
 *    przejęty — nie jest ukryta, tylko jej tam nie ma;
 *  - **przejęta wieżyczka strzela z mapy** (etap 70b): zwykłym `attack:roll`,
 *    własną Wartością bojową, za Akcję Sieciową netrunnera — a uprawnieniem
 *    jest węzeł, nie własność żetonu;
 *  - **PT odebrania węzła** to wynik Testu, którym go przejęto — widać go
 *    w tytule karty rzutu drugiego netrunnera;
 *  - **węzeł działa raz na Turę**, ale dopiero gdy Tury w ogóle istnieją.
 *
 * Mapa: jedno pole to 100 px i 2 m, czyli metr ma 50 px.
 */

const TEST_DB = `./.test-${randomBytes(6).toString('hex')}.db`;
const GM_PASSWORD = 'test-haslo';
const PX_PER_M = 50;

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
/** Gracz spoza runu — sprawdza, czego nie widzi reszta stołu (#37). */
let bystanderCookie: string;
let bystanderId: string;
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

function emitAck<T = undefined>(
  socket: ClientSocket,
  event: string,
  payload?: unknown,
): Promise<SocketAck<T>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} ack timeout`)), 4000);
    const ack = (response: SocketAck<T>) => {
      clearTimeout(timer);
      resolve(response);
    };
    if (payload === undefined) socket.emit(event, ack);
    else socket.emit(event, payload, ack);
  });
}

function data<T>(ack: SocketAck<T>, what: string): T {
  if (!ack.ok) throw new Error(`${what} failed: ${ack.error}`);
  if (ack.data === undefined) throw new Error(`${what} returned no data`);
  return ack.data;
}

function errorOf(ack: SocketAck<unknown>): string | undefined {
  return ack.ok ? undefined : ack.error;
}

function waitFor<T>(socket: ClientSocket, event: string, ms = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} timeout`)), ms);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

async function roundTrip(socket: ClientSocket): Promise<StateSyncPayload> {
  const sync = waitFor<StateSyncPayload>(socket, 'state:sync');
  await emitAck(socket, 'state:request');
  return sync;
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
    payload: { name: 'Kampania węzłów' },
  });
  const campaignId = (campaignRes.json() as CampaignSummary).id;

  // Etap 44b: linki są imienne — wystawia je `joinUrl` przy każdym wejściu.
  const invite = campaignId;

  const joinRes = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, invite, 'Kolec'),
  });
  playerCookie = cookieOf(joinRes.headers['set-cookie']);
  playerId = (joinRes.json() as { user: { id: string } }).user.id;

  const bystanderRes = await built.app.inject({
    method: 'POST',
    url: await joinUrl(built, invite, 'Gapa'),
  });
  bystanderCookie = cookieOf(bystanderRes.headers['set-cookie']);
  bystanderId = (bystanderRes.json() as { user: { id: string } }).user.id;
}, 60_000);

afterAll(async () => {
  for (const socket of openSockets) socket.disconnect();
  await built.app.close();
  try {
    unlinkSync(TEST_DB);
  } catch {
    // Windows may still hold the file; nothing to clean up.
  }
});

describe('węzły kontrolne na żywych gniazdach', () => {
  let gm: ClientSocket;
  let player: ClientSocket;
  let sceneId: string;
  let architectureId: string;
  let characterId: string;
  let tokenId: string;
  let turretTokenId: string;
  let targetTokenId: string;
  /** Dron z pełną kartą NPC-a, jak w „Fabryce dronów” (66b) — broń spoza statysty. */
  let droneTokenId: string;
  let doorWallId: number;
  let pointId: number;
  let runId: string;

  /** Wieżyczka jako figura z profilem statysty z 16b — celowo słaba. */
  const TURRET_PROFILE = {
    ref: 3,
    dex: 3,
    body: 5,
    will: 5,
    skillLevel: 1,
    evasion: 1,
    armorSp: 0,
    weaponId: 'weapon.zgrzyt-9',
    weaponName: 'Zgrzyt 9',
    weaponDamage: '2k6',
    ammoCurrent: 10,
    ammoMax: 10,
  };

  function architecture() {
    return {
      name: 'Sieć magazynu',
      difficulty: 'standard',
      branches: [
        {
          id: 'trunk',
          parentFloor: null,
          floors: [
            {
              id: 'f0',
              kind: 'controlNode',
              label: 'Węzeł ochrony',
              // PT 1: rzut jest prawdziwy, a test ma być o zasadach, nie o szczęściu.
              dv: 1,
              devices: [
                { id: 'dev-cam', name: 'Kamera nad bramą', deviceKind: 'camera' },
                { id: 'dev-turret', name: 'Grzechot', deviceKind: 'turret', tokenId: '' },
                { id: 'dev-door', name: 'Brama towarowa', deviceKind: 'door', wallId: 0 },
                { id: 'dev-drone', name: 'Szerszeń', deviceKind: 'drone', tokenId: '' },
              ],
            },
            { id: 'f1', kind: 'empty', label: 'Serwerownia' },
          ],
        },
      ],
    };
  }

  async function runOf(socket: ClientSocket): Promise<NetRunPayload | undefined> {
    const sync = await roundTrip(socket);
    return sync.netRuns.find((entry) => entry.runId === runId) ?? sync.netRuns[0];
  }

  function nodeOf(run: NetRunPayload) {
    return runFloor(run, 'f0');
  }

  /** Jedna obsługa urządzenia, z ręki gracza. */
  function operate(
    deviceId: string,
    operation: string,
    extra: Record<string, unknown> = {},
  ): Promise<SocketAck<NetRunAbilityResult>> {
    return emitAck<NetRunAbilityResult>(player, 'netrun:device', {
      runId,
      floorId: 'f0',
      deviceId,
      operation,
      ...extra,
    });
  }

  it('stawia stół: netrunner, wieżyczka z profilem, cel i brama', async () => {
    const gmConn = createSocket(gmCookie);
    const playerConn = createSocket(playerCookie);
    gm = gmConn.socket;
    player = playerConn.socket;
    await Promise.all([gmConn.firstSync, playerConn.firstSync]);

    const netrunner = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Kolec', ownerId: playerId }),
      'character:create',
    );
    characterId = netrunner.id;
    await emitAck(gm, 'character:update', {
      characterId,
      patch: {
        data: {
          roleId: 'netrunner',
          // Interfejs 10 z tego samego powodu co PT 1 na węźle.
          roleAbilityRank: 10,
          // REF 8 i Broń krótka 9 — liczby, których wieżyczka nie ma i mieć nie może.
          stats: { ...(netrunner.data as CpredCharacterData).stats, ref: 8 },
          skills: { handgun: 9, evasion: 2 },
          // Etap 79h1 (G16): dek podpina się Złączami interfejsu.
          cyberware: [{ id: 'cw-plugs', name: 'Złącza interfejsu', notes: '' }],
          cyberdeck: { name: 'Cyberdek zwykłej jakości', slots: 7, installed: [] },
        },
      },
    });

    const scene = data(await emitAck<SceneView>(gm, 'scene:create', { name: 'Magazyn' }), 'scene');
    sceneId = scene.id;
    await emitAck(gm, 'scene:visibility', { sceneId, visibility: 'open' });
    const activated = waitFor(player, 'scene:activate');
    await emitAck(gm, 'scene:activate', { sceneId });
    await activated;

    tokenId = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId,
        name: 'Kolec',
        x: 0,
        y: 0,
        ownerId: playerId,
        characterId,
      }),
      'token:create',
    ).id;
    turretTokenId = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId,
        name: 'Grzechot',
        x: 0,
        y: 6 * PX_PER_M,
        hp: { current: 25, max: 25 },
      }),
      'token:create',
    ).id;
    await emitAck(gm, 'token:stat', {
      tokenId: turretTokenId,
      quick: TURRET_PROFILE,
    });
    targetTokenId = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId,
        name: 'Zbir',
        x: 4 * PX_PER_M,
        y: 6 * PX_PER_M,
        hp: { current: 30, max: 30 },
      }),
      'token:create',
    ).id;

    // Karta drona jak z wzorca sceny: broń z kompendium pod zwykłym id wiersza,
    // bez wiersza statysty (07.11 — taki dron odmawiał strzału `UNKNOWN_WEAPON`).
    const droneCard = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Szerszeń' }),
      'character:create drona',
    );
    await emitAck(gm, 'character:update', {
      characterId: droneCard.id,
      patch: {
        data: {
          weapons: [
            {
              id: 'drone-gun',
              // Zwykła jakość: Zardzewiak (słaba) zacina się przy naturalnej 1.
              name: 'Zgrzyt 9',
              notes: '',
              compendiumId: 'weapon.zgrzyt-9',
              damage: '2k6',
              ammoCurrent: 12,
              ammoMax: 12,
              ammoType: '',
              rof: '1',
            },
          ],
        },
      },
    });
    droneTokenId = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId,
        name: 'Szerszeń',
        x: 8 * PX_PER_M,
        y: 6 * PX_PER_M,
        characterId: droneCard.id,
      }),
      'token:create drona',
    ).id;

    const walls = data(
      await emitAck<WallView[]>(gm, 'wall:create', {
        sceneId,
        kind: 'door',
        // Daleko od linii strzału wieżyczki — brama jest tu po to, żeby ją otworzyć.
        points: [
          { x: 600, y: 600 },
          { x: 700, y: 600 },
        ],
      }),
      'wall:create',
    );
    doorWallId = walls[0]!.id;
    expect(walls[0]!.open).toBe(false);

    const shaft = architecture();
    const devices = shaft.branches[0]!.floors[0]!.devices!;
    devices[1]!.tokenId = turretTokenId;
    devices[2]!.wallId = doorWallId;
    devices[3]!.tokenId = droneTokenId;
    architectureId = data(
      await emitAck<NetArchitectureView>(gm, 'net:save', { architecture: shaft }),
      'net:save',
    ).id;

    const point = data(
      await emitAck<NetAccessPointView>(gm, 'netpoint:place', {
        sceneId,
        x: 50,
        y: 50,
        name: 'Terminal ochrony',
        architectureId,
        hidden: false,
      }),
      'netpoint:place',
    );
    pointId = point.id;

    runId = data(
      await emitAck<NetRunPayload>(player, 'netrun:start', { tokenId, accessPointId: pointId }),
      'netrun:start',
    ).runId;
    expect(runId).toBeTruthy();
  });

  it('nie przysyła graczowi listy urządzeń, dopóki węzeł nie jest przejęty', async () => {
    const run = await runOf(player);
    const node = nodeOf(run!);
    expect(node?.kind).toBe('controlNode');
    // Nie „ukryte" — po prostu nieobecne w payloadzie.
    expect(node?.devices).toBeUndefined();
    // MG widzi je zawsze: to jego własna budowla.
    expect(nodeOf((await runOf(gm))!)?.devices).toHaveLength(4);
  });

  /** Jeden Test Kontroli węzła przez gracza. */
  async function takeNode(): Promise<NetRunAbilityResult> {
    return data(
      await emitAck<NetRunAbilityResult>(player, 'netrun:ability', { runId, ability: 'control' }),
      'netrun:ability',
    );
  }

  it('odmawia obsługi urządzenia przy nieprzejętym węźle', async () => {
    expect(errorOf(await operate('dev-cam', 'turn'))).toBe('NET_NODE_NOT_HELD');
  });

  it('przejmuje węzeł Kontrolą i dopiero wtedy pokazuje, co do niego podłączono', async () => {
    // Interfejs 10 przeciw PT 1 przegrywa **dokładnie raz na sto**: naturalna
    // jedynka każe dorzucić kość i ją odjąć (dorzut sam już nie wybucha), więc
    // najniższy możliwy wynik to równo 1 — a Test wymaga „więcej niż PT".
    // Ten jeden rzut trzymał w garści pięć testów niżej: bez węzła każdy
    // `operate` wraca z `NET_NODE_NOT_HELD`. Test jest o tym, **skąd bierze się
    // PT**, nie o tym, czy kości były łaskawe, więc powtarza. Tu jest to darmowe
    // — walka zaczyna się dopiero niżej, a poza walką nie ma budżetu Akcji
    // Sieciowych (`spendTurnForToken` zwraca „not-in-combat").
    let result = await takeNode();
    for (let attempt = 1; attempt < 6 && !result.success; attempt += 1) result = await takeNode();
    expect(result.success).toBe(true);
    expect(result.summary).toContain(`${result.total}`);

    const node = nodeOf((await runOf(player))!);
    expect(node?.controlledDv).toBe(result.total);
    expect(node?.devices?.map((device) => device.name)).toEqual([
      'Kamera nad bramą',
      'Grzechot',
      'Brama towarowa',
      'Szerszeń',
    ]);
    // Wpis kompendium jest opcjonalny — bez niego urządzenie nadal działa.
    expect(node?.devices?.[0]?.operations).toContain('turn');
  });

  it('obraca kamerę, a stan przeżywa odłączenie', async () => {
    const turned = data(await operate('dev-cam', 'turn'), 'netrun:device');
    expect(turned.summary).toContain('nie patrzy');
    expect(nodeOf((await runOf(player))!)?.devices?.[0]?.turned).toBe(true);

    // „Tracisz kontrolę nad wszystkimi węzłami" (s. 199) — ale kamera została
    // obrócona w prawdziwym świecie i tam zostaje.
    await emitAck(player, 'netrun:leave', { runId });
    runId = data(
      await emitAck<NetRunPayload>(player, 'netrun:start', { tokenId, accessPointId: pointId }),
      'netrun:start',
    ).runId;
    const back = await runOf(gm);
    expect(nodeOf(back!)?.devices?.[0]?.turned).toBe(true);
    // Zasada domowa MG z 02.11: przejęty węzeł też wraca z postacią na tej
    // scenie („Tracisz kontrolę…" z s. 199 świadomie nie obowiązuje).
    expect(nodeOf((await runOf(player))!)?.controlledDv).toBeGreaterThan(0);
  });

  it('strefa rozbrojona na mapie nie ma w Sieci „Wyłącz” (66e, pkt 27)', async () => {
    const entry = data(
      await emitAck<CompendiumEntry>(gm, 'compendium:upsert', {
        entry: {
          category: 'netDefense',
          name: 'Podłoga elektryczna',
          cost: 1000,
          defenseKind: 'environment',
          disableDv: 13,
          spotDv: 17,
          trigger: 'Cel wchodzi na zelektryfikowany obszar.',
          effects: { damage: '6k6', noAblation: true, repeats: true },
        },
      }),
      'compendium:upsert',
    );
    const zone = data(
      await emitAck<DefenseZoneView>(gm, 'zone:create', {
        sceneId,
        entryId: entry.id,
        x: 900,
        y: 900,
        width: 100,
        height: 100,
      }),
      'zone:create',
    );
    await emitAck(gm, 'zone:update', {
      zoneId: zone.id,
      patch: { architectureId, floorId: 'f0', deviceId: 'dev-cam' },
    });
    const armed = nodeOf((await runOf(player))!)?.devices?.find((d) => d.id === 'dev-cam');
    expect(armed?.on).toBe(true);
    expect(armed?.disarmed).toBeUndefined();

    await emitAck(gm, 'zone:update', { zoneId: zone.id, patch: { armed: false } });
    const disarmed = nodeOf((await runOf(player))!)?.devices?.find((d) => d.id === 'dev-cam');
    expect(disarmed).toMatchObject({ on: false, disarmed: true, operations: [] });

    await emitAck(gm, 'zone:delete', { zoneId: zone.id });
    const back = nodeOf((await runOf(player))!)?.devices?.find((d) => d.id === 'dev-cam');
    expect(back?.on).toBe(true);
  });

  it('odmawia obsługi, której to urządzenie nie zna, i strzału bez figury', async () => {
    // Węzeł jest już przejęty testem wyżej; ten rzut niczego nie zmienia,
    // a jego wynik nie ma tu znaczenia — porażka nie oddaje węzła.
    await takeNode();
    expect(errorOf(await operate('dev-cam', 'fire'))).toBe('NET_DEVICE_WRONG_OPERATION');
    expect(errorOf(await operate('dev-cam', 'open'))).toBe('NET_DEVICE_WRONG_OPERATION');
    expect(errorOf(await operate('nie-ma-takiego', 'turn'))).toBe('NET_DEVICE_UNKNOWN');
  });

  it('otwiera bramę na mapie z drugiego końca kabla', async () => {
    const opened = data(await operate('dev-door', 'open'), 'netrun:device');
    expect(opened.summary).toContain('otwarte');
    const walls = (await roundTrip(gm)).walls ?? [];
    expect(walls.find((wall) => wall.id === doorWallId)?.open).toBe(true);
  });

  it('etykieta piętra i nazwa urządzenia nie docierają do gracza spoza runu (#37)', async () => {
    const bystanderConn = createSocket(bystanderCookie);
    const bystander = bystanderConn.socket;
    await bystanderConn.firstSync;
    const heard: Record<'bystander' | 'player' | 'gm', string[]> = {
      bystander: [],
      player: [],
      gm: [],
    };
    const listen = (socket: ClientSocket, into: string[]) => {
      const onMessage = (payload: ChatMessageBroadcast) => {
        into.push(`${payload.message.kind} ${JSON.stringify(payload.message)}`);
      };
      socket.on('chat:message', onMessage);
      return () => socket.off('chat:message', onMessage);
    };
    const stops = [
      listen(bystander, heard.bystander),
      listen(player, heard.player),
      listen(gm, heard.gm),
    ];
    // Dwa obroty kamery: stan wraca tam, gdzie był, a dziennik dostaje dwa wiersze.
    data(await operate('dev-cam', 'turn'), 'netrun:device');
    data(await operate('dev-cam', 'turn'), 'netrun:device');
    await roundTrip(bystander);
    await roundTrip(player);
    stops.forEach((stop) => stop());

    // Reszta stołu: skrót — „węzeł kontrolny" i rodzaj urządzenia (kamera nie ma figury).
    expect(heard.bystander.length).toBe(2);
    for (const line of heard.bystander) {
      expect(line).not.toContain('Węzeł ochrony');
      expect(line).not.toContain('Kamera nad bramą');
      expect(line).toContain('węzeł kontrolny');
      expect(line).toContain('Kamera');
    }
    // MG i netrunner: skrót i pełny wiersz (`gmaction`) z etykietą piętra.
    for (const own of [heard.player, heard.gm]) {
      expect(own.filter((line) => line.startsWith('action '))).toHaveLength(2);
      const full = own.filter((line) => line.startsWith('gmaction '));
      expect(full).toHaveLength(2);
      expect(full[0]).toContain('Węzeł ochrony');
      expect(full[0]).toContain('Kamera nad bramą');
    }
    // Historia po F5: pełny wiersz wraca netrunnerowi, a graczowi spoza runu nie.
    const history = async (socket: ClientSocket) =>
      JSON.stringify(
        data(
          await emitAck<unknown>(socket, 'chat:history', { beforeId: 2_000_000_000 }),
          'chat:history',
        ),
      );
    expect(await history(player)).toContain('Węzeł ochrony');
    expect(await history(bystander)).not.toContain('Węzeł ochrony');
    bystander.disconnect();
  });

  /** Strzał figurą z mapy — ta sama droga, którą strzela każda figura. */
  function shoot(
    socket: ClientSocket,
    attackerTokenId: string,
    target: string,
    request: Record<string, unknown> = {},
  ) {
    return emitAck<{ messageId?: number; blocked?: unknown }>(socket, 'attack:roll', {
      attackerTokenId,
      targetTokenId: target,
      request: { weaponRowId: 'statist-weapon', ...request },
    });
  }

  function operatedOf(run: NetRunPayload | undefined, id: string) {
    return run?.operated.find((figure) => figure.tokenId === id);
  }

  it('okno Sieci nie strzela — strzela się z mapy (etap 70b)', async () => {
    expect(errorOf(await operate('dev-turret', 'fire', { targetTokenId }))).toBe(
      'NET_DEVICE_FIRES_FROM_MAP',
    );
  });

  it('ładunek runu niesie przejęte figury: gracz z kartą do podglądu, MG bez', async () => {
    const mine = await runOf(player);
    const turret = operatedOf(mine, turretTokenId);
    expect(turret).toMatchObject({
      deviceId: 'dev-turret',
      deviceKind: 'turret',
      name: 'Grzechot',
      nodeLabel: 'Węzeł ochrony',
      verbs: ['fire', 'off'],
      // Poza walką nikt niczego nie liczy.
      state: 'free',
      weaponRowId: 'statist-weapon',
    });
    // Tylko lufa: reszta karty figury nie jedzie do operatora.
    expect(turret?.sheet?.weapons.map((row) => row.name)).toEqual(['Zgrzyt 9']);
    expect(turret?.sheet?.gear).toEqual([]);
    // Kamera bez figury i brama nie są figurami do prowadzenia.
    expect(mine?.operated.map((figure) => figure.deviceId).sort()).toEqual([
      'dev-drone',
      'dev-turret',
    ]);
    const gmCopy = operatedOf(await runOf(gm), turretTokenId);
    expect(gmCopy?.deviceId).toBe('dev-turret');
    expect(gmCopy?.sheet).toBeUndefined();
  });

  it('przejęta figura dostaje naklejkę „Przejęty w Sieci”', async () => {
    const state = await roundTrip(gm);
    expect(state.tokens.find((token) => token.id === turretTokenId)?.statuses).toContain(
      'net-seized',
    );
    expect(state.tokens.find((token) => token.id === targetTokenId)?.statuses).not.toContain(
      'net-seized',
    );
  });

  it('strzela przejętą wieżyczką z mapy — Wartością bojową, nie Umiejętnością netrunnera', async () => {
    // Wartość bojowa 14 w bloku statystyk figury (decyzja MG nr 7 z 11.11).
    await emitAck(gm, 'token:stat', {
      tokenId: turretTokenId,
      quick: { ...TURRET_PROFILE, combatValue: 14 },
    });
    const message = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    // Lufy i Szczęścia netrunner nie wybiera — serwer nadpisuje oba.
    const shot = data(
      await shoot(player, turretTokenId, targetTokenId, { weaponRowId: 'zmyslona', luckSpent: 3 }),
      'attack:roll przejętą wieżyczką',
    );
    expect(shot.messageId).toBeGreaterThan(0);

    const roll = (await message).message.roll;
    // REF 8 i Broń krótka 9 netrunnera nie wchodzą do rzutu: Wartość bojowa
    // jest sumą Cechy i Umiejętności urządzenia.
    expect(roll?.breakdown?.find((row) => row.kind === 'stat')?.value ?? 0).toBe(0);
    expect(roll?.breakdown?.find((row) => row.kind === 'skill')?.value).toBe(14);
    expect(roll?.breakdown?.some((row) => row.kind === 'luck')).toBe(false);
    // Karta ataku wyszła z figury wieżyczki, a magazynek jest jej.
    expect(roll?.actor).toBe('Grzechot');
    const state = await roundTrip(gm);
    const turret = state.tokens.find((entry) => entry.id === turretTokenId);
    const card = state.characters.find((entry) => entry.id === turret?.characterId)?.data as
      CpredCharacterData | undefined;
    expect(card?.weapons[0]?.ammoCurrent).toBe(9);
  });

  it('netrunner rzuca obrażenia za strzał wieżyczki, którą prowadzi — i tylko on (#38)', async () => {
    // Strzał do skutku: Wartość bojowa 14 + k10 przeciw PT z 8 m trafia prawie
    // zawsze, a tylko trafienie ma obrażenia do rzucenia.
    let messageId = 0;
    for (let attempt = 0; attempt < 5 && messageId === 0; attempt += 1) {
      const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
      data(await shoot(player, turretTokenId, targetTokenId), 'attack:roll — strzał');
      const roll = (await card).message;
      if (roll.roll?.attack?.hit) messageId = roll.id;
    }
    expect(messageId).toBeGreaterThan(0);
    const damage = (socket: ClientSocket, attackMessageId: number) =>
      emitAck(socket, 'character:roll', {
        attackerTokenId: turretTokenId,
        request: { kind: 'damage', weaponRowId: 'statist-weapon', attackMessageId },
      });

    // Gracz spoza runu nie strzela cudzą wieżyczką i nie rzuca za nią obrażeń.
    const bystanderConn = createSocket(bystanderCookie);
    await bystanderConn.firstSync;
    expect(errorOf(await shoot(bystanderConn.socket, turretTokenId, targetTokenId))).toBe(
      'CHARACTER_NOT_FOUND',
    );
    expect(errorOf(await damage(bystanderConn.socket, messageId))).toBe('CHARACTER_NOT_FOUND');
    // Ani jej nie przestawi — własność żetonu się nie zmieniła.
    expect(
      (
        await emitAck(bystanderConn.socket, 'token:move', {
          tokenId: turretTokenId,
          x: 0,
          y: 0,
        })
      ).ok,
    ).toBe(false);
    bystanderConn.socket.disconnect();

    // Netrunner — tak, obrażeniami broni wieżyczki.
    const rolled = await damage(player, messageId);
    expect(errorOf(rolled)).toBeUndefined();

    // Strzał wieżyczki ręką MG (bez operatora na karcie) zostaje rzutem MG.
    const gmShot = data(await shoot(gm, turretTokenId, targetTokenId), 'attack:roll (MG)');
    expect(gmShot.messageId).toBeGreaterThan(0);
    // Pudło nie ma obrażeń w ogóle (`NOT_A_HIT`) — ale nie może być `ok`.
    expect((await damage(player, gmShot.messageId!)).ok).toBe(false);
  });

  it('dron bez Wartości bojowej odmawia; z Umiejętnością na karcie strzela własną (70b)', async () => {
    // Karta NPC-a z wzorca: broń jest, liczb do rzutu nie ma.
    expect(operatedOf(await runOf(player), droneTokenId)?.noCombatValue).toBe(true);
    expect(errorOf(await shoot(player, droneTokenId, targetTokenId))).toBe(
      'NET_DEVICE_NO_COMBAT_VALUE',
    );

    const drone = (await roundTrip(gm)).tokens.find((entry) => entry.id === droneTokenId);
    await emitAck(gm, 'character:update', {
      characterId: drone!.characterId,
      patch: { data: { skills: { handgun: 5 } } },
    });
    expect(operatedOf(await runOf(player), droneTokenId)?.noCombatValue).toBeUndefined();

    const message = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    data(await shoot(player, droneTokenId, targetTokenId), 'attack:roll dronem');
    const roll = (await message).message.roll;
    expect(roll?.actor).toBe('Szerszeń');
    // Broń krótka 5 drona — nie 9 netrunnera.
    expect(roll?.breakdown?.find((row) => row.kind === 'skill')?.value).toBe(5);
    const state = await roundTrip(gm);
    const card = state.characters.find((entry) => entry.id === drone?.characterId)?.data as
      CpredCharacterData | undefined;
    // Strzela bronią, którą trzyma (07.11) — wiersz spoza statysty.
    expect(card?.weapons.find((row) => row.id === 'drone-gun')?.ammoCurrent).toBe(11);
  });

  it('ukryta przejęta figura jedzie do operatora — i tylko do niego', async () => {
    await emitAck(gm, 'token:update', { tokenId: turretTokenId, patch: { hidden: true } });
    const mine = (await roundTrip(player)).tokens.find((token) => token.id === turretTokenId);
    // Gracz nie dostaje widoków z `hidden: true` — figura jest u niego zwykła.
    expect(mine?.hidden).toBe(false);
    const bystanderConn = createSocket(bystanderCookie);
    const theirs = (await bystanderConn.firstSync).tokens;
    expect(theirs.some((token) => token.id === turretTokenId)).toBe(false);
    bystanderConn.socket.disconnect();
    // I dalej nią strzela.
    expect((await shoot(player, turretTokenId, targetTokenId)).ok).toBe(true);
    await emitAck(gm, 'token:update', { tokenId: turretTokenId, patch: { hidden: false } });
  });

  it('obszar straży przejętej wieżyczki milczy; po odłączeniu znów strzela (70b)', async () => {
    data(
      await emitAck<CompendiumEntry>(gm, 'compendium:upsert', {
        entry: {
          category: 'netDefense',
          name: 'Automatyczna wieżyczka',
          cost: 5000,
          defenseKind: 'emplacement',
          disableDv: 17,
          hp: 25,
          combatValue: 14,
          trigger: 'Cel bez przepustki wchodzi na strzeżony obszar.',
          effects: { fires: true },
        },
      }),
      'compendium:upsert (wieżyczka)',
    );
    const post = data(
      await emitAck<DefenseZoneView>(gm, 'zone:create', {
        sceneId,
        entryId: 'defense.automatyczna-wiezyczka',
        x: 1200,
        y: 1200,
        width: 300,
        height: 200,
        hidden: false,
      }),
      'zone:create (obszar straży)',
    );
    await emitAck(gm, 'zone:update', { zoneId: post.id, patch: { tokenId: turretTokenId } });
    // Wpis obszaru straży idzie przed blokiem statystyk figury (kolejność źródeł).
    expect(operatedOf(await runOf(player), turretTokenId)?.sheet?.statBlock?.combatValue).toBe(14);

    const bystanderConn = createSocket(bystanderCookie);
    const bystander = bystanderConn.socket;
    await bystanderConn.firstSync;
    const gapaId = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId,
        name: 'Gapa',
        x: 1100,
        y: 1250,
        ownerId: bystanderId,
        hp: { current: 30, max: 30 },
      }),
      'token:create (Gapa)',
    ).id;
    // Domyślnie mapa jest zamknięta dla graczy („Ruch graczy: Stop”).
    await emitAck(gm, 'scene:update', { sceneId, patch: { playerMove: 'explore' } });
    const step = async (x: number) =>
      data(
        await emitAck<{ x: number }>(bystander, 'token:move', {
          tokenId: gapaId,
          x,
          y: 1250,
          final: true,
        }),
        'token:move (Gapa)',
      );
    const shotsHeard = async (walk: () => Promise<unknown>) => {
      const heard: string[] = [];
      const onMessage = (payload: ChatMessageBroadcast) => {
        heard.push(payload.message.kind);
      };
      gm.on('chat:message', onMessage);
      await walk();
      await roundTrip(gm);
      gm.off('chat:message', onMessage);
      return heard.filter((kind) => kind === 'roll').length;
    };

    // Kroki po jednej kratce (2 m) — pula Eksploracji figury bez karty jest mała.
    // Przejęta: Gapa wchodzi na obszar straży i nic nie strzela.
    expect(await shotsHeard(() => step(1200))).toBe(0);
    await step(1100);

    // Po odłączeniu wieżyczka wraca do obrony — to samo wejście kończy się strzałem.
    await emitAck(player, 'netrun:leave', { runId });
    expect(await shotsHeard(() => step(1200))).toBe(1);

    await emitAck(gm, 'zone:delete', { zoneId: post.id });
    await emitAck(gm, 'token:delete', { tokenId: gapaId });
    bystander.disconnect();
    runId = data(
      await emitAck<NetRunPayload>(player, 'netrun:start', { tokenId, accessPointId: pointId }),
      'netrun:start',
    ).runId;
  });

  it('wyłączonego urządzenia nie da się obsłużyć, dopóki nie wróci', async () => {
    data(await operate('dev-cam', 'off'), 'netrun:device');
    expect(errorOf(await operate('dev-cam', 'turn'))).toBe('NET_DEVICE_OFF');
    data(await operate('dev-cam', 'on'), 'netrun:device');
    expect((await operate('dev-cam', 'turn')).ok).toBe(true);
  });

  it('odmierza węzłowi jedną aktywację na Turę, gdy Tury w ogóle są', async () => {
    const combat = data(
      await emitAck<CombatView>(gm, 'combat:start', { sceneId, tokenIds: [tokenId] }),
      'combat:start',
    );
    await emitAck(gm, 'combat:set-initiative', {
      combatantId: combat.combatants[0]!.id,
      initiative: 12,
    });
    await emitAck(gm, 'combat:next');

    const first = await operate('dev-cam', 'turn');
    expect(first.ok).toBe(true);
    // „Dany węzeł kontrolny można aktywować tylko raz na Turę" (s. 199).
    expect(errorOf(await operate('dev-door', 'close'))).toBe('NET_NODE_USED');

    // Nowa Runda otwiera węzeł z powrotem — i mówi o tym oknu Sieci gracza
    // (66e pkt 17: „węzeł użyty” gasł dopiero po F5).
    const usedFlag = (sync: { runs: NetRunPayload[] }) => {
      const run = sync.runs.find((entry) => entry.runId === runId);
      return run ? runFloor(run, 'f0')?.nodeUsed : undefined;
    };
    const refreshed = waitFor<Parameters<typeof usedFlag>[0]>(player, 'netrun:sync');
    await emitAck(gm, 'combat:next');
    expect(usedFlag(await refreshed)).toBeUndefined();
    expect((await operate('dev-door', 'close')).ok).toBe(true);
    await emitAck(gm, 'combat:end');
  });

  it('aktywacja: strzał bierze Akcję Sieciową i węzeł, druga czynność odmawia (70b)', async () => {
    const combat = data(
      await emitAck<CombatView>(gm, 'combat:start', {
        sceneId,
        tokenIds: [tokenId, turretTokenId],
      }),
      'combat:start',
    );
    const runner = combat.combatants.find((entry) => entry.tokenId === tokenId)!;
    const turret = combat.combatants.find((entry) => entry.tokenId === turretTokenId)!;
    await emitAck(gm, 'combat:set-initiative', { combatantId: runner.id, initiative: 12 });
    await emitAck(gm, 'combat:set-initiative', { combatantId: turret.id, initiative: 5 });
    await emitAck(gm, 'combat:next');
    const turnState = async () =>
      JSON.stringify(
        (await roundTrip(gm)).combat?.combatants.find((entry) => entry.tokenId === tokenId)?.turn ??
          null,
      );
    const before = await turnState();
    expect(operatedOf(await runOf(player), turretTokenId)?.state).toBe('ready');

    // Dron w siebie samego — ścieżka ataku odmawia, zanim cokolwiek rzuci,
    // więc Akcja Sieciowa i węzeł zostają nietknięte.
    expect(errorOf(await shoot(player, droneTokenId, droneTokenId))).toBe('BAD_REQUEST');
    expect(await turnState()).toEqual(before);
    expect(operatedOf(await runOf(player), droneTokenId)?.state).toBe('ready');

    // Pierwszy strzał aktywuje wieżyczkę: jedna Akcja Sieciowa, węzeł zużyty.
    expect((await shoot(player, turretTokenId, targetTokenId)).ok).toBe(true);
    expect(await turnState()).not.toEqual(before);
    const afterShot = await runOf(player);
    expect(operatedOf(afterShot, turretTokenId)?.state).toBe('spent');
    expect(operatedOf(afterShot, droneTokenId)?.state).toBe('node-used');
    const spent = await turnState();

    // Drugi strzał tą samą figurą, inne urządzenie węzła i przełącznik z okna
    // — wszystko odmawia, i nic nie kosztuje.
    expect(errorOf(await shoot(player, turretTokenId, targetTokenId))).toBe('NET_DEVICE_SPENT');
    expect(errorOf(await shoot(player, droneTokenId, targetTokenId))).toBe('NET_NODE_USED');
    expect(errorOf(await operate('dev-door', 'open'))).toBe('NET_NODE_USED');
    expect(await turnState()).toEqual(spent);

    // Tura przejętej wieżyczki przechodzi sama: po netrunnerze kolejka wraca
    // do niego w rundzie 2, a czat mówi dlaczego.
    const lines: string[] = [];
    const onMessage = (payload: ChatMessageBroadcast) => {
      lines.push(JSON.stringify(payload.message.action ?? {}));
    };
    gm.on('chat:message', onMessage);
    const next = data(await emitAck<CombatView>(gm, 'combat:next'), 'combat:next');
    gm.off('chat:message', onMessage);
    expect(next.round).toBe(2);
    expect(next.activeCombatantId).toBe(runner.id);
    expect(lines.some((line) => line.includes('przejęta w Sieci'))).toBe(true);

    // Nowa runda oddaje aktywację.
    expect(operatedOf(await runOf(player), turretTokenId)?.state).toBe('ready');
    expect((await shoot(player, droneTokenId, targetTokenId)).ok).toBe(true);
    await emitAck(gm, 'combat:end');
  });

  it('odłączenie oddaje figurę: naklejka znika, czat mówi „wraca do obrony”, strzał odmawia', async () => {
    const lines: string[] = [];
    const onMessage = (payload: ChatMessageBroadcast) => {
      lines.push(JSON.stringify(payload.message.action ?? {}));
    };
    gm.on('chat:message', onMessage);
    await emitAck(player, 'netrun:leave', { runId });
    const state = await roundTrip(gm);
    gm.off('chat:message', onMessage);
    expect(state.tokens.find((token) => token.id === turretTokenId)?.statuses).not.toContain(
      'net-seized',
    );
    // Jedno odłączenie, jeden wiersz dla obu figur (70f).
    const back = lines.filter((line) => line.includes('do obrony'));
    expect(back).toHaveLength(1);
    expect(back[0]).toContain('wracają do obrony');
    expect(errorOf(await shoot(player, turretTokenId, targetTokenId))).toBe('CHARACTER_NOT_FOUND');

    // Ponowne podłączenie oddaje węzeł bez Testu (pamięć z 02.11), a z nim figury.
    runId = data(
      await emitAck<NetRunPayload>(player, 'netrun:start', { tokenId, accessPointId: pointId }),
      'netrun:start',
    ).runId;
    expect(operatedOf(await runOf(player), turretTokenId)?.deviceId).toBe('dev-turret');
    expect(
      (await roundTrip(gm)).tokens.find((token) => token.id === turretTokenId)?.statuses,
    ).toContain('net-seized');
  });

  it('rozlicza odebranie węzła PT równym wynikowi Testu, którym go przejęto', async () => {
    // Drugi netrunner przy tym samym gnieździe.
    const rivalSheet = data(
      await emitAck<CharacterView>(gm, 'character:create', { name: 'Ćma' }),
      'character:create',
    );
    await emitAck(gm, 'character:update', {
      characterId: rivalSheet.id,
      patch: {
        data: {
          roleId: 'netrunner',
          roleAbilityRank: 4,
          // Etap 79h1 (G16): dek podpina się Złączami interfejsu.
          cyberware: [{ id: 'cw-plugs', name: 'Złącza interfejsu', notes: '' }],
          cyberdeck: { name: 'Cyberdek zwykłej jakości', slots: 7, installed: [] },
        },
      },
    });
    const rivalTokenId = data(
      await emitAck<TokenView>(gm, 'token:create', {
        sceneId,
        name: 'Ćma',
        x: 0,
        y: 0,
        characterId: rivalSheet.id,
      }),
      'token:create',
    ).id;
    const rivalRunId = data(
      await emitAck<NetRunPayload>(gm, 'netrun:start', {
        tokenId: rivalTokenId,
        accessPointId: pointId,
      }),
      'netrun:start',
    ).runId;

    const heldDv = nodeOf((await runOf(player))!)?.controlledDv;
    expect(heldDv).toBeGreaterThan(1);

    const card = waitFor<ChatMessageBroadcast>(gm, 'chat:message');
    const attempt = await emitAck<NetRunAbilityResult>(gm, 'netrun:ability', {
      runId: rivalRunId,
      ability: 'control',
    });
    // Tytuł karty niesie PT, przeciw któremu naprawdę rzucono — a to jest
    // wynik pierwszego Testu Kontroli, nie PT 1 wypisane na piętrze.
    expect((await card).message.roll?.title).toContain(`PT ${heldDv}`);

    const outcome = data(attempt, 'netrun:ability');
    const holderNow = (await roundTrip(gm)).netRuns
      .filter((entry) => runFloor(entry, 'f0')?.controlledDv !== undefined)
      .map((entry) => entry.runId);
    // Węzeł ma dokładnie jednego właściciela, kimkolwiek by nie był.
    expect(holderNow).toHaveLength(1);
    expect(holderNow[0]).toBe(outcome.success ? rivalRunId : runId);
    expect(outcome.summary).toContain(outcome.success ? 'odebrany' : 'cudzych');
  });
});
