import type { Graphics } from 'pixi.js';
import type { FogShape } from '@vtt/shared';

/**
 * Longest edge of the fog render texture. A scene is capped to this, so a
 * 4096 px map composites into 2048 px (16 MB instead of 64 MB) and the fog
 * edge picks up a soft two-pixel feather, which looks better than a hard one.
 */
export const FOG_TEXTURE_MAX_PX = 2048;

/**
 * How much cover a dimly lit patch keeps (stage 18b). Between „fully lit" (no
 * cover at all) and „dark" (opaque), and close enough to the fog's own 0.55 that
 * the three states read as one family of darkness.
 */
export const DIM_COVER_ALPHA = 0.45;

/** Paints one fog shape: a round-capped band for a stroke, a box for a rect. */
export function drawFogShape(graphics: Graphics, shape: FogShape): void {
  if (shape.kind === 'rect') {
    graphics.rect(shape.x, shape.y, shape.width, shape.height).fill({ color: 0x000000, alpha: 1 });
    return;
  }
  const [first, ...rest] = shape.points;
  if (!first) return;
  // A click without a drag is one disc; anything longer is a thick polyline,
  // which is exactly the geometry `fogShapeContains` tests on the server.
  if (rest.length === 0) {
    graphics.circle(first.x, first.y, shape.radius).fill({ color: 0x000000, alpha: 1 });
    return;
  }
  graphics.moveTo(first.x, first.y);
  for (const point of rest) graphics.lineTo(point.x, point.y);
  graphics.stroke({
    color: 0x000000,
    alpha: 1,
    width: shape.radius * 2,
    cap: 'round',
    join: 'round',
  });
}
