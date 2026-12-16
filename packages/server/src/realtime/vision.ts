import type {
  BlockerSyncBroadcast,
  CoverView,
  FigureSenses,
  FogShapeView,
  LightGlow,
  LightLevel,
  LightMask,
  LightSource,
  LightView,
  ScenePoint,
  SceneView,
  SessionUser,
  WallView,
} from '@vtt/shared';
import {
  DEVICE_SENSE_CONE_DEG,
  NIGHT_SIGHT_RANGE_M,
  ROLE_GM,
  SENSE_CONE_DEG,
  ROLE_PLAYER,
  WALL_REACH_M,
  blockingSegments,
  figureBarriers,
  buildLightMask,
  computeVisionCone,
  computeVisionPolygon,
  coverInLineOfFire,
  fireSegmentsFor,
  fogOverrideAt,
  glyphWatchConeDeg,
  isPointLit,
  isPointVisible,
  isOpening,
  isSegmentClear,
  isWallWithinReach,
  lightLevelAt,
  lightMaskCellPx,
  lightReachPx,
  metresPerPixel,
  polygonsBounds,
  sceneBoundsSegments,
  sightSegmentsFor,
  tokenCentre,
  tollingWindows,
  walkBlockerOf,
  walkOnlyWallsFor,
  wallMidpoint,
  wallSamplePoints,
  type Segment,
  type WalkBlocker,
} from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { Scene, Token } from '../generated/prisma/client.js';
import type { RealtimeDeps } from './registry.js';
import { emitExploration, recordSight } from './exploration.js';
import { fetchFogState } from './fog-io.js';
import { fetchSceneWalls } from './walls-io.js';
import { fetchSceneCovers } from './covers-io.js';
import { fetchSceneLights, lightSourceOf, toLightScene, tokenLightOf } from './lights-io.js';
import { campaignRoom, emitToCampaignUser } from './state.js';
import { loadNetDeviceSights } from './net-cameras.js';
import { loadFigureSenses } from './senses.js';

/**
 * Server-side field of view (stages 18a, 18b, 18d) — core VTT, no game system.
 *
 * This module is the reason walls and lights never leave the server. It answers
 * two questions and emits one event:
 *
 *  - **„may this viewer see that point?"** — asked by the token layer before a
 *    token goes into anybody's payload. Hiding by omission is the only kind of
 *    hiding this project accepts. On a dark scene the question grew a second
 *    half: being *in view* is no longer the same as being *visible*, because an
 *    unlit corridor hides whatever stands in it (stage 18b);
 *  - **„what does this viewer see?"** — the finished polygons plus, on a dark
 *    scene, the light levels inside them, pushed as `vision:sync`.
 *
 * The client receives the *result* of the raycast and never the geometry behind
 * it. Light levels travel as a coarse grid clipped to the viewer's own field of
 * view rather than as light polygons, because a light polygon is clipped by
 * walls and therefore *is* a floor plan — see `shared/lights.ts`.
 *
 * Stage 18d moved the blocker list from the scene onto each sight source. A
 * window is a wall to whoever stands away from it („net curtain") and glass to
 * whoever walks up, so two tokens on one scene no longer share a geometry. The
 * light kept the scene-wide list: a pane dims a beam, it never stops it.
 *
 * The GM is exempt from all of it: they see every token anyway, so they never
 * pay for a raycast or a light mask.
 */

/** Scene fields the measurement helpers need off a database row. */
export function toMeasureScene(scene: Scene): Pick<SceneView, 'grid' | 'metersPerSquare'> {
  return toLightScene(scene);
}

/** Does this scene decide visibility from walls at all? */
export function usesDynamicVision(scene: Pick<Scene, 'visibility'>): boolean {
  return scene.visibility === 'dynamic';
}

/**
 * Does this scene decide visibility from *light* as well (stage 18b)? Darkness
 * only means anything where sight comes from tokens, so it is deliberately
 * gated on the dynamic mode rather than standing on its own: „dark" on an open
 * scene would be a switch that does nothing.
 */
export function usesDarkness(scene: Pick<Scene, 'visibility' | 'dark'>): boolean {
  return usesDynamicVision(scene) && scene.dark;
}

/** Token geometry a carried light needs to follow its bearer. */
type TokenGeometry = Pick<Token, 'x' | 'y' | 'size'>;

/**
 * A light carried by one token, with what decides who it shines for.
 *
 * A hidden token is one the GM has taken off every player's map, and its lamp
 * has to disappear with it: the light mask would otherwise show a lit patch
 * creeping down the corridor and the glow layer would mark the bearer's exact
 * position — the ambush given away by the thing that was supposed to be hidden.
 * It cannot simply be dropped from the scene either, or a player whose *own*
 * token is hidden would be blinded by their own torch. So the switch is per
 * viewer: the bearer keeps their light, everybody else never hears of it.
 */
interface CarriedLight {
  source: LightSource;
  token: TokenGeometry;
  hidden: boolean;
  /** Users who control the bearer: its owner, and the owner of its character. */
  owners: Set<string>;
}

/**
 * Eyes a viewer borrows from a figure that is not theirs (20.10) — a camera,
 * a turret or a drone whose control node the netrunner holds (`net-cameras.ts`,
 * etap 70c).
 *
 * The figure sees from its centre with its own sight range, in a cone along its
 * facing (`coneDeg`; null = all round). What it shows is shown only to
 * `viewers`, and only as *sight*: it opens no door, lights nothing for the
 * others and adds nothing to the party's memory of the map — those belong to a
 * body standing there. A figure that drives (`moves`, the drone of 70c) plans
 * its own march by these eyes: the barriers it sees go to the viewer's planner.
 */
export interface BorrowedSight {
  token: Token;
  viewers: ReadonlySet<string>;
  coneDeg: number | null;
  /**
   * Noktowizja urządzenia (etap 86): do `NIGHT_SIGHT_RANGE_M` w stożku
   * `DEVICE_SENSE_CONE_DEG` wzdłuż grotu. `false` — MG ją wyłączył na karcie.
   */
  night: boolean;
  /** Figura jeździ (dron) — jej oczy prowadzą jej marsz (`visibleWalkBlockersFor`). */
  moves?: boolean;
}

/**
 * Everything the raycast needs for one scene: the walls (for door lookups), the
 * segments that currently block sight (scene border included) and — on a dark
 * scene — everything that emits light.
 */
