import { Container, Graphics, RenderTexture, Sprite, Texture } from 'pixi.js';
import {
  decodeFlagRuns,
  decodeLevelRuns,
  LIGHT_BRIGHT,
  LIGHT_DIM,
  type ExplorationMask,
  type FogShapeView,
  type LightMask,
  type ScenePoint,
} from '@vtt/shared';
import { DIM_COVER_ALPHA, drawFogShape, FOG_TEXTURE_MAX_PX } from './fog-shape.js';
import type { LayerView } from './layer-view.js';
import { DESTROY_TREE } from './pixi-destroy.js';

/**
 * How much of the cover an explored cell lifts (stage 18c).
 *
 * Not a free number: erasing with alpha `a` multiplies what is underneath by
 * `1 - a`, so a fully covered cell has to land on `DIM_COVER_ALPHA` for the
 * memory of a room and a dimly lit room to read the same. Both mean „you know
 * the shape of this but are not looking at it".
 */
const EXPLORED_ERASE_ALPHA = 1 - DIM_COVER_ALPHA;

/**
 * How many pixels of the „unlit" canvas one mask cell becomes before it is
 * blurred (stage 18c).
 *
 * The mask carries three levels, so scaling it up on its own puts two visible
 * steps in every pool of light — read at the table as two concentric rings
 * rather than as a lamp. Supersampling first and blurring after turns those
 * steps into a ramp, and it costs nothing on the wire: a whole field of view is
 * a canvas of a few hundred pixels a side.
 */
const UNLIT_SUPERSAMPLE = 6;

/**
 * Blur radius on that canvas, in supersampled pixels — a little under one cell,
 * which spreads each step across roughly two metres of map. Wider than that and
 * a torch stops having an edge at all; narrower and the rings come back.
 */
const UNLIT_BLUR_PX = 4;

/**
 * Kratki odsłonięte tylko noktowizją (etap 75): chłodna, odbarwiona zieleń pod
 * tą samą przezroczystością co półmrok — „widzisz kształty, ale nie kolory”.
 * Nie filtr na ekranie: barwi się wyłącznie to, czego bez cyberoka nie byłoby
 * widać.
 */
const NIGHT_CELL_RGB = [0x3a, 0xa8, 0x72] as const;

/** Zasłona gracza na scenie dynamicznej: ściany, światło, pamięć terenu i nadpisania MG. */
export class VisionLayer {
  /**
   * The player's field of view, composited exactly like the fog: a black sheet
   * with the polygons erased out of it.
   */
  readonly layer = new Container();
  private readonly sprite = new Sprite();
  private readonly figureSprite = new Sprite();
  private readonly figureScratch = new Container();
  private readonly figureCover = new Graphics();
  private readonly figureCutout = new Graphics();
  private figureTexture: RenderTexture | null = null;
  private figurePolygons: ScenePoint[][] | null = null;
  private readonly scratch = new Container();
  private readonly cover = new Graphics();
  private readonly cutout = new Graphics();
  private texture: RenderTexture | null = null;
  /**
   * The unlit part of what this viewer can see (stage 18b): the light mask drawn
   * back over the holes the polygons punched, so only the *lit* part of the field
   * of view ends up transparent. A one-pixel-per-cell canvas scaled up with
   * linear filtering, which is what gives a light a soft edge for free.
   */
  private readonly unlitSprite = new Sprite();
  /** One pixel per mask cell — the levels as they came off the wire. */
  private unlitCellCanvas: HTMLCanvasElement | null = null;
  /** The same thing blown up and blurred; this is what the texture shows. */
  private unlitCanvas: HTMLCanvasElement | null = null;
  private unlitTexture: Texture | null = null;
  /**
   * What the party already walked (stage 18c), drawn as a partial `erase`: an
   * explored cell has its cover lifted to `DIM_COVER_ALPHA` instead of being
   * cleared, so a remembered room reads as the map seen once rather than as the
   * map being looked at. Same one-pixel-per-cell canvas trick as the unlit
   * sheet, which also gives the boundary of the memory a soft edge.
   *
   * Deliberately drawn *after* the unlit sheet: an area you have explored stays
   * on the plan even when you are standing in it in the dark. You remember the
   * shape of the room you cannot currently see.
   */
  private readonly exploredSprite = new Sprite();
  private exploredCanvas: HTMLCanvasElement | null = null;
  private exploredTexture: Texture | null = null;
  private exploration: ExplorationMask | null = null;
  /**
   * The GM's overrides over dynamic vision (stage 18c), composited last: they
   * outrank the walls, the light and the memory, exactly as they do on the
   * server when it decides which tokens a player may receive.
   */
  private readonly overridePasses: Graphics[] = [];
  overrides: FogShapeView[] = [];
  polygons: ScenePoint[][] = [];
  active = false;
  mask: LightMask | null = null;
  /** Ile kratek noktowizji ma narysowana zasłona — dla haka E2E. */
  nightCells = 0;

