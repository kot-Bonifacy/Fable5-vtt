import { Container, Graphics, RenderTexture, Sprite, Texture } from 'pixi.js';
import type { FogShape, FogShapeView, FogState, SceneView, TokenView } from '@vtt/shared';
import { drawFogShape, FOG_TEXTURE_MAX_PX } from './fog-shape.js';
import type { LayerView } from './layer-view.js';
import { DESTROY_TREE } from './pixi-destroy.js';
import { FOG_PEEP_CORE_RATIO, fogPeepRadius } from './token-ring.js';
import type { TokenNode } from './TokenNode.js';

/** Fog opacity for the GM — dark enough to read as fog, light enough to plan through. */
const FOG_GM_ALPHA = 0.55;

/** Bok kanwy, na której wypala się gradient okienka własnej figury (12.09). */
const FOG_PEEP_TEXTURE_PX = 256;

/** Próg przerysowania okienek, w pikselach świata — patrz `peepSignature`. */
const FOG_PEEP_STEP_PX = 2;

/**
 * What the GM's own overrides look like on the GM's screen (stage 18c). The GM
 * is never covered, so their brush has nothing to erase — it is drawn as a
 * tint instead, and only strongly enough to be unmistakable while planning.
 */
const OVERRIDE_GM_HIDE_ALPHA = 0.5;
const OVERRIDE_GM_REVEAL_ALPHA = 0.22;
const OVERRIDE_GM_REVEAL_COLOR = 0x38bdf8;

/** Ręczna mgła z okienkami własnych figur, a u MG także podgląd nadpisań na scenie dynamicznej. */
export class FogLayer {
  readonly layer = new Container();
  private readonly sprite = new Sprite();
  /** Off-stage container rendered into `texture`; scaled down for memory. */
  private readonly scratch = new Container();
  private readonly cover = new Graphics();
  /** One Graphics per run of same-mode shapes — blend mode lives on the node. */
  private readonly passes: Graphics[] = [];
  private texture: RenderTexture | null = null;
  /** Okienka własnych figur, tak jak siedzą w ostatnio złożonej mgle (12.09). */
  private peepKey = '';
  /** Gradient okienka — jedna kanwa na cały renderer, patrz `peepTexture`. */
  private peepTex: Texture | null = null;
  /** Po jednym sprite'cie na własną figurę; nadmiar chowa się, nie kasuje. */
  private readonly peepSprites: Sprite[] = [];
  fog: FogState | null = null;
  private pending: FogShape | null = null;
  private gmView = false;

  constructor(
    private readonly view: LayerView,
    private readonly figures: () => Iterable<TokenNode>,
  ) {
    this.layer.addChild(this.sprite);
    // Ta sama zasłona co pole widzenia niżej, więc i ta sama ochrona przed
    // szwem na przekątnej (#53).
    this.layer.isRenderGroup = true;
    // Scratch container: the fog is rendered into a texture at reduced scale,
    // never added to the stage.
    this.scratch.addChild(this.cover);
  }