export interface SceneVisionContext {
  walls: WallView[];
  /**
   * Cover standing on the scene (stage 16c).
   *
   * The one thing in this context that is **not** a secret: covers travel to
   * every client, so they are here for the shooting rules, not for the hiding
   * ones. Nothing in the sight calculation reads this field, and that omission
   * is the definition of cover rather than an oversight — a car that blocked a
   * line of sight would be a wall.
   */
  covers: CoverView[];
  /**
   * What blocks sight regardless of who is looking, scene border included.
   *
   * Since stage 18d this is **not** the list the raycast is given: a window
   * blocks the sight of anybody standing away from it, so each observer gets
   * their own list (`sightSegmentsFor`, computed in `visionSourceOf`). This one
   * remains the answer for everything that is not an observer — the **light**,
   * which passes through glass at a cost, and the GM's own view.
   */
  segments: Segment[];
  /** The scene's own four edges, so a per-viewer list can be built cheaply. */
  boundsSegments: Segment[];
  /**
   * How close a token has to stand to a window to see through it, in scene
   * pixels; null on a dark scene, where the pane stops nothing (stage 18d).
   */
  curtainReachPx: number | null;
  /** Arm's reach for a door, in scene pixels (stage 18d). */
  reachPx: number;
  /** Stored lights; the GM's list, and the source of `staticSources`. */
  lights: LightView[];
  /** Lamps standing on the map, switched on, in scene pixels. */
  staticSources: LightSource[];
  /** Lights carried by tokens and switched on, keyed by token id. */
  carried: Map<string, CarriedLight>;
  /**
   * The panes that dim the light passing through them (stage 18c) — **closed**
   * windows only. They are deliberately *not* in `segments`: a window stops
   * light no more than an open door does, it just costs it (`LIGHT_WINDOW_COST`).
   */
  windows: Segment[];
  /**
   * The GM's overrides painted over this scene (stage 18c), in paint order.
   * Empty on a scene the GM has not drawn on, which is the usual case.
   */
  overrides: FogShapeView[];
  /** Is light part of the answer here? */
  dark: boolean;
  /** How far a token sees with no light at all, in scene pixels. */
  darkSightPx: number;
  /** Cell edge of the light mask, in scene pixels. */
  maskCellPx: number;
  /** Figures lending their eyes to particular players (`BorrowedSight`). */
  borrowed: BorrowedSight[];
  /**
   * Noktowizja i termowizja figur tej sceny (etap 75, `senses.ts`), po id
   * figury — tylko te, które coś mają, i tylko na ciemnej scenie (na jasnej
   * oba tryby nic nie zmieniają, więc karty nie są czytane). Od etapu 86 są tu
   * także NPC-e i urządzenia: gracz ich zmysłów nie dostaje (`ownSense`),
   * patrzą nimi same figury (`tokenSightFor`).
   */
  senses: Map<string, FigureSenses>;
  /** Zasięg noktowizji w pikselach sceny; 0 bez skali. */
  nightSightPx: number;
}

export async function loadVisionContext(
  prisma: PrismaClient,
  scene: Scene,
): Promise<SceneVisionContext> {
  const walls = await fetchSceneWalls(prisma, scene.id);
  const covers = await fetchSceneCovers(prisma, scene.id);
  const fog = await fetchFogState(prisma, scene);
  const dark = usesDarkness(scene);
  // A lit scene never asks about light, so it never pays for the queries: the
  // lamp rows and the carried torches are only read where they can matter.
  const lights = dark ? await fetchSceneLights(prisma, scene.id) : [];
  const carried = dark ? await loadCarriedLights(prisma, scene) : new Map();
  const measure = toMeasureScene(scene);
  const perPixel = metresPerPixel(measure);
  // A scene with no usable scale (a hand-edited grid of zero) cannot measure
  // metres, and the safe answer there is „no limit" rather than „nothing is in
  // reach" — the latter would bolt every door on the map for reasons nobody
  // could see.
  const reachPx = perPixel > 0 ? WALL_REACH_M / perPixel : Number.POSITIVE_INFINITY;
  const boundsSegments = sceneBoundsSegments(scene);
  return {
    walls,
    covers,
    // The scene border is always part of the set: without it a ray fired
    // through an open door would run to infinity and the polygon would be
    // unbounded.
    segments: [...blockingSegments(walls), ...boundsSegments],
    boundsSegments,
    // The net curtain is deliberately off in the dark: at night a lit window is
    // more visible from a distance, not less, and there the glass already takes
    // its toll on the light coming through (stage 18c).
    curtainReachPx: dark ? null : reachPx,
    reachPx,
    // Closed panes only: an open sash has no glass left to dim a beam, so a lit
    // room throws its light into the street at full strength through it.
    windows: tollingWindows(walls),
    lights,
    staticSources: lights
      .map((light) => lightSourceOf(light, scene))
      .filter((source): source is LightSource => source !== null),
    carried,
    overrides: fog.overrides,
    dark,
    darkSightPx: perPixel > 0 ? Math.max(0, scene.darkSightM) / perPixel : 0,
    maskCellPx: lightMaskCellPx({
      gridMode: scene.gridMode === 'gridless' ? 'gridless' : 'grid',
      grid: measure.grid,
    }),
    borrowed: await loadNetDeviceSights(prisma, scene),
    senses: dark ? await loadFigureSenses(prisma, scene) : new Map(),
    nightSightPx: perPixel > 0 ? NIGHT_SIGHT_RANGE_M / perPixel : 0,
  };
}

/**
 * How lit this point is for the **rules** (29.11.2026, „mechanika noktowizji") —
 * `null` on a scene that does not do darkness.
 *
 * Not anybody's view of the point: every lamp standing on the map and every
 * light carried by a figure counts, hidden bearers included, because a torch in
 * an ambusher's hand lights the man in front of him whether the players know
 * about it or not. What does **not** count is the „po omacku" disc
 * (`darkSightSources`) — it is how a player makes out their own square, not
 * light, so a target standing next to you in a black room is still in the dark.
 */
export async function lightLevelForRules(
  prisma: PrismaClient,
  scene: Scene,
  point: ScenePoint,
): Promise<LightLevel | null> {
  if (!usesDarkness(scene)) return null;
  const walls = await fetchSceneWalls(prisma, scene.id);
  const lamps = await fetchSceneLights(prisma, scene.id);
  const carried = await loadCarriedLights(prisma, scene);
  const sources = [
    ...lamps
      .map((light) => lightSourceOf(light, scene))
      .filter((source): source is LightSource => source !== null),
    ...[...carried.values()].map((entry) => entry.source),
  ];
  return lightLevelAt(
    point,
    sources,
    [...blockingSegments(walls), ...sceneBoundsSegments(scene)],
    tollingWindows(walls),
  );
}

/** Torches, lamps and flares carried by tokens on this scene, switched on. */
async function loadCarriedLights(
  prisma: PrismaClient,
  scene: Scene,
): Promise<Map<string, CarriedLight>> {
  const tokens = await prisma.token.findMany({
    where: { sceneId: scene.id },
    include: { character: { select: { ownerId: true } } },
  });
  const carried = new Map<string, CarriedLight>();
  const measure = toMeasureScene(scene);
  for (const token of tokens) {
    const light = tokenLightOf(token);
    if (!light || !light.on) continue;
    const source = lightSourceAt(tokenCentre(token, measure), light, scene);
    if (!source) continue;
    const owners = new Set<string>();
    if (token.ownerId) owners.add(token.ownerId);
    if (token.character?.ownerId) owners.add(token.character.ownerId);
    carried.set(token.id, {
      source,
      token: { x: token.x, y: token.y, size: token.size },
      hidden: token.hidden,
      owners,
    });
  }
  return carried;
}

/** A carried light placed at a point; null when it reaches nowhere. */
function lightSourceAt(
  origin: ScenePoint,
  light: { brightM: number; dimM: number; color: string; flicker: boolean },
  scene: Scene,
): LightSource | null {
  const perPixel = metresPerPixel(toMeasureScene(scene));
  if (perPixel <= 0) return null;
  const brightPx = light.brightM / perPixel;
  const dimPx = Math.max(brightPx, light.dimM / perPixel);
  if (dimPx <= 0) return null;
  return { origin, brightPx, dimPx, color: light.color, flicker: light.flicker };
}

