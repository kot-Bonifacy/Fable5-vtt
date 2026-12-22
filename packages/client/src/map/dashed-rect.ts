import type { Graphics } from 'pixi.js';

/**
 * A rectangle's edge in dashes — the GM's mark for „the players do not see
 * this" on a defended zone (stage 51). Pixi v8 has no dashed stroke, so each
 * side is walked in `dash` + `gap` steps.
 */
export function strokeDashedRect(
  graphics: Graphics,
  rect: { x: number; y: number; width: number; height: number },
  dash: number,
  gap: number,
  style: { color: number; width: number; alpha: number },
): void {
  const corners = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y },
    { x: rect.x + rect.width, y: rect.y + rect.height },
    { x: rect.x, y: rect.y + rect.height },
  ];
  for (let side = 0; side < 4; side++) {
    const a = corners[side]!;
    const b = corners[(side + 1) % 4]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const ux = (b.x - a.x) / length;
    const uy = (b.y - a.y) / length;
    for (let at = 0; at < length; at += dash + gap) {
      const end = Math.min(at + dash, length);
      graphics.moveTo(a.x + ux * at, a.y + uy * at).lineTo(a.x + ux * end, a.y + uy * end);
    }
  }
  graphics.stroke(style);
}
