import { describe, expect, it } from 'vitest';
import {
  RING_FLASH_DAMAGE,
  RING_FLASH_HEAL,
  RING_FLASH_MS,
  mixColor,
  ringFlashColor,
  ringFlashFrame,
  ringGradientAt,
  ringPulse,
  ringSeed,
  ringShades,
  ringSpinAngle,
} from './map/token-ring-fx.js';

/** Żywa obwódka figury w stylu „Dynamic Token Rings” (zlecenie MG, 26.11.2026). */

const hue = (c: number) => {
  const r = (c >> 16) & 0xff;
  const g = (c >> 8) & 0xff;
  const b = c & 0xff;
  return { r, g, b };
};

describe('gradient pierścienia', () => {
  it('mieszanka trzyma końce', () => {
    expect(mixColor(0x102030, 0xffffff, 0)).toBe(0x102030);
    expect(mixColor(0x102030, 0xffffff, 1)).toBe(0xffffff);
  });

  it('wróg zostaje czerwony od cienia po światło', () => {
    const shades = ringShades(0xf87171);
    for (const c of [shades.shadow, shades.base, shades.light]) {
      const { r, g, b } = hue(c);
      expect(r).toBeGreaterThan(g);
      expect(r).toBeGreaterThan(b);
    }
  });

  it('jest jedno pełne światło i cień naprzeciw niego', () => {
    expect(ringGradientAt(0)).toBeCloseTo(1, 6);
    expect(ringGradientAt(Math.PI)).toBeLessThan(0.4);
    expect(ringGradientAt(Math.PI / 2)).toBeLessThan(ringGradientAt(0));
  });
});

describe('ruch', () => {
  it('martwa figura stoi, spokojna i wroga się kręcą', () => {
    expect(ringSpinAngle('still', 0, 0.3)).toBe(ringSpinAngle('still', 9_000, 0.3));
    expect(ringSpinAngle('calm', 1_000, 0.3)).not.toBe(ringSpinAngle('calm', 0, 0.3));
  });

  it('wroga kręci się szybciej i w drugą stronę', () => {
    const calm = ringSpinAngle('calm', 1_000, 0) - ringSpinAngle('calm', 0, 0);
    const hostile = ringSpinAngle('hostile', 1_000, 0) - ringSpinAngle('hostile', 0, 0);
    expect(Math.sign(hostile)).toBe(-Math.sign(calm));
    expect(Math.abs(hostile)).toBeGreaterThan(Math.abs(calm));
  });

  it('tylko wroga oddycha poświatą', () => {
    expect(ringPulse('calm', 500, 0)).toBe(0);
    const values = [0, 500, 1_000, 1_500].map((t) => ringPulse('hostile', t, 0));
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.5);
  });

  it('ziarno jest stałe dla figury i różne między figurami', () => {
    expect(ringSeed('abc')).toBe(ringSeed('abc'));
    expect(ringSeed('abc')).not.toBe(ringSeed('abd'));
    expect(ringSeed('abc')).toBeGreaterThanOrEqual(0);
    expect(ringSeed('abc')).toBeLessThan(1);
  });
});

describe('błysk', () => {
  const at = (tint: number, hpRatio: number | null) => ({ tint, hpRatio });

  it('pierwsze narysowanie nie błyska', () => {
    expect(ringFlashColor(null, at(1, 0.5))).toBeNull();
  });

  it('rana na czerwono, leczenie na zielono, zmiana postawy nowym kolorem', () => {
    expect(ringFlashColor(at(1, 1), at(1, 0.6))).toBe(RING_FLASH_DAMAGE);
    expect(ringFlashColor(at(1, 0.6), at(1, 0.8))).toBe(RING_FLASH_HEAL);
    expect(ringFlashColor(at(1, 1), at(2, 1))).toBe(2);
    expect(ringFlashColor(at(1, 1), at(2, 0.5))).toBe(RING_FLASH_DAMAGE);
    expect(ringFlashColor(at(1, 1), at(1, 1))).toBeNull();
    expect(ringFlashColor(at(1, null), at(1, 0.5))).toBeNull();
  });

  it('gaśnie i kończy się w swoim czasie', () => {
    expect(ringFlashFrame(0)?.alpha).toBe(1);
    expect(ringFlashFrame(RING_FLASH_MS / 2)!.alpha).toBeLessThan(0.5);
    expect(ringFlashFrame(RING_FLASH_MS)).toBeNull();
  });
});
