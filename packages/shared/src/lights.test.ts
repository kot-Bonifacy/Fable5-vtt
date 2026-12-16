import { describe, expect, it } from 'vitest';
import {
  LIGHT_BRIGHT,
  LIGHT_DARK,
  LIGHT_DIM,
  LIGHT_ROOM_FIT_MAX_M,
  LIGHT_ROOM_FIT_MIN_M,
  buildLightMask,
  decodeLevelRuns,
  fitLightToRoom,
  encodeLevelRuns,
  isPointLit,
  isWithinLightCone,
  lightLevelAt,
  lightLevelInMask,
  lightMaskCellPx,
  orderLightRadii,
  polygonsBounds,
  sanitizeDarkSight,
  sanitizeLightPatch,
  sanitizeTokenLight,
  toLightSource,
  type LightSource,
} from './lights.js';
import { computeVisionPolygon, sceneBoundsSegments, type Segment } from './vision.js';

/**
 * Stage 18b: the geometry that decides whether what a token can see is lit.
 *
 * Same shape of test as 18a — small floor plans reasoned out on paper — because
 * the question is the same one the server asks before a token goes into a
 * payload, now with a second condition on it.
 */

const BOUNDS = { width: 1000, height: 1000 };
const BORDER = sceneBoundsSegments(BOUNDS);

function lamp(x: number, y: number, brightPx: number, dimPx: number): LightSource {
  return { origin: { x, y }, brightPx, dimPx, color: '#ffffff', flicker: false };
}

describe('light in a cone (07.11, a taken camera sees in the dark)', () => {
  // Kamera w (500, 500) patrzy na wschód (90°), stożek 90°, zasięg 300 px.
  const camera: LightSource = {
    ...lamp(500, 500, 0, 300),
    cone: { facingDeg: 90, spreadDeg: 90 },
  };

  it('reaches what lies inside the cone and nothing behind or beside it', () => {
    expect(isWithinLightCone(camera, { x: 700, y: 500 })).toBe(true);
    expect(isWithinLightCone(camera, { x: 700, y: 650 })).toBe(true);
    expect(isWithinLightCone(camera, { x: 300, y: 500 })).toBe(false);
    expect(isWithinLightCone(camera, { x: 500, y: 700 })).toBe(false);
    expect(lightLevelAt({ x: 700, y: 500 }, [camera], BORDER)).toBe(LIGHT_DIM);
    expect(lightLevelAt({ x: 300, y: 500 }, [camera], BORDER)).toBe(LIGHT_DARK);
  });

  it('a lamp without a cone still lights all round', () => {
    expect(isWithinLightCone(lamp(500, 500, 0, 300), { x: 300, y: 500 })).toBe(true);
  });

  it('the mask lights only the cone', () => {
    const polygons = [computeVisionPolygon({ x: 500, y: 500 }, BORDER, null)];
    const mask = buildLightMask({
      bounds: { x: 0, y: 0, width: 1000, height: 1000 },
      cellPx: 50,
      sources: [camera],
      segments: BORDER,
      polygons,
    });
    const levels = decodeLevelRuns(mask.runs, mask.cols * mask.rows);
    const at = (x: number, y: number) =>
      levels[
        Math.floor((y - mask.y) / mask.cell) * mask.cols + Math.floor((x - mask.x) / mask.cell)
      ];
    expect(at(725, 525)).toBe(LIGHT_DIM);
    expect(at(275, 525)).toBe(LIGHT_DARK);
  });
});