/**
 * Everything emitting light for one viewer right now.
 *
 * `viewerId` is who is asking, and it is a required argument on purpose: a
 * carried light belonging to a hidden token only exists for whoever controls it
 * (see `CarriedLight`), and a call site that forgot to say who it was building
 * the world for would leak that token's position. `null` means „nobody" and
 * drops every hidden bearer's light — the safe answer, and the right one for
 * the GM, who is never filtered by any of this in the first place.
 *
 * `liveOverride` moves one token's torch to where the pointer is, so the light
 * travels with the token during a drag instead of snapping into place when the
 * mover lets go.
 */
export function lightSourcesOf(
  scene: Scene,
  context: SceneVisionContext,
  viewerId: string | null,
  liveOverride?: { tokenId: string; x: number; y: number },
): LightSource[] {
  const sources = [...context.staticSources];
  const measure = toMeasureScene(scene);
  for (const [tokenId, entry] of context.carried) {
    if (entry.hidden && !(viewerId !== null && entry.owners.has(viewerId))) continue;
    if (liveOverride && liveOverride.tokenId === tokenId) {
      const moved = tokenCentre({ ...entry.token, x: liveOverride.x, y: liveOverride.y }, measure);
      sources.push({ ...entry.source, origin: moved });
      continue;
    }
    sources.push(entry.source);
  }
  return sources;
}

/**
 * Tokens that give this user sight on this scene: the ones they own, plus the
 * ones bound to a character they own.
 *
 * Hidden tokens count. A player who was given a hidden token can still see with
 * it — hiding is about what *others* may see, and the alternative would blind a
 * player for a reason they cannot observe.
 *
 * Od etapu 45 także „oczy drużyny" (Observer z Foundry): figury graczy, chyba
 * że MG to wyłączył, i te, którym MG to włączył. Ukryta figura nie patrzy
 * niczyimi oczami poza własnymi. Warunek w zapytaniu jest kopią
 * `tokenSharesVision` — `party-move.test.ts` pilnuje, że mówią to samo.
 * Od 30.10 figury graczy patrzą za drużynę tylko na scenie z `partySight`.
 */
async function fetchVisionTokens(
  prisma: PrismaClient,
  scene: Pick<Scene, 'id' | 'partySight'>,
  userId: string,
): Promise<(Token & { character: { ownerId: string | null } | null })[]> {
  return prisma.token.findMany({
    include: { character: { select: { ownerId: true } } },
    where: {
      sceneId: scene.id,
      OR: [
        { ownerId: userId },
        { character: { ownerId: userId } },
        // Etap 79d2 (B6): postać, którą MG odebrał przy cyberpsychozie — gracz
        // dalej patrzy jej oczami, choć figurą steruje MG.
        { character: { heldOwnerId: userId } },
        { hidden: false, sharedVision: true },
        ...(scene.partySight
          ? [
              {
                hidden: false,
                sharedVision: null,
                OR: [
                  { ownerId: { not: null } },
                  { character: { ownerId: { not: null } } },
                  { character: { heldOwnerId: { not: null } } },
                ],
              },
            ]
          : []),
      ],
    },
  });
}

/**
 * One thing that sees: where from, how far, and — since stage 18d — what stops
 * it.
 *
 * The blockers belong to the source rather than to the scene because of the net
 * curtain: a window is a wall to whoever stands away from it and nothing at all
 * to whoever stands at it, so two tokens on the same scene genuinely have
 * different geometry. Everything that answers „what can this viewer see?" reads
 * the list from here — the polygon, and the door glyphs with it.
 */
interface SightSource {
  origin: ScenePoint;
  radiusPx: number | null;
  /** Blockers for this observer alone, scene border included. */
  segments: Segment[];
}

/** Turns one token into the origin, radius and blockers its sight is cast from. */
function visionSourceOf(
  token: Pick<Token, 'x' | 'y' | 'size' | 'visionRange'>,
  scene: Scene,
  context: SceneVisionContext,
): SightSource {
  const measure = toMeasureScene(scene);
  // Sight is measured from the token's centre — the same point the ruler and
  // the range bands use, so „where a token is" means one thing across the VTT.
  const origin = tokenCentre(token, measure);
  const segments = sightBlockersFor(context, origin);
  if (token.visionRange === null) return { origin, radiusPx: null, segments };
  const perPixel = metresPerPixel(measure);
  if (perPixel <= 0) return { origin, radiusPx: null, segments };
  return { origin, radiusPx: token.visionRange / perPixel, segments };
}

/**
 * The blockers one observer is subject to. Returns the scene-wide list itself —
 * not a copy — whenever the curtain rule cannot change the answer, which is the
 * common case: a dark scene, or a scene with no windows in it at all.
 */
function sightBlockersFor(context: SceneVisionContext, origin: ScenePoint): Segment[] {
  if (context.curtainReachPx === null || context.windows.length === 0) return context.segments;
  return [
    ...sightSegmentsFor(context.walls, origin, { curtainReachPx: context.curtainReachPx }),
    ...context.boundsSegments,
  ];
}

/**
 * The lighting one viewer's world is subject to — the sources plus the blockers
 * that shape them. Null on a scene that is not dark, where „in view" is the
 * whole of „visible".
 */
export interface ViewerLighting {
  sources: LightSource[];
  segments: Segment[];
  /** Panes the light gets through, at the cost of half its reach each. */
  windows: Segment[];
}

/**
 * What a viewer makes out with no light at all: a small disc around each of
 * their own tokens, blocked by the same walls.
 *
 * Deliberately *per viewer* rather than a property of the token. Modelling it as
 * a real light would mean a token in a pitch-black room glows for everyone and
 * darkness stops hiding anybody — the point of the setting is that you always
 * see your own square, not that everyone sees you in it.
 */
function darkSightSources(sources: readonly SightSource[], darkSightPx: number): LightSource[] {
  if (darkSightPx <= 0) return [];
  return sources.map((source) => ({
    origin: source.origin,
    // Dim, not bright: your own square in the dark should read as „made out",
    // and a token standing next to you in it is someone you would bump into.
    brightPx: 0,
    dimPx: source.radiusPx === null ? darkSightPx : Math.min(darkSightPx, source.radiusPx),
    color: '#ffffff',
    flicker: false,
    // Nie światło: cel w tym kręgu dalej stoi „w ciemności” (`LightMask.felt`).
    felt: true,
  }));
}

/**
 * Czy widz sam prowadzi tę figurę i czy ma ona ten zmysł (etap 75) — figura
 * kolegi z `partySight` zmysłów nie pożycza (decyzja MG 3 z 29.11).
 */
function ownSense(
  token: Pick<Token, 'id' | 'ownerId'> & { character: { ownerId: string | null } | null },
  context: SceneVisionContext,
  userId: string,
  sense: keyof FigureSenses,
): boolean {
  if (context.senses.get(token.id)?.[sense] !== true) return false;
  return token.ownerId === userId || token.character?.ownerId === userId;
}

/**
 * Noktowizja (etap 75): półmrok do 20 m — nie dalej niż własny wzrok figury —
 * w stożku `SENSE_CONE_DEG` wzdłuż grotu figur (01.12), które widz **sam
 * prowadzi** i które ją mają.
 *
 * Jak krąg „po omacku”: źródło dla jednego widza, a nie światło. Nikogo nie
 * oświetla, nie zdradza figury i nie wchodzi do `lightLevelForRules` (rzut
 * liczy prawdziwe światło). Figura kolegi, przez którą widz patrzy przy
 * „Gracze dzielą się widokiem” (`partySight`), noktowizji mu nie pożycza —
 * decyzja MG 3 z 29.11: obraz ma wyłącznie gracz, który prowadzi figurę.
 */