  /**
   * Redraws the fog of war.
   *
   * The mask cannot be a Pixi mask: the shape list interleaves reveals and
   * re-covers in paint order, and no single mask geometry expresses that. So
   * the fog is composited into a render texture instead — a black sheet over
   * the whole scene, then one Graphics per run of same-mode shapes, reveals
   * drawn with the `erase` blend mode, which punches real transparency rather
   * than painting grey. The texture is deliberately coarse: fog edges gain
   * nothing from pixel precision, and a 4096 px map would otherwise cost
   * 64 MB of VRAM.
   */
  set(fog: FogState | null, pending: FogShape | null, isGm: boolean): void {
    this.fog = fog;
    this.pending = pending;
    this.gmView = isGm;
    const scene = this.view.scene();

    if (!scene || !fog) {
      this.sprite.visible = false;
      return;
    }
    // A dynamic scene draws no fog. What it may have is the GM's overrides, and
    // those are composited into the vision sheet for a player — but the GM has
    // no vision sheet, so this layer is where they get to see their own brush.
    if (!fog.enabled) {
      // Scena dynamiczna nie rysuje mgły, więc nie ma w czym wycinać okienka —
      // pole widzenia gracza i tak zaczyna się od jego własnej figury.
      this.drawPeepholes(null);
      if (isGm) {
        this.drawOverridePreview(scene, fog.overrides, pending);
      } else {
        this.sprite.visible = false;
      }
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

    // The sheet everything else is carved out of.
    this.cover.clear().rect(0, 0, scene.width, scene.height).fill({ color: 0x000000, alpha: 1 });

    const shapes: FogShape[] = pending ? [...fog.shapes, pending] : [...fog.shapes];
    let pass = 0;
    for (let i = 0; i < shapes.length;) {
      const mode = shapes[i]!.mode;
      const graphics = this.pass(pass++);
      // `erase` removes the sheet's alpha where a reveal was painted; a
      // re-cover is an ordinary opaque draw on top of it.
      graphics.blendMode = mode === 'reveal' ? 'erase' : 'normal';
      while (i < shapes.length && shapes[i]!.mode === mode) {
        drawFogShape(graphics, shapes[i]!);
        i++;
      }
    }
    // Obietnica serwera, dotrzymana wreszcie po stronie rysunku (12.09):
    // `concealedFrom` zwalnia własną figurę gracza z filtra mgły, więc ona
    // *przyjeżdża* — ale leżała pod nieprzezroczystym prześcieradłem. Okienko
    // jedzie ostatnim przebiegiem, czyli wygrywa także z zamalowaniem (`hide`):
    // to samo pierwszeństwo, które ma na serwerze.
    this.drawPeepholes(isGm ? null : scene);
    this.peepKey = this.peepSignature();
    for (let i = pass; i < this.passes.length; i++) this.passes[i]!.clear();

    this.view.render(this.scratch, this.texture);
    this.sprite.visible = true;
    this.sprite.position.set(0, 0);
    this.sprite.setSize(scene.width, scene.height);
    // The GM plans through the fog; players get the real thing.
    this.sprite.alpha = isGm ? FOG_GM_ALPHA : 1;
  }

  /**
   * Wycina w mgle okienko wokół każdej figury, którą steruje ten widz (12.09),
   * i wokół „oczu drużyny" (etap 45).
   *
   * Rysuje się tym samym `erase`, co odsłonięcie pędzlem MG, więc nie jest to
   * nowa warstwa ani nowy rodzaj mgły — jest to ten sam kompozyt, tylko ostatni
   * w kolejce. Brzeg jest rozmyty (wybór MG): rdzeń wycina się do końca,
   * a `FOG_PEEP_STEPS` pierścieni o malejącej sile rozprowadza resztę, żeby
   * okienko czytało się jak zasięg wzroku, a nie jak dziura w prześcieradle.
   *
   * MG nie dostaje okienek nigdy: on widzi mgłę prześwitującą (`FOG_GM_ALPHA`)
   * właśnie po to, żeby wiedzieć, co zakrył — a każda figura na mapie jest
   * „jego", więc wycięcia zjadłyby mu cały podgląd.
   */
  private drawPeepholes(scene: SceneView | null): void {
    let used = 0;
    if (scene && !this.view.isGm() && this.view.viewerId() !== null) {
      const grid = scene.grid.sizePx;
      for (const node of this.figures()) {
        if (!this.cutsPeephole(node.token)) continue;
        // Pozycja węzła, nie figury ze store: w trakcie marszu albo przeciągania
        // żeton wie o sobie więcej niż serwer, a okienko ma iść *z nim*.
        const extent = node.token.size * grid;
        const radius = fogPeepRadius(node.outerRadius, grid);
        const sprite = this.peepSprite(used++);
        sprite.visible = true;
        sprite.setSize(radius * 2, radius * 2);
        sprite.position.set(node.x + extent / 2, node.y + extent / 2);
        // Na wierzch całego kompozytu: fogPass dokłada się do tego samego
        // kontenera, więc bez tego świeży przebieg `hide` zamalowałby okienko.
        this.scratch.addChild(sprite);
      }
    }
    for (let i = used; i < this.peepSprites.length; i++) {
      this.peepSprites[i]!.visible = false;
    }
  }

  /** Leniwie rozbudowuje pulę sprite'ów okienka i podaje ten spod numeru. */
  private peepSprite(index: number): Sprite {
    let sprite = this.peepSprites[index];
    if (!sprite) {
      sprite = new Sprite(this.peepTexture());
      sprite.anchor.set(0.5);
      sprite.blendMode = 'erase';
      this.peepSprites[index] = sprite;
      this.scratch.addChild(sprite);
    }
    return sprite;
  }

  /**
   * Gradient, którym wycina się okienko: pełna siła w środku, gładki zanik
   * do zera na brzegu.
   *
   * Kanwa, a nie `Graphics`, i to jest cała lekcja z pierwszego podejścia:
   * rozmycie złożone z pierścieni o malejącej alfie widać jako **koncentryczne
   * okręgi** (MG odrzucił to od razu), bo każdy pierścień ma własny, ostry
   * brzeg. Radialny gradient rasteryzuje się raz, bez ani jednej krawędzi —
   * tą samą drogą (kanwa zamiast geometrii) idzie światło z 18b i pamięć mapy
   * z 18c. Jedna tekstura wystarcza wszystkim figurom, bo sprite skaluje się
   * do promienia, a profil zaniku jest ułamkiem promienia, nie metrami.
   */
  private peepTexture(): Texture {
    if (this.peepTex) return this.peepTex;
    const size = FOG_PEEP_TEXTURE_PX;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) {
      this.peepTex = Texture.WHITE;
      return this.peepTex;
    }
    const half = size / 2;
    const gradient = context.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, 'rgba(0, 0, 0, 1)');
    gradient.addColorStop(FOG_PEEP_CORE_RATIO, 'rgba(0, 0, 0, 1)');
    // Zanik po krzywej wygładzonej z obu stron (3u² − 2u³), a nie po prostej:
    // liniowy gradient zostawia widoczne załamanie dokładnie tam, gdzie się
    // zaczyna, czyli wraca okrąg — tyle że jeden.
    const steps = 12;
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const stop = FOG_PEEP_CORE_RATIO + (1 - FOG_PEEP_CORE_RATIO) * u;
      const alpha = 1 - (3 * u * u - 2 * u * u * u);
      gradient.addColorStop(stop, `rgba(0, 0, 0, ${alpha.toFixed(4)})`);
    }
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
    this.peepTex = Texture.from(canvas);
    return this.peepTex;
  }

  /**
   * Czy wokół tej figury gracz ma okienko w mgle: własna albo „oczy drużyny"
   * (etap 45) — drużyna widzi kolegę zawsze, więc i skrawek ziemi pod nim.
   */
  private cutsPeephole(token: TokenView): boolean {
    return token.ownerId === this.view.viewerId() || token.partyVision === true;
  }

  /**
   * Podpis okienek — po czym poznaje się, że mgłę trzeba złożyć od nowa.
   *
   * Pozycja jest zaokrąglona do `FOG_PEEP_STEP_PX`, bo tekstura mgły i tak jest
   * zgrubna: bez progu marsz przez pół mapy renderowałby ją co klatkę, a z nim
   * robi to mniej więcej co drugą i nikt tego nie widzi. Promień oprawy siedzi
   * w podpisie razem z pozycją, bo zmienia się z punktami wytrzymałości.
   */
  private peepSignature(): string {
    if (this.view.isGm() || this.view.viewerId() === null) return '';
    const parts: string[] = [];
    for (const node of this.figures()) {
      if (!this.cutsPeephole(node.token)) continue;
      const x = Math.round(node.x / FOG_PEEP_STEP_PX);
      const y = Math.round(node.y / FOG_PEEP_STEP_PX);
      parts.push(`${node.tokenId}:${x}:${y}:${Math.round(node.outerRadius)}`);
    }
    return parts.join('|');
  }

  /**
   * Składa mgłę od nowa, gdy okienka przestały pasować do figur (12.09).
   *
   * Woła się z trzech miejsc, bo figura rusza się na trzy sposoby: pchnięta
   * przez store (`setTokens`), ciągnięta ręką (`onDragMove`) i idąca trasą
   * (`stepMarch`). Dwa ostatnie omijają store z założenia, więc gdyby okienko
   * czekało na niego, gracz szedłby przez czerń i wracał do widoku dopiero
   * na mecie. Zwraca, czy było co składać.
   */
  refreshPeepholes(): boolean {
    if (this.gmView || !this.fog?.enabled) return false;
    if (this.peepSignature() === this.peepKey) return false;
    this.redraw();
    return true;
  }

  /**
   * The GM's view of their own overrides on a dynamic scene (stage 18c).
   *
   * Two flat tints instead of the player's composite: black where the players
   * are being kept out, blue where they are being let through. The GM is
   * planning against this, so it has to say „I painted here" rather than
   * pretend to be what a player sees — that is what the player preview button
   * of stage 17a is for.
   */
  private drawOverridePreview(
    scene: SceneView,
    overrides: FogShapeView[],
    pending: FogShape | null,
  ): void {
    const shapes: FogShape[] = pending ? [...overrides, pending] : overrides;
    if (shapes.length === 0) {
      this.sprite.visible = false;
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
    // No sheet at all here: the base is transparent and each shape adds its own
    // tint, so „reveal" is visible as itself rather than as a hole in nothing.
    this.cover.clear();

    let pass = 0;
    for (let i = 0; i < shapes.length;) {
      const mode = shapes[i]!.mode;
      const graphics = this.pass(pass++);
      graphics.blendMode = 'normal';
      graphics.alpha = mode === 'reveal' ? OVERRIDE_GM_REVEAL_ALPHA : OVERRIDE_GM_HIDE_ALPHA;
      graphics.tint = mode === 'reveal' ? OVERRIDE_GM_REVEAL_COLOR : 0x000000;
      while (i < shapes.length && shapes[i]!.mode === mode) {
        drawFogShape(graphics, shapes[i]!);
        i++;
      }
    }
    for (let i = pass; i < this.passes.length; i++) this.passes[i]!.clear();

    this.view.render(this.scratch, this.texture);
    this.sprite.visible = true;
    this.sprite.position.set(0, 0);
    this.sprite.setSize(scene.width, scene.height);
    this.sprite.alpha = 1;
  }

  /**
   * Lazily grows the pool of blend passes and hands back a cleared one.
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

  /** Ta sama mgła od nowa — scena zmieniła rozmiar. */
  redraw(): void {
    this.set(this.fog, this.pending, this.gmView);
  }

  hide(): void {
    this.sprite.visible = false;
  }

  /**
   * The fog scratch container is off-stage, so the viewport's teardown never
   * reaches it — and its render texture is real VRAM.
   */
  destroy(): void {
    this.peepTex?.destroy(true);
    this.peepTex = null;
    this.scratch.destroy(DESTROY_TREE);
    this.texture?.destroy(true);
    this.texture = null;
  }
}