describe('lightLevelAt', () => {
  it('is bright inside the bright radius, dim outside it, dark beyond the reach', () => {
    const sources = [lamp(500, 500, 100, 200)];
    expect(lightLevelAt({ x: 550, y: 500 }, sources, BORDER)).toBe(LIGHT_BRIGHT);
    expect(lightLevelAt({ x: 650, y: 500 }, sources, BORDER)).toBe(LIGHT_DIM);
    expect(lightLevelAt({ x: 750, y: 500 }, sources, BORDER)).toBe(LIGHT_DARK);
  });

  it('does not shine through a wall', () => {
    const wall: Segment = { x1: 600, y1: 400, x2: 600, y2: 600 };
    const sources = [lamp(500, 500, 300, 300)];
    // The same distance from the lamp in two directions: one into the wall's
    // shadow, one down the open side of the room.
    expect(lightLevelAt({ x: 700, y: 500 }, sources, [wall, ...BORDER])).toBe(LIGHT_DARK);
    expect(lightLevelAt({ x: 300, y: 500 }, sources, [wall, ...BORDER])).toBe(LIGHT_BRIGHT);
  });

  it('takes the brightest of several lights', () => {
    const sources = [lamp(400, 500, 50, 300), lamp(600, 500, 150, 300)];
    // 100 px from the second lamp (bright) and 100 px from the first (dim only).
    expect(lightLevelAt({ x: 500, y: 500 }, sources, BORDER)).toBe(LIGHT_BRIGHT);
  });

  it('a switched-off lamp is simply absent from the sources', () => {
    expect(isPointLit({ x: 500, y: 500 }, [], BORDER)).toBe(false);
  });

  it('lights a point standing exactly on the lamp', () => {
    // A token carrying its own torch: the origin must not blind itself the way
    // a wall hit at distance zero would.
    expect(isPointLit({ x: 500, y: 500 }, [lamp(500, 500, 100, 200)], BORDER)).toBe(true);
  });
});

describe('orderLightRadii', () => {
  it('widens the dim radius rather than rejecting an inverted pair', () => {
    expect(orderLightRadii(10, 4)).toEqual({ brightM: 10, dimM: 10 });
    expect(orderLightRadii(4, 10)).toEqual({ brightM: 4, dimM: 10 });
  });
});

describe('run-length coding', () => {
  it('round-trips a level array', () => {
    const levels = new Uint8Array([0, 0, 0, 1, 1, 2, 0]);
    const runs = encodeLevelRuns(levels);
    expect(runs).toEqual([0, 3, 1, 2, 2, 1, 0, 1]);
    expect([...decodeLevelRuns(runs, levels.length)]).toEqual([...levels]);
  });

  it('leaves the tail dark when the runs come up short', () => {
    // A malformed mask must not take the map down with it.
    expect([...decodeLevelRuns([2, 2], 5)]).toEqual([2, 2, 0, 0, 0]);
  });

  it('ignores a run with a nonsensical length', () => {
    expect([...decodeLevelRuns([2, -3, 1, 2], 4)]).toEqual([1, 1, 0, 0]);
  });

  it('encodes an empty array as no runs at all', () => {
    expect(encodeLevelRuns(new Uint8Array())).toEqual([]);
  });
});

describe('polygonsBounds', () => {
  it('is null when there is no polygon — a viewer with no token', () => {
    expect(polygonsBounds([])).toBeNull();
  });

  it('spans every polygon', () => {
    expect(
      polygonsBounds([
        [
          { x: 10, y: 20 },
          { x: 30, y: 20 },
        ],
        [
          { x: 5, y: 50 },
          { x: 40, y: 60 },
        ],
      ]),
    ).toEqual({ x: 5, y: 20, width: 35, height: 40 });
  });
});

describe('lightMaskCellPx', () => {
  it('is half a grid square — one metre on a CP RED map', () => {
    expect(lightMaskCellPx({ gridMode: 'grid', grid: gridOf(100) })).toBe(50);
  });

  it('falls back to a fixed cell on a gridless scene', () => {
    expect(lightMaskCellPx({ gridMode: 'gridless', grid: gridOf(0) })).toBe(50);
  });

  it('never goes below eight pixels, however fine the grid', () => {
    expect(lightMaskCellPx({ gridMode: 'grid', grid: gridOf(4) })).toBe(8);
  });
});

function gridOf(sizePx: number) {
  return {
    sizePx,
    offsetX: 0,
    offsetY: 0,
    color: '#000000',
    alpha: 0.35,
    visible: true,
    players: false,
  };
}

