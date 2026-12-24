import { chatFigure, type ChatFigureRef } from './chat-figure.js';
import { deferView } from './presentation.js';
import type {
  ChatMessageView,
  CombatActionLogEntry,
  CpredNetArchitecture,
  CpredNetFloor,
  CpredNetPosition,
  CpredNetProgramProfile,
  CpredNetRunState,
  CpredNetRuntime,
  NetAccessPointView,
  NetDeckRow,
  NetDeviceView,
  NetRunPayload,
  NetSightedDevice,
  SessionUser,
} from '@vtt/shared';
import {
  netLeaveCloaks,
  netNewlyFailedCloaks,
  netRememberVisited,
  CPRED_ACTION_NET,
  NET_ACCESS_RANGE_M,
  NET_DEVICE_KIND_LABELS,
  ROLE_GM,
  cpredInterfaceRank,
  describeNetDefense,
  describeNetProgramEffects,
  isNetDefenseEntry,
  metresBetween,
  netActionsAfterDebt,
  netActionsForInterface,
  netChildren,
  netCombatView,
  netDemonViews,
  netDeviceStateOf,
  netDeviceView,
  netFloorAt,
  netSlideDestinations,
  netRunView,
  netrunningDataOf,
  parseCharacterData,
  polishPlural,
  readNetCombatState,
  CPRED_NET_OFF_STATUS_ID,
  CPRED_NET_SEIZED_STATUS_ID,
  readNetDemonState,
  readNetRunState,
  readNetRuntime,
  netRememberRun,
  netTriesOf,
  netCloaksOf,
  netVisitedOf,
  tokenCentre,
  tokenTableName,
  validateNetArchitecture,
} from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { NetAccessPoint, NetRun, Scene, Token } from '../generated/prisma/client.js';
import type { FullRunState } from './netice.js';
import { RealtimeError, type RealtimeDeps } from './registry.js';
import { campaignRoom } from './state.js';
import { campaignEntry } from './compendium.js';
import {
  INCLUDE_CHAT_NAMES,
  broadcastChatMessage,
  deliverChatMessageTo,
  toChatMessageView,
} from './chat-io.js';
import { emitVisionToPlayers, hasLineOfFire, loadVisionContext } from './vision.js';
import {
  loadNetDeviceGrants,
  loadNetSwitchedOffTokenIds,
  netGrantSignature,
  type NetDeviceGrant,
} from './net-control.js';
import { emitSceneTokensToPlayers, emitTokenUpsert } from './tokens/emit.js';
import { campaignGmUser } from './campaign-gm.js';
import { toSessionUser } from '../auth/sessions.js';
import { operatedFiguresOf } from './net-figures.js';
import { toSceneView } from './scene-rows.js';

/**
 * Reading side of the run (stage 26b), split out of the events for the reason
 * `walls-io.ts` was split out of the walls: `tokens.ts` has to be able to ask
 * „did this figure just walk away from its access point?" after every drop, and
 * the event handlers have to be able to push a fresh run after every Check —
 * without the two importing each other.
 *
 * Everything a viewer receives is assembled here, per socket, because that is
 * the only place where „gracz nie widzi nieodkrytych pięter" can be true rather
 * than hopeful: a floor nobody has reached is missing from the payload, not
 * hidden in it.
 */

/** A stored architecture read back into the shape the rules work on. */
export function architectureOf(row: {
  id: string;
  name: string;
  difficulty: string;
  data: string;
}): CpredNetArchitecture | null {
  try {
    const parsed = validateNetArchitecture({
      ...JSON.parse(row.data),
      id: row.id,
      name: row.name,
      difficulty: row.difficulty,
    });
    return parsed.ok ? parsed.architecture : null;
  } catch {
    return null;
  }
}

// ─────────────────────────────── punkty dostępu ───────────────────────────────

/**
 * The sockets of one scene, cut for one pair of eyes.
 *
 * A hidden point is simply **absent** from a player's list — not flagged, not
 * greyed out. The Scanner is an ability whose whole payout is learning that a
 * socket is there (s. 199), and a client that already had the row could draw it
 * whatever the flag said.
 *
 * What the architecture is called never travels to a player either: finding the
 * socket behind the bar tells you there is a socket behind the bar, not that it
 * runs the Militech substation.
 */
export async function fetchAccessPointsFor(
  prisma: PrismaClient,
  sceneId: string,
  user: SessionUser,
): Promise<NetAccessPointView[]> {
  const isGm = user.role === ROLE_GM;
  const rows = await prisma.netAccessPoint.findMany({
    where: { sceneId, ...(isGm ? {} : { hidden: false }) },
    orderBy: { id: 'asc' },
    include: { architecture: { select: { name: true } } },
  });
  return rows.map((row) => toAccessPointView(row, isGm));
}

export function toAccessPointView(
  row: NetAccessPoint & { architecture?: { name: string } | null },
  gm: boolean,
): NetAccessPointView {
  return {
    id: row.id,
    sceneId: row.sceneId,
    name: row.name,
    x: row.x,
    y: row.y,
    hidden: row.hidden,
    ...(row.scanned && !row.hidden ? { scanned: true as const } : {}),
    architectureId: row.architectureId,
    ...(gm && row.architecture ? { architectureName: row.architecture.name } : {}),
    ...(gm && row.notes ? { notes: row.notes } : {}),
  };
}

