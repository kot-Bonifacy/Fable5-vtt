import type { Rect, ScenePoint } from '@vtt/shared';

/** Gest ciągnięty od rogu do rogu: gdzie się zaczął i gdzie jest kursor. */
export interface DragSpan {
  start: ScenePoint;
  end: ScenePoint;
}

/** Gest dopiero się zaczął — oba rogi stoją w tym samym punkcie. */
export function spanAt(point: ScenePoint): DragSpan {
  return { start: point, end: { ...point } };
}

/** Prostokąt między rogami gestu, w pikselach sceny. */
export function spanRect({ start, end }: DragSpan): Rect {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}

/** Ten sam prostokąt albo `null`, gdy któryś bok jest krótszy niż `minSide`. */
export function spanRectOver(span: DragSpan, minSide: number): Rect | null {
  const rect = spanRect(span);
  return rect.width < minSide || rect.height < minSide ? null : rect;
}