function nightSightSources(
  tokens: readonly (Pick<Token, 'id' | 'ownerId' | 'facing'> & {
    character: { ownerId: string | null } | null;
  })[],
  sources: readonly SightSource[],
  context: SceneVisionContext,
  userId: string,
): LightSource[] {
  if (context.senses.size === 0 || context.nightSightPx <= 0) return [];
  const found: LightSource[] = [];
  tokens.forEach((token, index) => {
    const source = sources[index];
    if (!source || !ownSense(token, context, userId, 'night')) return;
    const coneDeg = context.senses.get(token.id)?.coneDeg ?? SENSE_CONE_DEG;
    found.push({ ...nightSourceOf(source, context, token.facing ?? 0, coneDeg), night: true });
  });
  return found;
}

/**
 * Źródło półmroku jednej noktowizji: do `NIGHT_SIGHT_RANGE_M`, nie dalej niż
 * wzrok figury, w stożku wzdłuż grotu, a nie dookoła (01.12) — patrzy się
 * przed siebie.
 */
function nightSourceOf(
  source: SightSource,
  context: SceneVisionContext,
  facingDeg: number,
  coneDeg: number,
): LightSource {
  return {
    origin: source.origin,
    brightPx: 0,
    dimPx:
      source.radiusPx === null
        ? context.nightSightPx
        : Math.min(context.nightSightPx, source.radiusPx),
    color: '#ffffff',
    flicker: false,
    cone: { facingDeg, spreadDeg: coneDeg },
  };
}

/**
 * The polygons one player sees on this scene. Empty means „sees nothing" —
 * which is exactly what a player with no token on the scene gets, and is a
 * deliberate answer rather than a missing one.
 *
 * `liveOverride` lets a drag in flight be reflected before it is persisted: the
 * token being dragged is cast from where the pointer is, not from the position
 * still in the database.
 */
export async function visionPolygonsFor(
  prisma: PrismaClient,
  scene: Scene,
  userId: string,
  context: SceneVisionContext,
  liveOverride?: { tokenId: string; x: number; y: number },
): Promise<ScenePoint[][]> {
  return (await viewerSightFor(prisma, scene, userId, context, liveOverride)).polygons;
}

/** What one viewer's own tokens see, and what light they see it by. */
export interface ViewerSight {
  figurePolygons?: ScenePoint[][] | null;
  /**
   * One polygon per entry of `sources`, in that order, followed by the
   * borrowed ones (`borrowedCount` of them) — code that pairs a polygon with
   * its source by index reads only the first part.
   */
  polygons: ScenePoint[][];
  /** How many polygons at the end of `polygons` are borrowed eyes. */
  borrowedCount: number;
  lighting: ViewerLighting | null;
  /**
   * `lighting` without what the borrowed eyes add (a taken camera sees in the
   * dark, 07.11) — for everything the viewer's *own* figures do: doors, the
   * walk planner, the player's own memory of the map (z noktowizją, etap 75).
   * Same object when nothing was borrowed.
   */
  ownLighting: ViewerLighting | null;
  /**
   * `ownLighting` bez noktowizji (etap 75) — to, co idzie do **pamięci
   * drużyny**: kratki odsłonięte noktowizją zna tylko ten, kto patrzył
   * (decyzja MG 3). Ten sam obiekt, gdy widz noktowizji nie ma.
   */
  partyLighting: ViewerLighting | null;
  /** The sight sources themselves — the door test and the glow list need them. */
  sources: SightSource[];
  /**
   * Borrowed eyes in the order of their polygons at the end of `polygons`
   * (70c). Only the ones that drive (`moves`) are read — by the route planner's
   * barrier list, because a drone plans its march by what it sees itself.
   */
  borrowedEyes?: { source: SightSource; moves: boolean }[];
  /**
   * Pole widzenia termowizji (etap 75b): stożki `SENSE_CONE_DEG` wzdłuż grotu
   * (01.12) tych figur widza, które **sam prowadzi** i które mają
   * termowizję — zasięg dzienny, ściany
   * zatrzymują, szyba nie (na ciemnej scenie firanka jest wyłączona). Puste
   * na jasnej scenie i u widza bez termowizji.
   */
  thermalPolygons?: ScenePoint[][];
}

/**
 * The whole sight of one viewer in one pass: polygons, and on a dark scene the
 * lighting those polygons are read by.
 *
 * One function rather than two because the two answers share the expensive
 * inputs — the same wall list, the same token query, the same origins — and
 * because every caller that needs one of them needs the other in the next line.
 */
export async function viewerSightFor(
  prisma: PrismaClient,
  scene: Scene,
  userId: string,
  context: SceneVisionContext,
  liveOverride?: { tokenId: string; x: number; y: number },
  /** `borrowed: false` — the body's eyes alone (who *noticed* a foe, stage 56). */
  options: { borrowed?: boolean } = {},
): Promise<ViewerSight> {
  const tokens = await fetchVisionTokens(prisma, scene, userId);
  const sources = tokens.map((token) => {
    const positioned =
      liveOverride && liveOverride.tokenId === token.id
        ? { ...token, x: liveOverride.x, y: liveOverride.y }
        : token;
    return visionSourceOf(positioned, scene, context);
  });
  const borrowed =
    options.borrowed === false ? [] : borrowedEyesOf(scene, context, userId, liveOverride);
  const polygons = [
    ...sources.map((source) =>
      // Each source's own blockers, not the scene's: the windows this one is close
      // enough to look through are open for it and shut for the others.
      computeVisionPolygon(source.origin, source.segments, source.radiusPx),
    ),
    ...borrowed.map((eye) =>
      computeVisionCone(
        eye.source.origin,
        eye.source.segments,
        eye.source.radiusPx,
        eye.facing,
        eye.coneDeg,
      ),
    ),
  ];
  const partyLighting: ViewerLighting | null = context.dark
    ? {
        sources: [
          ...lightSourcesOf(scene, context, userId, liveOverride),
          ...darkSightSources(sources, context.darkSightPx),
        ],
        segments: context.segments,
        windows: context.windows,
      }
    : null;
  const nightSight = partyLighting ? nightSightSources(tokens, sources, context, userId) : [];
  const ownLighting: ViewerLighting | null =
    partyLighting && nightSight.length > 0
      ? { ...partyLighting, sources: [...partyLighting.sources, ...nightSight] }
      : partyLighting;
  const eyesInTheDark = borrowedDarkSightSources(borrowed, context);
  const lighting: ViewerLighting | null =
    ownLighting && eyesInTheDark.length > 0
      ? { ...ownLighting, sources: [...ownLighting.sources, ...eyesInTheDark] }
      : ownLighting;
  const figurePolygons = figurePolygonsOf(scene, context, sources, borrowed);
  // Termowizja patrzy w stożku wzdłuż grotu figury, nie dookoła (01.12).
  const thermalPolygons = partyLighting
    ? tokens.flatMap((token, index) => {
        const source = sources[index];
        if (!source || !ownSense(token, context, userId, 'thermal')) return [];
        return [
          computeVisionCone(
            source.origin,
            source.segments,
            source.radiusPx,
            token.facing ?? 0,
            context.senses.get(token.id)?.coneDeg ?? SENSE_CONE_DEG,
          ),
        ];
      })
    : [];
  return {
    polygons,
    borrowedCount: borrowed.length,
    lighting,
    ownLighting,
    partyLighting,
    sources,
    figurePolygons,
    borrowedEyes: borrowed.map((eye) => ({ source: eye.source, moves: eye.moves })),
    thermalPolygons,
  };
}

