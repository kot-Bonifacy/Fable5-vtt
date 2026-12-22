import { Container, Graphics, Text } from 'pixi.js';
import { smokeSidePx, type SmokeView } from '@vtt/shared';
import type { LayerView } from './layer-view.js';

/**
 * Smoke (stage 16h). Deliberately close to the cover grey and deliberately
 * softer: both are „the world got in the way", and the difference between them
 * is that one has an edge you can lean on and the other does not.
 */
const SMOKE_FILL_COLOR = 0x9aa3ad;

const SMOKE_STROKE_COLOR = 0xd7dce2;

/**
 * The smoke layer (stage 16h) — drawn for everybody, like the covers.
 *
 * A cloud has to read as „the ground here is worse" and not as „something is
 * standing here", so it is a soft grey square with a dashed edge and no bar,
 * no label box and no outline weight. It sits *under* the tokens: a figure in
 * smoke is still a figure, and burying it would cost the one thing the layer
 * exists to show — who is inside.
 */ export class SmokeLayer {
  readonly layer = new Container();
  private readonly graphics = new Graphics();
  /** One label per cloud („Dym −4"), kept in step with the rows. */
  private readonly labels = new Map<number, Text>();
  private smoke: SmokeView[] = [];

  constructor(private readonly view: LayerView) {
    this.layer.addChild(this.graphics);
  }

  set(smoke: SmokeView[]): void {
    this.smoke = smoke;
    this.draw();
  }

  draw(): void {
    const k = this.view.scale();
    this.graphics.clear();
    const seen = new Set<number>();

    const scene = this.view.scene();
    for (const cloud of this.smoke) {
      seen.add(cloud.id);
      const side = scene ? smokeSidePx(cloud, scene) : 0;
      if (side <= 0) continue;
      const x = cloud.x - side / 2;
      const y = cloud.y - side / 2;
      this.graphics
        .rect(x, y, side, side)
        .fill({ color: SMOKE_FILL_COLOR, alpha: 0.42 })
        .stroke({ color: SMOKE_STROKE_COLOR, width: 2 * k, alpha: 0.6 });

      let label = this.labels.get(cloud.id);
      if (!label) {
        label = new Text({
          text: '',
          style: {
            fontFamily: 'system-ui, sans-serif',
            fontSize: 14,
            fill: 0xe6e8ec,
            stroke: { color: 0x000000, width: 3 },
          },
        });
        label.anchor.set(0.5, 0.5);
        this.labels.set(cloud.id, label);
        this.layer.addChild(label);
      }
      // The penalty is the whole point of the square, so it is on the square.
      label.text = `${cloud.name} ${cloud.penalty}`;
      label.scale.set(k);
      label.alpha = 0.75;
      label.position.set(cloud.x, cloud.y);
    }

    for (const [id, label] of this.labels) {
      if (seen.has(id)) continue;
      this.labels.delete(id);
      label.destroy();
    }
  }
}
