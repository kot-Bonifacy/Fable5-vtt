/**
 * Osłony gracza pokazują się dopiero pod kursorem (10.12.2026, zlecenie MG:
 * stale widoczne prostokąty psuły wygląd sceny i imersję).
 *
 * Osłona pod kursorem jest widoczna, póki kursor nad nią stoi; po zejściu
 * zostaje jeszcze `COVER_LINGER_MS`, a potem gaśnie. Rozjaśnia się szybko,
 * gaśnie wolniej. MG widzi osłony zawsze — rysuje je, edytuje i ukrywa.
 *
 * Czyste funkcje bez Pixi: renderer trzyma stan każdej osłony i co klatkę woła
 * `stepCoverReveal`.
 */

/** Jak długo osłona zostaje widoczna po zejściu z niej kursora. */
export const COVER_LINGER_MS = 5000;
/** Czas pełnego rozjaśnienia (0 → 1). */
export const COVER_FADE_IN_MS = 200;
/** Czas pełnego wygaszenia (1 → 0). */
export const COVER_FADE_OUT_MS = 600;

export interface CoverRevealState {
  /** Bieżąca nieprzezroczystość osłony, 0…1. */
  alpha: number;
  /** Czy kursor stoi teraz nad osłoną. */
  hovered: boolean;
  /** Chwila (ms) zejścia kursora z osłony; `null` — nie schodził albo stoi nad nią. */
  leftAt: number | null;
}

export function newCoverRevealState(alwaysShown: boolean): CoverRevealState {
  return { alpha: alwaysShown ? 1 : 0, hovered: false, leftAt: null };
}

/** Ku czemu osłona zmierza w chwili `now`: 1 — widać, 0 — nie widać. */
export function coverRevealTarget(
  state: CoverRevealState,
  now: number,
  alwaysShown: boolean,
): number {
  if (alwaysShown || state.hovered) return 1;
  if (state.leftAt !== null && now - state.leftAt < COVER_LINGER_MS) return 1;
  return 0;
}

/** Kursor wszedł na osłonę albo z niej zszedł. */
export function setCoverHovered(state: CoverRevealState, hovered: boolean, now: number): void {
  if (state.hovered === hovered) return;
  state.hovered = hovered;
  state.leftAt = hovered ? null : now;
}

/**
 * Jedna klatka: przesuwa `alpha` ku celowi. Zwraca, czy coś się zmieniło —
 * renderer bez zmian nie dotyka sceny. Przy ograniczonym ruchu bez przejścia.
 */
export function stepCoverReveal(
  state: CoverRevealState,
  now: number,
  dtMs: number,
  alwaysShown: boolean,
  reducedMotion: boolean,
): boolean {
  const target = coverRevealTarget(state, now, alwaysShown);
  if (state.alpha === target) return false;
  if (reducedMotion) {
    state.alpha = target;
    return true;
  }
  const step = dtMs / (target > state.alpha ? COVER_FADE_IN_MS : COVER_FADE_OUT_MS);
  state.alpha =
    target > state.alpha
      ? Math.min(target, state.alpha + step)
      : Math.max(target, state.alpha - step);
  return true;
}

/** Osłony pod punktem świata (prostokąt z brzegami włącznie). */
export function coversAtPoint<
  T extends { id: number; x: number; y: number; width: number; height: number },
>(covers: readonly T[], point: { x: number; y: number }): Set<number> {
  const ids = new Set<number>();
  for (const cover of covers) {
    if (
      point.x >= cover.x &&
      point.x <= cover.x + cover.width &&
      point.y >= cover.y &&
      point.y <= cover.y + cover.height
    ) {
      ids.add(cover.id);
    }
  }
  return ids;
}
