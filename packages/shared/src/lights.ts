/**
 * Light and darkness (stage 18b) — core VTT, no game system involved.
 *
 * Stage 18a answered „what can this token see?" with a visibility polygon. This
 * module answers the second half of the question a dark scene asks: „and is any
 * of it lit?". The geometry is deliberately the *same* geometry — a light is a
 * vision source standing somewhere else, blocked by the same walls — so nothing
 * here casts its own rays; it reuses `isSegmentClear` from `vision.ts`.
 *
 * The one thing this module does have to invent is how the answer travels.
 *
 * A light's illuminated region is clipped by walls, so its polygon *is* a
 * partial floor plan: sending a player the lit polygon of a room behind a wall
 * would hand over exactly what stage 18a refused to send. The rule „hidden data
 * does not leave the server" does not accept „the client draws it black" as an
 * answer. So the wire carries two much duller things instead:
 *
 *  - **`LightMask`** — a coarse grid of light levels (dark / dim / bright), cut
 *    down to the bounding box of that viewer's own field of view and forced dark
 *    outside it. One byte per cell before run-length encoding, half a grid
 *    square per cell, and nothing in it describes a wall the viewer cannot see.
 *    Scaled up with linear filtering it also looks like light should: soft.
 *  - **`LightGlow`** — position, radius and colour of the lamps a viewer can
 *    actually see, for the coloured layer over the map. A lamp in line of sight
 *    is a lamp they are looking at; its brightness is not a secret.
 */

import { metresPerPixel, type ScenePoint } from './measure.js';
import type { SceneView } from './scenes.js';
import {
  computeVisionPolygon,
  isPointVisible,
  isSegmentClear,
  segmentWithinRadius,
  type Segment,
} from './vision.js';

/** Nothing reaches this point. */
export const LIGHT_DARK = 0;
/** Lit, but only enough to make out shapes. */
export const LIGHT_DIM = 1;
/** Fully lit. */
export const LIGHT_BRIGHT = 2;
export type LightLevel = typeof LIGHT_DARK | typeof LIGHT_DIM | typeof LIGHT_BRIGHT;

export const LIGHT_RADIUS_MAX_METRES = 200;
export const LIGHT_MAX_PER_SCENE = 400;
/** A warm bulb — the colour a GM placing a lamp almost always wants. */
export const LIGHT_DEFAULT_COLOR = '#ffd9a0';
/**
 * The lamp palette offered in the toolbar. Cyberpunk-leaning on purpose: a warm
 * bulb, cold fluorescent, and four neon tubes, which between them cover most of
 * what lights a Night City interior. Any hex still validates — this is a set of
 * one-click choices, not a restriction.
 */
export const LIGHT_COLORS = [
  '#ffd9a0',
  '#e8f4ff',
  '#ff4d9d',
  '#22d3ee',
  '#a3e635',
  '#c084fc',
] as const;
export const LIGHT_DEFAULT_BRIGHT_M = 4;
export const LIGHT_DEFAULT_DIM_M = 10;
/** A hand torch, the default a token's light is offered with. */
export const TOKEN_LIGHT_DEFAULT_BRIGHT_M = 6;
export const TOKEN_LIGHT_DEFAULT_DIM_M = 12;

/**
 * Bounds of the radius „light this room" picks, in metres.
 *
 * The upper one is what stops a lamp dropped in an open street from lighting
 * the whole district: past fifty metres the answer is „this is not a room", and
 * a GM who wants a floodlight can still type any radius by hand. The lower one
 * keeps a lamp wedged into a cupboard from coming out as nothing at all.
 */
export const LIGHT_ROOM_FIT_MIN_M = 3;
export const LIGHT_ROOM_FIT_MAX_M = 50;
/**
 * How much of the fitted radius is full brightness. A room lit to its far
 * corners with no falloff looks like a switch rather than a lamp; a little over
 * half leaves a rim of dim light where the walls are.
 */
const LIGHT_ROOM_FIT_BRIGHT_RATIO = 0.55;

/**
 * How far a token sees in a dark scene with no light at all, in metres.
 *
 * Two metres is one grid square: you always make out your own square and the
 * one you are about to step into. It exists for a usability reason rather than a
 * rules one — a fully black screen reads as „the app broke", not as „it is dark
 * in here", and the GM who forgot to hand out torches gets a complaint instead
 * of tension. Proper darkvision is a character trait and waits for stage 23.
 */