/**
 * A taken device sees in the dark (decision of the GM, 07.11 — in „Fabryka
 * dronów” every camera stared into black): a dim light given to this viewer
 * alone, like `darkSightSources`. Nobody else hears of it, so the camera does
 * not light the hall for anyone, and it stays out of `ownLighting`, so it opens
 * no door and draws no memory.
 *
 * Od etapu 86 (decyzja MG z 13.12) każde urządzenie — kamera, wieżyczka, dron
 * — ma tę samą noktowizję co wrogie: `NIGHT_SIGHT_RANGE_M` w stożku
 * `DEVICE_SENSE_CONE_DEG`. Oświetlone miejsca widzi dalej tak daleko jak dotąd.
 */
function borrowedDarkSightSources(
  borrowed: readonly BorrowedEye[],
  context: SceneVisionContext,
): LightSource[] {
  if (context.nightSightPx <= 0) return [];
  return borrowed
    .filter((eye) => eye.night)
    .map((eye) => ({
      ...nightSourceOf(eye.source, context, eye.facing, DEVICE_SENSE_CONE_DEG),
      felt: true as const,
    }));
}

/** A borrowed eye placed for the raycast: where from, which way, how wide. */
interface BorrowedEye {
  source: SightSource;
  facing: number;
  coneDeg: number;
  /** Noktowizja urządzenia działa (etap 86). */
  night: boolean;
  /** Figura jeździ — jej oczy planują jej marsz (70c). */
  moves: boolean;
}

function borrowedEyesOf(
  scene: Scene,
  context: SceneVisionContext,
  userId: string,
  liveOverride?: { tokenId: string; x: number; y: number },
): BorrowedEye[] {
  return context.borrowed
    .filter((entry) => entry.viewers.has(userId))
    .map((entry) => {
      const token =
        liveOverride && liveOverride.tokenId === entry.token.id
          ? { ...entry.token, x: liveOverride.x, y: liveOverride.y }
          : entry.token;
      return {
        source: visionSourceOf(token, scene, context),
        // A camera nobody ever turned looks north, like the map's facing knob.
        facing: token.facing ?? 0,
        coneDeg: entry.coneDeg ?? 360,
        night: entry.night,
        moves: entry.moves === true,
      };
    });
}

/** The viewer's own polygons — without the borrowed eyes at the end. */
export function ownPolygonsOf(
  sight: Pick<ViewerSight, 'polygons' | 'borrowedCount'>,
): ScenePoint[][] {
  return sight.borrowedCount > 0
    ? sight.polygons.slice(0, sight.polygons.length - sight.borrowedCount)
    : sight.polygons;
}

/** Same polygons feed payload filtering and the translucent map cover. */
function figurePolygonsOf(
  scene: Scene,
  context: SceneVisionContext,
  sources: SightSource[],
  borrowed: readonly Pick<BorrowedEye, 'source' | 'facing' | 'coneDeg'>[] = [],
): ScenePoint[][] | null {
  const barriers = figureBarriers(context.walls);
  const dynamic = usesDynamicVision(scene);
  if (barriers.length === 0 || (!dynamic && sources.length === 0 && borrowed.length === 0))
    return null;
  return [
    ...sources.map((source) =>
      computeVisionPolygon(
        source.origin,
        [...(dynamic ? source.segments : context.boundsSegments), ...barriers],
        dynamic ? source.radiusPx : null,
      ),
    ),
    ...borrowed.map((eye) =>
      computeVisionCone(
        eye.source.origin,
        [...(dynamic ? eye.source.segments : context.boundsSegments), ...barriers],
        dynamic ? eye.source.radiusPx : null,
        eye.facing,
        eye.coneDeg,
      ),
    ),
  ];
}

/**
 * The sight of **one figure** (stage 20b), rather than of one player.
 *
 * Everything above this line answers „what may this account be shown", which is
 * the right question for a screen and the wrong one for a fight: a player sees
 * with all their tokens at once, and the GM sees everything. A bot deciding who
 * to shoot needs neither — it needs what the figure it is holding can make out
 * from where it is standing, walls, darkness and the GM's brush included.
 *
 * Without this the bot would inherit the GM account it acts with (stage 11) and
 * shoot people through walls in the dark. Which is exactly the gap the scope of
 * this stage names: „widoczność liczona per token, nie per gracz".
 *
 * Synchronous on purpose — the expensive part is the context, and the caller
 * loads that once for the whole turn rather than once per question.
 *
 * Od etapu 86 figura patrzy też swoją optyką (`context.senses`): noktowizja
 * dokłada półmrok w stożku wzdłuż grotu do `lighting`, termowizja — stożki
 * `thermalPolygons`, w których widać ciepłe figury (`figureObserves`). Wzrok
 * **bez** optyki zostaje w `partyLighting`, żeby dało się zapytać, czy figurę
 * widać tylko dzięki niej. Kamera patrzy stożkiem także w świetle.
 */
export function tokenSightFor(
  scene: Scene,
  token: Pick<Token, 'id' | 'x' | 'y' | 'size' | 'visionRange' | 'ownerId' | 'facing' | 'glyph'>,
  context: SceneVisionContext,
): ViewerSight {
  const source = visionSourceOf(token, scene, context);
  const facing = token.facing ?? 0;
  const watchConeDeg = glyphWatchConeDeg(token.glyph) ?? 360;
  const polygons = [
    computeVisionCone(source.origin, source.segments, source.radiusPx, facing, watchConeDeg),
  ];
  const plain: ViewerLighting | null = context.dark
    ? {
        // Whoever holds the figure also holds its torch: a hidden bearer's light
        // exists for its controller and for nobody else, and an NPC token with
        // no owner passes `null`, which is the safe answer.
        sources: [
          ...lightSourcesOf(scene, context, token.ownerId),
          ...darkSightSources([source], context.darkSightPx),
        ],
        segments: context.segments,
        windows: context.windows,
      }
    : null;
  const senses = plain ? context.senses.get(token.id) : undefined;
  const senseConeDeg = senses?.coneDeg ?? SENSE_CONE_DEG;
  const lighting: ViewerLighting | null =
    plain && senses?.night && context.nightSightPx > 0
      ? {
          ...plain,
          sources: [...plain.sources, nightSourceOf(source, context, facing, senseConeDeg)],
        }
      : plain;
  return {
    polygons,
    borrowedCount: 0,
    lighting,
    ownLighting: lighting,
    partyLighting: plain,
    sources: [source],
    figurePolygons: figurePolygonsOf(
      scene,
      context,
      [],
      [{ source, facing, coneDeg: watchConeDeg }],
    ),
    thermalPolygons: senses?.thermal
      ? [computeVisionCone(source.origin, source.segments, source.radiusPx, facing, senseConeDeg)]
      : [],
  };
}

