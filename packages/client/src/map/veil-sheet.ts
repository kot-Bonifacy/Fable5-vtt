import { Container, Graphics, RenderTexture, Sprite } from 'pixi.js';
import type { FogMode, FogShape, SceneView } from '@vtt/shared';
import type { LayerView } from './layer-view.js';
import { DESTROY_TREE } from './pixi-destroy.js';

/**
 * Longest edge of a veil's render texture. A scene is capped to this, so a
 * 4096 px map composites into 2048 px (16 MB instead of 64 MB) and the fog
 * edge picks up a soft two-pixel feather, which looks better than a hard one.
 */
const VEIL_TEXTURE_MAX_PX = 2048;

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

/**
 * Zasłona na całą scenę złożona w teksturę: mgła, pole widzenia, zasięg figur.
 * Rysuje się do `scratch` w pikselach sceny, a `compose` przelicza skalę,
 * renderuje i kładzie wynik na mapie.
 */
export class VeilSheet {
  readonly sprite = new Sprite();
  /** Off-stage container rendered into the texture; scaled down for memory. */
  readonly scratch = new Container();
  private texture: RenderTexture | null = null;

  constructor(private readonly view: LayerView) {}

  compose(scene: SceneView, alpha = 1): void {
    const factor = Math.max(1, Math.max(scene.width, scene.height) / VEIL_TEXTURE_MAX_PX);
    const width = Math.max(1, Math.ceil(scene.width / factor));
    const height = Math.max(1, Math.ceil(scene.height / factor));
    if (!this.texture || this.texture.width !== width || this.texture.height !== height) {
      this.texture?.destroy(true);
      this.texture = RenderTexture.create({ width, height, antialias: true });
      this.sprite.texture = this.texture;
    }
    this.scratch.scale.set(1 / factor);
    this.view.render(this.scratch, this.texture);
    this.sprite.visible = true;
    this.sprite.position.set(0, 0);
    this.sprite.setSize(scene.width, scene.height);
    this.sprite.alpha = alpha;
  }

  /**
   * The scratch container is off-stage, so the viewport's teardown never reaches
   * it — and its render texture is real VRAM.
   */
  destroy(): void {
    this.scratch.destroy(DESTROY_TREE);
    this.texture?.destroy(true);
    this.texture = null;
  }
}

/**
 * Pociągnięcia pędzla w kolejności malowania: jeden `Graphics` na ciąg kształtów
 * tego samego trybu, bo tryb mieszania siedzi na węźle, a nie na kształcie.
 */
export class ShapePasses {
  private readonly passes: Graphics[] = [];

  constructor(private readonly scratch: Container) {}

  /** `dress` ubiera przebieg (tryb mieszania, krycie, barwa) przed rysowaniem. */
  draw(shapes: readonly FogShape[], dress: (pass: Graphics, mode: FogMode) => void): void {
    let used = 0;
    for (let i = 0; i < shapes.length;) {
      const mode = shapes[i]!.mode;
      const graphics = this.pass(used++);
      dress(graphics, mode);
      while (i < shapes.length && shapes[i]!.mode === mode) {
        drawFogShape(graphics, shapes[i]!);
        i++;
      }
    }
    for (let i = used; i < this.passes.length; i++) this.passes[i]!.clear();
  }

  /**
   * Lazily grows the pool and hands back a cleared pass.
   *
   * Alpha and tint are reset along with the geometry: the same pool draws the
   * fog (opaque black) and the GM's override preview (tinted and translucent),
   * and a pass that kept last frame's tint would paint the fog blue.
   */
  private pass(index: number): Graphics {
    let graphics = this.passes[index];
    if (!graphics) {
      graphics = new Graphics();
      this.passes[index] = graphics;
      this.scratch.addChild(graphics);
    }
    graphics.clear();
    graphics.alpha = 1;
    graphics.tint = 0xffffff;
    return graphics;
  }
}

/** Odsłonięcie wycina zasłonę, zakrycie maluje ją z powrotem. */
export function eraseOrCover(pass: Graphics, mode: FogMode): void {
  pass.blendMode = mode === 'reveal' ? 'erase' : 'normal';
}