/** Pushes the socket list of one scene to everybody looking at that scene. */
export async function emitAccessPoints(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string,
): Promise<void> {
  if (deferView(deps, (ready) => emitAccessPoints(ready, campaignId, sceneId))) return;
  const sockets = await deps.io.in(campaignRoom(campaignId)).fetchSockets();
  for (const member of sockets) {
    const data = member.data as { user: SessionUser; viewedSceneId: string | null };
    if (data.viewedSceneId !== sceneId) continue;
    const points = await fetchAccessPointsFor(deps.ctx.prisma, sceneId, data.user);
    member.emit('netpoint:sync', { sceneId, points });
  }
}

// ────────────────────────────────── runy ──────────────────────────────────

type RunRow = NetRun & {
  architecture: { id: string; name: string; difficulty: string; data: string; runtime: string };
  token: Token & { character: { id: string; name: string; ownerId: string | null } | null };
};

const RUN_INCLUDE = {
  architecture: { select: { id: true, name: true, difficulty: true, data: true, runtime: true } },
  token: { include: { character: { select: { id: true, name: true, ownerId: true } } } },
} as const;

export async function loadRunRow(
  prisma: PrismaClient,
  campaignId: string,
  runId: string,
): Promise<RunRow | null> {
  const row = await prisma.netRun.findUnique({ where: { id: runId }, include: RUN_INCLUDE });
  return row && row.campaignId === campaignId ? (row as RunRow) : null;
}

export async function loadRunForToken(
  prisma: PrismaClient,
  tokenId: string,
): Promise<RunRow | null> {
  const row = await prisma.netRun.findUnique({ where: { tokenId }, include: RUN_INCLUDE });
  return (row as RunRow | null) ?? null;
}

/**
 * Zasada domowa MG z 02.11.2026: podłączona figura stoi. Podręcznik (s. 198)
 * pozwala chodzić w promieniu 6 m od gniazda, ale przypadkowe przeciągnięcie
 * kończyło się awaryjnym odłączeniem z rachunkiem za Czarny LOD (zgłoszenie
 * gracza: „hakowanie się wyłączyło”). Odmawia się więc każdego ruchu — gracza
 * i bota; przepuszcza tylko ręka MG (`gmHand`), która dalej podlega
 * `enforceNetRunRange`.
 */
export async function refuseMoveWhileJackedIn(
  prisma: PrismaClient,
  tokenId: string,
  gmHand: boolean,
): Promise<void> {
  if (gmHand) return;
  const run = await prisma.netRun.findUnique({ where: { tokenId }, select: { id: true } });
  if (run) throw new RealtimeError('NET_JACKED_IN_MOVE');
}

/**
 * May this user drive that run? The GM always; a player when the figure or the
 * sheet is theirs. Owning either is enough — the same pairing every other sheet
 * path in the project accepts.
 */
export function controlsRun(row: RunRow, user: SessionUser): boolean {
  if (user.role === ROLE_GM) return true;
  return row.token.ownerId === user.id || row.token.character?.ownerId === user.id;
}

/**
 * Net Actions this run's netrunner buys with their Interface rank, minus
 * whatever a Mózgoklep took off the next bundle (stage 26c).
 *
 * The debt rides on the run rather than on the turn because it is dealt on
 * somebody else's Turn: „zmniejsza … liczbę Akcji Sieciowych, które cel może
 * wykonać w swojej kolejnej Turze" (s. 204). It is cleared when a bundle
 * actually opens — see `netcombat.ts` on the server.
 */
export async function netActionsForRun(
  prisma: PrismaClient,
  cpred: Parameters<typeof netrunningDataOf>[0],
  characterId: string,
  debt = 0,
): Promise<{ rank: number; actions: number }> {
  const character = await prisma.character.findUnique({
    where: { id: characterId },
    select: { data: true },
  });
  if (!character) return { rank: 0, actions: 0 };
  const data = parseCharacterData(character.data, cpred);
  const rank = cpredInterfaceRank(data, cpred) ?? 0;
  const actions = netActionsForInterface(rank, netrunningDataOf(cpred));
  return { rank, actions: netActionsAfterDebt(actions, debt) };
}

/** The Programs and Hardware in the deck of the sheet driving this run. */
export async function deckRowsOf(
  prisma: PrismaClient,
  cpred: Parameters<typeof netrunningDataOf>[0],
  characterId: string,
): Promise<NetDeckRow[]> {
  const character = await prisma.character.findUnique({
    where: { id: characterId },
    select: { data: true },
  });
  if (!character) return [];
  const data = parseCharacterData(character.data, cpred);
  return (data.cyberdeck?.installed ?? [])
    .filter((row) => row.kind === 'program')
    .map((row) => ({
      id: row.id,
      name: row.name,
      ...(row.program ? { profile: row.program } : {}),
    }));
}

/** One line of Polish for a Program's mechanical effect, wherever it shows. */
export function describeProgram(profile: CpredNetProgramProfile): string {
  return describeNetProgramEffects(profile.effects);
}