export const SCENE_DARK_SIGHT_DEFAULT_M = 2;
export const SCENE_DARK_SIGHT_MAX_M = 30;

/**
 * Jak daleko sięga noktowizja figury, w metrach (etap 75, decyzja MG z 29.11):
 * dziesięć kratek CP RED — i nigdy dalej niż własny zasięg wzroku figury.
 */
export const NIGHT_SIGHT_RANGE_M = 20;

/**
 * Kąt widzenia noktowizji i termowizji, w stopniach (decyzja MG z 01.12.2026):
 * gogle i cyberoko patrzą przed siebie, wzdłuż grotu figury (`Token.facing`;
 * figura bez grotu patrzy na północ, jak kamera), a nie dookoła. Zwykły wzrok
 * zostaje dookolny.
 */
export const SENSE_CONE_DEG = 45;

/**
 * Kąt widzenia urządzeń — kamery, wieżyczki i drona (etap 86, decyzja MG
 * z 13.12.2026): noktowizja do `NIGHT_SIGHT_RANGE_M` w tym stożku wzdłuż grotu,
 * także po przejęciu w Sieci. Kamera patrzy tak samo wąsko w świetle.
 */
export const DEVICE_SENSE_CONE_DEG = 90;

/**
 * Zmysły figury ponad zwykły wzrok (etap 75) — rzecz rdzenia, bo każdy system
 * może mieć noktowizję. Skąd się biorą, mówi system (CP RED: wiersz chromu
 * „Widzenie w ciemności/podczerwieni/UV”, `cpredChromeSenses`).
 *
 *  - `night` — noktowizja: na ciemnej scenie figura rozróżnia teren i figury
 *    do `NIGHT_SIGHT_RANGE_M`, jak w półmroku. To nie jest światło: nikogo nie
 *    oświetla i widzi ją wyłącznie gracz, który prowadzi figurę;
 *  - `thermal` — termowizja: sygnatury ciepła dalej (etap 75b).
 */
export interface FigureSenses {
  night: boolean;
  thermal: boolean;
  /** Kąt stożka, gdy inny niż `SENSE_CONE_DEG` (urządzenia, etap 86). */
  coneDeg?: number;
}

/** Figura bez niczego ponad zwykły wzrok. */
export const NO_FIGURE_SENSES: FigureSenses = { night: false, thermal: false };

/** One stored light on the map — GM data, like a wall. */
export interface LightView {
  /** Autoincrement id. */
  id: number;
  sceneId: string;
  /** Centre in scene (world) pixels. */
  x: number;
  y: number;
  /** Full-brightness radius in metres. */
  brightM: number;
  /** Outer radius in metres; never below `brightM`. */
  dimM: number;
  color: string;
  /** Renderer-side alpha wobble — a candle or a failing neon. */
  flicker: boolean;
  /** Switched off lights stay on the map, dark, ready to be switched back. */
  enabled: boolean;
}

/**
 * A light carried by a token — a torch, a lamp, a flare.
 *
 * `on` is the only field a *player* may write, and only on a token they
 * control: sneaking down a corridor in the dark is the player's decision, and
 * having to ask the GM to put the torch out on the chat turns a tactical choice
 * into paperwork.
 */
export interface TokenLight {
  brightM: number;
  dimM: number;
  color: string;
  flicker: boolean;
  on: boolean;
}

/** Client → server payload of `light:create` (GM only). */
export interface LightCreatePayload {
  sceneId: string;
  x: number;
  y: number;
  brightM?: number;
  dimM?: number;
  color?: string;
  flicker?: boolean;
  /**
   * Measure the room around (x, y) and size the lamp to it (stage 18c), which
   * overrides any radius sent along. The walls live on the server, so this is
   * the one light property a client can only ask for rather than compute.
   */
  fitRoom?: boolean;
}

/** Mutable light fields; a patch carries any subset. */
export interface LightPatch {
  x?: number;
  y?: number;
  brightM?: number;
  dimM?: number;
  color?: string;
  flicker?: boolean;
  enabled?: boolean;
}

export interface LightUpdatePayload {
  lightId: number;
  patch: LightPatch;
  /**
   * Re-measure the room around the lamp and resize it to fit (stage 18c),
   * which overrides any radius in `patch`. A sibling of the patch rather than
   * a field of it: a patch is „these values", this is „work the values out".
   */
  fitRoom?: boolean;
}

export interface LightDeletePayload {
  lightId: number;
}

