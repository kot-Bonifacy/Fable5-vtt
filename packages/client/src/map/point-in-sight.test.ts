import { describe, expect, it } from 'vitest';
import type { FogShapeView, FogState, LightMask } from '@vtt/shared';
import { LIGHT_BRIGHT, LIGHT_DARK } from '@vtt/shared';
import { isPointCovered, type PlayerCover } from './point-in-sight.js';

const ROOM = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
];
const rect = (mode: 'reveal' | 'hide', x: number): FogShapeView =>
  ({ id: x, kind: 'rect', mode, x, y: 0, width: 50, height: 50 }) as unknown as FogShapeView;
const cover = (vision: Partial<PlayerCover['vision']>, fog: FogState | null = null) => ({
  fog,
  vision: { active: true, polygons: [ROOM], mask: null, overrides: [], ...vision },
});

describe('isPointCovered — czy gracz widzi to miejsce mapy', () => {
  it('bez mgły i pola widzenia nic nie jest zasłonięte', () => {
    expect(isPointCovered({ x: 900, y: 900 }, cover({ active: false }))).toBe(false);
  });

  it('pole widzenia: w wielokącie widać, za ścianą i bez figury — nie', () => {
    expect(isPointCovered({ x: 50, y: 50 }, cover({}))).toBe(false);
    expect(isPointCovered({ x: 150, y: 50 }, cover({}))).toBe(true);
    expect(isPointCovered({ x: 50, y: 50 }, cover({ polygons: [] }))).toBe(true);
  });

  it('ciemna kratka w polu widzenia zasłania, oświetlona — nie', () => {
    const mask: LightMask = {
      x: 0,
      y: 0,
      cell: 50,
      cols: 2,
      rows: 2,
      runs: [LIGHT_BRIGHT, 1, LIGHT_DARK, 3],
    };
    expect(isPointCovered({ x: 20, y: 20 }, cover({ mask }))).toBe(false);
    expect(isPointCovered({ x: 70, y: 20 }, cover({ mask }))).toBe(true);
  });

  it('ręczna odsłona i zakrycie MG mają ostatnie słowo, najnowsza wygrywa', () => {
    expect(isPointCovered({ x: 210, y: 10 }, cover({ overrides: [rect('reveal', 200)] }))).toBe(
      false,
    );
    expect(isPointCovered({ x: 10, y: 10 }, cover({ overrides: [rect('hide', 0)] }))).toBe(true);
    expect(
      isPointCovered({ x: 10, y: 10 }, cover({ overrides: [rect('hide', 0), rect('reveal', 0)] })),
    ).toBe(false);
  });

  it('ręczna mgła: widać tylko to, co odsłonięte', () => {
    const fog = { enabled: true, shapes: [rect('reveal', 0)] } as unknown as FogState;
    expect(isPointCovered({ x: 10, y: 10 }, cover({ active: false }, fog))).toBe(false);
    expect(isPointCovered({ x: 300, y: 10 }, cover({ active: false }, fog))).toBe(true);
  });
});