/**
 * One run as one viewer may see it — or null when they may not see it at all.
 *
 * Note the third case, and that it is the common one: a player who is not the
 * netrunner gets **nothing**. Not an empty shaft, not a row of question marks —
 * the run does not appear in their payload, because whether a run is happening
 * at all is the netrunner's business and the GM's.
 */
export async function runPayloadFor(
  deps: RealtimeDeps,
  campaignId: string,
  row: RunRow,
  user: SessionUser,
): Promise<NetRunPayload | null> {
  if (!controlsRun(row, user)) return null;
  const prisma = deps.ctx.prisma;
  const cpred = deps.ctx.cpred;
  const architecture = architectureOf(row.architecture);
  const state = readNetRunState(row.data);
  if (!architecture || !state) return null;
  const fight = readNetCombatState(safeParse(row.data));
  const defence = readNetDemonState(safeParse(row.data));

  const point = await prisma.netAccessPoint.findUnique({
    where: { id: row.accessPointId },
    select: { name: true },
  });
  const { rank, actions } = await netActionsForRun(
    prisma,
    cpred,
    row.characterId,
    fight.netActionDebt,
  );
  const gm = user.role === ROLE_GM;
  const runtime = readNetRuntime(row.architecture.runtime);
  const deck = await deckRowsOf(prisma, cpred, row.characterId);
  const combat = netCombatView(fight, {
    deck,
    gm,
    currentFloorId: netFloorAt(architecture, state.position)?.id ?? null,
    describeEffect: describeProgram,
    slideTargets: netSlideDestinations(architecture, state.position, state.broken).map(
      (position) => ({ position, label: slideLabel(architecture, position) }),
    ),
  });
  // Stage 26d: what hangs off each control node, and how each of those things
  // is doing. Looked up once for the whole shaft rather than per floor — a
  // catalogue read inside `netRunView` would be a database call inside a pure
  // function, and the same camera appears in two viewers' payloads.
  const devices = await deviceViewsOf(
    deps,
    campaignId,
    architecture,
    runtime,
    gm,
    await zoneDevicesOf(prisma, row.architecture.id),
  );
  const combatRow = await prisma.combat.findUnique({
    where: { sceneId: row.token.sceneId },
    select: { round: true },
  });
  // What waits behind each door down, by name — only the floors directly below,
  // because nothing further can be on an exit (`netRunView` drops the names of
  // an exit nobody has scouted or stood on).
  const programNames = new Map<string, string>();
  for (const step of netChildren(architecture, state.position)) {
    for (const programId of netFloorAt(architecture, step)?.programIds ?? []) {
      if (programNames.has(programId)) continue;
      const entry = await campaignEntry(deps, campaignId, programId);
      if (entry) programNames.set(programId, entry.name);
    }
  }
  const round = combatRow && combatRow.round > 0 ? combatRow.round : null;
  return {
    runId: row.id,
    tokenId: row.tokenId,
    characterId: row.characterId,
    characterName: row.token.character?.name ?? row.token.name,
    accessPointId: row.accessPointId,
    accessPointName: point?.name ?? 'Punkt dostępu',
    interfaceRank: rank,
    gmView: gm,
    run: netRunView(architecture, state, {
      gm,
      netActionsMax: actions,
      runtime,
      combat,
      demons: netDemonViews(defence, { gm }),
      devicesOf: (floor) => devices.get(floor.id) ?? [],
      programNameOf: (programId) => programNames.get(programId),
      // Etap 70a (decyzja MG nr 2 z 11.11): nazwy urządzeń dopiero na piętrze
      // ich węzła — od podłączenia okno nie mówi o nich nic.
      nodeDevices: gm
        ? []
        : await sightedDevicesOf(prisma, netFloorAt(architecture, state.position)),
      round,
      tries: netTriesOf(runtime, {
        characterId: row.characterId,
        sceneId: row.token.sceneId,
      }),
      cloaks: netCloaksOf(runtime, {
        characterId: row.characterId,
        sceneId: row.token.sceneId,
      }),
      visited: netVisitedOf(runtime, {
        characterId: row.characterId,
        sceneId: row.token.sceneId,
      }),
    }),
    // Etap 70b: figury urządzeń, które ten run trzyma przez swoje węzły.
    operated: await operatedFiguresOf(deps, campaignId, row.id, state, round, gm),
  };
}

/**
 * Every control node's devices, dressed for one pair of eyes (stage 26d).
 *
 * The catalogue entry is read here and turned into one Polish line („PT 17
 * Elektronika i zabezpieczenia · 25 PW · Wartość bojowa 14"), because a client
 * that resolved the entry itself would need the whole „Obrona Sieci" catalogue
 * to render a node the netrunner has just taken.
 */