/**
 * Kosz warstwy świateł (etap 27k). Ściany, osłony, strefy i rysunki miały swój
 * od dawna; lampy nie, więc scena zaśmiecona po eksperymencie z oświetleniem
 * wymagała klikania ich pojedynczo.
 */
export interface LightClearPayload {
  sceneId: string;
}

/**
 * Client → server payload of `token:light` — the switch on a carried light.
 *
 * Its own event rather than a field of `TokenPatch`, because `token:update` is
 * GM-only by design and this is the one light operation a player performs.
 * Omitting `on` flips it, which is what clicking the button means.
 */
export interface TokenLightTogglePayload {
  tokenId: string;
  on?: boolean;
}

/**
 * Server → client `light:sync` — every light of one scene, GM only.
 *
 * A full list rather than deltas, for the reason walls send one: lights change
 * while the GM is dressing a scene, there are tens of them, and a list that
 * cannot desync is worth more than the bytes.
 */
export interface LightSyncBroadcast {
  sceneId: string;
  lights: LightView[];
}

/** A light as the renderer needs it: scene pixels, no metres left. */
export interface LightSource {
  origin: ScenePoint;
  brightPx: number;
  dimPx: number;
  color: string;
  flicker: boolean;
  /**
   * Light that only reaches inside a cone — a taken camera seeing in the dark
   * (07.11, decision of the GM): facing 0 is up, like `Token.facing`, and the
   * cone spans `spreadDeg` around it. Absent on every real lamp.
   */
  cone?: { facingDeg: number; spreadDeg: number };
  /**
   * Noktowizja jednego widza (etap 75), a nie lampa: świeci półmrokiem jak krąg
   * „po omacku”, ale maska oznacza komórki, które odsłoniła **tylko** ona
   * (`LightMask.night`), żeby klient narysował je osobnym odcieniem. Nigdy nie
   * opuszcza serwera — na drut idzie maska, a nie źródła.
   */
  night?: true;
  /**
   * Krąg „po omacku” albo oczy przejętego urządzenia: widz rozróżnia tam teren,
   * ale światła nie ma. Maska zaznacza takie komórki w `LightMask.felt`, bo
   * cel w nich stoi „w ciemności” (s. 130). Jak `night`, nie opuszcza serwera.
   */
  felt?: true;
}

/** Is `point` inside the cone of this light? A light without a cone reaches all round. */
export function isWithinLightCone(source: LightSource, point: ScenePoint): boolean {
  if (!source.cone || !(source.cone.spreadDeg < 360)) return true;
  const dx = point.x - source.origin.x;
  const dy = point.y - source.origin.y;
  if (dx === 0 && dy === 0) return true;
  // Facing 0 is up; `atan2` measures from the +x axis with y pointing down.
  const centre = (source.cone.facingDeg * Math.PI) / 180 - Math.PI / 2;
  let delta = Math.atan2(dy, dx) - centre;
  while (delta <= -Math.PI) delta += Math.PI * 2;
  while (delta > Math.PI) delta -= Math.PI * 2;
  return Math.abs(delta) <= (source.cone.spreadDeg * Math.PI) / 360 + 1e-9;
}

/**
 * One lamp a viewer can see, for the coloured layer over the map. Carries no
 * geometry beyond its own circle — the walls that shape its light are not in
 * here, and the darkness cover above the layer trims whatever spills.
 */
export interface LightGlow {
  x: number;
  y: number;
  brightPx: number;
  dimPx: number;
  color: string;
  flicker: boolean;
}

/**
 * Light levels of the area one viewer can see, as a coarse grid.
 *
 * Anchored to whole cells so the same world position always lands in the same
 * cell no matter which viewer asked, and clipped to the viewer's own field of
 * view: every cell outside it is `LIGHT_DARK`, whatever is really there.
 */