describe('buildLightMask', () => {
  /** Level of the cell containing a world point, read back out of a mask. */
  function levelAt(
    mask: ReturnType<typeof buildLightMask>,
    point: { x: number; y: number },
  ): number {
    const col = Math.floor((point.x - mask.x) / mask.cell);
    const row = Math.floor((point.y - mask.y) / mask.cell);
    if (col < 0 || row < 0 || col >= mask.cols || row >= mask.rows) return LIGHT_DARK;
    return decodeLevelRuns(mask.runs, mask.cols * mask.rows)[row * mask.cols + col]!;
  }

  const openView = [computeVisionPolygon({ x: 500, y: 500 }, BORDER, null)];

  it('describes the light levels around a lamp', () => {
    const mask = buildLightMask({
      bounds: { x: 300, y: 300, width: 400, height: 400 },
      cellPx: 50,
      sources: [lamp(500, 500, 100, 200)],
      segments: BORDER,
      polygons: openView,
    });
    expect(levelAt(mask, { x: 510, y: 510 })).toBe(LIGHT_BRIGHT);
    expect(levelAt(mask, { x: 660, y: 510 })).toBe(LIGHT_DIM);
    // Just inside the bounds but out of the lamp's reach.
    expect(levelAt(mask, { x: 310, y: 310 })).toBe(LIGHT_DARK);
  });

  it('is anchored to whole cells, so two viewers agree on where a cell is', () => {
    const first = buildLightMask({
      bounds: { x: 337, y: 337, width: 100, height: 100 },
      cellPx: 50,
      sources: [],
      segments: BORDER,
      polygons: openView,
    });
    const second = buildLightMask({
      bounds: { x: 361, y: 349, width: 100, height: 100 },
      cellPx: 50,
      sources: [],
      segments: BORDER,
      polygons: openView,
    });
    expect(first.x % first.cell).toBe(0);
    expect(second.x % second.cell).toBe(0);
    expect(first.y % first.cell).toBe(0);
  });

  it('forces every cell outside the field of view dark', () => {
    // The whole point of the representation: a lit room behind a wall must not
    // appear in the mask, because the mask would then be a floor plan.
    const wall: Segment = { x1: 600, y1: 0, x2: 600, y2: 1000 };
    const segments = [wall, ...BORDER];
    const viewer = { x: 400, y: 500 };
    const polygons = [computeVisionPolygon(viewer, segments, null)];
    const mask = buildLightMask({
      bounds: { x: 200, y: 300, width: 600, height: 400 },
      cellPx: 50,
      // A lamp on the far side of the wall, lighting its own room brightly.
      sources: [lamp(700, 500, 200, 300)],
      segments,
      polygons,
    });
    expect(levelAt(mask, { x: 700, y: 500 })).toBe(LIGHT_DARK);
    expect(levelAt(mask, { x: 750, y: 520 })).toBe(LIGHT_DARK);
  });

  it('lights the far room once the wall has a gap the viewer looks through', () => {
    // Same lamp, same viewer — only the wall changed, and now the light the
    // viewer can actually see is in the mask. This is the door-opening case.
    const segments = [
      { x1: 600, y1: 0, x2: 600, y2: 450 },
      { x1: 600, y1: 550, x2: 600, y2: 1000 },
      ...BORDER,
    ];
    const polygons = [computeVisionPolygon({ x: 400, y: 500 }, segments, null)];
    const mask = buildLightMask({
      bounds: { x: 200, y: 300, width: 600, height: 400 },
      cellPx: 50,
      sources: [lamp(700, 500, 200, 300)],
      segments,
      polygons,
    });
    expect(levelAt(mask, { x: 700, y: 500 })).toBe(LIGHT_BRIGHT);
  });

  describe('night sight (etap 75)', () => {
    const nightAt = (mask: ReturnType<typeof buildLightMask>, point: { x: number; y: number }) => {
      if (!mask.night) return 0;
      const col = Math.floor((point.x - mask.x) / mask.cell);
      const row = Math.floor((point.y - mask.y) / mask.cell);
      return decodeLevelRuns(mask.night, mask.cols * mask.rows)[row * mask.cols + col]!;
    };
    const goggles: LightSource = { ...lamp(500, 500, 0, 200), night: true };

    it('marks the cells only night sight shows, as dim — and nothing else', () => {
      const mask = buildLightMask({
        bounds: { x: 0, y: 0, width: 1000, height: 1000 },
        cellPx: 50,
        // Lampa na wschodzie świeci jasno do 100 px; noktowizja sięga 200 px.
        sources: [lamp(700, 500, 100, 100), goggles],
        segments: BORDER,
        polygons: openView,
      });
      // Zachód: tylko noktowizja — półmrok z flagą.
      expect(levelAt(mask, { x: 360, y: 510 })).toBe(LIGHT_DIM);
      expect(nightAt(mask, { x: 360, y: 510 })).toBe(1);
      // Pod lampą: prawdziwe światło, bez flagi, choć noktowizja też tam sięga.
      expect(levelAt(mask, { x: 660, y: 510 })).toBe(LIGHT_BRIGHT);
      expect(nightAt(mask, { x: 660, y: 510 })).toBe(0);
      // Poza zasięgiem obu — ciemno, bez flagi.
      expect(levelAt(mask, { x: 110, y: 110 })).toBe(LIGHT_DARK);
      expect(nightAt(mask, { x: 110, y: 110 })).toBe(0);
    });

    it('is clipped to the field of view like any light', () => {
      const wall: Segment = { x1: 400, y1: 0, x2: 400, y2: 1000 };
      const segments = [wall, ...BORDER];
      const mask = buildLightMask({
        bounds: { x: 0, y: 0, width: 1000, height: 1000 },
        cellPx: 50,
        sources: [goggles],
        segments,
        polygons: [computeVisionPolygon({ x: 500, y: 500 }, segments, null)],
      });
      expect(levelAt(mask, { x: 360, y: 510 })).toBe(LIGHT_DARK);
      expect(nightAt(mask, { x: 360, y: 510 })).toBe(0);
      expect(nightAt(mask, { x: 560, y: 510 })).toBe(1);
    });

    it('leaves the field out entirely without night sight', () => {
      const mask = buildLightMask({
        bounds: { x: 0, y: 0, width: 1000, height: 1000 },
        cellPx: 50,
        sources: [lamp(500, 500, 100, 200)],
        segments: BORDER,
        polygons: openView,
      });
      expect(mask.night).toBeUndefined();
    });
  });

  describe('światło dla zasad odczytane z maski (16.12)', () => {
    const groping: LightSource = { ...lamp(500, 500, 0, 100), felt: true };
    const goggles: LightSource = { ...lamp(500, 500, 0, 300), night: true };
    const build = (sources: LightSource[], polygons = openView) =>
      buildLightMask({
        bounds: { x: 0, y: 0, width: 1000, height: 1000 },
        cellPx: 50,
        sources,
        segments: BORDER,
        polygons,
      });

    it('krąg „po omacku” rysuje się półmrokiem, ale cel w nim stoi w ciemności', () => {
      const mask = build([groping]);
      expect(levelAt(mask, { x: 510, y: 510 })).toBe(LIGHT_DIM);
      expect(mask.night).toBeUndefined();
      expect(lightLevelInMask({ x: 525, y: 525 }, mask, openView)).toBe(LIGHT_DARK);
    });

    it('noktowizja też nie jest światłem, a lampa jest', () => {
      const mask = build([groping, goggles, lamp(700, 500, 100, 200)]);
      expect(lightLevelInMask({ x: 325, y: 525 }, mask, openView)).toBe(LIGHT_DARK);
      expect(lightLevelInMask({ x: 725, y: 525 }, mask, openView)).toBe(LIGHT_BRIGHT);
      expect(lightLevelInMask({ x: 575, y: 525 }, mask, openView)).toBe(LIGHT_DIM);
    });

    it('środek figury na rogu czterech komórek: większość, a przy remisie jaśniejszy', () => {
      // Lampa świeci do 100 px: po zachodniej stronie x=600 półmrok, po wschodniej ciemno.
      const mask = build([lamp(500, 500, 0, 100)]);
      expect(lightLevelInMask({ x: 600, y: 500 }, mask, openView)).toBe(LIGHT_DIM);
      expect(lightLevelInMask({ x: 650, y: 500 }, mask, openView)).toBe(LIGHT_DARK);
    });

    it('miejsce poza polem widzenia jest niewiadomą, nie ciemnością', () => {
      const west = [
        [
          { x: 0, y: 0 },
          { x: 500, y: 0 },
          { x: 500, y: 1000 },
          { x: 0, y: 1000 },
        ],
      ];
      const mask = build([lamp(500, 500, 400, 400)], west);
      expect(lightLevelInMask({ x: 725, y: 525 }, mask, west)).toBeNull();
      expect(lightLevelInMask({ x: 325, y: 525 }, mask, west)).toBe(LIGHT_BRIGHT);
    });
  });

  it('is entirely dark when the viewer sees nothing', () => {
    const mask = buildLightMask({
      bounds: { x: 0, y: 0, width: 200, height: 200 },
      cellPx: 50,
      sources: [lamp(100, 100, 100, 100)],
      segments: BORDER,
      polygons: [],
    });
    expect(mask.runs).toEqual([LIGHT_DARK, mask.cols * mask.rows]);
  });
});