async function deviceViewsOf(
  deps: RealtimeDeps,
  campaignId: string,
  architecture: CpredNetArchitecture,
  runtime: CpredNetRuntime,
  gm: boolean,
  options: { disarmed?: ReadonlySet<string>; zoneOf?: ReadonlyMap<string, number> } = {},
): Promise<Map<string, NetDeviceView[]>> {
  const byFloor = new Map<string, NetDeviceView[]>();
  const placed = await devicePlacesOf(deps.ctx.prisma, campaignId, architecture);
  for (const branch of architecture.branches) {
    for (const floor of branch.floors) {
      if (floor.kind !== 'controlNode' || !floor.devices?.length) continue;
      const views: NetDeviceView[] = [];
      for (const device of floor.devices) {
        const entry = device.entryId
          ? await campaignEntry(deps, campaignId, device.entryId)
          : undefined;
        const detail = entry && isNetDefenseEntry(entry) ? describeNetDefense(entry) : '';
        const place = device.tokenId ? placed.get(device.tokenId) : undefined;
        const zoneId = options.zoneOf?.get(device.id);
        const view = {
          ...netDeviceView(device, netDeviceStateOf(runtime.devices, device.id), {
            gm,
            ...(detail ? { detail } : {}),
            ...(place ? { at: place.at, facing: place.facing } : {}),
          }),
          // Strefa na mapie, którą to urządzenie przełącza (70d) — okienko strefy
          // daje netrunnerowi trzymającemu węzeł „Wyłącz / Włącz”.
          ...(zoneId !== undefined ? { zoneId } : {}),
        };
        // Strefa rozbrojona na miejscu (Test albo przełącznik MG) nie strzeli,
        // co by węzeł nie mówił — „Wyłącz” przy niej kłamał (66e, pkt 27).
        // Z Sieci się jej nie uzbroi z powrotem: to decyzja MG.
        views.push(
          options.disarmed?.has(device.id)
            ? { ...view, on: false, operations: [], disarmed: true }
            : view,
        );
      }
      byFloor.set(floor.id, views);
    }
  }
  return byFloor;
}

/**
 * Strefy obronne związane z urządzeniami tej Architektury (#33, od 70d także
 * Sieć ze sceny): `zoneOf` — które urządzenie przełącza którą strefę (okienko
 * strefy u netrunnera), `disarmed` — urządzenia, za którymi stoi strefa
 * rozbrojona na mapie (`armed = false`), ręką gracza albo MG (66e, pkt 27).
 */
async function zoneDevicesOf(
  prisma: PrismaClient,
  architectureId: string,
): Promise<{ disarmed: Set<string>; zoneOf: Map<string, number> }> {
  const rows = await prisma.defenseZone.findMany({
    where: { architectureId, deviceId: { not: null } },
    select: { id: true, deviceId: true, armed: true },
  });
  const disarmed = new Set<string>();
  const zoneOf = new Map<string, number>();
  for (const row of rows) {
    if (!row.deviceId) continue;
    zoneOf.set(row.deviceId, row.id);
    if (!row.armed) disarmed.add(row.deviceId);
  }
  return { disarmed, zoneOf };
}

/**
 * The devices of one control node as the table names them (#37) — the figure
 * under its table name, a hidden or missing figure by its kind. The editor's
 * own device name is content and stays behind Control.
 *
 * Etap 62 sent this list for the whole Architecture from the moment of jacking
 * in; since 70a (decyzja MG nr 2 z 11.11) it is the node stood on and nothing
 * else — nineteen names at the door gave away the scale of the defence.
 */
async function sightedDevicesOf(
  prisma: PrismaClient,
  floor: CpredNetFloor | undefined,
): Promise<NetSightedDevice[]> {
  const devices = floor?.kind === 'controlNode' ? (floor.devices ?? []) : [];
  const ids = devices.map((device) => device.tokenId).filter((id): id is string => !!id);
  const tokens = new Map(
    (ids.length ? await prisma.token.findMany({ where: { id: { in: ids } } }) : []).map((token) => [
      token.id,
      token,
    ]),
  );
  return devices.map((device) => {
    const token = device.tokenId ? tokens.get(device.tokenId) : undefined;
    return {
      name:
        token && !token.hidden
          ? tokenTableName(token, token.name)
          : NET_DEVICE_KIND_LABELS[device.deviceKind],
      deviceKind: device.deviceKind,
    };
  });
}

/**
 * Where the figures of this Architecture's devices stand (zlecenie MG z 20.10)
 * — the window frames the map on them once their node is taken. One query for
 * the whole shaft; a figure on another campaign's scene is not this one's.
 */
async function devicePlacesOf(
  prisma: PrismaClient,
  campaignId: string,
  architecture: CpredNetArchitecture,
): Promise<Map<string, { at: { sceneId: string; x: number; y: number }; facing: number | null }>> {
  const ids = architecture.branches
    .flatMap((branch) => branch.floors)
    .flatMap((floor) => floor.devices ?? [])
    .map((device) => device.tokenId)
    .filter((id): id is string => typeof id === 'string');
  const places = new Map<
    string,
    { at: { sceneId: string; x: number; y: number }; facing: number | null }
  >();
  if (ids.length === 0) return places;
  const tokens = await prisma.token.findMany({
    where: { id: { in: ids }, scene: { campaignId } },
    include: { scene: { select: { gridSizePx: true } } },
  });
  for (const token of tokens) {
    // `tokenCentre` without building a whole `GridConfig` for one number.
    const half = (token.size * token.scene.gridSizePx) / 2;
    const centre = { x: token.x + half, y: token.y + half };
    places.set(token.id, {
      at: { sceneId: token.sceneId, x: Math.round(centre.x), y: Math.round(centre.y) },
      facing: token.facing,
    });
  }
  return places;
}

