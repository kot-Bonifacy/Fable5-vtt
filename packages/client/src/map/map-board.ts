import { Application, Container, Graphics } from 'pixi.js';
import type { Viewport } from 'pixi-viewport';
import type { ScenePoint, SceneView, TokenSnapScene } from '@vtt/shared';
import { AimGesture } from './AimGesture.js';
import { AreaGesture } from './AreaGesture.js';
import { BackgroundLayer } from './BackgroundLayer.js';
import { ChaseGrabGesture } from './ChaseGrabGesture.js';
import { ChaseLayer } from './ChaseLayer.js';
import { CoverLayer } from './CoverLayer.js';
import { CreatureBubbles } from './CreatureBubbles.js';
import { DrawingLayer } from './DrawingLayer.js';
import { FacingGesture } from './FacingGesture.js';
import { FigureFx } from './FigureFx.js';
import { FogLayer } from './FogLayer.js';
import { FootprintTrail } from './FootprintTrail.js';
import { GlowLayer } from './GlowLayer.js';
import { GridLayer } from './GridLayer.js';
import type { LayerView } from './layer-view.js';
import { LightMarkerLayer } from './LightMarkerLayer.js';
import type { MapCallbacks } from './map-callbacks.js';
import { MapTools } from './map-tools.js';
import { MapCamera } from './MapCamera.js';
import { MapFxLayer } from './MapFxLayer.js';
import { MapPointer } from './MapPointer.js';
import { MarchGesture } from './MarchGesture.js';
import { NetPointLayer } from './NetPointLayer.js';
import { NoteLayer } from './NoteLayer.js';
import { PingLayer } from './PingLayer.js';
import { isPointCovered } from './point-in-sight.js';
import { RadarLayer } from './RadarLayer.js';
import { RangeLayer } from './RangeLayer.js';
import { RulerGesture } from './RulerGesture.js';
import { ScenePickGesture } from './ScenePickGesture.js';
import { SketchGesture } from './SketchGesture.js';
import { SmokeLayer } from './SmokeLayer.js';
import { ThermalLayer } from './ThermalLayer.js';
import { TokenDragGesture } from './TokenDragGesture.js';
import type { TokenNode } from './TokenNode.js';
import { TokenSelection } from './TokenSelection.js';
import { VisionLayer } from './VisionLayer.js';
import { WalkOrder } from './WalkOrder.js';
import { WalkPlanner } from './WalkPlanner.js';
import { WalkPreview } from './WalkPreview.js';
import { WallLayer } from './WallLayer.js';
import { ZoneLayer } from './ZoneLayer.js';

/**
 * Wspólny stan mapy i jej gesty (92f).
 *
 * Tu mieszka to, co czyta więcej niż jeden gest: scena, widz, figury i warstwy.
 * Stan samego gestu — trasa, cel, prostokąt pod palcem — ma jednego właściciela,
 * klasę tego gestu, a reszta pyta o niego przez `map.<gest>`.
 */