/**
 * Czy figura z tym wzrokiem (`tokenSightFor`) widzi punkt, w którym stoi inna
 * figura (etap 86): własnymi oczami i noktowizją albo — gdy ta jest ciepła
 * (`warm`) — termowizją. Pędzel MG i zasłony figur obowiązują termowizję tak
 * samo jak u gracza (`thermalViewFor`).
 */
export function figureObserves(
  sight: ViewerSight,
  point: ScenePoint,
  overrides: readonly FogShapeView[],
  warm: boolean,
): boolean {
  if (isPointObservable(point, sight.polygons, sight.lighting, overrides, sight.figurePolygons)) {
    return true;
  }
  const thermal = sight.thermalPolygons ?? [];
  if (!warm || thermal.length === 0 || !isPointVisible(point, thermal)) return false;
  if (sight.figurePolygons && !isPointVisible(point, sight.figurePolygons)) return false;
  return overrides.length === 0 || fogOverrideAt(point, overrides) !== 'hide';
}

/**
 * Can this viewer see that point right now?
 *
 * The single definition of visible in the project, and the reason it lives here
 * rather than being spelled out at each call site: on a lit scene it is „inside
 * the polygon", and on a dark one it also has to be „and something is shining on
 * it". A token that satisfies the first and not the second is standing in the
 * dark, and a player must not be told it exists.
 *
 * The GM's brush (stage 18c) speaks before either of them and settles it both
 * ways. That is the whole point of an override — a GM who painted an area black
 * did so knowing where the walls are — and it has to be answered here rather
 * than in the renderer, or „hidden" would mean a black rectangle with the token
 * list still describing what stands behind it.
 */
export function isPointObservable(
  point: ScenePoint,
  polygons: readonly (readonly ScenePoint[])[],
  lighting: ViewerLighting | null,
  overrides: readonly FogShapeView[],
  figurePolygons?: readonly (readonly ScenePoint[])[] | null,
): boolean {
  if (figurePolygons && !isPointVisible(point, figurePolygons)) return false;
  if (overrides.length > 0) {
    const override = fogOverrideAt(point, overrides);
    if (override === 'hide') return false;
    if (override === 'reveal') return true;
  }
  if (!isPointVisible(point, polygons)) return false;
  if (!lighting) return true;
  return isPointLit(point, lighting.sources, lighting.segments, lighting.windows);
}

/**
 * Openings — doors and windows — this player may operate *and* can currently
 * see.
 *
 * The one crack in „walls never reach a player", and a deliberate one: a door
 * nobody can see is a door nobody can open. The GM decides which openings are the
 * players' to work by flagging them, and even those only travel once they are
 * in line of sight — so a marked door deep in an unexplored building still
 * gives nothing away.
 *
 * A **closed window** is on this list whenever it is in view, even though it is
 * the thing blocking that view: the pane is what the character is looking at, and
 * from the street a lit window is the most conspicuous object on the wall. It is
 * removed from the blockers before its own line of sight is tested, exactly as a
 * closed door is, so it cannot hide itself.
 *
 * On a dark scene the light has a say too (corrected in stage 18c). Stage 18a
 * exempted doors from darkness on the grounds that a door you have walked up to
 * is not a secret — which is true, and stays true, because „walked up to" is
 * inside the „po omacku" disc and that disc is a light source like any other.
 * What the exemption also did, and should not have, was hand a player the glyph
 * of a door across a pitch-black map: the door marker is drawn above the
 * darkness cover, so it read as a handle floating in the black. Anything a lamp
 * or a torch does not reach is now left out, the same as a token would be.
 *
 * Since stage 18d the line of sight is tested against each source's **own**
 * blockers, so a door seen only through a window across the street is no longer
 * on the list — the same net curtain the polygon obeys. Distance, on the other
 * hand, is *not* a condition here: a door out of arm's reach is still a door
 * you can see, and the click is what tells you it is too far away.
 */
export function visibleOpeningsFor(
  context: SceneVisionContext,
  sources: readonly SightSource[],
  lighting: ViewerLighting | null,
): WallView[] {
  const openings = context.walls.filter((wall) => isOpening(wall) && wall.playerToggle);
  if (openings.length === 0 || sources.length === 0) return [];
  const visible = openings.filter((door) => {
    const midpoint = wallMidpoint(door);
    // The GM's brush outranks the geometry here as it does everywhere else: a
    // door under a „hide" stroke is a door the players are not being shown.
    if (context.overrides.length > 0) {
      const override = fogOverrideAt(midpoint, context.overrides);
      if (override === 'hide') return false;
    }
    if (lighting && !isPointLit(midpoint, lighting.sources, lighting.segments, lighting.windows)) {
      return false;
    }
    return sources.some((source) => {
      if (source.radiusPx !== null) {
        const distance = Math.hypot(midpoint.x - source.origin.x, midpoint.y - source.origin.y);
        if (distance > source.radiusPx) return false;
      }
      // The door being tested is removed from this source's blockers: a closed
      // door must not hide itself.
      const others = source.segments.filter(
        (segment) =>
          !(
            segment.x1 === door.x1 &&
            segment.y1 === door.y1 &&
            segment.x2 === door.x2 &&
            segment.y2 === door.y2
          ),
      );
      return isSegmentClear(source.origin, midpoint, others);
    });
  });
  return visible.map(playerOpeningView);
}

/**
 * One opening as a player is told about it.
 *
 * Whether the bolt is thrown is the one thing about an opening a player learns
 * by pulling the handle rather than by looking, so it never leaves the server.
 * Scrubbed here — the single function both opening lists go through (this
 * module's for a dynamic scene, `standingOpeningsFor` for any other) — rather
 * than at each emit site, where the next one added would forget. A gate's
 * armour goes the same way (stage 42b): what the mesh takes off a round is the
 * GM's number, not something seen through it, and so is how the bolt is picked
 * (stage 58c).
 */
export function playerOpeningView(door: WallView): WallView {
  // „Sterowane z Sieci” (70d) to plan MG — tak jak zamek, zostaje na serwerze.
  const { netControlled: _plan, ...seen } = door;
  return {
    ...seen,
    locked: false,
    lockRule: null,
    armor: 0,
    hidesFigures: false,
    concealPenalty: 0,
  };
}

/**
 * What this viewer's route planner must walk round although they can see past it
 * (stage 42a) — barriers, shut gates, and the closed windows a source stands close
 * enough to look through.
 *
 * Only what is in sight, for the reason the doors are (18a): a fence deep in an
 * unexplored block is still a floor plan. „In sight" is asked of points along the
 * segment, per source and against that source's own polygon, so a pane seen
 * through by the token at the glass is not credited to the token across the
 * street — the same bookkeeping the curtain itself does.
 */
export function visibleWalkBlockersFor(
  context: SceneVisionContext,
  sight: ViewerSight,
): WalkBlocker[] {
  if (context.walls.length === 0) return [];
  // Half a metre between samples: a glimpse of a fence through a doorway counts,
  // and a forty-metre one still costs no more than a few dozen tests.
  const spacing = context.reachPx / (WALL_REACH_M * 2);
  const seen = new Set<number>();
  const found: WalkBlocker[] = [];
  const collect = (
    source: SightSource,
    polygon: ScenePoint[] | undefined,
    lighting: ViewerLighting | null,
  ) => {
    if (!polygon) return;
    const candidates = walkOnlyWallsFor(context.walls, source.origin, {
      curtainReachPx: context.curtainReachPx,
    });
    for (const wall of candidates) {
      if (seen.has(wall.id)) continue;
      const inSight = wallSamplePoints(wall, spacing).some((point) =>
        isPointObservable(point, [polygon], lighting, context.overrides),
      );
      if (!inSight) continue;
      seen.add(wall.id);
      found.push(walkBlockerOf(wall));
    }
  };
  sight.sources.forEach((source, index) =>
    collect(source, sight.polygons[index], sight.ownLighting),
  );
  // Etap 70c: przejęty dron planuje swój marsz własnymi oczami — barierę, którą
  // widzi tylko on, planer też musi obejść (kamera i wieżyczka nie jeżdżą).
  (sight.borrowedEyes ?? []).forEach((eye, index) => {
    if (!eye.moves) return;
    collect(eye.source, sight.polygons[sight.sources.length + index], sight.lighting);
  });
  return found;
}