export interface LightMask {
  /** Top-left corner of the covered area, in scene pixels. */
  x: number;
  y: number;
  /** Cell edge in scene pixels. */
  cell: number;
  cols: number;
  rows: number;
  /**
   * Flat run-length pairs — `[level, count, level, count, …]` in row-major
   * order. A mask is mostly uniform (a lit room, a dark corridor), so this is
   * both smaller than a byte array and cheaper than base64 on either end.
   */
  runs: number[];
  /**
   * Komórki odsłonięte **wyłącznie** noktowizją widza (etap 75) — te same pary
   * `[flaga, liczba, …]` co `runs`, z flagą 0/1. W `runs` takie komórki mają
   * półmrok (bez noktowizji byłyby ciemne), więc klient, który pola nie zna,
   * rysuje je zwykłym półmrokiem. Brak pola — żadna komórka nie jest taka.
   */
  night?: number[];
  /**
   * Komórki rozjaśnione wyłącznie źródłem `felt` — te same pary co `night`.
   * Rysują się zwykłym półmrokiem; czyta je tylko `lightLevelInMask`.
   */
  felt?: number[];
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Rounds a radius to one decimal inside [0, max]; null when unusable. */
function sanitizeRadius(raw: unknown): number | null {
  if (!isFiniteNumber(raw)) return null;
  return Math.round(clamp(raw, 0, LIGHT_RADIUS_MAX_METRES) * 10) / 10;
}

function sanitizeColor(raw: unknown, fallback: string): string {
  return typeof raw === 'string' && HEX_COLOR_RE.test(raw) ? raw.toLowerCase() : fallback;
}

/**
 * Normalizes a raw (untrusted) light patch. Returns null when the patch is not
 * an object or a provided field is unusable — an unknown field is dropped.
 *
 * The two radii are *not* ordered here: a patch may legitimately carry only one
 * of them, and the caller knows the stored value of the other. `orderLightRadii`
 * does the ordering once the pair is complete.
 */
export function sanitizeLightPatch(raw: unknown): LightPatch | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const input = raw as Record<string, unknown>;
  const patch: LightPatch = {};

  if ('x' in input) {
    if (!isFiniteNumber(input.x)) return null;
    patch.x = Math.round(input.x);
  }
  if ('y' in input) {
    if (!isFiniteNumber(input.y)) return null;
    patch.y = Math.round(input.y);
  }
  if ('brightM' in input) {
    const bright = sanitizeRadius(input.brightM);
    if (bright === null) return null;
    patch.brightM = bright;
  }
  if ('dimM' in input) {
    const dim = sanitizeRadius(input.dimM);
    if (dim === null) return null;
    patch.dimM = dim;
  }
  if ('color' in input) {
    if (typeof input.color !== 'string' || !HEX_COLOR_RE.test(input.color)) return null;
    patch.color = input.color.toLowerCase();
  }
  if ('flicker' in input) {
    if (typeof input.flicker !== 'boolean') return null;
    patch.flicker = input.flicker;
  }
  if ('enabled' in input) {
    if (typeof input.enabled !== 'boolean') return null;
    patch.enabled = input.enabled;
  }
  return patch;
}

/**
 * The dim radius is the outer one, so a pair that came in the other way round
 * is widened rather than rejected: a GM typing „bright 10, dim 4" means a light
 * that reaches 10 m, and refusing the edit would only be pedantic.
 */
export function orderLightRadii(brightM: number, dimM: number): { brightM: number; dimM: number } {
  return { brightM, dimM: Math.max(brightM, dimM) };
}

/**
 * Validates a token's light. Like the HP pair, `null` is a real value (the token
 * carries nothing) and `undefined` signals a rejection.
 */
export function sanitizeTokenLight(raw: unknown): TokenLight | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== 'object') return undefined;
  const input = raw as Record<string, unknown>;
  const bright = sanitizeRadius(input.brightM ?? 0);
  const dim = sanitizeRadius(input.dimM ?? 0);
  if (bright === null || dim === null) return undefined;
  const ordered = orderLightRadii(bright, dim);
  // A light that reaches nowhere is no light: folding it into null keeps „does
  // this token carry a lamp?" a single question instead of two.
  if (ordered.dimM <= 0) return null;
  return {
    ...ordered,
    color: sanitizeColor(input.color, LIGHT_DEFAULT_COLOR),
    flicker: input.flicker === true,
    on: input.on !== false,
  };
}

/** Minimum sight in darkness, in metres; 0 means „nothing without a light". */
export function sanitizeDarkSight(raw: unknown): number | null {
  if (!isFiniteNumber(raw)) return null;
  return Math.round(clamp(raw, 0, SCENE_DARK_SIGHT_MAX_M) * 10) / 10;
}

/** A radius in metres as scene pixels; 0 when the scene has no usable scale. */
export function metresToPixels(
  metres: number,
  scene: Pick<SceneView, 'grid' | 'metersPerSquare'>,
): number {
  const perPixel = metresPerPixel(scene);
  if (perPixel <= 0) return 0;
  return metres / perPixel;
}

