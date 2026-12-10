import { describe, expect, it } from 'vitest';
import {
  COVER_FADE_IN_MS,
  COVER_FADE_OUT_MS,
  COVER_LINGER_MS,
  coverRevealTarget,
  coversAtPoint,
  newCoverRevealState,
  setCoverHovered,
  stepCoverReveal,
} from './cover-reveal.js';

describe('osłony gracza pod kursorem', () => {
  it('MG widzi osłonę zawsze', () => {
    const state = newCoverRevealState(true);
    expect(state.alpha).toBe(1);
    expect(stepCoverReveal(state, 10_000, 16, true, false)).toBe(false);
    expect(state.alpha).toBe(1);
  });

  it('gracz nie widzi osłony, dopóki kursor na nią nie wejdzie', () => {
    const state = newCoverRevealState(false);
    expect(state.alpha).toBe(0);
    expect(coverRevealTarget(state, 0, false)).toBe(0);
  });

  it('pod kursorem rozjaśnia się w COVER_FADE_IN_MS i zostaje, póki kursor stoi', () => {
    const state = newCoverRevealState(false);
    setCoverHovered(state, true, 1000);
    stepCoverReveal(state, 1000, COVER_FADE_IN_MS / 2, false, false);
    expect(state.alpha).toBeCloseTo(0.5);
    stepCoverReveal(state, 1100, COVER_FADE_IN_MS, false, false);
    expect(state.alpha).toBe(1);
    // Długo po 5 s — kursor dalej nad osłoną.
    expect(coverRevealTarget(state, 1000 + COVER_LINGER_MS * 10, false)).toBe(1);
  });

  it('po zejściu kursora zostaje COVER_LINGER_MS, potem gaśnie w COVER_FADE_OUT_MS', () => {
    const state = newCoverRevealState(false);
    setCoverHovered(state, true, 0);
    stepCoverReveal(state, 0, COVER_FADE_IN_MS, false, false);
    setCoverHovered(state, false, 2000);
    expect(stepCoverReveal(state, 2000 + COVER_LINGER_MS - 1, 16, false, false)).toBe(false);
    expect(state.alpha).toBe(1);
    stepCoverReveal(state, 2000 + COVER_LINGER_MS, COVER_FADE_OUT_MS / 2, false, false);
    expect(state.alpha).toBeCloseTo(0.5);
    stepCoverReveal(state, 2000 + COVER_LINGER_MS + 400, COVER_FADE_OUT_MS, false, false);
    expect(state.alpha).toBe(0);
  });

  it('powrót kursora przed końcem odliczania trzyma osłonę', () => {
    const state = newCoverRevealState(false);
    setCoverHovered(state, true, 0);
    setCoverHovered(state, false, 100);
    setCoverHovered(state, true, 3000);
    expect(state.leftAt).toBeNull();
    expect(coverRevealTarget(state, 100 + COVER_LINGER_MS + 1, false)).toBe(1);
  });

  it('przy ograniczonym ruchu przeskakuje bez przejścia', () => {
    const state = newCoverRevealState(false);
    setCoverHovered(state, true, 0);
    stepCoverReveal(state, 0, 1, false, true);
    expect(state.alpha).toBe(1);
  });

  it('coversAtPoint znajduje osłony pod punktem, z brzegami', () => {
    const covers = [
      { id: 1, x: 0, y: 0, width: 100, height: 50 },
      { id: 2, x: 80, y: 40, width: 40, height: 40 },
    ];
    expect([...coversAtPoint(covers, { x: 90, y: 45 })].sort()).toEqual([1, 2]);
    expect([...coversAtPoint(covers, { x: 100, y: 0 })]).toEqual([1]);
    expect(coversAtPoint(covers, { x: 200, y: 200 }).size).toBe(0);
  });
});