/**
 * The stage's performance criterion, measured rather than eyeballed.
 *
 * What is timed is one complete server-side answer for one viewer on the map the
 * criterion describes — ~50 wall segments and 10 lights — because that is what
 * has to fit inside a frame for the darkness to feel attached to the token: the
 * visibility polygon plus the light mask over its bounding box. The renderer's
 * own frame rate is measured in the browser (see POSTEP.md); this is the half
 * that could plausibly blow the budget, since it runs per viewer per push.
 */
describe('performance of one viewer update', () => {
  it('computes a polygon and its light mask well inside a frame', () => {
    const segments: Segment[] = [...BORDER];
    // A floor plan: five rooms off a corridor, 50 segments in total.
    for (let room = 0; room < 5; room++) {
      const left = 100 + room * 160;
      for (const [x1, y1, x2, y2] of [
        [left, 200, left + 140, 200],
        [left + 140, 200, left + 140, 400],
        [left + 140, 400, left, 400],
        [left, 400, left, 200],
        [left, 600, left + 140, 600],
        [left + 140, 600, left + 140, 800],
        [left + 140, 800, left, 800],
        [left, 800, left, 600],
        [left, 480, left + 140, 480],
      ] as const) {
        segments.push({ x1, y1, x2, y2 });
      }
    }
    expect(segments.length).toBeGreaterThanOrEqual(49);

    const sources = Array.from({ length: 10 }, (_, i) =>
      lamp(150 + (i % 5) * 160, i < 5 ? 300 : 700, 120, 260),
    );
    const viewer = { x: 500, y: 500 };

    const runs = 30;
    const started = performance.now();
    for (let i = 0; i < runs; i++) {
      // The viewer shifts slightly so nothing can be cached between rounds.
      const origin = { x: viewer.x + i, y: viewer.y };
      const polygons = [computeVisionPolygon(origin, segments, 900)];
      const bounds = polygonsBounds(polygons)!;
      buildLightMask({ bounds, cellPx: 50, sources, segments, polygons });
    }
    const perUpdate = (performance.now() - started) / runs;
    // Logged so the number lands in the session notes, not just in a pass/fail.
    console.log(`[18b] one viewer update: ${perUpdate.toFixed(2)} ms`);
    // A frame at 60 fps is 16.7 ms and this runs once per push, not per frame,
    // so the budget is deliberately generous — it is a regression guard, not a
    // benchmark.
    expect(perUpdate).toBeLessThan(16);
  });
});