/** Builds the renderer-space source of a light standing at `origin`. */
export function toLightSource(
  origin: ScenePoint,
  spec: { brightM: number; dimM: number; color: string; flicker: boolean },
  scene: Pick<SceneView, 'grid' | 'metersPerSquare'>,
): LightSource {
  const ordered = orderLightRadii(spec.brightM, spec.dimM);
  return {
    origin,
    brightPx: metresToPixels(ordered.brightM, scene),
    dimPx: metresToPixels(ordered.dimM, scene),
    color: spec.color,
    flicker: spec.flicker,
  };
}

/**
 * Radii for a lamp that should light the room it is standing in (stage 18c).
 *
 * „One click per room" rather than „one click per lamp, then two numbers": on a
 * floor plan with a dozen rooms, typing radii is the part a GM stops doing, and
 * a darkness feature nobody preps is a darkness feature nobody uses.
 *
 * The measurement is the raycast that already exists — a lamp is a viewer that
 * cannot move — so the room's *own* walls decide the answer, and an L-shaped
 * room gets the radius of its far corner rather than of its bounding box. Which
 * is right: the light past the corner is blocked by the same geometry anyway.
 *
 * It has to run on the server, because that is the only place the walls are.
 */
export function fitLightToRoom(
  origin: ScenePoint,
  segments: readonly Segment[],
  scene: Pick<SceneView, 'grid' | 'metersPerSquare'>,
): { brightM: number; dimM: number } {
  const perPixel = metresPerPixel(scene);
  const maxPx = perPixel > 0 ? LIGHT_ROOM_FIT_MAX_M / perPixel : 0;
  const polygon = computeVisionPolygon(origin, segments, maxPx > 0 ? maxPx : null);
  let reachPx = 0;
  for (const point of polygon) {
    const distance = Math.hypot(point.x - origin.x, point.y - origin.y);
    if (distance > reachPx) reachPx = distance;
  }
  const dimM = clamp(
    Math.round(reachPx * perPixel * 10) / 10,
    LIGHT_ROOM_FIT_MIN_M,
    LIGHT_ROOM_FIT_MAX_M,
  );
  return { brightM: Math.round(dimM * LIGHT_ROOM_FIT_BRIGHT_RATIO * 10) / 10, dimM };
}

/** How far a source reaches at all. */
export function lightReachPx(source: LightSource): number {
  return Math.max(source.brightPx, source.dimPx);
}

/**
 * What one window costs a beam of light passing through it (stage 18c).
 *
 * A window lets light through — that is what distinguishes it from a wall — but
 * a room seen through glass is never as bright as the room the lamp is in. The
 * cost is charged on the far side of the pane: whatever reach the light has
 * left when it arrives at the glass, it spends twice as fast beyond it. A lamp
 * that would have thrown 8 m past an open door throws 4 m past a window. That is
 * a made-up number rather than a rule from the book, chosen because it leaves a
 * window meaningfully brighter than a wall and meaningfully dimmer than an open
 * door.
 */
export const LIGHT_WINDOW_COST = 2;

/**
 * Where along `from`→`to` the two segments cross, as a fraction of the first;
 * null when they do not.
 */
function crossingFraction(from: ScenePoint, to: ScenePoint, pane: Segment): number | null {
  const rx = to.x - from.x;
  const ry = to.y - from.y;
  const sx = pane.x2 - pane.x1;
  const sy = pane.y2 - pane.y1;
  const denominator = rx * sy - ry * sx;
  if (denominator === 0) return null;
  const ox = pane.x1 - from.x;
  const oy = pane.y1 - from.y;
  const t = (ox * sy - oy * sx) / denominator;
  const u = (ox * ry - oy * rx) / denominator;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return t;
}

/**
 * How far a light *reads* from this point once the windows in between have
 * taken their toll — the straight distance when the path is clear.
 *
 * Windows are not in the blocker set (`wallBlocksSight` lets them through), so
 * without this they would be free: a lamp in a lit lobby would light the alley
 * outside exactly as far as it lights the lobby.
 *
 * The toll is charged on what is *beyond* the pane, not on the whole path. A
 * lamp standing at the very edge of its own reach still puts something through
 * the glass — it just does not carry far — while doubling the whole distance
 * would have made a window at arm's length brighter than one across the room,
 * which is backwards.
 */