/** „Piętro 3 — Plik" albo samo „Piętro 3", gdy netrunner jeszcze tam nie był. */
function slideLabel(architecture: CpredNetArchitecture, position: CpredNetPosition): string {
  const branch = architecture.branches.find((entry) => entry.id === position.branchId);
  const depth =
    (branch?.parentFloor === null || branch?.parentFloor === undefined
      ? 0
      : branch.parentFloor + 1) + position.floor;
  return `Piętro ${depth + 1}`;
}

function safeParse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Every slice of a stored run — 26b's shaft, 26c's fight, 26e's Demons. */
export function readFullRun(raw: string): FullRunState | null {
  const state = readNetRunState(raw);
  if (!state) return null;
  const parsed = safeParse(raw);
  return { ...state, ...readNetCombatState(parsed), ...readNetDemonState(parsed) };
}

export async function fetchRunsFor(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
): Promise<NetRunPayload[]> {
  const rows = (await deps.ctx.prisma.netRun.findMany({
    where: { campaignId },
    orderBy: { createdAt: 'asc' },
    include: RUN_INCLUDE,
  })) as RunRow[];
  const payloads: NetRunPayload[] = [];
  for (const row of rows) {
    const payload = await runPayloadFor(deps, campaignId, row, user);
    if (payload) payloads.push(payload);
  }
  return payloads;
}

/** Pushes every run each socket is entitled to — one cut per viewer. */
export async function emitRuns(deps: RealtimeDeps, campaignId: string): Promise<void> {
  if (deferView(deps, (ready) => emitRuns(ready, campaignId))) return;
  const sockets = await deps.io.in(campaignRoom(campaignId)).fetchSockets();
  for (const member of sockets) {
    const data = member.data as { user: SessionUser };
    const runs = await fetchRunsFor(deps, campaignId, data.user);
    member.emit('netrun:sync', { runs });
  }
  await refreshNetCameraSight(deps, campaignId);
}

/**
 * Nowa runda albo koniec walki (66e pkt 17, 07.11): „węzeł użyty w tej Turze”
 * (`nodeUsed`) liczy się z rundy w chwili wysyłki, więc bez nowej wysyłki
 * „Strzelaj” zostawał wyszarzony do F5, choć serwer już przepuszczał. Pusta
 * kampania bez runu nie płaci za nic poza jednym zapytaniem.
 */
export async function emitRunsOnRoundChange(deps: RealtimeDeps, sceneId: string): Promise<void> {
  const scene = await deps.ctx.prisma.scene.findUnique({
    where: { id: sceneId },
    select: { campaignId: true },
  });
  if (!scene) return;
  const runs = await deps.ctx.prisma.netRun.count({ where: { campaignId: scene.campaignId } });
  if (runs > 0) await emitRuns(deps, scene.campaignId);
}

/**
 * Księga „węzeł raz na Turę” i aktywacji urządzeń (26d, 70b) liczy rundy
 * **jednej** walki, a każda nowa walka znów zaczyna od rundy 1 — wpis z rundy 1
 * poprzedniej walki odmawiał w nowej („węzeł użyty”, „czynność wykonana”;
 * znalezione w 70c). Zeruje ją początek i koniec walki na scenie netrunnera.
 */
export async function resetNetLedgersOnScene(deps: RealtimeDeps, sceneId: string): Promise<void> {
  const rows = await deps.ctx.prisma.netRun.findMany({
    where: { token: { sceneId } },
    select: { id: true, data: true },
  });
  for (const row of rows) {
    const state = readFullRun(row.data);
    if (!state || (state.nodeUse.length === 0 && (state.deviceTurns?.length ?? 0) === 0)) continue;
    await saveRunState(deps.ctx.prisma, row.id, { ...state, nodeUse: [], deviceTurns: [] });
  }
}

/** Kampania → ostatni odcisk tego, kto co trzyma w Sieci (kamery, wieżyczki, drony). */
const cameraSignatures = new Map<string, string>();

/**
 * Przelicza widok graczy, gdy zmieniło się, kto przez którą kamerę patrzy
 * (zlecenie MG z 20.10): węzeł przejęty albo odebrany, kamera włączona albo
 * wyłączona, run zakończony. Woła to `emitRuns` po każdej zmianie runu, więc
 * porównuje odcisk i przy zwykłej Akcji Sieciowej nie liczy niczego. `force`
 * — obrót kamery, który odcisku nie zmienia, a stożek tak.
 */
