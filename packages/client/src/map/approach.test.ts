import { describe, expect, it } from 'vitest';
import { approachCandidates, reachesTarget, type ApproachTarget } from './approach.js';

// Siatka CP RED: 50 px na pole, 2 m na pole — ręka (2 m) sięga sąsiedniego pola.
const scene = {
  grid: {
    sizePx: 50,
    offsetX: 0,
    offsetY: 0,
    color: '#000',
    alpha: 1,
    visible: true,
    players: true,
  },
  metersPerSquare: 2,
};
const REACH_M = 2;

describe('reachesTarget', () => {
  const merchant: ApproachTarget = { kind: 'token', token: { x: 500, y: 500, size: 1 } };

  it('counts the neighbouring square, diagonals included, as within reach', () => {
    expect(reachesTarget({ x: 450, y: 500 }, 1, merchant, REACH_M, scene)).toBe(true);
    expect(reachesTarget({ x: 550, y: 550 }, 1, merchant, REACH_M, scene)).toBe(true);
  });

  it('refuses a square two away', () => {
    expect(reachesTarget({ x: 400, y: 500 }, 1, merchant, REACH_M, scene)).toBe(false);
  });

  it('measures a zone from the figure centre to the rectangle', () => {
    const zone: ApproachTarget = { kind: 'rect', rect: { x: 500, y: 500, width: 100, height: 50 } };
    // Środek 25 px przed krawędzią = 1 m.
    expect(reachesTarget({ x: 450, y: 500 }, 1, zone, REACH_M, scene)).toBe(true);
    // Środek 75 px przed krawędzią = 3 m.
    expect(reachesTarget({ x: 400, y: 500 }, 1, zone, REACH_M, scene)).toBe(false);
  });
});

describe('approachCandidates', () => {
  it('starts with the square next to the target on the walker side', () => {
    const target: ApproachTarget = { kind: 'token', token: { x: 500, y: 500, size: 1 } };
    const [first] = approachCandidates({ x: 100, y: 500, size: 1 }, target, REACH_M, scene);
    expect(first).toEqual({ x: 450, y: 500 });
  });

  it('never offers the target square itself and every offer reaches', () => {
    const target: ApproachTarget = { kind: 'token', token: { x: 500, y: 500, size: 1 } };
    const all = approachCandidates({ x: 100, y: 100, size: 1 }, target, REACH_M, scene);
    expect(all).toHaveLength(8);
    expect(all).not.toContainEqual({ x: 500, y: 500 });
    for (const corner of all) expect(reachesTarget(corner, 1, target, REACH_M, scene)).toBe(true);
  });

  it('keeps a walker off the grid on its own offset', () => {
    const target: ApproachTarget = { kind: 'token', token: { x: 500, y: 500, size: 1 } };
    const all = approachCandidates({ x: 110, y: 520, size: 1 }, target, REACH_M, scene);
    expect(all.length).toBeGreaterThan(0);
    for (const corner of all) {
      expect(Math.abs((corner.x - 110) % 50)).toBe(0);
      expect(Math.abs((corner.y - 520) % 50)).toBe(0);
    }
  });

  it('stays outside a zone and ends at its edge', () => {
    const rect = { x: 500, y: 500, width: 150, height: 100 };
    const target: ApproachTarget = { kind: 'rect', rect };
    const all = approachCandidates({ x: 100, y: 500, size: 1 }, target, REACH_M, scene);
    expect(all[0]).toEqual({ x: 450, y: 500 });
    for (const corner of all) {
      const inside =
        corner.x < rect.x + rect.width &&
        corner.x + 50 > rect.x &&
        corner.y < rect.y + rect.height &&
        corner.y + 50 > rect.y;
      expect(inside).toBe(false);
    }
  });

  it('walks up to the edge of a big target (decyzja MG z 20.12)', () => {
    const target: ApproachTarget = { kind: 'token', token: { x: 500, y: 500, size: 2 } };
    const all = approachCandidates({ x: 100, y: 500, size: 1 }, target, REACH_M, scene);
    expect(all[0]).toEqual({ x: 450, y: 500 });
    // Pierścień pól wokół 2×2: 12, żadne na samej figurze.
    expect(all).toHaveLength(12);
  });
});