export function apparentLightDistance(
  from: ScenePoint,
  to: ScenePoint,
  windows: readonly Segment[],
): number {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (windows.length === 0 || length === 0) return length;
  let beyond = 0;
  for (const pane of windows) {
    const fraction = crossingFraction(from, to, pane);
    if (fraction === null) continue;
    beyond += (1 - fraction) * length * (LIGHT_WINDOW_COST - 1);
  }
  return length + beyond;
}

/**
 * The brightest level reaching this point, walls taken into account.
 *
 * Line of sight from the light rather than a point-in-polygon test on a
 * pre-computed light polygon: the polygon would need hundreds of vertices to
 * answer the same question, and this is the query the server runs per token per
 * viewer — „is that NPC standing in the dark?" — so it has to be cheap.
 *
 * `windows` are the panes between the two: they do not stop the light, they
 * make it arrive tired (stage 18c).
 */
export function lightLevelAt(
  point: ScenePoint,
  sources: readonly LightSource[],
  segments: readonly Segment[],
  windows: readonly Segment[] = [],
): LightLevel {
  let best: LightLevel = LIGHT_DARK;
  for (const source of sources) {
    if (best === LIGHT_BRIGHT) break;
    const reach = lightReachPx(source);
    if (reach <= 0) continue;
    const straight = Math.hypot(point.x - source.origin.x, point.y - source.origin.y);
    if (straight > reach) continue;
    if (!isWithinLightCone(source, point)) continue;
    if (!isSegmentClear(source.origin, point, segments)) continue;
    const distance = apparentLightDistance(source.origin, point, windows);
    if (distance > reach) continue;
    const level: LightLevel = distance <= source.brightPx ? LIGHT_BRIGHT : LIGHT_DIM;
    if (level <= best) continue;
    best = level;
  }
  return best;
}

/** Is anything at all reaching this point? */
export function isPointLit(
  point: ScenePoint,
  sources: readonly LightSource[],
  segments: readonly Segment[],
  windows: readonly Segment[] = [],
): boolean {
  return lightLevelAt(point, sources, segments, windows) !== LIGHT_DARK;
}

/** Bounding box of a set of polygons in scene pixels; null when there is none. */
export function polygonsBounds(
  polygons: readonly (readonly ScenePoint[])[],
): { x: number; y: number; width: number; height: number } | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const polygon of polygons) {
    for (const point of polygon) {
      if (point.x < minX) minX = point.x;
      if (point.y < minY) minY = point.y;
      if (point.x > maxX) maxX = point.x;
      if (point.y > maxY) maxY = point.y;
    }
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  return { x: minX, y: minY, width: Math.max(0, maxX - minX), height: Math.max(0, maxY - minY) };
}

/**
 * Cell edge of the light mask, in scene pixels: half a grid square, which is one
 * metre on a CP RED map. Fine enough that a torch edge reads as a circle,
 * coarse enough that a whole field of view is a few hundred cells.
 */
export function lightMaskCellPx(scene: Pick<SceneView, 'gridMode' | 'grid'>): number {
  const size = scene.grid.sizePx;
  if (scene.gridMode === 'grid' && Number.isFinite(size) && size > 0) {
    return Math.max(8, Math.round(size / 2));
  }
  return 50;
}

/** Run-length encodes a level array into flat `[level, count, …]` pairs. */
export function encodeLevelRuns(levels: Uint8Array): number[] {
  const runs: number[] = [];
  if (levels.length === 0) return runs;
  let current = levels[0]!;
  let count = 1;
  for (let i = 1; i < levels.length; i++) {
    const level = levels[i]!;
    if (level === current) {
      count++;
      continue;
    }
    runs.push(current, count);
    current = level;
    count = 1;
  }
  runs.push(current, count);
  return runs;
}

/**
 * Expands run-length pairs back into `count` levels. A short or malformed run
 * list leaves the rest dark rather than throwing — the mask is a rendering hint
 * and a broken one must not take the map down with it.
 */
export function decodeLevelRuns(runs: readonly number[], count: number): Uint8Array {
  const levels = new Uint8Array(Math.max(0, count));
  let index = 0;
  for (let i = 0; i + 1 < runs.length; i += 2) {
    const level = runs[i]!;
    const length = runs[i + 1]!;
    if (!Number.isFinite(level) || !Number.isFinite(length) || length <= 0) continue;
    const end = Math.min(levels.length, index + length);
    for (; index < end; index++) levels[index] = level;
    if (index >= levels.length) break;
  }
  return levels;
}