/**
 * Can a shot fired from `from` reach `to` (stage 16b)?
 *
 * The map's answer to „is there a wall in the way", and the reason the check
 * lives on the server rather than in the attack preview: the geometry never
 * leaves this process (18a), so a client genuinely cannot know. The refusal it
 * produces is the only thing the player is told.
 *
 * Note what is **not** asked here: whether the shooter can see the target at
 * all. Hidden tokens and unrevealed fog are already refused a step earlier
 * (stage 17), and darkness is deliberately left to the GM — a field of view per
 * token, rather than per viewer, is a bigger change than this stage wanted (see
 * POMYSLY). This function answers geometry, nothing else.
 *
 * `fireSegmentsFor` is the shooter's own blocker list, which is what makes the
 * window case come out right without a rule of its own — see `shared/walls.ts`.
 */
export function hasLineOfFire(
  context: SceneVisionContext,
  from: ScenePoint,
  to: ScenePoint,
): boolean {
  const segments = fireSegmentsFor(context.walls, from, {
    curtainReachPx: context.curtainReachPx,
  });
  return isSegmentClear(from, to, segments);
}

/**
 * Which cover stands between two points (stage 16c), or null.
 *
 * Deliberately a **separate** question from `hasLineOfFire`, even though both
 * ask what stops a round. A wall's refusal can only say „coś stoi na drodze",
 * because the geometry never leaves the server; a cover's refusal names the car
 * and puts a button under it, because the client already has the car. Two
 * different answers to give, so two functions rather than one boolean that
 * throws the useful half away.
 *
 * The reach exemption („you may fire over the bonnet you are leaning on") is
 * measured with the same `reachPx` that decides whether a hand can work a door.
 */
export function coverBetween(
  context: SceneVisionContext,
  from: ScenePoint,
  to: ScenePoint,
): CoverView | null {
  if (context.covers.length === 0) return null;
  return coverInLineOfFire(context.covers, from, to, context.reachPx);
}

/**
 * Everything that stops a round: walls, shut doors *and* cover.
 *
 * The question suppressive fire asks of each of its targets — there the volley
 * either reaches somebody or it does not, and a car in the way is as good an
 * answer as a wall. The single-target path keeps the two apart, because it has
 * a card to write.
 */
export function hasClearShot(
  context: SceneVisionContext,
  from: ScenePoint,
  to: ScenePoint,
): boolean {
  const segments = fireSegmentsFor(context.walls, from, {
    curtainReachPx: context.curtainReachPx,
    covers: context.covers,
    coverReachPx: context.reachPx,
  });
  return isSegmentClear(from, to, segments);
}

/**
 * Is this wall within arm's reach of any of the viewer's own tokens (stage 18d)?
 *
 * The condition that turns a door from a switch on a board into an object in the
 * room. Measured from a token's centre to the nearest point of the segment, so a
 * wide double door is reachable from anywhere along it.
 *
 * Deliberately **not** part of `isPointObservable`: reach decides what a hand can
 * do, not what an eye can see, and a door across the room stays perfectly
 * visible while it stays shut to you.
 */
export function isWallInReach(
  context: SceneVisionContext,
  sources: readonly SightSource[],
  wall: Segment,
): boolean {
  return isWallWithinReach(
    wall,
    sources.map((source) => source.origin),
    context.reachPx,
  );
}

/**
 * The lamps a viewer can actually see, for the coloured layer over the map.
 *
 * A lamp in line of sight is a lamp the character is looking at, so its
 * position, reach and colour are not a secret — and that is all this carries.
 * The walls that shape its light stay behind; whatever the glow spills past a
 * corner is trimmed by the darkness cover drawn over it.
 */
export function visibleGlowsFor(
  lightSources: readonly LightSource[],
  sight: readonly SightSource[],
): LightGlow[] {
  if (sight.length === 0) return [];
  const glows: LightGlow[] = [];
  for (const light of lightSources) {
    const reach = lightReachPx(light);
    if (reach <= 0) continue;
    const seen = sight.some((viewer) => {
      const distance = Math.hypot(
        light.origin.x - viewer.origin.x,
        light.origin.y - viewer.origin.y,
      );
      // Beyond your own sight limit you cannot see the lamp itself — but its
      // light may still reach you, and the mask says so on its own.
      if (viewer.radiusPx !== null && distance > viewer.radiusPx) return false;
      // The viewer's own blockers, like everywhere else. Glows exist only on a
      // dark scene, where the curtain rule is off, so today this is the same
      // list for everyone — it stays per source so that a later change to the
      // rule cannot leave this one function looking through walls.
      return isSegmentClear(viewer.origin, light.origin, viewer.segments);
    });
    if (!seen) continue;
    glows.push({
      x: light.origin.x,
      y: light.origin.y,
      brightPx: light.brightPx,
      dimPx: light.dimPx,
      color: light.color,
      flicker: light.flicker,
    });
  }
  return glows;
}

/** What one player's socket needs after any change to what they can see. */
export interface ViewerVision {
  figurePolygons?: ScenePoint[][] | null;
  polygons: ScenePoint[][];
  /** Doors and windows this viewer may work — see `visibleOpeningsFor`. */
  openings: WallView[];
  /** What their route planner walks round (stage 42a) — `visibleWalkBlockersFor`. */
  blockers: WalkBlocker[];
  /** Light levels inside the polygons; null on a scene that is not dark. */
  light: LightMask | null;
  glows: LightGlow[];
  /** What goes into the party's memory — the body's eyes, never a camera's. */
  memory: ViewerMemory;
}

/**
 * Co wzrok widza dopisuje do pamięci mapy (`recordSight`). `mask` idzie do
 * pamięci drużyny; `personalMask` — gdy jest — do własnej pamięci gracza
 * zamiast niej: to ta sama maska z kratkami noktowizji (etap 75), których
 * drużyna nie dostaje.
 */
export interface ViewerMemory {
  polygons: ScenePoint[][];
  mask: LightMask | null;
  personalMask?: LightMask | null;
}

/** A carried lamp's glow marks its bearer; a static lamp belongs to the map. */
function viewerGlows(
  scene: Scene,
  context: SceneVisionContext,
  userId: string,
  sight: ViewerSight,
  live?: { tokenId: string; x: number; y: number },
): LightGlow[] {
  const sources = lightSourcesOf(scene, context, userId, live);
  const visible = sources.filter(
    (source) =>
      context.staticSources.includes(source) ||
      !sight.figurePolygons ||
      isPointVisible(source.origin, sight.figurePolygons),
  );
  return visibleGlowsFor(visible, sight.sources);
}