describe('toLightSource', () => {
  const scene = { grid: gridOf(100), metersPerSquare: 2 };

  it('converts metres to scene pixels through the grid scale', () => {
    const source = toLightSource({ x: 0, y: 0 }, source6and14(), scene);
    // 2 m per 100 px square → 50 px per metre.
    expect(source.brightPx).toBeCloseTo(300);
    expect(source.dimPx).toBeCloseTo(700);
  });

  function source6and14() {
    return { brightM: 6, dimM: 14, color: '#ffffff', flicker: false };
  }
});

describe('sanitizeTokenLight', () => {
  it('folds a lamp that reaches nowhere into „carries nothing"', () => {
    expect(sanitizeTokenLight({ brightM: 0, dimM: 0 })).toBeNull();
    expect(sanitizeTokenLight(null)).toBeNull();
  });

  it('defaults the colour and keeps the switch on', () => {
    expect(sanitizeTokenLight({ brightM: 4, dimM: 8 })).toEqual({
      brightM: 4,
      dimM: 8,
      color: '#ffd9a0',
      flicker: false,
      on: true,
    });
  });

  it('rejects a non-object, which is what signals a bad patch', () => {
    expect(sanitizeTokenLight('torch')).toBeUndefined();
  });

  it('orders the radii and lowercases the colour', () => {
    expect(sanitizeTokenLight({ brightM: 9, dimM: 3, color: '#FF0000', on: false })).toEqual({
      brightM: 9,
      dimM: 9,
      color: '#ff0000',
      flicker: false,
      on: false,
    });
  });
});