export interface LightMaskInput {
  /** Area to cover — normally the bounding box of the viewer's own polygons. */
  bounds: { x: number; y: number; width: number; height: number };
  cellPx: number;
  sources: readonly LightSource[];
  /** Everything that blocks light: walls, closed doors, the scene border. */
  segments: readonly Segment[];
  /**
   * The viewer's field of view. Cells outside it are forced dark, which is what
   * keeps the mask from describing a lit room behind a wall — the leak this
   * whole representation exists to avoid.
   */
  polygons: readonly (readonly ScenePoint[])[];
  /** Panes light passes through at a cost (stage 18c); empty is the usual case. */
  windows?: readonly Segment[];
}

/**
 * Builds the light mask of one viewer — every source painted on (`paintSource`),
 * then clipped to the viewer's field of view. Sources marked `night` (etap 75)
 * go on a sheet of their own and mark `LightMask.night` where they alone lit.
 */
export function buildLightMask(input: LightMaskInput): LightMask {
  const cell = Math.max(1, Math.round(input.cellPx));
  // Anchored to whole cells: the same world point then always falls in the same
  // cell, whoever is looking, so two viewers never disagree by half a metre.
  const originX = Math.floor(input.bounds.x / cell) * cell;
  const originY = Math.floor(input.bounds.y / cell) * cell;
  const cols = Math.max(1, Math.ceil((input.bounds.x + input.bounds.width - originX) / cell) + 1);
  const rows = Math.max(1, Math.ceil((input.bounds.y + input.bounds.height - originY) / cell) + 1);
  const grid: MaskGrid = { originX, originY, cell, cols, rows };
  const levels = new Uint8Array(cols * rows);
  // Noktowizja (etap 75) maluje osobno: komórka „tylko z noktowizji” to ta,
  // którą ona rozjaśniła, a prawdziwe światło zostawiło ciemną.
  const nightLevels = new Uint8Array(cols * rows);
  let anyNight = false;
  // Krąg „po omacku” tak samo, tylko że rysuje się zwykłym półmrokiem i ma
  // pierwszeństwo przed noktowizją — jak wtedy, gdy malował razem ze światłem.
  const feltLevels = new Uint8Array(cols * rows);
  let anyFelt = false;
  for (const source of input.sources) {
    if (source.night) {
      anyNight = true;
      paintSource(source, nightLevels, grid, input);
    } else if (source.felt) {
      anyFelt = true;
      paintSource(source, feltLevels, grid, input);
    } else paintSource(source, levels, grid, input);
  }
  const felt = anyFelt ? new Uint8Array(cols * rows) : null;
  if (felt) {
    for (let index = 0; index < levels.length; index++) {
      if (levels[index] !== LIGHT_DARK || feltLevels[index] === LIGHT_DARK) continue;
      levels[index] = LIGHT_DIM;
      felt[index] = 1;
    }
  }
  const night = anyNight ? new Uint8Array(cols * rows) : null;
  if (night) {
    for (let index = 0; index < levels.length; index++) {
      if (levels[index] !== LIGHT_DARK || nightLevels[index] === LIGHT_DARK) continue;
      levels[index] = LIGHT_DIM;
      night[index] = 1;
    }
  }

  // Clip to what the viewer sees. Only cells that came out lit need the test,
  // which is why it runs here and not inside the loop above.
  for (let row = 0; row < rows; row++) {
    const py = originY + row * cell + cell / 2;
    for (let col = 0; col < cols; col++) {
      const index = row * cols + col;
      if (levels[index] === LIGHT_DARK) continue;
      if (!isPointVisible({ x: originX + col * cell + cell / 2, y: py }, input.polygons)) {
        levels[index] = LIGHT_DARK;
        if (night) night[index] = 0;
        if (felt) felt[index] = 0;
      }
    }
  }

  const mask: LightMask = {
    x: originX,
    y: originY,
    cell,
    cols,
    rows,
    runs: encodeLevelRuns(levels),
  };
  if (night && night.includes(1)) mask.night = encodeLevelRuns(night);
  if (felt && felt.includes(1)) mask.felt = encodeLevelRuns(felt);
  return mask;
}