/**
 * Builds the light mask of one viewer: the levels inside their own field of
 * view, and nothing outside it. Null when there is no field of view to describe
 * — a player with no token gets black from the empty polygon list alone.
 */
export function lightMaskFor(
  context: SceneVisionContext,
  polygons: readonly ScenePoint[][],
  lighting: ViewerLighting,
): LightMask | null {
  const bounds = polygonsBounds(polygons);
  if (!bounds) return null;
  return buildLightMask({
    bounds,
    cellPx: context.maskCellPx,
    sources: lighting.sources,
    segments: lighting.segments,
    windows: lighting.windows,
    polygons,
  });
}

/**
 * Everything one viewer sees on a dynamic scene. Returns null for the GM and
 * for scenes that do not use walls — the caller then sends nothing, and the
 * client renders no cover.
 */
export async function computeViewerVision(
  prisma: PrismaClient,
  scene: Scene,
  user: SessionUser,
  context?: SceneVisionContext,
): Promise<ViewerVision | null> {
  if (user.role === ROLE_GM) return null;
  const ctx = context ?? (await loadVisionContext(prisma, scene));
  if (!usesDynamicVision(scene) && figureBarriers(ctx.walls).length === 0) return null;
  const sight = await viewerSightFor(prisma, scene, user.id, ctx);
  const dynamic = usesDynamicVision(scene);
  const light = sight.lighting ? lightMaskFor(ctx, sight.polygons, sight.lighting) : null;
  const memory = memoryOf(ctx, sight, light);
  return {
    figurePolygons: sight.figurePolygons,
    polygons: dynamic ? sight.polygons : [],
    openings: dynamic ? visibleOpeningsFor(ctx, sight.sources, sight.ownLighting) : [],
    blockers: dynamic ? visibleWalkBlockersFor(ctx, sight) : [],
    light,
    glows: sight.lighting ? viewerGlows(scene, ctx, user.id, sight) : [],
    // Off a dynamic scene the polygons never reached the memory; the mask did.
    memory: dynamic ? memory : { ...memory, polygons: [] },
  };
}

/**
 * What a viewer's sight adds to the party's memory of the map (`recordSight`):
 * everything they see with their own figures. A camera's cone is left out — the
 * netrunner alone looks through it (decision of 20.10), and the memory is drawn
 * for the whole party.
 *
 * Noktowizja (etap 75) idzie wyłącznie do własnej pamięci gracza
 * (`personalMask`); pamięć drużyny dostaje maskę bez niej (`partyLighting`).
 */
function memoryOf(
  context: SceneVisionContext,
  sight: ViewerSight,
  light: LightMask | null,
): ViewerMemory {
  const own = ownPolygonsOf(sight);
  const ownMask =
    sight.borrowedCount === 0
      ? light
      : sight.ownLighting
        ? lightMaskFor(context, own, sight.ownLighting)
        : null;
  if (sight.partyLighting === sight.ownLighting) return { polygons: own, mask: ownMask };
  return {
    polygons: own,
    mask: sight.partyLighting ? lightMaskFor(context, own, sight.partyLighting) : null,
    personalMask: ownMask,
  };
}

/**
 * How often a player's own field of view is recomputed while they drag a token,
 * in milliseconds. Ten pushes a second is smooth enough that the darkness feels
 * attached to the token, and it is the price of keeping the walls on the server:
 * a client holding the geometry could redraw every frame, and would also hold
 * the floor plan.
 */
const DRAG_VISION_INTERVAL_MS = 100;
/** userId:sceneId → when their vision was last pushed mid-drag. */
const lastDragPush = new Map<string, number>();

/**
 * Pushes one moving player their own field of view, at most ten times a second.
 * `force` (the drop) always goes through — the position that got persisted must
 * never be the one frame that was throttled away.
 */
export async function emitDragVision(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  userId: string,
  live: { tokenId: string; x: number; y: number },
  force: boolean,
): Promise<void> {
  if (!scene.active) return;
  const key = `${userId}:${scene.id}`;
  const now = Date.now();
  if (!force && now - (lastDragPush.get(key) ?? 0) < DRAG_VISION_INTERVAL_MS) return;
  lastDragPush.set(key, now);

  const context = await loadVisionContext(deps.ctx.prisma, scene);
  const sight = await viewerSightFor(deps.ctx.prisma, scene, userId, context, live);
  const light = sight.lighting ? lightMaskFor(context, sight.polygons, sight.lighting) : null;
  await emitToCampaignUser(deps.io, campaignId, userId, 'vision:sync', {
    sceneId: scene.id,
    polygons: usesDynamicVision(scene) ? sight.polygons : [],
    figurePolygons: sight.figurePolygons,
    light,
    glows: sight.lighting ? viewerGlows(scene, context, userId, sight, live) : [],
  });
  // Walking is how a map gets discovered, so the memory grows mid-drag too —
  // and only when it actually grew does anybody hear about it. Wzrok w marszu
  // pchamy wyłącznie graczom, więc to gracz.
  const viewer = { id: userId, role: ROLE_PLAYER };
  if (await recordSight(deps.ctx.prisma, scene, viewer, memoryOf(context, sight, light))) {
    await emitExploration(deps, campaignId, scene, { onlyUserIds: new Set([userId]) });
  }
}

/**
 * Pushes every player viewing this scene their own field of view, light mask and
 * door list.
 *
 * Targeted per socket without a seq, like `token:sync`: every player's polygons
 * differ, so this could never be a room broadcast. Only the active scene has
 * player viewers, so a GM's private preview costs nothing.
 */
export async function emitVisionToPlayers(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  options?: { onlyUserIds?: ReadonlySet<string> },
): Promise<void> {
  if (!scene.active) return;
  const context = await loadVisionContext(deps.ctx.prisma, scene);
  const sockets = await deps.io.in(campaignRoom(campaignId)).fetchSockets();
  const discovered = new Set<string>();
  for (const member of sockets) {
    const data = member.data as { user: SessionUser; viewedSceneId: string | null };
    if (data.user.role === ROLE_GM || data.viewedSceneId !== scene.id) continue;
    if (options?.onlyUserIds && !options.onlyUserIds.has(data.user.id)) continue;
    const vision = await computeViewerVision(deps.ctx.prisma, scene, data.user, context);
    if (!vision) {
      member.emit('vision:sync', {
        sceneId: scene.id,
        polygons: [],
        figurePolygons: null,
        light: null,
        glows: [],
      });
      continue;
    }
    member.emit('vision:sync', {
      sceneId: scene.id,
      polygons: vision.polygons,
      figurePolygons: vision.figurePolygons,
      light: vision.light,
      glows: vision.glows,
    });
    if (usesDynamicVision(scene))
      member.emit('opening:sync', { sceneId: scene.id, openings: vision.openings });
    if (usesDynamicVision(scene))
      member.emit('blocker:sync', {
        sceneId: scene.id,
        segments: vision.blockers,
      } satisfies BlockerSyncBroadcast);
    // Every player's sight goes into the party's memory — what the scout sees,
    // the group knows, póki scena dzieli widok — and into their own (30.10).
    // Accumulated over the loop and pushed once at the end.
    if (await recordSight(deps.ctx.prisma, scene, data.user, vision.memory)) {
      discovered.add(data.user.id);
    }
  }
  if (discovered.size > 0) {
    await emitExploration(deps, campaignId, scene, { onlyUserIds: discovered });
  }
}