export class MapBoard {
  readonly app = new Application();
  viewport: Viewport | null = null;
  /** Co warstwy wiedzą o widoku — czytane na bieżąco (`layer-view.ts`). */
  private readonly view: LayerView = {
    scene: () => this.scene,
    isGm: () => this.viewerIsGm,
    viewerId: () => this.viewerId,
    scale: () => this.overlayScale(),
    render: (container, target) => this.app.renderer.render({ container, target, clear: true }),
  };
  readonly backgroundLayer = new BackgroundLayer((load) => this.events.onBackgroundLoad?.(load));
  readonly gridLayer = new GridLayer(this.view);
  readonly drawingLayer = new DrawingLayer();
  readonly coverLayer = new CoverLayer(this.view, () => this.sketch.extentRect('cover'));
  readonly smokeLayer = new SmokeLayer(this.view);
  readonly zoneLayer = new ZoneLayer(this.view, () => this.sketch.extentRect('zone'));
  readonly rangeLayer = new RangeLayer(this.view);
  readonly netPointLayer = new NetPointLayer(
    this.view,
    { armed: () => this.tools.netPoint.armed, click: (id) => this.events.onAccessPointOpen?.(id) },
    (point) => isPointCovered(point, { fog: this.fogLayer.fog, vision: this.visionLayer }),
  );
  readonly glowLayer = new GlowLayer();
  readonly fogLayer = new FogLayer(this.view, () => this.tokenNodes.values());
  readonly visionLayer = new VisionLayer(this.view);
  readonly wallLayer = new WallLayer(
    this.view,
    () => ({
      points: this.sketch.wallPoints,
      cursor: this.sketch.wallCursor,
      kind: this.tools.wall.kind,
    }),
    { armed: () => this.tools.wall.armed, click: (id) => this.walkOrder.clickOpening(id) },
  );
  readonly lightMarkerLayer = new LightMarkerLayer(this.view, {
    armed: () => this.tools.light.armed,
    click: (id) => this.events.onLightToggle?.(id),
  });
  readonly noteLayer = new NoteLayer(this.view, {
    armed: () => this.tools.notePlacing,
    click: (id) => this.events.onNoteActivate?.(id),
  });
  /** Scena pościgu (etap 65b): bieżnia zamiast tła i auta pod figurami. */
  readonly chase = new ChaseLayer();
  /** Termowizja (etap 75b): obwódki ciepła, sygnatury i „?” nad zasłoną ciemności. */
  readonly thermal = new ThermalLayer();
  /** Piki Radaru/Sonaru (etap 79h1, G10) — strzałka przy figurze posiadacza. */
  readonly radar = new RadarLayer();
  /**
   * Figury gracza leżą nad cudzymi (`zIndex`, 25.09) — stos na jednej kratce
   * jest dozwolony, a Pixi oddaje klik figurze z wierzchu, więc bez tego gracz,
   * którego figura leżała pod cudzą, nie mógł jej chwycić z mapy.
   */
  readonly tokenLayer = new Container({ sortableChildren: true });
  /**
   * Figury urządzeń przejęte w Sieci przez tego gracza (10.12) — nad zasłoną
   * widoczności. Kamera stoi w wierzchołku własnego stożka, więc pół jej
   * figury leżało pod czernią; gracz i tak ma jej dane, więc nic nie wycieka.
   */
  readonly operatedLayer = new Container({ sortableChildren: true });
  readonly dragGhost = new Graphics();
  /**
   * Shots, blasts and floating numbers (stage 27i).
   *
   * Above the figures — a muzzle flash belongs in front of the man holding the
   * gun — and below the light, the fog and the field of view, which is not a
   * detail: an effect that survived the server's filter can still be standing
   * in a corner this viewer has gone dark on, and it has to be swallowed by the
   * same sheet that swallows the floor there.
   */
  readonly fx = new MapFxLayer();
  readonly overlayLayer = new Container();
  readonly tokenNodes = new Map<string, TokenNode>();
  /** tokenId → may the local user drag it (GM or owner). */
  readonly movableTokens = new Map<string, boolean>();
  /** Figury przejęte w Sieci (70b): do zaznaczenia, ale bez uchwytu obrotu. */
  operatedTokens: ReadonlySet<string> = new Set();
  scene: SceneView | null = null;
  sceneId: string | null = null;
  destroyed = false;
  /**
   * Kto patrzy — potrzebne wyłącznie po to, żeby gracz nie łapał obrysem cudzej
   * kreski. Uzupełniane z `setTokens`, które i tak niesie te dwa pola.
   */
  viewerIsGm = false;
  viewerId: string | null = null;
  /** Whose turn it is, kept from the last token push so the pulse can find it. */
  activeTokenId: string | null = null;
  /** Dymki psa nad figurą (etap 83c2) — zdarzenia jak ping, nie stan. */
  readonly bubbles = new CreatureBubbles();

