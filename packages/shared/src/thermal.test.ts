import { describe, expect, it } from 'vitest';
import {
  autoHeatOfToken,
  heatOfToken,
  hotUntilAfterShot,
  hotUntilAfterWreck,
  isWreck,
  raiseHotUntil,
  sanitizeHeatLevel,
  thermalBlipSizeOf,
} from './thermal.js';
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

describe('gorące ślady (etap 75c)', () => {
  it('strzelec gorący do końca następnej rundy, potem jak zwykle', () => {
    const until = hotUntilAfterShot(2);
    expect(until).toBe(3);
    const at = (round: number | null) =>
      heatOfToken({ heat: null, glyph: null, hotUntilRound: until, round });
    expect(at(2)).toBe('hot');
    expect(at(3)).toBe('hot');
    expect(at(4)).toBe('warm');
    // Poza walką ślad nic nie znaczy (koniec walki i tak go czyści).
    expect(at(null)).toBe('warm');
  });

  it('gorący ślad wygrywa z „Zimną” MG, po nim wraca ręka MG', () => {
    const owl = (round: number) =>
      heatOfToken({ heat: 'cold', glyph: 'drone', hotUntilRound: 5, round });
    expect(owl(5)).toBe('hot');
    expect(owl(6)).toBe('cold');
  });

  it('wrak stygnie runda po rundzie: trzy gorące, trzy ciepłe, potem zimny', () => {
    const until = hotUntilAfterWreck(2);
    const wreck = (round: number | null) =>
      heatOfToken({ heat: null, glyph: 'turret', wreck: true, hotUntilRound: until, round });
    expect([2, 3, 4, 5].map(wreck)).toEqual(['hot', 'hot', 'hot', 'hot']);
    expect([6, 7, 8].map(wreck)).toEqual(['warm', 'warm', 'warm']);
    expect(wreck(9)).toBe('cold');
    // Wrak bez walki (koniec walki wyczyścił ślad) — zimny.
    expect(heatOfToken({ heat: null, glyph: 'drone', wreck: true })).toBe('cold');
  });

  it('wrakiem jest tylko maszyna bez PW; nowy ślad nie skraca starego', () => {
    expect(isWreck({ glyph: 'drone', hpCurrent: 0 })).toBe(true);
    expect(isWreck({ glyph: 'robot', hpCurrent: -3 })).toBe(true);
    expect(isWreck({ glyph: 'drone', hpCurrent: 4 })).toBe(false);
    expect(isWreck({ glyph: 'camera', hpCurrent: 0 })).toBe(false);
    expect(isWreck({ glyph: null, hpCurrent: 0 })).toBe(false);
    expect(isWreck({ glyph: 'turret', hpCurrent: null })).toBe(false);
    expect(raiseHotUntil(null, 3)).toBe(3);
    expect(raiseHotUntil(6, 3)).toBe(6);
    expect(raiseHotUntil(2, 3)).toBe(3);
  });
});