export async function refreshNetCameraSight(
  deps: RealtimeDeps,
  campaignId: string,
  options: { force?: boolean } = {},
): Promise<void> {
  // Od etapu 70b odcisk obejmuje każdą przejętą figurę, nie tylko kamery:
  // operator dostaje ukrytą wieżyczkę na listę figur, a stół — naklejkę.
  // Od 70c także figury wyłączone w Sieci (naklejka „Wyłączony”).
  const grants = await loadNetDeviceGrants(deps.ctx.prisma, campaignId);
  const switchedOff = await loadNetSwitchedOffTokenIds(deps.ctx.prisma, campaignId);
  const signature = netGrantSignature(grants, switchedOff);
  // Brak wpisu (świeży proces po restarcie) to „nie wiem”, a nie „bez kamer”:
  // odłączenie po restarcie dawało pusty odcisk równy domyślnemu i gracz
  // zostawał z oczami kamer do F5 — a planer chodził po nich przez ściany
  // (66e, pkt 16).
  const known = cameraSignatures.get(campaignId);
  if (!options.force && known !== undefined && signature === known) return;
  cameraSignatures.set(campaignId, signature);
  await syncSeizedFigures(deps, campaignId, grants, switchedOff);
  const scenes = await deps.ctx.prisma.scene.findMany({ where: { campaignId, active: true } });
  for (const scene of scenes) {
    // Lista figur najpierw: to, co kamera pokazuje (albo przestała), to także
    // ludzie w jej stożku, a nie sama podłoga.
    await emitSceneTokensToPlayers(deps, campaignId, scene);
    await emitVisionToPlayers(deps, campaignId, scene);
  }
}

/**
 * Naklejki Sieci na figurach urządzeń: „Przejęty w Sieci” idzie za pożyczoną
 * kontrolą (etap 70b), „Wyłączony” — za stanem urządzenia w Architekturze
 * (etap 70c; przeżywa odłączenie, jak sam stan).
 *
 * Jedno miejsce nakłada je i zdejmuje — po każdej zmianie odcisku — więc nie
 * ma drogi, którą figura zostałaby „przejęta” po odłączeniu, odebraniu węzła
 * przez Demona albo „Wyłącz”. Naklejka jest zwykłym stanem figury: jedzie do
 * każdego, kto figurę widzi, i do nikogo więcej. Figura, która wróciła do
 * obrony włączona, dostaje wiersz na czacie.
 */
