import { Container, Graphics, Text, type FederatedPointerEvent } from 'pixi.js';
import type { HandleClicks, LayerView } from './layer-view.js';
import { dropMissing } from './pixi-destroy.js';

/**
 * One lamp handle on the GM's layer (stage 18b). Already in scene pixels — the
 * renderer never sees metres, so the grid scale stays in one place.
 */
export interface LightMarker {
  id: number;
  x: number;
  y: number;
  /** Outer reach in scene pixels — drawn as a ring, because reach is a distance. */
  radiusPx: number;
  color: string;
  enabled: boolean;
}

/** Uchwyty lamp u MG (etap 18b) — nad zasłoną, bo stawia się je, patrząc na gotową ciemność. */
export class LightMarkerLayer {
  /** Lamp markers — GM only, above the fog like the walls they usually accompany. */
  readonly layer = new Container();
  private readonly nodes = new Map<number, Container>();
  lights: LightMarker[] = [];

  constructor(
    private readonly view: LayerView,
    private readonly clicks: HandleClicks<number>,
  ) {}

  /**
   * Draws the GM's lamp markers (stage 18b). Players never receive a lamp row,
   * so for them this stays empty and the glow layer is all they see.
   *
   * Each marker carries its outer radius as a dashed-looking ring, because the
   * question a GM asks while dressing a scene is „how far does this reach?" and
   * the glow alone does not answer it once several lamps overlap.
   */
  set(lights: LightMarker[]): void {
    this.lights = lights;
    const k = this.view.scale();
    const seen = new Set<number>();

    for (const light of lights) {
      seen.add(light.id);
      let node = this.nodes.get(light.id);
      let ring: Graphics;
      if (!node) {
        node = new Container();
        ring = new Graphics();
        // Okrąg to miarka, nie uchwyt: biegnie przez figury i zjadał im kliknięcia (#99).
        ring.eventMode = 'none';
        node.addChild(ring);
        const glyph = new Text({
          text: '💡',
          style: { fontFamily: 'system-ui, sans-serif', fontSize: 20 },
        });
        glyph.anchor.set(0.5, 0.5);
        node.addChild(glyph);
        node.eventMode = 'static';
        node.cursor = 'pointer';
        node.on('pointerdown', (event: FederatedPointerEvent) => {
          if (event.button !== 0) return;
          // While a light tool is armed the click belongs to the tool: the
          // eraser has to reach the lamp under the glyph, and „place" retunes it.
          if (this.clicks.armed()) return;
          event.stopPropagation();
          this.clicks.click(light.id);
        });
        this.nodes.set(light.id, node);
        this.layer.addChild(node);
      } else {
        ring = node.children[0] as Graphics;
      }
      node.position.set(light.x, light.y);
      // The glyph is screen-sized (it is a handle), the ring is world-sized (it
      // is a distance) — so only the glyph rescales with the zoom.
      const glyph = node.children[1];
      if (glyph) glyph.scale.set(k);
      ring
        .clear()
        .circle(0, 0, light.radiusPx)
        .stroke({
          color: parseInt(light.color.slice(1), 16),
          width: 2 * k,
          alpha: light.enabled ? 0.7 : 0.25,
        });
      // A switched-off lamp is dimmed, so its state reads from across the map.
      node.alpha = light.enabled ? 1 : 0.4;
    }

    dropMissing(this.nodes, seen);
  }

  destroy(): void {
    this.nodes.clear();
  }
}