  readonly tools = new MapTools(this);
  readonly ruler = new RulerGesture(this);
  readonly sketch = new SketchGesture(this);
  readonly scenePick = new ScenePickGesture(this);
  readonly facing = new FacingGesture(this);
  readonly selection = new TokenSelection(this);
  readonly aim = new AimGesture(this);
  readonly area = new AreaGesture(this);
  readonly prints = new FootprintTrail(this);
  readonly planner = new WalkPlanner(this);
  readonly walkPreview = new WalkPreview(this);
  readonly walkOrder = new WalkOrder(this);
  readonly marching = new MarchGesture(this);
  readonly tokenDrag = new TokenDragGesture(this);
  readonly chaseGrab = new ChaseGrabGesture(this);
  readonly camera = new MapCamera(this);
  readonly pings = new PingLayer(this);
  readonly figureFx = new FigureFx(this);
  readonly pointer = new MapPointer(this);

  constructor(readonly events: MapCallbacks) {}

  /**
   * Stawia warstwy i nakładki gestów na widoku — **tu** jest ich kolejność
   * i lista tych, które nie mogą łapać kliknięć.
   */
  mount(viewport: Viewport): void {
    viewport.addChild(this.backgroundLayer.sprite);
    viewport.addChild(this.chase.road);
    viewport.addChild(this.gridLayer.graphics);
    // Public drawings are map content: they go under the tokens (a sketched
    // route must not cover a portrait) and under the fog, which therefore
    // conceals them exactly as it conceals the map they annotate.
    viewport.addChild(this.drawingLayer.layer);
    // Cover goes above the drawings and below the tokens: it is a thing in the
    // world, and things in the world do not cover the people standing at them.
    viewport.addChild(this.coverLayer.layer);
    // Smoke goes with the covers and just above them: a cloud drifts over the
    // car it was thrown at, and neither of them may hide the people standing
    // there — which is why both sit below the token layer.
    viewport.addChild(this.smokeLayer.layer);
    // Defended zones (stage 26f) go with the covers and the smoke and for the
    // same reason: the whole job of the layer is showing who is standing in one.
    viewport.addChild(this.zoneLayer.layer);
    // Auta na scenie pościgu (65b) — nad osłonami i strefami, pod figurami,
    // które w nich siedzą. Klik rozstrzyga się ze współrzędnych, jak przy osłonie.
    viewport.addChild(this.chase.layer);
    // Range rings sit under the tokens so they never hide a portrait; the
    // ruler sits above everything, because a measurement is meant to be read.
    viewport.addChild(this.rangeLayer.layer);
    // Net sockets (stage 26b) are **scenery**, so they go under the figures
    // rather than over them like the lamp handles. Not a cosmetic choice: the
    // usual thing to do with a terminal is to walk up to it, and a marker over
    // the tokens would take the click, the drag and the context menu away from
    // whoever is standing on it. Unlike a lamp, this layer is not GM-only —
    // once a Scanner has found a socket, the player has to see where to stand.
    viewport.addChild(this.netPointLayer.layer);
    viewport.addChild(this.tokenLayer);
    viewport.addChild(this.dragGhost);
    viewport.addChild(this.fx.container);
    // Light is above the tokens — a torch has to warm the figure carrying it —
    // and below the cover, which is what stops a glow leaking round a corner.
    viewport.addChild(this.glowLayer.layer);
    // Fog hides the map and everything standing on it, so it sits above the
    // tokens; the GM layer and the ruler stay readable on top of the fog.
    viewport.addChild(this.fogLayer.layer);
    // The player's field of view sits with the fog: both are the same kind of
    // cover, and a scene never runs the two at once (one visibility mode).
    viewport.addChild(this.visionLayer.layer);
    viewport.addChild(this.netPointLayer.scannedLayer);
    viewport.addChild(this.operatedLayer);
    // Sygnatury termowizji (etap 75b) — nad zasłoną ciemności, jak znaczki
    // drzwi: cały ich sens to plama w czerni.
    viewport.addChild(this.thermal.over);
    // Pik radaru (etap 79h1) — też nad zasłoną: ruch w czerni.
    viewport.addChild(this.radar.over);
    // The GM's own layer: drawings the players never receive, drawn over the
    // fog so the GM can plan through it — the same treatment as note pins.
    viewport.addChild(this.drawingLayer.gmLayer);
    // Walls are GM-only and have to stay readable over everything, including
    // the fog they usually accompany.
    viewport.addChild(this.wallLayer.layer);
    // Lamp markers keep the walls' treatment: GM-only and readable over the
    // cover, because they are edited while looking at the finished darkness.
    viewport.addChild(this.lightMarkerLayer.layer);
    viewport.addChild(this.noteLayer.layer);
    this.overlayLayer.addChild(this.ruler.graphics);
    this.overlayLayer.addChild(this.tokenDrag.moveGraphics);
    // Obrys zaznaczonej scenerii pod pierścieniem figury: jedno i drugie nigdy
    // nie świeci naraz (zaznaczenia wykluczają się wzajemnie), ale kolejność
    // ma znaczenie w chwili przełączenia.
    this.overlayLayer.addChild(this.scenePick.sceneSelectGraphics);
    // Obwódki grupy pod pierścieniem sterowanej figury: na tej jednej, która
    // jest i prowadzona, i zaznaczona, biały pierścień ma być na wierzchu.
    this.overlayLayer.addChild(this.selection.groupGraphics);
    this.overlayLayer.addChild(this.facing.selectGraphics);
    this.overlayLayer.addChild(this.aim.aimGraphics);
    // Ping ma być widoczny nad wszystkim, po to się go wysyła. Czysto malarski,
    // więc `eventMode = 'none'` — pułapka z 27i: pełnoekranowa warstwa bez tego
    // staje między kursorem a figurami i psuje trafianie w żetony.
    this.pings.layer.eventMode = 'none';
    this.overlayLayer.addChild(this.pings.layer);
    this.overlayLayer.addChild(this.bubbles.container);
    // The shaded floor goes under the route and the trail: it is the ground,
    // and everything the walk draws is a thing drawn on it.
    this.overlayLayer.addChild(this.walkPreview.reachGraphics);
    this.overlayLayer.addChild(this.marching.trailGraphics);
    this.overlayLayer.addChild(this.walkPreview.walkGraphics);
    // Ślad przebytej drogi **pod** trasą planowaną: plan jest tym, na co gracz
    // właśnie patrzy, a ślad tym, co zostało po poprzednim ruchu.
    this.overlayLayer.addChild(this.marching.fadingPrints.layer);
    this.overlayLayer.addChild(this.prints.trailPrints.layer);
    this.overlayLayer.addChild(this.walkPreview.routePrints.layer);
    this.overlayLayer.addChild(this.area.blastGraphics);
    this.overlayLayer.addChild(this.area.jumpGraphics);
    this.overlayLayer.addChild(this.sketch.drawPreview);
    viewport.addChild(this.overlayLayer);
    // Layers that are pure covering: they draw over the map and must never be
    // the thing a click lands on. Without this the darkness sheet a player has
    // over the whole scene sits between the pointer and every token on it.
    for (const layer of [
      this.backgroundLayer.sprite,
      this.gridLayer.graphics,
      this.drawingLayer.layer,
      this.drawingLayer.gmLayer,
      // Cover is drawn, never clicked *in Pixi*: a click on a car is resolved
      // from world coordinates by the caller, which holds the cover list. Left
      // interactive it would sit between the pointer and the viewport and break
      // the same hit test the covering layers broke before stage 16e.
      this.coverLayer.layer,
      this.smokeLayer.layer,
      this.zoneLayer.layer,
      this.rangeLayer.layer,
      this.dragGhost,
      this.glowLayer.layer,
      this.fogLayer.layer,
      this.visionLayer.layer,
      this.overlayLayer,
    ]) {
      layer.eventMode = 'none';
    }
  }