async function syncSeizedFigures(
  deps: RealtimeDeps,
  campaignId: string,
  grants: ReadonlyMap<string, NetDeviceGrant>,
  switchedOff: ReadonlySet<string>,
): Promise<void> {
  const tokens = await deps.ctx.prisma.token.findMany({
    where: {
      scene: { campaignId },
      OR: [
        { id: { in: [...grants.keys(), ...switchedOff] } },
        { statuses: { contains: CPRED_NET_SEIZED_STATUS_ID } },
        { statuses: { contains: CPRED_NET_OFF_STATUS_ID } },
      ],
    },
    include: { scene: true },
  });
  const released: Token[] = [];
  for (const { scene, ...token } of tokens) {
    const statuses = readStatusIds(token.statuses);
    const held = grants.has(token.id);
    const off = switchedOff.has(token.id);
    const next = statuses.filter(
      (id) => id !== CPRED_NET_SEIZED_STATUS_ID && id !== CPRED_NET_OFF_STATUS_ID,
    );
    if (held) next.push(CPRED_NET_SEIZED_STATUS_ID);
    if (off) next.push(CPRED_NET_OFF_STATUS_ID);
    const before = statuses.filter(
      (id) => id === CPRED_NET_SEIZED_STATUS_ID || id === CPRED_NET_OFF_STATUS_ID,
    );
    const after = next.filter(
      (id) => id === CPRED_NET_SEIZED_STATUS_ID || id === CPRED_NET_OFF_STATUS_ID,
    );
    if (before.sort().join() === after.sort().join()) continue;
    const updated = await deps.ctx.prisma.token.update({
      where: { id: token.id },
      data: { statuses: JSON.stringify(next) },
    });
    await emitTokenUpsert(deps, campaignId, scene, updated);
    if (!held && statuses.includes(CPRED_NET_SEIZED_STATUS_ID)) released.push(updated);
  }
  if (released.length === 0) return;
  const back = released.filter(
    (token) => !switchedOff.has(token.id) && !readStatusIds(token.statuses).includes('dead'),
  );
  if (back.length === 0) return;
  const gm = await campaignGmUser(deps.ctx.prisma, campaignId);
  if (!gm) return;
  if (back.length === 1) {
    const token = back[0]!;
    await logNetLine(
      deps,
      campaignId,
      toSessionUser(gm),
      token.hidden ? 'Urządzenie' : tokenTableName(token, token.name),
      token.hidden ? {} : { tokenId: token.id },
      'Koniec kontroli z Sieci',
      'wraca do obrony',
    );
    return;
  }
  // Jedno odłączenie to jeden wiersz (70f): pięć kamer i wieżyczka „Po
  // zamknięciu” dawały sześć wierszy, w tym pięć „Urządzenie”. Ukryte figury
  // dalej bez nazw — tylko ich liczba, jak wcześniej liczba wierszy.
  const names = back
    .filter((token) => !token.hidden)
    .map((token) => tokenTableName(token, token.name));
  const hidden = back.length - names.length;
  if (hidden > 0) {
    names.push(
      `${hidden} ${polishPlural(hidden, 'ukryte urządzenie', 'ukryte urządzenia', 'ukrytych urządzeń')}`,
    );
  }
  const list =
    names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} i ${names.at(-1)!}`;
  await logNetLine(
    deps,
    campaignId,
    toSessionUser(gm),
    'Urządzenia',
    {},
    'Koniec kontroli z Sieci',
    `wracają do obrony: ${list}`,
  );
}

function readStatusIds(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * The DV of taking this control node off whoever is holding it now.
 *
 * „PT odebrania kontroli nad węzłem innemu Netrunnerowi lub Demonowi jest równe
 * wartości Testu Kontroli, jaki wykonano, by przejąć kontrolę nad tym węzłem"
 * (s. 199). Rival holds live in the *other* runs against the same architecture,
 * because that is where a hold lives at all — it dies with its run.
 */
export async function rivalNodeHold(
  prisma: PrismaClient,
  architectureId: string,
  floorId: string,
  exceptRunId: string,
): Promise<{ runId: string; dv: number } | null> {
  const rows = await prisma.netRun.findMany({
    where: { architectureId },
    select: { id: true, data: true },
  });
  let best: { runId: string; dv: number } | null = null;
  for (const row of rows) {
    if (row.id === exceptRunId) continue;
    const state = readNetRunState(row.data);
    const hold = state?.controlled.find((entry) => entry.floorId === floorId);
    if (hold && (!best || hold.dv > best.dv)) best = { runId: row.id, dv: hold.dv };
  }
  return best;
}

/** Takes a node away from the run that used to hold it (stage 26d). */
export async function releaseNodeHold(
  prisma: PrismaClient,
  runId: string,
  floorId: string,
): Promise<void> {
  const row = await prisma.netRun.findUnique({ where: { id: runId }, select: { data: true } });
  const state = row ? readFullRun(row.data) : null;
  if (!state) return;
  await saveRunState(prisma, runId, {
    ...state,
    controlled: state.controlled.filter((hold) => hold.floorId !== floorId),
  });
}

/**
 * Writes a run back.
 *
 * Both halves live in the one `data` column and both readers read the same
 * object, so a partial write would quietly drop the other half — hence the
 * merge here rather than at every call site.
 */
export async function saveRunState(
  prisma: PrismaClient,
  runId: string,
  state: CpredNetRunState | Partial<FullRunState>,
): Promise<void> {
  const current = await prisma.netRun.findUnique({ where: { id: runId }, select: { data: true } });
  const parsed = safeParse(current?.data ?? '{}');
  const merged = { ...readNetCombatState(parsed), ...readNetDemonState(parsed), ...state };
  await prisma.netRun.update({ where: { id: runId }, data: { data: JSON.stringify(merged) } });
}

export async function saveRuntime(
  prisma: PrismaClient,
  architectureId: string,
  runtime: CpredNetRuntime,
): Promise<void> {
  await prisma.netArchitecture.update({
    where: { id: architectureId },
    data: { runtime: JSON.stringify(runtime) },
  });
}

/** Read-modify-write of an Architecture's runtime, always from the fresh row. */
export async function updateRuntime(
  prisma: PrismaClient,
  architectureId: string,
  change: (runtime: CpredNetRuntime) => CpredNetRuntime,
): Promise<void> {
  const fresh = await prisma.netArchitecture.findUnique({
    where: { id: architectureId },
    select: { runtime: true },
  });
  if (!fresh) return;
  await saveRuntime(prisma, architectureId, change(readNetRuntime(fresh.runtime)));
}

/**
 * The netrunner left the floors behind (a move, a successful Ślizg): a
 * half-tried Maskowanie there fails (`netLeaveCloaks`), and the floors stood on
 * go to the memory for the red traces mark (`netRememberVisited`). Returns the
 * floors whose Maskowanie failed just now — the cue for a fight (14.11).
 */
export async function netLeaveFloors(
  deps: RealtimeDeps,
  row: { characterId: string; architectureId: string },
  input: { sceneId: string; stayingOn: string | null; entered: readonly string[] },
): Promise<string[]> {
  const who = { characterId: row.characterId, sceneId: input.sceneId };
  let failed: string[] = [];
  await updateRuntime(deps.ctx.prisma, row.architectureId, (runtime) => {
    const next = netRememberVisited(
      netLeaveCloaks(runtime, who, input.stayingOn),
      who,
      input.entered,
    );
    failed = netNewlyFailedCloaks(runtime, next, who);
    return next;
  });
  return failed;
}

/** Who a run's tries and memory belong to: its character, on its figure's scene. */
export async function runOwnerOf(
  prisma: PrismaClient,
  runId: string,
): Promise<{ architectureId: string; characterId: string; sceneId: string; data: string } | null> {
  const row = await prisma.netRun.findUnique({
    where: { id: runId },
    select: {
      architectureId: true,
      characterId: true,
      data: true,
      token: { select: { sceneId: true } },
    },
  });
  if (!row) return null;
  return {
    architectureId: row.architectureId,
    characterId: row.characterId,
    sceneId: row.token.sceneId,
    data: row.data,
  };
}

/**
 * Writes what this run has achieved into its character's memory (zlecenie MG
 * z 02.11) — called after every success that changes the shaft.
 */
export async function rememberRun(prisma: PrismaClient, runId: string): Promise<void> {
  const owner = await runOwnerOf(prisma, runId);
  const state = owner ? readNetRunState(owner.data) : null;
  if (!owner || !state) return;
  await updateRuntime(prisma, owner.architectureId, (runtime) =>
    netRememberRun(runtime, owner, state),
  );
}

// ───────────────────────────── zasięg punktu dostępu ─────────────────────────────

export type NetRangeVerdict = { ok: true } | { ok: false; reason: 'range' | 'wall' };

/**
 * „Jeśli znajdujesz się w promieniu 6 metrów od punktu dostępu i połączenia nie
 * blokuje ściana…" (s. 198).
 *
 * Both halves are the geometry stage 16b already owns: the metres come from
 * `metresBetween`, the wall from `hasLineOfFire`. Writing a second rule for
 * „does a wall stand between these two points" is how a project ends up with a
 * doorway that a bullet passes through and a cable does not.
 */
export async function netAccessVerdict(
  prisma: PrismaClient,
  scene: Scene,
  token: Pick<Token, 'x' | 'y' | 'size'>,
  point: Pick<NetAccessPoint, 'x' | 'y'>,
): Promise<NetRangeVerdict> {
  const view = toSceneView(scene);
  const from = tokenCentre({ x: token.x, y: token.y, size: token.size }, view);
  const to = { x: point.x, y: point.y };
  if (metresBetween(from, to, view) > NET_ACCESS_RANGE_M) return { ok: false, reason: 'range' };
  const context = await loadVisionContext(prisma, scene);
  if (!hasLineOfFire(context, from, to)) return { ok: false, reason: 'wall' };
  return { ok: true };
}

/**
 * The public half of a run's log: what happened, never what is in the shaft.
 *
 * Lives here rather than beside the events because the emergency jack-out below
 * is triggered by *walking*, and walking is `tokens.ts` — which must be able to
 * write this line without importing the whole netrunning module back.
 */
export async function logNetLine(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  actorName: string,
  figure: ChatFigureRef,
  actionName: string,
  note?: string,
): Promise<ChatMessageView> {
  const entry: CombatActionLogEntry = {
    // Not a tracker row: a run may happen outside combat, and the id only
    // exists for the GM's „Przepuść" button, which a refusal card carries.
    combatantId: '',
    actorName,
    actionId: CPRED_ACTION_NET,
    actionName,
    ...(note ? { note } : {}),
  };
  const stored = await deps.ctx.prisma.chatMessage.create({
    data: {
      campaignId,
      authorId: user.id,
      kind: 'action',
      text: actionName,
      payload: JSON.stringify(entry),
      figure: await chatFigure(deps, figure),
    },
    include: INCLUDE_CHAT_NAMES,
  });
  const view = toChatMessageView(stored);
  broadcastChatMessage(deps, campaignId, view);
  return view;
}

/** Właściciel figury netrunnera — ten, komu idzie pełny wiersz dziennika (#37). */
export function runnerOwnerOf(row: {
  token: { ownerId: string | null; character: { ownerId: string | null } | null };
}): string | null {
  return row.token.character?.ownerId ?? row.token.ownerId;
}

/**
 * Wiersz dziennika Sieci, który zdradziłby zawartość Architektury (#37, 29.09).
 *
 * Stół dostaje skrót (`publicNote`: „węzeł kontrolny" zamiast etykiety piętra,
 * urządzenie pod nazwą z mapy), a MG i netrunner — dodatkowo pełny wiersz
 * (`secretNote`) jako `gmaction` z adresatem: tak wraca im z historią po F5
 * (`visibleTo`: MG po rodzaju, netrunner po `recipientId` albo `authorId`),
 * a nikomu innemu nie dociera nawet ramką. Decyzja MG: dwa wiersze u MG,
 * jeden u reszty stołu. Netrunner od etapu 70a czyta jeden: pełny wiersz
 * niesie `shadows` z id skrótu i czat gracza skrót pomija (66e, pkt 23).
 */
export async function logNetLineWithSecret(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  input: {
    actorName: string;
    figure: ChatFigureRef;
    actionName: string;
    publicNote: string;
    secretNote: string;
    /** Właściciel figury netrunnera — adresat pełnego wiersza. */
    runnerOwnerId: string | null;
  },
): Promise<ChatMessageView> {
  const view = await logNetLine(
    deps,
    campaignId,
    user,
    input.actorName,
    input.figure,
    input.actionName,
    input.publicNote,
  );
  if (input.secretNote === input.publicNote) return view;
  const entry: CombatActionLogEntry = {
    combatantId: '',
    actorName: input.actorName,
    actionId: CPRED_ACTION_NET,
    actionName: input.actionName,
    note: input.secretNote,
    // Etap 70a: netrunner czyta ten wiersz zamiast skrótu dla stołu, nie obok.
    shadows: view.id,
  };
  const stored = await deps.ctx.prisma.chatMessage.create({
    data: {
      campaignId,
      authorId: user.id,
      kind: 'gmaction',
      text: input.actionName,
      payload: JSON.stringify(entry),
      figure: await chatFigure(deps, input.figure),
      recipientId: input.runnerOwnerId,
    },
    include: INCLUDE_CHAT_NAMES,
  });
  await deliverChatMessageTo(
    deps,
    campaignId,
    toChatMessageView(stored),
    [user.id, input.runnerOwnerId],
    true,
  );
  return view;
}
