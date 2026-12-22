import { Container, Graphics } from 'pixi.js';
import type { LightGlow, ScenePoint } from '@vtt/shared';

/**
 * A glow as the renderer wants it: the wire shape plus, for the GM, the polygon
 * the walls let its light out into (stage 18c).
 *
 * Only the GM ever carries a clip. A player is handed no wall geometry, and for
 * them the darkness cover drawn above this layer already trims whatever a lamp
 * spills round a corner — which is why the leak was only ever visible on the
 * GM's own screen.
 */
export type RenderGlow = LightGlow & { clip?: ScenePoint[] };

/**
 * Concentric rings used to fake a light's falloff. Pixi v8 can do a radial
 * gradient fill, but rings drawn additively are a) predictable across drivers
 * and b) indistinguishable from a gradient at table zoom. Ten is where the
 * banding stops being visible on a wide neon tube.
 */
const GLOW_RING_COUNT = 28;

/**
 * Peak opacity of the coloured glow at a lamp's centre.
 *
 * Deliberately low. The glow is decoration — what decides visibility is the
 * mask under it — and because the layer blends additively, a lit street with ten
 * overlapping lamps stacks all of them. Measured on the test map: 0.4 washed the
 * whole quarter out, 0.28 keeps a single lamp's colour obvious while ten of them
 * still read as separate pools of light.
 */
const GLOW_ALPHA = 0.28;

/** How far a flickering lamp's glow dips, as a fraction of its own alpha. */
const FLICKER_DEPTH = 0.22;

/** Barwny blask lamp (etap 18b) — nad figurami, pod zasłoną ciemności. */
export class GlowLayer {
  /**
   * The coloured glow of lamps this viewer can see (stage 18b) — above the
   * tokens, so a torch warms the figure holding it, and below the darkness
   * cover, which trims whatever the glow spills past a corner.
   */
  readonly layer = new Container();
  private readonly nodes: Graphics[] = [];
  /** One clip per glow — the GM's lamps are cut to what the walls let out. */
  private readonly masks: Graphics[] = [];
  private glows: RenderGlow[] = [];
  /** Ticker phase for flickering lamps — renderer-side, never a network event. */
  private flickerPhase = 0;
  private hasFlicker = false;

  /**
   * The coloured glow of the lamps this viewer can see (stage 18b).
   *
   * Additive concentric rings rather than a gradient fill: predictable on every
   * driver, and at table zoom nobody can tell. This layer is decoration — what
   * decides visibility is the mask above and the server's own filtering — so it
   * is free to be approximate.
   */
  set(glows: RenderGlow[]): void {
    this.glows = glows;
    this.hasFlicker = glows.some((glow) => glow.flicker);
    while (this.nodes.length < glows.length) {
      const node = new Graphics();
      node.blendMode = 'add';
      this.nodes.push(node);
      this.layer.addChild(node);
    }
    for (let i = 0; i < this.nodes.length; i++) {
      const node = this.nodes[i]!;
      const glow = glows[i];
      node.clear();
      const clip = this.maskFor(i);
      clip.clear();
      node.mask = null;
      if (!glow) {
        node.visible = false;
        continue;
      }
      node.visible = true;
      node.alpha = 1;
      const color = parseInt(glow.color.slice(1), 16);
      const outer = Math.max(glow.dimPx, glow.brightPx);
      if (outer <= 0) {
        node.visible = false;
        continue;
      }
      for (let ring = GLOW_RING_COUNT; ring >= 1; ring--) {
        const radius = (outer * ring) / GLOW_RING_COUNT;
        // Each ring adds the same amount, so the centre — covered by all of
        // them — ends up brightest without any per-pixel maths.
        node.circle(glow.x, glow.y, radius).fill({
          color,
          alpha: GLOW_ALPHA / GLOW_RING_COUNT,
        });
      }
      // A lamp shut inside a room must not pour colour through its walls. The
      // clip is the light's own raycast, and only the GM ever has one: a player
      // is handed no wall geometry, and for them the darkness cover above this
      // layer does the same job.
      if (glow.clip && glow.clip.length >= 3) {
        clip.poly(glow.clip.map((point: ScenePoint) => ({ x: point.x, y: point.y })));
        clip.fill({ color: 0xffffff, alpha: 1 });
        node.mask = clip;
      }
    }
  }

  /** Lazily grows the glow clip pool and hands back the one for this glow. */
  private maskFor(index: number): Graphics {
    let graphics = this.masks[index];
    if (!graphics) {
      graphics = new Graphics();
      this.masks[index] = graphics;
      this.layer.addChild(graphics);
    }
    return graphics;
  }

  /**
   * Flickering lamps, animated here rather than in the data: a candle mrugające
   * over the network would be an event per frame, and the alpha of a decorative
   * layer is exactly the kind of thing a client may decide for itself.
   */
  tick(): void {
    // A scene with no flickering lamp costs one comparison per frame.
    if (!this.hasFlicker) return;
    this.flickerPhase += 0.12;
    for (let i = 0; i < this.glows.length; i++) {
      const glow = this.glows[i]!;
      const node = this.nodes[i];
      if (!node || !glow.flicker) continue;
      // Two out-of-phase sines: irregular enough to read as a flame, cheap
      // enough to be free, and never fully dark.
      const wobble =
        Math.sin(this.flickerPhase + i) * 0.6 + Math.sin(this.flickerPhase * 2.7 + i * 1.7) * 0.4;
      node.alpha = 1 - FLICKER_DEPTH * (0.5 - wobble / 2);
    }
  }
}
