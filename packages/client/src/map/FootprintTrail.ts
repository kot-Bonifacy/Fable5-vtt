import { Container, type Graphics, Sprite, type Texture } from 'pixi.js';
import { metresPerPixel, type ScenePoint, type SceneView } from '@vtt/shared';
import { placeFootprints } from './footprints.js';
import type { MapBoard } from './map-board.js';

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
export const FOOTPRINT_GLYPH_URL = '/icons/boot-print.svg';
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
export class FootprintPool {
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

/** Odciski butów: trasa planowana i droga przebyta. */
export class FootprintTrail {
  footprintTexture: Texture | null = null;
  /**
   * Odciski **za** figurą, która właśnie idzie albo jest ciągnięta (12.09).
   *
   * Marsz i ciągnięcie wykluczają się nawzajem — trasy pod kursorem nie ma,
   * gdy figura jest w drodze (`drawWalkPreview` wychodzi na `this.march`), a
   * `updateWalkHover` odpuszcza przy `this.drag` — więc dzielą jedną pulę.
   */
  readonly trailPrints = new FootprintPool();

  constructor(private readonly map: MapBoard) {}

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
  drawFootprints(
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
   * Za iloma metrami gruntu ta droga przestaje się mieścić w Turze — albo
   * `null`, gdy Tury nie ma (poza walką) i nic nie jest za daleko.
   *
   * Metry **gruntu**, nie budżetu: te dwie liczby rozjeżdża trudny teren
   * (`costFactor`), a ślad leży na ziemi i mierzy się ziemią.
   */
  trailOverFrom(budget: { metresLeft: number; costFactor: number } | null): number | null {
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
  drawWalkedTrail(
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
    const k = this.map.overlayScale();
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
}