  constructor(private readonly view: LayerView) {
    this.figureScratch.addChild(this.figureCover, this.figureCutout);
    this.layer.addChild(this.figureSprite, this.sprite);
    // Własna grupa renderowania (#53, 03.10): przekształcenie kamery liczy wtedy
    // GPU, a nie batcher. Bez tego czworokąt zasłony rysowany na płótno z MSAA
    // miał szew na przekątnej — gracz bez figury widział przez czarną zasłonę
    // „Knajpy” nitkę mapy od rogu (0, 0) sceny. Tekstura zasłony była szczelna;
    // szew znikał też po przesunięciu sprite'a, więc to nie treść, tylko rysunek.
    this.layer.isRenderGroup = true;
    this.scratch.addChild(this.cover);
    this.scratch.addChild(this.cutout);
    // Order inside the cover: black sheet, holes for what is in view, the unlit
    // part painted back in, the party's memory lifted to a dim grey, and last
    // the GM's overrides — which win over all of it. What survives is „seen and
    // lit", „seen once", or „the GM said so".
    this.scratch.addChild(this.unlitSprite);
    this.exploredSprite.blendMode = 'erase';
    this.scratch.addChild(this.exploredSprite);
  }

  /**
   * Redraws the player's field of view (stages 18a, 18b).
   *
   * The same composite as the fog, for the same reason: a black sheet over the
   * scene with the visible polygons punched out of it by the `erase` blend
   * mode. `active` is the scene's visibility mode — with it off nothing is
   * drawn at all, while an *empty* polygon list with it on is a real answer:
   * a player with no token on the scene sees nothing.
   *
   * On a dark scene a third pass paints the unlit part back in from `mask`, so
   * what stays transparent is the intersection of „in view" and „lit". Doing it
   * as a paint-back rather than an intersection is what lets the polygons stay
   * crisp while the light keeps a soft edge — and it is the only arrangement
   * that works without the client ever holding a light's true outline.
   */
  set(polygons: ScenePoint[][], active: boolean, mask?: LightMask | null): void {
    this.polygons = polygons;
    this.active = active;
    if (mask !== undefined) this.mask = mask;
    this.redraw();
  }

  /** Map remains readable; the server uses these exact polygons for figures. */
  setFigureVision(polygons: ScenePoint[][] | null): void {
    this.figurePolygons = polygons;
    this.redrawFigures();
  }

  private redrawFigures(): void {
    const scene = this.view.scene();
    const polygons = this.figurePolygons;
    this.figureSprite.visible = !!scene && polygons !== null;
    if (!scene || !polygons) return;
    const factor = Math.max(1, Math.max(scene.width, scene.height) / FOG_TEXTURE_MAX_PX);
    const width = Math.max(1, Math.ceil(scene.width / factor));
    const height = Math.max(1, Math.ceil(scene.height / factor));
    if (
      !this.figureTexture ||
      this.figureTexture.width !== width ||
      this.figureTexture.height !== height
    ) {
      this.figureTexture?.destroy(true);
      this.figureTexture = RenderTexture.create({ width, height, antialias: true });
      this.figureSprite.texture = this.figureTexture;
    }
    this.figureScratch.scale.set(1 / factor);
    this.figureCover.clear();
    if (this.active) {
      for (const polygon of this.polygons) {
        if (polygon.length >= 3) this.figureCover.poly(polygon).fill(0x000000);
      }
      for (const shape of this.overrides) {
        if (shape.mode === 'reveal') drawFogShape(this.figureCover, shape);
      }
    } else this.figureCover.rect(0, 0, scene.width, scene.height).fill(0x000000);
    this.figureCutout.clear();
    this.figureCutout.blendMode = 'erase';
    for (const polygon of polygons) {
      if (polygon.length >= 3) this.figureCutout.poly(polygon).fill(0x000000);
    }
    this.view.render(this.figureScratch, this.figureTexture);
    this.figureSprite.alpha = DIM_COVER_ALPHA;
    this.figureSprite.position.set(0, 0);
    this.figureSprite.setSize(scene.width, scene.height);
  }

  /**
   * The party's memory of this map (stage 18c). Null is „this scene forgets",
   * which is not the same as an empty mask — a scene that remembers, walked by
   * nobody yet — but they compose identically, so nothing here has to care.
   */
  setExploration(mask: ExplorationMask | null): void {
    this.exploration = mask;
    this.redraw();
  }

