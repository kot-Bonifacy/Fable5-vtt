import type { FogShapeView, FogState, LightMask, ScenePoint } from '@vtt/shared';
import {
  LIGHT_DARK,
  decodeLevelRuns,
  fogShapeContains,
  isPointInPolygon,
  isPointRevealed,
} from '@vtt/shared';

/**
 * Czy punkt mapy leży pod zasłoną, którą widzi gracz (12.12.2026).
 *
 * Ta sama kolejność co w kompozycie `MapRenderer.redrawVision`: ręczne odsłony
 * i zakrycia MG mają ostatnie słowo, potem pole widzenia, na końcu światło.
 * Miejsce tylko zapamiętane (odkryte wcześniej) liczy się jako zasłonięte —
 * gracz go teraz nie widzi. Służy rysunkowi (przygaszony znacznik gniazda
 * znalezionego Skanerem); o tym, co gracz dostaje, rozstrzyga serwer.
 */
export interface PlayerCover {
  fog: FogState | null;
  vision: {
    active: boolean;
    polygons: readonly (readonly ScenePoint[])[];
    mask: LightMask | null;
    overrides: readonly FogShapeView[];
  };
}

/** Rozpakowane poziomy maski — maska przychodzi rzadziej, niż pada pytanie. */
const levelsOf = new WeakMap<LightMask, Uint8Array>();

function isLit(point: ScenePoint, mask: LightMask): boolean {
  const col = Math.floor((point.x - mask.x) / mask.cell);
  const row = Math.floor((point.y - mask.y) / mask.cell);
  if (col < 0 || row < 0 || col >= mask.cols || row >= mask.rows) return false;
  let levels = levelsOf.get(mask);
  if (!levels) {
    levels = decodeLevelRuns(mask.runs, mask.cols * mask.rows);
    levelsOf.set(mask, levels);
  }
  return levels[row * mask.cols + col] !== LIGHT_DARK;
}

export function isPointCovered(point: ScenePoint, cover: PlayerCover): boolean {
  if (cover.fog?.enabled && !isPointRevealed(point, cover.fog)) return true;
  const { active, polygons, mask, overrides } = cover.vision;
  if (!active) return false;
  for (let i = overrides.length - 1; i >= 0; i--) {
    const shape = overrides[i]!;
    if (fogShapeContains(shape, point)) return shape.mode !== 'reveal';
  }
  if (!polygons.some((polygon) => isPointInPolygon(point, polygon))) return true;
  return mask !== null && !isLit(point, mask);
}
