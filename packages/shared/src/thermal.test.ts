import { describe, expect, it } from 'vitest';
import { autoHeatOfToken, heatOfToken, sanitizeHeatLevel, thermalBlipSizeOf } from './thermal.js';
import { sanitizeTokenPatch } from './tokens.js';

describe('ciepło figury dla termowizji (etap 75b)', () => {
  it('samo: kamera, mina, czujnik, terminal i pojemnik zimne, reszta ciepła', () => {
    expect(autoHeatOfToken({ glyph: 'camera' })).toBe('cold');
    expect(autoHeatOfToken({ glyph: 'mine' })).toBe('cold');
    expect(autoHeatOfToken({ glyph: 'sensor' })).toBe('cold');
    expect(autoHeatOfToken({ glyph: 'terminal' })).toBe('cold');
    expect(autoHeatOfToken({ glyph: null, container: true })).toBe('cold');
    for (const glyph of ['drone', 'ground-drone', 'turret', 'robot'] as const) {
      expect(autoHeatOfToken({ glyph })).toBe('warm');
    }
    expect(autoHeatOfToken({ glyph: null })).toBe('warm');
  });

  it('ręka MG wygrywa z „samo”', () => {
    expect(heatOfToken({ heat: 'cold', glyph: 'drone' })).toBe('cold');
    expect(heatOfToken({ heat: 'hot', glyph: 'camera' })).toBe('hot');
    expect(heatOfToken({ heat: null, glyph: 'camera' })).toBe('cold');
  });

  it('rozmiar plamy: mały dron, człowiek, coś wielkiego', () => {
    expect(thermalBlipSizeOf({ size: 1, glyph: 'drone' })).toBe('small');
    expect(thermalBlipSizeOf({ size: 1, glyph: null })).toBe('medium');
    expect(thermalBlipSizeOf({ size: 2, glyph: 'drone' })).toBe('large');
  });

  it('łata figury przyjmuje poziom albo null, a odrzuca resztę', () => {
    expect(sanitizeHeatLevel('warm')).toBe('warm');
    expect(sanitizeHeatLevel(null)).toBeNull();
    expect(sanitizeHeatLevel('lava')).toBeUndefined();
    expect(sanitizeTokenPatch({ heat: 'hot' })).toEqual({ heat: 'hot' });
    expect(sanitizeTokenPatch({ heat: null })).toEqual({ heat: null });
    expect(sanitizeTokenPatch({ heat: 'lava' })).toBeNull();
  });
});