  /**
   * The GM's overrides for this scene (stage 18c). They arrive on the fog
   * events, because they are painted with the fog brush, but on a dynamic scene
   * they belong to *this* sheet — the fog layer is not drawn there at all.
   */
  setOverrides(overrides: FogShapeView[]): void {
    this.overrides = overrides;
    this.redraw();
  }

  /** Composites the cover a player sees: walls, light, memory, GM overrides. */
  redraw(): void {
    this.redrawFigures();
    const scene = this.view.scene();
    const polygons = this.polygons;

    if (!scene || !this.active) {
      this.sprite.visible = false;
      this.unlitSprite.visible = false;
      this.exploredSprite.visible = false;
      return;
    }

    const factor = Math.max(1, Math.max(scene.width, scene.height) / FOG_TEXTURE_MAX_PX);
    const width = Math.max(1, Math.ceil(scene.width / factor));
    const height = Math.max(1, Math.ceil(scene.height / factor));
    if (!this.texture || this.texture.width !== width || this.texture.height !== height) {
      this.texture?.destroy(true);
      this.texture = RenderTexture.create({ width, height, antialias: true });
      this.sprite.texture = this.texture;
    }
    this.scratch.scale.set(1 / factor);

    this.cover.clear().rect(0, 0, scene.width, scene.height).fill({ color: 0x000000, alpha: 1 });
    this.cutout.clear();
    this.cutout.blendMode = 'erase';
    for (const polygon of polygons) {
      if (polygon.length < 3) continue;
      this.cutout.poly(polygon.map((point) => ({ x: point.x, y: point.y })));
      this.cutout.fill({ color: 0x000000, alpha: 1 });
    }
    this.updateUnlitSheet(this.mask);
    this.updateExploredSheet(this.exploration);
    this.drawOverrides();

    this.view.render(this.scratch, this.texture);
    this.sprite.visible = true;
    this.sprite.position.set(0, 0);
    this.sprite.setSize(scene.width, scene.height);
  }

  /**
   * Rebuilds the „unlit" sheet from a light mask.
   *
   * The mask is one byte per cell, so it lands first on a canvas of exactly that
   * size — and then goes through a supersampled blur (stage 18c). Bilinear
   * upscaling alone leaves the two boundaries between the three levels visible
   * as concentric rings around every lamp; blurring them turns the pair of steps
   * into a single ramp, which is what light actually does. The wire format is
   * untouched: this is a rendering decision, made where the pixels are.
   *
   * Both canvases and the texture are reused between pushes: at ten masks a
   * second during a drag, allocating them each time would be pure churn.
   */
  private updateUnlitSheet(mask: LightMask | null): void {
    if (!mask || mask.cols <= 0 || mask.rows <= 0) {
      this.unlitSprite.visible = false;
      this.nightCells = 0;
      return;
    }
    const width = mask.cols * UNLIT_SUPERSAMPLE;
    const height = mask.rows * UNLIT_SUPERSAMPLE;
    let canvas = this.unlitCanvas;
    if (!canvas || canvas.width !== width || canvas.height !== height) {
      canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      this.unlitCanvas = canvas;
      this.unlitTexture?.destroy(true);
      this.unlitTexture = Texture.from(canvas);
      this.unlitSprite.texture = this.unlitTexture;
    }
    const context = canvas.getContext('2d');
    if (!context) {
      this.unlitSprite.visible = false;
      return;
    }
    let cells = this.unlitCellCanvas;
    if (!cells || cells.width !== mask.cols || cells.height !== mask.rows) {
      cells = document.createElement('canvas');
      cells.width = mask.cols;
      cells.height = mask.rows;
      this.unlitCellCanvas = cells;
    }
    const cellContext = cells.getContext('2d');
    if (!cellContext) {
      this.unlitSprite.visible = false;
      return;
    }
    const levels = decodeLevelRuns(mask.runs, mask.cols * mask.rows);
    // Etap 75: kratki „tylko z noktowizji” (półmrok, którego bez cyberoka by nie było).
    const night = mask.night ? decodeLevelRuns(mask.night, levels.length) : null;
    const image = cellContext.createImageData(mask.cols, mask.rows);
    this.nightCells = 0;
    for (let i = 0; i < levels.length; i++) {
      const level = levels[i]!;
      // Black throughout (the RGB bytes stay zero); only the opacity differs,
      // which is what makes this a cover rather than a picture. Noktowizja
      // jest jedynym wyjątkiem: jej kratki barwi chłodna zieleń.
      image.data[i * 4 + 3] =
        level === LIGHT_BRIGHT ? 0 : level === LIGHT_DIM ? Math.round(DIM_COVER_ALPHA * 255) : 255;
      if (night?.[i] === 1) {
        this.nightCells++;
        image.data[i * 4] = NIGHT_CELL_RGB[0];
        image.data[i * 4 + 1] = NIGHT_CELL_RGB[1];
        image.data[i * 4 + 2] = NIGHT_CELL_RGB[2];
      }
    }
    cellContext.putImageData(image, 0, 0);

    // Blown up and blurred, so the three levels become one ramp. The blur pulls
    // transparency in from outside the canvas at its border, which is harmless:
    // the outer ring of cells lies outside the viewer's polygon, where the cover
    // underneath was never erased and is opaque on its own.
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.filter = `blur(${UNLIT_BLUR_PX}px)`;
    context.drawImage(cells, 0, 0, canvas.width, canvas.height);
    context.filter = 'none';
    this.unlitTexture?.source.update();
    this.unlitSprite.visible = true;
    this.unlitSprite.position.set(mask.x, mask.y);
    this.unlitSprite.setSize(mask.cols * mask.cell, mask.rows * mask.cell);
  }

