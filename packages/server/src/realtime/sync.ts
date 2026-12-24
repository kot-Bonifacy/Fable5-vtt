import type { Socket } from 'socket.io';
import type {
  CoverView,
  SmokeView,
  DefenseZoneView,
  DrawingView,
  FogState,
  LightView,
  MapNoteView,
  NetAccessPointView,
  SceneSummary,
  SceneView,
  SessionUser,
  StateSyncPayload,
  WallView,
} from '@vtt/shared';
import { GAME_TIME_DEFAULT, ROLE_GM, SHOP_TIER_MIN, parseChasePlan } from '@vtt/shared';
import { defineEvent, type RealtimeDeps } from './registry.js';
import { computePresence } from './presence.js';
import { fetchHistoryPage } from './chat-io.js';
import { explorationMaskFor } from './exploration.js';
import { fetchFogState } from './fog-io.js';
import { fetchSceneDrawings } from './drawings.js';
import { fetchSceneNotes } from './notes.js';
import { fetchSceneWalls } from './walls-io.js';
import { fetchCoversFor } from './covers-io.js';
import { fetchSceneSmoke } from './smoke-io.js';
import { fetchZonesFor } from './zones-io.js';
import { fetchSceneLights } from './lights-io.js';
import { fetchAccessPointsFor, fetchRunsFor } from './netrun-io.js';
import {
  computeViewerVision,
  loadVisionContext,
  usesDarkness,
  usesDynamicVision,
  type ViewerVision,
} from './vision.js';
import { rememberThermalShown, thermalViewFor } from './thermal.js';
import { standingOpeningsFor, walkBlockersFor } from './blockers.js';
import { fetchSceneList } from './scenes.js';
import { fetchCharactersFor } from './character-io.js';
import { fetchBotsFor } from './bots.js';
import { syncedAiStatus } from './ai.js';
import { buildCompendiumSync } from './compendium.js';
import { campaignShopTier, campaignShopTierOverrides } from './shop.js';
import { campaignRoom } from './state.js';
import { animalTurnsForSync } from './animal-turn.js';
import { obstacleViews } from './chase-view.js';
import { campaignCatalogShopping } from './catalog-shopping.js';
import { targetsForSync } from './target.js';
import { fetchVehiclesFor } from './vehicles.js';
import { fetchSceneVehiclesFor } from './chase.js';
import { campaignGameTime } from './game-clock.js';
import { fetchCombatFor } from './combat-view.js';
import { fetchSceneTokensFor } from './token-rows.js';
import { getSceneById, toSceneView } from './scene-rows.js';

/**
 * Builds the full room state for one client: current seq, presence and the
 * latest chat page visible to that user. Sent on connect, after reconnect and
 * on demand (`state:request`) when the client detects a seq gap.
 */