describe('sanitizeLightPatch', () => {
  it('drops unknown fields and keeps the known ones', () => {
    expect(sanitizeLightPatch({ x: 10.4, y: -3.6, sneaky: 1 })).toEqual({ x: 10, y: -4 });
  });

  it('rejects a malformed colour rather than silently substituting one', () => {
    // A patch is an edit the GM made; a typo has to come back as an error.
    expect(sanitizeLightPatch({ color: 'red' })).toBeNull();
  });

  it('clamps a runaway radius', () => {
    expect(sanitizeLightPatch({ dimM: 1e9 })?.dimM).toBe(200);
  });

  it('rejects a non-object', () => {
    expect(sanitizeLightPatch(42)).toBeNull();
  });
});

describe('sanitizeDarkSight', () => {
  it('accepts zero — „nothing at all without a light"', () => {
    expect(sanitizeDarkSight(0)).toBe(0);
  });

  it('clamps and rounds to one decimal', () => {
    expect(sanitizeDarkSight(2.46)).toBe(2.5);
    expect(sanitizeDarkSight(1000)).toBe(30);
    expect(sanitizeDarkSight(-5)).toBe(0);
  });

  it('is null for anything that is not a number', () => {
    expect(sanitizeDarkSight('2')).toBeNull();
  });
});

describe('fitLightToRoom', () => {
  // 2 m per 100 px square — the CP RED default, so 50 px is one metre.
  const scene = { grid: gridOf(100), metersPerSquare: 2 };

  it('measures the room it stands in, not the map', () => {
    // A 400×400 px room (8×8 m) inside a 1000×1000 scene, lamp in the middle.
    const segments: Segment[] = [
      ...sceneBoundsSegments(BOUNDS),
      { x1: 300, y1: 300, x2: 700, y2: 300 },
      { x1: 700, y1: 300, x2: 700, y2: 700 },
      { x1: 700, y1: 700, x2: 300, y2: 700 },
      { x1: 300, y1: 700, x2: 300, y2: 300 },
    ];
    const fit = fitLightToRoom({ x: 500, y: 500 }, segments, scene);
    // The far corner is 200√2 px ≈ 283 px ≈ 5.7 m away.
    expect(fit.dimM).toBeGreaterThan(5);
    expect(fit.dimM).toBeLessThan(6.5);
    // A rim of dim light rather than a hard switch at the wall.
    expect(fit.brightM).toBeLessThan(fit.dimM);
    expect(fit.brightM).toBeGreaterThan(fit.dimM / 2 - 0.5);
  });

  it('takes the far corner of an L-shaped room, because the walls block the rest', () => {
    const segments: Segment[] = [
      ...sceneBoundsSegments(BOUNDS),
      // A stub wall that makes the room an L without closing it off.
      { x1: 500, y1: 0, x2: 500, y2: 400 },
    ];
    const fit = fitLightToRoom({ x: 200, y: 600 }, segments, scene);
    // The scene corner opposite is ~1000 px ≈ 20 m; the fit reaches for it.
    expect(fit.dimM).toBeGreaterThan(15);
  });

  it('caps an open map instead of lighting the district', () => {
    const open = { width: 20000, height: 20000 };
    const fit = fitLightToRoom({ x: 10000, y: 10000 }, sceneBoundsSegments(open), scene);
    expect(fit.dimM).toBe(LIGHT_ROOM_FIT_MAX_M);
  });

  it('never comes out as nothing, however small the cupboard', () => {
    const segments: Segment[] = [
      ...sceneBoundsSegments(BOUNDS),
      { x1: 480, y1: 480, x2: 520, y2: 480 },
      { x1: 520, y1: 480, x2: 520, y2: 520 },
      { x1: 520, y1: 520, x2: 480, y2: 520 },
      { x1: 480, y1: 520, x2: 480, y2: 480 },
    ];
    const fit = fitLightToRoom({ x: 500, y: 500 }, segments, scene);
    expect(fit.dimM).toBe(LIGHT_ROOM_FIT_MIN_M);
    expect(fit.brightM).toBeGreaterThan(0);
  });
});

