import { describe, expect, it } from 'vitest';
import type { ThermalBlip } from '@vtt/shared';
import {
  THERMAL_GHOST_MS,
  liveThermalGhosts,
  nextThermalGhosts,
  rebaseThermalGhosts,
} from './map/thermal-ghosts.js';

const blip = (id: string, x = 100, y = 100): ThermalBlip => ({
  id,
  x,
  y,
  size: 'medium',
  heat: 'warm',
});

describe('„?” po sygnaturze termowizji (etap 75b)', () => {
  it('sygnatura, która zniknęła, zostawia „?” do końca następnej rundy', () => {
    const ghosts = nextThermalGhosts([], [blip('a')], [], { round: 3, now: 0 });
    expect(ghosts).toEqual([
      { id: 'a', x: 100, y: 100, size: 'medium', untilRound: 4, untilMs: null },
    ]);
    expect(liveThermalGhosts(ghosts, { round: 4, now: 0 }, [], 100)).toHaveLength(1);
    expect(liveThermalGhosts(ghosts, { round: 5, now: 0 }, [], 100)).toHaveLength(0);
  });

  it('poza walką „?” gaśnie po 10 s', () => {
    const ghosts = nextThermalGhosts([], [blip('a')], [], { round: null, now: 1000 });
    expect(
      liveThermalGhosts(ghosts, { round: null, now: 1000 + THERMAL_GHOST_MS }, [], 100),
    ).toHaveLength(1);
    expect(
      liveThermalGhosts(ghosts, { round: null, now: 1001 + THERMAL_GHOST_MS }, [], 100),
    ).toHaveLength(0);
  });

  it('sygnatura, która wróciła, zabiera swoje „?”', () => {
    const ghosts = nextThermalGhosts([], [blip('a')], [], { round: null, now: 0 });
    expect(nextThermalGhosts(ghosts, [], [blip('a', 300, 300)], { round: null, now: 1 })).toEqual(
      [],
    );
  });

  it('„?” nie widać tam, gdzie stoi widziana figura', () => {
    const ghosts = nextThermalGhosts([], [blip('a')], [], { round: null, now: 0 });
    expect(
      liveThermalGhosts(ghosts, { round: null, now: 1 }, [{ x: 130, y: 90 }], 100),
    ).toHaveLength(0);
    expect(
      liveThermalGhosts(ghosts, { round: null, now: 1 }, [{ x: 300, y: 90 }], 100),
    ).toHaveLength(1);
  });

  it('koniec walki zostawia „?” najwyżej 10 s, początek walki — do końca następnej rundy', () => {
    const inCombat = nextThermalGhosts([], [blip('a')], [], { round: 2, now: 0 });
    const after = rebaseThermalGhosts(inCombat, { round: null, now: 500 });
    expect(after[0]).toMatchObject({ untilRound: null, untilMs: 500 + THERMAL_GHOST_MS });
    const outside = nextThermalGhosts([], [blip('b')], [], { round: null, now: 0 });
    expect(rebaseThermalGhosts(outside, { round: 1, now: 5 })[0]).toMatchObject({
      untilRound: 2,
      untilMs: null,
    });
  });
});
