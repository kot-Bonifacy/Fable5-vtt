import {
  Application,
  Assets,
  Cache,
  Circle,
  Container,
  Graphics,
  RenderTexture,
  Sprite,
  Text,
  Texture,
  type FederatedPointerEvent,
} from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import { MapFxLayer } from './MapFxLayer.js';
import { ChaseLayer } from './ChaseLayer.js';
import { ThermalLayer } from './ThermalLayer.js';
import { RadarLayer } from './RadarLayer.js';
import type { ThermalGhost } from './thermal-ghosts.js';
import type { ChaseGhost } from '../stores/chaseStore.js';
import { stackedTargetsAt } from './stacked-targets.js';
import { DESTROY_TREE, releasePooledGraphicsData } from './pixi-destroy.js';
import { CreatureBubbles } from './CreatureBubbles.js';
import {
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
  PLAYER_VIEW_SQUARES_AROUND,
  playerMinZoom,
  startCamera,
} from './camera.js';
import type {
  CoverView,
  SmokeView,
  SceneVehicleView,
  ChaseObstacleView,
  DefenseZoneView,
  DrawingShape,
  DrawingStyle,
  DrawingView,
  ExplorationMask,
  FogShape,
  FogShapeView,
  FogState,
  LightGlow,
  LightMask,
  MapFxEffect,
  MapNoteView,
  Rect,
  SceneHandleId,
  SceneObjectKind,
  SceneObjectRef,
  SceneObjectShape,
  ScenePoint,
  ThermalBlip,
  ThermalTokenHeat,
  TokenGlyph,
  SceneView,
  TokenSnapScene,
  TokenView,
  WalkFigure,
  WalkPassable,
  WalkStep,
  WallKind,
  WallView,
} from '@vtt/shared';
import {
  COVER_MIN_SIZE_PX,
  tokenHpShare,
  ZONE_MIN_SIZE_PX,
  chaseIsHorizontal,
  chaseRoadCells,
  chaseRoadWithEdge,
  DRAWING_FILL_ALPHA,
  DRAWING_PATH_MAX_POINTS,
  FOG_STROKE_MAX_POINTS,
  LIGHT_BRIGHT,
  LIGHT_DIM,
  MAP_PING_TTL_MS,
  WALK_RADIUS_CELLS,
  clampTokenPosition,
  coverStanding,
  zoneLabel,
  zoneStanding,
  drawingBounds,
  decodeFlagRuns,
  decodeLevelRuns,
  facingFromDelta,
  firstClosedFloorStep,
  formatMetres,
  formatSquares,
  isOpening,
  isWallWithinReach,
  metresPerPixel,
  openingApproachPoint,
  WALL_REACH_M,
  NET_ACCESS_RANGE_M,
  pickSceneHandle,
  pickSceneObject,
  dragSceneShape,
  sceneHandleCursor,
  sceneHandlesOf,
  snapScenePoint,
  SCENE_HANDLE_SIZE_PX,
  smokeSidePx,
  normalizeGridOffset,
  planWalk,
  polylineMetres,
  reachableCells,
  simplifyPath,
  snapToSquareCentre,
  snapTokenPosition,
  snapWallPoint,
  squaresForDistance,
  thinWalk,
  laneHitsFigure,
  overlapsFigure,
  pointInFigure,
  walkGridForScene,
  wallEndpointNear,
  wallMidpoint,
  TOKEN_PATH_MAX_POINTS,
  mapPreviewUrl,
} from '@vtt/shared';
import { TokenNode, type TokenNodeCtx } from './TokenNode.js';
import { approachCandidates, reachesTarget, type ApproachTarget } from './approach.js';
import { fetchWithProgress, type BackgroundLoad } from './background-load.js';
import { marchStopPoint, type MarchLanding } from './march-landing.js';
import { placeFootprints, trailFadeStrength } from './footprints.js';
import {
  FOG_PEEP_CORE_RATIO,
  NOSE_GAP,
  fogPeepRadius,
  furnitureRadius,
  noseLength,
  nosePolygon,
} from './token-ring.js';
import { gridLinePositions, gridShownTo, gridStrokes } from './grid-style.js';
import {
  coversAtPoint,
  newCoverRevealState,
  setCoverHovered,
  stepCoverReveal,
  type CoverRevealState,
} from './cover-reveal.js';
import { playStepSound } from '../sfx.js';
import { PLAYER_MOVE_STOP_NOTE } from './player-move.js';
import { isPointCovered } from './point-in-sight.js';
import { reportsSelection, type SelectionChange } from './selection-change.js';
import {
  WALK_CONFIRM_NOTE,
  WALK_FOG_CONFIRM_NOTE,
  WALK_BLIND_STOP_NOTE,
  walkClickBand,
  walkClickNeedsConfirm,
  walkExtraConfirmNote,
  type WalkClickBand,
} from './walk-click.js';

/**
 * A template the pointer drags around (stage 16d): the square a charge covers.
 * Klin śrutu (16g) zniknął spod kursora 17.10 (MG: „tego też nie powinno być”)
 * — strzał śrutem to zwykły klik w figurę, a stożek pokazuje dopiero efekt.
 */
export type AreaPreview = { kind: 'blast'; sideM: number };

/** Two previews are the same when their size is. */
function samePreview(a: AreaPreview | null, b: AreaPreview | null): boolean {
  if (a === null || b === null) return a === b;
  return a.sideM === b.sideM;
}

/** Skok z paska (19.10.2026): figura i lewe górne rogi pól, na które może skoczyć. */
export interface JumpTargets {
  tokenId: string;
  cells: readonly ScenePoint[];
}

function sameJumpTargets(a: JumpTargets | null, b: JumpTargets | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.tokenId === b.tokenId &&
    a.cells.length === b.cells.length &&
    a.cells.every((cell, index) => cell.x === b.cells[index]!.x && cell.y === b.cells[index]!.y)
  );
}

/** One measurement drawn on the map: the line plus who is holding it. */
export interface RulerLine {
  points: ScenePoint[];
  /** Label shown at the far end; the local line has none (it is the user's). */
  userName?: string;
  /** Line colour as 0xrrggbb. */
  color: number;
}

export type { SelectionChange };

/** One range band drawn as a ring around a token (stage 16). */
export interface RangeRing {
  /** Radius in scene pixels. */
  radiusPx: number;
  /** „PT 15" — printed where the ring meets the horizontal axis. */
  label: string;
}

/** The fog tool's current setting, pushed in from the toolbar. */
export interface FogBrushSettings {
  /** Painting fog is off while this is null. */
  armed: boolean;
  mode: 'reveal' | 'hide';
  shape: 'brush' | 'rect';
  radius: number;
}

/** Which shape the drawing tool produces (stage 17b). */
export type DrawToolKind = 'pencil' | 'line' | 'rect' | 'ellipse' | 'text';

/** The drawing tool's current setting, pushed in from the toolbar. */
export interface DrawSettings {
  armed: boolean;
  tool: DrawToolKind;
  style: DrawingStyle;
  /** GM layer: the shape is sent with `gmOnly`, and previewed dashed. */
  gmOnly: boolean;
  /** Label height in scene pixels — a drawing's text belongs to the map. */
  fontSize: number;
}

/** The wall tool's current setting, pushed in from the toolbar (stages 18a, 18d). */
export interface WallSettings {
  armed: boolean;
  /** Od 27k bez `erase`: kasuje się zaznaczeniem i `Delete`, jak wszędzie. */
  kind: WallKind;
  snapGrid: boolean;
}

/**
 * The cover tool's current setting (stage 16c). Which preset a new rectangle
 * becomes is deliberately absent for the reason the lamp's parameters are: the
 * renderer reports the gesture, and the caller — which holds the toolbar — turns
 * it into an intent.
 */
export interface CoverSettings {
  armed: boolean;
}

/**
 * The defended-zone tool's current setting (stage 26f). The same two modes the
 * cover tool has, and for the same reason: a trapped floor is dragged out to the
 * size of the floor, and removing one has to be deliberate.
 */
export interface ZoneSettings {
  armed: boolean;
}

/**
 * The light tool's current setting (stage 18b). The lamp's own parameters are
 * deliberately absent: the renderer only reports *where* the click landed, and
 * the caller — which already holds the toolbar state — decides whether that
 * means „place a new lamp with these settings" or „retune the one under the
 * pointer".
 */
export interface LightSettings {
  armed: boolean;
}

/**
 * A glow as the renderer wants it: the wire shape plus, for the GM, the polygon
 * the walls let its light out into (stage 18c).
 *
 * Only the GM ever carries a clip. A player is handed no wall geometry, and for
 * them the darkness cover drawn above this layer already trims whatever a lamp
 * spills round a corner — which is why the leak was only ever visible on the
 * GM's own screen.
 */
export type RenderGlow = LightGlow & { clip?: ScenePoint[] };

/**
 * One lamp handle on the GM's layer (stage 18b). Already in scene pixels — the
 * renderer never sees metres, so the grid scale stays in one place.
 */
/**
 * Net access point on the map (stage 26b). Unlike a lamp, this one is drawn for
 * **everybody** — a player who has found the socket has to be able to walk up
 * to it. What is hidden never arrives: the server leaves it out of the payload.
 */
export interface AccessPointMarker {
  id: number;
  x: number;
  y: number;
  name: string;
  /** GM only: still hidden from the players, so it is drawn ghosted. */
  hidden: boolean;
  /** Found by a Scanner — the player sees it over the cover too, dimmed. */
  scanned?: boolean;
}

export interface AccessPointSettings {
  armed: boolean;
}

export interface LightMarker {
  id: number;
  x: number;
  y: number;
  /** Outer reach in scene pixels — drawn as a ring, because reach is a distance. */
  radiusPx: number;
  color: string;
  enabled: boolean;
}

/**
 * How each kind of wall is drawn on the GM's layer. Players never receive a
 * wall, so this palette is read by exactly one person at the table — it only
 * has to make „what blocks sight right now?" legible at a glance.
 */
/** The handle drawn on an opening; a plain wall or barrier never gets one. */
const OPENING_GLYPHS: Partial<Record<WallKind, string>> = {
  door: '🚪',
  window: '🪟',
  gate: '🚧',
};

const WALL_COLORS: Record<WallKind, number> = {
  wall: 0xf87171,
  door: 0xfbbf24,
  window: 0x38bdf8,
  // Stage 42a: the two kinds that never stop the eye get their own hue family —
  // violet for a barrier, pink for its gate — so a fence is not read as a wall.
  barrier: 0xa78bfa,
  gate: 0xf472b6,
};

/**
 * Cover (stage 16c). Steel-grey rather than a colour of its own: a car is part
 * of the map, and the palette of this layer has to stay quieter than the tokens
 * standing on it. A wreck keeps the shape and loses the weight.
 */
const COVER_FILL_COLOR = 0x64748b;
const COVER_STROKE_COLOR = 0xcbd5e1;
/**
 * Smoke (stage 16h). Deliberately close to the cover grey and deliberately
 * softer: both are „the world got in the way", and the difference between them
 * is that one has an edge you can lean on and the other does not.
 */
const SMOKE_FILL_COLOR = 0x9aa3ad;
const SMOKE_STROKE_COLOR = 0xd7dce2;
const COVER_WRECK_COLOR = 0x94a3b8;
/**
 * Defended zones (stage 26f). Hazard amber, deliberately the only warm colour in
 * this half of the palette: a cover and a cloud are things the world put in your
 * way, and a trapped floor is a thing that will *do something to you*. A
 * disarmed one keeps the shape and loses the heat.
 */
const ZONE_FILL_COLOR = 0xd97706;
const ZONE_STROKE_COLOR = 0xfbbf24;
const ZONE_IDLE_COLOR = 0x9a8866;
/** Ikona urządzenia w strefie — bursztyn podpisu strefy. */
const ZONE_GLYPH_TINT = 0xffe2b0;

/** Green while it will hold, amber while it might, red when it is nearly gone. */
function coverBarColor(ratio: number): number {
  if (ratio > 0.6) return 0x4ade80;
  if (ratio > 0.25) return 0xfbbf24;
  return 0xf87171;
}

/**
 * A bolted door (stage 18d). Violet rather than a shade of the door's amber: the
 * GM has to be able to count the locked doors on a floor plan at a glance, and a
 * brightness difference already means „open" on this layer.
 */
const WALL_LOCKED_COLOR = 0xc084fc;

/** Extra pannable margin around the scene, as a fraction of its size. */
const PAN_MARGIN = 0.5;
/**
 * How far a freehand stroke may stray from the simplified line, in scene
 * pixels. Three is under a tenth of a grid square: the eye cannot tell, and a
 * long stroke loses nine samples in ten (see `simplifyPath` in shared).
 */
const DRAW_SIMPLIFY_TOLERANCE = 3;
/** Minimum pointer travel between freehand samples, in scene pixels. */
const DRAW_SAMPLE_STEP = 4;
/** Fog opacity for the GM — dark enough to read as fog, light enough to plan through. */
const FOG_GM_ALPHA = 0.55;
/**
 * Longest edge of the fog render texture. A scene is capped to this, so a
 * 4096 px map composites into 2048 px (16 MB instead of 64 MB) and the fog
 * edge picks up a soft two-pixel feather, which looks better than a hard one.
 */
const FOG_TEXTURE_MAX_PX = 2048;
/** Bok kanwy, na której wypala się gradient okienka własnej figury (12.09). */
const FOG_PEEP_TEXTURE_PX = 256;
/** Próg przerysowania okienek, w pikselach świata — patrz `fogPeepSignature`. */
const FOG_PEEP_STEP_PX = 2;
/**
 * How much cover a dimly lit patch keeps (stage 18b). Between „fully lit" (no
 * cover at all) and „dark" (opaque), and close enough to the fog's own 0.55 that
 * the three states read as one family of darkness.
 */
const DIM_COVER_ALPHA = 0.45;
/**
 * How much of the cover an explored cell lifts (stage 18c).
 *
 * Not a free number: erasing with alpha `a` multiplies what is underneath by
 * `1 - a`, so a fully covered cell has to land on `DIM_COVER_ALPHA` for the
 * memory of a room and a dimly lit room to read the same. Both mean „you know
 * the shape of this but are not looking at it".
 */
const EXPLORED_ERASE_ALPHA = 1 - DIM_COVER_ALPHA;
/**
 * What the GM's own overrides look like on the GM's screen (stage 18c). The GM
 * is never covered, so their brush has nothing to erase — it is drawn as a
 * tint instead, and only strongly enough to be unmistakable while planning.
 */
/**
 * Sylwetka gniazda Sieci na mapie (etapy 26b i 27e). Plik leży w `public/`
 * klienta, więc URL jest stały w dev i po zbudowaniu; barwi go `tint`, bo
 * game-icons rysuje białą sylwetkę. Atrybucja: `public/icons/ATTRIBUTION.md`.
 */
const NET_POINT_GLYPH_URL = '/icons/jack-plug.svg';
/** Bok ikony w pikselach sceny przy zoomie 1:1 — tyle, ile miało emoji. */
const NET_POINT_GLYPH_PX = 22;
/** Znacznik gniazda znalezionego Skanerem, gdy gracz go nie widzi. */
const SCANNED_POINT_ALPHA = 0.55;

/**
 * Sylwetka jacka zamiast emoji (etap 27e): 🔌 ma na Windowsie domyślną
 * prezentację tekstową, więc Pixi rysowało czarny, płaski znak, który na
 * ciemnej mapie znikał. Sprite ładuje się asynchronicznie — do czasu wczytania
 * stoi pusty, dokładnie jak naklejki statusów na żetonach.
 */
function netPointGlyph(): Sprite {
  const glyph = new Sprite();
  glyph.anchor.set(0.5, 0.5);
  glyph.setSize(NET_POINT_GLYPH_PX, NET_POINT_GLYPH_PX);
  glyph.tint = 0xd6f5ff;
  Assets.load<Texture>(NET_POINT_GLYPH_URL)
    .then((texture) => {
      if (glyph.destroyed) return;
      // Rozmiar zapisuje się w skali liczonej od tekstury — stąd drugi raz.
      const size = glyph.width || NET_POINT_GLYPH_PX;
      glyph.texture = texture;
      glyph.setSize(size, size);
    })
    .catch(() => {
      // Brak pliku nie może zabrać gniazda z mapy — zostaje sam pierścień
      // i podpis, które i tak niosą „tu jest punkt dostępu".
    });
  return glyph;
}

function netPointLabel(name: string): Text {
  const label = new Text({
    text: name,
    style: {
      fontFamily: 'system-ui, sans-serif',
      fontSize: 13,
      fill: 0xd6f5ff,
      stroke: { color: 0x02121a, width: 4 },
    },
  });
  label.anchor.set(0.5, 0);
  label.position.set(0, 14);
  return label;
}
const OVERRIDE_GM_HIDE_ALPHA = 0.5;
const OVERRIDE_GM_REVEAL_ALPHA = 0.22;
const OVERRIDE_GM_REVEAL_COLOR = 0x38bdf8;
/**
 * Concentric rings used to fake a light's falloff. Pixi v8 can do a radial
 * gradient fill, but rings drawn additively are a) predictable across drivers
 * and b) indistinguishable from a gradient at table zoom. Ten is where the
 * banding stops being visible on a wide neon tube.
 */
const GLOW_RING_COUNT = 28;
/**
 * How many pixels of the „unlit" canvas one mask cell becomes before it is
 * blurred (stage 18c).
 *
 * The mask carries three levels, so scaling it up on its own puts two visible
 * steps in every pool of light — read at the table as two concentric rings
 * rather than as a lamp. Supersampling first and blurring after turns those
 * steps into a ramp, and it costs nothing on the wire: a whole field of view is
 * a canvas of a few hundred pixels a side.
 */
const UNLIT_SUPERSAMPLE = 6;
/**
 * Blur radius on that canvas, in supersampled pixels — a little under one cell,
 * which spreads each step across roughly two metres of map. Wider than that and
 * a torch stops having an edge at all; narrower and the rings come back.
 */
const UNLIT_BLUR_PX = 4;
/**
 * Kratki odsłonięte tylko noktowizją (etap 75): chłodna, odbarwiona zieleń pod
 * tą samą przezroczystością co półmrok — „widzisz kształty, ale nie kolory”.
 * Nie filtr na ekranie: barwi się wyłącznie to, czego bez cyberoka nie byłoby
 * widać.
 */
const NIGHT_CELL_RGB = [0x3a, 0xa8, 0x72] as const;
/**
 * Peak opacity of the coloured glow at a lamp's centre.
 *
 * Deliberately low. The glow is decoration — what decides visibility is the
 * mask under it — and because the layer blends additively, a lit street with ten
 * overlapping lamps stacks all of them. Measured on the test map: 0.4 washed the
 * whole quarter out, 0.28 keeps a single lamp's colour obvious while ten of them
 * still read as separate pools of light.
 */
const GLOW_ALPHA = 0.28;
/** How far a flickering lamp's glow dips, as a fraction of its own alpha. */
const FLICKER_DEPTH = 0.22;
/** Zbliżenia i kadr startowy mieszkają w `camera.ts` — tu tylko z nich korzystamy. */
const MIN_ZOOM = MAP_MIN_ZOOM;
const MAX_ZOOM = MAP_MAX_ZOOM;
/** Screen-pixel distance that turns a click into a drag. */
const DRAG_THRESHOLD_PX = 4;
/** Max gap between two clicks on a token to count as a double-click. */
const DOUBLE_CLICK_MS = 350;
/** Ile pikseli ekranu wolno drgnąć ręce, żeby gest liczył się jeszcze jako klik. */
const TAP_SLOP_PX = 6;

/**
 * Czy to ten sam obiekt scenerii (etap 27k). Porównanie po wartości, bo każdy
 * `pickSceneObject` oddaje świeżą parę `{ kind, id }` — porównanie referencji
 * nie zgodziłoby się nigdy, więc obrys przerysowywałby się na każdym ruchu myszy.
 */
function sameRef(a: SceneObjectRef | null, b: SceneObjectRef | null): boolean {
  if (a === null || b === null) return a === b;
  return a.kind === b.kind && a.id === b.id;
}
/** How long after a drop a map click is still the drop's own pointer release. */
const DRAG_CLICK_GRACE_MS = 250;
/** Przejazd kamery na figurę w turze NPC-a i z portretu pasa (etap 50b). */
const FRAME_TOKEN_MS = 350;
/**
 * Longest gap between two march frames that counts as real time, in ms. Beyond
 * it the renderer is assumed to have stalled and the march simply resumes.
 */
const MARCH_MAX_FRAME_MS = 100;
/**
 * Barwa zaznaczenia grupowego i ramki, którą się je bierze (etap 35).
 *
 * Niebieska, bo pozostałe kolory na figurze są zajęte: obwódka właściciela to
 * „czyja to figura" (a od 12.09 także „którą prowadzę" — pogrubiona), bursztyn
 * to tura i uchwyt obrotu, szarość i czerwień to metry ruchu. Ta sama
 * barwa dla obwódki i dla ramki jest celowa — ramka mówi „to zaraz będzie
 * zaznaczone", więc mówi to kolorem zaznaczenia.
 */
const GROUP_RING_COLOR = 0x60a5fa;
/** Barwa pingu — cyjan, którego nie nosi na mapie nic innego. */
const PING_COLOR = 0x22d3ee;
/**
 * How fast a token walks a planned route, in metres of ground per second
 * (stage 16e, chosen by the GM). A full CP RED turn of a MOVE 6 character is
 * twelve metres, so a turn's worth of walking takes about four seconds: slow
 * enough that the table sees *which way* the figure went — which is often the
 * content of the scene — and slow enough to stop it by hand halfway.
 */
const WALK_SPEED_M_PER_S = 3;
/**
 * Longest route planned outside a fight, in metres. Inside one the turn budget
 * decides, and it is always smaller than this.
 */
const WALK_FREE_RANGE_M = 80;
/**
 * How long a walked route lingers behind the figure, in ms (stage 27j, raised
 * on the GM's instruction of 12.09).
 *
 * The trail is not decoration: at a table two people ask „wait, which way did
 * he come in?" the moment a figure stops, and by then the line the march drew
 * has already been cleared. A second and a half answered that only for whoever
 * happened to be looking at the map; boot prints are quiet enough to lie there
 * five seconds without turning a fight into a drawing.
 */
const TRAIL_FADE_MS = 5000;
/**
 * Share of `TRAIL_FADE_MS` the whole trail stands at full strength before the
 * oldest print starts to go (MG, 26.09) — the moment right after a stop is when
 * the table asks which way the figure came in.
 */
const TRAIL_HOLD = 0.2;
/**
 * How soft the fading front is, as a share of the trail's length: a handful of
 * prints are on their way out at once, so the trail thins out along the route
 * rather than blinking off one boot at a time.
 */
const TRAIL_FADE_EDGE = 0.3;

/**
 * Metres of ground between footsteps (stage 27j).
 *
 * A stride, near enough — the walk speed is 3 m/s, so this is a step about
 * every half second, which is the rate a person walking sounds like.
 */
const STEP_EVERY_M = 1.5;

/**
 * Shaded floor: the squares the turn can still pay for (stage 27j).
 *
 * Cool and faint on purpose. The route is the loud thing on this layer, and a
 * fill that competed with it would turn „where may I go" and „where am I
 * going" into one indistinguishable green.
 */
const REACH_FILL = 0x38bdf8;
const REACH_FILL_ALPHA = 0.1;
const REACH_EDGE_ALPHA = 0.45;

/** Route preview colours: what will be walked, and what will not. */
const WALK_COLOR = 0x4ade80;
const WALK_COLOR_BEYOND = 0x94a3b8;
/**
 * The second reach band: ground this turn still reaches, but only by taking the
 * trade the system offers („Bieg" — the Action spent on another Move Action).
 *
 * Amber because the two questions are „will I get there" and „what will it
 * cost me", and a second green would answer the first one twice. It is a
 * *line* colour: the one warm **fill** on the map is still the blast template
 * below, which nothing else may take.
 */
const WALK_COLOR_EXTRA = 0xfbbf24;
/** „Walk that way" — a route that ends at the edge of what is known. */
const WALK_COLOR_UNKNOWN = 0x38bdf8;
/**
 * Ground already walked (zlecenie MG, 12.09) — the trail behind a figure, not
 * the plan in front of it.
 *
 * Grey, and a neutral grey rather than the slate of `WALK_COLOR_BEYOND`: both
 * are quiet, but one says „this turn cannot reach here" and the other says
 * „somebody has been here", and they meet on screen the moment a player plans
 * a second walk while the first is still fading. Nothing else on the overlay
 * is neutral grey, so the trail needs no legend.
 */
const TRAIL_COLOR = 0x9ca3af;
/**
 * Co gracz słyszy przy „Ruch graczy: Stop" (12.09, etap 45).
 *
 * To samo zdanie pada z trzech miejsc — kursor „nie wolno" nad mapą, klik
 * w podłogę i chwyt za figurę — i z odmowy serwera `MOVE_LOCKED`, więc mieszka
 * w jednej stałej w `player-move.ts`.
 */
const MOVE_LOCKED_NOTE = PLAYER_MOVE_STOP_NOTE;
/** Gracz chwycił figurę i pociągnął (etap 52): figury się nie przeciąga. */
const DRAG_REFUSED_NOTE =
  'Figury nie przeciągasz — zaznacz ją i kliknij miejsce, do którego ma iść.';
/**
 * The same trail, past what the turn can pay for.
 *
 * The red is inherited from the line the drag used to draw (stage 14c): it
 * marked the moment a move would be refused and snapped back. The prints keep
 * that job and do it better — the line went red end to end, so it said „too
 * far" without saying *where*, and the GM asked for exactly that: „żeby gracz
 * wiedział, jak daleko dojdzie jego postać w danej turze". The boundary
 * between grey and red is that answer, printed on the floor.
 */
const TRAIL_COLOR_OVER = 0xf87171;
/**
 * A single **left** boot sole, pointing up the −Y axis (Lorc, CC BY 3.0).
 *
 * A boot rather than a bare foot (MG, 23.08): people walk in boots, and a row
 * of naked soles on a Night City street reads as somebody's very bad day.
 * Mirrored on x it becomes the right boot — which is the whole reason the
 * glyph is one print and not the artist's pair.
 */
const FOOTPRINT_GLYPH_URL = '/icons/boot-print.svg';
/**
 * How much ground one boot print stands for, in metres.
 *
 * A stride, so the trail reads as somebody walking rather than as a dotted
 * line — and it doubles as a gauge: counting prints is counting metres, which
 * is the question this whole preview exists to answer.
 */
const FOOTPRINT_STEP_M = 1;
/**
 * Print size and side offset, as a share of the **token's own width**.
 *
 * Map units, not screen units (MG, 23.08): a trail that swelled as the map was
 * zoomed out belonged to the screen rather than to the figure walking it, and
 * next to a token it was never the same size twice. Tied to the token, a big
 * figure leaves big prints and the trail keeps one size at every zoom.
 *
 * The ratios are the glyph's own: 200 × 478 in its viewBox, so `W` over `H` is
 * kept near 1 : 2.4 or the boot comes out squashed.
 */
const FOOTPRINT_W_RATIO = 0.17;
const FOOTPRINT_H_RATIO = 0.4;
const FOOTPRINT_OFFSET_RATIO = 0.13;
/**
 * How far each boot turns away from the centre line, in radians.
 *
 * Toes out, never in (MG, 23.08). Feet planted dead parallel — or worse,
 * splayed the wrong way — read as a mannequin being dragged; a few degrees of
 * toe-out is what a walking human actually leaves behind.
 */
const FOOTPRINT_TOE_OUT = 0.09;
/**
 * How wide a corner the trail rounds, as a share of the token's width (MG,
 * 26.09: „zakręty mi się nie podobają"). The route turns on a point; the boots
 * turn over three or four steps, the way a person walks round a corner. Seen
 * in Firefox on a right-angle waypoint: at 1 the whole turn still fell on two
 * prints, at 4 the trail cut across the corner it was meant to show.
 */
const FOOTPRINT_TURN_RATIO = 1.5;
/**
 * Least room a print gets before the trail thins itself out, as a multiple of
 * the print's own length. Below this the boots overlap into a smear.
 */
const FOOTPRINT_GAP_RATIO = 1.15;
/** Ceiling on prints per route, so a long GM route cannot flood the layer. */
const FOOTPRINT_MAX = 160;
/**
 * The explosion template (stage 16d). Amber, and it is the only warm fill on
 * the map: everything else the overlay draws is a line, so a filled patch in a
 * colour nothing else uses reads as „this ground is about to be dangerous"
 * without a legend.
 */
const BLAST_COLOR = 0xfb923c;

/** Pola lądowania Skoku (19.10.2026) — inne niż zieleń marszu, bo to inny gest. */
const JUMP_COLOR = 0x2dd4bf;
/**
 * The target under the crosshair (stage 16f). Red, and solid: the three rings
 * of 16e are white, green/blue/red *ownership* and amber — a fourth mark that
 * shared any of them would be one shape too many to read at a glance.
 */
const AIM_COLOR = 0xf87171;
/** Corner brackets of the target reticle, as a fraction of its radius. */
const AIM_BRACKET = 0.45;
/**
 * Trwały cel prowadzonej figury (etap 50c) — te same narożniki co celownik,
 * tylko cieńsze i bledsze: celownik pod kursorem to „teraz”, trwały cel to
 * „ten, w którego mierzę”, i oba muszą dać się przeczytać naraz.
 */
const TARGET_MARK_ALPHA = 0.85;

/** Paints one fog shape: a round-capped band for a stroke, a box for a rect. */
function drawFogShape(graphics: Graphics, shape: FogShape): void {
  if (shape.kind === 'rect') {
    graphics.rect(shape.x, shape.y, shape.width, shape.height).fill({ color: 0x000000, alpha: 1 });
    return;
  }
  const [first, ...rest] = shape.points;
  if (!first) return;
  // A click without a drag is one disc; anything longer is a thick polyline,
  // which is exactly the geometry `fogShapeContains` tests on the server.
  if (rest.length === 0) {
    graphics.circle(first.x, first.y, shape.radius).fill({ color: 0x000000, alpha: 1 });
    return;
  }
  graphics.moveTo(first.x, first.y);
  for (const point of rest) graphics.lineTo(point.x, point.y);
  graphics.stroke({
    color: 0x000000,
    alpha: 1,
    width: shape.radius * 2,
    cap: 'round',
    join: 'round',
  });
}

/** `#rrggbb` → the number Pixi wants. Sanitized upstream, so this cannot fail. */
function colorOf(style: DrawingStyle): number {
  return parseInt(style.color.slice(1), 16);
}

/**
 * Paints one drawing. Rect and ellipse take their optional fill first and the
 * outline on top, so a filled area still reads as a bounded shape rather than
 * a smudge; a one-point path is a dot, the mark a click of the pencil leaves.
 */
function drawDrawingShape(graphics: Graphics, shape: DrawingShape, style: DrawingStyle): void {
  const color = colorOf(style);
  const stroke = { color, width: style.width, cap: 'round', join: 'round', alpha: 1 } as const;

  if (shape.kind === 'path') {
    const [first, ...rest] = shape.points;
    if (!first) return;
    if (rest.length === 0) {
      graphics.circle(first.x, first.y, Math.max(style.width / 2, 1)).fill({ color });
      return;
    }
    graphics.moveTo(first.x, first.y);
    for (const point of rest) graphics.lineTo(point.x, point.y);
    graphics.stroke(stroke);
    return;
  }

  if (shape.kind === 'rect') {
    graphics.rect(shape.x, shape.y, shape.width, shape.height);
  } else if (shape.kind === 'ellipse') {
    graphics.ellipse(shape.x, shape.y, shape.radiusX, shape.radiusY);
  } else {
    return; // text is a Text node, not geometry
  }
  if (style.filled) graphics.fill({ color, alpha: DRAWING_FILL_ALPHA });
  graphics.stroke(stroke);
}

/**
 * Did this pointer event land on a token (stage 16e)?
 *
 * Asked of `clicked`, which fires whatever the pointer was over — the viewport
 * cannot tell the map from the figures standing on it. A click on a token has
 * already been answered by the token's own handler, so the walk branch has to
 * stand down or one click would both select a figure and send it walking.
 */
function tokenNodeOf(target: unknown): TokenNode | null {
  let node = target as { parent?: unknown } | null;
  while (node) {
    if (node instanceof TokenNode) return node;
    node = (node.parent ?? null) as { parent?: unknown } | null;
  }
  return null;
}

function isTokenTarget(target: unknown): boolean {
  return tokenNodeOf(target) !== null;
}

/** A label as it sits on the map: sized in scene pixels, so it zooms with it. */
/**
 * Odcisk namalowanego rysunku (etap 27l): kształt, styl i warstwa. Węzeł
 * przemalowuje się dokładnie wtedy, gdy odcisk się zmienił.
 */
function drawingSignature(drawing: DrawingView): string {
  return JSON.stringify([drawing.shape, drawing.style, drawing.gmOnly]);
}

function createDrawingText(text: string, fontSize: number, style: DrawingStyle): Text {
  const label = new Text({
    text,
    style: {
      fontFamily: 'system-ui, sans-serif',
      fontSize,
      fill: colorOf(style),
      // The outline is what keeps a caption readable over both a lit floor
      // plan and a dark alley without the user having to pick a colour twice.
      stroke: { color: 0x000000, width: Math.max(2, fontSize / 10) },
    },
  });
  label.resolution = 2;
  return label;
}

interface DragState {
  node: TokenNode;
  /** World-space offset between the pointer and the token's top-left. */
  grabDx: number;
  grabDy: number;
  startGlobalX: number;
  startGlobalY: number;
  moved: boolean;
  lastX: number;
  lastY: number;
  /**
   * The route the hand actually took, as token top-left positions (stage 14c).
   * The server charges movement by this path's length, so it is collected from
   * every pointer event rather than from the throttled network frames.
   */
  path: ScenePoint[];
  /** How far apart two samples must be to be worth keeping, in world px. */
  sampleGap: number;
}

/**
 * A march in progress (stage 16e): the token walking a planned route on its
 * own, in front of the whole table.
 *
 * It rides the *drag* channel rather than a new one — intermediate `token:move`
 * frames with `final: false`, exactly what a hand dragging the figure sends —
 * and that is what makes the fog open in front of it for free: the server
 * already refreshes the mover's own field of view on every intermediate frame
 * (`emitDragVision`). A march is a drag without the hand.
 */
interface MarchState {
  node: TokenNode;
  /** Where the figure set off from — the server measures the route from here. */
  start: ScenePoint;
  /** Waypoints of the walk, as token top-left positions. */
  route: ScenePoint[];
  /**
   * Distance from `start` to each waypoint, in scene pixels — the prefix sums
   * that turn „how long have I been walking" into „where am I". Computed once,
   * because the route never changes while it is being walked.
   */
  distances: number[];
  /**
   * `performance.now()` when the figure set off — pushed forward whenever the
   * renderer stalls, so a gap between frames is absorbed instead of being
   * covered at once. See `MARCH_MAX_FRAME_MS`.
   */
  startedAt: number;
  /** When the march was last advanced, for spotting those gaps. */
  lastTickAt: number;
  /** Where the figure is right now, between two waypoints. */
  x: number;
  y: number;
  /**
   * The route already covered. The server charges by what it is sent, so an
   * interrupted march must report the ground it walked and never the plan it
   * abandoned — otherwise stopping halfway would still cost the whole trip.
   */
  walked: ScenePoint[];
  /** Scene pixels per second. */
  speedPx: number;
  /** Metres walked when the last footstep was played (stage 27j). */
  lastStepAt: number;
  /**
   * Where the figure was when it last turned (stage 27j).
   *
   * Not the previous frame: at three metres a second a frame is under a
   * pixel of travel, which `facingFromDelta` rightly refuses to call a
   * direction. Keeping the last *turn* as the anchor means the nose swings
   * once the figure has actually gone somewhere.
   */
  lastFacingX: number;
  lastFacingY: number;
  /** The plan was cut by the turn budget — say so when the figure stops. */
  clipped: boolean;
  /**
   * Trasa nie doszła do celu, bo dalej drogi nie widać (`WalkPlan.truncated`:
   * ciemność, mgła, skraj szukania) — figura staje pod ścianą, więc mówi
   * dlaczego (66e pkt 12, 14.11). Bez tego cisza wyglądała jak zepsuty klik.
   */
  blind: boolean;
  /**
   * Budget as it stood when the march started, for the landing arithmetic —
   * with the second band added when the march takes it (etap 54).
   */
  budget: { metresLeft: number; costFactor: number } | null;
  /** Marsz idzie w drugi pas (etap 54, CP RED — Bieg): lądowanie bierze handel. */
  extra: boolean;
  /**
   * Po ilu metrach gruntu ślad tej drogi robi się czerwony — albo `null`, gdy
   * nie ma Tury (poza walką) i nic nie jest za daleko (12.09).
   *
   * Osobno od `budget`, bo tamten jest **wyłącznie** do rachunku lądowania i
   * dlatego stoi na `null` przy budżecie niewymuszanym (MG). Kolor śladu pyta
   * o co innego: „dokąd starcza Tura" jest prawdą także dla MG, któremu wolno
   * ją przekroczyć — tyle że wtedy przekroczenie widać, zamiast być cicho
   * zaksięgowanym.
   */
  overFrom: number | null;
  /**
   * Po co figura idzie (20.12.2026, „podejdź sam”): klamka, handlarz, lekarz,
   * pojemnik, pacjent, strefa. Po dojściu na wyciągnięcie ręki klient robi
   * to, po co szła — dopiero po zatwierdzonym lądowaniu.
   */
  landing: LandingIntent | null;
}

/**
 * Zamiar marszu „podejdź i zrób” (20.12.2026). `reaches` pyta na mecie, czy
 * figura sięga celu tą samą miarą co serwer; `run` idzie po zatwierdzonym
 * lądowaniu (`takeLandingAction`), bo serwer mierzy zasięg od pozycji, którą
 * już ma u siebie.
 */
interface LandingIntent {
  reaches: (node: TokenNode) => boolean;
  run: () => void;
}

/**
 * What is left of the dragged token's movement, as the tracker reports it
 * (stage 14c). Orientation only: the client cannot know about walls, and from
 * this stage it does not know about hard going either — the server does the
 * arithmetic and the reach circle is drawn from its answer.
 */
export interface MoveAllowance {
  tokenId: string;
  /** Metres still walkable this turn. */
  metresLeft: number;
  /** Metres of budget one metre of ground costs (2 in hard going). */
  costFactor: number;
  /**
   * Would going past this be refused? False for the GM, who may overspend — the
   * server logs it as „poza budżetem" and lets the figure walk (stage 14b).
   *
   * It decides whether a planned route is *cut* at the budget (stage 16e). Cut
   * for a player, because the alternative is a refusal and a snap-back; drawn
   * but not cut for the GM, because clipping them would be a rule the server
   * does not have.
   */
  enforced?: boolean;
  /**
   * Draw the reach circle around the token? Since 11.10.2026 only the GM's
   * view does (zlecenie MG): a ring of „how far you may go" around a player's
   * own figure broke immersion. The player still gets red footprints and a
   * route cut at the budget — they learn the limit while dragging.
   */
  showReach?: boolean;
  /**
   * Metres of budget the participant could still buy by taking the trade the
   * system offers — absent when that trade is gone.
   *
   * Orientation only, exactly like the rest of this record: the route is drawn
   * a second colour that far, and *nothing here spends anything*. Taking the
   * trade is still a button in the action bar, and the server still books it.
   */
  extraMetres?: number;
  /** What the system calls that trade („Bieg"), for the label on the map. */
  extraLabel?: string;
  /** Co ten handel kosztuje, zdaniem systemu („Bieg zużyje Akcję", etap 54). */
  extraHint?: string;
}

/** Trasa do celu z budżetem już przyłożonym (`planWalkRoute`). */
interface WalkPlan {
  /** Cała trasa od figury do celu (albo do miejsca, gdzie się urwała). */
  points: ScenePoint[];
  /** Część trasy, którą Tura opłaca bez handlu. */
  walkable: ScenePoint[];
  truncated: boolean;
  metres: number;
  spent: number;
  complete: boolean;
  /** Metry gruntu całej trasy — z nich pas celu (etap 54). */
  fullMetres: number;
  /**
   * Trasa opłacona razem z drugim pasem (etap 54) — tylko gdy wychodzi poza
   * pierwszy pas, a budżet jest wymuszany; inaczej `null`.
   */
  extraWalk: { points: ScenePoint[]; complete: boolean } | null;
}

/**
 * Jedna pula odcisków butów: własna warstwa i sprity zrobione w niej do tej
 * pory (`visible` mówi, ile jest w użyciu).
 *
 * Pule są trzy i **żadna nie pożycza sprite'ów sąsiadce**, bo trzy ślady bywają
 * na ekranie naraz: trasa pod kursorem, ziemia pod idącą figurą i poświata,
 * która przeżywa marsz o kilka sekund. Do 12.09 pula była jedna i wystarczała,
 * bo poświata była linią — od chwili, gdy i ona jest odciskami, jedna pula
 * znaczyłaby, że najechanie myszą kasuje ślad dopiero co przebytej drogi.
 *
 * Sprity, nie `Graphics`: każdy odcisk jest obróconym, odbitym i zabarwionym
 * obrazkiem, a pula da się użyć klatka po klatce — czego przerysowywana ścieżka
 * nie potrafi. Czysto malarska, więc `eventMode = 'none'` (pułapka z 27i:
 * warstwa bez tego staje między kursorem a żetonami).
 */
class FootprintPool {
  readonly layer = new Container();
  private readonly prints: Sprite[] = [];

  constructor() {
    this.layer.eventMode = 'none';
  }

  /** Odcisk z puli — robiony przy pierwszym użyciu, potem tylko przecelowywany. */
  at(index: number, texture: Texture): Sprite {
    const existing = this.prints[index];
    if (existing) return existing;
    const print = new Sprite(texture);
    print.anchor.set(0.5);
    this.layer.addChild(print);
    this.prints[index] = print;
    return print;
  }

  hide(): void {
    for (const print of this.prints) print.visible = false;
  }
}

/**
 * Owns the Pixi Application and the scene display list. React only calls
 * `init` / `setScene` / `destroy` — rendering never goes through React state,
 * so chat re-renders cannot touch the canvas or the viewport transform.
 *
 * Layer order (stage 04): background → grid. Later stages append containers:
 * drawings → tokens → lighting → fog → UI overlay.
 */
const APPROACH_NO_ROUTE_NOTE = 'Postać nie widzi drogi do celu.';
const APPROACH_SHORT_NOTE = 'Postać nie doszła na wyciągnięcie ręki.';
/** Klik w otwór z daleka bez zaznaczonej postaci (20.12.2026, decyzja MG). */
const OPENING_PICK_NOTE = 'Zaznacz postać, która ma tam podejść.';
/** Zaznaczone zwierzę nie idzie do klamki (20.12.2026, decyzja MG). */
const OPENING_ANIMAL_NOTE = 'Zwierzę nie podejdzie do klamki — zaznacz postać.';
/** Zaznaczone zwierzę nie idzie handlować, leczyć ani rozbrajać (20.12.2026, decyzja MG). */
const APPROACH_ANIMAL_NOTE = 'Zwierzę tego nie zrobi — zaznacz postać.';
/** Ilu najbliższym polom „podejdź sam” liczy trasę, zanim wybierze. */
const APPROACH_CANDIDATES_TRIED = 8;

/**
 * Klik w podłoże (etap 70d): `screen` — gdzie kliknięto (okienko strefy staje
 * przy kursorze), `zoneWaived` — „Wejdź mimo to” z tego okienka.
 */
interface WalkClickOptions {
  screen?: ScenePoint;
  zoneWaived?: boolean;
  /** „Podejdź sam” (20.12.2026): marsz kończy się akcją, po którą figura szła. */
  landing?: LandingIntent;
}

export class MapRenderer {
  /** Reports background loading (preview, bytes so far); null once it is over. */
  onBackgroundLoad: ((load: BackgroundLoad | null) => void) | null = null;
  /** Streams drag positions; `final` marks the drop (authoritative snap). */
  onTokenMove:
    | ((
        tokenId: string,
        x: number,
        y: number,
        final: boolean,
        path?: ScenePoint[],
        extra?: boolean,
        /** Lądowanie przeciągnięcia ręką, nie marszu (05.11.2026). */
        dragged?: boolean,
      ) => void)
    | null = null;
  /** Right-click on a token; coordinates are browser client px (for the menu). */
  onTokenMenu: ((tokenId: string, clientX: number, clientY: number) => void) | null = null;
  /**
   * Plain click on the map (world px) — used by token placement mode. Returns
   * whether the click was consumed: from stage 16e the same click may mean
   * „walk here", and exactly one of the two has to win it.
   */
  onMapClick: ((x: number, y: number) => boolean) | null = null;
  /**
   * Prawy klik w mapę poza figurą (world px i client px) — przed odznaczeniem.
   * Zwraca, czy klik zużyto (04.11.2026: prawy klik w auto pościgu = jego menu).
   */
  onMapContextMenu: ((x: number, y: number, clientX: number, clientY: number) => boolean) | null =
    null;
  /** MG puścił przeciągnięte auto (etap 65b) — środek bryły po przycięciu do pasa. */
  onVehicleMove: ((sceneVehicleId: string, x: number, y: number) => void) | null = null;
  /** MG puścił krawędź pasa jezdni (kreator pościgu, 03.11) — nowy pas w kratkach. */
  onRoadBandChange: ((road: { from: number; to: number }) => void) | null = null;
  /**
   * Czy gracz może ciągnąć to auto (65c): `false` — nie, `null` — bez limitu
   * (poza walką), liczba — budżet tury kierowcy w pikselach sceny. MG ciągnie
   * każde auto bez pytania.
   */
  vehicleDragRule: ((vehicle: SceneVehicleView) => number | null | false) | null = null;
  /** The steered token changed (stage 16e); null means nothing is selected. */
  onSelectionChange: ((tokenId: string | null, reason: SelectionChange) => void) | null = null;
  /**
   * Klik w figurę, której ten widz nie prowadzi (31.08) — pasek ma ją opisać,
   * nikt nie bierze jej do ręki. Osobny callback, nie `onSelectionChange`
   * z nowym powodem, bo tamten mówi o **sterowaniu**, a to jest jego brak.
   */
  onTokenPreview: ((tokenId: string) => void) | null = null;
  /**
   * Ramka zamknięta na pustym tle (etap 35) — lista figur, które w niej stanęły.
   *
   * Renderer podaje **wyłącznie te, którymi ten widz może sterować**: ma pod
   * ręką `movableTokens`, a wołający nie. Stąd „gracz z ramką na całą mapę
   * dostaje pod kontrolę wyłącznie swoje figury" jest zdaniem o tej jednej
   * linijce filtra, a nie o sześciu sprawdzeniach rozsypanych po operacjach.
   */
  onGroupSelect: ((tokenIds: string[]) => void) | null = null;
  /** `Shift`+klik w figurę: dołóż ją do zaznaczenia albo odejmij (etap 35). */
  onGroupToggle: ((tokenId: string) => void) | null = null;
  /**
   * Ping w to miejsce (etap 35). `pull` znaczy „i przyciągnij tam widok" —
   * renderer o uprawnieniach nie wie nic, przekazuje sam gest.
   */
  onPing: ((x: number, y: number, pull: boolean) => void) | null = null;
  /** Alt+przeciągnięcie figury: postaw jej kopię tam, gdzie ją upuszczono. */
  onTokenDuplicate: ((tokenId: string, x: number, y: number) => void) | null = null;
  /**
   * Zdanie o marszu do kanału komunikatów (etap 55; do 55 notka na czacie):
   * odmowa bez `tone`, „kliknij jeszcze raz”, postój i przerwanie z `warn`,
   * `null` — figura ruszyła albo cel odwołany, więc zdanie już nie obowiązuje.
   */
  onWalkNote: ((text: string | null, tone?: 'warn', fades?: boolean) => void) | null = null;
  /**
   * Zgoda serwera na trasę marszu gracza (etap 52, `token:walk`) — `null`, gdy
   * wolno iść, albo zdanie odmowy. Pytana przed pierwszym krokiem, bo klatek
   * marszu bez zatwierdzonej trasy serwer gracza nie przyjmuje. MG nie pyta.
   */
  onWalkApprove:
    ((tokenId: string, route: ScenePoint[], extra: boolean) => Promise<string | null>) | null =
    null;
  /**
   * Okienko strefy (etap 70d): klik w zauważoną strefę (`route` null — przed
   * odmową i planem) albo trasa przez nią do punktu za nią (`route` — położenia
   * figury od startu). `true` — `MapArea` otworzyło pytanie i marszu nie ma;
   * „Wejdź mimo to” wraca przez `walkToWaived`. Mapa nie wie, co to strefa.
   */
  onWalkZoneAsk:
    | ((ask: {
        tokenId: string;
        goal: ScenePoint;
        route: readonly ScenePoint[] | null;
        screen: ScenePoint | null;
      }) => boolean)
    | null = null;
  /**
   * Czy przez tę figurę nie da się przejść (etap 52) — rozstrzyga system gry
   * (leżącego bez przytomności się przekracza). Bez niego: każda figura spoza
   * drużyny. Na zajętym polu nie staje się nigdy. Ustawia `MapArea`.
   */
  figureBlocksPassage: ((token: TokenView) => boolean) | null = null;
  /**
   * Czy figura to zwierzę (pies gracza, etap 83) — takie nie podchodzi samo
   * do klamki (20.12.2026). Rozstrzyga karta, więc ustawia `MapArea`.
   */
  isAnimalToken: ((token: TokenView) => boolean) | null = null;
  /**
   * A march began (token id) or ended (null) — the caller watches for
   * interruptions. `previewed`: the march set off from a drawn route (etap 54:
   * only in the figure's turn), which is what teaches the footprint legend.
   */
  onWalkStateChange: ((tokenId: string | null, previewed?: boolean) => void) | null = null;
  /**
   * Podgląd trasy pod kursorem pojawił się albo zniknął (#69, T8b) — figura,
   * której to trasa, albo null. Ślady stóp nie mają podpisu (decyzja MG
   * z 23.08), więc legendę dla nowego gracza pokazuje mapa nad płótnem.
   */
  onWalkPreview: ((tokenId: string | null) => void) | null = null;
  private walkPreviewFor: string | null = null;
  /** „Turn this figure by hand" (stage 27j) — the knob on the selection ring. */
  onTokenFacing: ((tokenId: string, facing: number) => void) | null = null;
  /** Double-click on a token — opens its character sheet (stage 08). */
  onTokenActivate: ((tokenId: string) => void) | null = null;
  /**
   * Click on a token while the crosshair is armed (stage 16).
   *
   * Niesie też pozycję kliknięcia — od 31.08 zaraz po wskazaniu celu wyskakuje
   * przy kursorze wybór Celowania, a renderer jest jedynym, kto wie, gdzie ten
   * kursor był (ta sama umowa, co przy `onTokenMenu`).
   */
  onTokenTarget: ((tokenId: string, clientX: number, clientY: number) => void) | null = null;
  /**
   * Klik celownika w stos figur (03.11, zlecenie MG): pod kursorem stoi więcej
   * niż jeden cel, więc zamiast strzelać w figurę z wierzchu mapa pyta, w którą.
   * `tokenIds` idą od klikniętej (wierzch stosu); bez tego wywołania — albo bez
   * słuchacza — klik idzie do `onTokenTarget` jak dawniej.
   */
  onTokenTargetChoice: ((tokenIds: string[], clientX: number, clientY: number) => void) | null =
    null;
  /**
   * Grot figury poszedł za celownikiem albo wrócił (03.10) — `facing: null`
   * znaczy „już nie celuje”. Woła się przy każdej zmianie, a dławi nadawca
   * (`reportTokenAim`), bo to on wie, kiedy ostatnio coś poszło do stołu.
   */
  onAimFacing: ((tokenId: string, facing: number | null) => void) | null = null;
  /** The local ruler changed; null means the measurement ended. */
  onRulerChange: ((points: ScenePoint[] | null) => void) | null = null;
  /** A fog stroke/rectangle is being drawn (preview); null ends the gesture. */
  onFogPreview: ((shape: FogShape | null) => void) | null = null;
  /** The GM finished a fog gesture — send it to the server. */
  onFogPaint: ((shape: FogShape) => void) | null = null;
  /** Click on the map with the note tool armed (world px). */
  onNotePlace: ((x: number, y: number) => void) | null = null;
  /** Click on an existing GM note pin. */
  onNoteActivate: ((noteId: string) => void) | null = null;
  /** Klik w mapę z uzbrojonym narzędziem miejsca startu (world px, 11.09). */
  onSpawnPlace: ((x: number, y: number) => void) | null = null;
  /** A drawing gesture finished — send it to the server (stage 17b). */
  onDrawingCreate: ((shape: DrawingShape) => void) | null = null;
  /** Click with the text tool armed: the caller asks for the words (world px). */
  onDrawingTextPlace: ((x: number, y: number) => void) | null = null;
  /** A wall chain was closed — send its points to the server (stage 18a). */
  onWallChain: ((points: ScenePoint[]) => void) | null = null;
  /** Click on a door or window glyph — open or close it. */
  onOpeningToggle: ((wallId: number) => void) | null = null;
  /** Click with the light tool armed: place a lamp, or retune the one here. */
  onLightPlace: ((x: number, y: number) => void) | null = null;
  onAccessPointPlace: ((x: number, y: number) => void) | null = null;
  /** Clicking a socket with no tool armed: the GM edits it, a player jacks in. */
  onAccessPointOpen: ((id: number) => void) | null = null;
  /** Click on a lamp marker with no tool armed — switch it on or off. */
  onLightToggle: ((lightId: number) => void) | null = null;
  /** A cover rectangle was dragged out (stage 16c) — world pixels. */
  onCoverRect: ((rect: { x: number; y: number; width: number; height: number }) => void) | null =
    null;
  /**
   * Click on a cover with no tool armed (stage 16c) — „ostrzelaj samochód".
   *
   * Returns whether the click was consumed, exactly like `onMapClick`: with no
   * weapon in hand a car is scenery and the click has to fall through to the
   * walk planner underneath.
   */
  onCoverClick: ((coverId: number) => boolean) | null = null;
  /** A defended-zone rectangle was dragged out (stage 26f) — world pixels. */
  onZoneRect: ((rect: { x: number; y: number; width: number; height: number }) => void) | null =
    null;
  /**
   * Zaznaczono obiekt scenerii na uzbrojonej warstwie (etap 27k). Renderer
   * maluje obrys sam; wywołanie jest po to, żeby store i pasek narzędzi
   * wiedziały, co `Delete` skasuje.
   */
  onSceneSelect: ((ref: SceneObjectRef | null) => void) | null = null;
  /** Dwuklik w obiekt: otwórz jego kartę tam, gdzie taka istnieje. */
  onSceneActivate: ((ref: SceneObjectRef) => void) | null = null;
  /** Obiekt pod kursorem — służy wyłącznie podpowiedzi pod paskiem narzędzi. */
  onSceneHover: ((ref: SceneObjectRef | null) => void) | null = null;
  /**
   * Uchwyt puszczony (etap 27l): obiekt ma stanąć tam, gdzie pokazuje kształt.
   *
   * Renderer nie wysyła niczego sam — to samo rozdzielenie, które ma reszta
   * gestów mapy: renderer wie, gdzie jest kursor, a wywołujący wie, którym
   * zdarzeniem się to zapisuje.
   */
  onSceneTransform: ((ref: SceneObjectRef, shape: SceneObjectShape) => void) | null = null;

  private readonly app = new Application();
  private viewport: Viewport | null = null;
  private readonly background = new Sprite();
  /** Scena pościgu (etap 65b): bieżnia zamiast tła i auta pod figurami. */
  private readonly chase = new ChaseLayer();
  /** Termowizja (etap 75b): obwódki ciepła, sygnatury i „?” nad zasłoną ciemności. */
  private readonly thermal = new ThermalLayer();
  /** Piki Radaru/Sonaru (etap 79h1, G10) — strzałka przy figurze posiadacza. */
  private readonly radar = new RadarLayer();
  /**
   * Drugi klik dwukliku w figurę otworzył kartę (21.11.2026) — ten sam gest
   * nie jest już klikiem w mapę. Bez tego puszczenie dwukliku na figurze
   * w fotelu szło do `onMapClick` jako klik w auto.
   * Żyje jeden gest: zeruje go każde następne naciśnięcie i `clicked`.
   */
  private tokenActivateSpent = false;
  /** Auto ciągnięte przez MG (65b): skąd chwycone i czy już ruszyło. */
  private vehicleGrab: {
    id: string;
    start: ScenePoint;
    offset: ScenePoint;
    moved: boolean;
    /** Budżet kierowcy w pikselach (65c); `null` — bez limitu (MG, poza walką). */
    limitPx: number | null;
  } | null = null;
  /** Uchwyty pasa jezdni u MG (kreator pościgu, 03.11) i krawędź w ręku. */
  private chaseBandEdit = false;
  /** Szerokość mapy zasłonięta oknem z prawej (`frameScene`), w pikselach ekranu. */
  private frameInsetPx = 0;
  /**
   * Część mapy zasłonięta oknem Sieci (70f pkt 1, 14.11), w pikselach ekranu —
   * granica kamery z tej strony rośnie o tyle, żeby kadr urządzenia przy
   * krawędzi sceny wyjechał spod okna. W odróżnieniu od `frameInsetPx` nie
   * rusza `worldWidth`: mała scena ma zostać na środku, jak stała.
   */
  private sideInsetPx = { left: 0, right: 0 };
  private bandGrab: { edge: 'from' | 'to' } | null = null;
  private readonly grid = new Graphics();
  /** Kontrastowa siatka przy otwartym edytorze sceny (12.09) — patrz `map/grid-style.ts`. */
  private gridContrast = false;
  /** Public drawings: map content, so they sit under the tokens (stage 17b). */
  private readonly drawLayer = new Container();
  /** GM-layer drawings — above the fog, next to the note pins. */
  private readonly gmDrawLayer = new Container();
  private readonly drawNodes = new Map<number, Container>();
  /**
   * Czym namalowano węzeł rysunku — kształt, styl i warstwa w jednym napisie
   * (etap 27l). Porównanie napisów zamiast pola po polu, bo kształtów jest
   * cztery i każdy ma inne pola; koszt to jedno `JSON.stringify` na rysunek
   * przy zdarzeniu, a zdarzenia przychodzą tylko wtedy, gdy ktoś coś zmienił.
   */
  private readonly drawSignatures = new Map<number, string>();
  /** The gesture in progress; never leaves the renderer until it is finished. */
  private readonly drawPreview = new Graphics();
  /**
   * Cover (stage 16c). Map content like the public drawings, so it sits *under*
   * the tokens — a figure crouching behind a car must not be hidden by the car
   * — and under the fog, which conceals it exactly as it conceals the map.
   */
  private readonly coverLayer = new Container();
  private readonly coverGraphics = new Graphics();
  private readonly smokeLayer = new Container();
  private readonly smokeGraphics = new Graphics();
  /** One label per cloud („Dym −4"), kept in step with the rows. */
  private readonly smokeLabels = new Map<number, Text>();
  /**
   * Defended zones (stage 26f). Under the tokens like the covers and the smoke:
   * the point of the layer is showing *who is standing in it*, and burying the
   * figure would cost exactly that.
   */
  private readonly zoneLayer = new Container();
  private readonly zoneGraphics = new Graphics();
  private readonly zoneLabels = new Map<number, Text>();
  /** Ikona urządzenia strefy (29.10) — dron; id strefy → sylwetka. */
  private readonly zoneGlyphSprites = new Map<number, { glyph: TokenGlyph; sprite: Sprite }>();
  private zoneGlyphs: ReadonlyMap<number, TokenGlyph> = new Map();
  /**
   * One node per cover — rectangle, bar and label („Samochód 18/25") — kept in
   * step with the rows. Its own node because each cover fades on its own: the
   * players see one only under the pointer (10.12.2026, `cover-reveal.ts`).
   */
  private readonly coverNodes = new Map<
    number,
    { node: Container; graphics: Graphics; label: Text; reveal: CoverRevealState }
  >();
  private readonly coverNodeLayer = new Container();
  /** Covers under the pointer on the last move — the ones to keep shown. */
  private coversHovered = new Set<number>();
  /** Płótno z nasłuchem `pointerleave` (zdejmowany w `destroy`). */
  private leaveCanvas: HTMLCanvasElement | null = null;
  private readonly rangeLayer = new Container();
  private readonly rangeGraphics = new Graphics();
  /**
   * Figury gracza leżą nad cudzymi (`zIndex`, 25.09) — stos na jednej kratce
   * jest dozwolony, a Pixi oddaje klik figurze z wierzchu, więc bez tego gracz,
   * którego figura leżała pod cudzą, nie mógł jej chwycić z mapy.
   */
  private readonly tokenLayer = new Container({ sortableChildren: true });
  /**
   * Figury urządzeń przejęte w Sieci przez tego gracza (10.12) — nad zasłoną
   * widoczności. Kamera stoi w wierzchołku własnego stożka, więc pół jej
   * figury leżało pod czernią; gracz i tak ma jej dane, więc nic nie wycieka.
   */
  private readonly operatedLayer = new Container({ sortableChildren: true });
  /** Kierunek figury obracanej właśnie z belki (10.12) — wygrywa z serwerowym. */
  private readonly heldFacings = new Map<string, number>();
  private readonly dragGhost = new Graphics();
  /**
   * Shots, blasts and floating numbers (stage 27i).
   *
   * Above the figures — a muzzle flash belongs in front of the man holding the
   * gun — and below the light, the fog and the field of view, which is not a
   * detail: an effect that survived the server's filter can still be standing
   * in a corner this viewer has gone dark on, and it has to be swallowed by the
   * same sheet that swallows the floor there.
   */
  private readonly fx = new MapFxLayer();
  /**
   * The coloured glow of lamps this viewer can see (stage 18b) — above the
   * tokens, so a torch warms the figure holding it, and below the darkness
   * cover, which trims whatever the glow spills past a corner.
   */
  private readonly lightLayer = new Container();
  private readonly glowNodes: Graphics[] = [];
  /** One clip per glow — the GM's lamps are cut to what the walls let out. */
  private readonly glowMasks: Graphics[] = [];
  private readonly fogLayer = new Container();
  private readonly fogSprite = new Sprite();
  /** Off-stage container rendered into `fogTexture`; scaled down for memory. */
  private readonly fogScratch = new Container();
  private readonly fogCover = new Graphics();
  /** One Graphics per run of same-mode shapes — blend mode lives on the node. */
  private readonly fogPasses: Graphics[] = [];
  private fogTexture: RenderTexture | null = null;
  /** Okienka własnych figur, tak jak siedzą w ostatnio złożonej mgle (12.09). */
  private fogPeepKey = '';
  /** Gradient okienka — jedna kanwa na cały renderer, patrz `fogPeepTexture`. */
  private fogPeepTex: Texture | null = null;
  /** Po jednym sprite'cie na własną figurę; nadmiar chowa się, nie kasuje. */
  private readonly fogPeepSprites: Sprite[] = [];
  /** Walls and door glyphs — GM only, above the fog like the note pins. */
  private readonly wallLayer = new Container();
  private readonly wallGraphics = new Graphics();
  private readonly openingNodes = new Map<number, Container>();
  /**
   * The player's field of view, composited exactly like the fog: a black sheet
   * with the polygons erased out of it.
   */
  private readonly visionLayer = new Container();
  private readonly visionSprite = new Sprite();
  private readonly figureSprite = new Sprite();
  private readonly figureScratch = new Container();
  private readonly figureCover = new Graphics();
  private readonly figureCutout = new Graphics();
  private figureTexture: RenderTexture | null = null;
  private lastFigurePolygons: ScenePoint[][] | null = null;
  private readonly visionScratch = new Container();
  private readonly visionCover = new Graphics();
  private readonly visionCutout = new Graphics();
  private visionTexture: RenderTexture | null = null;
  /**
   * The unlit part of what this viewer can see (stage 18b): the light mask drawn
   * back over the holes the polygons punched, so only the *lit* part of the field
   * of view ends up transparent. A one-pixel-per-cell canvas scaled up with
   * linear filtering, which is what gives a light a soft edge for free.
   */
  private readonly unlitSprite = new Sprite();
  /** One pixel per mask cell — the levels as they came off the wire. */
  private unlitCellCanvas: HTMLCanvasElement | null = null;
  /** The same thing blown up and blurred; this is what the texture shows. */
  private unlitCanvas: HTMLCanvasElement | null = null;
  private unlitTexture: Texture | null = null;
  /**
   * What the party already walked (stage 18c), drawn as a partial `erase`: an
   * explored cell has its cover lifted to `DIM_COVER_ALPHA` instead of being
   * cleared, so a remembered room reads as the map seen once rather than as the
   * map being looked at. Same one-pixel-per-cell canvas trick as the unlit
   * sheet, which also gives the boundary of the memory a soft edge.
   *
   * Deliberately drawn *after* the unlit sheet: an area you have explored stays
   * on the plan even when you are standing in it in the dark. You remember the
   * shape of the room you cannot currently see.
   */
  private readonly exploredSprite = new Sprite();
  private exploredCanvas: HTMLCanvasElement | null = null;
  private exploredTexture: Texture | null = null;
  private lastExploration: ExplorationMask | null = null;
  /**
   * The GM's overrides over dynamic vision (stage 18c), composited last: they
   * outrank the walls, the light and the memory, exactly as they do on the
   * server when it decides which tokens a player may receive.
   */
  private readonly overridePasses: Graphics[] = [];
  private visionOverrides: FogShapeView[] = [];
  /** Lamp markers — GM only, above the fog like the walls they usually accompany. */
  private readonly lightMarkerLayer = new Container();
  private readonly netPointLayer = new Container();
  private readonly netPointNodes = new Map<number, Container>();
  private lastAccessPoints: AccessPointMarker[] = [];
  /** Gniazda znalezione Skanerem, póki leżą pod zasłoną gracza (12.12). */
  private readonly scannedLayer = new Container({ eventMode: 'none' });
  private readonly scannedNodes = new Map<number, Container>();
  private readonly lightNodes = new Map<number, Container>();
  private readonly noteLayer = new Container();
  private readonly noteNodes = new Map<string, Container>();
  private readonly overlayLayer = new Container();
  private readonly rulerGraphics = new Graphics();
  /** The reach circle and the trail of a drag in progress (stage 14c). */
  private readonly moveGraphics = new Graphics();
  private moveText: Text | null = null;
  private moveAllowance: MoveAllowance | null = null;
  private readonly tokenNodes = new Map<string, TokenNode>();
  /** tokenId → may the local user drag it (GM or owner). */
  private readonly movableTokens = new Map<string, boolean>();
  /** Figury przejęte w Sieci (70b): do zaznaczenia, ale bez uchwytu obrotu. */
  private operatedTokens: ReadonlySet<string> = new Set();
  private drag: DragState | null = null;
  /**
   * Czy ten widz ma na tej mapie związane ręce („Ruch graczy: Stop", 12.09,
   * etap 45).
   *
   * Prawdę rozstrzyga serwer przy `token:move` (`MOVE_LOCKED`) — tutaj chodzi
   * o to, żeby figura nie ruszyła się nawet na chwilę i nie wracała skokiem
   * z odmowy. MG nie jest tym związany nigdy.
   */
  private get moveLocked(): boolean {
    return !this.viewerIsGm && this.scene?.playerMove === 'stop';
  }
  /**
   * MG w trwającej walce (runda 1+) prowadzi jedną figurę (etap 50b, decyzja
   * MG z 10.10 wzorem Foundry).
   *
   * Każda inna figura zachowuje się wtedy jak cudza u gracza: klik z bronią
   * w ręku to cel (bez `Alt`), bez broni — podgląd w pasku. Przeciągnąć dalej
   * można każdą, a zaznaczenie zmienia się tylko świadomie: tura NPC-a, portret
   * na pasie inicjatywy, menu figury, `Shift`, ramka, `Tab`. Ustawia `MapArea`.
   */
  private steerLock = false;
  /**
   * Kiedy ostatnio powiedziano temu graczowi, że mapa jest zamknięta.
   *
   * Zdanie pada raz na chwyt, nie raz na klatkę: `onDragMove` leci
   * kilkadziesiąt razy na sekundę, a czat z sześćdziesięcioma kopiami tego
   * samego zdania byłby gorszy niż brak wyjaśnienia.
   */
  private moveLockNotedAt = 0;
  /** Kiedy ostatnio powiedziano graczowi, że figury się nie przeciąga (etap 52). */
  private dragRefusedNotedAt = 0;
  /** Trasa czeka na zgodę serwera — drugi klik nie zaczyna drugiego marszu. */
  private walkPending = false;
  /**
   * Cel wskazany pierwszym kliknięciem (etap 52; od etapu 54 tylko w turze
   * figury, gdy cel leży poza zielonym pasem): podgląd trasy stoi na nim,
   * a drugi klik w to samo pole rusza figurę. Klik gdzie indziej przestawia
   * cel, `Esc`, prawy klik w puste i zmiana figury go zdejmują.
   */
  private walkTarget: ScenePoint | null = null;
  /** Podpowiedź „kliknij jeszcze raz” pada raz na wczytanie strony. */
  private walkConfirmNoted = false;
  private scene: SceneView | null = null;
  private sceneId: string | null = null;
  private backgroundUrl: string | null = null;
  /** Stops the byte count of a map nobody waits for any more (scene changed). */
  private backgroundFetch: AbortController | null = null;
  private destroyed = false;
  /** Ruler tool armed: the map measures instead of panning. */
  private rulerMode = false;
  /** Waypoints of the measurement in progress; the last one follows the pointer. */
  private rulerPoints: ScenePoint[] | null = null;
  /** Crosshair armed by „Atakuj": the next token click reports a target. */
  private targeting = false;
  /** Note tool armed: the next click on empty map drops a pin. */
  private notePlacing = false;
  /** Narzędzie miejsca startu: następny klik w mapę wyznacza punkt (11.09). */
  private spawnPlacing = false;
  /** Czy kamera jest zamknięta w granicach mapy (gracz) — patrz `setCameraLocked`. */
  private cameraLocked = false;
  /**
   * Pilnuje, żeby płótno miało rozmiar swojego gospodarza (zlecenie MG, 12.09).
   *
   * `resizeTo` Pixi słucha **wyłącznie** `window.resize` — nie obserwuje
   * elementu, choć się nim mierzy. Mapa siedzi między dwoma paskami, które
   * zmieniają szerokość bez ruszania oknem (lewy HUD się zwija, prawy panel ma
   * uchwyt), więc po każdym takim ruchu płótno zostawało w starym rozmiarze,
   * a w odsłoniętym pasie świeciła kratka z CSS-a `.map-area`.
   */
  private hostResize: ResizeObserver | null = null;
  /** Gospodarz płótna i jego lewy górny róg na stronie — do trzymania kadru (#70). */
  private host: HTMLElement | null = null;
  private hostCorner: { left: number; top: number } | null = null;
  /** Fog brush settings; `armed` decides whether a drag paints. */
  private fogBrush: FogBrushSettings = {
    armed: false,
    mode: 'reveal',
    shape: 'brush',
    radius: 120,
  };
  /** Fog gesture in progress: brush samples, or the rectangle's origin. */
  private fogStroke: ScenePoint[] | null = null;
  private fogRectStart: ScenePoint | null = null;
  private fogRectEnd: ScenePoint | null = null;
  /** Drawing tool settings; `armed` decides whether a drag draws. */
  private draw: DrawSettings = {
    armed: false,
    tool: 'pencil',
    style: { color: '#22d3ee', width: 6, filled: false },
    gmOnly: false,
    fontSize: 48,
  };
  /** Eraser armed: a click reports the world point, the caller picks the shape. */
  /** Drawing gesture in progress: freehand samples, or the drag's two corners. */
  private drawPoints: ScenePoint[] | null = null;
  private drawStart: ScenePoint | null = null;
  private drawEnd: ScenePoint | null = null;
  private lastFog: FogState | null = null;
  private lastFogPending: FogShape | null = null;
  private fogIsGm = false;
  /** Labels drawn on the overlay layer — rebuilt on every redraw. */
  private readonly overlayTexts: Text[] = [];
  private readonly rangeTexts: Text[] = [];
  /** Last overlay input, so a zoom can redraw at the new screen scale. */
  private lastRulers: RulerLine[] = [];
  private lastRingCentre: ScenePoint | null = null;
  private lastRings: RangeRing[] = [];
  private lastNotes: MapNoteView[] = [];
  /** Znacznik miejsca startu drużyny — rysowany wyłącznie u MG (11.09). */
  private spawnNode: Container | null = null;
  private lastSpawn: ScenePoint | null = null;
  private lastWalls: WallView[] = [];
  private lastOpenings: WallView[] = [];
  private lastVisionPolygons: ScenePoint[][] = [];
  private visionActive = false;
  private lastLightMask: LightMask | null = null;
  /** Ile kratek noktowizji ma narysowana zasłona — dla haka E2E. */
  private unlitNightCells = 0;
  private lastGlows: RenderGlow[] = [];
  private lastLights: LightMarker[] = [];
  /** Wall tool settings; `armed` decides whether a click traces or erases. */
  private wall: WallSettings = { armed: false, kind: 'wall', snapGrid: true };
  /** The chain being traced: confirmed points plus the one under the pointer. */
  private wallPoints: ScenePoint[] | null = null;
  private wallCursor: ScenePoint | null = null;
  /** Light tool settings; `armed` decides whether a click places or removes. */
  private light: LightSettings = { armed: false };
  private netPoint: AccessPointSettings = { armed: false };
  /** Cover tool settings (stage 16c); a drag draws, a click erases. */
  private cover: CoverSettings = { armed: false };
  /** Corners of the rectangle being dragged, null when no drag is in flight. */
  private coverRectStart: ScenePoint | null = null;
  private coverRectEnd: ScenePoint | null = null;
  private lastCovers: CoverView[] = [];
  private lastSmoke: SmokeView[] = [];
  /** Zone tool settings (stage 26f); a drag draws, a click erases. */
  private zone: ZoneSettings = { armed: false };
  private zoneRectStart: ScenePoint | null = null;
  private zoneRectEnd: ScenePoint | null = null;
  private lastZones: DefenseZoneView[] = [];
  private lastDrawings: DrawingView[] = [];
  /**
   * Zaznaczony i najechany obiekt scenerii (etap 27k) — lustro
   * `sceneSelectionStore`, tak jak `selectedTokenId` jest lustrem
   * `selectionStore`. Renderer trzyma własną kopię, bo maluje obrys w każdej
   * klatce przeskalowania, a store czyta React.
   */
  private sceneSelected: SceneObjectRef | null = null;
  private sceneHovered: SceneObjectRef | null = null;
  private readonly sceneSelectGraphics = new Graphics();
  /**
   * Kto patrzy — potrzebne wyłącznie po to, żeby gracz nie łapał obrysem cudzej
   * kreski. Uzupełniane z `setTokens`, które i tak niesie te dwa pola.
   */
  private viewerIsGm = false;
  private viewerId: string | null = null;
  /**
   * Ostatnie trafienie i jego czas — Pixi nie ma dwukliku, więc liczymy dwa
   * szybkie kliknięcia w ten sam obiekt (tak samo jak otwieranie karty figury).
   */
  private lastScenePick: { ref: SceneObjectRef; at: number } | null = null;
  /**
   * Czy `pointerdown` już zużył ten klik na zaznaczenie.
   *
   * Potrzebne dla **notatek**: pinezka stawia się w `clicked`, a nie w
   * `pointerdown`, więc bez tej flagi klik w istniejącą pinezkę zaznaczyłby ją
   * i od razu wbił obok drugą. Zerowane na początku każdego `pointerdown`, więc
   * gest przerwany przeciągnięciem niczego nie zostawia na potem.
   */
  private layerPickSpent = false;
  /**
   * Gdzie zaczął się gest na warstwie rysowanej przeciągnięciem i co pod nim
   * leżało. Prostokąt osłony, strefy i kształt rysunku powstają z **ruchu**, a
   * krótkie kliknięcie w istniejący obiekt ma go zaznaczyć — więc decyzja
   * zapada dopiero przy puszczeniu przycisku (patrz `tapPick`).
   */
  private dragPick: { ref: SceneObjectRef; at: ScenePoint } | null = null;
  /**
   * Trwające przeciąganie uchwytu zaznaczonego obiektu (etap 27l).
   *
   * `base` to kształt sprzed gestu, `current` to jego podgląd — obrys idzie za
   * kursorem, a obiekt przeskakuje dopiero na puszczenie przycisku. Podgląd
   * zamiast ruchu na żywo z tego samego powodu, dla którego trasa figury jest
   * podglądem: przesunięcie ściany o piksel to przeliczenie widoczności całej
   * sceny na serwerze, więc dwadzieścia razy na sekundę byłoby dwadzieścia
   * razy za dużo.
   */
  private sceneDrag: {
    ref: SceneObjectRef;
    handle: SceneHandleId;
    origin: ScenePoint;
    base: SceneObjectShape;
    current: SceneObjectShape;
    /** Rysunki wolno przesuwać, ale nie skalować — ścieżki nie da się rozciągnąć. */
    moveOnly: boolean;
  } | null = null;
  /**
   * The tools whose click is answered on `pointerdown` and ends in a `return`
   * there — walls, lamps, sockets, covers and zones. `viewport` still emits
   * `clicked` on the release of that very gesture, so every one of them has to
   * be named here or the click is spent twice: once on the tool, once on the
   * game underneath. That was bug #8 of the 08.08 combat session — erasing a
   * wreck sent the selected figure marching out of its turn budget, and erasing
   * a car loaded the dice cup with an attack on it. Covers were the tool that
   * showed it; zones (stage 26f) and sockets (stage 26b) arrived later with the
   * same shape and the same hole.
   *
   * The brush-like tools (ruler, fog, drawing, eraser) are **not** here: their
   * gesture ends on pointerup, and `clicked` refuses them a few lines further
   * down instead.
   */
  private get toolSpentThisClick(): boolean {
    return (
      this.wall.armed ||
      this.light.armed ||
      this.netPoint.armed ||
      this.cover.armed ||
      this.zone.armed
    );
  }
  /**
   * „A map tool owns the pointer" — every tool, brushes included. The wider
   * half of the same rule: while one of these is in hand the pointer is not
   * aiming, not planning a walk and not picking figures up, because that
   * gesture is already spoken for. Four places asked this question with four
   * hand-written lists before the repair session of 22.08, and three of them
   * had drifted — which is how the cover tool ended up drawing a route under
   * the cursor and dragging the figure it was erasing scenery around.
   */
  private get mapToolArmed(): boolean {
    return (
      this.rulerMode ||
      this.notePlacing ||
      this.spawnPlacing ||
      this.fogBrush.armed ||
      this.draw.armed ||
      this.toolSpentThisClick ||
      // Kubek w dłoni (17.10): ruch wskaźnika potrząsa kośćmi, nie wskazuje mapy.
      this.cupHeld
    );
  }
  /**
   * Czy kursor niesie teraz `Alt`, czyli czy klik w podłogę byłby pingiem.
   *
   * Wyłącznie po to, żeby mapa nie rysowała trasy marszu, której ten klik nie
   * wykona — ping sam z siebie nie potrzebuje żadnego stanu.
   */
  private pingArmed = false;
  /** Ticker phase for flickering lamps — renderer-side, never a network event. */
  private flickerPhase = 0;
  private hasFlicker = false;
  /** The token this viewer steers (stage 16e); mirrors `selectionStore`. */
  private selectedTokenId: string | null = null;
  /**
   * „May a token stand here?", injected by the caller (stage 16e).
   *
   * The renderer deliberately never learns what makes a point passable. The GM
   * hands in a predicate reading real walls, a player one reading their own
   * field of view and the party's memory, and neither shape reaches this file —
   * the same bargain `planWalk` strikes in `shared`, one layer down.
   */
  private walkPassable: WalkPassable | null = null;
  /** Edge test for callers whose obstacles are lines (the GM's walls). */
  private walkCanStep: WalkStep | undefined = undefined;
  /**
   * The floor the server itself holds a player to on the drop (painted fog,
   * 13.09.2026), or undefined where it holds them to none. Unlike
   * `walkPassable` it also guards the landings snapped off a planned route.
   */
  private walkEnforcedFloor: WalkPassable | undefined = undefined;
  /** Why this token may not walk at all („Powalony"), or null when it may. */
  private walkRefusal: string | null = null;
  /** Ręka trzyma kubek z kośćmi — patrz `setCupHeld`. */
  private cupHeld = false;
  /** The route under the cursor and the march, drawn above everything. */
  private readonly walkGraphics = new Graphics();
  /**
   * Footprints along that route (repair session 23.08) — the plan under the
   * cursor, drawn before a single metre is walked.
   */
  private readonly routePrints = new FootprintPool();
  private footprintTexture: Texture | null = null;
  /**
   * Odciski **za** figurą, która właśnie idzie albo jest ciągnięta (12.09).
   *
   * Marsz i ciągnięcie wykluczają się nawzajem — trasy pod kursorem nie ma,
   * gdy figura jest w drodze (`drawWalkPreview` wychodzi na `this.march`), a
   * `updateWalkHover` odpuszcza przy `this.drag` — więc dzielą jedną pulę.
   */
  private readonly trailPrints = new FootprintPool();
  /**
   * Ta sama droga, już przebyta: ślad dogasający po zatrzymaniu figury.
   *
   * Osobna pula, bo to jedyne dwa ślady, które **naprawdę** stoją na mapie
   * naraz: marsz kończy się, poświata gaśnie pięć sekund, a gracz w tym czasie
   * zdąży złapać drugą figurę myszą.
   */
  private readonly fadingPrints = new FootprintPool();
  /**
   * The floor the turn can still pay for (stage 27j).
   *
   * Its own layer under the route, because the two answer different questions
   * and change at different rates: the shading moves when the figure or its
   * budget does, the route moves with every pointer event.
   */
  private readonly reachGraphics = new Graphics();
  /** Cells the shading was computed for, keyed like `walkHover`. */
  private reach: { key: string; cells: ScenePoint[] } | null = null;
  /**
   * The line a finished march leaves behind, and how much of its life is left.
   *
   * Kept as geometry rather than as a fading `Graphics.alpha` so a second march
   * can start while the first is still fading without the two sharing a dial.
   */
  private trail: {
    points: ScenePoint[];
    half: number;
    life: number;
    /**
     * Metrów gruntu, za którymi marsz przestał się mieścić w Turze — albo
     * `null`, gdy mieścił się cały (poza walką zawsze).
     *
     * Trzymane razem z geometrią, bo poświata przeżywa marsz, a budżet Tury
     * przez te pięć sekund zdąży się zmienić: odczytany na nowo pomalowałby
     * przebytą drogę wedle tego, co figurze zostało **teraz**.
     */
    overFrom: number | null;
  } | null = null;
  private readonly trailGraphics = new Graphics();
  /** Whose turn it is, kept from the last token push so the pulse can find it. */
  private activeTokenId: string | null = null;
  /**
   * The third ring — „this figure obeys my clicks" (stage 16e).
   *
   * On the overlay rather than on the token, and that is not a layering
   * preference: a token draws itself in **world** pixels, and a table looks at a
   * 4096 px map at about a fifth of scale, where a two-pixel ring is half a
   * screen pixel of nothing. Overlay strokes are multiplied by `overlayScale()`,
   * so this one is the same weight at every zoom — the treatment the ruler and
   * the route already get, for the same reason.
   */
  private readonly selectGraphics = new Graphics();
  /**
   * Zaznaczenie wielu figur i ramka, którą się je bierze (etap 35).
   *
   * Osobne `Graphics` obok pierścienia sterowanej figury, bo to są dwie różne
   * rzeczy naraz: jedna figura jest **prowadzona** (biały pierścień z gałką
   * obrotu), a sześć jest **zaznaczonych** (niebieskie obwódki). Sterowana
   * figura należy do grupy, więc na niej świecą obie — i tak ma być, bo
   * kliknięcie w podłogę wyśle w drogę właśnie ją.
   */
  private readonly groupGraphics = new Graphics();
  /** Figury zaznaczone grupowo — lustro `selectionStore.groupIds`. */
  private groupTokenIds: string[] = [];
  /** Ciągnięta ramka w pikselach sceny; null, gdy nikt nie ciągnie. */
  private marquee: { start: ScenePoint; end: ScenePoint } | null = null;
  /**
   * Czy ruch grupowy jest w tej chwili dozwolony (etap 35, rozstrzygnięcie MG).
   *
   * Poza walką tak, **w walce nie**: budżet metrów z 14c jest per figura, więc
   * grupowe przeciągnięcie byłoby jedyną drogą omijającą ekonomię ruchu. Pyta
   * o to `MapArea`, bo to ona wie, czy walka trwa — renderer zna tylko odpowiedź.
   */
  private groupDragAllowed = true;
  /**
   * Reszta grupy jadąca za przeciąganą figurą: węzeł i jego przesunięcie
   * względem niej w chwili chwytu. Null, gdy jedzie sama.
   */
  private groupDrag: { node: TokenNode; dx: number; dy: number }[] | null = null;
  /**
   * Alt+przeciągnięcie: gest, który zamiast przesunąć figurę, postawi jej kopię.
   *
   * Własny stan, a nie flaga w `drag`, i to jest istota rzeczy: przy klonowaniu
   * **oryginał się nie rusza**. Gdyby gest szedł zwykłą drogą przeciągania, do
   * serwera poleciałaby seria `token:move` figury, która ma stać w miejscu —
   * a kopia i tak powstałaby dopiero na puszczeniu przycisku.
   */
  private cloneDrag: {
    node: TokenNode;
    grabDx: number;
    grabDy: number;
    startGlobalX: number;
    startGlobalY: number;
    moved: boolean;
    at: ScenePoint;
  } | null = null;
  /**
   * Pingi na mapie (etap 35) — kółka gasnące same z siebie.
   *
   * Trzymane w rendererze, a nie w store: ping niczego nie renderuje poza sobą
   * i nie przeżywa dwóch sekund, więc każdy subskrybent zustanda przeliczałby
   * drzewo komponentów za rzecz, która już się stała (ta sama umowa, co przy
   * efektach walki z 27i).
   */
  private readonly pingLayer = new Container();
  /** Dymki psa nad figurą (etap 83c2) — zdarzenia jak ping, nie stan. */
  private readonly bubbles = new CreatureBubbles();
  private readonly pings: { node: Container; ring: Graphics; x: number; y: number; at: number }[] =
    [];
  /**
   * Does the selected figure have a weapon in hand (stage 16f)?
   *
   * The whole of what turns a pointer into a crosshair. The renderer never
   * learns *which* weapon — that is a rule, and the bar owns it; it only needs
   * to know whether pointing at somebody means anything right now.
   */
  private aimReady = false;
  /** Token under the crosshair, redrawn as a reticle on the overlay. */
  private aimTokenId: string | null = null;
  /** Figura, której grot celownik odwrócił na cel (03.10) — do oddania przy zejściu. */
  private aimTurnedTokenId: string | null = null;
  /** Figura pod kursorem — `T` (etap 50c) wskazuje ją jako cel. */
  private hoveredTokenId: string | null = null;
  /** Trwałe cele (etap 50c): id celu po id figury-strzelca — lustro `targetStore`. */
  private targets: Readonly<Record<string, string>> = {};
  /** Figury, których grot obrócił trwały cel — do oddania kąta z serwera, gdy cel zejdzie. */
  private readonly targetTurned = new Set<string>();
  /** Figury z cudzym grotem z `token:aim` — żywy gest przy stole wygrywa z trwałym celem. */
  private readonly remoteAimed = new Set<string>();
  private readonly aimGraphics = new Graphics();
  /**
   * The area template that follows the pointer (stages 16d, 16g).
   *
   * Set while a charge — or a shotgun loaded with shot — is in hand, and it is
   * the only thing in this file that knows about areas: the size comes from the
   * rules module through the action bar, and where the square lands comes from
   * the grid. The renderer's job is to make „it goes off *here*" visible before
   * the click, because the shape is the whole decision: a metre of pointer
   * travel is a person in or out.
   *
   * The two shapes differ in what the click then means, and the flag says so
   * without this file having to know why: a blast **replaces** the target (the
   * click lands on the ground), a cone only *shows* what a perfectly ordinary
   * shot at a figure will also sweep.
   */
  private areaPreview: AreaPreview | null = null;
  /** Centre of the square (snapped) or the point the cone is aimed at. */
  private areaHover: ScenePoint | null = null;
  private readonly blastGraphics = new Graphics();
  /** Pola lądowania Skoku wziętego z paska. */
  private readonly jumpGraphics = new Graphics();
  private jumpTargets: JumpTargets | null = null;
  /** Które z pól lądowania jest pod kursorem; -1 — żadne. */
  private jumpHover = -1;
  /**
   * The rotation knob on the selection ring (stage 27j), while it is being
   * dragged. Null the rest of the time — the knob is drawn regardless, it is
   * only *grabbed* rarely.
   */
  private rotating: {
    tokenId: string;
    facing: number;
    /** Gdzie na ekranie złapano grot — obrót zaczyna się dopiero za progiem (#36). */
    from: { x: number; y: number };
    /** Czy ręka ruszyła się ponad próg kliknięcia `pixi-viewport`. */
    moved: boolean;
    /** Figura pod grotem — dostaje klik, gdy obrotu nie było (83f). */
    under: TokenNode | null;
  } | null = null;
  /**
   * Last planned route, keyed by the goal cell. A* would otherwise run on every
   * pointer event — dozens of times a second — to produce the same polyline.
   */
  private walkHover: (WalkPlan & { key: string }) | null = null;
  private march: MarchState | null = null;
  /** Akcja „podejdź sam” czekająca, aż serwer przyjmie lądowanie marszu (20.12.2026). */
  private landingAction: { tokenId: string; run: () => void } | null = null;
  /** Cursor the route preview asks for; '' leaves the tool cursors alone. */
  private walkCursor = '';
  /**
   * Corners the player insisted on with Shift+click (stage 16e).
   *
   * The escape hatch for the one thing an automatic route cannot know: *why*
   * you are going somewhere. The shortest way past a doorway may be the way
   * past the doorway somebody is aiming through, and no pathfinder is going to
   * work that out. Each waypoint is planned to in turn, so the legs still go
   * round corners — this bends the route, it does not replace it.
   */
  private walkWaypoints: ScenePoint[] = [];
  /**
   * When a token drag last ended, in ticker time.
   *
   * The viewport does not pan while a figure is being dragged (its drag plugin
   * is paused), so as far as `pixi-viewport` is concerned nothing moved and the
   * drop still counts as a *click* on the map. Without this the release of a
   * drag would immediately send the same figure walking somewhere else — and it
   * would only happen when the pointer left the portrait during the drag, which
   * is exactly the kind of bug that survives a demo and shows up at the table.
   */
  private dragEndedAt = 0;

  async init(host: HTMLElement): Promise<void> {
    await this.app.init({ resizeTo: host, backgroundAlpha: 0, antialias: true });
    // React StrictMode may unmount while init is in flight.
    if (this.destroyed) {
      this.app.destroy(true, DESTROY_TREE);
      return;
    }
    host.appendChild(this.app.canvas);
    this.watchHostSize(host);
    // Fire and forget: both the route and the trail behind a figure fall back
    // to a line, so a missing or slow glyph must not hold the map up. The first
    // route drawn after it lands gets the prints.
    void Assets.load<Texture>(FOOTPRINT_GLYPH_URL)
      .then((texture) => {
        if (this.destroyed) return;
        this.footprintTexture = texture;
        this.drawWalkPreview();
      })
      .catch(() => {
        // Brak pliku zostawia same kreski — trasa i ślad nadal mówią, co muszą.
      });

    const viewport = new Viewport({
      events: this.app.renderer.events,
      ticker: this.app.ticker,
      screenWidth: host.clientWidth,
      screenHeight: host.clientHeight,
    });
    viewport
      .drag({ mouseButtons: 'left-middle' })
      .wheel()
      .pinch()
      .decelerate({ friction: 0.9 })
      .clampZoom({ minScale: MIN_ZOOM, maxScale: MAX_ZOOM });
    viewport.addChild(this.background);
    viewport.addChild(this.chase.road);
    viewport.addChild(this.grid);
    // Public drawings are map content: they go under the tokens (a sketched
    // route must not cover a portrait) and under the fog, which therefore
    // conceals them exactly as it conceals the map they annotate.
    viewport.addChild(this.drawLayer);
    // Cover goes above the drawings and below the tokens: it is a thing in the
    // world, and things in the world do not cover the people standing at them.
    // The covers themselves under the GM's half-drawn rectangle.
    this.coverLayer.addChild(this.coverNodeLayer, this.coverGraphics);
    viewport.addChild(this.coverLayer);
    // Smoke goes with the covers and just above them: a cloud drifts over the
    // car it was thrown at, and neither of them may hide the people standing
    // there — which is why both sit below the token layer.
    this.smokeLayer.addChild(this.smokeGraphics);
    viewport.addChild(this.smokeLayer);
    // Defended zones (stage 26f) go with the covers and the smoke and for the
    // same reason: the whole job of the layer is showing who is standing in one.
    this.zoneLayer.addChild(this.zoneGraphics);
    viewport.addChild(this.zoneLayer);
    // Auta na scenie pościgu (65b) — nad osłonami i strefami, pod figurami,
    // które w nich siedzą. Klik rozstrzyga się ze współrzędnych, jak przy osłonie.
    viewport.addChild(this.chase.layer);
    // Range rings sit under the tokens so they never hide a portrait; the
    // ruler sits above everything, because a measurement is meant to be read.
    this.rangeLayer.addChild(this.rangeGraphics);
    viewport.addChild(this.rangeLayer);
    // Net sockets (stage 26b) are **scenery**, so they go under the figures
    // rather than over them like the lamp handles. Not a cosmetic choice: the
    // usual thing to do with a terminal is to walk up to it, and a marker over
    // the tokens would take the click, the drag and the context menu away from
    // whoever is standing on it. Unlike a lamp, this layer is not GM-only —
    // once a Scanner has found a socket, the player has to see where to stand.
    viewport.addChild(this.netPointLayer);
    viewport.addChild(this.tokenLayer);
    viewport.addChild(this.dragGhost);
    viewport.addChild(this.fx.container);
    // Light is above the tokens — a torch has to warm the figure carrying it —
    // and below the cover, which is what stops a glow leaking round a corner.
    viewport.addChild(this.lightLayer);
    // Fog hides the map and everything standing on it, so it sits above the
    // tokens; the GM layer and the ruler stay readable on top of the fog.
    this.fogLayer.addChild(this.fogSprite);
    // Ta sama zasłona co pole widzenia niżej, więc i ta sama ochrona przed
    // szwem na przekątnej (#53).
    this.fogLayer.isRenderGroup = true;
    viewport.addChild(this.fogLayer);
    // The player's field of view sits with the fog: both are the same kind of
    // cover, and a scene never runs the two at once (one visibility mode).
    this.figureScratch.addChild(this.figureCover, this.figureCutout);
    this.visionLayer.addChild(this.figureSprite, this.visionSprite);
    // Własna grupa renderowania (#53, 03.10): przekształcenie kamery liczy wtedy
    // GPU, a nie batcher. Bez tego czworokąt zasłony rysowany na płótno z MSAA
    // miał szew na przekątnej — gracz bez figury widział przez czarną zasłonę
    // „Knajpy” nitkę mapy od rogu (0, 0) sceny. Tekstura zasłony była szczelna;
    // szew znikał też po przesunięciu sprite'a, więc to nie treść, tylko rysunek.
    this.visionLayer.isRenderGroup = true;
    viewport.addChild(this.visionLayer);
    viewport.addChild(this.scannedLayer);
    viewport.addChild(this.operatedLayer);
    // Sygnatury termowizji (etap 75b) — nad zasłoną ciemności, jak znaczki
    // drzwi: cały ich sens to plama w czerni.
    viewport.addChild(this.thermal.over);
    // Pik radaru (etap 79h1) — też nad zasłoną: ruch w czerni.
    viewport.addChild(this.radar.over);
    // The GM's own layer: drawings the players never receive, drawn over the
    // fog so the GM can plan through it — the same treatment as note pins.
    viewport.addChild(this.gmDrawLayer);
    // Walls are GM-only and have to stay readable over everything, including
    // the fog they usually accompany.
    this.wallLayer.addChild(this.wallGraphics);
    viewport.addChild(this.wallLayer);
    // Lamp markers keep the walls' treatment: GM-only and readable over the
    // cover, because they are edited while looking at the finished darkness.
    viewport.addChild(this.lightMarkerLayer);
    viewport.addChild(this.noteLayer);
    this.overlayLayer.addChild(this.rulerGraphics);
    this.overlayLayer.addChild(this.moveGraphics);
    // Obrys zaznaczonej scenerii pod pierścieniem figury: jedno i drugie nigdy
    // nie świeci naraz (zaznaczenia wykluczają się wzajemnie), ale kolejność
    // ma znaczenie w chwili przełączenia.
    this.overlayLayer.addChild(this.sceneSelectGraphics);
    // Obwódki grupy pod pierścieniem sterowanej figury: na tej jednej, która
    // jest i prowadzona, i zaznaczona, biały pierścień ma być na wierzchu.
    this.overlayLayer.addChild(this.groupGraphics);
    this.overlayLayer.addChild(this.selectGraphics);
    this.overlayLayer.addChild(this.aimGraphics);
    // Ping ma być widoczny nad wszystkim, po to się go wysyła. Czysto malarski,
    // więc `eventMode = 'none'` — pułapka z 27i: pełnoekranowa warstwa bez tego
    // staje między kursorem a figurami i psuje trafianie w żetony.
    this.pingLayer.eventMode = 'none';
    this.overlayLayer.addChild(this.pingLayer);
    this.overlayLayer.addChild(this.bubbles.container);
    // The shaded floor goes under the route and the trail: it is the ground,
    // and everything the walk draws is a thing drawn on it.
    this.overlayLayer.addChild(this.reachGraphics);
    this.overlayLayer.addChild(this.trailGraphics);
    this.overlayLayer.addChild(this.walkGraphics);
    // Ślad przebytej drogi **pod** trasą planowaną: plan jest tym, na co gracz
    // właśnie patrzy, a ślad tym, co zostało po poprzednim ruchu.
    this.overlayLayer.addChild(this.fadingPrints.layer);
    this.overlayLayer.addChild(this.trailPrints.layer);
    this.overlayLayer.addChild(this.routePrints.layer);
    this.overlayLayer.addChild(this.blastGraphics);
    this.overlayLayer.addChild(this.jumpGraphics);
    this.overlayLayer.addChild(this.drawPreview);
    viewport.addChild(this.overlayLayer);
    // Scratch container: the fog is rendered into a texture at reduced scale,
    // never added to the stage.
    this.fogScratch.addChild(this.fogCover);
    this.visionScratch.addChild(this.visionCover);
    this.visionScratch.addChild(this.visionCutout);
    // Order inside the cover: black sheet, holes for what is in view, the unlit
    // part painted back in, the party's memory lifted to a dim grey, and last
    // the GM's overrides — which win over all of it. What survives is „seen and
    // lit", „seen once", or „the GM said so".
    this.visionScratch.addChild(this.unlitSprite);
    this.exploredSprite.blendMode = 'erase';
    this.visionScratch.addChild(this.exploredSprite);
    // Layers that are pure covering: they draw over the map and must never be
    // the thing a click lands on. Without this the darkness sheet a player has
    // over the whole scene sits between the pointer and every token on it.
    for (const layer of [
      this.background,
      this.grid,
      this.drawLayer,
      this.gmDrawLayer,
      // Cover is drawn, never clicked *in Pixi*: a click on a car is resolved
      // from world coordinates by the caller, which holds the cover list. Left
      // interactive it would sit between the pointer and the viewport and break
      // the same hit test the covering layers broke before stage 16e.
      this.coverLayer,
      this.smokeLayer,
      this.zoneLayer,
      this.rangeLayer,
      this.dragGhost,
      this.lightLayer,
      this.fogLayer,
      this.visionLayer,
      this.overlayLayer,
    ]) {
      layer.eventMode = 'none';
    }
    this.app.stage.addChild(viewport);
    this.viewport = viewport;
    this.app.ticker.add(this.tickFlicker);
    this.app.ticker.add(this.tickMarch);
    this.app.ticker.add(this.tickTrail);
    this.app.ticker.add(this.tickTurn);
    this.app.ticker.add(this.tickRings);
    this.app.ticker.add(this.tickThermal);
    this.app.ticker.add(this.tickRadar);
    this.app.ticker.add(this.tickFx);
    this.app.ticker.add(this.tickPing);
    this.app.ticker.add(this.tickBubbles);
    this.app.ticker.add(this.tickChase);
    this.app.ticker.add(this.tickCovers);
    // Kursor poza płótnem nie stoi nad żadną osłoną — bez tego osłona, z której
    // zjechało się prosto za krawędź mapy, wisiałaby do następnego ruchu nad nią.
    this.leaveCanvas = this.app.canvas;
    this.leaveCanvas.addEventListener('pointerleave', this.onCanvasLeave);
    this.fx.shake = this.shakeFigure;

    /**
     * What one left click on the map means — the whole order of precedence in
     * one place (stage 16e), rather than a condition per feature scattered over
     * the file. The same treatment the refusals of `door:toggle` got in 18d, and
     * for the same reason: a click is one gesture with six possible meanings,
     * and the only way to keep them straight is to write the order down.
     *
     *   placing a token → map tool (ruler, fog, drawing, walls, lights)
     *   → armed crosshair (16b) → steered token walks → empty click
     */
    viewport.on('clicked', (event) => {
      // Grot złapany i puszczony w miejscu (#36): to klik, nie obrót. Chwyt
      // puszcza się tutaj, bo `trackWalkHover` przy trwającym obrocie nie
      // planuje trasy — resztę sprząta `onRotateEnd`.
      if (this.rotating && !this.rotating.moved) this.rotating = null;
      // `pixi-viewport` woła `clicked` dla każdego przycisku. Prawy na figurze
      // otwiera menu już na `pointerdown`, więc puszczenie ląduje na tle menu,
      // a nie na figurze — i strażnik „klik w figurę” niżej go nie łapał:
      // prowadzona figura szła marszem na pole tej, której menu MG otwierał
      // (oględziny 50b). Klik w mapę to wyłącznie lewy przycisk.
      if ((event.event as FederatedPointerEvent).button !== 0) return;
      // The tools that finish their gesture on pointerdown have already spent
      // this click; letting it through here would also drop a token in the
      // middle of a floor plan or send a figure marching (see the getter).
      if (this.toolSpentThisClick) return;
      // `pointerdown` zaznaczył obiekt na tej warstwie — ten klik jest zużyty
      // (27k). Bez tego klik w istniejącą pinezkę zaznaczyłby ją i od razu wbił
      // obok drugą, bo notatka stawia się dopiero tutaj.
      if (this.layerPickSpent) return;
      if (this.tokenActivateSpent) {
        this.tokenActivateSpent = false;
        return;
      }
      if (this.notePlacing) {
        this.onNotePlace?.(Math.round(event.world.x), Math.round(event.world.y));
        return;
      }
      if (this.spawnPlacing) {
        this.onSpawnPlace?.(Math.round(event.world.x), Math.round(event.world.y));
        return;
      }
      if (this.onMapClick?.(event.world.x, event.world.y)) return;
      // A weapon in hand used to swallow this click; since stage 16f it does
      // not — the ground under an armed figure still means „walk there", which
      // is the difference between a crosshair and a modal targeting mode.
      if (this.rulerMode || this.fogBrush.armed || this.draw.armed) return;
      // A click that landed on a token has already been answered by the token
      // itself — selecting it, opening its sheet, stopping a march.
      if (isTokenTarget(event.event.target)) return;
      // The release of a drag is not an order to walk (see `dragEndedAt`).
      if (performance.now() - this.dragEndedAt < DRAG_CLICK_GRACE_MS) return;
      const pointer = event.event as FederatedPointerEvent;
      // Ping (etap 35) przed wszystkim, co klik w podłogę znaczył do tej pory.
      // `Alt` był na pustym polu wolny: znaczy coś **na figurze** („to jest cel,
      // nie moja następna figura", 16f), a tam ten klik i tak nie dochodzi.
      // `Alt+Shift` u MG dokłada przyciągnięcie widoku; u gracza serwer zetnie
      // je do zwykłego pingu, więc gest nie wywala się, tylko robi mniej.
      if (pointer.altKey === true) {
        this.onPing?.(
          Math.round(event.world.x),
          Math.round(event.world.y),
          pointer.shiftKey === true,
        );
        return;
      }
      if (pointer.shiftKey === true) {
        this.addWalkWaypoint(event.world.x, event.world.y);
        return;
      }
      this.walkTo(event.world.x, event.world.y, {
        screen: { x: pointer.clientX, y: pointer.clientY },
      });
    });

    this.wireRuler(viewport);
    // Overlay labels are sized in screen pixels, so a zoom has to redraw them.
    viewport.on('zoomed', () => this.refreshOverlays());
    viewport.on('zoomed-end', () => this.refreshOverlays());

    this.app.renderer.on('resize', (width: number, height: number) => {
      viewport.resize(width, height);
      this.holdViewOnPage(viewport);
      // Dolna granica zbliżenia zależy od kształtu płótna: okno rozciągnięte
      // w bok przy niezmienionym zoomie odsłoniłoby czerń za krawędzią mapy.
      this.applyCameraBounds();
    });
  }

  /**
   * Płótno nadąża za gospodarzem, nie tylko za oknem (zlecenie MG, 12.09).
   *
   * Pixi mierzy się elementem (`resizeTo: host`), ale przelicza rozmiar
   * **wyłącznie** na `window.resize` — a mapa stoi w rzędzie z dwoma paskami,
   * które zmieniają szerokość, nie ruszając oknem: lewy HUD zwija się do
   * 2,6 rem, prawy panel ma uchwyt i pamięta szerokość między sesjami. Po
   * każdym takim ruchu płótno zostawało w starym rozmiarze i w odsłoniętym
   * pasie świeciła kratka rysowana przez CSS pod płótnem — czyli dokładnie ta
   * „czysta siatka", której gracz ma nie oglądać.
   *
   * `queueResize`, a nie `resize`: przeliczenie idzie na następną klatkę.
   * Renderowanie wprost z wywołania obserwatora to przepis na „ResizeObserver
   * loop completed with undelivered notifications" i na pełne przeliczenie
   * układu na każdy piksel przeciągania uchwytu.
   *
   * Kamera zostaje tam, gdzie była (decyzja MG, 12.09) — dochodzi sam pas
   * mapy. Jedyne, co się samo poprawia, to dolna granica zbliżenia u gracza,
   * bo `coverZoom` zależy od kształtu płótna; robi to `applyCameraBounds`
   * w obsłudze `resize` wyżej.
   */
  private watchHostSize(host: HTMLElement): void {
    this.host = host;
    this.hostCorner = cornerOf(host);
    if (typeof ResizeObserver === 'undefined') return;
    this.hostResize = new ResizeObserver(() => {
      if (this.destroyed) return;
      this.app.queueResize();
    });
    this.hostResize.observe(host);
  }

  /**
   * Mapa nie podskakuje, gdy jej krawędź się przesuwa (#70, T8b).
   *
   * Pas inicjatywy wjeżdża nad mapę i spycha jej górną krawędź w dół; lewy panel
   * zwija się i odsłania pas z boku. `pixi-viewport` trzyma po zmianie rozmiaru
   * lewy górny róg świata, więc cały obraz jechał razem z krawędzią — żeton
   * gracza przy dolnej krawędzi wypadał za nią z podpisem. Tu świat zostaje
   * w tym samym miejscu **na stronie**: nowa krawędź tylko zasłania albo
   * odsłania pas mapy. To jest dosłownie decyzja MG z 12.09 („kamera zostaje,
   * dochodzi sam pas mapy”), której stary kod dotrzymywał tylko przy prawej
   * i dolnej krawędzi.
   */
  private holdViewOnPage(viewport: Viewport): void {
    const host = this.host;
    if (!host) return;
    const corner = cornerOf(host);
    const before = this.hostCorner;
    this.hostCorner = corner;
    if (!before) return;
    const dx = corner.left - before.left;
    const dy = corner.top - before.top;
    if (dx === 0 && dy === 0) return;
    const scale = viewport.scale.x || 1;
    viewport.moveCorner(viewport.left + dx / scale, viewport.top + dy / scale);
    this.refreshOverlays();
  }

  setScene(scene: SceneView | null): void {
    const viewport = this.viewport;
    if (!viewport || this.destroyed) return;
    this.scene = scene;

    if (!scene) {
      this.sceneId = null;
      this.backgroundUrl = null;
      this.background.visible = false;
      this.backgroundFetch?.abort();
      this.onBackgroundLoad?.(null);
      this.grid.clear();
      this.setRulers([]);
      this.setMoveAllowance(null);
      this.setRangeRings(null, []);
      this.setNotes([]);
      this.setSpawn(null);
      this.setDrawings([]);
      this.setWalls([], []);
      this.setLights([]);
      this.setGlows([]);
      this.setVision([], false, null);
      this.setFigureVision(null);
      this.fogSprite.visible = false;
      this.fx.setScene(null);
      this.chase.setScene(null);
      this.bubbles.clear();
      this.clearTokens();
      releasePooledGraphicsData();
      return;
    }

    const sceneChanged = scene.id !== this.sceneId;
    this.sceneId = scene.id;
    viewport.worldWidth = scene.width;
    viewport.worldHeight = scene.height;
    this.applyCameraBounds();

    this.updateBackground(scene);
    this.drawGrid(scene);
    // The effect layer measures blasts in metres, so it needs the scene's scale
    // — and a scene change wipes whatever was still burning on the old map.
    this.fx.setScene(scene);
    this.chase.setScene(scene);
    // The scene's size drives the fog texture, so a resized (or swapped) map
    // has to recomposite it before the next frame.
    this.setFog(this.lastFog, this.lastFogPending, this.fogIsGm);
    this.setVision(this.lastVisionPolygons, this.visionActive);
    if (sceneChanged) {
      this.clearTokens();
      // Zaznaczenie obiektu należy do sceny — id ściany z poprzedniej mapy
      // narysowałoby obrys w pustce (27k).
      this.sceneSelected = null;
      this.sceneHovered = null;
      this.lastScenePick = null;
      this.drawSceneSelectOutline();
      this.onSceneSelect?.(null);
      this.setSpawn(null);
      this.setDrawings([]);
      this.setWalls([], []);
      this.setLights([]);
      this.setGlows([]);
      this.setVision([], false, null);
      this.setFigureVision(null);
      this.cancelDrawGesture();
      this.cancelWallChain();
      this.fitScene(scene);
      // Stara scena zdjęta — jej dane renderowania nie mogą przejść do nowej
      // z buforami rozdętymi przez cudze grafiki (#50).
      releasePooledGraphicsData();
    }
    // `fitScene` changes the zoom by hand, and pixi-viewport only emits
    // `zoomed` for its own plugins (wheel, pinch) — so nothing else would tell
    // the screen-sized overlays to rescale. Without this a note pin dropped
    // before the map settled renders at world scale: three pixels tall on a
    // 4096 px map, which is how the same bug showed up for ruler labels in
    // stage 16.
    this.refreshOverlays();
  }

  /** Reconciles the token layer with the store state (diff by id). */
  setTokens(tokens: TokenView[], ctx: TokenNodeCtx): void {
    if (!this.viewport || this.destroyed) return;
    this.activeTokenId = ctx.activeTokenId;
    // Rola steruje także siatką: gracz nie widzi jej niezależnie od ustawień sceny.
    if (this.viewerIsGm !== ctx.isGm) {
      this.viewerIsGm = ctx.isGm;
      if (this.scene) this.drawGrid(this.scene);
      this.drawZoneLayer();
      this.updateReach();
    }
    this.viewerId = ctx.myUserId;
    this.operatedTokens = ctx.operatedTokenIds ?? new Set();
    const seen = new Set<string>();
    // Figury piesze sceny pościgu (28.11) i to, gdzie je widać przed zmianą —
    // zostające w tyle z drogą dojeżdżają, zamiast przeskakiwać.
    const loose: TokenView[] = [];
    const shownBefore = new Map<string, ScenePoint>();
    for (const token of tokens) {
      seen.add(token.id);
      let node = this.tokenNodes.get(token.id);
      if (node && !token.vehicleSeat) {
        shownBefore.set(token.id, { x: node.position.x, y: node.position.y });
      }
      if (!token.vehicleSeat && this.drag?.node !== node && this.march?.node !== node) {
        loose.push(token);
      }
      if (!node) {
        node = new TokenNode(token);
        this.tokenNodes.set(token.id, node);
        this.tokenLayer.addChild(node);
        this.wireInteraction(node);
      }
      // Przejęta figura gracza nad zasłoną widoczności (10.12); MG zasłony nie ma.
      const layer =
        !ctx.isGm && this.operatedTokens.has(token.id) ? this.operatedLayer : this.tokenLayer;
      if (node.parent !== layer) layer.addChild(node);
      // Every token stays interactive (double-click opens its sheet); only
      // dragging is restricted to the GM and the token's owner.
      //
      // Blokada mapy (12.09) **nie** wchodzi w tę liczbę i to jest decyzja, nie
      // przeoczenie: `movableTokens` rozstrzyga także **zaznaczenie** figury
      // (`endDrag` wybiera ją, gdy chwyt nie stał się przeciągnięciem), a gracz
      // z zamkniętą mapą ma nadal móc kliknąć własną postać i zobaczyć ją
      // w pasku. Zamkniętą mapę zatrzymuje `moveLocked` — jedno pole niżej.
      // Figura urządzenia przejęta w Sieci (70b) zaznacza się jak własna —
      // uprawnieniem jest węzeł, a serwer i tak sprawdza je sam.
      const movable =
        ctx.isGm || token.ownerId === ctx.myUserId || this.operatedTokens.has(token.id);
      this.movableTokens.set(token.id, movable);
      node.eventMode = 'static';
      node.cursor = movable ? 'pointer' : 'default';
      // MG prowadzi wszystkie, więc u niego kolejność zostaje kolejnością wstawiania.
      node.zIndex = movable && !ctx.isGm ? 1 : 0;
      // A figure in the middle of a march owns its own position, exactly as a
      // dragged one does: the store still holds where the server last saw it.
      node.update(token, ctx, this.drag?.node === node || this.march?.node === node);
      const held = this.heldFacings.get(token.id);
      if (held !== undefined) node.showFacing(held);
    }
    for (const [id, node] of this.tokenNodes) {
      if (!seen.has(id)) {
        if (this.drag?.node === node) this.endDrag(false);
        if (this.march?.node === node) this.finishMarch(null, false);
        if (this.cloneDrag?.node === node) this.onCloneEnd();
        if (this.selectedTokenId === id) this.setSelection(null, 'gone');
        // Figura, której już nie ma, wypada też z zaznaczenia grupowego —
        // inaczej operacja grupowa próbowałaby ruszyć nieistniejący żeton.
        if (this.groupTokenIds.includes(id)) {
          this.groupTokenIds = this.groupTokenIds.filter((entry) => entry !== id);
        }
        if (this.aimTokenId === id) this.clearAim();
        if (this.hoveredTokenId === id) this.hoveredTokenId = null;
        this.remoteAimed.delete(id);
        this.targetTurned.delete(id);
        this.tokenNodes.delete(id);
        this.movableTokens.delete(id);
        this.heldFacings.delete(id);
        node.destroy(DESTROY_TREE);
      }
    }
    this.chase.setLooseTokens(this.scene?.kind === 'chase' ? loose : [], shownBefore);
    // Dojazd zaczyna się od miejsca, w którym figurę widać — bez klatki na końcu.
    for (const token of loose) {
      const at = this.chase.shownLooseTokenAt(token.id);
      if (at) this.tokenNodes.get(token.id)?.position.set(at.x, at.y);
    }
    // The ring and the reticle live on the overlay, so they do not travel with
    // the figure — every push that can move one has to redraw them.
    this.drawSelectionRing();
    this.drawGroupRings();
    // Obrys zaznaczonej scenerii ma stałą grubość na ekranie, jak pierścień
    // figury nad nim (27k).
    this.drawSceneSelectOutline();
    this.applyTargetFacings();
    this.drawAimReticle();
    this.updateReach();
    // Figura ruszyła się, przybyła albo zniknęła — okienko w mgle idzie za nią.
    this.refreshFogPeepholes();
  }

  /**
   * Arms or disarms the ruler. While it is armed the viewport stops panning on
   * the left button — dragging measures instead — and the cursor says so.
   */
  setRulerMode(active: boolean): void {
    if (this.rulerMode === active) return;
    this.rulerMode = active;
    if (!active) this.finishRuler();
    this.applyMapCursor();
  }

  /** Arms the crosshair: the next click on a token reports it as a target. */
  setTargeting(active: boolean): void {
    if (this.targeting === active) return;
    this.targeting = active;
    if (!active) this.clearAim();
    this.applyMapCursor();
  }

  /** Arms the note tool: a click on empty map asks for a new pin. */
  setNotePlacing(active: boolean): void {
    if (this.notePlacing === active) return;
    this.notePlacing = active;
    this.applyMapCursor();
  }

  /** Uzbraja narzędzie miejsca startu: klik w mapę wyznacza punkt (11.09). */
  setSpawnPlacing(active: boolean): void {
    if (this.spawnPlacing === active) return;
    this.spawnPlacing = active;
    this.applyMapCursor();
  }

  /**
   * Arms or disarms fog painting. Like the ruler it takes the left button off
   * the viewport, because a drag has to mean one thing at a time.
   */
  setFogBrush(settings: FogBrushSettings): void {
    const wasArmed = this.fogBrush.armed;
    this.fogBrush = settings;
    if (wasArmed && !settings.armed) this.cancelFogGesture();
    this.applyMapCursor();
  }

  /**
   * Arms or disarms drawing. Like the ruler and the fog brush it takes the left
   * button off the viewport — a drag has to mean one thing at a time.
   */
  setDrawMode(settings: DrawSettings): void {
    const wasArmed = this.draw.armed;
    this.draw = settings;
    if (wasArmed && !settings.armed) this.cancelDrawGesture();
    this.applyMapCursor();
  }

  /**
   * The pointer says what the click will do. Tools come first — an armed brush
   * means the same thing everywhere — and the walk cursor fills the gap left
   * when none of them is holding the button (stage 16e): a hand over ground the
   * figure can reach, the „that way" arrow over the dark, and the barred circle
   * when the selected token may not move at all.
   */
  private applyMapCursor(): void {
    const canvas = this.app.canvas;
    if (!canvas) return;
    // The reticle outranks everything: it is the most specific thing the
    // pointer can be doing, and it is already filtered against every armed
    // tool (`aimTargetFor`).
    if (this.aimTokenId) {
      canvas.style.cursor = 'crosshair';
      return;
    }
    // Skok w ręku: dłoń nad polem, na które da się skoczyć, i nic poza nim.
    if (this.jumpTargets) {
      canvas.style.cursor = this.jumpHover >= 0 ? 'pointer' : '';
      return;
    }
    if (this.walkCursor && !this.targeting && !this.mapToolArmed) {
      canvas.style.cursor = this.walkCursor;
      return;
    }
    // Obiekt pod kursorem na uzbrojonej warstwie wygrywa z kształtem samego
    // narzędzia (etap 27k). To jedno załatwia „nie wiedziałem, że to jest
    // klikalne" — dłoń nad gniazdem mówi, że klik czegoś dotyczy, zanim
    // ktokolwiek przeczyta podpowiedź pod paskiem.
    if (this.sceneHovered) {
      canvas.style.cursor = 'pointer';
      return;
    }
    canvas.style.cursor = this.targeting
      ? 'crosshair'
      : this.fogBrush.armed
        ? 'crosshair'
        : this.draw.armed
          ? 'crosshair'
          : this.wall.armed
            ? 'crosshair'
            : this.cover.armed
              ? 'crosshair'
              : this.zone.armed
                ? 'crosshair'
                : this.light.armed
                  ? 'copy'
                  : this.netPoint.armed
                    ? 'copy'
                    : this.notePlacing
                      ? 'copy'
                      : this.spawnPlacing
                        ? 'copy'
                        : this.rulerMode
                          ? 'cell'
                          : '';
  }

  private cancelFogGesture(): void {
    if (!this.fogStroke && !this.fogRectStart) return;
    this.fogStroke = null;
    this.fogRectStart = null;
    this.viewport?.plugins.resume('drag');
    this.onFogPreview?.(null);
  }

  /** The shape the current gesture describes; null when nothing is usable yet. */
  private fogGestureShape(): FogShape | null {
    const { mode, radius } = this.fogBrush;
    if (this.fogStroke && this.fogStroke.length > 0) {
      return { kind: 'stroke', mode, radius, points: this.fogStroke.map((p) => ({ ...p })) };
    }
    const start = this.fogRectStart;
    const end = this.fogRectEnd;
    if (!start || !end) return null;
    const x = Math.min(start.x, end.x);
    const y = Math.min(start.y, end.y);
    const width = Math.abs(end.x - start.x);
    const height = Math.abs(end.y - start.y);
    if (width < 1 || height < 1) return null;
    return { kind: 'rect', mode, x, y, width, height };
  }

  private cancelDrawGesture(): void {
    if (!this.drawPoints && !this.drawStart) return;
    this.drawPoints = null;
    this.drawStart = null;
    this.drawEnd = null;
    this.drawPreview.clear();
    this.viewport?.plugins.resume('drag');
  }

  /** The shape the drawing gesture describes; null when nothing is usable yet. */
  private drawGestureShape(): DrawingShape | null {
    if (this.drawPoints && this.drawPoints.length > 0) {
      return { kind: 'path', points: this.drawPoints.map((point) => ({ ...point })) };
    }
    const start = this.drawStart;
    const end = this.drawEnd;
    if (!start || !end) return null;
    if (this.draw.tool === 'ellipse') {
      const radiusX = Math.abs(end.x - start.x) / 2;
      const radiusY = Math.abs(end.y - start.y) / 2;
      if (radiusX < 1 || radiusY < 1) return null;
      return {
        kind: 'ellipse',
        x: (start.x + end.x) / 2,
        y: (start.y + end.y) / 2,
        radiusX,
        radiusY,
      };
    }
    const width = Math.abs(end.x - start.x);
    const height = Math.abs(end.y - start.y);
    if (width < 1 || height < 1) return null;
    return {
      kind: 'rect',
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width,
      height,
    };
  }

  /** Redraws the shape under the cursor on the overlay, above everything else. */
  private renderDrawPreview(): void {
    this.drawPreview.clear();
    const shape = this.drawGestureShape();
    if (!shape) return;
    drawDrawingShape(this.drawPreview, shape, this.draw.style);
    // A GM-layer shape is previewed dimmer, so „nobody else will see this" is
    // visible while it is being drawn rather than only afterwards.
    this.drawPreview.alpha = this.draw.gmOnly ? 0.65 : 0.9;
  }

  /** Drops the preview once the server has answered (ack or rejection). */
  clearDrawingPreview(): void {
    if (this.destroyed) return;
    this.drawPreview.clear();
  }

  /**
   * Reconciles the drawing layers with the store (diff by id).
   *
   * Do 27l rysunek był **niezmienny** — nie istniało `drawing:update` — więc
   * węzeł raz namalowany nigdy nie musiał się przemalować i wystarczyło pytać
   * o samo id. Karta rysunku to zmieniła: kolor, grubość, treść etykiety i
   * **warstwa** dają się teraz zmienić po fakcie, a poprawiona literówka
   * zostawała na mapie w starym brzmieniu (błąd znaleziony przy oględzinach
   * 24.08). Stąd odcisk: gdy się różni, węzeł powstaje od nowa — co przy okazji
   * jest jedynym poprawnym sposobem na przeniesienie go między warstwą MG
   * a wspólną, bo to jest zmiana rodzica, a nie właściwości.
   */
  setDrawings(drawings: DrawingView[]): void {
    if (this.destroyed) return;
    // Trzymamy listę, mimo że węzły są diffowane po id: od 27k warstwa rysunku
    // daje się zaznaczyć, a trafienie liczy geometria z `shared`, nie hit-test
    // Pixi (kreska ma szerokość jednego piksela ekranu przy oddaleniu 0,18×).
    this.lastDrawings = drawings;
    const seen = new Set<number>();

    for (const drawing of drawings) {
      seen.add(drawing.id);
      const signature = drawingSignature(drawing);
      const existing = this.drawNodes.get(drawing.id);
      if (existing) {
        if (this.drawSignatures.get(drawing.id) === signature) continue;
        this.drawNodes.delete(drawing.id);
        existing.destroy(DESTROY_TREE);
      }
      this.drawSignatures.set(drawing.id, signature);
      const layer = drawing.gmOnly ? this.gmDrawLayer : this.drawLayer;
      let node: Container;
      if (drawing.shape.kind === 'text') {
        const label = createDrawingText(drawing.shape.text, drawing.shape.fontSize, drawing.style);
        label.position.set(drawing.shape.x, drawing.shape.y);
        node = label;
      } else {
        const graphics = new Graphics();
        drawDrawingShape(graphics, drawing.shape, drawing.style);
        node = graphics;
      }
      // The GM's own layer is dimmed a touch: at the table it has to be
      // instantly distinguishable from what the players are also looking at.
      node.alpha = drawing.gmOnly ? 0.75 : 1;
      this.drawNodes.set(drawing.id, node);
      layer.addChild(node);
    }

    for (const [id, node] of this.drawNodes) {
      if (seen.has(id)) continue;
      this.drawNodes.delete(id);
      this.drawSignatures.delete(id);
      node.destroy(DESTROY_TREE);
    }
    this.refreshSceneSelectOutline('drawing');
  }

  /**
   * Pointer handling of the ruler. It lives on the viewport rather than on the
   * stage so the coordinates are already world-space, and it only takes over
   * the left button while the tool is armed.
   */
  private wireRuler(viewport: Viewport): void {
    viewport.eventMode = 'static';

    viewport.on('pointerdown', (event: FederatedPointerEvent) => {
      // Figura dostaje `pointerdown` przed widokiem — tamten gest sam ustawił
      // flagę dwukliku, a każdy inny ją zdejmuje.
      if (!isTokenTarget(event.target)) this.tokenActivateSpent = false;
      // Right button on bare map drops the selection (stage 16e) — the same
      // „never mind" every game of this shape uses, and it never competes with
      // the GM's token menu, which is a right click *on a figure*.
      // Etap 54: najpierw schodzi wskazany cel marszu (i punkty trasy), dopiero
      // gdy go nie ma — zaznaczenie. Klik w podłoże już nie odznacza: rusza.
      if (event.button === 2 && !isTokenTarget(event.target)) {
        const world = viewport.toWorld(event.global.x, event.global.y);
        const rect = this.app.canvas.getBoundingClientRect();
        if (
          this.onMapContextMenu?.(
            world.x,
            world.y,
            rect.left + event.global.x,
            rect.top + event.global.y,
          )
        ) {
          return;
        }
        if (!this.march && this.cancelWalkTarget()) return;
        this.finishMarch(null);
        this.setSelection(null, 'dismiss');
        return;
      }
      if (event.button !== 0 || this.drag) return;
      const world = viewport.toWorld(event.global.x, event.global.y);
      const point = { x: Math.round(world.x), y: Math.round(world.y) };
      // Nowy gest zaczyna się z czystym kontem: flaga „ten klik już poszedł na
      // zaznaczenie" nie może przeżyć do następnego naciśnięcia (etap 27k).
      this.layerPickSpent = false;
      this.dragPick = null;

      // The rotation knob outranks the bare map but not an armed tool (stage
      // 27j): a click meant to paint fog must not turn a figure standing under
      // the brush, and the knob is a handle on the selection, not a tool of
      // its own.
      if (!this.mapToolArmed && this.grabFacingKnob(world, event.global)) return;

      // Uchwyty zaznaczonego obiektu (27l) wyprzedzają wszystkie narzędzia:
      // klik zaznaczył, więc drugi gest **z niego** znaczy „przesuń to", a nie
      // „narysuj obok". Rozstrzygnięcie MG z 24.08.
      if (this.grabSceneHandle(point)) return;

      // Krawędź pasa jezdni (kreator pościgu, 03.11) — tylko przy otwartej
      // zakładce „Pościg” albo kroku „Droga”, więc nie zabiera klików autom
      // w grze; przy krawędzi wygrywa z autem, bo to po nią MG sięga.
      if (this.chaseBandEdit && !this.mapToolArmed && !isTokenTarget(event.target)) {
        const edge = this.chase.bandHandleAt(point, this.handleTolerance() * 1.4);
        if (edge) {
          this.bandGrab = { edge };
          viewport.plugins.pause('drag');
          return;
        }
      }

      // Auto na scenie pościgu (65b): MG chwyta je i przeciąga po drodze. Figura
      // siedząca w aucie bierze klik sama (jej menu, zaznaczenie, przeciąganie
      // do innego fotela), a gest bez ruchu zostaje kliknięciem (`onMapClick`;
      // menu auta jest od 21.11 tylko pod prawym przyciskiem).
      // Od 65c także kierowca swoje auto — z limitem budżetu tury w walce.
      const grabbed =
        !this.mapToolArmed && !isTokenTarget(event.target) ? this.chase.pick(point) : null;
      // `null` z reguły znaczy „bez limitu”, więc brak reguły to osobne `false`.
      const rule = this.vehicleDragRule;
      const limitPx = !grabbed ? false : this.viewerIsGm ? null : rule ? rule(grabbed) : false;
      if (grabbed && limitPx !== false) {
        this.vehicleGrab = {
          id: grabbed.id,
          start: point,
          offset: { x: grabbed.x - point.x, y: grabbed.y - point.y },
          moved: false,
          limitPx,
        };
        viewport.plugins.pause('drag');
        return;
      }

      // Ramka zaznaczenia (etap 35). Przed wszystkimi narzędziami rysowania,
      // ale **po** uchwytach: `Shift` na pustym tle jest wolny (panorama zostaje
      // na gołym lewym przycisku — rozstrzygnięcie MG z 05.09), a `Shift`+klik
      // bez przeciągnięcia dalej dokłada załamanie trasy marszu, bo `clicked`
      // nie pada po geście, który przekroczył próg przesunięcia.
      if (!this.mapToolArmed && event.shiftKey && !isTokenTarget(event.target)) {
        this.marquee = { start: point, end: { ...point } };
        viewport.plugins.pause('drag');
        this.drawGroupRings();
        return;
      }
      if (this.fogBrush.armed) {
        if (this.fogBrush.shape === 'brush') {
          this.fogStroke = [point];
        } else {
          this.fogRectStart = point;
          this.fogRectEnd = { ...point };
        }
        viewport.plugins.pause('drag');
        this.onFogPreview?.(this.fogGestureShape());
        return;
      }
      if (this.cover.armed) {
        // Warstwa rysowana przeciągnięciem (27k): gest zaczyna się normalnie,
        // a decyzja „to było zaznaczenie, nie nowy prostokąt" zapada dopiero
        // przy puszczeniu przycisku — inaczej nie dałoby się narysować osłony
        // nachodzącej na już stojącą.
        this.rememberDragPick(point);
        // A cover *is* an extent, so unlike a lamp it is dragged out: the GM
        // draws the car the size the car is.
        this.coverRectStart = point;
        this.coverRectEnd = { ...point };
        viewport.plugins.pause('drag');
        this.drawCoverLayer();
        return;
      }
      if (this.zone.armed) {
        this.rememberDragPick(point);
        // A defended zone is an extent, like a cover: the GM drags out the piece
        // of floor that is trapped.
        this.zoneRectStart = point;
        this.zoneRectEnd = { ...point };
        viewport.plugins.pause('drag');
        this.drawZoneLayer();
        return;
      }
      if (this.light.armed) {
        // A lamp is placed, not dragged: it has no extent of its own, only a
        // position and a reach set in the panel. Klik w istniejącą lampę ją
        // **zaznacza** (27k); przestrojenie do ustawień z paska przeszło na
        // dwuklik, bo pierwszy klik musi znaczyć to samo co na każdej warstwie.
        const hit = this.pickOnArmedLayer(point);
        if (hit) {
          this.takeScenePick(hit);
          return;
        }
        this.onLightPlace?.(point.x, point.y);
        return;
      }
      if (this.netPoint.armed) {
        // A socket is a spot on a wall — placed like a lamp, never dragged.
        const hit = this.pickOnArmedLayer(point);
        if (hit) {
          this.takeScenePick(hit);
          return;
        }
        this.onAccessPointPlace?.(point.x, point.y);
        return;
      }
      // Pinezka MG. Sama się stawia dopiero w `clicked`, więc tu jest wyłącznie
      // łapanie istniejącej — a `layerPickSpent` pilnuje, żeby po zaznaczeniu
      // nie wbić obok drugiej.
      if (this.notePlacing) {
        const hit = this.pickOnArmedLayer(point);
        if (hit) {
          this.takeScenePick(hit);
          return;
        }
      }
      if (this.wall.armed) {
        // „Końcówka rysuje, środek zaznacza" (decyzja MG z 23.08). Promień
        // trafienia w segment jest większy od promienia przyciągania do
        // narożnika, więc bez tego wyjątku nie dałoby się rozpocząć nowego
        // łańcucha dokładnie na rogu istniejącego muru. Trwający łańcuch ma
        // pierwszeństwo nad jednym i drugim: raz zaczętego obrysu pokoju nie
        // przerywa się zaznaczeniem.
        if (!this.wallPoints) {
          const onEndpoint = wallEndpointNear(this.lastWalls, point) !== null;
          if (!onEndpoint) {
            const hit = this.pickOnArmedLayer(point);
            if (hit) {
              this.takeScenePick(hit);
              return;
            }
          }
        }
        // Walls are traced click by click, not dragged: a floor plan is a
        // sequence of corners, and holding the button down for twenty metres
        // of corridor is neither accurate nor comfortable.
        const snapped = this.snapWall(point);
        const chain = this.wallPoints;
        if (!chain) {
          this.wallPoints = [snapped];
          this.wallCursor = { ...snapped };
          viewport.plugins.pause('drag');
          this.drawWallLayer();
          return;
        }
        const last = chain[chain.length - 1]!;
        // Clicking the same corner twice closes the chain — the same gesture
        // that ends a polygon in every drawing program.
        if (snapped.x === last.x && snapped.y === last.y) {
          this.finishWallChain();
          return;
        }
        chain.push(snapped);
        this.wallCursor = { ...snapped };
        this.drawWallLayer();
        return;
      }
      if (this.draw.armed) {
        // Text is placed, not dragged: the click only says where, the words
        // come from a dialog — więc na tej jednej odmianie narzędzia
        // zaznaczenie musi zapaść od razu, jak przy lampie.
        if (this.draw.tool === 'text') {
          const hit = this.pickOnArmedLayer(point);
          if (hit) {
            this.takeScenePick(hit);
            return;
          }
          this.onDrawingTextPlace?.(point.x, point.y);
          return;
        }
        this.rememberDragPick(point);
        if (this.draw.tool === 'pencil') {
          this.drawPoints = [point];
        } else if (this.draw.tool === 'line') {
          // A straight line is a two-point polyline; the second end follows
          // the pointer, exactly like the ruler's.
          this.drawPoints = [point, { ...point }];
        } else {
          this.drawStart = point;
          this.drawEnd = { ...point };
        }
        viewport.plugins.pause('drag');
        this.renderDrawPreview();
        return;
      }
      if (!this.rulerMode) return;
      // Two points from the start: the second one follows the pointer.
      this.rulerPoints = [point, { ...point }];
      viewport.plugins.pause('drag');
      this.emitRuler();
    });

    viewport.on('pointermove', (event: FederatedPointerEvent) => {
      const world = viewport.toWorld(event.global.x, event.global.y);
      const point = { x: Math.round(world.x), y: Math.round(world.y) };

      // Who is under the pointer decides everything below it (stage 16f): a
      // token the selected figure can aim at gets the reticle and suppresses
      // the route, while empty ground keeps behaving exactly as in 16e — that
      // is what „bez wchodzenia w tryb" means in code.
      const hovered = tokenNodeOf(event.target);
      this.hoveredTokenId = hovered && !hovered.destroyed ? hovered.tokenId : null;
      this.trackCoverHover(point);
      this.updateAim(hovered, event);

      // The route follows the cursor before any tool gets a say: it is not a
      // gesture, it is what the map looks like while a figure is selected, and
      // the method itself stands down when a tool is armed.
      //
      // …a od 35 stoi też pod `Alt`, bo ten klawisz zabrał temu kliknięciu
      // znaczenie: z `Alt` klik w podłogę pinguje, a nie wysyła figurę w drogę.
      // Ślady butów obiecywałyby marsz, którego ten gest nie zrobi (znalezione
      // przy oględzinach 05.09).
      this.pingArmed = event.altKey === true;
      this.trackWalkHover(point);
      // …and the explosion template follows it in the same breath, for the same
      // reason: with a grenade in hand it *is* what the map looks like.
      this.trackAreaHover(point);
      this.trackJumpHover(point);
      // Przeciąganie uchwytu wyprzedza wszystko poniżej (27l): to jest gest,
      // a nie stan mapy, i trwa aż do puszczenia przycisku.
      if (this.sceneDrag) {
        this.moveSceneHandle(point, event.ctrlKey || event.metaKey);
        return;
      }
      if (this.bandGrab) {
        this.dragBandEdge(this.bandGrab.edge, point);
        return;
      }
      const grab = this.vehicleGrab;
      if (grab) {
        if (
          !grab.moved &&
          Math.hypot(point.x - grab.start.x, point.y - grab.start.y) <
            DRAG_THRESHOLD_PX * this.overlayScale()
        ) {
          return;
        }
        if (!grab.moved) {
          grab.moved = true;
          this.chase.beginDrag(
            grab.id,
            { x: point.x + grab.offset.x, y: point.y + grab.offset.y },
            grab.limitPx,
          );
        }
        this.chase.dragTo({ x: point.x + grab.offset.x, y: point.y + grab.offset.y });
        return;
      }

      // Obrys pod kursorem na uzbrojonej warstwie (27k). Tylko poza trwającym
      // gestem: w połowie ciągnięcia prostokąta pytanie „co tu leży" nie ma
      // adresata, a pickowanie na każdym `pointermove` kosztowałoby za darmo.
      if (!this.gestureInFlight()) {
        this.setSceneHover(this.armedLayerKind() ? this.pickOnArmedLayer(point) : null);
        this.applyHandleCursor(point);
        this.applyBandCursor(point);
      }

      if (this.fogStroke) {
        const last = this.fogStroke[this.fogStroke.length - 1]!;
        // Thin the stroke as it is drawn: samples closer than a fifth of the
        // brush add nothing the round caps do not already cover, and the cap
        // on stroke length is what keeps a slow drag from being rejected.
        const minStep = Math.max(4, this.fogBrush.radius / 5);
        if (Math.hypot(point.x - last.x, point.y - last.y) >= minStep) {
          if (this.fogStroke.length < FOG_STROKE_MAX_POINTS) this.fogStroke.push(point);
          this.onFogPreview?.(this.fogGestureShape());
        }
        return;
      }
      if (this.fogRectStart) {
        this.fogRectEnd = point;
        this.onFogPreview?.(this.fogGestureShape());
        return;
      }
      if (this.coverRectStart) {
        this.coverRectEnd = point;
        this.drawCoverLayer();
        return;
      }
      if (this.zoneRectStart) {
        this.zoneRectEnd = point;
        this.drawZoneLayer();
        return;
      }

      if (this.wallPoints) {
        const snapped = this.snapWall(point);
        const cursor = this.wallCursor;
        if (!cursor || cursor.x !== snapped.x || cursor.y !== snapped.y) {
          this.wallCursor = snapped;
          this.drawWallLayer();
        }
        return;
      }

      if (this.drawPoints) {
        if (this.draw.tool === 'line') {
          // The line tool keeps two points: the anchor and the pointer.
          this.drawPoints[1] = point;
        } else {
          const last = this.drawPoints[this.drawPoints.length - 1]!;
          // Thin the stroke as it is drawn; what survives this still goes
          // through Douglas–Peucker before it is sent.
          if (Math.hypot(point.x - last.x, point.y - last.y) < DRAW_SAMPLE_STEP) return;
          if (this.drawPoints.length < DRAWING_PATH_MAX_POINTS) this.drawPoints.push(point);
        }
        this.renderDrawPreview();
        return;
      }
      if (this.drawStart) {
        this.drawEnd = point;
        this.renderDrawPreview();
        return;
      }

      if (this.marquee) {
        this.marquee.end = point;
        this.drawGroupRings();
        return;
      }

      const points = this.rulerPoints;
      if (!points) return;
      points[points.length - 1] = point;
      this.emitRuler();
    });

    const end = () => {
      if (this.bandGrab) {
        this.bandGrab = null;
        this.viewport?.plugins.resume('drag');
        const road = this.chase.bandRoad();
        if (road) this.onRoadBandChange?.(road);
        this.dragEndedAt = performance.now();
        this.layerPickSpent = true;
        return;
      }
      const grab = this.vehicleGrab;
      if (grab) {
        this.vehicleGrab = null;
        this.viewport?.plugins.resume('drag');
        if (!grab.moved) return;
        const centre = this.chase.commitDrag();
        if (centre) this.onVehicleMove?.(grab.id, centre.x, centre.y);
        // Puszczenie przeciągnięcia nie jest rozkazem marszu ani klikiem w auto.
        this.dragEndedAt = performance.now();
        this.layerPickSpent = true;
        return;
      }
      if (this.marquee) {
        const marquee = this.marquee;
        const dragged =
          Math.abs(marquee.end.x - marquee.start.x) >= DRAG_THRESHOLD_PX ||
          Math.abs(marquee.end.y - marquee.start.y) >= DRAG_THRESHOLD_PX;
        const picked = dragged ? this.tokensInMarquee() : null;
        this.marquee = null;
        this.viewport?.plugins.resume('drag');
        this.drawGroupRings();
        // Gest, który nie ruszył się z miejsca, **nie jest ramką** — to zwykły
        // `Shift`+klik, czyli załamanie trasy marszu z 16e, i `clicked` zaraz
        // je dołoży. Bez tego progu każde takie kliknięcie zdejmowałoby przy
        // okazji zaznaczenie grupowe.
        if (picked === null) return;
        // Pusta ramka też coś znaczy: „nie ci" — zdejmuje zaznaczenie, zamiast
        // zostawiać pod spodem poprzednie sześć figur.
        this.onGroupSelect?.(picked);
        return;
      }
      // Uchwyt puszczony (27l) — przed wszystkimi gestami rysowania, bo żaden
      // z nich nie mógł się zacząć: chwyt uchwytu kończy `pointerdown`.
      if (this.sceneDrag) {
        this.releaseSceneHandle();
        return;
      }
      if (this.coverRectStart) {
        const rect = this.coverGestureRect();
        const at = this.coverRectEnd;
        this.coverRectStart = null;
        this.coverRectEnd = null;
        this.viewport?.plugins.resume('drag');
        this.drawCoverLayer();
        if (this.tapPick(at)) return;
        if (rect) this.onCoverRect?.(rect);
        return;
      }
      if (this.zoneRectStart) {
        const rect = this.zoneGestureRect();
        const at = this.zoneRectEnd;
        this.zoneRectStart = null;
        this.zoneRectEnd = null;
        this.viewport?.plugins.resume('drag');
        this.drawZoneLayer();
        if (this.tapPick(at)) return;
        if (rect) this.onZoneRect?.(rect);
        return;
      }
      if (this.fogStroke || this.fogRectStart) {
        const shape = this.fogGestureShape();
        this.fogStroke = null;
        this.fogRectStart = null;
        this.fogRectEnd = null;
        this.viewport?.plugins.resume('drag');
        this.onFogPreview?.(null);
        if (shape) this.onFogPaint?.(shape);
        return;
      }
      if (this.drawPoints || this.drawStart) {
        let shape = this.drawGestureShape();
        // Freehand arrives at pointer rate; simplifying here — before the wire,
        // not after — is what keeps one stroke a single small row.
        if (shape?.kind === 'path' && this.draw.tool === 'pencil') {
          shape = { kind: 'path', points: simplifyPath(shape.points, DRAW_SIMPLIFY_TOLERANCE) };
        }
        const at = this.drawEnd ?? this.drawPoints?.[this.drawPoints.length - 1] ?? null;
        this.drawPoints = null;
        this.drawStart = null;
        this.drawEnd = null;
        this.viewport?.plugins.resume('drag');
        if (this.tapPick(at)) {
          this.drawPreview.clear();
          return;
        }
        // The preview stays on screen until the server answers, so a stroke
        // never blinks out of existence while the ack is in flight.
        if (shape) this.onDrawingCreate?.(shape);
        else this.drawPreview.clear();
        return;
      }
      if (this.rulerPoints) this.finishRuler();
    };
    viewport.on('pointerup', end);
    viewport.on('pointerupoutside', end);
  }

  /**
   * Drops a waypoint at the pointer, turning the measurement into a polyline.
   * Called from the map component on Space, the way Foundry uses Ctrl.
   */
  addRulerWaypoint(): void {
    const points = this.rulerPoints;
    if (!points || points.length >= 24) return;
    const last = points[points.length - 1]!;
    points.push({ ...last });
    this.emitRuler();
  }

  private finishRuler(): void {
    this.rulerPoints = null;
    this.viewport?.plugins.resume('drag');
    this.onRulerChange?.(null);
  }

  private emitRuler(): void {
    if (this.rulerPoints) this.onRulerChange?.(this.rulerPoints.map((p) => ({ ...p })));
  }

  /**
   * World units per screen pixel. Overlay text and line widths are multiplied
   * by it so a label stays the same size on screen at any zoom — a map drawn
   * at 4096 px is usually viewed at 0.18×, where an unscaled 18 px label would
   * render three pixels tall and be unreadable.
   */
  private overlayScale(): number {
    const scale = this.viewport?.scale.x ?? 1;
    return scale > 0 ? 1 / scale : 1;
  }

  /** Redraws every measurement on the map — the local one plus the remote ones. */
  setRulers(lines: RulerLine[]): void {
    if (this.destroyed) return;
    this.lastRulers = lines;
    this.rulerGraphics.clear();
    for (const text of this.overlayTexts) text.destroy();
    this.overlayTexts.length = 0;
    const scene = this.scene;
    if (!scene) return;
    const k = this.overlayScale();

    for (const line of lines) {
      if (line.points.length < 2) continue;
      const first = line.points[0]!;
      this.rulerGraphics.moveTo(first.x, first.y);
      for (const point of line.points.slice(1)) this.rulerGraphics.lineTo(point.x, point.y);
      this.rulerGraphics.stroke({ color: line.color, width: 3 * k, alpha: 0.9 });
      for (const point of line.points) {
        this.rulerGraphics.circle(point.x, point.y, 5 * k).fill({ color: line.color, alpha: 0.9 });
      }

      const metres = polylineMetres(line.points, scene);
      const squares = squaresForDistance(metres, scene);
      const end = line.points[line.points.length - 1]!;
      const label = new Text({
        text: `${line.userName ? `${line.userName}: ` : ''}${formatMetres(metres)} · ${formatSquares(squares)}`,
        style: {
          fontFamily: 'system-ui, sans-serif',
          fontSize: 18,
          fill: 0xffffff,
          stroke: { color: 0x000000, width: 4 },
        },
      });
      label.scale.set(k);
      label.position.set(end.x + 12 * k, end.y - 28 * k);
      this.overlayLayer.addChild(label);
      this.overlayTexts.push(label);
    }
  }

  /**
   * How far the token being dragged may still go (stage 14c).
   *
   * The circle it draws is explicitly *orientation*: it measures straight-line
   * reach, while the server charges the length of the route — so walking round
   * a corner runs out sooner than the ring suggests, and the ring is drawn
   * dashed and labelled to admit it. Walls are not in it at all: they never
   * leave the server, which is the whole reason the truth lives there.
   */
  setMoveAllowance(allowance: MoveAllowance | null): void {
    if (this.destroyed) return;
    this.moveAllowance = allowance;
    this.drawMoveOverlay();
    this.updateReach();
  }

  /** Metres of the drag in progress, or null when nothing is being dragged. */
  private draggedMetres(): number | null {
    const drag = this.drag;
    const scene = this.scene;
    if (!drag || !drag.moved || !scene) return null;
    const half = (drag.node.token.size * scene.grid.sizePx) / 2;
    const centres = [...drag.path, { x: drag.lastX, y: drag.lastY }].map((point) => ({
      x: point.x + half,
      y: point.y + half,
    }));
    return polylineMetres(centres, scene);
  }

  /**
   * Paints the reach circle and, while a token is dragged, the ground it has
   * covered — as boot prints, with a running metre count beside the hand.
   *
   * The prints go red the moment the route costs more than the tracker says is
   * left: the drop would snap back, and finding that out before letting go is
   * the difference between a budget and a trap. Until 12.09 that was a line
   * that went red **end to end**, so it said „too far" without saying where —
   * the boundary between grey and red prints is the same warning with the
   * answer the GM asked for in it („jak daleko dojdzie jego postać w danej
   * turze"), and it costs no extra ink.
   */
  private drawMoveOverlay(): void {
    this.moveGraphics.clear();
    this.moveText?.destroy();
    this.moveText = null;
    const scene = this.scene;
    const allowance = this.moveAllowance;
    if (!scene) return;

    const k = this.overlayScale();
    const drag = this.drag;
    const metres = this.draggedMetres();
    const perMetre = scene.grid.sizePx / (scene.metersPerSquare || 2);
    const factor = allowance && allowance.costFactor > 0 ? allowance.costFactor : 1;
    const spent = metres === null ? 0 : metres * factor;
    const over = allowance !== null && spent > allowance.metresLeft + 0.05;

    // The reach circle sits on the token that owns the budget — while it is
    // being dragged, on the position it is being dragged *from*, because that
    // is where the metres are measured from. Only when `showReach` says so.
    if (allowance?.showReach && allowance.metresLeft > 0) {
      const node = this.tokenNodes.get(allowance.tokenId);
      if (node) {
        const origin =
          drag?.node === node
            ? { x: drag.path[0]?.x ?? node.x, y: drag.path[0]?.y ?? node.y }
            : { x: node.x, y: node.y };
        const half = (node.token.size * scene.grid.sizePx) / 2;
        const radius = (allowance.metresLeft / factor) * perMetre;
        this.moveGraphics
          .circle(origin.x + half, origin.y + half, radius)
          .stroke({ color: 0x4ade80, width: 1.5 * k, alpha: 0.5 });
      }
    }

    if (!drag || metres === null) {
      // Marsz trzyma tę samą pulę odcisków i jest z ciągnięciem rozłączny
      // (klik w cokolwiek zatrzymuje idącą figurę) — ale ten rysunek odświeża
      // się też **w trakcie** marszu, ilekroć tracker przyśle nowy budżet.
      // Bez tego warunku ślad idącej figury migałby raz na taką przesyłkę.
      if (!this.march) this.trailPrints.hide();
      return;
    }
    const half = (drag.node.token.size * scene.grid.sizePx) / 2;
    this.drawWalkedTrail(
      this.trailPrints,
      this.moveGraphics,
      [...drag.path, { x: drag.lastX, y: drag.lastY }],
      scene,
      half,
      allowance && allowance.metresLeft >= 0 ? allowance.metresLeft / factor : null,
      1,
    );

    const label = new Text({
      text:
        allowance === null
          ? formatMetres(metres)
          : `${formatMetres(spent)} / ${formatMetres(allowance.metresLeft)}`,
      style: {
        fontFamily: 'system-ui, sans-serif',
        fontSize: 18,
        fill: over ? 0xfca5a5 : 0xbbf7d0,
        stroke: { color: 0x0b1220, width: 4 },
      },
    });
    label.scale.set(k);
    label.position.set(drag.lastX + half + 12 * k, drag.lastY + half - 30 * k);
    this.overlayLayer.addChild(label);
    this.moveText = label;
  }

  /**
   * The token this viewer steers (stage 16e). Only ever a token they may move —
   * the caller decides that, because „may I move this?" is an ownership
   * question and this file does not know who is logged in.
   */
  setSelection(tokenId: string | null, reason: SelectionChange = 'pick'): void {
    if (this.destroyed) return;
    // The rail outlives the selection, so the same figure is sometimes still
    // news to the store — which cases, and why: `reportsSelection`.
    const previous = this.selectedTokenId;
    if (previous !== tokenId) this.applySelection(tokenId);
    if (reportsSelection(previous, tokenId, reason)) this.onSelectionChange?.(tokenId, reason);
  }

  /**
   * Wyrównuje pierścień do figury, którą store **już** uznał za prowadzoną
   * (etap 35) — bez zgłaszania zmiany z powrotem.
   *
   * Potrzebne dokładnie w jednym miejscu i z jednego powodu: zaznaczenie
   * grupowe wybiera kotwicę **w store**, bo tylko on wie, co ostatecznie
   * wyszło z `Shift`+kliknięcia. Gdyby wyrównanie szło przez `setSelection`,
   * odesłałoby `onSelectionChange` → `select(anchor)` → a ten świadomie zeruje
   * grupę (patrz `selectionStore`), czyli ramka kasowałaby sama siebie.
   *
   * Znalezione przy oględzinach 05.09: po ramce lewy panel opisywał kotwicę,
   * a mapa nie miała pierścienia i klik w podłogę nikogo nie wysyłał w drogę.
   */
  syncSteering(tokenId: string | null): void {
    if (this.destroyed || this.selectedTokenId === tokenId) return;
    this.applySelection(tokenId);
  }

  /** Wspólny środek obu dróg: co się dzieje z mapą, gdy zmienia się prowadzona figura. */
  private applySelection(tokenId: string | null): void {
    this.selectedTokenId = tokenId;
    this.walkWaypoints = [];
    this.walkTarget = null;
    this.walkHover = null;
    // The reticle belongs to whoever was doing the aiming; a new figure has
    // not raised a weapon yet.
    this.clearAim();
    this.drawSelectionRing();
    // Narożniki trwałego celu idą za prowadzoną figurą (etap 50c).
    this.drawAimReticle();
    this.drawWalkPreview();
    this.updateReach();
    this.applyMapCursor();
  }

  /**
   * Które figury są zaznaczone grupowo (etap 35) — lustro `selectionStore`.
   *
   * Renderer tego stanu **nie tworzy**: ramka i `Shift`+klik zgłaszają się
   * callbackiem, store rozstrzyga, a tutaj wraca gotowa lista. Ten sam układ,
   * co przy pojedynczym zaznaczeniu — dzięki niemu `Ctrl+A` z klawiatury i
   * ramka z myszy dochodzą do tego samego miejsca jedną drogą.
   */
  setGroupSelection(tokenIds: readonly string[]): void {
    if (this.destroyed) return;
    this.groupTokenIds = [...tokenIds];
    this.drawGroupRings();
  }

  /**
   * `Ctrl+A`: bierze wszystkie figury, którymi ten widz może sterować.
   *
   * Ten sam filtr, którym sieje ramka (`movableTokens`), i to jest cały powód,
   * dla którego mieszka tutaj, a nie w `MapArea`: dwie listy „co wolno wziąć"
   * rozjechałyby się przy pierwszej zmianie reguł własności.
   */
  selectAllSteerable(): void {
    if (this.destroyed) return;
    const picked: string[] = [];
    for (const [id, node] of this.tokenNodes) {
      if (node.destroyed) continue;
      if (this.movableTokens.get(id) === false) continue;
      picked.push(id);
    }
    this.onGroupSelect?.(picked);
  }

  /** Czy wolno teraz ciągnąć całą grupę naraz (poza walką tak, w walce nie). */
  setGroupDragAllowed(allowed: boolean): void {
    this.groupDragAllowed = allowed;
  }

  /**
   * Obwódki zaznaczonych figur i ramka, którą się je bierze.
   *
   * Ciągła i niebieska, w odróżnieniu od białej przerywanej wokół figury
   * **prowadzonej**: na tej jednej, która jest jednym i drugim, obie muszą dać
   * się odczytać naraz — dokładnie tak, jak pierścień właściciela i bursztynowa
   * poświata tury czytają się obok siebie od 27h.
   */
  private drawGroupRings(): void {
    this.groupGraphics.clear();
    const scene = this.scene;
    if (!scene) return;
    const k = this.overlayScale();
    for (const id of this.groupTokenIds) {
      const node = this.tokenNodes.get(id);
      if (!node || node.destroyed) continue;
      const half = (node.token.size * scene.grid.sizePx) / 2;
      // Poza oprawą figury, jak obrączka zaznaczenia (12.09) — `half` przestało
      // być brzegiem żetonu, odkąd pasek życia leży na zewnątrz portretu.
      this.groupGraphics
        .circle(node.x + half, node.y + half, Math.max(half, node.outerRadius) + 8 * k)
        .stroke({ color: GROUP_RING_COLOR, width: 3 * k, alpha: 0.9 });
    }
    const marquee = this.marquee;
    if (!marquee) return;
    const x = Math.min(marquee.start.x, marquee.end.x);
    const y = Math.min(marquee.start.y, marquee.end.y);
    const width = Math.abs(marquee.end.x - marquee.start.x);
    const height = Math.abs(marquee.end.y - marquee.start.y);
    this.groupGraphics
      .rect(x, y, width, height)
      .fill({ color: GROUP_RING_COLOR, alpha: 0.12 })
      .rect(x, y, width, height)
      .stroke({ color: GROUP_RING_COLOR, width: 2 * k, alpha: 0.9 });
  }

  /** Figury, które stanęły w ramce — tylko te, którymi ten widz może sterować. */
  private tokensInMarquee(): string[] {
    const scene = this.scene;
    const marquee = this.marquee;
    if (!scene || !marquee) return [];
    const left = Math.min(marquee.start.x, marquee.end.x);
    const right = Math.max(marquee.start.x, marquee.end.x);
    const top = Math.min(marquee.start.y, marquee.end.y);
    const bottom = Math.max(marquee.start.y, marquee.end.y);
    const picked: string[] = [];
    for (const [id, node] of this.tokenNodes) {
      if (node.destroyed) continue;
      // Filtr, na którym stoi całe „gracz dostaje pod kontrolę wyłącznie swoje
      // figury": ramka nie bierze niczego, czego ten widz i tak nie ruszy.
      if (this.movableTokens.get(id) === false) continue;
      const extent = node.token.size * scene.grid.sizePx;
      // Przecięcie, nie zawieranie: ganger dwa razy większy od ramki ma się
      // złapać, a przy zoomie stołu trafienie w całą figurę bywa trudne.
      if (node.x > right || node.x + extent < left) continue;
      if (node.y > bottom || node.y + extent < top) continue;
      picked.push(id);
    }
    return picked;
  }

  /* ── Ping (etap 35) ──────────────────────────────────────────────────── */

  /**
   * Kółko z imieniem w tym miejscu, gasnące samo po `MAP_PING_TTL_MS`.
   *
   * Rysowane w pikselach ekranu (`overlayScale`), jak każda inna nakładka: przy
   * zoomie stołu ping o światowym promieniu byłby kropką, a na przybliżonej
   * mapie zasłoniłby pół pokoju.
   */
  addPing(x: number, y: number, userName: string): void {
    if (this.destroyed || !this.scene) return;
    const node = new Container();
    const ring = new Graphics();
    node.addChild(ring);
    const label = new Text({
      text: userName,
      style: {
        fontFamily: 'system-ui, sans-serif',
        fontSize: 16,
        fill: PING_COLOR,
        stroke: { color: 0x0b1220, width: 4 },
      },
    });
    label.anchor.set(0.5, 1);
    node.addChild(label);
    node.position.set(x, y);
    this.pingLayer.addChild(node);
    this.pings.push({ node, ring, x, y, at: performance.now() });
  }

  /**
   * Przesuwa widok na ten punkt — ping MG w wariancie „przyciągnij widok".
   *
   * Bez animacji i bez zmiany zoomu: to jest gest „popatrz tutaj", a nie
   * podróż. Kto oglądał inny róg mapy, ma zobaczyć wskazane miejsce w tej samej
   * skali, w której pracował.
   */
  pullViewTo(x: number, y: number): void {
    if (this.destroyed) return;
    this.viewport?.moveCenter(x, y);
    this.refreshOverlays();
  }

  /**
   * Kadr na figurze — tura NPC-a i portret z pasa inicjatywy u MG (etap 50b).
   *
   * Zawsze środek, także gdy figura już jest w widoku (decyzja MG z 10.10,
   * wzór Foundry), krótkim przejazdem zamiast skoku, żeby było widać, skąd
   * kamera przyszła. Zoom zostaje. Ręka na mapie przerywa przejazd.
   */
  frameToken(tokenId: string): void {
    const node = this.tokenNodes.get(tokenId);
    const scene = this.scene;
    if (!node || node.destroyed || !scene) return;
    const half = (node.token.size * scene.grid.sizePx) / 2;
    this.framePoint(node.x + half, node.y + half);
  }

  /**
   * Kadr na punkcie sceny — tym samym przejazdem co `frameToken`. Urządzenie
   * przejęte w Sieci (20.10) bywa figurą, której gracz na mapie nie ma, więc
   * okno Sieci podaje punkt, a nie figurę. `screenOffset` (px ekranu) stawia
   * punkt obok środka — tam, gdzie mapy nie zasłania okno.
   */
  framePoint(
    x: number,
    y: number,
    screenOffset?: { x: number; y: number },
    sideInsets?: { left: number; right: number },
  ): void {
    const viewport = this.viewport;
    if (this.destroyed || !viewport) return;
    if (sideInsets) this.setSideInsets(sideInsets);
    const scale = viewport.scale.x || 1;
    viewport.animate({
      position: {
        x: x - (screenOffset?.x ?? 0) / scale,
        y: y - (screenOffset?.y ?? 0) / scale,
      },
      time: FRAME_TOKEN_MS,
      ease: 'easeInOutSine',
      removeOnInterrupt: true,
    });
  }

  /**
   * Zasłonięte brzegi mapy (okno Sieci, 70f pkt 1): o tyle granica kamery
   * wychodzi poza scenę z każdej strony. Zera oddają zwykłą granicę.
   */
  setSideInsets(insets: { left: number; right: number }): void {
    const left = Math.max(0, insets.left);
    const right = Math.max(0, insets.right);
    if (left === this.sideInsetPx.left && right === this.sideInsetPx.right) return;
    this.sideInsetPx = { left, right };
    this.applyCameraBounds();
  }

  /** Środek widoku w punktach sceny — `map-frame.ts` po nim poznaje rękę na mapie. */
  viewCentre(): { x: number; y: number } | null {
    const viewport = this.viewport;
    if (this.destroyed || !viewport) return null;
    const { x, y } = viewport.center;
    return { x, y };
  }

  /**
   * Punkt sceny we współrzędnych okna przeglądarki (`clientX`/`clientY`) —
   * albo `null`, gdy płótna jeszcze nie ma. Czyta to wyłącznie hak testów E2E
   * (`e2e-hook.ts`): automat klika w płótno z kamery, a nie z pikseli zrzutu.
   */
  /**
   * Liczniki sceny Pixi dla haka testów E2E (T7c: wyciek pamięci) — węzły drzewa,
   * napisy, tekstury na karcie graficznej z przybliżoną wagą (RGBA) i wpisy
   * `Assets`. Wołane wyłącznie z bloku `MODE === 'e2e'` w `e2e-hook.ts`.
   */
  e2eCounts(): Record<string, number> | null {
    if (this.destroyed || !this.viewport) return null;
    let nodes = 0;
    let texts = 0;
    const walk = (node: Container) => {
      nodes += 1;
      if (node instanceof Text) texts += 1;
      for (const child of node.children) walk(child);
    };
    walk(this.app.stage);
    // Lista menedżera ma dziury po zwolnionych teksturach (Firefox, WebGL).
    const managed = (
      this.app.renderer.texture as unknown as {
        managedTextures?: readonly ({ pixelWidth: number; pixelHeight: number } | null)[];
      }
    ).managedTextures?.filter((t) => t !== null);
    const cache = (Cache as unknown as { _cache?: Map<unknown, unknown> })._cache;
    return {
      nodes,
      texts,
      gpuTextures: managed?.length ?? -1,
      gpuTextureMb:
        Math.round(
          ((managed ?? []).reduce((sum, t) => sum + t.pixelWidth * t.pixelHeight * 4, 0) /
            1024 /
            1024) *
            10,
        ) / 10,
      assetsCached: cache?.size ?? -1,
      tokenNodes: this.tokenNodes.size,
      // Osłony widoczne w tej chwili (10.12.2026: gracz widzi je pod kursorem).
      coversShown: [...this.coverNodes.values()].filter((entry) => entry.node.visible).length,
      thermalRings: this.thermal.ringsDrawn,
      radarArrows: this.radar.arrowsDrawn,
      unlitNightCells: this.unlitNightCells,
    };
  }

  worldToClient(point: ScenePoint): ScenePoint | null {
    const viewport = this.viewport;
    if (!viewport || this.destroyed) return null;
    const rect = this.app.canvas.getBoundingClientRect();
    const screen = viewport.toScreen(point.x, point.y);
    return { x: rect.left + screen.x, y: rect.top + screen.y };
  }

  /**
   * Zamyka kamerę w granicach mapy albo ją wypuszcza (decyzja MG, 11.09).
   *
   * Zamknięta jest u **gracza**: ani przeciągnięciem, ani oddaleniem nie wyjdzie
   * poza obraz — ekran zawsze leży w całości wewnątrz mapy. MG zostaje
   * z marginesem, bo ścianę albo osłonę na samej krawędzi rysuje się, mając
   * dokąd wyjechać.
   */
  setCameraLocked(locked: boolean): void {
    if (this.cameraLocked === locked) return;
    this.cameraLocked = locked;
    this.applyCameraBounds();
  }

  /**
   * Przykłada granice przesuwania i oddalania do bieżącej sceny.
   *
   * Wołane przy każdej zmianie sceny **i przy zmianie rozmiaru okna**: dolna
   * granica zbliżenia to `coverZoom`, a ta zależy od kształtu płótna — bez tego
   * rozciągnięte okno odsłania czerń przy niezmienionym zoomie.
   *
   * Uwaga na `clampZoom`: wtyczka pixi-viewport czyta **albo** `minWidth`/
   * `maxWidth`, **albo** `minScale`/`maxScale` (pierwsza para wygrywa i drugiej
   * już nie patrzy), więc granica „nie oddalaj się poniżej pokrycia" musi być
   * policzona tutaj i podana jako skala.
   */
  private applyCameraBounds(): void {
    const viewport = this.viewport;
    const scene = this.scene;
    if (!viewport || !scene || this.destroyed) return;
    const margin = this.cameraLocked ? 0 : PAN_MARGIN;
    // Okno kreatora pościgu przy prawej krawędzi (03.11) poszerza świat w prawo.
    // `underflow` centruje według `worldWidth`, nie według granic `clamp`, więc
    // rośnie jedno i drugie — scena mniejsza od ekranu staje na lewo od okna.
    const inset = this.frameInsetPx / Math.max(1e-3, viewport.scale.x);
    viewport.worldWidth = scene.width + inset;
    const scale = Math.max(1e-3, viewport.scale.x);
    viewport.clamp({
      left: -scene.width * margin - this.sideInsetPx.left / scale,
      top: -scene.height * margin,
      right: scene.width * (1 + margin) + inset + this.sideInsetPx.right / scale,
      bottom: scene.height * (1 + margin),
      underflow: 'center',
    });
    // Gracz: ani poza mapę, ani dalej niż dwa kadry startowe (11.10.2026).
    const floor = this.cameraLocked
      ? playerMinZoom(scene, { width: viewport.screenWidth, height: viewport.screenHeight })
      : MIN_ZOOM;
    viewport.clampZoom({ minScale: Math.min(floor, MAX_ZOOM), maxScale: MAX_ZOOM });
  }

  /**
   * Kadr startowy gracza: przybliżenie na `PLAYER_VIEW_SQUARES_AROUND` kratek wokół punktu.
   *
   * Osobne od `fitScene`, bo mówi co innego — `fitScene` odpowiada „gdzie jest
   * ta mapa", a to „gdzie jesteś ty". Wołane raz na wejście na scenę; dalej
   * widok należy do gracza.
   */
  frameAround(point: ScenePoint, squaresAround = PLAYER_VIEW_SQUARES_AROUND): void {
    const viewport = this.viewport;
    const scene = this.scene;
    if (!viewport || !scene || this.destroyed) return;
    // Płótno bez rozmiaru to układ strony, który jeszcze nie usiadł — kadr
    // policzony z zera nie miałby z czego wyjść.
    if (viewport.screenWidth <= 0 || viewport.screenHeight <= 0) return;
    const shot = startCamera(
      scene,
      { width: viewport.screenWidth, height: viewport.screenHeight },
      point,
      squaresAround,
    );
    viewport.setZoom(shot.zoom, true);
    viewport.moveCenter(shot.x, shot.y);
    this.refreshOverlays();
  }

  /**
   * Czy punkt sceny stoi w widoku z zapasem od krawędzi (#70) — piątą częścią
   * kadru z każdej strony, żeby figura z podpisem nie siedziała na krawędzi.
   */
  showsWell(point: ScenePoint): boolean {
    const viewport = this.viewport;
    if (!viewport || this.destroyed) return false;
    const marginX = viewport.worldScreenWidth * 0.2;
    const marginY = viewport.worldScreenHeight * 0.2;
    return (
      point.x >= viewport.left + marginX &&
      point.x <= viewport.right - marginX &&
      point.y >= viewport.top + marginY &&
      point.y <= viewport.bottom - marginY
    );
  }

  /**
   * Bieżnia sceny pościgu (65b). Zwykłe tło przestaje się rysować, gdy tylko
   * zapętlona tekstura jest gotowa — do tego czasu stoi pod nią jak zawsze.
   */
  private readonly tickChase = (ticker: { deltaMS: number }): void => {
    const gliding = this.chase.gliding;
    this.chase.tick(ticker.deltaMS / 1000);
    this.background.renderable = !this.chase.road.visible;
    // Dojazd aut (72d2): figury w fotelach i obrączki jadą z autem takim, jakie
    // widać — także w klatce, w której dojazd się kończy. Kamera gracza idzie
    // za autem w każdej klatce, więc i skok bez dojazdu (`prefers-reduced-motion`).
    if (gliding) this.followChaseGlide();
    else this.followCamera();
  };

  /** Auto, za którym jedzie kamera gracza (65c; od 72d2 płynnie) i jego ostatni widoczny środek. */
  private followedVehicle: { id: string; at: ScenePoint | null } | null = null;

  /**
   * Kamera gracza jedzie za autem, w którym siedzi jego figura (65c): o tyle,
   * o ile przesunęło się auto na ekranie, więc stoi ono w tym samym miejscu.
   * `null` — kamera stoi (MG, pieszy).
   */
  setFollowedVehicle(id: string | null): void {
    if (this.followedVehicle?.id === id) return;
    this.followedVehicle = id ? { id, at: this.chase.shownVehicleCentre(id) } : null;
  }

  /** Przesuwa kamerę za śledzonym autem o jego ruch na ekranie od ostatniej klatki. */
  private followCamera(): void {
    const followed = this.followedVehicle;
    const viewport = this.viewport;
    if (!followed || !viewport) return;
    const at = this.chase.shownVehicleCentre(followed.id);
    const was = followed.at;
    followed.at = at;
    // Ciągnięcia nie śledzimy — kamera uciekałaby spod kursora.
    if (!at || !was || this.chase.isDragging(followed.id)) return;
    const dx = at.x - was.x;
    const dy = at.y - was.y;
    if (dx === 0 && dy === 0) return;
    const { x, y } = viewport.center;
    viewport.moveCenter(x + dx, y + dy);
  }

  /** Klatka dojazdu: figury w fotelach, kamera i obrączki za autami. */
  private followChaseGlide(): void {
    this.placeSeatedTokens();
    this.followCamera();
    if (!this.chase.gliding) {
      this.refreshOverlays();
      return;
    }
    this.drawSelectionRing();
    this.drawGroupRings();
    this.drawAimReticle();
  }

  /**
   * Figury w fotelach stoją w fotelach auta takiego, jakie widać (72d2) — na
   * miejscu to dokładnie pozycja z serwera, w dojeździe jadą z autem. Figura
   * piesza, która zostaje w tyle z drogą (28.11), stoi tam, dokąd dojechała.
   */
  private placeSeatedTokens(): void {
    if (this.drag) return;
    for (const node of this.tokenNodes.values()) {
      if (this.march?.node === node) continue;
      const seat = node.token.vehicleSeat;
      const at = seat
        ? this.chase.seatedTokenAt(seat, node.token.size)
        : this.chase.shownLooseTokenAt(node.token.id);
      if (at) node.position.set(at.x, at.y);
    }
  }

  /**
   * Dymek nad figurą psa (etap 83c2). Bez figury u siebie — bez dymka: serwer
   * nie wysyła figur, których ten widz nie widzi, więc szczekanie zza ściany
   * zostaje samym wierszem czatu.
   */
  showCreatureBubble(tokenId: string, line: string): boolean {
    if (this.destroyed || !this.scene) return false;
    const node = this.tokenNodes.get(tokenId);
    if (!node || node.destroyed) return false;
    this.bubbles.show(tokenId, line);
    return true;
  }

  private readonly tickBubbles = (): void => {
    if (this.destroyed || !this.bubbles.busy) return;
    const scene = this.scene;
    this.bubbles.tick(this.app.ticker.deltaMS, this.overlayScale(), (tokenId) => {
      const node = this.tokenNodes.get(tokenId);
      if (!node || node.destroyed || !scene) return null;
      return { x: node.x, y: node.y, extent: node.token.size * scene.grid.sizePx };
    });
  };

  private readonly tickPing = (): void => {
    if (this.pings.length === 0) return;
    const now = performance.now();
    const k = this.overlayScale();
    for (let index = this.pings.length - 1; index >= 0; index--) {
      const ping = this.pings[index]!;
      const progress = (now - ping.at) / MAP_PING_TTL_MS;
      if (progress >= 1) {
        ping.node.destroy(DESTROY_TREE);
        this.pings.splice(index, 1);
        continue;
      }
      // Trzy fale zamiast jednej: jedno kółko na dwusekundowym zaniku ginie
      // w tle mapy, trzy rozchodzące się czyta się jak puknięcie w stół.
      ping.ring.clear();
      for (let wave = 0; wave < 3; wave++) {
        const phase = (progress * 3 - wave) % 3;
        if (phase < 0 || phase > 1) continue;
        ping.ring
          .circle(0, 0, (10 + phase * 34) * k)
          .stroke({ color: PING_COLOR, width: 3 * k, alpha: (1 - phase) * (1 - progress) });
      }
      ping.node.scale.set(1);
      const label = ping.node.children[1] as Text | undefined;
      if (label) {
        label.scale.set(k);
        label.position.set(0, -18 * k);
        label.alpha = 1 - progress;
      }
    }
  };

  /**
   * Draws the selection ring around the steered figure, in screen-constant
   * weight. Dashed, so it cannot be mistaken for the solid owner ring under it
   * or the amber turn halo outside it — on a token that is yours, selected and
   * acting, all three have to be readable at once.
   */
  private drawSelectionRing(): void {
    this.selectGraphics.clear();
    const scene = this.scene;
    const node = this.selectedTokenId ? this.tokenNodes.get(this.selectedTokenId) : undefined;
    if (!scene || !node || node.destroyed) return;
    const half = (node.token.size * scene.grid.sizePx) / 2;
    const k = this.overlayScale();
    // Grubość rośnie ze zbliżeniem, ale nie w nieskończoność: przy stole żeton
    // ma kilkanaście pikseli ekranu, więc kreska liczona w pikselach świata
    // znika — a kreska liczona wyłącznie w pikselach ekranu pożarłaby przy
    // oddaleniu cały portret. Sufit to ułamek samej figury, więc obwódka
    // zostaje **obwódką** na każdym zoomie.
    const extent = node.token.size * scene.grid.sizePx;
    // Od 03.10 (#71) obwódka figury z PW ma szerokość paska, więc pogrubienie
    // liczy się od niej, a sufit nigdy nie schodzi poniżej samej obwódki.
    const ring = node.ownerRingWidth;
    const width = Math.min(Math.max(ring * 1.8, 3.5 * k), Math.max(extent * 0.14, ring * 1.25));
    const centre = { x: node.x + half, y: node.y + half };
    const radius = node.ownerRingRadius;
    // Ciemna koszulka po obu stronach, jak pod obrączką PW: pogrubiona obwódka
    // leży wprost na rysunku mapy, a ten bywa i czarny, i piaskowy.
    this.selectGraphics
      .circle(centre.x, centre.y, radius)
      .stroke({ color: 0x05070d, width: width + 2 * k, alpha: 0.55 })
      .circle(centre.x, centre.y, radius)
      .stroke({ color: node.ownerRingTint, width, alpha: 1 });

    // Uchwyt obrotu (27j) to od 26.09 **sam grot** (zlecenie MG): najpierw
    // zniknął biały patyk od środka figury, który przecinał portret, potem
    // kropka na czubku grotu — „niepotrzebna", bo grot i tak mówi, gdzie
    // chwycić. Rysuje się tu tylko to, czego figura sama nie pokazuje: blady,
    // pusty zarys grotu u góry, gdy nikt jej jeszcze nie obrócił — inaczej nie
    // byłoby widać, że obrócić ją w ogóle można.
    if (node.facing !== null || this.rotating !== null) return;
    if (this.movableTokens.get(node.tokenId) === false) return;
    if (this.operatedTokens.has(node.tokenId)) return;
    const hint = nosePolygon(
      centre.x,
      centre.y,
      -Math.PI / 2,
      Math.max(half, node.outerRadius) + NOSE_GAP,
      extent,
    );
    this.selectGraphics
      .poly(hint)
      .fill({ color: node.ownerRingTint, alpha: 0.18 })
      .poly(hint)
      .stroke({
        color: node.ownerRingTint,
        width: Math.max(1.5 * k, extent * 0.025),
        alpha: 0.8,
        join: 'round',
      });
  }

  // ─────────────── sceneria: zaznaczanie, obrys i dwuklik (27k) ───────────────

  /**
   * Która warstwa jest uzbrojona — a więc co wolno pod nią złapać.
   *
   * To jest **cała** reguła „warstwa" z etapu 27k, zapisana w jednym miejscu:
   * narzędzie świateł nie zaznaczy osłony, choćby leżała dokładnie pod
   * kursorem. Wskaźnik (`pointer`) nie łapie niczego i to też jest decyzja —
   * klik w puste pole przy zaznaczonej figurze jest rozkazem marszu, a warstwa
   * scenerii pod wskaźnikiem odbierałaby ten klik w połowie sesji walki.
   */
  private armedLayerKind(): SceneObjectKind | null {
    if (this.wall.armed) return 'wall';
    if (this.cover.armed) return 'cover';
    if (this.zone.armed) return 'zone';
    if (this.light.armed) return 'light';
    if (this.netPoint.armed) return 'netpoint';
    if (this.notePlacing) return 'note';
    if (this.draw.armed) return 'drawing';
    return null;
  }

  /** Co leży pod tym punktem na uzbrojonej warstwie (i tylko na niej). */
  private pickOnArmedLayer(point: ScenePoint): SceneObjectRef | null {
    const kind = this.armedLayerKind();
    if (!kind) return null;
    const gridSizePx = this.scene?.grid.sizePx ?? 100;
    return pickSceneObject(
      point,
      {
        wall: { walls: this.lastWalls },
        cover: { covers: this.lastCovers },
        zone: { zones: this.lastZones },
        light: { lights: this.lastLights },
        netpoint: { netpoints: this.lastAccessPoints },
        note: { notes: this.lastNotes },
        drawing: { drawings: this.lastDrawings },
      }[kind],
      {
        gridSizePx,
        // Gracz sięga przez cudzą kreskę do własnej pod nią — ta sama reguła,
        // którą serwer i tak wymusza przy usuwaniu.
        canPickDrawing: (drawing) =>
          this.viewerIsGm || (this.viewerId !== null && drawing.authorId === this.viewerId),
      },
    );
  }

  /**
   * Lustro `sceneSelectionStore`: obrys idzie za tym, co wybrał React.
   *
   * Renderer trzyma własną kopię zamiast czytać store w pętli rysowania, bo
   * obrys przerysowuje się przy każdej zmianie powiększenia — tak samo jak
   * pierścień zaznaczonej figury.
   */
  setSceneSelection(ref: SceneObjectRef | null): void {
    if (this.destroyed) return;
    if (sameRef(this.sceneSelected, ref)) return;
    this.sceneSelected = ref;
    this.drawSceneSelectOutline();
  }

  /** Podświetlenie pod kursorem — zgłaszane na zewnątrz, żeby pasek mógł mówić. */
  private setSceneHover(ref: SceneObjectRef | null): void {
    if (sameRef(this.sceneHovered, ref)) return;
    this.sceneHovered = ref;
    this.drawSceneSelectOutline();
    this.applyMapCursor();
    this.onSceneHover?.(ref);
  }

  /**
   * Klik na uzbrojonej warstwie: zaznacza, a przy drugim szybkim kliknięciu w
   * to samo — otwiera kartę.
   *
   * Zwraca `true`, gdy klik został zużyty. Wywołujący ma wtedy **nie** tworzyć
   * niczego nowego, bo gest znaczył „ten obiekt", a nie „tutaj".
   */
  private takeScenePick(ref: SceneObjectRef): boolean {
    const now = performance.now();
    const previous = this.lastScenePick;
    this.lastScenePick = { ref, at: now };
    this.layerPickSpent = true;
    if (previous && sameRef(previous.ref, ref) && now - previous.at < DOUBLE_CLICK_MS) {
      // Dwuklik nie zdejmuje zaznaczenia: karta otwiera się nad obiektem, który
      // nadal jest wybrany, więc `Delete` po jej zamknięciu robi to samo.
      this.onSceneActivate?.(ref);
      return true;
    }
    this.setSceneSelection(ref);
    this.onSceneSelect?.(ref);
    return true;
  }

  /** Czy właśnie trwa gest rysowania — prostokąt, kształt albo łańcuch ścian. */
  private gestureInFlight(): boolean {
    return (
      this.coverRectStart !== null ||
      this.zoneRectStart !== null ||
      this.drawPoints !== null ||
      this.drawStart !== null ||
      this.wallPoints !== null ||
      this.fogStroke !== null ||
      this.fogRectStart !== null
    );
  }

  /**
   * Zapamiętuje, co leżało pod początkiem gestu na warstwie rysowanej
   * przeciągnięciem (osłona, strefa, kształt rysunku).
   */
  private rememberDragPick(point: ScenePoint): void {
    const hit = this.pickOnArmedLayer(point);
    this.dragPick = hit ? { ref: hit, at: point } : null;
  }

  /**
   * Czy ten gest był krótkim kliknięciem w obiekt, a nie rysowaniem?
   *
   * Próg liczony w pikselach **ekranu**, nie sceny: przy oddaleniu 0,18× ta
   * sama drobna nieuwaga ręki to trzydzieści kilka pikseli mapy, więc stały
   * próg w jednostkach świata robiłby z każdego kliknięcia przeciągnięcie.
   */
  private tapPick(at: ScenePoint | null): boolean {
    const pending = this.dragPick;
    this.dragPick = null;
    if (!pending) return false;
    const slop = TAP_SLOP_PX * this.overlayScale();
    if (at && Math.hypot(at.x - pending.at.x, at.y - pending.at.y) > slop) return false;
    return this.takeScenePick(pending.ref);
  }

  /**
   * Obrys zaznaczenia i podświetlenie pod kursorem.
   *
   * Jedna ścieżka `Graphics` na oba stany, bo nigdy nie ma ich więcej niż dwa,
   * a osobna warstwa na najechanie kosztowałaby tyle samo rysowania i jeden
   * dodatkowy powód do rozjechania się. Grubość liczona `overlayScale()` —
   * obrys ma być tak samo widoczny przy każdym powiększeniu, jak pierścień
   * figury obok niego.
   */
  private drawSceneSelectOutline(): void {
    if (this.destroyed) return;
    const g = this.sceneSelectGraphics;
    g.clear();
    const k = this.overlayScale();
    // Najechanie najpierw, żeby zaznaczenie rysowało się nad nim, gdy to ten
    // sam obiekt (kursor stoi nad tym, co się właśnie kliknęło — częsty stan).
    if (this.sceneHovered && !sameRef(this.sceneHovered, this.sceneSelected)) {
      this.strokeSceneObject(g, this.sceneHovered, 0xd6f5ff, 2 * k, 0.55, 4 * k);
    }
    if (this.sceneSelected) {
      // W trakcie przeciągania obrys pokazuje **cel**, nie stan zapisany:
      // to jest jedyna informacja zwrotna, jaką gest ma przed puszczeniem.
      const drag = this.sceneDrag;
      if (drag && sameRef(drag.ref, this.sceneSelected)) {
        this.strokeSceneShape(g, drag.current, 0xffd166, 3 * k, 0.95, 6 * k, drag.ref.kind);
      } else {
        this.strokeSceneObject(g, this.sceneSelected, 0xffd166, 3 * k, 0.95, 6 * k);
      }
      this.drawSceneHandles(g, k);
    }
  }

  /**
   * Kwadraciki w rogach prostokąta i na końcach odcinka (etap 27l).
   *
   * Obiekty punktowe i rysunki ich nie dostają: lampa nie ma czego skalować,
   * a rysunek jest w prostokąt tylko **wpisany** — kwadracik w jego rogu
   * obiecywałby rozciąganie, którego nie ma. Jedno i drugie przesuwa się
   * chwytając samo siebie.
   */
  private drawSceneHandles(g: Graphics, k: number): void {
    const ref = this.sceneSelected;
    if (!ref) return;
    const drag = this.sceneDrag;
    const found =
      drag && sameRef(drag.ref, ref)
        ? { shape: drag.current, moveOnly: drag.moveOnly }
        : this.sceneShapeOf(ref);
    if (!found || found.moveOnly) return;
    const side = SCENE_HANDLE_SIZE_PX * k;
    for (const handle of sceneHandlesOf(found.shape)) {
      g.rect(handle.x - side / 2, handle.y - side / 2, side, side)
        .fill({ color: 0x0b1220, alpha: 0.9 })
        .stroke({ color: 0xffd166, width: 2 * k, alpha: 0.95 });
    }
  }

  /** Obrys dowolnego z trzech kształtów — używany przez podgląd przeciągania. */
  private strokeSceneShape(
    g: Graphics,
    shape: SceneObjectShape,
    color: number,
    width: number,
    alpha: number,
    pad: number,
    kind: SceneObjectKind,
  ): void {
    const stroke = { color, width, alpha };
    if (shape.form === 'segment') {
      g.moveTo(shape.x1, shape.y1)
        .lineTo(shape.x2, shape.y2)
        .stroke({ ...stroke, width: width * 2 });
      for (const end of [
        { x: shape.x1, y: shape.y1 },
        { x: shape.x2, y: shape.y2 },
      ]) {
        g.circle(end.x, end.y, pad * 0.7).fill({ color, alpha });
      }
      return;
    }
    if (shape.form === 'point') {
      // Pinezka ma kotwicę u dołu, więc jej obrys siedzi wyżej niż punkt —
      // ta sama poprawka, którą ma `strokeSceneObject`. Bez niej kółko
      // przeskakiwałoby o własną wysokość w chwili złapania uchwytu.
      const dy = kind === 'note' ? pad * 1.4 : 0;
      g.circle(shape.x, shape.y - dy, pad * 2.2).stroke(stroke);
      return;
    }
    g.rect(shape.x - pad, shape.y - pad, shape.width + pad * 2, shape.height + pad * 2).stroke(
      stroke,
    );
  }

  /**
   * Geometria zaznaczonego obiektu sprowadzona do trzech kształtów (etap 27l).
   *
   * `moveOnly` odróżnia rysunek od osłony: prostokąt osłony da się rozciągnąć
   * za róg, a rysunek jest tylko **wpisany** w prostokąt — jego rogi nie są
   * niczyimi uchwytami, bo skalowanie ścieżki to inna operacja niż przesunięcie
   * jej ramki (i osobny pomysł, nie ten etap).
   */
  private sceneShapeOf(ref: SceneObjectRef): { shape: SceneObjectShape; moveOnly: boolean } | null {
    switch (ref.kind) {
      case 'wall': {
        const wall = this.lastWalls.find((entry) => entry.id === ref.id);
        return wall
          ? {
              shape: { form: 'segment', x1: wall.x1, y1: wall.y1, x2: wall.x2, y2: wall.y2 },
              moveOnly: false,
            }
          : null;
      }
      case 'cover': {
        const cover = this.lastCovers.find((entry) => entry.id === ref.id);
        return cover
          ? {
              shape: {
                form: 'rect',
                x: cover.x,
                y: cover.y,
                width: cover.width,
                height: cover.height,
              },
              moveOnly: false,
            }
          : null;
      }
      case 'zone': {
        const zone = this.lastZones.find((entry) => entry.id === ref.id);
        return zone
          ? {
              shape: { form: 'rect', x: zone.x, y: zone.y, width: zone.width, height: zone.height },
              moveOnly: false,
            }
          : null;
      }
      case 'light': {
        const light = this.lastLights.find((entry) => entry.id === ref.id);
        return light ? { shape: { form: 'point', x: light.x, y: light.y }, moveOnly: true } : null;
      }
      case 'netpoint': {
        const point = this.lastAccessPoints.find((entry) => entry.id === ref.id);
        return point ? { shape: { form: 'point', x: point.x, y: point.y }, moveOnly: true } : null;
      }
      case 'note': {
        const note = this.lastNotes.find((entry) => entry.id === ref.id);
        return note ? { shape: { form: 'point', x: note.x, y: note.y }, moveOnly: true } : null;
      }
      case 'drawing': {
        const drawing = this.lastDrawings.find((entry) => entry.id === ref.id);
        if (!drawing) return null;
        const box = drawingBounds(drawing.shape);
        return {
          shape: { form: 'rect', x: box.x, y: box.y, width: box.width, height: box.height },
          moveOnly: true,
        };
      }
    }
  }

  /**
   * Kursor mówi, że coś da się złapać — jedyna podpowiedź, jaką uchwyt ma
   * przed pierwszym przeciągnięciem. Bez wpisu zostawia kursor warstwy, którym
   * zajmuje się `applyMapCursor`.
   */
  private applyHandleCursor(point: ScenePoint): void {
    const ref = this.sceneSelected;
    const canvas = this.app.canvas as HTMLCanvasElement | undefined;
    if (!canvas) return;
    if (!ref || this.armedLayerKind() !== ref.kind) return;
    const found = this.sceneShapeOf(ref);
    if (!found) return;
    const handle = pickSceneHandle(found.shape, point, this.handleTolerance());
    if (!handle || (found.moveOnly && handle !== 'move')) {
      this.applyMapCursor();
      return;
    }
    canvas.style.cursor = sceneHandleCursor(handle);
  }

  /**
   * Obiekt spod obrysu się zmienił — przerysuj obrys i uchwyty (etap 27l).
   *
   * Wołane z każdego settera list obiektów, bo obrys nie jest kopiowany: rysuje
   * się z **bieżącej** geometrii. Bez tego przesunięta ściana zostawiała żółty
   * ślad tam, gdzie stała przed chwilą — pierwszy błąd znaleziony przy
   * oględzinach 24.08. Redraw kosztuje jedną ścieżkę `Graphics`, a listy
   * przychodzą tylko wtedy, gdy MG coś zmienił.
   */
  private refreshSceneSelectOutline(kind: SceneObjectKind): void {
    if (this.sceneSelected?.kind !== kind && this.sceneHovered?.kind !== kind) return;
    this.drawSceneSelectOutline();
  }

  /** Promień trafienia w uchwyt w pikselach **sceny** — stały na ekranie. */
  private handleTolerance(): number {
    return SCENE_HANDLE_SIZE_PX * this.overlayScale();
  }

  /**
   * Czy ten `pointerdown` złapał uchwyt zaznaczonego obiektu?
   *
   * Uchwyty należą do warstwy, tak samo jak zaznaczenie (27k): narzędzie
   * świateł nie przesunie osłony, choćby leżała pod kursorem. Trwający łańcuch
   * ścian wygrywa z uchwytami — raz zaczętego obrysu pokoju nie przerywa się
   * przesunięciem sąsiedniego muru.
   */
  private grabSceneHandle(point: ScenePoint): boolean {
    const ref = this.sceneSelected;
    if (!ref || this.wallPoints) return false;
    if (this.armedLayerKind() !== ref.kind) return false;
    const found = this.sceneShapeOf(ref);
    if (!found) return false;
    const handle = pickSceneHandle(found.shape, point, this.handleTolerance());
    if (!handle) return false;
    if (found.moveOnly && handle !== 'move') return false;
    this.sceneDrag = {
      ref,
      handle,
      origin: point,
      base: found.shape,
      current: found.shape,
      moveOnly: found.moveOnly,
    };
    this.viewport?.plugins.pause('drag');
    return true;
  }

  /**
   * Dokąd trafi przeciągany punkt. Przyciąganie do kratki jest domyślne,
   * `Ctrl` je wyłącza na czas gestu (rozstrzygnięcie MG z 24.08) — a końcówka
   * ściany łapie **końcówki innych ścian** przed kratką, dokładnie tak jak
   * przy rysowaniu, bo szczelina między dwoma murami jest dziurą, przez którą
   * leje się światło.
   */
  private snapForDrag(ref: SceneObjectRef, precise: boolean): (point: ScenePoint) => ScenePoint {
    const scene = this.scene;
    const grid = scene
      ? { sizePx: scene.grid.sizePx, offsetX: scene.grid.offsetX, offsetY: scene.grid.offsetY }
      : null;
    if (ref.kind === 'wall') {
      const others = this.lastWalls.filter((wall) => wall.id !== ref.id);
      // Przełącznik „przyciągaj do kratki" z paska nadal obowiązuje — tak jak
      // przy rysowaniu, gdzie jego opis obiecuje „końce ścian nadal łapią".
      const useGrid = this.wall.snapGrid && !precise;
      return (point) =>
        snapWallPoint(point, others, {
          gridSizePx: useGrid ? (grid?.sizePx ?? null) : null,
          gridOffsetX: grid?.offsetX,
          gridOffsetY: grid?.offsetY,
        });
    }
    if (precise) return (point) => ({ x: Math.round(point.x), y: Math.round(point.y) });
    return (point) => snapScenePoint(point, grid);
  }

  /** Uchwyt jedzie za kursorem; obiekt stoi, dopóki nie puścimy przycisku. */
  private moveSceneHandle(point: ScenePoint, precise: boolean): void {
    const drag = this.sceneDrag;
    if (!drag) return;
    drag.current = dragSceneShape(drag.base, drag.handle, point, {
      origin: drag.origin,
      snap: this.snapForDrag(drag.ref, precise),
    });
    this.drawSceneSelectOutline();
  }

  /**
   * Koniec gestu. Ruch idzie do wywołującego; **gest bez ruchu wraca jako
   * zwykłe kliknięcie** i to jest tu najważniejsze zdanie.
   *
   * Uchwyt „przesuń" pokrywa cały zaznaczony obiekt, więc drugie kliknięcie
   * dwukliku ląduje na nim, a nie na warstwie. Bez tego przejścia karta nie
   * otwierałaby się nigdy na obiekcie, który jest już zaznaczony — czyli
   * dokładnie na tym, w który MG właśnie kliknął (znalezione przy oględzinach
   * 24.08).
   */
  private releaseSceneHandle(): void {
    const drag = this.sceneDrag;
    if (!drag) return;
    this.sceneDrag = null;
    this.viewport?.plugins.resume('drag');
    this.drawSceneSelectOutline();
    this.applyMapCursor();
    if (JSON.stringify(drag.base) === JSON.stringify(drag.current)) {
      this.takeScenePick(drag.ref);
      return;
    }
    this.onSceneTransform?.(drag.ref, drag.current);
    this.layerPickSpent = true;
  }

  /** Rysuje obrys jednego obiektu — kształt zależy od tego, czym obiekt jest. */
  private strokeSceneObject(
    g: Graphics,
    ref: SceneObjectRef,
    color: number,
    width: number,
    alpha: number,
    pad: number,
  ): void {
    const stroke = { color, width, alpha };
    switch (ref.kind) {
      case 'wall': {
        const wall = this.lastWalls.find((entry) => entry.id === ref.id);
        if (!wall) return;
        g.moveTo(wall.x1, wall.y1)
          .lineTo(wall.x2, wall.y2)
          .stroke({ ...stroke, width: width * 2 });
        // Kropki na końcach: bez nich zaznaczona ściana jest tylko grubszą
        // kreską i nie widać, gdzie się kończy w łańcuchu sąsiadów.
        for (const end of [
          { x: wall.x1, y: wall.y1 },
          { x: wall.x2, y: wall.y2 },
        ]) {
          g.circle(end.x, end.y, pad * 0.7).fill({ color, alpha });
        }
        return;
      }
      case 'cover': {
        const cover = this.lastCovers.find((entry) => entry.id === ref.id);
        if (!cover) return;
        g.rect(cover.x - pad, cover.y - pad, cover.width + pad * 2, cover.height + pad * 2).stroke(
          stroke,
        );
        return;
      }
      case 'zone': {
        const zone = this.lastZones.find((entry) => entry.id === ref.id);
        if (!zone) return;
        g.rect(zone.x - pad, zone.y - pad, zone.width + pad * 2, zone.height + pad * 2).stroke(
          stroke,
        );
        return;
      }
      case 'light': {
        const light = this.lastLights.find((entry) => entry.id === ref.id);
        if (!light) return;
        g.circle(light.x, light.y, pad * 2.2).stroke(stroke);
        return;
      }
      case 'netpoint': {
        const point = this.lastAccessPoints.find((entry) => entry.id === ref.id);
        if (!point) return;
        g.circle(point.x, point.y, pad * 2.2).stroke(stroke);
        return;
      }
      case 'note': {
        const note = this.lastNotes.find((entry) => entry.id === ref.id);
        if (!note) return;
        // Pinezka ma kotwicę u dołu (`anchor.set(0.5, 1)`), więc kółko wokół
        // punktu minęłoby się z glifem o całą jego wysokość.
        g.circle(note.x, note.y - pad * 1.4, pad * 2.2).stroke(stroke);
        return;
      }
      case 'drawing': {
        const drawing = this.lastDrawings.find((entry) => entry.id === ref.id);
        if (!drawing) return;
        const box = drawingBounds(drawing.shape);
        g.rect(box.x - pad, box.y - pad, box.width + pad * 2, box.height + pad * 2).stroke(stroke);
        return;
      }
    }
  }

  /**
   * Where the rotation knob sits right now, or null when there is nothing to
   * turn. Pointing „up" when the figure has never been turned, so the handle is
   * always somewhere the hand can find it rather than nowhere at all.
   */
  private facingKnob(): (ScenePoint & { centre: ScenePoint; reach: number }) | null {
    const scene = this.scene;
    const node = this.selectedTokenId ? this.tokenNodes.get(this.selectedTokenId) : undefined;
    if (!scene || !node || node.destroyed) return null;
    if (this.movableTokens.get(node.tokenId) === false) return null;
    // Kamerę przejętą w Sieci obracają „W lewo” / „W prawo” z belki, nie uchwyt.
    if (this.operatedTokens.has(node.tokenId)) return null;
    const half = (node.token.size * scene.grid.sizePx) / 2;
    const k = this.overlayScale();
    const centre = { x: node.x + half, y: node.y + half };
    // Od 26.09 uchwytem jest sam grot, więc punkt chwytu leży w połowie jego
    // długości. Ale grot liczy się w pikselach świata i przy oddaleniu ma kilka
    // pikseli ekranu — cel chwytu (`reach`, w pikselach ekranu 10) wystaje wtedy
    // poza narysowany grot na zewnątrz, **nie do środka**: strefa chwytu wpuszczona
    // w figurę zabierałaby przeciąganie figury za jej brzeg.
    const outer = Math.max(half, node.outerRadius);
    const tip = noseLength(half * 2);
    const reach = Math.max(10 * k, tip * 0.6);
    const distance = Math.max(outer + NOSE_GAP + tip / 2, outer + reach * 0.8);
    const angle = (((this.rotating?.facing ?? node.facing ?? 0) - 90) * Math.PI) / 180;
    return {
      x: centre.x + Math.cos(angle) * distance,
      y: centre.y + Math.sin(angle) * distance,
      centre,
      reach,
    };
  }

  /** Did this click land on the rotation knob? Starts the turn if it did. */
  private grabFacingKnob(
    point: ScenePoint,
    screen: { x: number; y: number },
    under: TokenNode | null = null,
  ): boolean {
    const knob = this.facingKnob();
    const node = this.selectedTokenId ? this.tokenNodes.get(this.selectedTokenId) : undefined;
    if (!knob || !node) return false;
    if (Math.hypot(point.x - knob.x, point.y - knob.y) > knob.reach) return false;
    this.rotating = {
      tokenId: node.tokenId,
      facing: node.facing ?? 0,
      from: { x: screen.x, y: screen.y },
      moved: false,
      under,
    };
    this.viewport?.plugins.pause('drag');
    this.app.stage.eventMode = 'static';
    this.app.stage.on('pointermove', this.onRotateMove);
    this.app.stage.on('pointerup', this.onRotateEnd);
    this.app.stage.on('pointerupoutside', this.onRotateEnd);
    this.drawSelectionRing();
    return true;
  }

  private readonly onRotateMove = (event: FederatedPointerEvent): void => {
    const rotating = this.rotating;
    const viewport = this.viewport;
    const knob = this.facingKnob();
    if (!rotating || !viewport || !knob) return;
    // Obrót zaczyna się dopiero za progiem kliknięcia (#36): przy oddalonej
    // kamerze strefa chwytu sięga środka sąsiedniego pola, a klik tam znaczy
    // „idź", nie „obróć o 0°".
    if (!rotating.moved) {
      const dx = event.global.x - rotating.from.x;
      const dy = event.global.y - rotating.from.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < viewport.threshold) return;
      rotating.moved = true;
    }
    const world = viewport.toWorld(event.global.x, event.global.y);
    const facing = facingFromDelta(world.x - knob.centre.x, world.y - knob.centre.y);
    if (facing === null || facing === rotating.facing) return;
    rotating.facing = facing;
    // Turned locally first, reported on release: a figure that waited for the
    // server on every degree would lag a hand that is drawing a circle.
    this.tokenNodes.get(rotating.tokenId)?.showFacing(facing);
    this.drawSelectionRing();
  };

  /**
   * Puts a figure's nose back where the store has it — the undo of a refused
   * turn. The local angle outranks the store's by design (see `TokenNode`), so
   * a rejection has to say so out loud rather than wait for a sync.
   */
  showTokenFacing(tokenId: string, facing: number | null): void {
    if (this.destroyed) return;
    this.tokenNodes.get(tokenId)?.showFacing(facing);
    this.drawSelectionRing();
  }

  /**
   * Obrót figury z belki, zanim serwer go potwierdzi (10.12): grot kamery
   * kręci się co klatkę, a kroki serwera, które przychodzą w trakcie, nie
   * cofają go do tyłu. Null — figura wraca do kierunku ze sklepu.
   */
  holdTokenFacing(tokenId: string, facing: number | null): void {
    if (this.destroyed) return;
    const node = this.tokenNodes.get(tokenId);
    if (facing === null) {
      this.heldFacings.delete(tokenId);
      node?.showFacing(node.token.facing ?? null);
    } else {
      this.heldFacings.set(tokenId, facing);
      node?.showFacing(facing);
    }
    this.drawSelectionRing();
  }

  private readonly onRotateEnd = (): void => {
    const rotating = this.rotating;
    this.rotating = null;
    this.app.stage.off('pointermove', this.onRotateMove);
    this.app.stage.off('pointerup', this.onRotateEnd);
    this.app.stage.off('pointerupoutside', this.onRotateEnd);
    this.viewport?.plugins.resume('drag');
    this.drawSelectionRing();
    this.drawWalkPreview();
    // Chwyt bez ruchu nie był obrotem, tylko kliknięciem w pole pod grotem
    // (#36) — `clicked` z `pixi-viewport` ma przejść jak każdy inny klik w mapę.
    // Figura pod grotem dostaje ten klik tak samo (83f): pies przy nodze patrzy na
    // pana, więc jego grot leżał na środku figury pana i klik jej nie brał.
    if (!rotating?.moved) {
      const under = rotating?.under;
      if (under && !under.destroyed && under.tokenId !== rotating.tokenId) {
        this.clickFigure(under, rotating.from.x, rotating.from.y);
      }
      return;
    }
    // The release of a turn is not an order to walk — the same guard a token
    // drag needs, and for the same reason: `pixi-viewport` still calls a short
    // gesture a click on the map underneath it.
    this.dragEndedAt = performance.now();
    this.onTokenFacing?.(rotating.tokenId, rotating.facing);
  };

  /**
   * Does the steered figure have a weapon in hand right now (stage 16f)?
   *
   * Pushed by the action bar, which is the only place that knows. Nothing else
   * about the weapon reaches this file: „can I hit them from here" is a rule
   * and lives in `planCpredAttack`, and the reticle is drawn whether or not the
   * shot would land — the bubble next to it says which.
   */
  setAimReady(active: boolean): void {
    if (this.destroyed || this.aimReady === active) return;
    this.aimReady = active;
    if (!active) this.clearAim();
  }

  /** Blokada zaznaczania MG w walce (etap 50b) — patrz `steerLock`. */
  setSteerLock(locked: boolean): void {
    if (this.destroyed || this.steerLock === locked) return;
    this.steerLock = locked;
    // Celownik nad figurą wisiał według starej reguły („z `Alt`"); następne
    // najechanie postawi go według nowej.
    this.clearAim();
  }

  /**
   * Arms — or puts away — the area template (stages 16d, 16g).
   *
   * `null` is „nothing of the sort in hand", which takes the shape off the map
   * and hands the pointer back to the route preview. Nothing here decides
   * whether the shot is legal; the bar has already asked the rules that
   * question, and the server asks it again when the dice fly.
   */
  setAreaPreview(preview: AreaPreview | null): void {
    if (this.destroyed) return;
    if (samePreview(this.areaPreview, preview)) return;
    this.areaPreview = preview;
    if (!preview) {
      this.areaHover = null;
      this.blastGraphics.clear();
    }
    this.applyMapCursor();
  }

  /**
   * Skok z paska (19.10.2026): pola, na które figura może skoczyć — te, które
   * serwer przyjmie (`token:jump-options`), i tylko te. Null zdejmuje warstwę.
   *
   * Podgląd marszu stoi wtedy w miejscu (`trackWalkHover`): następny klik mówi,
   * gdzie figura wyląduje, a ślady butów obiecywałyby marsz.
   */
  setJumpTargets(targets: JumpTargets | null): void {
    if (this.destroyed) return;
    if (sameJumpTargets(this.jumpTargets, targets)) return;
    this.jumpTargets = targets;
    this.jumpHover = -1;
    if (targets) {
      this.walkHover = null;
      this.walkCursor = '';
      this.drawWalkPreview();
    }
    this.drawJumpTargets();
    this.applyMapCursor();
  }

  /** Które pole lądowania leży pod punktem — indeks w `JumpTargets.cells` albo -1. */
  jumpCellAt(point: ScenePoint): number {
    const targets = this.jumpTargets;
    const scene = this.scene;
    const node = targets ? this.tokenNodes.get(targets.tokenId) : undefined;
    if (!targets || !scene || !node) return -1;
    const extent = node.token.size * scene.grid.sizePx;
    return targets.cells.findIndex(
      (cell) =>
        point.x >= cell.x &&
        point.x < cell.x + extent &&
        point.y >= cell.y &&
        point.y < cell.y + extent,
    );
  }

  private trackJumpHover(point: ScenePoint): void {
    if (!this.jumpTargets) return;
    const hover = this.jumpCellAt(point);
    if (hover === this.jumpHover) return;
    this.jumpHover = hover;
    this.drawJumpTargets();
    this.applyMapCursor();
  }

  /**
   * Pola lądowania: wypełniony kwadrat z obwódką, pod kursorem mocniejszy,
   * a od figury do niego kreska — skąd i dokąd figura przeleci.
   */
  private drawJumpTargets(): void {
    this.jumpGraphics.clear();
    const targets = this.jumpTargets;
    const scene = this.scene;
    const node = targets ? this.tokenNodes.get(targets.tokenId) : undefined;
    if (!targets || !scene || !node || node.destroyed) return;
    const k = this.overlayScale();
    const extent = node.token.size * scene.grid.sizePx;
    const inset = Math.min(extent * 0.08, 6 * k);
    targets.cells.forEach((cell, index) => {
      const hovered = index === this.jumpHover;
      this.jumpGraphics
        .roundRect(
          cell.x + inset,
          cell.y + inset,
          extent - inset * 2,
          extent - inset * 2,
          Math.min(8 * k, extent / 6),
        )
        .fill({ color: JUMP_COLOR, alpha: hovered ? 0.34 : 0.14 })
        .stroke({ color: JUMP_COLOR, width: (hovered ? 3 : 2) * k, alpha: hovered ? 1 : 0.7 });
    });
    const hovered = targets.cells[this.jumpHover];
    if (!hovered) return;
    const half = extent / 2;
    this.jumpGraphics
      .moveTo(node.x + half, node.y + half)
      .lineTo(hovered.x + half, hovered.y + half)
      .stroke({ color: JUMP_COLOR, width: 2.5 * k, alpha: 0.85 });
  }

  /** Follows the pointer with the template; called from the move handler. */
  private trackAreaHover(point: ScenePoint): void {
    const scene = this.scene;
    if (!this.areaPreview || !scene) {
      if (this.areaHover) {
        this.areaHover = null;
        this.blastGraphics.clear();
      }
      return;
    }
    // A blast snaps to the square it will be centred on.
    const aim = snapToSquareCentre(point, scene);
    if (this.areaHover && this.areaHover.x === aim.x && this.areaHover.y === aim.y) return;
    this.areaHover = aim;
    this.drawAreaPreview();
  }

  /**
   * The patch the shot would cover, drawn on the grid it snaps to.
   *
   * Deliberately a filled shape rather than an outline: the question the player
   * is answering is „who is inside", and an outline makes that a guess at the
   * edges — which is exactly where the rule bites.
   */
  private drawAreaPreview(): void {
    this.blastGraphics.clear();
    const scene = this.scene;
    const aim = this.areaHover;
    const preview = this.areaPreview;
    if (!scene || !aim || !preview) return;
    const perPixel = metresPerPixel(scene);
    if (perPixel <= 0) return;
    const k = this.overlayScale();
    const half = preview.sideM / perPixel / 2;
    this.blastGraphics
      .rect(aim.x - half, aim.y - half, half * 2, half * 2)
      .fill({ color: BLAST_COLOR, alpha: 0.18 })
      .stroke({ color: BLAST_COLOR, width: 2.5 * k, alpha: 0.9 });
    // A cross on the centre square: the charge lands on *that* one, and on a
    // 5×5 template the middle is otherwise impossible to point at.
    const cell = scene.grid.sizePx / 2;
    this.blastGraphics
      .moveTo(aim.x - cell, aim.y)
      .lineTo(aim.x + cell, aim.y)
      .moveTo(aim.x, aim.y - cell)
      .lineTo(aim.x, aim.y + cell)
      .stroke({ color: BLAST_COLOR, width: 2 * k, alpha: 0.75 });
  }

  /**
   * Is this token something the pointer is *aiming at* rather than reaching
   * for — and if so, which node?
   *
   * The rule is the one every top-down RPG uses: a figure I steer is somebody I
   * **select**, anybody else is somebody I can **shoot**. Which leaves the GM,
   * who steers the whole map and would otherwise never be able to switch
   * figures — so out of combat the plain click keeps selecting and `Alt` is how
   * they say „this one is a target, not my next pawn". A player holding `Alt`
   * gets the same escape hatch for the rare shot at their own side.
   *
   * W walce (etap 50b) MG prowadzi jedną figurę i dla niego każda inna jest
   * „cudza” (`steerLock`) — przy stole najczęstszą pomyłką był właśnie klik,
   * który zaznaczał gracza zamiast do niego strzelić.
   *
   * The crosshair armed from a sheet (stages 16 and 16b) overrides all of it:
   * that gesture already said „the next token I click is a target".
   */
  private aimTargetFor(node: TokenNode | null, altKey: boolean): TokenNode | null {
    if (!node || node.destroyed) return null;
    // A map tool owns the pointer while it is armed — a fog brush over a
    // portrait paints fog, and a crosshair there would be a lie.
    if (this.mapToolArmed) return null;
    if (this.targeting) return node;
    if (!this.aimReady || !this.selectedTokenId) return null;
    if (node.tokenId === this.selectedTokenId) return null;
    const steerable =
      this.movableTokens.get(node.tokenId) !== false && (!this.steerLock || this.isTurnNpc(node));
    if (steerable && !altKey) return null;
    return node;
  }

  /**
   * Wskazanie celu klikiem — jeden cel albo pytanie o wybór (03.11, zlecenie MG).
   *
   * Stos figur na jednym polu jest dozwolony, a Pixi oddaje klik figurze
   * z wierzchu; bez tego gracz nie mógł strzelić we wroga leżącego pod innym.
   * Kandydatów sądzi ta sama reguła co celownik (`aimTargetFor`), a gracz nie
   * dostaje na liście własnych figur, chyba że trzyma `Alt` (ta sama furtka co
   * przy pojedynczej figurze). Ładunek obszarowy w ręku celuje w pole, nie
   * w figurę, więc wtedy nie ma o co pytać.
   */
  private emitTokenTarget(
    node: TokenNode,
    altKey: boolean,
    globalX: number,
    globalY: number,
  ): void {
    const rect = this.app.canvas.getBoundingClientRect();
    const clientX = rect.left + globalX;
    const clientY = rect.top + globalY;
    const ids = this.stackedAimTargets(node, altKey, globalX, globalY);
    if (ids.length > 1 && this.onTokenTargetChoice && this.areaPreview === null) {
      this.onTokenTargetChoice(ids, clientX, clientY);
      return;
    }
    this.onTokenTarget?.(node.tokenId, clientX, clientY);
  }

  /** Figury pod punktem kliknięcia, w które ten sam klik może celować — od wierzchu stosu. */
  private stackedAimTargets(
    clicked: TokenNode,
    altKey: boolean,
    globalX: number,
    globalY: number,
  ): string[] {
    const viewport = this.viewport;
    if (!viewport) return [clicked.tokenId];
    const world = viewport.toWorld(globalX, globalY);
    const figures = [...this.tokenNodes.values()]
      .filter((node) => !node.destroyed && node !== clicked)
      .map((node) => ({
        id: node.tokenId,
        x: node.x,
        y: node.y,
        side: node.side,
        order:
          (node.parent === this.operatedLayer ? 2 : node.zIndex) * 1_000_000 +
          (node.parent?.getChildIndex(node) ?? 0),
      }));
    return stackedTargetsAt(clicked.tokenId, figures, world.x, world.y, (id) => {
      const node = this.tokenNodes.get(id);
      if (!node || !this.aimTargetFor(node, altKey)) return false;
      if (id === this.selectedTokenId) return false;
      // Gracz nie strzela we własne figury bez `Alt` — u MG „własne” to cała
      // mapa, więc tam rozstrzyga sam `aimTargetFor`.
      return this.viewerIsGm || altKey || this.movableTokens.get(id) === false;
    });
  }

  /**
   * Czy cel z broni w ręku rozstrzyga się dopiero przy puszczeniu (etap 50b).
   *
   * MG w walce celuje w figurę, którą może też przeciągnąć — `pointerdown`
   * nie wie jeszcze, który to gest, więc chwyt zaczyna się jak przeciąganie,
   * a klik w miejscu kończy się celem w `endDrag`. Celownik z karty (16b)
   * i `Alt` zostają przy natychmiastowym celu, jak u gracza.
   */
  private aimsOnRelease(node: TokenNode, altKey: boolean): boolean {
    return (
      this.steerLock && !this.targeting && !altKey && this.movableTokens.get(node.tokenId) !== false
    );
  }

  /**
   * Figura NPC-a, którego jest tura (etap 50b) — tę MG prowadzi z urzędu, więc
   * pod blokadą klik dalej ją bierze. Bez tego `Esc` (ostatni szczebel zdejmuje
   * zaznaczenie) zostawiał MG bez drogi powrotu poza pasem i menu.
   */
  private isTurnNpc(node: TokenNode): boolean {
    return (
      node.tokenId === this.activeTokenId &&
      node.token.ownerId === null &&
      node.token.container === undefined
    );
  }

  /** Puts the reticle on a token, or takes it off; reports both to the caller. */
  private updateAim(node: TokenNode | null, event: FederatedPointerEvent): void {
    const target = this.march ? null : this.aimTargetFor(node, event.altKey === true);
    const id = target?.tokenId ?? null;
    if (id !== this.aimTokenId) {
      this.aimTokenId = id;
      this.drawAimReticle();
      this.applyMapCursor();
      this.turnShooterToAim();
    }
  }

  /**
   * Zdejmuje celownik z zewnątrz — zmiana tury (#64, T8b): dymek i grot wisiały
   * nad celem, dopóki kursor stał w miejscu, także po „Kończę turę”. Najechanie
   * jeszcze raz pokazuje go od nowa, więc planowanie strzału poza turą zostaje.
   */
  dropAim(): void {
    if (this.destroyed) return;
    this.clearAim();
  }

  /** Takes the reticle down — selection changed, weapon put away, scene swapped. */
  private clearAim(): void {
    if (this.aimTokenId === null) return;
    this.aimTokenId = null;
    this.drawAimReticle();
    this.applyMapCursor();
    this.turnShooterToAim();
  }

  /**
   * Grot strzelca idzie za celownikiem (03.10, decyzja MG po T8b: „strzałki
   * powinny się kierować na cel, w który celujemy”).
   *
   * Od drugiej decyzji MG z 03.10 widzi go cały stół: zmiana idzie przez
   * `onAimFacing` jako ulotny `token:aim`, najwyżej raz na sekundę. Kierunek
   * **zapisuje** serwer dalej dopiero przy strzale (`turnTokenToward`, 27j), bo
   * wycelowanie to jeszcze nie decyzja. Zejście celownika oddaje figurze kąt
   * z serwera — chyba że figura właśnie maszeruje, bo wtedy grot prowadzi marsz.
   */
  private turnShooterToAim(): void {
    const previous = this.aimTurnedTokenId;
    this.applyShooterAim();
    const current = this.aimTurnedTokenId;
    if (previous && previous !== current) this.onAimFacing?.(previous, null);
    if (current) this.onAimFacing?.(current, this.tokenNodes.get(current)?.facing ?? null);
  }

  /**
   * Cudzy grot z `token:aim` (03.10). Własny ruch figury ma pierwszeństwo:
   * ten klient ją właśnie ciągnie, prowadzi marszem, obraca gałką albo sam
   * nią celuje — wtedy cudzy kąt byłby drugim, sprzecznym obrazem tej samej
   * figury. `null` oddaje kąt z serwera.
   */
  showRemoteAim(tokenId: string, facing: number | null): void {
    if (this.destroyed) return;
    const node = this.tokenNodes.get(tokenId);
    if (!node || node.destroyed) return;
    if (facing === null) this.remoteAimed.delete(tokenId);
    else this.remoteAimed.add(tokenId);
    if (
      this.aimTurnedTokenId === tokenId ||
      this.march?.node === node ||
      this.drag?.node === node ||
      this.rotating?.tokenId === tokenId
    )
      return;
    node.showFacing(facing ?? this.restFacingOf(node));
    this.drawSelectionRing();
  }

  /** Figura pod kursorem albo null — `T` (etap 50c) pyta, kogo wskazać. */
  tokenUnderPointer(): string | null {
    const id = this.hoveredTokenId;
    const node = id ? this.tokenNodes.get(id) : undefined;
    return node && !node.destroyed ? id : null;
  }

  /** Środek figury w świecie sceny — strzał w trwały cel ładuje tam kubek (etap 50c). */
  tokenCentre(tokenId: string): ScenePoint | null {
    const node = this.tokenNodes.get(tokenId);
    const scene = this.scene;
    if (!node || node.destroyed || !scene) return null;
    const half = (node.token.size * scene.grid.sizePx) / 2;
    return { x: node.x + half, y: node.y + half };
  }

  /**
   * Trwałe cele figur (etap 50c) — z `targetStore`. Grot strzelca patrzy na
   * cel, dopóki cel trwa; narożniki dostaje tylko cel figury, którą ten widz
   * prowadzi.
   */
  setTargets(targets: Readonly<Record<string, string>>): void {
    if (this.destroyed || this.targets === targets) return;
    this.targets = targets;
    this.applyTargetFacings();
    this.drawAimReticle();
    this.drawSelectionRing();
  }

  /** Trwały cel figury, o ile oba żetony stoją na mapie tego widza. */
  private standingTargetOf(node: TokenNode): TokenNode | null {
    const targetId = this.targets[node.tokenId];
    const target = targetId ? this.tokenNodes.get(targetId) : undefined;
    return target && !target.destroyed && target !== node ? target : null;
  }

  /** Kąt od środka jednej figury do środka drugiej; null, gdy stoją na sobie. */
  private facingBetween(from: TokenNode, to: TokenNode): number | null {
    const scene = this.scene;
    if (!scene) return null;
    const half = (node: TokenNode) => (node.token.size * scene.grid.sizePx) / 2;
    return facingFromDelta(
      to.x + half(to) - (from.x + half(from)),
      to.y + half(to) - (from.y + half(from)),
    );
  }

  /**
   * Dokąd patrzy figura, gdy nic jej właśnie nie obraca: na trwały cel (etap
   * 50c), a bez celu — w kąt zapisany na serwerze. Tu wraca grot po zejściu
   * celownika, cudzego grotu i przeciągnięcia.
   */
  private restFacingOf(node: TokenNode): number | null {
    const target = this.standingTargetOf(node);
    const facing = target ? this.facingBetween(node, target) : null;
    return facing ?? node.token.facing ?? null;
  }

  /**
   * Obraca groty strzelców na ich trwałe cele (etap 50c) — po każdej zmianie
   * celów i po każdym przyjściu figur, bo cel albo strzelec mogli się
   * przesunąć. Ustępuje wszystkiemu, co obraca figurę w tej chwili: własnemu
   * celownikowi, marszowi, przeciągnięciu, gałce i cudzemu grotowi.
   */
  private applyTargetFacings(): void {
    const busy = (node: TokenNode) =>
      this.aimTurnedTokenId === node.tokenId ||
      this.march?.node === node ||
      this.drag?.node === node ||
      this.rotating?.tokenId === node.tokenId ||
      this.remoteAimed.has(node.tokenId);
    for (const tokenId of [...this.targetTurned]) {
      const node = this.tokenNodes.get(tokenId);
      if (node && !node.destroyed && this.standingTargetOf(node)) continue;
      this.targetTurned.delete(tokenId);
      if (node && !node.destroyed && !busy(node)) node.showFacing(node.token.facing ?? null);
    }
    for (const tokenId of Object.keys(this.targets)) {
      const node = this.tokenNodes.get(tokenId);
      if (!node || node.destroyed || busy(node)) continue;
      const target = this.standingTargetOf(node);
      const facing = target ? this.facingBetween(node, target) : null;
      if (facing === null) continue;
      node.showFacing(facing);
      this.targetTurned.add(tokenId);
    }
  }

  private applyShooterAim(): void {
    const scene = this.scene;
    const shooter = this.selectedTokenId ? this.tokenNodes.get(this.selectedTokenId) : undefined;
    const target = this.aimTokenId ? this.tokenNodes.get(this.aimTokenId) : undefined;
    const turned = this.aimTurnedTokenId ? this.tokenNodes.get(this.aimTurnedTokenId) : undefined;
    if (turned && !turned.destroyed && turned !== shooter && !this.march) {
      turned.showFacing(this.restFacingOf(turned));
    }
    this.aimTurnedTokenId = null;
    if (!scene || !shooter || shooter.destroyed) return;
    if (!target || target.destroyed || target === shooter) {
      if (turned === shooter && !this.march) shooter.showFacing(this.restFacingOf(shooter));
      return;
    }
    const half = (node: TokenNode) => (node.token.size * scene.grid.sizePx) / 2;
    const facing = facingFromDelta(
      target.x + half(target) - (shooter.x + half(shooter)),
      target.y + half(target) - (shooter.y + half(shooter)),
    );
    if (facing === null) return;
    shooter.showFacing(facing);
    this.aimTurnedTokenId = shooter.tokenId;
  }

  /**
   * Corner brackets round the token under the crosshair.
   *
   * Brackets rather than a fourth ring, and that is the whole design: a token
   * can already be wearing an owner ring, the turn halo and the selection
   * dashes at once, and a circle inside that stack is unreadable. A bracketed
   * box says „sights" in the visual language of every game that has them.
   */
  private drawAimReticle(): void {
    this.aimGraphics.clear();
    // Trwały cel prowadzonej figury (etap 50c) pod celownikiem — gdy kursor
    // stoi na tym samym celu, oba rysunki się nakrywają i to jest w porządku.
    const shooter = this.selectedTokenId ? this.tokenNodes.get(this.selectedTokenId) : undefined;
    const standing = shooter && !shooter.destroyed ? this.standingTargetOf(shooter) : null;
    if (standing) this.strokeBrackets(standing, 2.25, TARGET_MARK_ALPHA);
    const node = this.aimTokenId ? this.tokenNodes.get(this.aimTokenId) : undefined;
    if (node && !node.destroyed) this.strokeBrackets(node, 2.5, 0.95);
  }

  /** Narożniki wokół figury — kształt celownika i trwałego celu. */
  private strokeBrackets(node: TokenNode, width: number, alpha: number): void {
    const scene = this.scene;
    if (!scene) return;
    const half = (node.token.size * scene.grid.sizePx) / 2;
    const k = this.overlayScale();
    // Od 12.09 brzegiem figury bywa obrączka PW, która wystaje poza pole —
    // narożniki liczone od pola siadały na niej i znikały (oględziny 50c).
    const reach = Math.max(half, node.outerRadius) + 6 * k;
    const cx = node.x + half;
    const cy = node.y + half;
    const left = cx - reach;
    const top = cy - reach;
    const right = cx + reach;
    const bottom = cy + reach;
    const arm = (right - left) * AIM_BRACKET;
    const corners: [number, number, number, number][] = [
      [left, top, 1, 1],
      [right, top, -1, 1],
      [left, bottom, 1, -1],
      [right, bottom, -1, -1],
    ];
    for (const [x, y, dx, dy] of corners) {
      this.aimGraphics
        .moveTo(x + dx * arm, y)
        .lineTo(x, y)
        .lineTo(x, y + dy * arm);
    }
    this.aimGraphics.stroke({ color: AIM_COLOR, width: width * k, alpha, cap: 'square' });
  }

  /**
   * Hands in what counts as walkable ground (stage 16e).
   *
   * Null switches route planning off entirely, which is what a scene with no
   * visibility model wants: with no walls and no polygons there is nothing to
   * walk *round*, and a straight line is the whole of the answer.
   *
   * `enforcedFloor` is the part of that ground the server holds a player to on
   * the drop — revealed floor under painted fog (13.09.2026). A landing snapped
   * off a planned route has to stay on it. A field of view is left out on
   * purpose: the server does not judge one, and a sight that has moved on
   * behind a marching figure would pull every interrupted march back a square.
   */
  setWalkPassable(
    isPassable: WalkPassable | null,
    canStep?: WalkStep,
    enforcedFloor?: WalkPassable,
  ): void {
    if (this.destroyed) return;
    this.walkPassable = isPassable;
    this.walkCanStep = canStep;
    this.walkEnforcedFloor = enforcedFloor;
    this.walkHover = null;
    // New rules, so the shaded floor has to be flooded again even though the
    // figure has not moved and its turn has not changed: those are all the
    // cache key knows about. Without this line a wall drawn — or rubbed out —
    // during somebody's turn left the old shape on the map until the token was
    // nudged, which is exactly what it looked like when 27j was checked.
    this.reach = null;
    this.drawWalkPreview();
    this.updateReach();
  }

  /**
   * Why the selected token may not walk right now — „Powalony", „nie twoja
   * tura" — or null when it may. The sentence is the caller's, because every
   * one of those reasons is a rule and rules live in the game system.
   */
  setWalkRefusal(reason: string | null): void {
    if (this.destroyed || this.walkRefusal === reason) return;
    this.walkRefusal = reason;
    this.walkHover = null;
    this.drawWalkPreview();
    this.updateReach();
    this.applyMapCursor();
  }

  /**
   * Ręka chwyciła kubek albo go puściła (17.10). Pixi słucha ruchu wskaźnika na
   * całym dokumencie, więc bez tego potrząsanie kubkiem nad mapą rysowało ślady
   * butów ku kubkowi i celownik na mijanych figurach.
   */
  setCupHeld(held: boolean): void {
    if (this.destroyed || this.cupHeld === held) return;
    this.cupHeld = held;
    this.walkHover = null;
    this.walkCursor = '';
    this.drawWalkPreview();
    if (held) this.clearAim();
    // Cel wskazany pierwszym kliknięciem (etap 52) wraca od razu, bez czekania
    // na ruch ręki.
    else if (this.walkTarget) this.trackWalkHover(this.walkTarget);
    this.applyMapCursor();
  }

  /** Is a token walking a planned route right now? */
  isMarching(): boolean {
    return this.march !== null;
  }

  /** Czy klik wskazał cel, który czeka na drugi klik (etap 54) — dla haka E2E. */
  hasWalkTarget(): boolean {
    return this.walkTarget !== null;
  }

  /**
   * Zdejmuje cel wskazany pierwszym kliknięciem (etap 52) i punkty trasy
   * z `Shift` + klik (etap 54); `true`, gdy coś z tego było.
   */
  cancelWalkTarget(): boolean {
    if (!this.walkTarget && this.walkWaypoints.length === 0) return false;
    this.walkTarget = null;
    this.walkWaypoints = [];
    this.walkHover = null;
    this.setWalkCursor('');
    this.drawWalkPreview();
    this.onWalkNote?.(null);
    return true;
  }

  /**
   * Stops a march where the figure stands (stage 16e) — the hand of the player,
   * or one of the three automatic reasons the caller watches for. The ground
   * already covered is what gets sent and therefore what gets charged.
   *
   * `landing` is `ahead` only for a sighting: see `marchStopPoint`.
   */
  interruptWalk(note: string | null, landing: MarchLanding = 'nearest'): void {
    if (!this.march) return;
    this.finishMarch(note, true, landing);
  }

  /**
   * Serwer zatrzymał marsz tych figur (etap 56 — drużyna zobaczyła wroga).
   * Pole zatrzymania już jest w magazynie, więc marsz kończy się **bez
   * lądowania** — lądowanie przed walką i tak padłoby na `COMBAT_PENDING`.
   */
  haltWalk(tokenIds: readonly string[]): void {
    const march = this.march;
    if (march && tokenIds.includes(march.node.token.id)) {
      this.finishMarch(null, false);
      // Pole zatrzymania przyszło przed `token:halt`, kiedy marsz jeszcze
      // trzymał figurę (`update(…, skipPosition)`) — węzeł zna je, ale stał
      // tam, gdzie zastało go lądowanie, a obwódka zaznaczenia razem z nim
      // (58a: pierścień obok figury po zatrzymaniu przy pułapce).
      const node = march.node;
      if (!node.destroyed) node.position.set(node.token.x, node.token.y);
      this.drawSelectionRing();
      this.drawGroupRings();
    }
    if (this.selectedTokenId && tokenIds.includes(this.selectedTokenId)) this.cancelWalkTarget();
  }

  /** The turn's remaining movement, but only when it belongs to the steered token. */
  private walkBudget(): {
    metresLeft: number;
    costFactor: number;
    enforced: boolean;
    extraMetres: number;
    extraLabel: string | null;
    extraHint: string | null;
  } | null {
    const allowance = this.moveAllowance;
    if (!allowance || allowance.tokenId !== this.selectedTokenId) return null;
    const extra = allowance.extraMetres ?? 0;
    return {
      metresLeft: allowance.metresLeft,
      costFactor: allowance.costFactor > 0 ? allowance.costFactor : 1,
      enforced: allowance.enforced !== false,
      extraMetres: extra > 0 ? extra : 0,
      extraLabel: extra > 0 ? (allowance.extraLabel ?? null) : null,
      extraHint: extra > 0 ? (allowance.extraHint ?? null) : null,
    };
  }

  /**
   * Czy zaznaczenie rysuje trasę pod kursorem (etap 54, decyzje MG z 17.10,
   * wzór BG3): tylko w turze tej figury — z budżetu Tury — i
   * przy jawnym planowaniu punktami trasy (`Shift` + klik). Poza walką i w
   * cudzej turze pod kursorem nie ma nic, a klik w podłoże od razu rusza.
   */
  private walkPreviewShown(): boolean {
    return this.walkWaypoints.length > 0 || this.walkInTurn();
  }

  /**
   * Czy figura chodzi z budżetu Tury (jej tura w walce) — tylko wtedy klik poza
   * zielonym pasem czeka na drugi (etap 54). Punkty trasy poza walką rysują
   * trasę, ale klik w cel i tak rusza od razu.
   */
  private walkInTurn(): boolean {
    return this.walkBudget() !== null;
  }

  /** Where the walking figure is this frame — the store still holds the old spot. */
  marchPosition(): ScenePoint | null {
    return this.march ? { x: this.march.x, y: this.march.y } : null;
  }

  /**
   * Plans the route to a point under the cursor, budget already applied.
   *
   * The route starts at the token's **real** position rather than at the cell it
   * snaps to: the server measures from where the figure stands, and a plan
   * measured from anywhere else would be billed differently than it was drawn.
   */
  private planWalkRoute(goal: ScenePoint): WalkPlan | null {
    const scene = this.scene;
    const isPassable = this.walkPassable;
    const node = this.selectedTokenId ? this.tokenNodes.get(this.selectedTokenId) : undefined;
    if (!scene || !isPassable || !node || node.destroyed) return null;
    const cell = scene.grid.sizePx;
    const perPixel = metresPerPixel(scene);
    if (cell <= 0 || perPixel <= 0) return null;

    const grid = walkGridForScene(
      scene,
      normalizeGridOffset(scene.grid.offsetX, cell),
      normalizeGridOffset(scene.grid.offsetY, cell),
    );
    const budget = this.walkBudget();
    const enforced = budget?.enforced ? budget : null;
    // The search reaches exactly as far as the turn can pay for, plus a cell of
    // slack so the route may bulge round a corner on its way to the far edge.
    // „What the turn can pay for" now includes the trade — a band the player is
    // not allowed to walk into is still a band they have to be able to *see*,
    // and a route that stops at the green edge cannot show them where the amber
    // one ends.
    const reachM = enforced
      ? (enforced.metresLeft + enforced.extraMetres) / enforced.costFactor
      : WALK_FREE_RANGE_M;
    const radiusCells = Math.min(
      WALK_RADIUS_CELLS,
      Math.max(1, Math.ceil(reachM / (cell * perPixel)) + 1),
    );
    const extent = node.token.size * cell;
    const from = { x: node.x, y: node.y };
    // Etap 52: figury na drodze. Cel na zajętym polu planuje się z figurami,
    // na których nie wolno stanąć, jako przeszkodą — trasa kończy się obok.
    const rules = this.walkRulesFor(node) ?? { isPassable };
    const options = {
      grid,
      ...rules,
      size: node.token.size,
      radiusCells,
    };
    const snapScene = this.snapScene();
    const landing = (leg: ScenePoint): ScenePoint => {
      const corner = { x: leg.x - extent / 2, y: leg.y - extent / 2 };
      return snapScene ? snapTokenPosition(corner.x, corner.y, node.token.size, snapScene) : corner;
    };
    // One leg per insisted-on corner, then the leg to the cursor. A leg that
    // could not be finished ends the route there: walking past a waypoint you
    // asked for would be worse than stopping at it.
    const legs = [...this.walkWaypoints, goal];
    const points: ScenePoint[] = [from];
    let truncated = false;
    for (const [index, leg] of legs.entries()) {
      const start = points[points.length - 1]!;
      const occupied = index === legs.length - 1 && !this.canStandAt(node, landing(leg));
      const legOptions = occupied
        ? { ...options, ...(this.walkRulesFor(node, false) ?? rules) }
        : options;
      const plan = planWalk(start, { x: leg.x - extent / 2, y: leg.y - extent / 2 }, legOptions);
      if (!plan) return null;
      points.push(...plan.points.slice(1));
      if (plan.truncated) {
        truncated = true;
        break;
      }
    }
    const canStand = (end: ScenePoint): boolean => this.canStandAt(node, end);
    const clipped = this.clipToBudget(points, scene, node.token.size, enforced, canStand);
    // Etap 54: drugi pas (Bieg) przycina tę samą trasę dalej — marsz w bursztyn
    // dochodzi do celu, a nie do granicy zieleni.
    const extraWalk =
      enforced && !clipped.complete && enforced.extraMetres > 0
        ? this.clipToBudget(
            points,
            scene,
            node.token.size,
            {
              metresLeft: enforced.metresLeft + enforced.extraMetres,
              costFactor: enforced.costFactor,
            },
            canStand,
          )
        : null;
    return {
      points,
      walkable: clipped.points,
      truncated,
      metres: clipped.metres,
      spent: clipped.spent,
      complete: clipped.complete,
      fullMetres: polylineMetres(points, scene),
      extraWalk: extraWalk ? { points: extraWalk.points, complete: extraWalk.complete } : null,
    };
  }

  /** Pas, w którym leży cel tej trasy (etap 54) — z tego samego budżetu, co kolory śladów. */
  private walkPlanBand(plan: WalkPlan): WalkClickBand {
    return walkClickBand({ metres: plan.fullMetres, truncated: plan.truncated }, this.walkBudget());
  }

  /**
   * How much of a planned route the turn can actually pay for.
   *
   * `clipWalkToBudget` in `shared` cuts on a **waypoint**, which is right for
   * the bot — its routes are planned unsmoothed precisely so that every cell is
   * a waypoint the cut can land on (20b) — and wrong here. A smoothed route
   * across open ground has exactly two points, start and end, so that cut
   * collapses to the start: „idź, ile starczy" would answer „nie ruszysz się"
   * for every click past the budget, which is what the search radius used to
   * hide by never planning that far in the first place.
   *
   * So the cut lands **on the metre** — and then snaps, because the server
   * snaps whatever landing it is sent and bills the path it arrives with
   * (`movementPath` appends the snapped position). An unsnapped end would be
   * nudged up to half a square further and refused for the difference, which is
   * the same trap `marchLanding` walks back out of. A snap that no longer fits
   * steps back a square at a time; a route with nowhere left to stand falls
   * back to the last whole waypoint, which is where this started.
   */
  private clipToBudget(
    points: readonly ScenePoint[],
    scene: SceneView,
    size: number,
    budget: { metresLeft: number; costFactor: number } | null,
    canStand: (landing: ScenePoint) => boolean = () => true,
  ): { points: ScenePoint[]; metres: number; spent: number; complete: boolean } {
    const first = points[0];
    const factor = budget && budget.costFactor > 0 ? budget.costFactor : 1;
    const full = polylineMetres(points, scene);
    if (!first) return { points: [], metres: 0, spent: 0, complete: true };
    if (!budget) return { points: [...points], metres: full, spent: full * factor, complete: true };

    // A tenth of a metre of slack: the metre count is rounded to one decimal on
    // both ends of the wire, and „12 m of 12 m" must not come back refused.
    const allowed = Math.max(0, budget.metresLeft) / factor;
    if (full <= allowed + 0.05) {
      return { points: [...points], metres: full, spent: full * factor, complete: true };
    }

    const kept: ScenePoint[] = [first];
    let overflow = 1;
    for (; overflow < points.length; overflow++) {
      const candidate = [...kept, points[overflow]!];
      if (polylineMetres(candidate, scene) > allowed + 0.05) break;
      kept.push(points[overflow]!);
    }
    const short = (): {
      points: ScenePoint[];
      metres: number;
      spent: number;
      complete: boolean;
    } => {
      const metres = polylineMetres(kept, scene);
      return { points: kept, metres, spent: metres * factor, complete: false };
    };

    const from = kept[kept.length - 1]!;
    const to = points[overflow];
    const snapScene = this.snapScene();
    const perPixel = metresPerPixel(scene);
    const cell = scene.grid.sizePx;
    if (!to || !snapScene || perPixel <= 0 || cell <= 0) return short();
    const legPx = Math.hypot(to.x - from.x, to.y - from.y);
    if (legPx <= 0) return short();

    const half = (size * cell) / 2;
    let along = (allowed - polylineMetres(kept, scene)) / perPixel;
    for (let tries = 0; tries < 6 && along > 0; tries++, along -= cell) {
      const reach = Math.min(along, legPx);
      const landing = snapTokenPosition(
        from.x + ((to.x - from.x) * reach) / legPx,
        from.y + ((to.y - from.y) * reach) / legPx,
        size,
        snapScene,
      );
      // A snap that lands back where the figure already stands is not a step.
      if (Math.abs(landing.x - from.x) < 1 && Math.abs(landing.y - from.y) < 1) continue;
      const candidate = [...kept, landing];
      const metres = polylineMetres(candidate, scene);
      if (metres > allowed + 0.05) continue;
      // The leg was planned clear for the whole figure, but the snap moves the
      // landing off it by up to half a square — enough to clip the corner of a
      // wall the route was hugging.
      if (
        this.walkCanStep &&
        !this.walkCanStep(
          { x: from.x + half, y: from.y + half },
          { x: landing.x + half, y: landing.y + half },
        )
      ) {
        continue;
      }
      // …and onto floor the server lets the figure stand on (13.09.2026): the
      // snap can put a corner of the body on a cell the leg never crossed.
      if (
        this.walkEnforcedFloor &&
        firstClosedFloorStep(
          [from, landing],
          this.walkFloorGrid(scene),
          this.walkEnforcedFloor,
          size,
        )
      ) {
        continue;
      }
      // …i nie na zajętym polu (etap 52): przez kompana się przechodzi, ale
      // cięcie budżetu nie może postawić figury na nim.
      if (!canStand(landing)) continue;
      return { points: candidate, metres, spent: metres * factor, complete: false };
    }
    return short();
  }

  /**
   * Recomputes the route under the cursor, at most once per destination cell.
   *
   * Without the cache A* runs on every pointer event — dozens of times a second
   * — to produce the polyline it produced last time. The key carries everything
   * that can change the answer, so it also serves as the invalidation.
   */
  private trackWalkHover(point: ScenePoint): void {
    // Wskazany cel trzyma podgląd na sobie, póki ręka nie wskaże innego (etap 52).
    if (this.walkTarget) point = this.walkTarget;
    const scene = this.scene;
    const node = this.selectedTokenId ? this.tokenNodes.get(this.selectedTokenId) : undefined;
    const blocked =
      this.march !== null ||
      this.drag !== null ||
      // Turning a figure is not planning a walk (stage 27j): the knob is
      // dragged across the map, and every frame of that would otherwise draw a
      // route to wherever the hand happened to be.
      this.rotating !== null ||
      this.rulerMode ||
      // `Alt` w dłoni: ten klik jest pingiem, nie marszem (etap 35).
      this.pingArmed ||
      // A charge in hand owns the click: the next one says where it lands, not
      // where the figure walks (stage 16d).
      this.areaPreview !== null ||
      // Skok w ręku tak samo: następny klik mówi, gdzie figura wyląduje.
      this.jumpTargets !== null ||
      // A weapon in hand no longer freezes the map (stage 16f): only the
      // pointer actually resting on a target does, because that click is
      // already spoken for.
      this.aimTokenId !== null ||
      this.mapToolArmed;
    if (!scene || !node || node.destroyed || blocked || !this.walkPassable) {
      if (this.walkHover || this.walkCursor) {
        this.walkHover = null;
        this.walkCursor = '';
        this.drawWalkPreview();
        this.applyMapCursor();
      }
      return;
    }
    if (this.walkRefusal) {
      this.walkHover = null;
      this.setWalkCursor('not-allowed');
      this.drawWalkPreview();
      return;
    }
    // Etap 54: bez podglądu (poza walką, cudza tura) pod kursorem nie ma nic —
    // ani śladów, ani liczenia trasy. Wskazany cel trzyma podgląd na sobie.
    if (!this.walkTarget && !this.walkPreviewShown()) {
      if (this.walkHover || this.walkCursor) {
        this.walkHover = null;
        this.setWalkCursor('');
        this.drawWalkPreview();
      }
      return;
    }

    const cell = scene.grid.sizePx || 1;
    const budget = this.walkBudget();
    const key = [
      node.tokenId,
      Math.round(node.x),
      Math.round(node.y),
      Math.floor(point.x / cell),
      Math.floor(point.y / cell),
      budget ? budget.metresLeft : -1,
      budget ? budget.costFactor : 1,
      budget ? budget.extraMetres : 0,
      this.walkWaypoints.length,
      this.walkFiguresFor(node)?.key ?? '',
    ].join(':');
    if (this.walkHover?.key === key) return;

    const route = this.planWalkRoute(point);
    this.walkHover = route ? { key, ...route } : null;
    this.setWalkCursor(route === null ? '' : route.truncated ? 'alias' : 'pointer');
    this.drawWalkPreview();
  }

  private setWalkCursor(cursor: string): void {
    if (this.walkCursor === cursor) return;
    this.walkCursor = cursor;
    this.applyMapCursor();
  }

  /**
   * Paints the route as a trail of boot prints, coloured by how much of the
   * turn each metre of it costs: green while this turn's movement pays for it,
   * amber where it is reached only by taking the trade the system offers
   * („Bieg" — the Action spent on a second Move Action), grey where the turn
   * cannot reach at all. Where the green runs out is where the figure stops.
   *
   * The bands are the point of the preview (repair session 23.08). „Idź, ile
   * starczy" (16e) told the player where they would *land*; it never told them
   * how far this turn could go **at most**, and that is the number a plan is
   * made of — whether the cover across the street is one Action away or two
   * decides the turn before a single metre is spent.
   *
   * Prints and nothing else (MG, 23.08). The route started out with a line
   * under the prints, a number on every leg, a total and a „Bieg" figure, a bar
   * where each band ended and an ✖ on the landing square; one by one they all
   * came off. What is left says the same thing: the prints have a direction, a
   * gait and a spacing of one metre, and their colour is the answer. Precision
   * past that is the ruler's job, not the route's.
   *
   * The amber band is a decision since stage 54 (MG, wzór BG3): the first
   * click into it marks the target and says what it costs, the second walks
   * the whole way and the server books the trade (`token:walk` with `extra`).
   * The preview itself is drawn only in the figure's turn (`walkPreviewShown`).
   */
  private drawWalkPreview(): void {
    // Czyja trasa jest narysowana — dla legendy śladów (#69). `finally`, bo
    // podgląd ma kilka wyjść, a każde musi powiedzieć, co zostało na mapie.
    let shown: string | null = null;
    try {
      this.walkGraphics.clear();
      this.routePrints.hide();
      const hover = this.walkHover;
      const scene = this.scene;
      const node = this.selectedTokenId ? this.tokenNodes.get(this.selectedTokenId) : undefined;
      if (!hover || !scene || !node || node.destroyed || this.march) return;
      if (hover.points.length < 2) return;
      // Etap 54: trasa liczona dla kliku bez podglądu nie trafia na mapę.
      if (!this.walkTarget && !this.walkPreviewShown()) return;

      const half = (node.token.size * scene.grid.sizePx) / 2;
      const k = this.overlayScale();
      const budget = this.walkBudget();
      const color = hover.truncated ? WALK_COLOR_UNKNOWN : WALK_COLOR;
      // Band edges in metres of *ground*, which is what the route is measured in;
      // the budget is in metres of turn, and hard going makes the two differ.
      const moveGround = budget ? budget.metresLeft / budget.costFactor : Infinity;
      const extraGround = budget
        ? (budget.metresLeft + budget.extraMetres) / budget.costFactor
        : Infinity;
      const bandAt = (metres: number): { color: number; alpha: number } => {
        if (metres <= moveGround + 0.05) return { color, alpha: 0.95 };
        if (metres <= extraGround + 0.05) return { color: WALK_COLOR_EXTRA, alpha: 0.9 };
        return { color: WALK_COLOR_BEYOND, alpha: 0.45 };
      };
      this.drawFootprints(this.routePrints, hover.points, scene, half, bandAt);

      // Wskazany cel (etap 52): pole, na którym figura stanie, podświetlone,
      // póki drugi klik go nie potwierdzi. Samo wypełnienie — kresek na trasie
      // nie ma (MG, 23.08).
      // Etap 54: cel w bursztynie stoi tam, dokąd dojdzie Bieg, i ma jego kolor.
      const band = this.walkPlanBand(hover);
      const lane = band === 'extra' && hover.extraWalk ? hover.extraWalk.points : hover.walkable;
      const landing = lane[lane.length - 1];
      if (this.walkTarget && landing && lane.length > 1) {
        const extent = node.token.size * scene.grid.sizePx;
        this.walkGraphics
          .rect(landing.x, landing.y, extent, extent)
          .fill({ color: band === 'extra' ? WALK_COLOR_EXTRA : WALK_COLOR, alpha: 0.28 });
      }

      // The corners the player insisted on, so „I asked for this route" is visible
      // while it is being built rather than only inferable from its shape.
      for (const waypoint of this.walkWaypoints) {
        this.walkGraphics
          .circle(waypoint.x, waypoint.y, 5 * k)
          .fill({ color: 0xfacc15, alpha: 0.9 });
      }

      // Nothing else on the route (MG, 23.08).
      //
      // The preview grew a bar where each band ended, a big ✖ on the landing
      // square, a number on every leg, a total, and what „Bieg" would buy — and
      // one by one they all came off. Each was a second way of saying what the
      // colours already say, drawn at a precision nobody plans a turn to. Where
      // the green runs out is where the figure stops; that is the whole message,
      // and anyone who wants the exact metre has the ruler.
      shown = node.tokenId;
    } finally {
      if (shown !== this.walkPreviewFor) {
        this.walkPreviewFor = shown;
        this.onWalkPreview?.(shown);
      }
    }
  }

  /**
   * Walks the route once and drops a boot print every metre of it, tinted by
   * the band that metre falls in.
   *
   * Prints rather than dashes because the question is „how far do I get", and a
   * trail of boots answers it by being *countable*: four prints to the corner
   * is four metres, without reading a single label. They alternate left and
   * right off the centre line, so the trail has a gait — a single file of
   * identical marks reads as a dotted line and loses that.
   *
   * Sized off the token rather than off the screen, so the trail stays the same
   * size at every zoom, and thinned to whole metres when a print would be
   * longer than the metre it stands on. Corners are walked round, not pivoted
   * on (26.09): the boots stand on a rounded copy of the route, while the
   * metres are still counted on the route itself (`placeFootprints`).
   */
  private drawFootprints(
    pool: FootprintPool,
    points: readonly ScenePoint[],
    scene: SceneView,
    half: number,
    bandAt: (metres: number) => { color: number; alpha: number },
    untilPx?: number,
  ): void {
    pool.hide();
    const texture = this.footprintTexture;
    if (!texture) return;
    const perPixel = metresPerPixel(scene);
    if (perPixel <= 0) return;
    const metrePx = FOOTPRINT_STEP_M / perPixel;
    if (metrePx <= 0) return;
    const tokenPx = half * 2;
    const printW = tokenPx * FOOTPRINT_W_RATIO;
    const printH = tokenPx * FOOTPRINT_H_RATIO;
    const offsetPx = tokenPx * FOOTPRINT_OFFSET_RATIO;
    // Whole metres only, so „one print = one metre" survives the thinning as
    // „one print = two metres" rather than becoming an arbitrary spacing.
    const stride = Math.max(1, Math.ceil((printH * FOOTPRINT_GAP_RATIO) / metrePx));
    const stepPx = stride * metrePx;
    // Corners rounded over a few strides, never over fewer than one and a half
    // — see `placeFootprints`.
    const turnPx = Math.max(tokenPx * FOOTPRINT_TURN_RATIO, stepPx * 1.5);

    const placements = placeFootprints(points, {
      stepPx,
      offsetPx,
      turnPx,
      max: FOOTPRINT_MAX,
      untilPx,
    });
    placements.forEach(({ x, y, heading, along, side }, used) => {
      // Each print asks for itself: the band is a question about the metre it
      // stands on, not about the leg it happens to lie in, so a boundary
      // falling in the middle of a long straight still lands in the right
      // place.
      const band = bandAt(along * perPixel);
      const print = pool.at(used, texture);
      print.visible = true;
      print.tint = band.color;
      print.alpha = band.alpha;
      // Turned out of the line of travel, so the pair reads as a gait.
      print.rotation = heading + Math.PI / 2 + FOOTPRINT_TOE_OUT * side;
      print.setSize(printW, printH);
      // The glyph is the left boot, so the right one is the mirrored print.
      print.scale.x = Math.abs(print.scale.x) * -side;
      print.position.set(x + half, y + half);
    });
  }

  /**
   * The floor this turn can still pay for (stage 27j).
   *
   * Only inside a fight, where a turn has a number: out of combat the answer is
   * „anywhere you can see", and flooding eighty metres of map to say so would
   * be a lot of work to draw a shrug.
   *
   * Drawn for the GM only since 17.10 — players were never meant to see ranges
   * of this kind. The GM's budget is **not** enforced (14b: going over is
   * logged, not refused), so the shading is a reading, not a fence.
   *
   * Recomputed on the same three things that can change the answer — which
   * figure is steered, where it stands, how much of its turn is left — and
   * cached on exactly those, because the flood is a few hundred nodes and the
   * pointer moves sixty times a second.
   */
  private updateReach(): void {
    const scene = this.scene;
    const node = this.selectedTokenId ? this.tokenNodes.get(this.selectedTokenId) : undefined;
    const budget = this.walkBudget();
    const isPassable = this.walkPassable;
    const cell = scene?.grid.sizePx ?? 0;
    const perPixel = scene ? metresPerPixel(scene) : 0;
    // Graczowi zasięgu się nie maluje (MG, 17.10: „nie chcę, żeby gracze
    // widzieli tego typu zasięgi”) — tak jak siatki. Odpowiedź „tu już nie
    // dojdziesz” daje mu podgląd trasy z pasami pod kursorem.
    if (
      !this.viewerIsGm ||
      !scene ||
      !node ||
      node.destroyed ||
      !isPassable ||
      !budget ||
      this.walkRefusal ||
      cell <= 0 ||
      perPixel <= 0
    ) {
      if (this.reach) {
        this.reach = null;
        this.reachGraphics.clear();
      }
      return;
    }
    // A figure with nothing left to spend gets no shading at all (stage 27j
    // backlog): the flood would answer with the starting cell alone, and one
    // pale square under the feet reads as „this token is selected", not as
    // „you have no way out of here". The route preview under the cursor still
    // says no with its ✖, which is the message that was wanted.
    if (budget.metresLeft <= 0) {
      if (this.reach) {
        this.reach = null;
        this.reachGraphics.clear();
      }
      return;
    }
    const metresPerCell = cell * perPixel;
    const budgetCells = budget.metresLeft / budget.costFactor / metresPerCell;
    const figures = this.walkFiguresFor(node);
    const key = [
      node.tokenId,
      Math.round(node.x),
      Math.round(node.y),
      budget.metresLeft,
      budget.costFactor,
      node.token.size,
      figures?.key ?? '',
    ].join(':');
    if (this.reach?.key === key) return;

    const grid = walkGridForScene(
      scene,
      normalizeGridOffset(scene.grid.offsetX, cell),
      normalizeGridOffset(scene.grid.offsetY, cell),
    );
    const rules = this.walkRulesFor(node) ?? { isPassable };
    const cells = reachableCells(
      { x: node.x, y: node.y },
      {
        grid,
        ...rules,
        size: node.token.size,
        radiusCells: Math.min(WALK_RADIUS_CELLS, Math.max(1, Math.ceil(budgetCells) + 1)),
        budgetCells,
      },
    ).filter((spot) => this.canStandAt(node, spot));
    this.reach = { key, cells };
    this.drawReach();
  }

  /**
   * Shades the reachable floor and draws a line round the outside of it.
   *
   * Drawn as a *union of squares*, not as one square per answer: a 2×2 figure
   * gets one anchor per position and four squares of floor, and painting the
   * footprints one on top of another would stack their alpha into a mess. The
   * outline is the edges no neighbour claims, which is what makes the shape
   * read as one area instead of a mosaic.
   */
  private drawReach(): void {
    this.reachGraphics.clear();
    const scene = this.scene;
    const reach = this.reach;
    const node = this.selectedTokenId ? this.tokenNodes.get(this.selectedTokenId) : undefined;
    if (!scene || !reach || !node || node.destroyed) return;
    const cell = scene.grid.sizePx;
    const size = node.token.size;
    const covered = new Set<string>();
    for (const anchor of reach.cells) {
      const col = Math.round((anchor.x - normalizeGridOffset(scene.grid.offsetX, cell)) / cell);
      const row = Math.round((anchor.y - normalizeGridOffset(scene.grid.offsetY, cell)) / cell);
      for (let dr = 0; dr < size; dr++) {
        for (let dc = 0; dc < size; dc++) covered.add(`${col + dc},${row + dr}`);
      }
    }
    const originX = normalizeGridOffset(scene.grid.offsetX, cell);
    const originY = normalizeGridOffset(scene.grid.offsetY, cell);
    for (const cellKey of covered) {
      const [col, row] = cellKey.split(',').map(Number) as [number, number];
      this.reachGraphics.rect(originX + col * cell, originY + row * cell, cell, cell);
    }
    this.reachGraphics.fill({ color: REACH_FILL, alpha: REACH_FILL_ALPHA });

    const k = this.overlayScale();
    for (const cellKey of covered) {
      const [col, row] = cellKey.split(',').map(Number) as [number, number];
      const x = originX + col * cell;
      const y = originY + row * cell;
      if (!covered.has(`${col},${row - 1}`)) this.reachGraphics.moveTo(x, y).lineTo(x + cell, y);
      if (!covered.has(`${col},${row + 1}`)) {
        this.reachGraphics.moveTo(x, y + cell).lineTo(x + cell, y + cell);
      }
      if (!covered.has(`${col - 1},${row}`)) this.reachGraphics.moveTo(x, y).lineTo(x, y + cell);
      if (!covered.has(`${col + 1},${row}`)) {
        this.reachGraphics.moveTo(x + cell, y).lineTo(x + cell, y + cell);
      }
    }
    this.reachGraphics.stroke({ color: REACH_FILL, width: 2 * k, alpha: REACH_EDGE_ALPHA });
  }

  /**
   * The „it is this one's turn" heartbeat (stage 27j).
   *
   * A halo that merely sits there is one more ring on a figure that already has
   * three; a halo that breathes is the only thing on the map that moves while
   * nothing is happening, and the eye finds it without being told. Slow — one
   * beat every two seconds — because the point is to be findable, not urgent.
   */
  private readonly tickTurn = (): void => {
    const id = this.activeTokenId;
    if (!id) return;
    const node = this.tokenNodes.get(id);
    if (!node || node.destroyed) return;
    const phase = 0.5 + 0.5 * Math.sin((performance.now() / 1000) * Math.PI);
    node.pulseTurn(Math.round(phase * 20) / 20);
  };

  /**
   * Żywe obwódki figur (26.11, „Dynamic Token Rings” z Foundry) — jeden zegar
   * na wszystkie, jak tętno tury. Ruch ograniczony w systemie zatrzymuje
   * obrót, tętno i falę; pierścień zostaje z gradientem.
   */
  private readonly reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  private readonly tickRings = (): void => {
    const now = performance.now();
    for (const node of this.tokenNodes.values()) {
      if (!node.destroyed && node.visible) node.animateRing(now, this.reducedMotion);
    }
  };

  /** Termowizja (etap 75b): oddech plam i obwódki pod figurami, które idą. */
  private readonly tickThermal = (): void => {
    if (this.destroyed) return;
    const gridPx = this.scene?.grid.sizePx ?? 100;
    this.thermal.tick(performance.now(), this.reducedMotion, (tokenId) => {
      const node = this.tokenNodes.get(tokenId);
      if (!node || node.destroyed || !node.visible) return null;
      const extent = node.token.size * gridPx;
      // Za całą oprawą figury (obrączka PW, obwódka właściciela) — pod nią by zginęła.
      const r = furnitureRadius(extent, tokenHpShare(node.token) !== null);
      return { x: node.x + extent / 2, y: node.y + extent / 2, r };
    });
  };

  /** Klatka pików radaru (etap 79h1): strzałka idzie za figurą i gaśnie. */
  private readonly tickRadar = (): void => {
    if (this.destroyed) return;
    const gridPx = this.scene?.grid.sizePx ?? 100;
    this.radar.setGrid(gridPx);
    this.radar.tick(Date.now(), this.reducedMotion, (tokenId) => {
      const node = this.tokenNodes.get(tokenId);
      if (!node || node.destroyed || !node.visible) return null;
      const extent = node.token.size * gridPx;
      const r = furnitureRadius(extent, tokenHpShare(node.token) !== null);
      return { x: node.x + extent / 2, y: node.y + extent / 2, r };
    });
  };

  /** Nowe piki radaru (etap 79h1, G10); stare gasną same. */
  addRadarPings(
    pings: readonly { id: number; tokenId: string; angleDeg: number; at: number }[],
  ): void {
    if (this.destroyed) return;
    for (const ping of pings) this.radar.add(ping);
  }

  /**
   * Obraz termowizji widza (etap 75b). Puste listy u każdego, kto jej nie ma —
   * także u MG, który i tak widzi wszystkie figury.
   */
  setThermal(view: {
    blips: readonly ThermalBlip[];
    ghosts: readonly ThermalGhost[];
    heat: readonly ThermalTokenHeat[];
  }): void {
    if (this.destroyed) return;
    this.thermal.set(view, this.scene?.grid.sizePx ?? 100);
  }

  /** Podświetlenie celu z paska wykrytych (etap 75c); `null` gasi. */
  setDetectedMark(target: { x: number; y: number; extent: number } | null): void {
    if (this.destroyed) return;
    this.thermal.setMark(target);
  }

  /** Fades the prints a finished march left behind (stage 27j). */
  private readonly tickTrail = (): void => {
    const trail = this.trail;
    if (!trail) return;
    trail.life -= this.app.ticker.deltaMS;
    if (trail.life <= 0) {
      this.trail = null;
      this.trailGraphics.clear();
      this.fadingPrints.hide();
      return;
    }
    this.drawTrail();
  };

  private drawTrail(): void {
    this.trailGraphics.clear();
    const trail = this.trail;
    const scene = this.scene;
    if (!trail || !scene || trail.points.length < 2) {
      this.fadingPrints.hide();
      return;
    }
    // Ślad gaśnie tak, jak go stawiano — od najstarszego odcisku do najnowszego
    // (MG, 26.09: „a nie wszystkie na raz"). Przez `TRAIL_HOLD` życia stoi cały
    // w pełnej sile, bo zaraz po zatrzymaniu pada pytanie „którędy on tu
    // wszedł?"; potem wzdłuż drogi idzie fala z miękkim brzegiem szerokim na
    // `TRAIL_FADE_EDGE` trasy i ostatni odcisk znika razem z końcem życia.
    const elapsed = 1 - trail.life / TRAIL_FADE_MS;
    const perPixel = metresPerPixel(scene);
    let totalMetres = 0;
    for (let i = 1; i < trail.points.length; i++) {
      const from = trail.points[i - 1]!;
      const to = trail.points[i]!;
      totalMetres += Math.hypot(to.x - from.x, to.y - from.y) * perPixel;
    }
    // Pełna siła, ta sama co marszu i ciągnięcia: poświata przejmuje ślad bez
    // skoku. Z mnożnikiem 0,7 cała trasa bladła naraz w chwili, gdy figura
    // stawała (MG, 26.09: „przyciemniają się, gdy przestaje iść").
    const alpha = (metres: number): number =>
      trailFadeStrength(metres, totalMetres, elapsed, TRAIL_HOLD, TRAIL_FADE_EDGE);
    this.drawWalkedTrail(
      this.fadingPrints,
      this.trailGraphics,
      trail.points,
      scene,
      trail.half,
      trail.overFrom,
      alpha,
    );
  }

  /** Zdanie „figurę prowadzi się klikiem", najwyżej raz na kilka sekund (etap 52). */
  private noteDragRefused(): void {
    const now = performance.now();
    if (now - this.dragRefusedNotedAt < 3000) return;
    this.dragRefusedNotedAt = now;
    this.onWalkNote?.(DRAG_REFUSED_NOTE);
  }

  /** Zdanie „mapa zamknięta", najwyżej raz na kilka sekund. */
  private noteMoveLocked(): void {
    const now = performance.now();
    if (now - this.moveLockNotedAt < 3000) return;
    this.moveLockNotedAt = now;
    this.onWalkNote?.(MOVE_LOCKED_NOTE);
  }

  /**
   * Shift+click: „go through here first". Only accepted where the figure can
   * actually get to" — a corner it cannot reach would silently end every route
   * at the same place, which reads as the map being broken.
   */
  private addWalkWaypoint(worldX: number, worldY: number): void {
    if (this.march || !this.selectedTokenId || this.walkRefusal) return;
    this.walkTarget = null;
    if (this.walkWaypoints.length >= 8) return;
    const route = this.planWalkRoute({ x: worldX, y: worldY });
    if (!route || route.truncated || route.points.length < 2) return;
    this.walkWaypoints.push({ x: worldX, y: worldY });
    this.walkHover = null;
    this.trackWalkHover({ x: worldX, y: worldY });
  }

  /**
   * Figury na drodze figury gracza (etap 52) — te same reguły co
   * `refuseWalkThroughFigures` na serwerze: gracz widzi dokładnie te figury,
   * które serwer bierze pod uwagę, bo dostaje tę samą listę. MG chodzi bez
   * nich. Figura, na którą idący już nachodzi, nie liczy się (może z niej zejść).
   */
  private walkFiguresFor(
    mover: TokenNode,
  ): { pass: WalkFigure[]; land: WalkFigure[]; key: string } | null {
    const scene = this.scene;
    if (this.viewerIsGm || !scene) return null;
    const cell = scene.grid.sizePx;
    const start = { x: mover.x, y: mover.y };
    const pass: WalkFigure[] = [];
    const land: WalkFigure[] = [];
    const parts: string[] = [];
    for (const node of this.tokenNodes.values()) {
      if (node === mover || node.destroyed) continue;
      const token = node.token;
      if (token.container) continue;
      const figure = { x: node.x, y: node.y, size: token.size };
      if (overlapsFigure(start, mover.token.size, cell, figure)) continue;
      const blocks = this.figureBlocksPassage
        ? this.figureBlocksPassage(token)
        : token.ownerId === null && token.partyVision !== true;
      land.push(figure);
      if (blocks) pass.push(figure);
      parts.push(
        [Math.round(figure.x), Math.round(figure.y), figure.size, blocks ? 1 : 0].join(','),
      );
    }
    return { pass, land, key: parts.join(';') };
  }

  /**
   * Predykaty planera z figurami na drodze. `standOn: false` — figury, na
   * których nie da się stanąć, też są przeszkodą (cel na zajętym polu: trasa
   * kończy się obok).
   */
  private walkRulesFor(
    mover: TokenNode,
    standOn = true,
  ): { isPassable: WalkPassable; canStep?: WalkStep } | null {
    const isPassable = this.walkPassable;
    const scene = this.scene;
    if (!isPassable || !scene) return null;
    const canStep = this.walkCanStep;
    const figures = this.walkFiguresFor(mover);
    const blocking = figures ? (standOn ? figures.pass : figures.land) : [];
    if (blocking.length === 0) return { isPassable, ...(canStep ? { canStep } : {}) };
    const cell = scene.grid.sizePx;
    return {
      isPassable: (point) =>
        isPassable(point) && !blocking.some((figure) => pointInFigure(point, figure, cell)),
      canStep: (a, b) =>
        (!canStep || canStep(a, b)) &&
        !blocking.some((figure) => laneHitsFigure(a, b, figure, cell)),
    };
  }

  /** Czy figura gracza może stanąć w `landing` (etap 52: nie na zajętym polu). */
  private canStandAt(mover: TokenNode, landing: ScenePoint): boolean {
    const figures = this.walkFiguresFor(mover);
    const scene = this.scene;
    if (!figures || !scene) return true;
    const cell = scene.grid.sizePx;
    return !figures.land.some((figure) => overlapsFigure(landing, mover.token.size, cell, figure));
  }

  /**
   * Sends the steered token where the floor was clicked.
   *
   * A click while a march is running stops it instead — the fourth reason a
   * march ends (stage 16e), and the only one that is a hand rather than an
   * event.
   *
   * Etap 54 (wzór BG3): bez podglądu jeden klik rusza. W turze figury pas celu
   * rozstrzyga: zielony rusza od razu, bursztyn, szary i mgła wskazują cel,
   * a drugi klik w to samo pole go potwierdza.
   */
  private walkTo(worldX: number, worldY: number, options?: WalkClickOptions): void {
    if (this.march) {
      this.finishMarch('Marsz przerwany.');
      return;
    }
    if (this.walkPending) return;
    const node = this.selectedTokenId ? this.tokenNodes.get(this.selectedTokenId) : undefined;
    const scene = this.scene;
    if (!node || node.destroyed || !scene) return;
    const goal = { x: worldX, y: worldY };
    // Etap 70d: klik w zauważoną strefę pyta, zanim cokolwiek odmówi — okienko
    // daje też „Rozbrój” i przełącznik Sieci, które tury nie potrzebują.
    const askZone = (route: readonly ScenePoint[] | null) =>
      options?.zoneWaived !== true &&
      this.onWalkZoneAsk?.({
        tokenId: node.tokenId,
        goal,
        route,
        screen: options?.screen ?? null,
      }) === true;
    if (askZone(null)) return;
    if (this.walkRefusal) {
      this.onWalkNote?.(this.walkRefusal);
      return;
    }
    const cell = scene.grid.sizePx || 1;
    const target = this.walkTarget;
    const confirmed =
      target !== null &&
      Math.floor(target.x / cell) === Math.floor(worldX / cell) &&
      Math.floor(target.y / cell) === Math.floor(worldY / cell);
    const plan = this.planWalkRoute(goal);
    if (!plan) {
      this.cancelWalkTarget();
      if (options?.landing !== undefined) this.onWalkNote?.(APPROACH_NO_ROUTE_NOTE);
      return;
    }
    const band = this.walkPlanBand(plan);
    if (!confirmed && walkClickNeedsConfirm(band, this.walkInTurn())) {
      this.walkTarget = goal;
      this.walkHover = null;
      this.trackWalkHover(goal);
      this.noteWalkConfirm(band);
      return;
    }
    // Trasa przez zauważoną strefę do punktu za nią pyta tym samym okienkiem.
    const lane = band === 'extra' ? plan.extraWalk?.points : plan.walkable;
    if (askZone(lane ?? plan.walkable)) return;
    this.walkTarget = null;
    this.startWalk(node, plan, {
      extra: band === 'extra',
      landing: options?.landing ?? null,
    });
  }

  /** Środki figur, którymi ten gracz sięga do klamki — miara serwera (`isWallInReach`). */
  private ownHandNodes(): TokenNode[] {
    if (this.viewerId === null) return [];
    return [...this.tokenNodes.values()].filter(
      (node) => !node.destroyed && !node.token.container && node.token.ownerId === this.viewerId,
    );
  }

  private nodeCentre(node: TokenNode, cell: number): ScenePoint {
    const half = (node.token.size * cell) / 2;
    return { x: node.x + half, y: node.y + half };
  }

  private wallReachPx(): number {
    const perPixel = this.scene ? metresPerPixel(this.scene) : 0;
    return perPixel > 0 ? WALL_REACH_M / perPixel : Number.POSITIVE_INFINITY;
  }

  /**
   * Klik w klamkę (20.12.2026, decyzje MG). Rusza się wyłącznie postać
   * zaznaczona — jak przy kliku w podłogę, gdzie figura tylko pokazana
   * w belce stoi (umowa z 01.08). Zaznaczona na wyciągnięcie ręki — od razu
   * `onOpeningToggle`; z daleka sama podchodzi tym samym marszem co klik
   * w podłogę, więc w turze bursztyn i szary chcą drugiego kliku, a ruch
   * kosztuje jak zawsze. Bez zaznaczenia przełącza tylko, gdy którakolwiek
   * figura gracza już sięga (miara serwera), inaczej notka i nikt nie idzie.
   * Zaznaczone zwierzę do klamki nie podchodzi. Samo przełączenie po dojściu
   * jest darmowe — idzie przez `takeLandingAction` po zatwierdzonym
   * lądowaniu, bo serwer mierzy zasięg od figury, którą już ma u siebie.
   */
  private clickOpening(wallId: number): void {
    const opening = this.lastOpenings.find((wall) => wall.id === wallId);
    const scene = this.scene;
    if (!opening || !scene || this.viewerIsGm) {
      this.onOpeningToggle?.(wallId);
      return;
    }
    const cell = scene.grid.sizePx || 1;
    const reachPx = this.wallReachPx();
    const hands = this.ownHandNodes();
    const walker = this.selectedTokenId
      ? hands.find((node) => node.tokenId === this.selectedTokenId)
      : undefined;
    // Z zaznaczeniem liczy się ręka tej postaci; bez niego — każdej figury
    // gracza, jak u serwera. Bez własnej figury odmowę mówi serwer.
    const reachers = walker ? [walker] : hands;
    if (
      hands.length === 0 ||
      isWallWithinReach(
        opening,
        reachers.map((node) => this.nodeCentre(node, cell)),
        reachPx,
      )
    ) {
      this.onOpeningToggle?.(wallId);
      return;
    }
    if (!walker) {
      this.onWalkNote?.(OPENING_PICK_NOTE);
      return;
    }
    if (this.isAnimalToken?.(walker.token) === true) {
      this.onWalkNote?.(OPENING_ANIMAL_NOTE);
      return;
    }
    const standOff = Math.min((walker.token.size * cell) / 2, reachPx * 0.9);
    const goal = openingApproachPoint(opening, this.nodeCentre(walker, cell), standOff);
    this.walkTo(goal.x, goal.y, {
      landing: {
        reaches: (node) => {
          const current = this.lastOpenings.find((wall) => wall.id === wallId);
          const at = this.scene;
          if (!current || !at) return false;
          const centre = this.nodeCentre(node, at.grid.sizePx || 1);
          return isWallWithinReach(current, [centre], this.wallReachPx());
        },
        run: () => this.onOpeningToggle?.(wallId),
      },
    });
  }

  /**
   * „Podejdź sam” poza klamką (20.12.2026, zaległość; decyzje MG): pojemnik,
   * handlarz i „Wymiana”, lekarz, Medyk, technik, dawka, Ustabilizowanie,
   * krawędź strefy. Ten sam wzór co `clickOpening`:
   *
   * - MG nie podchodzi — `run()` od razu, zasięg mierzy serwer, jak dotąd.
   * - `walkerTokenId` podany (karta z dawką, pasek akcji medyka) — idzie ta
   *   figura; to wybór gracza tak samo jak zaznaczenie.
   * - Bez niego idzie wyłącznie **zaznaczona** postać gracza. Zaznaczona sięga
   *   albo — bez zaznaczenia — sięga którakolwiek jego figura (zwierzęta poza)
   *   → `run()` od razu. Bez zaznaczenia i bez zasięgu — notka, nikt nie idzie;
   *   zaznaczone zwierzę też nie idzie.
   * - Z daleka: najbliższe pole, z którego ręka sięga celu, wybrane trasą
   *   (do kilku kandydatów z `approachCandidates`), i **zwykły** `walkTo` —
   *   w turze bursztyn i szary chcą drugiego wyboru tej samej pozycji, a ruch
   *   kosztuje jak klik w podłogę. Akcja po zatwierdzonym lądowaniu.
   *
   * `run` dostaje id karty figury, która sięga (zaznaczonej albo idącej) —
   * `undefined`, gdy sięga którakolwiek bez zaznaczenia.
   */
  approachThen(
    target: { tokenId: string } | { rect: Rect },
    reachM: number,
    run: (characterId: string | undefined) => void,
    walkerTokenId?: string,
  ): void {
    const scene = this.scene;
    if (!scene || this.viewerIsGm) {
      run(undefined);
      return;
    }
    let goalTarget: ApproachTarget;
    if ('tokenId' in target) {
      const node = this.tokenNodes.get(target.tokenId);
      // Figury nie ma na mapie (inna scena, ukryta) — odmowę mówi serwer.
      if (!node || node.destroyed) {
        run(undefined);
        return;
      }
      goalTarget = { kind: 'token', token: node.token };
    } else {
      goalTarget = { kind: 'rect', rect: target.rect };
    }
    // Przed marszem — pozycja ze stanu, którą zna serwer (rysunek figury
    // przestawionej przez MG może jeszcze dojeżdżać); na mecie — narysowana,
    // bo stan dostanie lądowanie dopiero z odpowiedzią serwera.
    const reachesAt = (node: TokenNode, corner: ScenePoint) =>
      reachesTarget(corner, node.token.size, goalTarget, reachM, scene);
    const reachesNow = (node: TokenNode) => reachesAt(node, { x: node.token.x, y: node.token.y });
    const explicit = walkerTokenId ? this.tokenNodes.get(walkerTokenId) : undefined;
    const selectedNode = this.selectedTokenId
      ? this.ownHandNodes().find((node) => node.tokenId === this.selectedTokenId)
      : undefined;
    const walker = explicit && !explicit.destroyed ? explicit : selectedNode;
    if (walkerTokenId === undefined && !walker) {
      const hands = this.ownHandNodes().filter((node) => this.isAnimalToken?.(node.token) !== true);
      // Bez własnej figury nie ma kim podejść — odmowę mówi serwer, jak dotąd.
      if (hands.length === 0 || hands.some(reachesNow)) {
        run(undefined);
        return;
      }
      this.onWalkNote?.(OPENING_PICK_NOTE);
      return;
    }
    if (!walker) {
      run(undefined);
      return;
    }
    const characterId = walker.token.characterId ?? undefined;
    if (reachesNow(walker)) {
      run(characterId);
      return;
    }
    if (this.isAnimalToken?.(walker.token) === true) {
      this.onWalkNote?.(APPROACH_ANIMAL_NOTE);
      return;
    }
    if (walker.tokenId !== this.selectedTokenId) this.setSelection(walker.tokenId, 'pick');
    const goal = this.approachGoal(walker, goalTarget, reachM);
    if (!goal) {
      this.onWalkNote?.(APPROACH_NO_ROUTE_NOTE);
      return;
    }
    this.walkTo(goal.x, goal.y, {
      landing: {
        reaches: (node) => reachesAt(node, { x: node.x, y: node.y }),
        run: () => run(characterId),
      },
    });
  }

  /**
   * Środek pola, na które figura ma dojść, żeby sięgnąć celu — z kilku
   * najbliższych kandydatów ten z najkrótszą pełną trasą. Żaden nie ma trasy
   * do końca (mgła, ciemność) — najbliższy, a marsz pójdzie, dokąd zdoła.
   */
  private approachGoal(
    walker: TokenNode,
    target: ApproachTarget,
    reachM: number,
  ): ScenePoint | null {
    const scene = this.scene;
    if (!scene) return null;
    const half = (walker.token.size * (scene.grid.sizePx || 1)) / 2;
    const candidates = approachCandidates(
      { x: walker.x, y: walker.y, size: walker.token.size },
      target,
      reachM,
      scene,
    )
      .filter((corner) => this.canStandAt(walker, corner))
      .slice(0, APPROACH_CANDIDATES_TRIED);
    let best: { goal: ScenePoint; metres: number } | null = null;
    for (const corner of candidates) {
      const goal = { x: corner.x + half, y: corner.y + half };
      const plan = this.planWalkRoute(goal);
      if (!plan || plan.truncated) continue;
      if (!best || plan.fullMetres < best.metres) best = { goal, metres: plan.fullMetres };
    }
    if (best) return best.goal;
    const nearest = candidates[0];
    return nearest ? { x: nearest.x + half, y: nearest.y + half } : null;
  }

  /** Marsz „podejdź sam” doszedł: czy ręka sięga, i jeśli tak — akcja po lądowaniu. */
  private armLanding(node: TokenNode, landing: LandingIntent, clipped: boolean): void {
    if (!this.scene || node.destroyed) return;
    if (!landing.reaches(node)) {
      // Uciętą przez Turę mówi już „Koniec ruchu w tej turze”.
      if (!clipped) this.onWalkNote?.(APPROACH_SHORT_NOTE, 'warn', true);
      return;
    }
    this.landingAction = { tokenId: node.token.id, run: landing.run };
  }

  /**
   * Akcja czekająca na zatwierdzone lądowanie tej figury — jednorazowo.
   * Wołane z odpowiedzi serwera na lądowanie: przy zgodzie klient ją robi,
   * przy odmowie tylko kasuje zamiar.
   */
  takeLandingAction(tokenId: string): (() => void) | null {
    const pending = this.landingAction;
    if (!pending || pending.tokenId !== tokenId) return null;
    this.landingAction = null;
    return pending.run;
  }

  /** „Wejdź mimo to” z okienka strefy (70d): ten sam klik, bez pytania o strefę. */
  walkToWaived(tokenId: string, worldX: number, worldY: number): void {
    if (this.selectedTokenId !== tokenId) return;
    this.walkTo(worldX, worldY, { zoneWaived: true });
  }

  /** Zdanie przy wskazanym celu: o koszcie za każdym razem, reszta raz na wczytanie. */
  private noteWalkConfirm(band: WalkClickBand): void {
    if (band === 'extra') {
      this.onWalkNote?.(walkExtraConfirmNote(this.walkBudget()?.extraHint ?? null), 'warn');
      return;
    }
    if (this.walkConfirmNoted) return;
    this.walkConfirmNoted = true;
    this.onWalkNote?.(band === 'unknown' ? WALK_FOG_CONFIRM_NOTE : WALK_CONFIRM_NOTE, 'warn');
  }

  /**
   * Rusza figurę trasą `plan` po kliknięciu. `extra` (etap 54): marsz bierze
   * drugi pas, więc idzie trasą przyciętą razem z nim, a lądowanie prosi
   * serwer o handel.
   */
  private startWalk(
    node: TokenNode,
    plan: WalkPlan,
    options: { extra?: boolean; landing?: LandingIntent | null },
  ): void {
    const budget = this.walkBudget();
    if (plan.points.length < 2) return;
    const lane = options.extra === true ? plan.extraWalk : null;
    const walkable = lane ? lane.points : plan.walkable;
    const complete = lane ? lane.complete : plan.complete;
    if (walkable.length < 2) {
      this.onWalkNote?.('Nie starcza ruchu w tej turze — postać zostaje w miejscu.');
      return;
    }

    const start = { x: node.x, y: node.y };
    const route = thinWalk(walkable.slice(1), TOKEN_PATH_MAX_POINTS);
    const clipped = !complete;
    // Handel bierze tylko marsz, który po niego poszedł (etap 54) — MG także,
    // choć jego trasy budżet nie tnie.
    const extra = options.extra === true && budget !== null && budget.extraMetres > 0;
    // Legenda śladów uczy się z marszu, który ruszył z narysowanej trasy.
    const previewed = this.walkPreviewFor === node.tokenId;
    // Etap 52: gracz idzie dopiero, gdy serwer zatwierdzi całą trasę — klatek
    // marszu bez niej nie przyjmie. MG nie pyta: jego ruchu nic nie pilnuje —
    // poza figurą w fotelu auta (07.11.2026), której marsz serwer odmawia
    // (`IN_VEHICLE`, „przeciągnij ją na jezdnię”) zamiast wyprowadzić ją z auta.
    const approve = this.viewerIsGm && !node.token.vehicleSeat ? null : this.onWalkApprove;
    if (!approve) {
      this.beginMarch(
        node,
        start,
        route,
        clipped,
        budget,
        extra,
        previewed,
        plan.truncated,
        options.landing ?? null,
      );
      return;
    }
    this.walkPending = true;
    void approve(node.tokenId, route, extra)
      .then((refusal) => {
        if (refusal) {
          this.onWalkNote?.(refusal);
          return;
        }
        // Przez czas pytania świat mógł się zmienić: figura zniknęła, ruszył ją
        // MG, ktoś zaczął inny marsz. Wtedy ta trasa nie jest już tą trasą.
        if (this.march || node.destroyed || this.selectedTokenId !== node.tokenId) return;
        if (Math.abs(node.x - start.x) >= 1 || Math.abs(node.y - start.y) >= 1) return;
        this.beginMarch(
          node,
          start,
          route,
          clipped,
          this.walkBudget(),
          extra,
          previewed,
          plan.truncated,
          options.landing ?? null,
        );
      })
      .finally(() => {
        this.walkPending = false;
      });
  }

  /** Rusza marsz po trasie, którą już wolno przejść (etap 16e; od 52 po zgodzie serwera). */
  private beginMarch(
    node: TokenNode,
    start: ScenePoint,
    route: ScenePoint[],
    clipped: boolean,
    budget: ReturnType<MapRenderer['walkBudget']>,
    extra = false,
    previewed = false,
    blind = false,
    landing: LandingIntent | null = null,
  ): void {
    const scene = this.scene;
    if (!scene || route.length === 0) return;
    // Etap 54: marsz w drugi pas liczy lądowanie i czerwień śladu od jego końca.
    const reach =
      budget && extra ? { ...budget, metresLeft: budget.metresLeft + budget.extraMetres } : budget;
    // Figura idzie: odmowa i „kliknij jeszcze raz” z poprzedniej próby nie obowiązują.
    this.onWalkNote?.(null);
    // Nowy marsz to nowy zamiar: akcja sprzed niego już nie czeka.
    this.landingAction = null;
    const perPixel = metresPerPixel(scene);
    const distances: number[] = [];
    let running = 0;
    let previous = start;
    for (const point of route) {
      running += Math.hypot(point.x - previous.x, point.y - previous.y);
      distances.push(running);
      previous = point;
    }
    this.march = {
      node,
      start,
      route,
      distances,
      startedAt: performance.now(),
      lastTickAt: performance.now(),
      lastStepAt: 0,
      lastFacingX: node.x,
      lastFacingY: node.y,
      x: node.x,
      y: node.y,
      walked: [],
      speedPx: perPixel > 0 ? WALK_SPEED_M_PER_S / perPixel : node.token.size * scene.grid.sizePx,
      clipped,
      blind,
      // Only an enforced budget can refuse a landing, so only an enforced one
      // has any say in where an interrupted march is allowed to stop.
      budget: reach?.enforced ? reach : null,
      extra,
      overFrom: this.trailOverFrom(reach),
      landing,
    };
    // The corners were an instruction for *this* walk; the next click starts
    // from the automatic route again.
    this.walkWaypoints = [];
    this.walkTarget = null;
    this.walkHover = null;
    this.walkGraphics.clear();
    this.routePrints.hide();
    // Jeden ślad na mapie naraz: poświata po poprzednim marszu tej samej figury
    // dogasałaby obok świeżego, a dwie równoległe ścieżki czyta się jak dwie
    // figury, nie jak jedną, która przystanęła.
    this.trail = null;
    this.trailGraphics.clear();
    this.fadingPrints.hide();
    this.setWalkCursor('');
    this.onWalkStateChange?.(node.tokenId, previewed);
  }

  /**
   * One frame of a march.
   *
   * Interpolated in Pixi's own ticker rather than a `setInterval`, so the figure
   * moves in step with the frame it is drawn in. The network frames are *not*
   * per-frame: `sendTokenMove` throttles the intermediate ones to 20 Hz on its
   * way out, exactly as it does for a drag.
   */
  private readonly tickMarch = (): void => {
    const march = this.march;
    if (!march) return;
    if (march.node.destroyed || !this.scene) {
      this.finishMarch(null, false);
      return;
    }
    // A stall is absorbed, never covered. If the renderer went away for a
    // while — a background tab, a long frame, the browser reflowing a window —
    // the figure carries on from where it was instead of appearing at the spot
    // it „should" have reached. Walking is something the table watches, and a
    // figure that jumps two rooms because a frame was late is worse than a
    // figure that arrives a moment late.
    const now = performance.now();
    const gap = now - march.lastTickAt;
    if (gap > MARCH_MAX_FRAME_MS) march.startedAt += gap - MARCH_MAX_FRAME_MS;
    march.lastTickAt = now;

    // How far along the route the figure should be *now*, measured from the
    // wall clock rather than by adding up frame deltas.
    //
    // The difference matters more than it looks. An accumulating walker drifts
    // with every irregular frame and, worse, is not idempotent: run the same
    // frame twice and the figure moves twice as far. Reading the clock makes
    // the position a pure function of „when did this march start", so a stutter,
    // a slow frame or a doubled tick all land in exactly the same place — and a
    // march can never outrun its own speed.
    const travelled = (march.speedPx * (now - march.startedAt)) / 1000;
    const total = march.distances[march.distances.length - 1] ?? 0;
    const done = travelled >= total;

    let leg = 0;
    while (leg < march.distances.length && march.distances[leg]! <= travelled) leg++;
    if (done || leg >= march.distances.length) {
      const last = march.route[march.route.length - 1];
      if (last) {
        march.x = last.x;
        march.y = last.y;
      }
      march.walked = march.route.map((point) => ({ ...point }));
    } else {
      const from = leg === 0 ? march.start : march.route[leg - 1]!;
      const to = march.route[leg]!;
      const legStart = leg === 0 ? 0 : march.distances[leg - 1]!;
      const legLength = march.distances[leg]! - legStart;
      const t = legLength > 0 ? (travelled - legStart) / legLength : 1;
      march.x = from.x + (to.x - from.x) * t;
      march.y = from.y + (to.y - from.y) * t;
      // Only whole waypoints count as walked: the leg in progress is charged
      // from where the figure actually stands if the march is cut short.
      march.walked = march.route.slice(0, leg).map((point) => ({ ...point }));
    }

    march.node.position.set(march.x, march.y);
    // The figure turns as it walks, one frame ahead of the server: the drop
    // will confirm the same angle, and a figure that walked a corridor
    // backwards until it arrived would be the map lying for four seconds.
    const facing = facingFromDelta(march.x - march.lastFacingX, march.y - march.lastFacingY);
    if (facing !== null) {
      march.node.showFacing(facing);
      march.lastFacingX = march.x;
      march.lastFacingY = march.y;
    }
    // A step every stride of ground rather than every so many milliseconds:
    // the march can be interrupted, resumed and stalled, and only distance
    // walked is the same thing a footstep is.
    const scene = this.scene;
    if (scene) {
      const walkedM = travelled * metresPerPixel(scene);
      if (walkedM - march.lastStepAt >= STEP_EVERY_M) {
        march.lastStepAt = walkedM;
        playStepSound();
      }
    }
    this.drawSelectionRing();
    this.drawMarchTrail(march);
    // Okienko w mgle idzie z figurą krok w krok — inaczej gracz szedłby przez
    // czerń i wracał do widoku dopiero na mecie.
    this.refreshFogPeepholes();
    this.onTokenMove?.(march.node.token.id, march.x, march.y, false);
    if (done) {
      this.finishMarch(
        march.clipped
          ? 'Koniec ruchu w tej turze — postać zatrzymuje się.'
          : march.blind
            ? WALK_BLIND_STOP_NOTE
            : null,
      );
      if (march.landing !== null) this.armLanding(march.node, march.landing, march.clipped);
    }
  };

  /** The ground behind a walking figure, so the table can see which way it went. */
  private drawMarchTrail(march: MarchState): void {
    this.walkGraphics.clear();
    this.routePrints.hide();
    const scene = this.scene;
    if (!scene) return;
    const half = (march.node.token.size * scene.grid.sizePx) / 2;
    const walked = [march.start, ...march.walked, { x: march.x, y: march.y }];
    let walkedPx = 0;
    for (let i = 1; i < walked.length; i++) {
      walkedPx += Math.hypot(walked[i]!.x - walked[i - 1]!.x, walked[i]!.y - walked[i - 1]!.y);
    }
    // The whole plan, cut at the figure: the ground still ahead only bends the
    // corner the prints stand on, so a print laid just past it does not slide
    // onto the curve as the figure walks on (`placeFootprints`, 26.09).
    this.drawWalkedTrail(
      this.trailPrints,
      this.walkGraphics,
      [march.start, ...march.route],
      scene,
      half,
      march.overFrom,
      1,
      walkedPx,
    );
  }

  /**
   * Za iloma metrami gruntu ta droga przestaje się mieścić w Turze — albo
   * `null`, gdy Tury nie ma (poza walką) i nic nie jest za daleko.
   *
   * Metry **gruntu**, nie budżetu: te dwie liczby rozjeżdża trudny teren
   * (`costFactor`), a ślad leży na ziemi i mierzy się ziemią.
   */
  private trailOverFrom(budget: { metresLeft: number; costFactor: number } | null): number | null {
    if (!budget) return null;
    const factor = budget.costFactor > 0 ? budget.costFactor : 1;
    return Math.max(0, budget.metresLeft) / factor;
  }

  /**
   * Ślad po przebytej drodze (zlecenie MG, 12.09): szare odciski butów zamiast
   * zielonej kreski, czerwone tam, gdzie Tura już nie płaci.
   *
   * Te same odciski, co na trasie planowanej — i to jest cały powód, dla
   * którego MG o nie poprosił: figura zostawia za sobą to samo, co obiecywała
   * przed sobą, więc „tędy poszedł" i „tędy pójdzie" czyta się jednym
   * odruchem, a różni je wyłącznie kolor.
   *
   * `graphics` to **zapasowe wyjście**, nie druga warstwa rysunku: gdy glif
   * buta nie doszedł (`FOOTPRINT_GLYPH_URL` leci „wystrzel i zapomnij"), ślad
   * zostaje cienką szarą kreską — bo ślad, którego nie widać, jest gorszy od
   * kreski, którą MG właśnie kazał zdjąć.
   */
  private drawWalkedTrail(
    pool: FootprintPool,
    graphics: Graphics,
    points: readonly ScenePoint[],
    scene: SceneView,
    half: number,
    overFrom: number | null,
    alpha: number | ((metres: number) => number),
    untilPx?: number,
  ): void {
    if (points.length < 2) {
      pool.hide();
      return;
    }
    const alphaAt = typeof alpha === 'number' ? (): number => alpha : alpha;
    const band = (metres: number): { color: number; alpha: number } => ({
      color: overFrom !== null && metres > overFrom + 0.05 ? TRAIL_COLOR_OVER : TRAIL_COLOR,
      alpha: alphaAt(metres),
    });
    if (this.footprintTexture) {
      this.drawFootprints(pool, points, scene, half, band, untilPx);
      return;
    }
    pool.hide();
    const k = this.overlayScale();
    const [first, ...rest] = points;
    graphics.moveTo(first!.x + half, first!.y + half);
    // Only as far as the figure has got — a march passes its whole plan.
    let left = untilPx ?? Infinity;
    let drawnPx = 0;
    let from = first!;
    for (const point of rest) {
      const length = Math.hypot(point.x - from.x, point.y - from.y);
      const t = length > left ? left / length : 1;
      graphics.lineTo(
        from.x + (point.x - from.x) * t + half,
        from.y + (point.y - from.y) * t + half,
      );
      drawnPx += length * t;
      if (t < 1) break;
      left -= length;
      from = point;
    }
    graphics.stroke({
      color: TRAIL_COLOR,
      width: 2 * k,
      // Kreska jest jedna, więc bierze siłę najnowszego końca — gaśnie ostatnia.
      alpha: alphaAt(drawnPx * metresPerPixel(scene)) * 0.7,
      cap: 'round',
      join: 'round',
    });
  }

  /** The lattice `firstClosedFloorStep` samples a landing on — the planner's own. */
  private walkFloorGrid(scene: SceneView): { cell: number; originX: number; originY: number } {
    const cell = scene.grid.sizePx;
    return {
      cell,
      originX: normalizeGridOffset(scene.grid.offsetX, cell),
      originY: normalizeGridOffset(scene.grid.offsetY, cell),
    };
  }

  /**
   * Where a stopped figure actually stands, and the route it is billed for.
   *
   * The snap is the awkward part. A march is cut mid-leg, the server snaps
   * whatever position it is sent, and a snap forward can cost up to half a
   * square that the budget no longer has — turning an interruption into a
   * refusal and a snap-back. So a landing that no longer fits walks *back* to
   * the last waypoint that does; the figure stops a step short rather than
   * having the whole move rejected.
   */
  private marchLanding(
    march: MarchState,
    scene: SceneView,
    landing: MarchLanding,
  ): { point: ScenePoint; walked: ScenePoint[] } {
    const snapScene = this.snapScene();
    const snapped = snapScene
      ? snapTokenPosition(march.x, march.y, march.node.token.size, snapScene)
      : { x: march.x, y: march.y };
    // A sighting tries the square being stepped into first (13.09.2026); a
    // gridless scene has no square to round to, so it stops where it stands.
    const aim = marchStopPoint(
      { x: march.x, y: march.y },
      march.route[march.walked.length],
      scene.grid.sizePx,
      landing,
    );
    const probed = snapScene
      ? snapTokenPosition(aim.x, aim.y, march.node.token.size, snapScene)
      : snapped;
    // The snap can leave the leg by half a square — past the end of a wall the
    // route was hugging, which the server refuses. Same guard as `clipToBudget`:
    // the step from the last whole waypoint has to clear the planner's edge test.
    const lastWaypoint = march.walked[march.walked.length - 1] ?? march.start;
    const half = (march.node.token.size * scene.grid.sizePx) / 2;
    const clearsEdges =
      !this.walkCanStep ||
      this.walkCanStep(
        { x: lastWaypoint.x + half, y: lastWaypoint.y + half },
        { x: probed.x + half, y: probed.y + half },
      );
    // Under painted fog the square ahead also has to be floor the server lets
    // the figure onto: a march at the edge of the revealed floor stops on it.
    const clearsFloor =
      !this.walkEnforcedFloor ||
      !firstClosedFloorStep(
        [lastWaypoint, probed],
        this.walkFloorGrid(scene),
        this.walkEnforcedFloor,
        march.node.token.size,
      );
    // …i nie na zajętym polu (etap 52) — tam serwer lądowania nie przyjmie.
    const ahead =
      clearsEdges && clearsFloor && this.canStandAt(march.node, probed) ? probed : snapped;
    const budget = march.budget;
    if (!budget) return { point: ahead, walked: march.walked };
    const limit = budget.metresLeft / budget.costFactor + 0.05;
    const fits = (walked: readonly ScenePoint[], end: ScenePoint): boolean =>
      polylineMetres([march.start, ...walked, end], scene) <= limit;
    if (fits(march.walked, ahead)) return { point: ahead, walked: march.walked };
    if (fits(march.walked, snapped)) return { point: snapped, walked: march.walked };
    for (let i = march.walked.length - 1; i >= 0; i--) {
      const walked = march.walked.slice(0, i);
      const end = march.walked[i]!;
      if (fits(walked, end)) return { point: end, walked };
    }
    return { point: march.start, walked: [] };
  }

  /**
   * Ends a march: commit where the figure stopped, and say why if it matters.
   *
   * `commit` is false when the march ended because its *token* did — a scene
   * switch, a deleted figure, the renderer being torn down. Reporting a landing
   * for a token that no longer exists would charge a turn for a walk nobody can
   * see, and the position the server holds is already the right one.
   */
  private finishMarch(note: string | null, commit = true, landing: MarchLanding = 'nearest'): void {
    const march = this.march;
    if (!march) return;
    this.march = null;
    this.walkGraphics.clear();
    this.trailPrints.hide();

    const scene = this.scene;
    if (commit && scene && !march.node.destroyed) {
      const { point, walked } = this.marchLanding(march, scene, landing);
      march.node.position.set(point.x, point.y);
      const path = thinWalk([...walked, point], TOKEN_PATH_MAX_POINTS);
      this.onTokenMove?.(march.node.token.id, point.x, point.y, true, path, march.extra);
      // Ślad przebytej drogi przeżywa marsz o pięć sekund (27j, wydłużone
      // 12.09): „którędy on tu wszedł?" pada *po* tym, jak ktoś się zatrzyma,
      // a do 27j odpowiedź znikała w tej samej klatce.
      this.trail = {
        points: [march.start, ...walked, point],
        half: (march.node.token.size * scene.grid.sizePx) / 2,
        life: TRAIL_FADE_MS,
        overFrom: march.overFrom,
      };
      this.drawTrail();
    }
    this.onWalkStateChange?.(null);
    // Relacja z końca marszu znika sama.
    if (note) this.onWalkNote?.(note, 'warn', true);
  }

  /** Draws the DV bands of a weapon as rings around a token (optional toggle). */
  setRangeRings(centre: ScenePoint | null, rings: RangeRing[]): void {
    if (this.destroyed) return;
    this.lastRingCentre = centre;
    this.lastRings = rings;
    this.rangeGraphics.clear();
    for (const text of this.rangeTexts) text.destroy();
    this.rangeTexts.length = 0;
    if (!centre) return;
    const k = this.overlayScale();

    for (const ring of rings) {
      this.rangeGraphics
        .circle(centre.x, centre.y, ring.radiusPx)
        .stroke({ color: 0x38bdf8, width: 2 * k, alpha: 0.45 });
      const label = new Text({
        text: ring.label,
        style: {
          fontFamily: 'system-ui, sans-serif',
          fontSize: 16,
          fill: 0x7dd3fc,
          stroke: { color: 0x0b1220, width: 4 },
        },
      });
      label.scale.set(k);
      label.position.set(centre.x + ring.radiusPx - 8 * k, centre.y - 22 * k);
      this.rangeLayer.addChild(label);
      this.rangeTexts.push(label);
    }
  }

  /**
   * Redraws the fog of war.
   *
   * The mask cannot be a Pixi mask: the shape list interleaves reveals and
   * re-covers in paint order, and no single mask geometry expresses that. So
   * the fog is composited into a render texture instead — a black sheet over
   * the whole scene, then one Graphics per run of same-mode shapes, reveals
   * drawn with the `erase` blend mode, which punches real transparency rather
   * than painting grey. The texture is deliberately coarse: fog edges gain
   * nothing from pixel precision, and a 4096 px map would otherwise cost
   * 64 MB of VRAM.
   */
  setFog(fog: FogState | null, pending: FogShape | null, isGm: boolean): void {
    if (this.destroyed) return;
    this.lastFog = fog;
    this.lastFogPending = pending;
    this.fogIsGm = isGm;
    this.refreshScannedPoints();
    const scene = this.scene;

    if (!scene || !fog) {
      this.fogSprite.visible = false;
      return;
    }
    // A dynamic scene draws no fog. What it may have is the GM's overrides, and
    // those are composited into the vision sheet for a player — but the GM has
    // no vision sheet, so this layer is where they get to see their own brush.
    if (!fog.enabled) {
      // Scena dynamiczna nie rysuje mgły, więc nie ma w czym wycinać okienka —
      // pole widzenia gracza i tak zaczyna się od jego własnej figury.
      this.drawFogPeepholes(null);
      if (isGm) {
        this.drawOverridePreview(scene, fog.overrides, pending);
      } else {
        this.fogSprite.visible = false;
      }
      return;
    }

    const factor = Math.max(1, Math.max(scene.width, scene.height) / FOG_TEXTURE_MAX_PX);
    const width = Math.max(1, Math.ceil(scene.width / factor));
    const height = Math.max(1, Math.ceil(scene.height / factor));
    if (!this.fogTexture || this.fogTexture.width !== width || this.fogTexture.height !== height) {
      this.fogTexture?.destroy(true);
      this.fogTexture = RenderTexture.create({ width, height, antialias: true });
      this.fogSprite.texture = this.fogTexture;
    }
    this.fogScratch.scale.set(1 / factor);

    // The sheet everything else is carved out of.
    this.fogCover.clear().rect(0, 0, scene.width, scene.height).fill({ color: 0x000000, alpha: 1 });

    const shapes: FogShape[] = pending ? [...fog.shapes, pending] : [...fog.shapes];
    let pass = 0;
    for (let i = 0; i < shapes.length;) {
      const mode = shapes[i]!.mode;
      const graphics = this.fogPass(pass++);
      // `erase` removes the sheet's alpha where a reveal was painted; a
      // re-cover is an ordinary opaque draw on top of it.
      graphics.blendMode = mode === 'reveal' ? 'erase' : 'normal';
      while (i < shapes.length && shapes[i]!.mode === mode) {
        drawFogShape(graphics, shapes[i]!);
        i++;
      }
    }
    // Obietnica serwera, dotrzymana wreszcie po stronie rysunku (12.09):
    // `concealedFrom` zwalnia własną figurę gracza z filtra mgły, więc ona
    // *przyjeżdża* — ale leżała pod nieprzezroczystym prześcieradłem. Okienko
    // jedzie ostatnim przebiegiem, czyli wygrywa także z zamalowaniem (`hide`):
    // to samo pierwszeństwo, które ma na serwerze.
    this.drawFogPeepholes(isGm ? null : scene);
    this.fogPeepKey = this.fogPeepSignature();
    for (let i = pass; i < this.fogPasses.length; i++) this.fogPasses[i]!.clear();

    this.app.renderer.render({ container: this.fogScratch, target: this.fogTexture, clear: true });
    this.fogSprite.visible = true;
    this.fogSprite.position.set(0, 0);
    this.fogSprite.setSize(scene.width, scene.height);
    // The GM plans through the fog; players get the real thing.
    this.fogSprite.alpha = isGm ? FOG_GM_ALPHA : 1;
  }

  /**
   * Wycina w mgle okienko wokół każdej figury, którą steruje ten widz (12.09),
   * i wokół „oczu drużyny" (etap 45).
   *
   * Rysuje się tym samym `erase`, co odsłonięcie pędzlem MG, więc nie jest to
   * nowa warstwa ani nowy rodzaj mgły — jest to ten sam kompozyt, tylko ostatni
   * w kolejce. Brzeg jest rozmyty (wybór MG): rdzeń wycina się do końca,
   * a `FOG_PEEP_STEPS` pierścieni o malejącej sile rozprowadza resztę, żeby
   * okienko czytało się jak zasięg wzroku, a nie jak dziura w prześcieradle.
   *
   * MG nie dostaje okienek nigdy: on widzi mgłę prześwitującą (`FOG_GM_ALPHA`)
   * właśnie po to, żeby wiedzieć, co zakrył — a każda figura na mapie jest
   * „jego", więc wycięcia zjadłyby mu cały podgląd.
   */
  private drawFogPeepholes(scene: SceneView | null): void {
    let used = 0;
    if (scene && !this.viewerIsGm && this.viewerId !== null) {
      const grid = scene.grid.sizePx;
      for (const node of this.tokenNodes.values()) {
        if (!this.cutsFogPeephole(node.token)) continue;
        // Pozycja węzła, nie figury ze store: w trakcie marszu albo przeciągania
        // żeton wie o sobie więcej niż serwer, a okienko ma iść *z nim*.
        const extent = node.token.size * grid;
        const radius = fogPeepRadius(node.outerRadius, grid);
        const sprite = this.fogPeepSprite(used++);
        sprite.visible = true;
        sprite.setSize(radius * 2, radius * 2);
        sprite.position.set(node.x + extent / 2, node.y + extent / 2);
        // Na wierzch całego kompozytu: fogPass dokłada się do tego samego
        // kontenera, więc bez tego świeży przebieg `hide` zamalowałby okienko.
        this.fogScratch.addChild(sprite);
      }
    }
    for (let i = used; i < this.fogPeepSprites.length; i++) {
      this.fogPeepSprites[i]!.visible = false;
    }
  }

  /** Leniwie rozbudowuje pulę sprite'ów okienka i podaje ten spod numeru. */
  private fogPeepSprite(index: number): Sprite {
    let sprite = this.fogPeepSprites[index];
    if (!sprite) {
      sprite = new Sprite(this.fogPeepTexture());
      sprite.anchor.set(0.5);
      sprite.blendMode = 'erase';
      this.fogPeepSprites[index] = sprite;
      this.fogScratch.addChild(sprite);
    }
    return sprite;
  }

  /**
   * Gradient, którym wycina się okienko: pełna siła w środku, gładki zanik
   * do zera na brzegu.
   *
   * Kanwa, a nie `Graphics`, i to jest cała lekcja z pierwszego podejścia:
   * rozmycie złożone z pierścieni o malejącej alfie widać jako **koncentryczne
   * okręgi** (MG odrzucił to od razu), bo każdy pierścień ma własny, ostry
   * brzeg. Radialny gradient rasteryzuje się raz, bez ani jednej krawędzi —
   * tą samą drogą (kanwa zamiast geometrii) idzie światło z 18b i pamięć mapy
   * z 18c. Jedna tekstura wystarcza wszystkim figurom, bo sprite skaluje się
   * do promienia, a profil zaniku jest ułamkiem promienia, nie metrami.
   */
  private fogPeepTexture(): Texture {
    if (this.fogPeepTex) return this.fogPeepTex;
    const size = FOG_PEEP_TEXTURE_PX;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) {
      this.fogPeepTex = Texture.WHITE;
      return this.fogPeepTex;
    }
    const half = size / 2;
    const gradient = context.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, 'rgba(0, 0, 0, 1)');
    gradient.addColorStop(FOG_PEEP_CORE_RATIO, 'rgba(0, 0, 0, 1)');
    // Zanik po krzywej wygładzonej z obu stron (3u² − 2u³), a nie po prostej:
    // liniowy gradient zostawia widoczne załamanie dokładnie tam, gdzie się
    // zaczyna, czyli wraca okrąg — tyle że jeden.
    const steps = 12;
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const stop = FOG_PEEP_CORE_RATIO + (1 - FOG_PEEP_CORE_RATIO) * u;
      const alpha = 1 - (3 * u * u - 2 * u * u * u);
      gradient.addColorStop(stop, `rgba(0, 0, 0, ${alpha.toFixed(4)})`);
    }
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
    this.fogPeepTex = Texture.from(canvas);
    return this.fogPeepTex;
  }

  /**
   * Podpis okienek — po czym poznaje się, że mgłę trzeba złożyć od nowa.
   *
   * Pozycja jest zaokrąglona do `FOG_PEEP_STEP_PX`, bo tekstura mgły i tak jest
   * zgrubna: bez progu marsz przez pół mapy renderowałby ją co klatkę, a z nim
   * robi to mniej więcej co drugą i nikt tego nie widzi. Promień oprawy siedzi
   * w podpisie razem z pozycją, bo zmienia się z punktami wytrzymałości.
   */
  /**
   * Czy wokół tej figury gracz ma okienko w mgle: własna albo „oczy drużyny"
   * (etap 45) — drużyna widzi kolegę zawsze, więc i skrawek ziemi pod nim.
   */
  private cutsFogPeephole(token: TokenView): boolean {
    return token.ownerId === this.viewerId || token.partyVision === true;
  }

  private fogPeepSignature(): string {
    if (this.viewerIsGm || this.viewerId === null) return '';
    const parts: string[] = [];
    for (const node of this.tokenNodes.values()) {
      if (!this.cutsFogPeephole(node.token)) continue;
      const x = Math.round(node.x / FOG_PEEP_STEP_PX);
      const y = Math.round(node.y / FOG_PEEP_STEP_PX);
      parts.push(`${node.tokenId}:${x}:${y}:${Math.round(node.outerRadius)}`);
    }
    return parts.join('|');
  }

  /**
   * Składa mgłę od nowa, gdy okienka przestały pasować do figur (12.09).
   *
   * Woła się z trzech miejsc, bo figura rusza się na trzy sposoby: pchnięta
   * przez store (`setTokens`), ciągnięta ręką (`onDragMove`) i idąca trasą
   * (`stepMarch`). Dwa ostatnie omijają store z założenia, więc gdyby okienko
   * czekało na niego, gracz szedłby przez czerń i wracał do widoku dopiero
   * na mecie.
   */
  private refreshFogPeepholes(): void {
    if (this.destroyed || this.fogIsGm || !this.lastFog?.enabled) return;
    if (this.fogPeepSignature() === this.fogPeepKey) return;
    this.setFog(this.lastFog, this.lastFogPending, this.fogIsGm);
  }

  /**
   * The GM's view of their own overrides on a dynamic scene (stage 18c).
   *
   * Two flat tints instead of the player's composite: black where the players
   * are being kept out, blue where they are being let through. The GM is
   * planning against this, so it has to say „I painted here" rather than
   * pretend to be what a player sees — that is what the player preview button
   * of stage 17a is for.
   */
  private drawOverridePreview(
    scene: SceneView,
    overrides: FogShapeView[],
    pending: FogShape | null,
  ): void {
    const shapes: FogShape[] = pending ? [...overrides, pending] : overrides;
    if (shapes.length === 0) {
      this.fogSprite.visible = false;
      return;
    }
    const factor = Math.max(1, Math.max(scene.width, scene.height) / FOG_TEXTURE_MAX_PX);
    const width = Math.max(1, Math.ceil(scene.width / factor));
    const height = Math.max(1, Math.ceil(scene.height / factor));
    if (!this.fogTexture || this.fogTexture.width !== width || this.fogTexture.height !== height) {
      this.fogTexture?.destroy(true);
      this.fogTexture = RenderTexture.create({ width, height, antialias: true });
      this.fogSprite.texture = this.fogTexture;
    }
    this.fogScratch.scale.set(1 / factor);
    // No sheet at all here: the base is transparent and each shape adds its own
    // tint, so „reveal" is visible as itself rather than as a hole in nothing.
    this.fogCover.clear();

    let pass = 0;
    for (let i = 0; i < shapes.length;) {
      const mode = shapes[i]!.mode;
      const graphics = this.fogPass(pass++);
      graphics.blendMode = 'normal';
      graphics.alpha = mode === 'reveal' ? OVERRIDE_GM_REVEAL_ALPHA : OVERRIDE_GM_HIDE_ALPHA;
      graphics.tint = mode === 'reveal' ? OVERRIDE_GM_REVEAL_COLOR : 0x000000;
      while (i < shapes.length && shapes[i]!.mode === mode) {
        drawFogShape(graphics, shapes[i]!);
        i++;
      }
    }
    for (let i = pass; i < this.fogPasses.length; i++) this.fogPasses[i]!.clear();

    this.app.renderer.render({ container: this.fogScratch, target: this.fogTexture, clear: true });
    this.fogSprite.visible = true;
    this.fogSprite.position.set(0, 0);
    this.fogSprite.setSize(scene.width, scene.height);
    this.fogSprite.alpha = 1;
  }

  /**
   * Lazily grows the pool of blend passes and hands back a cleared one.
   *
   * Alpha and tint are reset along with the geometry: the same pool draws the
   * fog (opaque black) and the GM's override preview (tinted and translucent),
   * and a pass that kept last frame's tint would paint the fog blue.
   */
  private fogPass(index: number): Graphics {
    let graphics = this.fogPasses[index];
    if (!graphics) {
      graphics = new Graphics();
      this.fogPasses[index] = graphics;
      this.fogScratch.addChild(graphics);
    }
    graphics.clear();
    graphics.alpha = 1;
    graphics.tint = 0xffffff;
    return graphics;
  }

  /**
   * Arms or disarms the cover tool (stage 16c). Leaving it mid-drag drops the
   * rectangle rather than storing half of it.
   */
  setCoverTool(settings: CoverSettings): void {
    this.cover = settings;
    if (!settings.armed) this.cancelCoverRect();
    this.applyMapCursor();
  }

  /** Drops the rectangle being dragged without sending it (Esc, tool change). */
  cancelCoverRect(): boolean {
    if (!this.coverRectStart) return false;
    this.coverRectStart = null;
    this.coverRectEnd = null;
    this.viewport?.plugins.resume('drag');
    this.drawCoverLayer();
    return true;
  }

  /** The dragged rectangle in scene pixels, or null when it was a stray click. */
  private coverGestureRect(): {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null {
    const start = this.coverRectStart;
    const end = this.coverRectEnd;
    if (!start || !end) return null;
    const x = Math.min(start.x, end.x);
    const y = Math.min(start.y, end.y);
    const width = Math.abs(end.x - start.x);
    const height = Math.abs(end.y - start.y);
    if (width < COVER_MIN_SIZE_PX || height < COVER_MIN_SIZE_PX) return null;
    return { x, y, width, height };
  }

  /**
   * Arms or disarms the defended-zone tool (stage 26f) — the cover tool's own
   * bargain, including dropping a half-dragged rectangle on the way out.
   */
  setZoneTool(settings: ZoneSettings): void {
    this.zone = settings;
    if (!settings.armed) this.cancelZoneRect();
    this.applyMapCursor();
  }

  cancelZoneRect(): boolean {
    if (!this.zoneRectStart) return false;
    this.zoneRectStart = null;
    this.zoneRectEnd = null;
    this.viewport?.plugins.resume('drag');
    this.drawZoneLayer();
    return true;
  }

  private zoneGestureRect(): { x: number; y: number; width: number; height: number } | null {
    const start = this.zoneRectStart;
    const end = this.zoneRectEnd;
    if (!start || !end) return null;
    const x = Math.min(start.x, end.x);
    const y = Math.min(start.y, end.y);
    const width = Math.abs(end.x - start.x);
    const height = Math.abs(end.y - start.y);
    if (width < ZONE_MIN_SIZE_PX || height < ZONE_MIN_SIZE_PX) return null;
    return { x, y, width, height };
  }

  /**
   * The defended-zone layer (stage 26f).
   *
   * A zone has to read as „the ground here will do something to you", which is a
   * different statement from a cover's „this will stop a bullet" and from smoke's
   * „this makes things harder". So: hazard amber, a dashed edge, and no fill
   * heavy enough to hide the floor — plus two states worth telling apart at a
   * glance. A **disarmed** zone is drawn pale, because a switched-off trap is
   * still a thing the GM has to see. Since stage 51 a zone still **hidden from
   * the players** has a broken edge on the GM's screen and „ukryta" in its
   * label — before that the only way to tell was to open each card. A player
   * never gets that flag (the server sends `hidden: false`), and reads the name
   * alone: body points and the switch are the GM's.
   */
  setZones(zones: DefenseZoneView[], glyphs: ReadonlyMap<number, TokenGlyph> = new Map()): void {
    if (this.destroyed) return;
    this.lastZones = zones;
    this.zoneGlyphs = glyphs;
    this.drawZoneLayer();
    this.refreshSceneSelectOutline('zone');
  }

  /**
   * Sylwetka urządzenia na środku strefy (29.10, zlecenie MG) — ten sam komplet
   * `icons/devices/` co ikony figur, w bursztynie podpisu strefy. Bok to kratka
   * sceny, ale nigdy więcej niż mieści prostokąt. Zwraca bok ikony (0 = brak).
   */
  private drawZoneGlyph(zone: DefenseZoneView, centre: ScenePoint, live: boolean): number {
    const glyph = this.zoneGlyphs.get(zone.id);
    if (!glyph) return 0;
    let entry = this.zoneGlyphSprites.get(zone.id);
    if (!entry || entry.glyph !== glyph) {
      entry?.sprite.destroy();
      const sprite = new Sprite(Texture.EMPTY);
      sprite.anchor.set(0.5);
      sprite.eventMode = 'none';
      sprite.visible = false;
      entry = { glyph, sprite };
      this.zoneGlyphSprites.set(zone.id, entry);
      this.zoneLayer.addChild(sprite);
      const loading = entry;
      Assets.load<Texture>(`/icons/devices/${glyph}.svg`)
        .then((texture) => {
          if (this.destroyed || this.zoneGlyphSprites.get(zone.id) !== loading) return;
          loading.sprite.texture = texture;
          loading.sprite.visible = true;
          this.drawZoneLayer();
        })
        .catch(() => undefined);
    }
    const square = this.scene?.grid.sizePx ?? 50;
    const side = Math.max(16, Math.min(square * 0.8, zone.width * 0.8, zone.height * 0.8));
    entry.sprite.position.set(centre.x, centre.y);
    if (entry.sprite.texture !== Texture.EMPTY) entry.sprite.setSize(side, side);
    entry.sprite.tint = ZONE_GLYPH_TINT;
    entry.sprite.alpha = live ? 0.9 : 0.45;
    return side;
  }

  private drawZoneLayer(): void {
    if (this.destroyed) return;
    const k = this.overlayScale();
    this.zoneGraphics.clear();
    const seen = new Set<number>();

    for (const zone of this.lastZones) {
      seen.add(zone.id);
      const standing = zoneStanding(zone);
      const live = standing && zone.armed;
      const edge = {
        color: live ? ZONE_STROKE_COLOR : ZONE_IDLE_COLOR,
        width: (live ? 3 : 2) * k,
        alpha: live ? 0.9 : 0.5,
      };
      this.zoneGraphics
        .rect(zone.x, zone.y, zone.width, zone.height)
        .fill({ color: ZONE_FILL_COLOR, alpha: live ? 0.22 : 0.08 });
      if (this.viewerIsGm && zone.hidden) {
        this.strokeDashedRect(this.zoneGraphics, zone, 14 * k, 9 * k, edge);
      } else {
        this.zoneGraphics.rect(zone.x, zone.y, zone.width, zone.height).stroke(edge);
      }

      // Diagonal hatching, drawn only while the system is live: it is the one
      // mark that survives at table zoom without a legend, and it stops a
      // disarmed zone from looking like an armed one at a glance.
      if (live) {
        const step = 22 * k;
        const span = zone.width + zone.height;
        for (let offset = 0; offset < span; offset += step) {
          const x1 = zone.x + Math.min(offset, zone.width);
          const y1 = zone.y + Math.max(0, offset - zone.width);
          const x2 = zone.x + Math.max(0, offset - zone.height);
          const y2 = zone.y + Math.min(offset, zone.height);
          this.zoneGraphics
            .moveTo(x1, y1)
            .lineTo(x2, y2)
            .stroke({ color: ZONE_STROKE_COLOR, width: 1 * k, alpha: 0.28 });
        }
      }

      let label = this.zoneLabels.get(zone.id);
      if (!label) {
        label = new Text({
          text: '',
          style: {
            fontFamily: 'system-ui, sans-serif',
            fontSize: 14,
            fill: 0xffe2b0,
            stroke: { color: 0x000000, width: 3 },
          },
        });
        label.anchor.set(0.5, 0.5);
        this.zoneLabels.set(zone.id, label);
        this.zoneLayer.addChild(label);
      }
      label.text = zoneLabel(zone, this.viewerIsGm);
      // Zawijany do szerokości prostokąta (etap 51): sąsiednie strefy nie
      // zachodzą na siebie podpisami, a „ukryta" nie wypada za krawędź.
      label.style.wordWrap = true;
      label.style.wordWrapWidth = Math.max(60, zone.width / k);
      label.style.align = 'center';
      label.scale.set(k);
      label.alpha = live ? 0.95 : 0.55;
      const centre = { x: zone.x + zone.width / 2, y: zone.y + zone.height / 2 };
      const iconSide = this.drawZoneGlyph(zone, centre, live);
      // Z ikoną podpis schodzi pod nią, żeby jej nie zasłaniać.
      if (iconSide > 0) {
        label.anchor.set(0.5, 0);
        label.position.set(centre.x, centre.y + iconSide / 2 + 2 * k);
      } else {
        label.anchor.set(0.5, 0.5);
        label.position.set(centre.x, centre.y);
      }
    }

    for (const [id, label] of this.zoneLabels) {
      if (seen.has(id)) continue;
      this.zoneLabels.delete(id);
      label.destroy();
    }
    for (const [id, entry] of this.zoneGlyphSprites) {
      if (seen.has(id) && this.zoneGlyphs.has(id)) continue;
      this.zoneGlyphSprites.delete(id);
      entry.sprite.destroy();
    }

    const pending = this.zoneRectStart && this.zoneRectEnd ? this.zoneGestureRect() : null;
    if (pending) {
      this.zoneGraphics
        .rect(pending.x, pending.y, pending.width, pending.height)
        .fill({ color: ZONE_FILL_COLOR, alpha: 0.18 })
        .stroke({ color: ZONE_STROKE_COLOR, width: 2 * k, alpha: 0.8 });
    }
  }

  /**
   * A rectangle's edge in dashes — the GM's mark for „the players do not see
   * this" on a defended zone (stage 51). Pixi v8 has no dashed stroke, so each
   * side is walked in `dash` + `gap` steps.
   */
  private strokeDashedRect(
    graphics: Graphics,
    rect: { x: number; y: number; width: number; height: number },
    dash: number,
    gap: number,
    style: { color: number; width: number; alpha: number },
  ): void {
    const corners = [
      { x: rect.x, y: rect.y },
      { x: rect.x + rect.width, y: rect.y },
      { x: rect.x + rect.width, y: rect.y + rect.height },
      { x: rect.x, y: rect.y + rect.height },
    ];
    for (let side = 0; side < 4; side++) {
      const a = corners[side]!;
      const b = corners[(side + 1) % 4]!;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const ux = (b.x - a.x) / length;
      const uy = (b.y - a.y) / length;
      for (let at = 0; at < length; at += dash + gap) {
        const end = Math.min(at + dash, length);
        graphics.moveTo(a.x + ux * at, a.y + uy * at).lineTo(a.x + ux * end, a.y + uy * end);
      }
    }
    graphics.stroke(style);
  }

  /**
   * The cover layer (stage 16c) — the one map object everybody sees, so this
   * runs for players as well as for the GM.
   *
   * What it has to say in one glance is „will this stop a bullet, and for how
   * much longer": hence the body-point bar along the top edge, and hence a
   * wrecked cover drawn as a pale outline rather than removed. A wreck is still
   * scenery, and „the car is gone" would be a worse lie than „the car is a
   * wreck" — it stopped being cover, not being there.
   */
  setCovers(covers: CoverView[]): void {
    if (this.destroyed) return;
    this.lastCovers = covers;
    this.drawCoverLayer();
    this.refreshSceneSelectOutline('cover');
  }

  /**
   * Which covers the pointer stands on (10.12.2026). Geometry rather than Pixi
   * hit-testing: the layer is not interactive, a figure standing on the cover
   * still counts as „on it", and a faded cover has nothing to hit.
   */
  private trackCoverHover(point: ScenePoint | null): void {
    const now = performance.now();
    const under = point ? coversAtPoint(this.lastCovers, point) : new Set<number>();
    for (const [id, entry] of this.coverNodes) {
      setCoverHovered(entry.reveal, under.has(id), now);
    }
    this.coversHovered = under;
  }

  private readonly onCanvasLeave = (): void => {
    if (this.destroyed) return;
    this.trackCoverHover(null);
  };

  /** Rozjaśnia i wygasza osłony gracza (10.12.2026); MG ma je zawsze. */
  private readonly tickCovers = (ticker: { deltaMS: number }): void => {
    if (this.destroyed) return;
    const now = performance.now();
    for (const { node, reveal } of this.coverNodes.values()) {
      if (!stepCoverReveal(reveal, now, ticker.deltaMS, this.viewerIsGm, this.reducedMotion)) {
        continue;
      }
      node.alpha = reveal.alpha;
      node.visible = reveal.alpha > 0;
    }
  };

  private drawCoverLayer(): void {
    if (this.destroyed) return;
    const k = this.overlayScale();
    this.coverGraphics.clear();
    const seen = new Set<number>();
    const now = performance.now();

    for (const cover of this.lastCovers) {
      seen.add(cover.id);
      let entry = this.coverNodes.get(cover.id);
      if (!entry) {
        const node = new Container();
        const graphics = new Graphics();
        const label = new Text({
          text: '',
          style: {
            fontFamily: 'system-ui, sans-serif',
            fontSize: 14,
            fill: 0xf2f4f8,
            stroke: { color: 0x000000, width: 3 },
          },
        });
        label.anchor.set(0.5, 0.5);
        node.addChild(graphics, label);
        const reveal = newCoverRevealState(this.viewerIsGm);
        // A cover that appears under a pointer already standing there (a GM
        // drawing it, a row from the server) is under the pointer.
        if (this.coversHovered.has(cover.id)) setCoverHovered(reveal, true, now);
        node.alpha = reveal.alpha;
        node.visible = reveal.alpha > 0;
        entry = { node, graphics, label, reveal };
        this.coverNodes.set(cover.id, entry);
        this.coverNodeLayer.addChild(node);
      }
      const { graphics, label } = entry;
      graphics.clear();
      const standing = coverStanding(cover);
      // A cover hidden from the players (21.10.2026) only ever reaches the GM,
      // and is drawn the way a hidden zone is: dashed and fainter.
      const hidden = cover.hidden;
      const edge = {
        color: standing ? COVER_STROKE_COLOR : COVER_WRECK_COLOR,
        width: (standing ? 3 : 2) * k,
        alpha: (standing ? 0.95 : 0.5) * (hidden ? 0.7 : 1),
      };
      graphics
        .rect(cover.x, cover.y, cover.width, cover.height)
        .fill({ color: COVER_FILL_COLOR, alpha: (standing ? 0.32 : 0.1) * (hidden ? 0.5 : 1) });
      if (hidden) {
        this.strokeDashedRect(graphics, cover, 14 * k, 9 * k, edge);
      } else {
        graphics.rect(cover.x, cover.y, cover.width, cover.height).stroke(edge);
      }

      if (standing && cover.hpMax > 0) {
        // The bar rides on the top edge rather than floating above it: at table
        // zoom anything detached from the rectangle reads as a separate object.
        const ratio = Math.max(0, Math.min(1, cover.hpCurrent / cover.hpMax));
        const height = 4 * k;
        graphics
          .rect(cover.x, cover.y, cover.width, height)
          .fill({ color: 0x000000, alpha: 0.45 })
          .rect(cover.x, cover.y, cover.width * ratio, height)
          .fill({ color: coverBarColor(ratio), alpha: 0.9 });
      }

      label.text =
        (standing ? `${cover.name} ${cover.hpCurrent}/${cover.hpMax}` : `${cover.name} (wrak)`) +
        (hidden ? ' (ukryta)' : '');
      label.scale.set(k);
      label.alpha = standing ? 0.95 : 0.5;
      label.position.set(cover.x + cover.width / 2, cover.y + cover.height / 2);
    }

    for (const [id, entry] of this.coverNodes) {
      if (seen.has(id)) continue;
      this.coverNodes.delete(id);
      entry.node.destroy(DESTROY_TREE);
    }

    // The rectangle under the pointer, while the GM is dragging one out.
    const pending = this.coverRectStart && this.coverRectEnd ? this.coverGestureRect() : null;
    if (pending) {
      this.coverGraphics
        .rect(pending.x, pending.y, pending.width, pending.height)
        .fill({ color: COVER_FILL_COLOR, alpha: 0.2 })
        .stroke({ color: COVER_STROKE_COLOR, width: 2 * k, alpha: 0.8 });
    }
  }

  /**
   * The smoke layer (stage 16h) — drawn for everybody, like the covers.
   *
   * A cloud has to read as „the ground here is worse" and not as „something is
   * standing here", so it is a soft grey square with a dashed edge and no bar,
   * no label box and no outline weight. It sits *under* the tokens: a figure in
   * smoke is still a figure, and burying it would cost the one thing the layer
   * exists to show — who is inside.
   */
  /** Auta na scenie pościgu (65b) i zajęte fotele (`sceneVehicleId` → numery). */
  setChaseVehicles(
    vehicles: SceneVehicleView[],
    occupied: Map<string, Set<number>>,
    showRoadBand: boolean,
  ): void {
    if (this.destroyed) return;
    this.chase.setVehicles(vehicles, occupied, showRoadBand);
  }

  /** Dopiski pod podpisami aut i przeszkód (72d2: prędkość, „16 m · za 2 tury”). */
  setChaseNotes(notes: { vehicles: Map<string, string>; obstacles: Map<string, string> }): void {
    if (this.destroyed) return;
    this.chase.setNotes(notes);
  }

  /** Duch auta z kokpitu kierowcy (72d2) albo `null`. */
  setChaseGhost(ghost: ChaseGhost | null): void {
    if (this.destroyed) return;
    this.chase.setGhost(ghost);
  }

  /**
   * Uchwyty pasa jezdni (kreator pościgu, 03.11): włącza je otwarta zakładka
   * „Pościg” w Edycji sceny albo krok „Droga” kreatora. Tylko MG.
   */
  setChaseBandEdit(on: boolean): void {
    if (this.destroyed) return;
    const next = on && this.viewerIsGm;
    if (this.chaseBandEdit === next) return;
    this.chaseBandEdit = next;
    if (!next && this.bandGrab) {
      this.bandGrab = null;
      this.viewport?.plugins.resume('drag');
    }
    this.chase.setBandEdit(next);
  }

  /** Krawędź pasa idzie za kursorem — przyciągnięta do linii siatki. */
  private dragBandEdge(edge: 'from' | 'to', point: ScenePoint): void {
    const scene = this.scene;
    const road = this.chase.bandRoad();
    if (!scene || !road) return;
    const horizontal = chaseIsHorizontal(scene.chase.direction);
    const cells = chaseRoadCells(scene.chase.direction, {
      width: scene.width,
      height: scene.height,
      gridSizePx: scene.grid.sizePx,
      gridOffsetX: scene.grid.offsetX,
      gridOffsetY: scene.grid.offsetY,
    });
    const next = chaseRoadWithEdge(
      road,
      edge,
      horizontal ? point.y : point.x,
      { sizePx: scene.grid.sizePx, offset: horizontal ? scene.grid.offsetY : scene.grid.offsetX },
      cells,
    );
    this.chase.setBandHover(edge);
    this.chase.previewBand(next);
  }

  /** Kursor „ciągnij w poprzek” nad krawędzią pasa. */
  private applyBandCursor(point: ScenePoint): void {
    if (!this.chaseBandEdit || this.mapToolArmed) {
      this.chase.setBandHover(null);
      return;
    }
    const edge = this.chase.bandHandleAt(point, this.handleTolerance() * 1.4);
    this.chase.setBandHover(edge);
    const canvas = this.app.canvas as HTMLCanvasElement | undefined;
    const scene = this.scene;
    if (!canvas || !scene) return;
    if (edge) {
      canvas.style.cursor = chaseIsHorizontal(scene.chase.direction) ? 'row-resize' : 'col-resize';
    } else if (canvas.style.cursor === 'row-resize' || canvas.style.cursor === 'col-resize') {
      this.applyMapCursor();
    }
  }

  /** Przeszkody na scenie pościgu (65e). */
  setChaseObstacles(obstacles: ChaseObstacleView[]): void {
    if (this.destroyed) return;
    this.chase.setObstacles(obstacles);
  }

  /** Przeszkoda pod punktem sceny (65e). */
  obstacleAt(x: number, y: number): ChaseObstacleView | null {
    return this.chase.pickObstacle({ x, y });
  }

  /** Auto pod punktem sceny (65b) — klik w auto rozstrzyga `MapArea`. */
  vehicleAt(x: number, y: number): SceneVehicleView | null {
    return this.chase.pick({ x, y });
  }

  setSmoke(smoke: SmokeView[]): void {
    if (this.destroyed) return;
    this.lastSmoke = smoke;
    this.drawSmokeLayer();
  }

  private drawSmokeLayer(): void {
    if (this.destroyed) return;
    const k = this.overlayScale();
    this.smokeGraphics.clear();
    const seen = new Set<number>();

    const scene = this.scene;
    for (const cloud of this.lastSmoke) {
      seen.add(cloud.id);
      const side = scene ? smokeSidePx(cloud, scene) : 0;
      if (side <= 0) continue;
      const x = cloud.x - side / 2;
      const y = cloud.y - side / 2;
      this.smokeGraphics
        .rect(x, y, side, side)
        .fill({ color: SMOKE_FILL_COLOR, alpha: 0.42 })
        .stroke({ color: SMOKE_STROKE_COLOR, width: 2 * k, alpha: 0.6 });

      let label = this.smokeLabels.get(cloud.id);
      if (!label) {
        label = new Text({
          text: '',
          style: {
            fontFamily: 'system-ui, sans-serif',
            fontSize: 14,
            fill: 0xe6e8ec,
            stroke: { color: 0x000000, width: 3 },
          },
        });
        label.anchor.set(0.5, 0.5);
        this.smokeLabels.set(cloud.id, label);
        this.smokeLayer.addChild(label);
      }
      // The penalty is the whole point of the square, so it is on the square.
      label.text = `${cloud.name} ${cloud.penalty}`;
      label.scale.set(k);
      label.alpha = 0.75;
      label.position.set(cloud.x, cloud.y);
    }

    for (const [id, label] of this.smokeLabels) {
      if (seen.has(id)) continue;
      this.smokeLabels.delete(id);
      label.destroy();
    }
  }

  /**
   * Arms or disarms the wall tool. Like every other map tool it takes the left
   * button off the viewport — a drag has to mean one thing at a time.
   */
  setWallTool(settings: WallSettings): void {
    const wasArmed = this.wall.armed;
    this.wall = settings;
    // Putting the tool away drops the chain being traced. Half a wall left
    // hanging while the next click means something else also leaves the map
    // un-draggable, because tracing pauses the drag plugin.
    if (wasArmed && !settings.armed) this.cancelWallChain();
    this.drawWallLayer();
    this.applyMapCursor();
  }

  /**
   * Drops the chain being traced without sending it (Esc, tool change).
   * Returns whether there was anything to drop, so Esc can cancel the chain
   * first and only put the tool away on a second press — one mis-click must
   * not cost a whole floor plan, and an Esc that only ever cancelled would
   * leave no way out of the tool.
   */
  cancelWallChain(): boolean {
    if (!this.wallPoints) return false;
    this.wallPoints = null;
    this.wallCursor = null;
    this.viewport?.plugins.resume('drag');
    this.drawWallLayer();
    return true;
  }

  /**
   * Closes the chain being traced and hands it over. Called on a double click,
   * on Enter, and on the click that lands back on the starting point — the
   * three ways a floor plan is normally finished.
   */
  finishWallChain(): void {
    const points = this.wallPoints;
    this.wallPoints = null;
    this.wallCursor = null;
    // Tracing paused the viewport's drag so a chain click could never also pan
    // the map; every exit from the gesture has to hand it back.
    this.viewport?.plugins.resume('drag');
    if (points && points.length >= 2) this.onWallChain?.(points.map((point) => ({ ...point })));
    this.drawWallLayer();
  }

  /** Where a drawn point actually lands: existing endpoints first, grid second. */
  private snapWall(point: ScenePoint): ScenePoint {
    const scene = this.scene;
    const gridSizePx =
      this.wall.snapGrid && scene && scene.gridMode === 'grid' ? scene.grid.sizePx : null;
    return snapWallPoint(point, this.lastWalls, { gridSizePx });
  }

  /**
   * The wall layer (GM only) plus the opening glyphs (also the players', for the
   * doors and windows they were given). Redrawn whole on every change — a scene
   * holds tens of segments, and a diff would buy nothing but a way to get out of
   * step.
   */
  setWalls(walls: WallView[], openings: WallView[]): void {
    if (this.destroyed) return;
    this.lastWalls = walls;
    this.lastOpenings = openings;
    this.drawWallLayer();
    this.refreshSceneSelectOutline('wall');
  }

  private drawWallLayer(): void {
    if (this.destroyed) return;
    const k = this.overlayScale();
    this.wallGraphics.clear();

    for (const wall of this.lastWalls) {
      const open = isOpening(wall) && wall.open;
      this.wallGraphics
        .moveTo(wall.x1, wall.y1)
        .lineTo(wall.x2, wall.y2)
        .stroke({
          color: wall.locked ? WALL_LOCKED_COLOR : WALL_COLORS[wall.kind],
          width: 4 * k,
          // Anything standing open lets sight through; drawing it paler is what
          // makes „what is blocking right now?" readable without clicking. A
          // *closed* window is drawn solid since stage 18d — it stops everyone
          // who is not standing at it — and stays cyan, so the kind is still
          // legible at a glance.
          alpha: open ? 0.35 : 0.85,
          cap: 'round',
        });
      // Endpoints are the thing that has to line up exactly — a two-pixel gap
      // between segments is a slit light pours through, and invisible at the
      // zoom a floor plan is traced at.
      for (const end of [
        { x: wall.x1, y: wall.y1 },
        { x: wall.x2, y: wall.y2 },
      ]) {
        this.wallGraphics.circle(end.x, end.y, 4 * k).fill({ color: 0xffffff, alpha: 0.5 });
      }
    }

    // The chain in progress, with the segment that follows the pointer.
    const chain = this.wallPoints;
    if (chain && chain.length > 0) {
      const preview = this.wallCursor ? [...chain, this.wallCursor] : chain;
      const first = preview[0]!;
      this.wallGraphics.moveTo(first.x, first.y);
      for (const point of preview.slice(1)) this.wallGraphics.lineTo(point.x, point.y);
      this.wallGraphics.stroke({
        color: WALL_COLORS[this.wall.kind],
        width: 4 * k,
        alpha: 0.6,
        cap: 'round',
      });
      for (const point of preview) {
        this.wallGraphics.circle(point.x, point.y, 5 * k).fill({ color: 0xffffff, alpha: 0.8 });
      }
    }

    this.syncOpeningGlyphs(k);
  }

  /**
   * Clickable handles for doors and windows — the only wall objects a player may
   * ever touch.
   *
   * The padlock badge (stage 18d) is driven by `locked` alone and needs no notion
   * of who is looking: the server scrubs that flag out of every player's opening
   * list, so a `true` here can only have arrived on the GM's own socket. The data
   * is the gate, which is one fewer thing to get wrong than a role check would be.
   *
   * Both the glyph and the badge are refreshed on every pass rather than only at
   * creation: the GM can retype a door into a window under the same row id, and a
   * cached 🚪 over a window would be the map lying about what is there.
   */
  private syncOpeningGlyphs(k: number): void {
    const seen = new Set<number>();
    for (const opening of this.lastOpenings) {
      seen.add(opening.id);
      let node = this.openingNodes.get(opening.id);
      if (!node) {
        node = new Container();
        const glyph = new Text({
          text: '🚪',
          style: { fontFamily: 'system-ui, sans-serif', fontSize: 30 },
        });
        glyph.anchor.set(0.5, 0.5);
        glyph.label = 'glyph';
        node.addChild(glyph);
        const bolt = new Text({
          text: '🔒',
          style: { fontFamily: 'system-ui, sans-serif', fontSize: 16 },
        });
        bolt.anchor.set(0.5, 0.5);
        // Off the corner rather than over it: the glyph still has to read as a
        // door or a pane, and the eye is meant to catch the lock second.
        bolt.position.set(15, -15);
        bolt.visible = false;
        bolt.label = 'bolt';
        node.addChild(bolt);
        node.eventMode = 'static';
        node.cursor = 'pointer';
        node.on('pointerdown', (event: FederatedPointerEvent) => {
          if (event.button !== 0) return;
          // Przy uzbrojonym narzędziu ścian klik należy do warstwy (27k):
          // pierwszy zaznacza segment, dwuklik otwiera jego kartę. Klamka
          // działa wtedy, gdy narzędzie jest odłożone — tak jak przy stole.
          if (this.wall.armed) return;
          event.stopPropagation();
          this.clickOpening(opening.id);
        });
        this.openingNodes.set(opening.id, node);
        this.wallLayer.addChild(node);
      }
      const centre = wallMidpoint(opening);
      node.position.set(centre.x, centre.y);
      node.scale.set(k);
      // Anything standing open is dimmed, so „what is blocking right now?" reads
      // from across the map without clicking — the same language the segments
      // themselves speak.
      node.alpha = opening.open ? 0.45 : 1;
      const glyph = node.getChildByLabel('glyph');
      if (glyph instanceof Text) glyph.text = OPENING_GLYPHS[opening.kind] ?? '🚪';
      const bolt = node.getChildByLabel('bolt');
      if (bolt) bolt.visible = opening.locked;
    }

    for (const [id, node] of this.openingNodes) {
      if (seen.has(id)) continue;
      this.openingNodes.delete(id);
      node.destroy(DESTROY_TREE);
    }
  }

  /**
   * Redraws the player's field of view (stages 18a, 18b).
   *
   * The same composite as the fog, for the same reason: a black sheet over the
   * scene with the visible polygons punched out of it by the `erase` blend
   * mode. `active` is the scene's visibility mode — with it off nothing is
   * drawn at all, while an *empty* polygon list with it on is a real answer:
   * a player with no token on the scene sees nothing.
   *
   * On a dark scene a third pass paints the unlit part back in from `mask`, so
   * what stays transparent is the intersection of „in view" and „lit". Doing it
   * as a paint-back rather than an intersection is what lets the polygons stay
   * crisp while the light keeps a soft edge — and it is the only arrangement
   * that works without the client ever holding a light's true outline.
   */
  setVision(polygons: ScenePoint[][], active: boolean, mask?: LightMask | null): void {
    if (this.destroyed) return;
    this.lastVisionPolygons = polygons;
    this.visionActive = active;
    if (mask !== undefined) this.lastLightMask = mask;
    this.redrawVision();
    this.refreshScannedPoints();
  }

  /** Map remains readable; the server uses these exact polygons for figures. */
  setFigureVision(polygons: ScenePoint[][] | null): void {
    if (this.destroyed) return;
    this.lastFigurePolygons = polygons;
    this.redrawFigureVision();
  }

  private redrawFigureVision(): void {
    const scene = this.scene;
    const polygons = this.lastFigurePolygons;
    this.figureSprite.visible = !!scene && polygons !== null;
    if (!scene || !polygons) return;
    const factor = Math.max(1, Math.max(scene.width, scene.height) / FOG_TEXTURE_MAX_PX);
    const width = Math.max(1, Math.ceil(scene.width / factor));
    const height = Math.max(1, Math.ceil(scene.height / factor));
    if (
      !this.figureTexture ||
      this.figureTexture.width !== width ||
      this.figureTexture.height !== height
    ) {
      this.figureTexture?.destroy(true);
      this.figureTexture = RenderTexture.create({ width, height, antialias: true });
      this.figureSprite.texture = this.figureTexture;
    }
    this.figureScratch.scale.set(1 / factor);
    this.figureCover.clear();
    if (this.visionActive) {
      for (const polygon of this.lastVisionPolygons) {
        if (polygon.length >= 3) this.figureCover.poly(polygon).fill(0x000000);
      }
      for (const shape of this.visionOverrides) {
        if (shape.mode === 'reveal') drawFogShape(this.figureCover, shape);
      }
    } else this.figureCover.rect(0, 0, scene.width, scene.height).fill(0x000000);
    this.figureCutout.clear();
    this.figureCutout.blendMode = 'erase';
    for (const polygon of polygons) {
      if (polygon.length >= 3) this.figureCutout.poly(polygon).fill(0x000000);
    }
    this.app.renderer.render({
      container: this.figureScratch,
      target: this.figureTexture,
      clear: true,
    });
    this.figureSprite.alpha = DIM_COVER_ALPHA;
    this.figureSprite.position.set(0, 0);
    this.figureSprite.setSize(scene.width, scene.height);
  }

  /**
   * The party's memory of this map (stage 18c). Null is „this scene forgets",
   * which is not the same as an empty mask — a scene that remembers, walked by
   * nobody yet — but they compose identically, so nothing here has to care.
   */
  setExploration(mask: ExplorationMask | null): void {
    if (this.destroyed) return;
    this.lastExploration = mask;
    this.redrawVision();
  }

  /**
   * The GM's overrides for this scene (stage 18c). They arrive on the fog
   * events, because they are painted with the fog brush, but on a dynamic scene
   * they belong to *this* sheet — the fog layer is not drawn there at all.
   */
  setVisionOverrides(overrides: FogShapeView[]): void {
    if (this.destroyed) return;
    this.visionOverrides = overrides;
    this.redrawVision();
    this.refreshScannedPoints();
  }

  /** Composites the cover a player sees: walls, light, memory, GM overrides. */
  private redrawVision(): void {
    this.redrawFigureVision();
    const scene = this.scene;
    const polygons = this.lastVisionPolygons;

    if (!scene || !this.visionActive) {
      this.visionSprite.visible = false;
      this.unlitSprite.visible = false;
      this.exploredSprite.visible = false;
      return;
    }

    const factor = Math.max(1, Math.max(scene.width, scene.height) / FOG_TEXTURE_MAX_PX);
    const width = Math.max(1, Math.ceil(scene.width / factor));
    const height = Math.max(1, Math.ceil(scene.height / factor));
    if (
      !this.visionTexture ||
      this.visionTexture.width !== width ||
      this.visionTexture.height !== height
    ) {
      this.visionTexture?.destroy(true);
      this.visionTexture = RenderTexture.create({ width, height, antialias: true });
      this.visionSprite.texture = this.visionTexture;
    }
    this.visionScratch.scale.set(1 / factor);

    this.visionCover
      .clear()
      .rect(0, 0, scene.width, scene.height)
      .fill({ color: 0x000000, alpha: 1 });
    this.visionCutout.clear();
    this.visionCutout.blendMode = 'erase';
    for (const polygon of polygons) {
      if (polygon.length < 3) continue;
      this.visionCutout.poly(polygon.map((point) => ({ x: point.x, y: point.y })));
      this.visionCutout.fill({ color: 0x000000, alpha: 1 });
    }
    this.updateUnlitSheet(this.lastLightMask);
    this.updateExploredSheet(this.lastExploration);
    this.drawVisionOverrides();

    this.app.renderer.render({
      container: this.visionScratch,
      target: this.visionTexture,
      clear: true,
    });
    this.visionSprite.visible = true;
    this.visionSprite.position.set(0, 0);
    this.visionSprite.setSize(scene.width, scene.height);
  }

  /**
   * Rebuilds the „unlit" sheet from a light mask.
   *
   * The mask is one byte per cell, so it lands first on a canvas of exactly that
   * size — and then goes through a supersampled blur (stage 18c). Bilinear
   * upscaling alone leaves the two boundaries between the three levels visible
   * as concentric rings around every lamp; blurring them turns the pair of steps
   * into a single ramp, which is what light actually does. The wire format is
   * untouched: this is a rendering decision, made where the pixels are.
   *
   * Both canvases and the texture are reused between pushes: at ten masks a
   * second during a drag, allocating them each time would be pure churn.
   */
  private updateUnlitSheet(mask: LightMask | null): void {
    if (!mask || mask.cols <= 0 || mask.rows <= 0) {
      this.unlitSprite.visible = false;
      this.unlitNightCells = 0;
      return;
    }
    const width = mask.cols * UNLIT_SUPERSAMPLE;
    const height = mask.rows * UNLIT_SUPERSAMPLE;
    let canvas = this.unlitCanvas;
    if (!canvas || canvas.width !== width || canvas.height !== height) {
      canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      this.unlitCanvas = canvas;
      this.unlitTexture?.destroy(true);
      this.unlitTexture = Texture.from(canvas);
      this.unlitSprite.texture = this.unlitTexture;
    }
    const context = canvas.getContext('2d');
    if (!context) {
      this.unlitSprite.visible = false;
      return;
    }
    let cells = this.unlitCellCanvas;
    if (!cells || cells.width !== mask.cols || cells.height !== mask.rows) {
      cells = document.createElement('canvas');
      cells.width = mask.cols;
      cells.height = mask.rows;
      this.unlitCellCanvas = cells;
    }
    const cellContext = cells.getContext('2d');
    if (!cellContext) {
      this.unlitSprite.visible = false;
      return;
    }
    const levels = decodeLevelRuns(mask.runs, mask.cols * mask.rows);
    // Etap 75: kratki „tylko z noktowizji” (półmrok, którego bez cyberoka by nie było).
    const night = mask.night ? decodeLevelRuns(mask.night, levels.length) : null;
    const image = cellContext.createImageData(mask.cols, mask.rows);
    this.unlitNightCells = 0;
    for (let i = 0; i < levels.length; i++) {
      const level = levels[i]!;
      // Black throughout (the RGB bytes stay zero); only the opacity differs,
      // which is what makes this a cover rather than a picture. Noktowizja
      // jest jedynym wyjątkiem: jej kratki barwi chłodna zieleń.
      image.data[i * 4 + 3] =
        level === LIGHT_BRIGHT ? 0 : level === LIGHT_DIM ? Math.round(DIM_COVER_ALPHA * 255) : 255;
      if (night?.[i] === 1) {
        this.unlitNightCells++;
        image.data[i * 4] = NIGHT_CELL_RGB[0];
        image.data[i * 4 + 1] = NIGHT_CELL_RGB[1];
        image.data[i * 4 + 2] = NIGHT_CELL_RGB[2];
      }
    }
    cellContext.putImageData(image, 0, 0);

    // Blown up and blurred, so the three levels become one ramp. The blur pulls
    // transparency in from outside the canvas at its border, which is harmless:
    // the outer ring of cells lies outside the viewer's polygon, where the cover
    // underneath was never erased and is opaque on its own.
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.filter = `blur(${UNLIT_BLUR_PX}px)`;
    context.drawImage(cells, 0, 0, canvas.width, canvas.height);
    context.filter = 'none';
    this.unlitTexture?.source.update();
    this.unlitSprite.visible = true;
    this.unlitSprite.position.set(mask.x, mask.y);
    this.unlitSprite.setSize(mask.cols * mask.cell, mask.rows * mask.cell);
  }

  /**
   * Rebuilds the „already explored" sheet (stage 18c).
   *
   * A partial erase rather than a hole: `EXPLORED_ERASE_ALPHA` is chosen so a
   * fully covered cell lands exactly on `DIM_COVER_ALPHA`, the same grey the
   * light mask uses for „made out, not seen clearly". Memory and dim light
   * reading the same is the point — both mean „you know the shape of this".
   */
  private updateExploredSheet(mask: ExplorationMask | null): void {
    if (!mask || mask.cols <= 0 || mask.rows <= 0) {
      this.exploredSprite.visible = false;
      return;
    }
    let canvas = this.exploredCanvas;
    if (!canvas || canvas.width !== mask.cols || canvas.height !== mask.rows) {
      canvas = document.createElement('canvas');
      canvas.width = mask.cols;
      canvas.height = mask.rows;
      this.exploredCanvas = canvas;
      this.exploredTexture?.destroy(true);
      this.exploredTexture = Texture.from(canvas);
      this.exploredSprite.texture = this.exploredTexture;
    }
    const context = canvas.getContext('2d');
    if (!context) {
      this.exploredSprite.visible = false;
      return;
    }
    const cells = decodeFlagRuns(mask.runs, mask.cols * mask.rows);
    const image = context.createImageData(mask.cols, mask.rows);
    const strength = Math.round(EXPLORED_ERASE_ALPHA * 255);
    for (let i = 0; i < cells.length; i++) image.data[i * 4 + 3] = cells[i] ? strength : 0;
    context.putImageData(image, 0, 0);
    this.exploredTexture?.source.update();
    this.exploredSprite.visible = true;
    this.exploredSprite.position.set(0, 0);
    this.exploredSprite.setSize(mask.cols * mask.cell, mask.rows * mask.cell);
  }

  /**
   * Draws the GM's overrides into the cover (stage 18c), in paint order.
   *
   * Last word on the sheet, matching what the server already decided about the
   * tokens: `hide` is an opaque draw that no amount of light undoes, `reveal` an
   * erase that no wall undoes. Same two blend modes the fog uses, for the same
   * reason — and the same rule that the newest shape covering a point wins.
   */
  private drawVisionOverrides(): void {
    const shapes = this.visionOverrides;
    let pass = 0;
    for (let i = 0; i < shapes.length;) {
      const mode = shapes[i]!.mode;
      const graphics = this.overridePass(pass++);
      graphics.blendMode = mode === 'reveal' ? 'erase' : 'normal';
      while (i < shapes.length && shapes[i]!.mode === mode) {
        drawFogShape(graphics, shapes[i]!);
        i++;
      }
    }
    for (let i = pass; i < this.overridePasses.length; i++) this.overridePasses[i]!.clear();
  }

  /** Lazily grows the override blend passes and hands back a cleared one. */
  private overridePass(index: number): Graphics {
    let graphics = this.overridePasses[index];
    if (!graphics) {
      graphics = new Graphics();
      this.overridePasses[index] = graphics;
      this.visionScratch.addChild(graphics);
    }
    graphics.clear();
    return graphics;
  }

  /**
   * The coloured glow of the lamps this viewer can see (stage 18b).
   *
   * Additive concentric rings rather than a gradient fill: predictable on every
   * driver, and at table zoom nobody can tell. This layer is decoration — what
   * decides visibility is the mask above and the server's own filtering — so it
   * is free to be approximate.
   */
  setGlows(glows: RenderGlow[]): void {
    if (this.destroyed) return;
    this.lastGlows = glows;
    this.hasFlicker = glows.some((glow) => glow.flicker);
    while (this.glowNodes.length < glows.length) {
      const node = new Graphics();
      node.blendMode = 'add';
      this.glowNodes.push(node);
      this.lightLayer.addChild(node);
    }
    for (let i = 0; i < this.glowNodes.length; i++) {
      const node = this.glowNodes[i]!;
      const glow = glows[i];
      node.clear();
      const clip = this.glowMask(i);
      clip.clear();
      node.mask = null;
      if (!glow) {
        node.visible = false;
        continue;
      }
      node.visible = true;
      node.alpha = 1;
      const color = parseInt(glow.color.slice(1), 16);
      const outer = Math.max(glow.dimPx, glow.brightPx);
      if (outer <= 0) {
        node.visible = false;
        continue;
      }
      for (let ring = GLOW_RING_COUNT; ring >= 1; ring--) {
        const radius = (outer * ring) / GLOW_RING_COUNT;
        // Each ring adds the same amount, so the centre — covered by all of
        // them — ends up brightest without any per-pixel maths.
        node.circle(glow.x, glow.y, radius).fill({
          color,
          alpha: GLOW_ALPHA / GLOW_RING_COUNT,
        });
      }
      // A lamp shut inside a room must not pour colour through its walls. The
      // clip is the light's own raycast, and only the GM ever has one: a player
      // is handed no wall geometry, and for them the darkness cover above this
      // layer does the same job.
      if (glow.clip && glow.clip.length >= 3) {
        clip.poly(glow.clip.map((point: ScenePoint) => ({ x: point.x, y: point.y })));
        clip.fill({ color: 0xffffff, alpha: 1 });
        node.mask = clip;
      }
    }
  }

  /** Lazily grows the glow clip pool and hands back the one for this glow. */
  private glowMask(index: number): Graphics {
    let graphics = this.glowMasks[index];
    if (!graphics) {
      graphics = new Graphics();
      this.glowMasks[index] = graphics;
      this.lightLayer.addChild(graphics);
    }
    return graphics;
  }

  /**
   * Flickering lamps, animated here rather than in the data: a candle mrugające
   * over the network would be an event per frame, and the alpha of a decorative
   * layer is exactly the kind of thing a client may decide for itself.
   */
  /**
   * Ages every live map effect (stage 27i).
   *
   * Driven by the Pixi ticker rather than by `setTimeout`, so a burst and the
   * figures it is aimed at move on the same clock. A scene with nothing going
   * off costs one comparison per frame — the bargain `tickFlicker` struck.
   */
  private readonly tickFx = (): void => {
    if (this.destroyed || !this.fx.busy) return;
    this.fx.setOverlayScale(this.overlayScale());
    this.fx.tick(this.app.ticker.deltaMS);
  };

  /**
   * Plays a batch the server sent. Nothing is validated here: what arrives has
   * already been trimmed to what this viewer may see (`trimMapFxForViewer`).
   */
  playFx(effects: readonly MapFxEffect[]): void {
    if (this.destroyed) return;
    this.fx.setOverlayScale(this.overlayScale());
    this.fx.play(effects);
  }

  /**
   * Figures caught mid-flinch, by the point the hit named (17.10). Found once
   * and remembered, so a figure that walks off during its shudder still gets
   * put back straight instead of staying a few pixels askew.
   */
  private readonly flinching = new Map<string, TokenNode>();

  /**
   * `MapFxLayer.shake`: the hit carries a point, not a token id (a hidden
   * figure's id must not reach a player), so the figure is the one centred
   * there. `pivot`, not `position` — the march and the sync own the position,
   * and a shudder written into it would fight them.
   */
  private readonly shakeFigure = (at: ScenePoint, dx: number, dy: number): void => {
    const key = `${at.x}:${at.y}`;
    let node = this.flinching.get(key);
    if (!node || node.destroyed) {
      node = undefined;
      for (const candidate of this.tokenNodes.values()) {
        const half = candidate.side / 2;
        if (Math.abs(candidate.x + half - at.x) < 1 && Math.abs(candidate.y + half - at.y) < 1) {
          node = candidate;
          break;
        }
      }
      if (!node) return;
      this.flinching.set(key, node);
    }
    node.pivot.set(-dx, -dy);
    if (dx === 0 && dy === 0) this.flinching.delete(key);
  };

  private readonly tickFlicker = (): void => {
    // A scene with no flickering lamp costs one comparison per frame.
    if (this.destroyed || !this.hasFlicker) return;
    this.flickerPhase += 0.12;
    for (let i = 0; i < this.lastGlows.length; i++) {
      const glow = this.lastGlows[i]!;
      const node = this.glowNodes[i];
      if (!node || !glow.flicker) continue;
      // Two out-of-phase sines: irregular enough to read as a flame, cheap
      // enough to be free, and never fully dark.
      const wobble =
        Math.sin(this.flickerPhase + i) * 0.6 + Math.sin(this.flickerPhase * 2.7 + i * 1.7) * 0.4;
      node.alpha = 1 - FLICKER_DEPTH * (0.5 - wobble / 2);
    }
  };

  /**
   * Arms or disarms the light tool. Like every other map tool it takes the left
   * button off the viewport — a click has to mean one thing at a time.
   */
  setLightTool(settings: LightSettings): void {
    this.light = settings;
    this.applyMapCursor();
  }

  /**
   * Draws the GM's lamp markers (stage 18b). Players never receive a lamp row,
   * so for them this stays empty and the glow layer is all they see.
   *
   * Each marker carries its outer radius as a dashed-looking ring, because the
   * question a GM asks while dressing a scene is „how far does this reach?" and
   * the glow alone does not answer it once several lamps overlap.
   */
  setLights(lights: LightMarker[]): void {
    if (this.destroyed) return;
    this.lastLights = lights;
    const k = this.overlayScale();
    const seen = new Set<number>();

    for (const light of lights) {
      seen.add(light.id);
      let node = this.lightNodes.get(light.id);
      let ring: Graphics;
      if (!node) {
        node = new Container();
        ring = new Graphics();
        node.addChild(ring);
        const glyph = new Text({
          text: '💡',
          style: { fontFamily: 'system-ui, sans-serif', fontSize: 20 },
        });
        glyph.anchor.set(0.5, 0.5);
        node.addChild(glyph);
        node.eventMode = 'static';
        node.cursor = 'pointer';
        node.on('pointerdown', (event: FederatedPointerEvent) => {
          if (event.button !== 0) return;
          // While a light tool is armed the click belongs to the tool: the
          // eraser has to reach the lamp under the glyph, and „place" retunes it.
          if (this.light.armed) return;
          event.stopPropagation();
          this.onLightToggle?.(light.id);
        });
        this.lightNodes.set(light.id, node);
        this.lightMarkerLayer.addChild(node);
      } else {
        ring = node.children[0] as Graphics;
      }
      node.position.set(light.x, light.y);
      // The glyph is screen-sized (it is a handle), the ring is world-sized (it
      // is a distance) — so only the glyph rescales with the zoom.
      const glyph = node.children[1];
      if (glyph) glyph.scale.set(k);
      ring
        .clear()
        .circle(0, 0, light.radiusPx)
        .stroke({
          color: parseInt(light.color.slice(1), 16),
          width: 2 * k,
          alpha: light.enabled ? 0.7 : 0.25,
        });
      // A switched-off lamp is dimmed, so its state reads from across the map.
      node.alpha = light.enabled ? 1 : 0.4;
    }

    for (const [id, node] of this.lightNodes) {
      if (seen.has(id)) continue;
      this.lightNodes.delete(id);
      node.destroy(DESTROY_TREE);
    }
    this.refreshSceneSelectOutline('light');
  }

  /**
   * Arms or disarms the access point tool (stage 26b) — GM only, like the lamps.
   */
  setAccessPointTool(settings: AccessPointSettings): void {
    this.netPoint = settings;
    this.applyMapCursor();
  }

  /**
   * Draws the net sockets (stage 26b).
   *
   * Everybody gets this layer, unlike the lamp markers: what a player may know
   * about is decided on the server, and a socket that reached the client is one
   * they have found. Three states read at a glance — wired, dead (no
   * Architecture behind it) and hidden (GM's own preview of what is still to be
   * discovered).
   *
   * The 6 m ring is the point of the marker: „musisz być w promieniu 6 metrów"
   * is a question about standing in the right place, and a glyph alone does not
   * answer it.
   */
  setAccessPoints(points: AccessPointMarker[]): void {
    if (this.destroyed) return;
    this.lastAccessPoints = points;
    const k = this.overlayScale();
    const seen = new Set<number>();
    const scene = this.scene;
    const radiusPx = scene
      ? (NET_ACCESS_RANGE_M * scene.grid.sizePx) / (scene.metersPerSquare || 2)
      : 0;

    for (const point of points) {
      seen.add(point.id);
      let node = this.netPointNodes.get(point.id);
      let ring: Graphics;
      if (!node) {
        node = new Container();
        ring = new Graphics();
        node.addChild(ring);
        node.addChild(netPointGlyph());
        node.addChild(netPointLabel(point.name));
        node.eventMode = 'static';
        node.cursor = 'pointer';
        node.on('pointerdown', (event: FederatedPointerEvent) => {
          if (event.button !== 0) return;
          // While the tool is armed the click belongs to the tool — the eraser
          // has to be able to reach the socket under its own glyph.
          if (this.netPoint.armed) return;
          event.stopPropagation();
          this.onAccessPointOpen?.(point.id);
        });
        // Only the glyph is a handle. Without this the container's hit area
        // would be the union of its children — the 6 m ring and the label —
        // and a figure standing on the socket could no longer be clicked,
        // dragged or right-clicked, because the marker sits above the tokens.
        node.hitArea = new Circle(0, 0, 1);
        this.netPointNodes.set(point.id, node);
        this.netPointLayer.addChild(node);
      } else {
        ring = node.children[0] as Graphics;
      }
      node.position.set(point.x, point.y);
      const glyph = node.children[1] as Sprite | undefined;
      // `setSize` zapisuje się w skali sprite'a, więc mnożenie przez `k` musi iść
      // przez rozmiar, a nie przez `scale` — inaczej pierwsze przełączenie zoomu
      // składa ikonę do zera.
      if (glyph) glyph.setSize(NET_POINT_GLYPH_PX * k, NET_POINT_GLYPH_PX * k);
      // The handle is the glyph, so its reach follows the glyph's screen size.
      (node.hitArea as Circle).radius = 13 * k;
      const label = node.children[2] as Text | undefined;
      if (label) {
        label.text = point.name;
        label.scale.set(k);
        label.position.set(0, 14 * k);
      }
      ring
        .clear()
        .circle(0, 0, radiusPx)
        .stroke({ color: 0x35e0ff, width: 2 * k, alpha: 0.6 });
      // A socket the players cannot see yet is the GM's own preview.
      node.alpha = point.hidden ? 0.45 : 1;
    }

    for (const [id, node] of this.netPointNodes) {
      if (seen.has(id)) continue;
      this.netPointNodes.delete(id);
      node.destroy(DESTROY_TREE);
    }
    this.drawScannedPoints(points, k);
    this.refreshSceneSelectOutline('netpoint');
  }

  /**
   * Przygaszony znacznik nad zasłoną dla gniazda, które znalazł Skaner (12.12,
   * decyzja MG). Skaner podaje położenie (s. 199), więc gracz widzi gdzie, ale
   * nie co je otacza. Klik przechodzi do zwykłego węzła pod zasłoną. Gdy gracz
   * widzi miejsce na własne oczy, zostaje sam zwykły znacznik.
   */
  private drawScannedPoints(points: readonly AccessPointMarker[], k: number): void {
    const seen = new Set<number>();
    for (const point of points) {
      if (!point.scanned || point.hidden) continue;
      seen.add(point.id);
      let node = this.scannedNodes.get(point.id);
      if (!node) {
        node = new Container();
        node.alpha = SCANNED_POINT_ALPHA;
        node.addChild(netPointGlyph(), netPointLabel(point.name));
        this.scannedNodes.set(point.id, node);
        this.scannedLayer.addChild(node);
      }
      node.position.set(point.x, point.y);
      const glyph = node.children[0] as Sprite;
      glyph.setSize(NET_POINT_GLYPH_PX * k, NET_POINT_GLYPH_PX * k);
      const label = node.children[1] as Text;
      label.text = point.name;
      label.scale.set(k);
      label.position.set(0, 14 * k);
    }
    for (const [id, node] of this.scannedNodes) {
      if (seen.has(id)) continue;
      this.scannedNodes.delete(id);
      node.destroy(DESTROY_TREE);
    }
    this.refreshScannedPoints();
  }

  /** Znacznik Skanera świeci tylko tam, gdzie gracz ma teraz zasłonę. */
  private refreshScannedPoints(): void {
    for (const node of this.scannedNodes.values()) {
      node.visible =
        !this.viewerIsGm &&
        isPointCovered(node.position, {
          fog: this.lastFog,
          vision: {
            active: this.visionActive,
            polygons: this.lastVisionPolygons,
            mask: this.lastLightMask,
            overrides: this.visionOverrides,
          },
        });
    }
  }

  /** Draws the GM's note pins. Players never receive notes, so this stays empty. */
  setNotes(notes: MapNoteView[]): void {
    if (this.destroyed) return;
    this.lastNotes = notes;
    const k = this.overlayScale();
    const seen = new Set<string>();

    for (const note of notes) {
      seen.add(note.id);
      let node = this.noteNodes.get(note.id);
      if (!node) {
        node = new Container();
        const glyph = new Text({
          text: note.icon,
          style: { fontFamily: 'system-ui, sans-serif', fontSize: 28 },
        });
        glyph.anchor.set(0.5, 1);
        node.addChild(glyph);
        node.eventMode = 'static';
        node.cursor = 'pointer';
        node.on('pointerdown', (event: FederatedPointerEvent) => {
          if (event.button !== 0) return;
          // Przy uzbrojonym narzędziu notatek klik należy do warstwy (27k):
          // pierwszy zaznacza pinezkę, dwuklik otwiera jej kartę. Bez wypuszcz-
          // enia zdarzenia dalej `pointerdown` na widoku nigdy by go nie
          // zobaczył — dokładnie ta sama umowa, którą mają gniazda i lampy.
          if (this.notePlacing) return;
          event.stopPropagation();
          this.onNoteActivate?.(note.id);
        });
        this.noteNodes.set(note.id, node);
        this.noteLayer.addChild(node);
      }
      const glyph = node.children[0] as Text;
      if (glyph.text !== note.icon) glyph.text = note.icon;
      node.position.set(note.x, note.y);
      node.scale.set(k);
    }

    for (const [id, node] of this.noteNodes) {
      if (seen.has(id)) continue;
      this.noteNodes.delete(id);
      node.destroy(DESTROY_TREE);
    }
    this.refreshSceneSelectOutline('note');
  }

  /**
   * Znacznik miejsca startu drużyny (11.09) — chorągiewka tam, gdzie MG
   * postawił punkt, z kropką na samym punkcie.
   *
   * Rysuje go **wyłącznie MG**: gracz punkt zna (jego kamera z niego korzysta),
   * ale chorągiewka na mapie byłaby rekwizytem, którego przy stole nie ma.
   * Jak pinezka notatki jest skalowany do ekranu, nie do świata, i nie łapie
   * kliknięć — przestawia się go tym samym narzędziem, którym się go stawia.
   */
  setSpawn(point: ScenePoint | null): void {
    if (this.destroyed) return;
    this.lastSpawn = point;
    if (!point) {
      this.spawnNode?.destroy(DESTROY_TREE);
      this.spawnNode = null;
      return;
    }
    if (!this.spawnNode) {
      const node = new Container();
      const dot = new Graphics();
      dot.circle(0, 0, 4).fill({ color: 0xfacc15, alpha: 0.95 });
      dot.circle(0, 0, 4).stroke({ color: 0x0b1220, width: 1.5, alpha: 0.9 });
      const glyph = new Text({
        text: '🚩',
        style: { fontFamily: 'system-ui, sans-serif', fontSize: 24 },
      });
      // Drzewce chorągiewki stoi w punkcie, a płótno powiewa w prawo i w górę.
      glyph.anchor.set(0.15, 1);
      node.addChild(dot);
      node.addChild(glyph);
      node.eventMode = 'none';
      this.spawnNode = node;
      this.noteLayer.addChild(node);
    }
    this.spawnNode.position.set(point.x, point.y);
    this.spawnNode.scale.set(this.overlayScale());
  }

  /** Re-renders the overlays at the current zoom (labels are screen-sized). */
  private refreshOverlays(): void {
    if (this.destroyed) return;
    // Obwódka kontrastowej siatki ma grubość w pikselach ekranu (12.09).
    if (this.gridContrast && this.scene) this.drawGrid(this.scene);
    this.setRulers(this.lastRulers);
    this.drawMoveOverlay();
    this.drawSelectionRing();
    this.drawGroupRings();
    this.drawAimReticle();
    this.drawWalkPreview();
    this.drawJumpTargets();
    this.drawReach();
    this.drawTrail();
    this.setRangeRings(this.lastRingCentre, this.lastRings);
    this.setNotes(this.lastNotes);
    this.setSpawn(this.lastSpawn);
    // Wall handles, door glyphs and lamp handles are screen-sized, like the note
    // pins: at a typical 0.18x map zoom a world-scaled handle is a few pixels.
    this.drawWallLayer();
    // The cover label and its body-point bar are screen-sized for the same
    // reason: the rectangle is world geometry, the reading on it is not.
    this.drawCoverLayer();
    // A cloud's label is screen-sized for the same reason a cover's is: the
    // square is world geometry, the „−4" written on it is not.
    this.drawSmokeLayer();
    this.setLights(this.lastLights);
    // Net sockets carry a screen-sized glyph and a screen-sized label too, and
    // their hit area is measured in the same units — so they have to be redrawn
    // with the rest of the handles rather than only when the list changes.
    this.setAccessPoints(this.lastAccessPoints);
  }

  /**
   * A selection and a march belong to one scene. Both are dropped without a
   * final frame: the tokens they refer to are about to be destroyed, and the
   * server's own positions are the ones that survive a scene switch.
   */
  private clearWalkState(): void {
    this.finishMarch(null, false);
    this.clearAim();
    this.walkWaypoints = [];
    this.walkTarget = null;
    this.walkHover = null;
    this.walkGraphics.clear();
    this.routePrints.hide();
    this.trailPrints.hide();
    this.selectGraphics.clear();
    this.aimGraphics.clear();
    this.reach = null;
    this.reachGraphics.clear();
    this.trail = null;
    this.trailGraphics.clear();
    this.fadingPrints.hide();
    this.rotating = null;
    this.setWalkCursor('');
    this.setSelection(null, 'scene');
  }

  private clearTokens(): void {
    if (this.drag) this.endDrag(false);
    if (this.cloneDrag) this.onCloneEnd();
    this.clearWalkState();
    for (const node of this.tokenNodes.values()) node.destroy(DESTROY_TREE);
    this.tokenNodes.clear();
    this.movableTokens.clear();
    this.tokenLayer.removeChildren();
    this.operatedLayer.removeChildren();
    this.heldFacings.clear();
    // Zaznaczenie grupowe i pingi należą do sceny, którą właśnie zdjęto: obwódki
    // wskazywałyby figury, których nie ma, a ping — miejsce na innej mapie.
    this.groupTokenIds = [];
    this.groupDrag = null;
    this.marquee = null;
    this.drawGroupRings();
    this.clearPings();
  }

  /** Zdejmuje wszystkie kółka pingów — zmiana sceny, zamknięcie mapy. */
  private clearPings(): void {
    for (const ping of this.pings) ping.node.destroy(DESTROY_TREE);
    this.pings.length = 0;
  }

  private snapScene(): TokenSnapScene | null {
    const scene = this.scene;
    if (!scene) return null;
    return {
      width: scene.width,
      height: scene.height,
      gridMode: scene.gridMode,
      grid: {
        sizePx: scene.grid.sizePx,
        offsetX: scene.grid.offsetX,
        offsetY: scene.grid.offsetY,
      },
    };
  }

  private wireInteraction(node: TokenNode): void {
    // Pixi has no dblclick: count two quick clicks on the same token.
    let lastClickAt = 0;
    // Kursor zszedł z figury (także z płótna) — `T` nie ma już kogo wskazać.
    node.on('pointerout', () => {
      if (this.hoveredTokenId === node.tokenId) this.hoveredTokenId = null;
    });
    node.on('pointerdown', (event: FederatedPointerEvent) => {
      if (event.button === 2) {
        const rect = this.app.canvas.getBoundingClientRect();
        this.onTokenMenu?.(node.tokenId, rect.left + event.global.x, rect.top + event.global.y);
        return;
      }
      if (event.button !== 0) return;
      this.tokenActivateSpent = false;
      // A token under the crosshair is a target, not something to pick up —
      // whether the crosshair came from a sheet (16b) or from the weapon in the
      // action bar (16f). The caller decides which of the two is firing.
      // MG w walce (etap 50b) celuje dopiero puszczeniem w miejscu: figurę,
      // której nie prowadzi, dalej może przeciągnąć (`endDrag`).
      if (
        this.aimTargetFor(node, event.altKey === true) &&
        !this.aimsOnRelease(node, event.altKey === true)
      ) {
        event.stopPropagation();
        this.emitTokenTarget(node, event.altKey === true, event.global.x, event.global.y);
        return;
      }
      // A map tool owns the left button while it is armed. Without this a
      // click that was meant to paint fog or draw a line would *also* grab the
      // token underneath and drag it — the two gestures ran at once, because
      // Pixi bubbles the token's event up to the viewport as well.
      if (this.mapToolArmed) return;
      // `Shift`+klik w figurę: dokłada ją do zaznaczenia albo odejmuje (etap 35).
      // Przed chwytem, bo `Shift` z przeciągnięciem po pustym tle jest ramką —
      // ta sama litera klawisza znaczy w obu miejscach „to samo, i jeszcze to".
      // `stopPropagation`, żeby ten sam gest nie zaczął jednocześnie ramki na
      // widoku pod spodem.
      if (event.shiftKey === true && this.movableTokens.get(node.tokenId) !== false) {
        event.stopPropagation();
        this.onGroupToggle?.(node.tokenId);
        return;
      }
      // Alt+przeciągnięcie: kopia figury tam, gdzie ją upuszczono (etap 35).
      // Dochodzi tu wyłącznie wtedy, gdy `aimTargetFor` wyżej nie uznał figury
      // za cel — a uznaje ją tylko przy uzbrojonej broni. Bez broni w ręku `Alt`
      // na figurze był wolny.
      if (event.altKey === true && this.viewerIsGm && this.viewport) {
        const world = this.viewport.toWorld(event.global.x, event.global.y);
        event.stopPropagation();
        this.cloneDrag = {
          node,
          grabDx: world.x - node.x,
          grabDy: world.y - node.y,
          startGlobalX: event.global.x,
          startGlobalY: event.global.y,
          moved: false,
          at: { x: node.x, y: node.y },
        };
        this.viewport.plugins.pause('drag');
        this.app.stage.eventMode = 'static';
        this.app.stage.on('pointermove', this.onCloneMove);
        this.app.stage.on('pointerup', this.onCloneEnd);
        this.app.stage.on('pointerupoutside', this.onCloneEnd);
        return;
      }
      // The rotation knob (stage 27j) sits outside its figure's ring, which
      // means it regularly lands *on top of another figure* — two people
      // standing in adjacent squares is the normal case, not the odd one. Pixi
      // hands the event to the deepest target first, so without this the knob
      // would be unusable exactly when the map is crowded: the click would pick
      // up the neighbour instead of turning the selection.
      if (this.viewport) {
        const world = this.viewport.toWorld(event.global.x, event.global.y);
        if (this.grabFacingKnob(world, event.global, node)) {
          event.stopPropagation();
          return;
        }
      }
      const now = performance.now();
      if (now - lastClickAt < DOUBLE_CLICK_MS) {
        lastClickAt = 0;
        this.tokenActivateSpent = true;
        this.onTokenActivate?.(node.tokenId);
        return;
      }
      lastClickAt = now;
      // Clicking anything while a figure is walking stops it where it stands
      // (stage 16e) — a hand on the map outranks a plan, always.
      if (this.march) {
        this.finishMarch('Marsz przerwany.');
        return;
      }
      // Cudza figura: sterować nią nie wolno, ale **pokazać** ją w pasku owszem
      // (31.08). Do tej pory klik kończył się tu po cichu, przez co gracz nie
      // miał jak zajrzeć w stan figury, której nie prowadzi — a od 31.08 pasek
      // niesie jej rany i formularz łatania. Ognisko paska, nie sterowanie:
      // ring i podgląd marszu zostają przy figurze, którą ten gracz prowadzi.
      if (this.movableTokens.get(node.tokenId) === false) {
        this.onTokenPreview?.(node.tokenId);
        return;
      }
      if (this.drag || !this.viewport) return;
      const world = this.viewport.toWorld(event.global.x, event.global.y);
      this.drag = {
        node,
        grabDx: world.x - node.x,
        grabDy: world.y - node.y,
        startGlobalX: event.global.x,
        startGlobalY: event.global.y,
        moved: false,
        lastX: node.x,
        lastY: node.y,
        path: [{ x: node.x, y: node.y }],
        // A quarter of a square: enough to keep a curve round a corner, small
        // enough that a wobbling hand is not billed for the wobble.
        sampleGap: Math.max(4, (this.scene?.grid.sizePx ?? 100) / 4),
      };
      // Ruch grupowy (etap 35): reszta zaznaczonych jedzie za chwyconą figurą,
      // każda ze swoim przesunięciem. Zapamiętane **w chwili chwytu**, bo tylko
      // wtedy szyk grupy jest tym, co widz miał na ekranie.
      //
      // Warunek `groupDragAllowed` to rozstrzygnięcie MG z 05.09: w walce grupowo
      // się nie chodzi, bo budżet metrów z 14c jest per figura i grupowy chwyt
      // byłby jedyną drogą, która go nie widzi.
      this.groupDrag =
        this.groupDragAllowed &&
        this.groupTokenIds.length > 1 &&
        this.groupTokenIds.includes(node.tokenId)
          ? this.groupTokenIds
              .filter((id) => id !== node.tokenId)
              .map((id) => this.tokenNodes.get(id))
              .filter((other): other is TokenNode => other !== undefined && !other.destroyed)
              .map((other) => ({ node: other, dx: other.x - node.x, dy: other.y - node.y }))
          : null;
      // The viewport must not pan while a token is being dragged.
      this.viewport.plugins.pause('drag');
      this.app.stage.eventMode = 'static';
      this.app.stage.on('pointermove', this.onDragMove);
      this.app.stage.on('pointerup', this.onDragEnd);
      this.app.stage.on('pointerupoutside', this.onDragEnd);
    });
  }

  /**
   * Alt+przeciągnięcie w toku: duch pokazuje, gdzie stanie kopia (etap 35).
   *
   * **Oryginał się nie rusza** — i to jest cała różnica względem zwykłego
   * chwytu. Za kursorem idzie sam obrys (ten sam `dragGhost`, który przy
   * przeciąganiu pokazuje pole docelowe), więc gest widać, a do serwera nie
   * leci ani jedna klatka ruchu figury, która ma stać w miejscu.
   */
  private readonly onCloneMove = (event: FederatedPointerEvent): void => {
    const clone = this.cloneDrag;
    const viewport = this.viewport;
    const snapScene = this.snapScene();
    if (!clone || !viewport || !snapScene) return;
    if (!clone.moved) {
      const dx = event.global.x - clone.startGlobalX;
      const dy = event.global.y - clone.startGlobalY;
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      clone.moved = true;
    }
    const world = viewport.toWorld(event.global.x, event.global.y);
    const token = clone.node.token;
    const pos = clampTokenPosition(
      world.x - clone.grabDx,
      world.y - clone.grabDy,
      token.size,
      snapScene,
    );
    clone.at = pos;
    const landing =
      snapScene.gridMode === 'grid' ? snapTokenPosition(pos.x, pos.y, token.size, snapScene) : pos;
    const extent = token.size * snapScene.grid.sizePx;
    this.dragGhost
      .clear()
      .rect(landing.x, landing.y, extent, extent)
      .stroke({ color: GROUP_RING_COLOR, width: 2, alpha: 0.95 })
      .fill({ color: GROUP_RING_COLOR, alpha: 0.15 });
  };

  private readonly onCloneEnd = (): void => {
    const clone = this.cloneDrag;
    this.cloneDrag = null;
    this.app.stage.off('pointermove', this.onCloneMove);
    this.app.stage.off('pointerup', this.onCloneEnd);
    this.app.stage.off('pointerupoutside', this.onCloneEnd);
    this.viewport?.plugins.resume('drag');
    this.dragGhost.clear();
    if (!clone) return;
    // Gest bez ruchu **nie klonuje**. Alt+klik w figurę bez uzbrojonej broni nie
    // znaczył dotąd nic i ma nie zacząć znaczyć „postaw drugiego gangera" —
    // przypadkowa kopia jest tańsza do zrobienia niż do zauważenia.
    if (!clone.moved || clone.node.destroyed) return;
    this.onTokenDuplicate?.(clone.node.tokenId, Math.round(clone.at.x), Math.round(clone.at.y));
    // Ślad po geście schodzi razem z nim: `dragEndedAt` pilnuje, żeby puszczenie
    // przycisku nie zostało odczytane jako rozkaz marszu (patrz `clicked`).
    this.dragEndedAt = performance.now();
  };

  private readonly onDragMove = (event: FederatedPointerEvent): void => {
    const drag = this.drag;
    const viewport = this.viewport;
    const snapScene = this.snapScene();
    if (!drag || !viewport || !snapScene) return;
    // Mapa zamknięta przez MG (12.09): chwyt zostaje chwytem, nie staje się
    // przeciągnięciem. Zatrzymane **tu**, a nie przy zakładaniu `this.drag`,
    // bo to `endDrag` zamienia niedoszłe przeciągnięcie w zaznaczenie — gracz
    // ma nadal móc kliknąć własną figurę i zobaczyć ją w pasku.
    if (this.moveLocked) {
      this.noteMoveLocked();
      return;
    }
    // Etap 52 (decyzja MG z 15.10): gracz nie przeciąga figur — prowadzi je
    // klikiem, po trasie, którą serwer zatwierdza. Chwyt zostaje chwytem, więc
    // puszczenie nadal zaznacza figurę (`endDrag`), jak przy zamkniętej mapie.
    if (!this.viewerIsGm) {
      const dx = event.global.x - drag.startGlobalX;
      const dy = event.global.y - drag.startGlobalY;
      if (Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) this.noteDragRefused();
      return;
    }

    if (!drag.moved) {
      const dx = event.global.x - drag.startGlobalX;
      const dy = event.global.y - drag.startGlobalY;
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      drag.node.alpha *= 0.75;
    }

    const world = viewport.toWorld(event.global.x, event.global.y);
    const token = drag.node.token;
    const pos = clampTokenPosition(
      world.x - drag.grabDx,
      world.y - drag.grabDy,
      token.size,
      snapScene,
    );
    // The figure turns towards where the hand is taking it (stage 27j) — the
    // same courtesy a march gets, measured from the previous *sample* rather
    // than the previous frame, because a pixel of pointer travel is not a
    // direction and `facingFromDelta` says so.
    const lastSample = drag.path[drag.path.length - 1]!;
    const dragFacing = facingFromDelta(pos.x - lastSample.x, pos.y - lastSample.y);
    if (dragFacing !== null) drag.node.showFacing(dragFacing);
    drag.node.position.set(pos.x, pos.y);
    drag.lastX = pos.x;
    drag.lastY = pos.y;
    this.samplePath(drag, pos);
    this.drawMoveOverlay();
    this.drawSelectionRing();

    // Ghost outline previews the snapped landing cell.
    this.dragGhost.clear();
    if (snapScene.gridMode === 'grid') {
      const snapped = snapTokenPosition(pos.x, pos.y, token.size, snapScene);
      const extent = token.size * snapScene.grid.sizePx;
      this.dragGhost
        .rect(snapped.x, snapped.y, extent, extent)
        .stroke({ color: 0xfacc15, width: 2, alpha: 0.9 })
        .fill({ color: 0xfacc15, alpha: 0.12 });
    }

    this.onTokenMove?.(token.id, pos.x, pos.y, false);
    this.moveGroupWith(drag.node, snapScene, false);
    // Po grupie, nie przed: przeciąganie zaznaczenia rusza kilka własnych figur
    // naraz, a okienka składa się raz, na końcu gestu.
    this.refreshFogPeepholes();
  };

  /**
   * Przesuwa resztę zaznaczonych figur o tyle, o ile przesunęła się chwycona.
   *
   * Każda jest przycinana do sceny **osobno** (`clampTokenPosition`), więc grupa
   * przy krawędzi mapy zbija się, zamiast wyjeżdżać poza planszę. O to, czy
   * figurze wolno tam stanąć, pyta serwer — po jednym `token:move` na figurę,
   * dokładnie tak, jakby przesunięto je pojedynczo.
   */
  private moveGroupWith(anchor: TokenNode, snapScene: TokenSnapScene, final: boolean): void {
    const group = this.groupDrag;
    if (!group) return;
    for (const member of group) {
      if (member.node.destroyed) continue;
      const free = clampTokenPosition(
        anchor.x + member.dx,
        anchor.y + member.dy,
        member.node.token.size,
        snapScene,
      );
      // Na upuszczeniu przyciągamy do kratki od razu, żeby figura nie skakała
      // dopiero na echo z serwera — tak samo jak robi to chwycona figura.
      const pos = final
        ? snapTokenPosition(free.x, free.y, member.node.token.size, snapScene)
        : free;
      member.node.position.set(pos.x, pos.y);
      this.onTokenMove?.(
        member.node.tokenId,
        pos.x,
        pos.y,
        final,
        undefined,
        undefined,
        final || undefined,
      );
    }
    this.drawGroupRings();
  }

  /**
   * Keeps the drag's route without keeping every pointer event.
   *
   * Samples closer together than `sampleGap` are dropped, which is what stops
   * a shaking hand from costing metres. When even the thinned path threatens
   * the payload cap the gap doubles and the whole trail is re-thinned, so a
   * long walk loses detail rather than losing its tail.
   */
  private samplePath(drag: DragState, point: ScenePoint): void {
    const last = drag.path[drag.path.length - 1]!;
    if (Math.hypot(point.x - last.x, point.y - last.y) < drag.sampleGap) return;
    drag.path.push({ x: point.x, y: point.y });
    if (drag.path.length < TOKEN_PATH_MAX_POINTS - 1) return;
    drag.sampleGap *= 2;
    const thinned: ScenePoint[] = [drag.path[0]!];
    for (const candidate of drag.path.slice(1)) {
      const previous = thinned[thinned.length - 1]!;
      if (Math.hypot(candidate.x - previous.x, candidate.y - previous.y) >= drag.sampleGap) {
        thinned.push(candidate);
      }
    }
    drag.path = thinned;
  }

  private readonly onDragEnd = (): void => {
    this.endDrag(true);
  };

  /** Tears down drag state; `commit` sends the snapped final position. */
  private endDrag(commit: boolean): void {
    const drag = this.drag;
    const group = this.groupDrag;
    if (!drag) return;
    this.drag = null;
    this.groupDrag = null;
    this.app.stage.off('pointermove', this.onDragMove);
    this.app.stage.off('pointerup', this.onDragEnd);
    this.app.stage.off('pointerupoutside', this.onDragEnd);
    this.viewport?.plugins.resume('drag');
    this.dragGhost.clear();
    this.drawMoveOverlay();

    // A press that never became a drag is a click, and a click on a figure you
    // may move selects it (stage 16e). Reading the same `DRAG_THRESHOLD_PX` the
    // drag already uses is what keeps the two gestures from competing: below it
    // nothing moved, above it nothing was selected.
    if (!drag.moved && !drag.node.destroyed) {
      this.clickFigure(drag.node, drag.startGlobalX, drag.startGlobalY);
      return;
    }
    if (!drag.moved || drag.node.destroyed) return;
    this.dragEndedAt = performance.now();
    const snapScene = this.snapScene();
    const token = drag.node.token;
    const pos = snapScene
      ? snapTokenPosition(drag.lastX, drag.lastY, token.size, snapScene)
      : { x: drag.lastX, y: drag.lastY };
    drag.node.position.set(pos.x, pos.y);
    drag.node.alpha = token.hidden ? 0.5 : 1;
    // The route travels with the drop: the first point is where the token
    // stood, and the server replaces both ends with its own numbers anyway.
    if (commit) {
      this.onTokenMove?.(token.id, pos.x, pos.y, true, drag.path.slice(1), undefined, true);
    }
    // Reszta grupy ląduje **po** chwyconej figurze i bez trasy: idą obok siebie,
    // a nie każda swoją drogą, więc trasa chwyconej jest jedyną, która cokolwiek
    // znaczy. Serwer i tak przycina każdą osobno.
    if (commit && group && snapScene) {
      this.groupDrag = group;
      this.moveGroupWith(drag.node, snapScene, true);
      this.groupDrag = null;
    }
  }

  /**
   * Klik w figurę — puszczenie bez przeciągnięcia, także gdy chwycił je grot
   * sąsiada (83f). Cudzą figurę pokazuje, własną bierze do ręki.
   */
  private clickFigure(node: TokenNode, globalX: number, globalY: number): void {
    if (this.movableTokens.get(node.tokenId) === false) {
      this.onTokenPreview?.(node.tokenId);
      return;
    }
    // MG w walce (etap 50b): klik w figurę inną niż prowadzona tylko ją
    // pokazuje — prowadzenie zmienia się świadomie, nie przy okazji.
    if (this.steerLock && node.tokenId !== this.selectedTokenId && !this.isTurnNpc(node)) {
      if (this.aimTargetFor(node, false)) this.emitTokenTarget(node, false, globalX, globalY);
      else this.onTokenPreview?.(node.tokenId);
      return;
    }
    this.setSelection(node.tokenId);
  }

  /**
   * Punkt świata pod kursorem przeglądarki (26.09) — dla żetonu upuszczonego
   * z panelu, który przychodzi zdarzeniem DOM, a nie zdarzeniem Pixi.
   */
  clientToWorld(clientX: number, clientY: number): ScenePoint | null {
    const viewport = this.viewport;
    if (this.destroyed || !viewport) return null;
    const rect = this.app.canvas.getBoundingClientRect();
    const world = viewport.toWorld(clientX - rect.left, clientY - rect.top);
    return { x: world.x, y: world.y };
  }

  /**
   * Obrys pola, na którym stanie żeton przeciągany z panelu (26.09), albo
   * nic, gdy `centre` jest `null`.
   *
   * Ten sam `dragGhost` i to samo przyciąganie do kratki co przy przesuwaniu
   * figury: serwer i tak dociąga nowy żeton do kratki, więc obrys pokazuje,
   * gdzie figura naprawdę wyląduje, a nie gdzie jest kursor.
   */
  showDropGhost(centre: ScenePoint | null, size = 1): void {
    if (this.destroyed) return;
    this.dragGhost.clear();
    const snapScene = this.snapScene();
    if (!centre || !snapScene) return;
    const extent = size * snapScene.grid.sizePx;
    const free = clampTokenPosition(centre.x - extent / 2, centre.y - extent / 2, size, snapScene);
    const landing =
      snapScene.gridMode === 'grid' ? snapTokenPosition(free.x, free.y, size, snapScene) : free;
    this.dragGhost
      .rect(landing.x, landing.y, extent, extent)
      .stroke({ color: 0xfacc15, width: 2, alpha: 0.9 })
      .fill({ color: 0xfacc15, alpha: 0.12 });
  }

  /**
   * Puts a token back where the server says it is — the snap-back a refused
   * move ends in (stage 14c). The node may already be gone (scene switch), in
   * which case the authoritative position arrives with the next sync anyway.
   */
  snapTokenBack(tokenId: string, x: number, y: number): void {
    if (this.destroyed) return;
    const node = this.tokenNodes.get(tokenId);
    if (!node || node.destroyed) return;
    node.position.set(x, y);
    node.alpha = node.token.hidden ? 0.5 : 1;
  }

  destroy(): void {
    if (this.destroyed) return;
    // Before the flag: a march holds a node and a ticker, and both are about to
    // stop existing. Nothing is committed — the server keeps its own position.
    this.finishMarch(null, false);
    // Grot, który poszedł do stołu, schodzi razem z mapą — inaczej reszta
    // widziałaby figurę wpatrzoną w cel do następnego ruchu.
    if (this.aimTurnedTokenId) this.onAimFacing?.(this.aimTurnedTokenId, null);
    this.destroyed = true;
    this.backgroundFetch?.abort();
    // Obserwator trzyma gospodarza, a ten trzyma płótno — rozłączany przed
    // `app.destroy`, żeby ostatnia notatka o rozmiarze nie trafiła w martwy
    // renderer (React w trybie ścisłym montuje mapę dwa razy pod rząd).
    this.hostResize?.disconnect();
    this.hostResize = null;
    // Własna referencja: getter `app.canvas` rzuca, gdy Pixi jeszcze nie wstało
    // (tryb ścisły Reacta odmontowuje mapę przed końcem `init`).
    this.leaveCanvas?.removeEventListener('pointerleave', this.onCanvasLeave);
    this.leaveCanvas = null;
    const viewport = this.viewport;
    this.viewport = null;
    if (viewport) {
      // Order matters: `Viewport.destroy` unhooks its plugins from the app
      // ticker, so it has to run while that ticker still exists. Destroying
      // the application first kills the ticker and the viewport teardown then
      // throws („Cannot read properties of null (reading 'next')"), which took
      // the whole app down with a white screen whenever the map unmounted —
      // leaving the game for the GM panel, or any HMR reload during a session.
      viewport.destroy(DESTROY_TREE);
      // The fog scratch container is off-stage, so `destroy({children:true})`
      // above never reaches it — and its render texture is real VRAM.
      this.fogPeepTex?.destroy(true);
      this.fogPeepTex = null;
      this.fogScratch.destroy(DESTROY_TREE);
      this.fogTexture?.destroy(true);
      this.fogTexture = null;
      this.visionScratch.destroy(DESTROY_TREE);
      this.figureScratch.destroy(DESTROY_TREE);
      this.figureTexture?.destroy(true);
      this.visionTexture?.destroy(true);
      this.visionTexture = null;
      // The unlit sheet's texture wraps a canvas of its own, and it lives inside
      // the off-stage scratch container — so nothing above reaches it either.
      this.unlitTexture?.destroy(true);
      this.unlitTexture = null;
      this.unlitCanvas = null;
      this.app.ticker.remove(this.tickFlicker);
      this.app.ticker.remove(this.tickMarch);
      this.app.ticker.remove(this.tickFx);
      this.app.ticker.remove(this.tickBubbles);
      this.bubbles.destroy();
      // The layer owns sprites and text of its own; the viewport teardown above
      // reaches its container, but its item list still holds the references.
      this.fx.destroy();
      this.app.ticker.remove(this.tickChase);
      this.chase.destroy();
      this.app.ticker.remove(this.tickThermal);
      this.thermal.destroy();
      this.app.ticker.remove(this.tickRadar);
      this.radar.destroy();
      this.app.destroy(true, DESTROY_TREE);
      this.tokenNodes.clear();
      this.noteNodes.clear();
      this.drawNodes.clear();
      this.openingNodes.clear();
      this.lightNodes.clear();
    }
    // When init is still pending, it destroys the app itself on completion.
  }

  private updateBackground(scene: SceneView): void {
    const url = scene.background?.url ?? null;
    if (scene.background) {
      this.background.width = scene.background.width;
      this.background.height = scene.background.height;
    }
    if (url === this.backgroundUrl) return;
    this.backgroundUrl = url;
    this.backgroundFetch?.abort();
    this.backgroundFetch = null;

    // The old map goes at once. Left in place it took the new scene's size
    // and stood, stretched, under the new scene's figures until the new file
    // arrived — on a slow link for seconds (20.10).
    this.background.texture = Texture.EMPTY;
    this.background.visible = false;
    if (!url) {
      this.onBackgroundLoad?.(null);
      return;
    }
    const show = (texture: Texture) => {
      this.background.texture = texture;
      this.background.visible = true;
    };
    // Back to a scene seen before: the texture is still in memory.
    if (Assets.cache.has(url)) {
      show(Assets.get<Texture>(url));
      this.onBackgroundLoad?.(null);
      return;
    }

    const current = () => !this.destroyed && this.backgroundUrl === url;
    const load: BackgroundLoad = { preview: false, loaded: 0, total: null };
    const report = () => {
      if (current()) this.onBackgroundLoad?.({ ...load });
    };
    report();
    let full = false;
    const previewUrl = mapPreviewUrl(url);
    Assets.load<Texture>(previewUrl)
      .then((texture) => {
        if (full || !current()) return;
        show(texture);
        load.preview = true;
        report();
      })
      .catch(() => {
        // No preview (an old link, a file outside /uploads/) — the full map still comes.
      });

    const controller = new AbortController();
    this.backgroundFetch = controller;
    fetchWithProgress(url, controller.signal, (loaded, total) => {
      load.loaded = loaded;
      load.total = total;
      report();
    })
      .catch(() => undefined)
      .then(() => (current() ? Assets.load<Texture>(url) : null))
      .then((texture) => {
        if (!texture || !current()) return;
        full = true;
        show(texture);
      })
      .catch(() => {
        // A preview on screen is better than nothing; without it the board stays empty.
        if (current() && !load.preview) this.background.visible = false;
      })
      .finally(() => {
        if (this.backgroundFetch === controller) this.backgroundFetch = null;
        // The preview has done its job (or its scene is gone); its few dozen kB
        // go back. `unload` waits for a load still on its way.
        if (full || !current()) void Assets.unload(previewUrl).catch(() => undefined);
        if (current()) this.onBackgroundLoad?.(null);
      });
  }

  /**
   * Siatka w trybie roboczym MG (zlecenie MG, 12.09): obwódka w kolorze
   * przeciwnym i pełne krycie, żeby rozjazd kratek z mapą było widać na każdym
   * tle, zanim scena zostanie aktywowana. Włącza ją otwarty edytor sceny.
   */
  setGridContrast(on: boolean): void {
    if (this.gridContrast === on || this.destroyed) return;
    this.gridContrast = on;
    if (this.scene) this.drawGrid(this.scene);
  }

  private drawGrid(scene: SceneView): void {
    this.grid.clear();
    // Gracz widzi siatkę tylko wtedy, gdy MG ją dla niego włączy (15.10);
    // kontrast edytora jest wyłącznie MG, bo edytor otwiera tylko MG.
    if (!gridShownTo(scene, this.viewerIsGm)) return;
    const size = scene.grid.sizePx;
    if (size < 4) return;

    const offsetX = normalizeGridOffset(scene.grid.offsetX, size);
    const offsetY = normalizeGridOffset(scene.grid.offsetY, size);
    // Pixi v8 zużywa ścieżkę przy `stroke`, więc każda kreska (obwódka, linia)
    // dostaje ją narysowaną od nowa.
    // Linie na brzegu mapy odpadają: to ramka, nie kratka (patrz `gridLinePositions`).
    const columns = gridLinePositions(offsetX, size, scene.width);
    const rows = gridLinePositions(offsetY, size, scene.height);
    for (const stroke of gridStrokes(
      scene.grid,
      this.gridContrast && this.viewerIsGm,
      this.overlayScale(),
    )) {
      for (const x of columns) this.grid.moveTo(x, 0).lineTo(x, scene.height);
      for (const y of rows) this.grid.moveTo(0, y).lineTo(scene.width, y);
      // pixelLine keeps the grid crisp at 1 device pixel across zoom levels;
      // the contrast casing is measured in screen pixels instead.
      this.grid.stroke(
        stroke.width === undefined
          ? { color: stroke.color, alpha: stroke.alpha, pixelLine: true }
          : { color: stroke.color, alpha: stroke.alpha, width: stroke.width },
      );
    }
  }

  /**
   * Cała scena w kadrze, w części mapy, której nie zasłania okno stojące przy
   * prawej krawędzi (kreator pościgu, 03.11): po wyborze drogi MG widzi ją
   * całą obok okna, a nie pod nim. Granica kamery z prawej rośnie o szerokość
   * okna, więc `underflow: 'center'` sam stawia scenę na lewo od niego;
   * `frameScene(0, false)` po zamknięciu okna oddaje zwykłą granicę.
   */
  frameScene(rightInset = 0, refit = true): void {
    const viewport = this.viewport;
    const scene = this.scene;
    if (!viewport || !scene || this.destroyed) return;
    this.frameInsetPx = Math.max(0, rightInset);
    if (refit) {
      const margin = 24;
      const width = Math.max(200, viewport.screenWidth - this.frameInsetPx) - margin * 2;
      const height = viewport.screenHeight - margin * 2;
      const scale = Math.min(width / scene.width, height / scene.height);
      viewport.setZoom(Math.min(Math.max(scale, MIN_ZOOM), 1), true);
    }
    this.applyCameraBounds();
    if (refit) {
      const shift = this.frameInsetPx / 2 / viewport.scale.x;
      viewport.moveCenter(scene.width / 2 + shift, scene.height / 2);
    }
    this.refreshOverlays();
  }

  private fitScene(scene: SceneView): void {
    const viewport = this.viewport;
    if (!viewport) return;
    const scale = Math.min(
      viewport.screenWidth / scene.width,
      viewport.screenHeight / scene.height,
    );
    viewport.setZoom(Math.min(Math.max(scale, MIN_ZOOM), 1), true);
    viewport.moveCenter(scene.width / 2, scene.height / 2);
  }
}

/** Lewy górny róg elementu na stronie, w pikselach CSS. */
function cornerOf(element: HTMLElement): { left: number; top: number } {
  const rect = element.getBoundingClientRect();
  return { left: rect.left, top: rect.top };
}