  /**
   * Rebuilds the „already explored" sheet (stage 18c).
   *
   * A partial erase rather than a hole: `EXPLORED_ERASE_ALPHA` is chosen so a
   * fully covered cell lands exactly on `DIM_COVER_ALPHA`, the same grey the
   * light mask uses for „made out, not seen clearly". Memory and dim light
   * reading the same is the point — both mean „you know the shape of this".
   */
  private updateExploredSheet(mask: ExplorationMask | null): void {
    if (!mask || mask.cols <= 0 || mask.rows <= 0) {
      this.exploredSprite.visible = false;
      return;
    }
    let canvas = this.exploredCanvas;
    if (!canvas || canvas.width !== mask.cols || canvas.height !== mask.rows) {
      canvas = document.createElement('canvas');
      canvas.width = mask.cols;
      canvas.height = mask.rows;
      this.exploredCanvas = canvas;
      this.exploredTexture?.destroy(true);
      this.exploredTexture = Texture.from(canvas);
      this.exploredSprite.texture = this.exploredTexture;
    }
    const context = canvas.getContext('2d');
    if (!context) {
      this.exploredSprite.visible = false;
      return;
    }
    const cells = decodeFlagRuns(mask.runs, mask.cols * mask.rows);
    const image = context.createImageData(mask.cols, mask.rows);
    const strength = Math.round(EXPLORED_ERASE_ALPHA * 255);
    for (let i = 0; i < cells.length; i++) image.data[i * 4 + 3] = cells[i] ? strength : 0;
    context.putImageData(image, 0, 0);
    this.exploredTexture?.source.update();
    this.exploredSprite.visible = true;
    this.exploredSprite.position.set(0, 0);
    this.exploredSprite.setSize(mask.cols * mask.cell, mask.rows * mask.cell);
  }

  /**
   * Draws the GM's overrides into the cover (stage 18c), in paint order.
   *
   * Last word on the sheet, matching what the server already decided about the
   * tokens: `hide` is an opaque draw that no amount of light undoes, `reveal` an
   * erase that no wall undoes. Same two blend modes the fog uses, for the same
   * reason — and the same rule that the newest shape covering a point wins.
   */
  private drawOverrides(): void {
    const shapes = this.overrides;
    let pass = 0;
    for (let i = 0; i < shapes.length;) {
      const mode = shapes[i]!.mode;
      const graphics = this.overridePass(pass++);
      graphics.blendMode = mode === 'reveal' ? 'erase' : 'normal';
      while (i < shapes.length && shapes[i]!.mode === mode) {
        drawFogShape(graphics, shapes[i]!);
        i++;
      }
    }
    for (let i = pass; i < this.overridePasses.length; i++) this.overridePasses[i]!.clear();
  }

  /** Lazily grows the override blend passes and hands back a cleared one. */
  private overridePass(index: number): Graphics {
    let graphics = this.overridePasses[index];
    if (!graphics) {
      graphics = new Graphics();
      this.overridePasses[index] = graphics;
      this.scratch.addChild(graphics);
    }
    graphics.clear();
    return graphics;
  }

  destroy(): void {
    this.scratch.destroy(DESTROY_TREE);
    this.figureScratch.destroy(DESTROY_TREE);
    this.figureTexture?.destroy(true);
    this.texture?.destroy(true);
    this.texture = null;
    // The unlit sheet's texture wraps a canvas of its own, and it lives inside
    // the off-stage scratch container — so nothing above reaches it either.
    this.unlitTexture?.destroy(true);
    this.unlitTexture = null;
    this.unlitCanvas = null;
  }
}