/**
 * Prawdziwe światło w punkcie, odczytane z maski widza — to, które liczą zasady
 * (cel w ciemności −4, w półmroku −1), a nie to, które widz ma na ekranie:
 * komórka widoczna tylko noktowizją albo po omacku jest ciemna.
 *
 * Punkt na styku komórek (środek figury 1×1 leży na rogu czterech) czyta
 * wszystkie, których dotyka; wygrywa najczęstszy poziom, a przy remisie
 * jaśniejszy. `null` — żadnej z nich widz nie widzi, więc nic nie wiadomo.
 */
export function lightLevelInMask(
  point: ScenePoint,
  mask: LightMask,
  polygons: readonly (readonly ScenePoint[])[],
): LightLevel | null {
  const size = mask.cols * mask.rows;
  const levels = decodeLevelRuns(mask.runs, size);
  const night = mask.night ? decodeLevelRuns(mask.night, size) : null;
  const felt = mask.felt ? decodeLevelRuns(mask.felt, size) : null;
  const touching = (offset: number): number[] => {
    const at = offset / mask.cell;
    const index = Math.floor(at);
    return Number.isInteger(at) ? [index - 1, index] : [index];
  };
  const votes: [number, number, number] = [0, 0, 0];
  for (const row of touching(point.y - mask.y)) {
    for (const col of touching(point.x - mask.x)) {
      if (col < 0 || row < 0 || col >= mask.cols || row >= mask.rows) continue;
      const centre = {
        x: mask.x + (col + 0.5) * mask.cell,
        y: mask.y + (row + 0.5) * mask.cell,
      };
      if (!isPointVisible(centre, polygons)) continue;
      const index = row * mask.cols + col;
      const own = night?.[index] === 1 || felt?.[index] === 1;
      votes[own ? LIGHT_DARK : (levels[index] as LightLevel)] += 1;
    }
  }
  let best: LightLevel | null = null;
  for (const level of [LIGHT_BRIGHT, LIGHT_DIM, LIGHT_DARK] as const) {
    if (votes[level] > 0 && (best === null || votes[level] > votes[best])) best = level;
  }
  return best;
}

/** Siatka maski, na którą maluje się jedno źródło. */
interface MaskGrid {
  originX: number;
  originY: number;
  cell: number;
  cols: number;
  rows: number;
}

/**
 * Maluje jedno źródło na poziomy maski — najjaśniejszy poziom wygrywa.
 *
 * Cell centres are the sample points, and the loops are ordered light-first so
 * the expensive part — a line-of-sight test per cell — only runs for cells a
 * light could actually reach. A source that lights nothing inside `bounds`
 * costs two comparisons.
 */
function paintSource(
  source: LightSource,
  levels: Uint8Array,
  grid: MaskGrid,
  input: LightMaskInput,
): void {
  const { originX, originY, cell, cols, rows } = grid;
  const reach = lightReachPx(source);
  if (reach <= 0) return;
  // Only walls near the light can shadow it; on a full floor plan this is the
  // difference between eight segment tests per cell and two hundred.
  const near = input.segments.filter((segment) =>
    segmentWithinRadius(source.origin, segment, reach),
  );
  const colFrom = Math.max(0, Math.floor((source.origin.x - reach - originX) / cell));
  const colTo = Math.min(cols - 1, Math.ceil((source.origin.x + reach - originX) / cell));
  const rowFrom = Math.max(0, Math.floor((source.origin.y - reach - originY) / cell));
  const rowTo = Math.min(rows - 1, Math.ceil((source.origin.y + reach - originY) / cell));

  // Panes near this light, for the same reason as the blockers: a window on
  // the other side of the map cannot dim anything here.
  const panes = (input.windows ?? []).filter((pane) =>
    segmentWithinRadius(source.origin, pane, reach),
  );

  for (let row = rowFrom; row <= rowTo; row++) {
    const py = originY + row * cell + cell / 2;
    for (let col = colFrom; col <= colTo; col++) {
      const index = row * cols + col;
      if (levels[index] === LIGHT_BRIGHT) continue;
      const px = originX + col * cell + cell / 2;
      const straight = Math.hypot(px - source.origin.x, py - source.origin.y);
      if (straight > reach) continue;
      if (!isWithinLightCone(source, { x: px, y: py })) continue;
      if (!isSegmentClear(source.origin, { x: px, y: py }, near)) continue;
      const distance = apparentLightDistance(source.origin, { x: px, y: py }, panes);
      if (distance > reach) continue;
      const level = distance <= source.brightPx ? LIGHT_BRIGHT : LIGHT_DIM;
      if (level <= levels[index]!) continue;
      levels[index] = level;
    }
  }
}