  /** Lewy przycisk należy do gestu — mapa pod nim nie jedzie. */
  pausePan(): void {
    this.viewport?.plugins.pause('drag');
  }

  /** Każde wyjście z gestu oddaje mapie lewy przycisk. */
  resumePan(): void {
    this.viewport?.plugins.resume('drag');
  }

  /** Punkt płótna we współrzędnych okna przeglądarki — dla menu i okienek przy kursorze. */
  toClient(global: ScenePoint): ScenePoint {
    const rect = this.app.canvas.getBoundingClientRect();
    return { x: rect.left + global.x, y: rect.top + global.y };
  }

  /**
   * Figurę prowadzi teraz ręka albo marsz: sama wie, gdzie stoi, a magazyn
   * trzyma jeszcze miejsce, w którym ostatnio widział ją serwer.
   */
  movesByHand(node: TokenNode | undefined): boolean {
    return this.tokenDrag.drag?.node === node || this.marching.march?.node === node;
  }

  /**
   * World units per screen pixel. Overlay text and line widths are multiplied
   * by it so a label stays the same size on screen at any zoom — a map drawn
   * at 4096 px is usually viewed at 0.18×, where an unscaled 18 px label would
   * render three pixels tall and be unreadable.
   */
  overlayScale(): number {
    const scale = this.viewport?.scale.x ?? 1;
    return scale > 0 ? 1 / scale : 1;
  }