export async function buildStateSync(
  deps: RealtimeDeps,
  socket: Socket,
  user: SessionUser,
): Promise<StateSyncPayload> {
  const campaign = socket.data.campaign;
  if (!campaign) {
    return {
      seq: 0,
      campaign: null,
      presence: [],
      messages: [],
      hasMoreHistory: false,
      scene: null,
      scenes: [],
      tokens: [],
      targets: [],
      fog: null,
      drawings: [],
      notes: [],
      walls: [],
      covers: [],
      smoke: [],
      zones: [],
      lights: [],
      vision: null,
      thermal: null,
      openings: [],
      blockers: [],
      exploration: null,
      characters: [],
      vehicles: [],
      sceneVehicles: [],
      sceneObstacles: [],
      scenePlan: [],
      bots: [],
      ai: syncedAiStatus(deps, socket, user, null),
      compendium: await buildCompendiumSync(deps, null),
      shopTier: SHOP_TIER_MIN,
      shopTierOverrides: {},
      catalogShopping: 'everywhere',
      accessPoints: [],
      netRuns: [],
      combat: null,
      gameTime: { minutes: GAME_TIME_DEFAULT, settledMonth: null },
    };
  }
  const viewedSceneId = socket.data.viewedSceneId;
  // Tokens and fog both need the scene row (grid scale, fog switch), so the
  // scene is fetched first rather than in the parallel batch below.
  const viewedScene = viewedSceneId ? await getSceneById(deps.ctx.prisma, viewedSceneId) : null;
  const [
    presence,
    history,
    scenes,
    tokens,
    fog,
    drawings,
    notes,
    walls,
    covers,
    smoke,
    zones,
    lights,
    vision,
    characters,
    vehicles,
    sceneVehicles,
    bots,
    compendium,
    combat,
    exploration,
    shopTier,
    shopTierOverrides,
    accessPoints,
    netRuns,
    gameTime,
    catalogShopping,
  ] = await Promise.all([
    computePresence(deps.io, campaign.id),
    fetchHistoryPage(deps.ctx.prisma, campaign.id, user),
    // The full scene list is GM manager data — players never receive it.
    user.role === ROLE_GM
      ? fetchSceneList(deps.ctx.prisma, campaign.id)
      : Promise.resolve<SceneSummary[]>([]),
    // Already filtered per viewer: no hidden tokens, foreign HP, or anything
    // standing in unrevealed fog.
    viewedScene
      ? fetchSceneTokensFor(deps.ctx.prisma, deps.ctx.cpred, viewedScene, user)
      : Promise.resolve([]),
    // The mask is the same for everyone — it describes what is visible.
    viewedScene
      ? fetchFogState(deps.ctx.prisma, viewedScene)
      : Promise.resolve<FogState | null>(null),
    // Public drawings for everyone; the GM layer only for the GM.
    viewedSceneId
      ? fetchSceneDrawings(deps.ctx.prisma, viewedSceneId, user.role === ROLE_GM)
      : Promise.resolve<DrawingView[]>([]),
    // GM layer notes never reach a player socket.
    viewedSceneId && user.role === ROLE_GM
      ? fetchSceneNotes(deps.ctx.prisma, viewedSceneId)
      : Promise.resolve<MapNoteView[]>([]),
    // Walls are GM data, full stop — a player gets `vision` below instead,
    // which is what the walls produced rather than what they are.
    viewedSceneId && user.role === ROLE_GM
      ? fetchSceneWalls(deps.ctx.prisma, viewedSceneId)
      : Promise.resolve<WallView[]>([]),
    // Cover is the one scene object everybody receives (stage 16c): a car in
    // the street is not a secret, and a client that did not have it could not
    // draw it, plan a route round it or offer it as a target. A cover the GM
    // hid (21.10.2026) is the exception, and it is cut out of a player's list.
    viewedSceneId
      ? fetchCoversFor(deps.ctx.prisma, viewedSceneId, user)
      : Promise.resolve<CoverView[]>([]),
    // Smoke rides with the covers and for the same reason (stage 16h): a client
    // that cannot draw the cloud cannot show a player why their roll was -4.
    viewedSceneId
      ? fetchSceneSmoke(deps.ctx.prisma, viewedSceneId)
      : Promise.resolve<SmokeView[]>([]),
    // Defended zones (stage 26f), already cut per viewer: a trap nobody has
    // spotted is absent from a player's list, exactly like a hidden socket.
    viewedSceneId
      ? fetchZonesFor(deps.ctx.prisma, viewedSceneId, user)
      : Promise.resolve<DefenseZoneView[]>([]),
    // Lights are GM data for the same reason walls are — the shape a lamp
    // throws is the shape of the room. Players get `vision.light` instead.
    viewedSceneId && user.role === ROLE_GM
      ? fetchSceneLights(deps.ctx.prisma, viewedSceneId)
      : Promise.resolve<LightView[]>([]),
    // Field of view of this player's own tokens; null in every other mode.
    viewedScene
      ? computeViewerVision(deps.ctx.prisma, viewedScene, user)
      : Promise.resolve<ViewerVision | null>(null),
    // GM: all campaign characters; player: only their own.
    fetchCharactersFor(deps.ctx.prisma, deps.ctx.cpred, campaign.id, user),
    // Pojazdy (etap 65a) tą samą miarą: MG wszystkie, gracz — swoich kart.
    fetchVehiclesFor(deps.ctx.prisma, campaign.id, user),
    // Auta na oglądanej scenie pościgu (65b): MG wszystkie, gracz — te w kadrze.
    viewedSceneId
      ? fetchSceneVehiclesFor(deps.ctx.prisma, viewedSceneId, user)
      : Promise.resolve([]),
    // Bot profiles carry secrets and prompts — GM only.
    fetchBotsFor(deps.ctx.prisma, campaign.id, user.role === ROLE_GM),
    // Item catalogue: files on disk plus the campaign's own entries.
    buildCompendiumSync(deps, campaign.id),
    // Initiative tracker of the viewed scene — hidden participants are
    // stripped for players, exactly like hidden tokens.
    viewedSceneId ? fetchCombatFor(deps.ctx.prisma, viewedSceneId, user) : Promise.resolve(null),
    // The party's memory of this map (stage 18c) — the same for everyone,
    // because it holds only what somebody has already seen. Na scenie bez
    // „Gracze dzielą się widokiem” (30.10) gracz dostaje własną.
    explorationMaskFor(deps.ctx.prisma, viewedScene, user),
    // How far down the catalogue this campaign may shop (stage 25c) — public,
    // because a player is meant to see what is still out of reach.
    campaignShopTier(deps.ctx.prisma, campaign.id),
    // The GM's per-entry choices (naprawa 3b) — public for the same reason.
    campaignShopTierOverrides(deps.ctx.prisma, campaign.id),
    // Net sockets of the viewed scene (stage 26b), already cut per viewer: a
    // hidden one is absent from a player's list, not flagged in it.
    viewedSceneId
      ? fetchAccessPointsFor(deps.ctx.prisma, viewedSceneId, user)
      : Promise.resolve<NetAccessPointView[]>([]),
    // Runs are campaign-wide rather than scene-wide: „a run survives a scene
    // change" was the reason 26a put the architecture on the campaign. A player
    // between sessions (44c) sits at no table, so no run either.
    socket.data.atTable === true ? fetchRunsFor(deps, campaign.id, user) : Promise.resolve([]),
    // Zegar świata (etap 37) — publiczny jak `shopTier`: data i pora dnia są
    // wspólne dla stołu, a monit rozliczenia liczy się z `settledMonth` po
    // stronie klienta, więc przeżywa przeładowanie strony.
    campaignGameTime(deps.ctx.prisma, campaign.id),
    // „Zakupy z katalogu” (etap 46a) — publiczne jak `shopTier`: gracz ma
    // wiedzieć, czemu w Kompendium nie ma „Kup”.
    campaignCatalogShopping(deps.ctx.prisma, campaign.id),
  ]);
  // Termowizja (etap 75b): sygnatury tylko dla gracza z własną figurą z nią.
  const thermal =
    viewedScene && user.role !== ROLE_GM && usesDarkness(viewedScene)
      ? await thermalViewFor(
          deps.ctx.prisma,
          viewedScene,
          user,
          await loadVisionContext(deps.ctx.prisma, viewedScene),
        )
      : null;
  rememberThermalShown(socket.id, thermal);
  // What the player's route planner walks round (stage 42a). A dynamic scene has
  // it measured from the very sight `vision` came from; anywhere else it is one
  // list for the whole table. The mode decides, not whether `vision` came: since
  // 42c a fogged or open map with a concealing fence carries one too — the figure
  // mask, with no blockers in it — and a reload left the planner with nothing.
  const blockers = !viewedScene
    ? []
    : usesDynamicVision(viewedScene)
      ? (vision?.blockers ?? [])
      : await walkBlockersFor(deps.ctx.prisma, viewedScene, user);
  // The handles go the same way (#30): per player with the vision on a dynamic
  // scene, one list for the table anywhere else.
  const openings =
    !viewedScene || user.role === ROLE_GM
      ? []
      : usesDynamicVision(viewedScene)
        ? (vision?.openings ?? [])
        : await standingOpeningsFor(deps.ctx.prisma, viewedScene);
  const scene: SceneView | null = viewedScene ? toSceneView(viewedScene) : null;
  return {
    seq: deps.seqs.current(campaignRoom(campaign.id)),
    campaign,
    presence,
    messages: history.messages,
    hasMoreHistory: history.hasMore,
    scene,
    scenes,
    tokens,
    // Trwałe cele (etap 50c) z tych figur, które ten widz właśnie dostał.
    targets: viewedScene
      ? targetsForSync(socket.id, viewedScene.id, new Set(tokens.map((token) => token.id)))
      : [],
    // Etap 83d: odliczanie tury psa po przeładowaniu strony.
    animalTurns: animalTurnsForSync(campaign.id, user),
    fog,
    drawings,
    notes,
    walls,
    covers,
    smoke,
    zones,
    lights,
    vision: vision
      ? {
          sceneId: scene?.id ?? '',
          polygons: vision.polygons,
          figurePolygons: vision.figurePolygons,
          light: vision.light,
          glows: vision.glows,
        }
      : null,
    thermal,
    openings,
    blockers,
    exploration,
    characters,
    vehicles,
    sceneVehicles,
    sceneObstacles: viewedSceneId ? await obstacleViews(deps.ctx.prisma, viewedSceneId) : [],
    // Plan rund (72f3) — tajemnica MG; gracz dostaje pustą listę.
    scenePlan:
      viewedScene && viewedScene.kind === 'chase' && user.role === ROLE_GM
        ? parseChasePlan(viewedScene.chasePlan)
        : [],
    bots,
    ai: syncedAiStatus(deps, socket, user, campaign.id),
    compendium,
    shopTier,
    shopTierOverrides,
    catalogShopping,
    accessPoints,
    netRuns,
    combat,
    gameTime,
  };
}

export async function sendStateSync(
  deps: RealtimeDeps,
  socket: Socket,
  user: SessionUser,
): Promise<void> {
  socket.emit('state:sync', await buildStateSync(deps, socket, user));
}

export const stateRequestEvent = defineEvent({
  name: 'state:request',
  handler: async ({ deps, socket, user }) => {
    await sendStateSync(deps, socket, user);
  },
});