describe('light through a window', () => {
  // A wall across the map with a window in the middle of it.
  const wall: Segment[] = [
    { x1: 500, y1: 0, x2: 500, y2: 400 },
    { x1: 500, y1: 600, x2: 500, y2: 1000 },
  ];
  const window: Segment[] = [{ x1: 500, y1: 400, x2: 500, y2: 600 }];
  const lamp: LightSource = {
    origin: { x: 300, y: 500 },
    brightPx: 100,
    dimPx: 400,
    color: '#ffffff',
    flicker: false,
  };

  it('gets through, unlike a wall', () => {
    // 50 px past the pane, which the lamp still reaches.
    expect(lightLevelAt({ x: 550, y: 500 }, [lamp], wall, window)).not.toBe(LIGHT_DARK);
    // The same distance to the side, through the solid part: nothing.
    expect(lightLevelAt({ x: 550, y: 200 }, [lamp], wall, window)).toBe(LIGHT_DARK);
  });

  it('arrives tired: the pane costs the light half of what is left', () => {
    // The lamp is 200 px from the glass and reaches 400, so it has 200 px of
    // reach in hand — which past the pane is spent over 100 px of map.
    expect(lightLevelAt({ x: 590, y: 500 }, [lamp], wall, window)).not.toBe(LIGHT_DARK);
    expect(lightLevelAt({ x: 620, y: 500 }, [lamp], wall, window)).toBe(LIGHT_DARK);
    // Without the pane in the way the very same point is lit.
    expect(lightLevelAt({ x: 620, y: 500 }, [lamp], [], [])).not.toBe(LIGHT_DARK);
  });

  it('changes nothing on the lamp own side of the glass', () => {
    // Nothing between the lamp and a point on its own side of the wall.
    expect(lightLevelAt({ x: 350, y: 500 }, [lamp], wall, window)).toBe(LIGHT_BRIGHT);
  });

  it('shows up in the mask the same way', () => {
    const bounds = { x: 200, y: 300, width: 600, height: 400 };
    const lit = buildLightMask({
      bounds,
      cellPx: 50,
      sources: [lamp],
      segments: wall,
      polygons: [
        [
          { x: 200, y: 300 },
          { x: 800, y: 300 },
          { x: 800, y: 700 },
          { x: 200, y: 700 },
        ],
      ],
    });
    const dimmed = buildLightMask({
      bounds,
      cellPx: 50,
      sources: [lamp],
      segments: wall,
      windows: window,
      polygons: [
        [
          { x: 200, y: 300 },
          { x: 800, y: 300 },
          { x: 800, y: 700 },
          { x: 200, y: 700 },
        ],
      ],
    });
    const litCells = decodeLevelRuns(lit.runs, lit.cols * lit.rows).reduce(
      (a, b) => a + (b > 0 ? 1 : 0),
      0,
    );
    const dimmedCells = decodeLevelRuns(dimmed.runs, dimmed.cols * dimmed.rows).reduce(
      (a, b) => a + (b > 0 ? 1 : 0),
      0,
    );
    expect(dimmedCells).toBeLessThan(litCells);
    expect(dimmedCells).toBeGreaterThan(0);
  });
});