  /** Figura się ruszyła — okienko w mgle idzie za nią. */
  refreshFogPeepholes(): void {
    if (this.destroyed) return;
    if (this.fogLayer.refreshPeepholes()) this.netPointLayer.refreshScanned();
  }

  /** Re-renders the overlays at the current zoom (labels are screen-sized). */
  refreshOverlays(): void {
    if (this.destroyed) return;
    // Obwódka kontrastowej siatki ma grubość w pikselach ekranu (12.09).
    if (this.gridLayer.contrast && this.scene) this.gridLayer.draw(this.scene);
    this.ruler.redraw();
    this.tokenDrag.drawMoveOverlay();
    this.facing.drawSelectionRing();
    this.selection.drawGroupRings();
    this.aim.drawAimReticle();
    this.walkPreview.drawWalkPreview();
    this.area.drawJumpTargets();
    this.walkPreview.drawReach();
    this.marching.drawTrail();
    this.rangeLayer.redraw();
    this.noteLayer.set(this.noteLayer.notes);
    this.scenePick.refreshSceneSelectOutline('note');
    this.noteLayer.setSpawn(this.noteLayer.spawn);
    // Wall handles, door glyphs and lamp handles are screen-sized, like the note
    // pins: at a typical 0.18x map zoom a world-scaled handle is a few pixels.
    this.wallLayer.draw();
    // The cover label and its body-point bar are screen-sized for the same
    // reason: the rectangle is world geometry, the reading on it is not.
    this.coverLayer.draw();
    // A cloud's label is screen-sized for the same reason a cover's is: the
    // square is world geometry, the „−4" written on it is not.
    this.smokeLayer.draw();
    // Podpis i kreski strefy też mają rozmiar ekranowy (#97).
    this.zoneLayer.draw();
    this.lightMarkerLayer.set(this.lightMarkerLayer.lights);
    this.scenePick.refreshSceneSelectOutline('light');
    // Net sockets carry a screen-sized glyph and a screen-sized label too, and
    // their hit area is measured in the same units — so they have to be redrawn
    // with the rest of the handles rather than only when the list changes.
    this.netPointLayer.set(this.netPointLayer.points);
    this.scenePick.refreshSceneSelectOutline('netpoint');
  }

  snapScene(): TokenSnapScene | null {
    const scene = this.scene;
    if (!scene) return null;
    return {
      width: scene.width,
      height: scene.height,
      gridMode: scene.gridMode,
      grid: {
        sizePx: scene.grid.sizePx,
        offsetX: scene.grid.offsetX,
        offsetY: scene.grid.offsetY,
      },
    };
  }
}
