import { Container, Graphics, Text } from 'pixi.js';
import type { ScenePoint } from '@vtt/shared';
import type { LayerView } from './layer-view.js';

/** One range band drawn as a ring around a token (stage 16). */
export interface RangeRing {
  /** Radius in scene pixels. */
  radiusPx: number;
  /** „PT 15" — printed where the ring meets the horizontal axis. */
  label: string;
}

/** Pierścienie zasięgu broni (etap 16) — pod figurami, żeby nie zasłaniały portretu. */
export class RangeLayer {
  readonly layer = new Container();
  private readonly graphics = new Graphics();
  private readonly texts: Text[] = [];
  private centre: ScenePoint | null = null;
  private rings: RangeRing[] = [];

  constructor(private readonly view: LayerView) {
    this.layer.addChild(this.graphics);
  }

  /** Draws the DV bands of a weapon as rings around a token (optional toggle). */
  set(centre: ScenePoint | null, rings: RangeRing[]): void {
    this.centre = centre;
    this.rings = rings;
    this.graphics.clear();
    for (const text of this.texts) text.destroy();
    this.texts.length = 0;
    if (!centre) return;
    const k = this.view.scale();

    for (const ring of rings) {
      this.graphics
        .circle(centre.x, centre.y, ring.radiusPx)
        .stroke({ color: 0x38bdf8, width: 2 * k, alpha: 0.45 });
      const label = new Text({
        text: ring.label,
        style: {
          fontFamily: 'system-ui, sans-serif',
          fontSize: 16,
          fill: 0x7dd3fc,
          stroke: { color: 0x0b1220, width: 4 },
        },
      });
      label.scale.set(k);
      label.position.set(centre.x + ring.radiusPx - 8 * k, centre.y - 22 * k);
      this.layer.addChild(label);
      this.texts.push(label);
    }
  }

  /** Od nowa w bieżącym zbliżeniu. */
  redraw(): void {
    this.set(this.centre, this.rings);
  }
}
