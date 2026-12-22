import {
  Assets,
  Cache,
  type Container,
  type FederatedPointerEvent,
  Text,
  type Texture,
} from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import {
  type ChaseObstacleView,
  type CoverView,
  type DefenseZoneView,
  type DrawingView,
  type ExplorationMask,
  type FogShape,
  type FogShapeView,
  type FogState,
  type LightMask,
  type MapFxEffect,
  type MapNoteView,
  type Rect,
  type SceneObjectRef,
  type ScenePoint,
  type SceneVehicleView,
  type SceneView,
  type SmokeView,
  type ThermalBlip,
  type ThermalTokenHeat,
  type TokenGlyph,
  tokenHpShare,
  type TokenView,
  type WalkPassable,
  type WalkStep,
  type WallView,
} from '@vtt/shared';
import type { ChaseGhost } from '../stores/chaseStore.js';
import type { AreaPreview, JumpTargets } from './AreaGesture.js';
import { PLAYER_VIEW_SQUARES_AROUND } from './camera.js';
import { FOOTPRINT_GLYPH_URL } from './FootprintTrail.js';
import { DRAG_CLICK_GRACE_MS } from './gesture-limits.js';
import type { RenderGlow } from './GlowLayer.js';
import type { LightMarker } from './LightMarkerLayer.js';
import { MapBoard } from './map-board.js';
import { MapCallbacks } from './map-callbacks.js';
import type {
  AccessPointSettings,
  CoverSettings,
  DrawSettings,
  FogBrushSettings,
  LightSettings,
  WallSettings,
  ZoneSettings,
} from './map-tools.js';
import { MAX_ZOOM, MIN_ZOOM } from './MapCamera.js';
import { isTokenTarget } from './MapPointer.js';
import type { MarchLanding } from './march-landing.js';
import type { AccessPointMarker } from './NetPointLayer.js';
import { DESTROY_TREE, releasePooledGraphicsData } from './pixi-destroy.js';
import type { RangeRing } from './RangeLayer.js';
import type { RulerLine } from './RulerGesture.js';
import type { SelectionChange } from './selection-change.js';
import type { ThermalGhost } from './thermal-ghosts.js';
import { furnitureRadius } from './token-ring.js';
import { TokenNode, type TokenNodeCtx } from './TokenNode.js';
import type { MoveAllowance } from './WalkPlanner.js';

export type {
  AccessPointMarker,
  LightMarker,
  MoveAllowance,
  RangeRing,
  RenderGlow,
  RulerLine,
  SelectionChange,
};

export class MapRenderer extends MapCallbacks {
  private readonly map = new MapBoard(this);

  /** Płótno z nasłuchem `pointerleave` (zdejmowany w `destroy`). */
  private leaveCanvas: HTMLCanvasElement | null = null;

  async init(host: HTMLElement): Promise<void> {
    await this.map.app.init({ resizeTo: host, backgroundAlpha: 0, antialias: true });
    // React StrictMode may unmount while init is in flight.
    if (this.map.destroyed) {
      this.map.app.destroy(true, DESTROY_TREE);
      return;
    }
    host.appendChild(this.map.app.canvas);
    this.map.camera.watchHostSize(host);
    // Fire and forget: both the route and the trail behind a figure fall back
    // to a line, so a missing or slow glyph must not hold the map up. The first
    // route drawn after it lands gets the prints.
    void Assets.load<Texture>(FOOTPRINT_GLYPH_URL)
      .then((texture) => {
        if (this.map.destroyed) return;
        this.map.prints.footprintTexture = texture;
        this.map.walkPreview.drawWalkPreview();
      })
      .catch(() => {
        // Brak pliku zostawia same kreski — trasa i ślad nadal mówią, co muszą.
      });

    const viewport = new Viewport({
      events: this.map.app.renderer.events,
      ticker: this.map.app.ticker,
      screenWidth: host.clientWidth,
      screenHeight: host.clientHeight,
    });
    viewport
      .drag({ mouseButtons: 'left-middle' })
      .wheel()
      .pinch()
      .decelerate({ friction: 0.9 })
      .clampZoom({ minScale: MIN_ZOOM, maxScale: MAX_ZOOM });
    viewport.addChild(this.map.backgroundLayer.sprite);
    viewport.addChild(this.map.chase.road);
    viewport.addChild(this.map.gridLayer.graphics);
    // Public drawings are map content: they go under the tokens (a sketched
    // route must not cover a portrait) and under the fog, which therefore
    // conceals them exactly as it conceals the map they annotate.
    viewport.addChild(this.map.drawingLayer.layer);
    // Cover goes above the drawings and below the tokens: it is a thing in the
    // world, and things in the world do not cover the people standing at them.
    viewport.addChild(this.map.coverLayer.layer);
    // Smoke goes with the covers and just above them: a cloud drifts over the
    // car it was thrown at, and neither of them may hide the people standing
    // there — which is why both sit below the token layer.
    viewport.addChild(this.map.smokeLayer.layer);
    // Defended zones (stage 26f) go with the covers and the smoke and for the
    // same reason: the whole job of the layer is showing who is standing in one.
    viewport.addChild(this.map.zoneLayer.layer);
    // Auta na scenie pościgu (65b) — nad osłonami i strefami, pod figurami,
    // które w nich siedzą. Klik rozstrzyga się ze współrzędnych, jak przy osłonie.
    viewport.addChild(this.map.chase.layer);
    // Range rings sit under the tokens so they never hide a portrait; the
    // ruler sits above everything, because a measurement is meant to be read.
    viewport.addChild(this.map.rangeLayer.layer);
    // Net sockets (stage 26b) are **scenery**, so they go under the figures
    // rather than over them like the lamp handles. Not a cosmetic choice: the
    // usual thing to do with a terminal is to walk up to it, and a marker over
    // the tokens would take the click, the drag and the context menu away from
    // whoever is standing on it. Unlike a lamp, this layer is not GM-only —
    // once a Scanner has found a socket, the player has to see where to stand.
    viewport.addChild(this.map.netPointLayer.layer);
    viewport.addChild(this.map.tokenLayer);
    viewport.addChild(this.map.dragGhost);
    viewport.addChild(this.map.fx.container);
    // Light is above the tokens — a torch has to warm the figure carrying it —
    // and below the cover, which is what stops a glow leaking round a corner.
    viewport.addChild(this.map.glowLayer.layer);
    // Fog hides the map and everything standing on it, so it sits above the
    // tokens; the GM layer and the ruler stay readable on top of the fog.
    viewport.addChild(this.map.fogLayer.layer);
    // The player's field of view sits with the fog: both are the same kind of
    // cover, and a scene never runs the two at once (one visibility mode).
    viewport.addChild(this.map.visionLayer.layer);
    viewport.addChild(this.map.netPointLayer.scannedLayer);
    viewport.addChild(this.map.operatedLayer);
    // Sygnatury termowizji (etap 75b) — nad zasłoną ciemności, jak znaczki
    // drzwi: cały ich sens to plama w czerni.
    viewport.addChild(this.map.thermal.over);
    // Pik radaru (etap 79h1) — też nad zasłoną: ruch w czerni.
    viewport.addChild(this.map.radar.over);
    // The GM's own layer: drawings the players never receive, drawn over the
    // fog so the GM can plan through it — the same treatment as note pins.
    viewport.addChild(this.map.drawingLayer.gmLayer);
    // Walls are GM-only and have to stay readable over everything, including
    // the fog they usually accompany.
    viewport.addChild(this.map.wallLayer.layer);
    // Lamp markers keep the walls' treatment: GM-only and readable over the
    // cover, because they are edited while looking at the finished darkness.
    viewport.addChild(this.map.lightMarkerLayer.layer);
    viewport.addChild(this.map.noteLayer.layer);
    this.map.overlayLayer.addChild(this.map.ruler.rulerGraphics);
    this.map.overlayLayer.addChild(this.map.tokenDrag.moveGraphics);
    // Obrys zaznaczonej scenerii pod pierścieniem figury: jedno i drugie nigdy
    // nie świeci naraz (zaznaczenia wykluczają się wzajemnie), ale kolejność
    // ma znaczenie w chwili przełączenia.
    this.map.overlayLayer.addChild(this.map.scenePick.sceneSelectGraphics);
    // Obwódki grupy pod pierścieniem sterowanej figury: na tej jednej, która
    // jest i prowadzona, i zaznaczona, biały pierścień ma być na wierzchu.
    this.map.overlayLayer.addChild(this.map.selection.groupGraphics);
    this.map.overlayLayer.addChild(this.map.facing.selectGraphics);
    this.map.overlayLayer.addChild(this.map.aim.aimGraphics);
    // Ping ma być widoczny nad wszystkim, po to się go wysyła. Czysto malarski,
    // więc `eventMode = 'none'` — pułapka z 27i: pełnoekranowa warstwa bez tego
    // staje między kursorem a figurami i psuje trafianie w żetony.
    this.map.pings.pingLayer.eventMode = 'none';
    this.map.overlayLayer.addChild(this.map.pings.pingLayer);
    this.map.overlayLayer.addChild(this.map.bubbles.container);
    // The shaded floor goes under the route and the trail: it is the ground,
    // and everything the walk draws is a thing drawn on it.
    this.map.overlayLayer.addChild(this.map.walkPreview.reachGraphics);
    this.map.overlayLayer.addChild(this.map.marching.trailGraphics);
    this.map.overlayLayer.addChild(this.map.walkPreview.walkGraphics);
    // Ślad przebytej drogi **pod** trasą planowaną: plan jest tym, na co gracz
    // właśnie patrzy, a ślad tym, co zostało po poprzednim ruchu.
    this.map.overlayLayer.addChild(this.map.marching.fadingPrints.layer);
    this.map.overlayLayer.addChild(this.map.prints.trailPrints.layer);
    this.map.overlayLayer.addChild(this.map.walkPreview.routePrints.layer);
    this.map.overlayLayer.addChild(this.map.area.blastGraphics);
    this.map.overlayLayer.addChild(this.map.area.jumpGraphics);
    this.map.overlayLayer.addChild(this.map.sketch.drawPreview);
    viewport.addChild(this.map.overlayLayer);
    // Layers that are pure covering: they draw over the map and must never be
    // the thing a click lands on. Without this the darkness sheet a player has
    // over the whole scene sits between the pointer and every token on it.
    for (const layer of [
      this.map.backgroundLayer.sprite,
      this.map.gridLayer.graphics,
      this.map.drawingLayer.layer,
      this.map.drawingLayer.gmLayer,
      // Cover is drawn, never clicked *in Pixi*: a click on a car is resolved
      // from world coordinates by the caller, which holds the cover list. Left
      // interactive it would sit between the pointer and the viewport and break
      // the same hit test the covering layers broke before stage 16e.
      this.map.coverLayer.layer,
      this.map.smokeLayer.layer,
      this.map.zoneLayer.layer,
      this.map.rangeLayer.layer,
      this.map.dragGhost,
      this.map.glowLayer.layer,
      this.map.fogLayer.layer,
      this.map.visionLayer.layer,
      this.map.overlayLayer,
    ]) {
      layer.eventMode = 'none';
    }
    this.map.app.stage.addChild(viewport);
    this.map.viewport = viewport;
    this.map.app.ticker.add(this.tickFlicker);
    this.map.app.ticker.add(this.map.marching.tickMarch);
    this.map.app.ticker.add(this.map.marching.tickTrail);
    this.map.app.ticker.add(this.tickTurn);
    this.map.app.ticker.add(this.tickRings);
    this.map.app.ticker.add(this.tickThermal);
    this.map.app.ticker.add(this.tickRadar);
    this.map.app.ticker.add(this.tickFx);
    this.map.app.ticker.add(this.map.pings.tickPing);
    this.map.app.ticker.add(this.tickBubbles);
    this.map.app.ticker.add(this.tickChase);
    this.map.app.ticker.add(this.tickCovers);
    // Kursor poza płótnem nie stoi nad żadną osłoną — bez tego osłona, z której
    // zjechało się prosto za krawędź mapy, wisiałaby do następnego ruchu nad nią.
    this.leaveCanvas = this.map.app.canvas;
    this.leaveCanvas.addEventListener('pointerleave', this.onCanvasLeave);
    this.map.fx.shake = this.shakeFigure;

    /**
     * What one left click on the map means — the whole order of precedence in
     * one place (stage 16e), rather than a condition per feature scattered over
     * the file. The same treatment the refusals of `door:toggle` got in 18d, and
     * for the same reason: a click is one gesture with six possible meanings,
     * and the only way to keep them straight is to write the order down.
     *
     *   placing a token → map tool (ruler, fog, drawing, walls, lights)
     *   → armed crosshair (16b) → steered token walks → empty click
     */
    viewport.on('clicked', (event) => {
      // Grot złapany i puszczony w miejscu (#36): to klik, nie obrót. Chwyt
      // puszcza się tutaj, bo `trackWalkHover` przy trwającym obrocie nie
      // planuje trasy — resztę sprząta `onRotateEnd`.
      if (this.map.facing.rotating && !this.map.facing.rotating.moved)
        this.map.facing.rotating = null;
      // `pixi-viewport` woła `clicked` dla każdego przycisku. Prawy na figurze
      // otwiera menu już na `pointerdown`, więc puszczenie ląduje na tle menu,
      // a nie na figurze — i strażnik „klik w figurę” niżej go nie łapał:
      // prowadzona figura szła marszem na pole tej, której menu MG otwierał
      // (oględziny 50b). Klik w mapę to wyłącznie lewy przycisk.
      if ((event.event as FederatedPointerEvent).button !== 0) return;
      // The tools that finish their gesture on pointerdown have already spent
      // this click; letting it through here would also drop a token in the
      // middle of a floor plan or send a figure marching (see the getter).
      if (this.map.tools.toolSpentThisClick) return;
      // `pointerdown` zaznaczył obiekt na tej warstwie — ten klik jest zużyty
      // (27k). Bez tego klik w istniejącą pinezkę zaznaczyłby ją i od razu wbił
      // obok drugą, bo notatka stawia się dopiero tutaj.
      if (this.map.pointer.layerPickSpent) return;
      if (this.map.pointer.tokenActivateSpent) {
        this.map.pointer.tokenActivateSpent = false;
        return;
      }
      if (this.map.tools.notePlacing) {
        this.onNotePlace?.(Math.round(event.world.x), Math.round(event.world.y));
        return;
      }
      if (this.map.tools.spawnPlacing) {
        this.onSpawnPlace?.(Math.round(event.world.x), Math.round(event.world.y));
        return;
      }
      if (this.onMapClick?.(event.world.x, event.world.y)) return;
      // A weapon in hand used to swallow this click; since stage 16f it does
      // not — the ground under an armed figure still means „walk there", which
      // is the difference between a crosshair and a modal targeting mode.
      if (this.map.tools.rulerMode || this.map.tools.fogBrush.armed || this.map.tools.draw.armed)
        return;
      // A click that landed on a token has already been answered by the token
      // itself — selecting it, opening its sheet, stopping a march.
      if (isTokenTarget(event.event.target)) return;
      // The release of a drag is not an order to walk (see `dragEndedAt`).
      if (performance.now() - this.map.pointer.dragEndedAt < DRAG_CLICK_GRACE_MS) return;
      const pointer = event.event as FederatedPointerEvent;
      // Ping (etap 35) przed wszystkim, co klik w podłogę znaczył do tej pory.
      // `Alt` był na pustym polu wolny: znaczy coś **na figurze** („to jest cel,
      // nie moja następna figura", 16f), a tam ten klik i tak nie dochodzi.
      // `Alt+Shift` u MG dokłada przyciągnięcie widoku; u gracza serwer zetnie
      // je do zwykłego pingu, więc gest nie wywala się, tylko robi mniej.
      if (pointer.altKey === true) {
        this.onPing?.(
          Math.round(event.world.x),
          Math.round(event.world.y),
          pointer.shiftKey === true,
        );
        return;
      }
      if (pointer.shiftKey === true) {
        this.map.walkPreview.addWalkWaypoint(event.world.x, event.world.y);
        return;
      }
      this.map.walkOrder.walkTo(event.world.x, event.world.y, {
        screen: { x: pointer.clientX, y: pointer.clientY },
      });
    });

    this.map.pointer.wireRuler(viewport);
    // Overlay labels are sized in screen pixels, so a zoom has to redraw them.
    viewport.on('zoomed', () => this.map.refreshOverlays());
    viewport.on('zoomed-end', () => this.map.refreshOverlays());

    this.map.app.renderer.on('resize', (width: number, height: number) => {
      viewport.resize(width, height);
      this.map.camera.holdViewOnPage(viewport);
      // Dolna granica zbliżenia zależy od kształtu płótna: okno rozciągnięte
      // w bok przy niezmienionym zoomie odsłoniłoby czerń za krawędzią mapy.
      this.map.camera.applyCameraBounds();
    });
  }

  setScene(scene: SceneView | null): void {
    const viewport = this.map.viewport;
    if (!viewport || this.map.destroyed) return;
    this.map.scene = scene;

    if (!scene) {
      this.map.sceneId = null;
      this.map.backgroundLayer.clear();
      this.map.gridLayer.graphics.clear();
      this.map.ruler.setRulers([]);
      this.map.planner.setMoveAllowance(null);
      this.setRangeRings(null, []);
      this.setNotes([]);
      this.setSpawn(null);
      this.setDrawings([]);
      this.setWalls([], []);
      this.setLights([]);
      this.setGlows([]);
      this.setVision([], false, null);
      this.setFigureVision(null);
      this.map.fogLayer.hide();
      this.map.fx.setScene(null);
      this.map.chase.setScene(null);
      this.map.bubbles.clear();
      this.clearTokens();
      releasePooledGraphicsData();
      return;
    }

    const sceneChanged = scene.id !== this.map.sceneId;
    this.map.sceneId = scene.id;
    viewport.worldWidth = scene.width;
    viewport.worldHeight = scene.height;
    this.map.camera.applyCameraBounds();

    this.map.backgroundLayer.update(scene);
    this.map.gridLayer.draw(scene);
    // The effect layer measures blasts in metres, so it needs the scene's scale
    // — and a scene change wipes whatever was still burning on the old map.
    this.map.fx.setScene(scene);
    this.map.chase.setScene(scene);
    // The scene's size drives the fog texture, so a resized (or swapped) map
    // has to recomposite it before the next frame.
    this.map.fogLayer.redraw();
    this.map.visionLayer.redraw();
    this.map.netPointLayer.refreshScanned();
    if (sceneChanged) {
      this.clearTokens();
      // Zaznaczenie obiektu należy do sceny — id ściany z poprzedniej mapy
      // narysowałoby obrys w pustce (27k).
      this.map.scenePick.sceneSelected = null;
      this.map.scenePick.sceneHovered = null;
      this.map.scenePick.lastScenePick = null;
      this.map.scenePick.drawSceneSelectOutline();
      this.onSceneSelect?.(null);
      this.setSpawn(null);
      this.setDrawings([]);
      this.setWalls([], []);
      this.setLights([]);
      this.setGlows([]);
      this.setVision([], false, null);
      this.setFigureVision(null);
      this.map.sketch.cancelDrawGesture();
      this.map.sketch.cancelWallChain();
      this.map.camera.fitScene(scene);
      // Stara scena zdjęta — jej dane renderowania nie mogą przejść do nowej
      // z buforami rozdętymi przez cudze grafiki (#50).
      releasePooledGraphicsData();
    }
    // `fitScene` changes the zoom by hand, and pixi-viewport only emits
    // `zoomed` for its own plugins (wheel, pinch) — so nothing else would tell
    // the screen-sized overlays to rescale. Without this a note pin dropped
    // before the map settled renders at world scale: three pixels tall on a
    // 4096 px map, which is how the same bug showed up for ruler labels in
    // stage 16.
    this.map.refreshOverlays();
  }

  /** Reconciles the token layer with the store state (diff by id). */
  setTokens(tokens: TokenView[], ctx: TokenNodeCtx): void {
    if (!this.map.viewport || this.map.destroyed) return;
    this.map.activeTokenId = ctx.activeTokenId;
    // Rola steruje także siatką: gracz nie widzi jej niezależnie od ustawień sceny.
    if (this.map.viewerIsGm !== ctx.isGm) {
      this.map.viewerIsGm = ctx.isGm;
      if (this.map.scene) this.map.gridLayer.draw(this.map.scene);
      this.map.zoneLayer.draw();
      this.map.walkPreview.updateReach();
    }
    this.map.viewerId = ctx.myUserId;
    this.map.operatedTokens = ctx.operatedTokenIds ?? new Set();
    const seen = new Set<string>();
    // Figury piesze sceny pościgu (28.11) i to, gdzie je widać przed zmianą —
    // zostające w tyle z drogą dojeżdżają, zamiast przeskakiwać.
    const loose: TokenView[] = [];
    const shownBefore = new Map<string, ScenePoint>();
    for (const token of tokens) {
      seen.add(token.id);
      let node = this.map.tokenNodes.get(token.id);
      if (node && !token.vehicleSeat) {
        shownBefore.set(token.id, { x: node.position.x, y: node.position.y });
      }
      if (
        !token.vehicleSeat &&
        this.map.tokenDrag.drag?.node !== node &&
        this.map.marching.march?.node !== node
      ) {
        loose.push(token);
      }
      if (!node) {
        node = new TokenNode(token);
        this.map.tokenNodes.set(token.id, node);
        this.map.tokenLayer.addChild(node);
        this.map.tokenDrag.wireInteraction(node);
      }
      // Przejęta figura gracza nad zasłoną widoczności (10.12); MG zasłony nie ma.
      const layer =
        !ctx.isGm && this.map.operatedTokens.has(token.id)
          ? this.map.operatedLayer
          : this.map.tokenLayer;
      if (node.parent !== layer) layer.addChild(node);
      // Every token stays interactive (double-click opens its sheet); only
      // dragging is restricted to the GM and the token's owner.
      //
      // Blokada mapy (12.09) **nie** wchodzi w tę liczbę i to jest decyzja, nie
      // przeoczenie: `movableTokens` rozstrzyga także **zaznaczenie** figury
      // (`endDrag` wybiera ją, gdy chwyt nie stał się przeciągnięciem), a gracz
      // z zamkniętą mapą ma nadal móc kliknąć własną postać i zobaczyć ją
      // w pasku. Zamkniętą mapę zatrzymuje `moveLocked` — jedno pole niżej.
      // Figura urządzenia przejęta w Sieci (70b) zaznacza się jak własna —
      // uprawnieniem jest węzeł, a serwer i tak sprawdza je sam.
      const movable =
        ctx.isGm || token.ownerId === ctx.myUserId || this.map.operatedTokens.has(token.id);
      this.map.movableTokens.set(token.id, movable);
      node.eventMode = 'static';
      node.cursor = movable ? 'pointer' : 'default';
      // MG prowadzi wszystkie, więc u niego kolejność zostaje kolejnością wstawiania.
      node.zIndex = movable && !ctx.isGm ? 1 : 0;
      // A figure in the middle of a march owns its own position, exactly as a
      // dragged one does: the store still holds where the server last saw it.
      node.update(
        token,
        ctx,
        this.map.tokenDrag.drag?.node === node || this.map.marching.march?.node === node,
      );
      const held = this.map.facing.heldFacings.get(token.id);
      if (held !== undefined) node.showFacing(held);
    }
    for (const [id, node] of this.map.tokenNodes) {
      if (!seen.has(id)) {
        if (this.map.tokenDrag.drag?.node === node) this.map.tokenDrag.endDrag(false);
        if (this.map.marching.march?.node === node) this.map.marching.finishMarch(null, false);
        if (this.map.tokenDrag.cloneDrag?.node === node) this.map.tokenDrag.onCloneEnd();
        if (this.map.selection.selectedTokenId === id)
          this.map.selection.setSelection(null, 'gone');
        // Figura, której już nie ma, wypada też z zaznaczenia grupowego —
        // inaczej operacja grupowa próbowałaby ruszyć nieistniejący żeton.
        if (this.map.selection.groupTokenIds.includes(id)) {
          this.map.selection.groupTokenIds = this.map.selection.groupTokenIds.filter(
            (entry) => entry !== id,
          );
        }
        if (this.map.aim.aimTokenId === id) this.map.aim.clearAim();
        if (this.map.aim.hoveredTokenId === id) this.map.aim.hoveredTokenId = null;
        this.map.aim.remoteAimed.delete(id);
        this.map.aim.targetTurned.delete(id);
        this.map.tokenNodes.delete(id);
        this.map.movableTokens.delete(id);
        this.map.facing.heldFacings.delete(id);
        node.destroy(DESTROY_TREE);
      }
    }
    this.map.chase.setLooseTokens(this.map.scene?.kind === 'chase' ? loose : [], shownBefore);
    // Dojazd zaczyna się od miejsca, w którym figurę widać — bez klatki na końcu.
    for (const token of loose) {
      const at = this.map.chase.shownLooseTokenAt(token.id);
      if (at) this.map.tokenNodes.get(token.id)?.position.set(at.x, at.y);
    }
    // The ring and the reticle live on the overlay, so they do not travel with
    // the figure — every push that can move one has to redraw them.
    this.map.facing.drawSelectionRing();
    this.map.selection.drawGroupRings();
    // Obrys zaznaczonej scenerii ma stałą grubość na ekranie, jak pierścień
    // figury nad nim (27k).
    this.map.scenePick.drawSceneSelectOutline();
    this.map.aim.applyTargetFacings();
    this.map.aim.drawAimReticle();
    this.map.walkPreview.updateReach();
    // Figura ruszyła się, przybyła albo zniknęła — okienko w mgle idzie za nią.
    this.map.refreshFogPeepholes();
  }

  /**
   * Punkt sceny we współrzędnych okna przeglądarki (`clientX`/`clientY`) —
   * albo `null`, gdy płótna jeszcze nie ma. Czyta to wyłącznie hak testów E2E
   * (`e2e-hook.ts`): automat klika w płótno z kamery, a nie z pikseli zrzutu.
   */
  /**
   * Liczniki sceny Pixi dla haka testów E2E (T7c: wyciek pamięci) — węzły drzewa,
   * napisy, tekstury na karcie graficznej z przybliżoną wagą (RGBA) i wpisy
   * `Assets`. Wołane wyłącznie z bloku `MODE === 'e2e'` w `e2e-hook.ts`.
   */
  e2eCounts(): Record<string, number> | null {
    if (this.map.destroyed || !this.map.viewport) return null;
    let nodes = 0;
    let texts = 0;
    const walk = (node: Container) => {
      nodes += 1;
      if (node instanceof Text) texts += 1;
      for (const child of node.children) walk(child);
    };
    walk(this.map.app.stage);
    // Lista menedżera ma dziury po zwolnionych teksturach (Firefox, WebGL).
    const managed = (
      this.map.app.renderer.texture as unknown as {
        managedTextures?: readonly ({ pixelWidth: number; pixelHeight: number } | null)[];
      }
    ).managedTextures?.filter((t) => t !== null);
    const cache = (Cache as unknown as { _cache?: Map<unknown, unknown> })._cache;
    return {
      nodes,
      texts,
      gpuTextures: managed?.length ?? -1,
      gpuTextureMb:
        Math.round(
          ((managed ?? []).reduce((sum, t) => sum + t.pixelWidth * t.pixelHeight * 4, 0) /
            1024 /
            1024) *
            10,
        ) / 10,
      assetsCached: cache?.size ?? -1,
      tokenNodes: this.map.tokenNodes.size,
      // Osłony widoczne w tej chwili (10.12.2026: gracz widzi je pod kursorem).
      coversShown: this.map.coverLayer.shown,
      thermalRings: this.map.thermal.ringsDrawn,
      radarArrows: this.map.radar.arrowsDrawn,
      unlitNightCells: this.map.visionLayer.nightCells,
    };
  }

  worldToClient(point: ScenePoint): ScenePoint | null {
    const viewport = this.map.viewport;
    if (!viewport || this.map.destroyed) return null;
    const rect = this.map.app.canvas.getBoundingClientRect();
    const screen = viewport.toScreen(point.x, point.y);
    return { x: rect.left + screen.x, y: rect.top + screen.y };
  }

  /**
   * Bieżnia sceny pościgu (65b). Zwykłe tło przestaje się rysować, gdy tylko
   * zapętlona tekstura jest gotowa — do tego czasu stoi pod nią jak zawsze.
   */
  private readonly tickChase = (ticker: { deltaMS: number }): void => {
    const gliding = this.map.chase.gliding;
    this.map.chase.tick(ticker.deltaMS / 1000);
    this.map.backgroundLayer.sprite.renderable = !this.map.chase.road.visible;
    // Dojazd aut (72d2): figury w fotelach i obrączki jadą z autem takim, jakie
    // widać — także w klatce, w której dojazd się kończy. Kamera gracza idzie
    // za autem w każdej klatce, więc i skok bez dojazdu (`prefers-reduced-motion`).
    if (gliding) this.followChaseGlide();
    else this.map.camera.followCamera();
  };

  /** Klatka dojazdu: figury w fotelach, kamera i obrączki za autami. */
  private followChaseGlide(): void {
    this.placeSeatedTokens();
    this.map.camera.followCamera();
    if (!this.map.chase.gliding) {
      this.map.refreshOverlays();
      return;
    }
    this.map.facing.drawSelectionRing();
    this.map.selection.drawGroupRings();
    this.map.aim.drawAimReticle();
  }

  /**
   * Figury w fotelach stoją w fotelach auta takiego, jakie widać (72d2) — na
   * miejscu to dokładnie pozycja z serwera, w dojeździe jadą z autem. Figura
   * piesza, która zostaje w tyle z drogą (28.11), stoi tam, dokąd dojechała.
   */
  private placeSeatedTokens(): void {
    if (this.map.tokenDrag.drag) return;
    for (const node of this.map.tokenNodes.values()) {
      if (this.map.marching.march?.node === node) continue;
      const seat = node.token.vehicleSeat;
      const at = seat
        ? this.map.chase.seatedTokenAt(seat, node.token.size)
        : this.map.chase.shownLooseTokenAt(node.token.id);
      if (at) node.position.set(at.x, at.y);
    }
  }

  /**
   * Dymek nad figurą psa (etap 83c2). Bez figury u siebie — bez dymka: serwer
   * nie wysyła figur, których ten widz nie widzi, więc szczekanie zza ściany
   * zostaje samym wierszem czatu.
   */
  showCreatureBubble(tokenId: string, line: string): boolean {
    if (this.map.destroyed || !this.map.scene) return false;
    const node = this.map.tokenNodes.get(tokenId);
    if (!node || node.destroyed) return false;
    this.map.bubbles.show(tokenId, line);
    return true;
  }

  private readonly tickBubbles = (): void => {
    if (this.map.destroyed || !this.map.bubbles.busy) return;
    const scene = this.map.scene;
    this.map.bubbles.tick(this.map.app.ticker.deltaMS, this.map.overlayScale(), (tokenId) => {
      const node = this.map.tokenNodes.get(tokenId);
      if (!node || node.destroyed || !scene) return null;
      return { x: node.x, y: node.y, extent: node.token.size * scene.grid.sizePx };
    });
  };

  /** Środek figury w świecie sceny — strzał w trwały cel ładuje tam kubek (etap 50c). */
  tokenCentre(tokenId: string): ScenePoint | null {
    const node = this.map.tokenNodes.get(tokenId);
    const scene = this.map.scene;
    if (!node || node.destroyed || !scene) return null;
    const half = (node.token.size * scene.grid.sizePx) / 2;
    return { x: node.x + half, y: node.y + half };
  }

  /**
   * The „it is this one's turn" heartbeat (stage 27j).
   *
   * A halo that merely sits there is one more ring on a figure that already has
   * three; a halo that breathes is the only thing on the map that moves while
   * nothing is happening, and the eye finds it without being told. Slow — one
   * beat every two seconds — because the point is to be findable, not urgent.
   */
  private readonly tickTurn = (): void => {
    const id = this.map.activeTokenId;
    if (!id) return;
    const node = this.map.tokenNodes.get(id);
    if (!node || node.destroyed) return;
    const phase = 0.5 + 0.5 * Math.sin((performance.now() / 1000) * Math.PI);
    node.pulseTurn(Math.round(phase * 20) / 20);
  };

  /**
   * Żywe obwódki figur (26.11, „Dynamic Token Rings” z Foundry) — jeden zegar
   * na wszystkie, jak tętno tury. Ruch ograniczony w systemie zatrzymuje
   * obrót, tętno i falę; pierścień zostaje z gradientem.
   */
  private readonly reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  private readonly tickRings = (): void => {
    const now = performance.now();
    for (const node of this.map.tokenNodes.values()) {
      if (!node.destroyed && node.visible) node.animateRing(now, this.reducedMotion);
    }
  };

  /** Termowizja (etap 75b): oddech plam i obwódki pod figurami, które idą. */
  private readonly tickThermal = (): void => {
    if (this.map.destroyed) return;
    const gridPx = this.map.scene?.grid.sizePx ?? 100;
    this.map.thermal.tick(performance.now(), this.reducedMotion, (tokenId) => {
      const node = this.map.tokenNodes.get(tokenId);
      if (!node || node.destroyed || !node.visible) return null;
      const extent = node.token.size * gridPx;
      // Za całą oprawą figury (obrączka PW, obwódka właściciela) — pod nią by zginęła.
      const r = furnitureRadius(extent, tokenHpShare(node.token) !== null);
      return { x: node.x + extent / 2, y: node.y + extent / 2, r };
    });
  };

  /** Klatka pików radaru (etap 79h1): strzałka idzie za figurą i gaśnie. */
  private readonly tickRadar = (): void => {
    if (this.map.destroyed) return;
    const gridPx = this.map.scene?.grid.sizePx ?? 100;
    this.map.radar.setGrid(gridPx);
    this.map.radar.tick(Date.now(), this.reducedMotion, (tokenId) => {
      const node = this.map.tokenNodes.get(tokenId);
      if (!node || node.destroyed || !node.visible) return null;
      const extent = node.token.size * gridPx;
      const r = furnitureRadius(extent, tokenHpShare(node.token) !== null);
      return { x: node.x + extent / 2, y: node.y + extent / 2, r };
    });
  };

  /** Nowe piki radaru (etap 79h1, G10); stare gasną same. */
  addRadarPings(
    pings: readonly { id: number; tokenId: string; angleDeg: number; at: number }[],
  ): void {
    if (this.map.destroyed) return;
    for (const ping of pings) this.map.radar.add(ping);
  }

  /**
   * Obraz termowizji widza (etap 75b). Puste listy u każdego, kto jej nie ma —
   * także u MG, który i tak widzi wszystkie figury.
   */
  setThermal(view: {
    blips: readonly ThermalBlip[];
    ghosts: readonly ThermalGhost[];
    heat: readonly ThermalTokenHeat[];
  }): void {
    if (this.map.destroyed) return;
    this.map.thermal.set(view, this.map.scene?.grid.sizePx ?? 100);
  }

  /** Podświetlenie celu z paska wykrytych (etap 75c); `null` gasi. */
  setDetectedMark(target: { x: number; y: number; extent: number } | null): void {
    if (this.map.destroyed) return;
    this.map.thermal.setMark(target);
  }

  /** Mgła, pędzel MG w toku i to, czy patrzy MG (`FogLayer`). */
  setFog(fog: FogState | null, pending: FogShape | null, isGm: boolean): void {
    if (this.map.destroyed) return;
    this.map.fogLayer.set(fog, pending, isGm);
    this.map.netPointLayer.refreshScanned();
  }

  /** Pole widzenia gracza i maska światła (`VisionLayer`). */
  setVision(polygons: ScenePoint[][], active: boolean, mask?: LightMask | null): void {
    if (this.map.destroyed) return;
    this.map.visionLayer.set(polygons, active, mask);
    this.map.netPointLayer.refreshScanned();
  }

  /** Map remains readable; the server uses these exact polygons for figures. */
  setFigureVision(polygons: ScenePoint[][] | null): void {
    if (this.map.destroyed) return;
    this.map.visionLayer.setFigureVision(polygons);
  }

  /** Pamięć terenu drużyny; `null` — scena nie pamięta. */
  setExploration(mask: ExplorationMask | null): void {
    if (this.map.destroyed) return;
    this.map.visionLayer.setExploration(mask);
  }

  /** Nadpisania widoczności MG na scenie dynamicznej. */
  setVisionOverrides(overrides: FogShapeView[]): void {
    if (this.map.destroyed) return;
    this.map.visionLayer.setOverrides(overrides);
    this.map.netPointLayer.refreshScanned();
  }

  setRangeRings(centre: ScenePoint | null, rings: RangeRing[]): void {
    if (this.map.destroyed) return;
    this.map.rangeLayer.set(centre, rings);
  }

  setDrawings(drawings: DrawingView[]): void {
    if (this.map.destroyed) return;
    this.map.drawingLayer.set(drawings);
    this.map.scenePick.refreshSceneSelectOutline('drawing');
  }

  setZones(zones: DefenseZoneView[], glyphs?: ReadonlyMap<number, TokenGlyph>): void {
    if (this.map.destroyed) return;
    this.map.zoneLayer.set(zones, glyphs);
    this.map.scenePick.refreshSceneSelectOutline('zone');
  }

  setCovers(covers: CoverView[]): void {
    if (this.map.destroyed) return;
    this.map.coverLayer.set(covers);
    this.map.scenePick.refreshSceneSelectOutline('cover');
  }

  setSmoke(smoke: SmokeView[]): void {
    if (this.map.destroyed) return;
    this.map.smokeLayer.set(smoke);
  }

  setWalls(walls: WallView[], openings: WallView[]): void {
    if (this.map.destroyed) return;
    this.map.wallLayer.set(walls, openings);
    this.map.scenePick.refreshSceneSelectOutline('wall');
  }

  setGlows(glows: RenderGlow[]): void {
    if (this.map.destroyed) return;
    this.map.glowLayer.set(glows);
  }

  setLights(lights: LightMarker[]): void {
    if (this.map.destroyed) return;
    this.map.lightMarkerLayer.set(lights);
    this.map.scenePick.refreshSceneSelectOutline('light');
  }

  setAccessPoints(points: AccessPointMarker[]): void {
    if (this.map.destroyed) return;
    this.map.netPointLayer.set(points);
    this.map.scenePick.refreshSceneSelectOutline('netpoint');
  }

  setNotes(notes: MapNoteView[]): void {
    if (this.map.destroyed) return;
    this.map.noteLayer.set(notes);
    this.map.scenePick.refreshSceneSelectOutline('note');
  }

  setSpawn(point: ScenePoint | null): void {
    if (this.map.destroyed) return;
    this.map.noteLayer.setSpawn(point);
  }

  /** Rozjaśnia i wygasza osłony gracza (10.12.2026); MG ma je zawsze. */
  private readonly tickCovers = (ticker: { deltaMS: number }): void => {
    if (this.map.destroyed) return;
    this.map.coverLayer.tick(ticker.deltaMS, this.reducedMotion);
  };

  private readonly tickFlicker = (): void => {
    if (this.map.destroyed) return;
    this.map.glowLayer.tick();
  };

  private readonly onCanvasLeave = (): void => {
    if (this.map.destroyed) return;
    this.map.coverLayer.trackHover(null);
  };

  /** Auta na scenie pościgu (65b) i zajęte fotele (`sceneVehicleId` → numery). */
  setChaseVehicles(
    vehicles: SceneVehicleView[],
    occupied: Map<string, Set<number>>,
    showRoadBand: boolean,
  ): void {
    if (this.map.destroyed) return;
    this.map.chase.setVehicles(vehicles, occupied, showRoadBand);
  }

  /** Dopiski pod podpisami aut i przeszkód (72d2: prędkość, „16 m · za 2 tury”). */
  setChaseNotes(notes: { vehicles: Map<string, string>; obstacles: Map<string, string> }): void {
    if (this.map.destroyed) return;
    this.map.chase.setNotes(notes);
  }

  /** Duch auta z kokpitu kierowcy (72d2) albo `null`. */
  setChaseGhost(ghost: ChaseGhost | null): void {
    if (this.map.destroyed) return;
    this.map.chase.setGhost(ghost);
  }

  /** Przeszkody na scenie pościgu (65e). */
  setChaseObstacles(obstacles: ChaseObstacleView[]): void {
    if (this.map.destroyed) return;
    this.map.chase.setObstacles(obstacles);
  }

  /** Przeszkoda pod punktem sceny (65e). */
  obstacleAt(x: number, y: number): ChaseObstacleView | null {
    return this.map.chase.pickObstacle({ x, y });
  }

  /** Auto pod punktem sceny (65b) — klik w auto rozstrzyga `MapArea`. */
  vehicleAt(x: number, y: number): SceneVehicleView | null {
    return this.map.chase.pick({ x, y });
  }

  /**
   * Ages every live map effect (stage 27i).
   *
   * Driven by the Pixi ticker rather than by `setTimeout`, so a burst and the
   * figures it is aimed at move on the same clock. A scene with nothing going
   * off costs one comparison per frame — the bargain `tickFlicker` struck.
   */
  private readonly tickFx = (): void => {
    if (this.map.destroyed || !this.map.fx.busy) return;
    this.map.fx.setOverlayScale(this.map.overlayScale());
    this.map.fx.tick(this.map.app.ticker.deltaMS);
  };

  /**
   * Plays a batch the server sent. Nothing is validated here: what arrives has
   * already been trimmed to what this viewer may see (`trimMapFxForViewer`).
   */
  playFx(effects: readonly MapFxEffect[]): void {
    if (this.map.destroyed) return;
    this.map.fx.setOverlayScale(this.map.overlayScale());
    this.map.fx.play(effects);
  }

  /**
   * Figures caught mid-flinch, by the point the hit named (17.10). Found once
   * and remembered, so a figure that walks off during its shudder still gets
   * put back straight instead of staying a few pixels askew.
   */
  private readonly flinching = new Map<string, TokenNode>();

  /**
   * `MapFxLayer.shake`: the hit carries a point, not a token id (a hidden
   * figure's id must not reach a player), so the figure is the one centred
   * there. `pivot`, not `position` — the march and the sync own the position,
   * and a shudder written into it would fight them.
   */
  private readonly shakeFigure = (at: ScenePoint, dx: number, dy: number): void => {
    const key = `${at.x}:${at.y}`;
    let node = this.flinching.get(key);
    if (!node || node.destroyed) {
      node = undefined;
      for (const candidate of this.map.tokenNodes.values()) {
        const half = candidate.side / 2;
        if (Math.abs(candidate.x + half - at.x) < 1 && Math.abs(candidate.y + half - at.y) < 1) {
          node = candidate;
          break;
        }
      }
      if (!node) return;
      this.flinching.set(key, node);
    }
    node.pivot.set(-dx, -dy);
    if (dx === 0 && dy === 0) this.flinching.delete(key);
  };

  /**
   * A selection and a march belong to one scene. Both are dropped without a
   * final frame: the tokens they refer to are about to be destroyed, and the
   * server's own positions are the ones that survive a scene switch.
   */
  private clearWalkState(): void {
    this.map.marching.finishMarch(null, false);
    this.map.aim.clearAim();
    this.map.walkPreview.walkWaypoints = [];
    this.map.walkPreview.walkTarget = null;
    this.map.walkPreview.walkHover = null;
    this.map.walkPreview.walkGraphics.clear();
    this.map.walkPreview.routePrints.hide();
    this.map.prints.trailPrints.hide();
    this.map.facing.selectGraphics.clear();
    this.map.aim.aimGraphics.clear();
    this.map.walkPreview.reach = null;
    this.map.walkPreview.reachGraphics.clear();
    this.map.marching.trail = null;
    this.map.marching.trailGraphics.clear();
    this.map.marching.fadingPrints.hide();
    this.map.facing.rotating = null;
    this.map.walkPreview.setWalkCursor('');
    this.map.selection.setSelection(null, 'scene');
  }

  private clearTokens(): void {
    if (this.map.tokenDrag.drag) this.map.tokenDrag.endDrag(false);
    if (this.map.tokenDrag.cloneDrag) this.map.tokenDrag.onCloneEnd();
    this.clearWalkState();
    for (const node of this.map.tokenNodes.values()) node.destroy(DESTROY_TREE);
    this.map.tokenNodes.clear();
    this.map.movableTokens.clear();
    this.map.tokenLayer.removeChildren();
    this.map.operatedLayer.removeChildren();
    this.map.facing.heldFacings.clear();
    // Zaznaczenie grupowe i pingi należą do sceny, którą właśnie zdjęto: obwódki
    // wskazywałyby figury, których nie ma, a ping — miejsce na innej mapie.
    this.map.selection.groupTokenIds = [];
    this.map.tokenDrag.groupDrag = null;
    this.map.selection.marquee = null;
    this.map.selection.drawGroupRings();
    this.map.pings.clearPings();
  }

  /**
   * Punkt świata pod kursorem przeglądarki (26.09) — dla żetonu upuszczonego
   * z panelu, który przychodzi zdarzeniem DOM, a nie zdarzeniem Pixi.
   */
  clientToWorld(clientX: number, clientY: number): ScenePoint | null {
    const viewport = this.map.viewport;
    if (this.map.destroyed || !viewport) return null;
    const rect = this.map.app.canvas.getBoundingClientRect();
    const world = viewport.toWorld(clientX - rect.left, clientY - rect.top);
    return { x: world.x, y: world.y };
  }

  destroy(): void {
    if (this.map.destroyed) return;
    // Before the flag: a march holds a node and a ticker, and both are about to
    // stop existing. Nothing is committed — the server keeps its own position.
    this.map.marching.finishMarch(null, false);
    // Grot, który poszedł do stołu, schodzi razem z mapą — inaczej reszta
    // widziałaby figurę wpatrzoną w cel do następnego ruchu.
    if (this.map.aim.aimTurnedTokenId) this.onAimFacing?.(this.map.aim.aimTurnedTokenId, null);
    this.map.destroyed = true;
    this.map.backgroundLayer.destroy();
    // Obserwator trzyma gospodarza, a ten trzyma płótno — rozłączany przed
    // `app.destroy`, żeby ostatnia notatka o rozmiarze nie trafiła w martwy
    // renderer (React w trybie ścisłym montuje mapę dwa razy pod rząd).
    this.map.camera.hostResize?.disconnect();
    this.map.camera.hostResize = null;
    // Własna referencja: getter `app.canvas` rzuca, gdy Pixi jeszcze nie wstało
    // (tryb ścisły Reacta odmontowuje mapę przed końcem `init`).
    this.leaveCanvas?.removeEventListener('pointerleave', this.onCanvasLeave);
    this.leaveCanvas = null;
    const viewport = this.map.viewport;
    this.map.viewport = null;
    if (viewport) {
      // Order matters: `Viewport.destroy` unhooks its plugins from the app
      // ticker, so it has to run while that ticker still exists. Destroying
      // the application first kills the ticker and the viewport teardown then
      // throws („Cannot read properties of null (reading 'next')"), which took
      // the whole app down with a white screen whenever the map unmounted —
      // leaving the game for the GM panel, or any HMR reload during a session.
      viewport.destroy(DESTROY_TREE);
      this.map.fogLayer.destroy();
      this.map.visionLayer.destroy();
      this.map.app.ticker.remove(this.tickFlicker);
      this.map.app.ticker.remove(this.map.marching.tickMarch);
      this.map.app.ticker.remove(this.tickFx);
      this.map.app.ticker.remove(this.tickBubbles);
      this.map.bubbles.destroy();
      // The layer owns sprites and text of its own; the viewport teardown above
      // reaches its container, but its item list still holds the references.
      this.map.fx.destroy();
      this.map.app.ticker.remove(this.tickChase);
      this.map.chase.destroy();
      this.map.app.ticker.remove(this.tickThermal);
      this.map.thermal.destroy();
      this.map.app.ticker.remove(this.tickRadar);
      this.map.radar.destroy();
      this.map.app.destroy(true, DESTROY_TREE);
      this.map.tokenNodes.clear();
      this.map.noteLayer.destroy();
      this.map.drawingLayer.destroy();
      this.map.wallLayer.destroy();
      this.map.lightMarkerLayer.destroy();
    }
    // When init is still pending, it destroys the app itself on completion.
  }

  /**
   * Siatka w trybie roboczym MG (zlecenie MG, 12.09): obwódka w kolorze
   * przeciwnym i pełne krycie, żeby rozjazd kratek z mapą było widać na każdym
   * tle, zanim scena zostanie aktywowana. Włącza ją otwarty edytor sceny.
   */
  setGridContrast(on: boolean): void {
    if (this.map.gridLayer.contrast === on || this.map.destroyed) return;
    this.map.gridLayer.contrast = on;
    if (this.map.scene) this.map.gridLayer.draw(this.map.scene);
  }

  // ─────────────── gesty: mapa tylko przekazuje, mieszkają w `MapBoard` ───────────────

  setRulerMode(active: boolean): void {
    this.map.tools.setRulerMode(active);
  }

  setTargeting(active: boolean): void {
    this.map.tools.setTargeting(active);
  }

  setNotePlacing(active: boolean): void {
    this.map.tools.setNotePlacing(active);
  }

  setSpawnPlacing(active: boolean): void {
    this.map.tools.setSpawnPlacing(active);
  }

  setFogBrush(settings: FogBrushSettings): void {
    this.map.tools.setFogBrush(settings);
  }

  setDrawMode(settings: DrawSettings): void {
    this.map.tools.setDrawMode(settings);
  }

  clearDrawingPreview(): void {
    this.map.sketch.clearDrawingPreview();
  }

  addRulerWaypoint(): void {
    this.map.ruler.addRulerWaypoint();
  }

  setRulers(lines: RulerLine[]): void {
    this.map.ruler.setRulers(lines);
  }

  setMoveAllowance(allowance: MoveAllowance | null): void {
    this.map.planner.setMoveAllowance(allowance);
  }

  setSelection(tokenId: string | null, reason: SelectionChange = 'pick'): void {
    this.map.selection.setSelection(tokenId, reason);
  }

  syncSteering(tokenId: string | null): void {
    this.map.selection.syncSteering(tokenId);
  }

  setGroupSelection(tokenIds: readonly string[]): void {
    this.map.selection.setGroupSelection(tokenIds);
  }

  selectAllSteerable(): void {
    this.map.selection.selectAllSteerable();
  }

  setGroupDragAllowed(allowed: boolean): void {
    this.map.tokenDrag.setGroupDragAllowed(allowed);
  }

  addPing(x: number, y: number, userName: string): void {
    this.map.pings.addPing(x, y, userName);
  }

  pullViewTo(x: number, y: number): void {
    this.map.camera.pullViewTo(x, y);
  }

  frameToken(tokenId: string): void {
    this.map.camera.frameToken(tokenId);
  }

  framePoint(
    x: number,
    y: number,
    screenOffset?: { x: number; y: number },
    sideInsets?: { left: number; right: number },
  ): void {
    this.map.camera.framePoint(x, y, screenOffset, sideInsets);
  }

  setSideInsets(insets: { left: number; right: number }): void {
    this.map.camera.setSideInsets(insets);
  }

  viewCentre(): { x: number; y: number } | null {
    return this.map.camera.viewCentre();
  }

  setCameraLocked(locked: boolean): void {
    this.map.camera.setCameraLocked(locked);
  }

  frameAround(point: ScenePoint, squaresAround = PLAYER_VIEW_SQUARES_AROUND): void {
    this.map.camera.frameAround(point, squaresAround);
  }

  showsWell(point: ScenePoint): boolean {
    return this.map.camera.showsWell(point);
  }

  setFollowedVehicle(id: string | null): void {
    this.map.camera.setFollowedVehicle(id);
  }

  setSceneSelection(ref: SceneObjectRef | null): void {
    this.map.scenePick.setSceneSelection(ref);
  }

  showTokenFacing(tokenId: string, facing: number | null): void {
    this.map.facing.showTokenFacing(tokenId, facing);
  }

  holdTokenFacing(tokenId: string, facing: number | null): void {
    this.map.facing.holdTokenFacing(tokenId, facing);
  }

  setAimReady(active: boolean): void {
    this.map.aim.setAimReady(active);
  }

  setSteerLock(locked: boolean): void {
    this.map.aim.setSteerLock(locked);
  }

  setAreaPreview(preview: AreaPreview | null): void {
    this.map.area.setAreaPreview(preview);
  }

  setJumpTargets(targets: JumpTargets | null): void {
    this.map.area.setJumpTargets(targets);
  }

  jumpCellAt(point: ScenePoint): number {
    return this.map.area.jumpCellAt(point);
  }

  dropAim(): void {
    this.map.aim.dropAim();
  }

  showRemoteAim(tokenId: string, facing: number | null): void {
    this.map.aim.showRemoteAim(tokenId, facing);
  }

  tokenUnderPointer(): string | null {
    return this.map.aim.tokenUnderPointer();
  }

  setTargets(targets: Readonly<Record<string, string>>): void {
    this.map.aim.setTargets(targets);
  }

  setWalkPassable(
    isPassable: WalkPassable | null,
    canStep?: WalkStep,
    enforcedFloor?: WalkPassable,
  ): void {
    this.map.walkPreview.setWalkPassable(isPassable, canStep, enforcedFloor);
  }

  setWalkRefusal(reason: string | null): void {
    this.map.walkPreview.setWalkRefusal(reason);
  }

  setCupHeld(held: boolean): void {
    this.map.tools.setCupHeld(held);
  }

  isMarching(): boolean {
    return this.map.marching.isMarching();
  }

  hasWalkTarget(): boolean {
    return this.map.walkPreview.hasWalkTarget();
  }

  cancelWalkTarget(): boolean {
    return this.map.walkPreview.cancelWalkTarget();
  }

  interruptWalk(note: string | null, landing: MarchLanding = 'nearest'): void {
    this.map.marching.interruptWalk(note, landing);
  }

  haltWalk(tokenIds: readonly string[]): void {
    this.map.marching.haltWalk(tokenIds);
  }

  marchPosition(): ScenePoint | null {
    return this.map.marching.marchPosition();
  }

  approachThen(
    target: { tokenId: string } | { rect: Rect },
    reachM: number,
    run: (characterId: string | undefined) => void,
    walkerTokenId?: string,
  ): void {
    this.map.walkOrder.approachThen(target, reachM, run, walkerTokenId);
  }

  takeLandingAction(tokenId: string): (() => void) | null {
    return this.map.walkOrder.takeLandingAction(tokenId);
  }

  walkToWaived(tokenId: string, worldX: number, worldY: number): void {
    this.map.walkOrder.walkToWaived(tokenId, worldX, worldY);
  }

  setCoverTool(settings: CoverSettings): void {
    this.map.tools.setCoverTool(settings);
  }

  cancelCoverRect(): boolean {
    return this.map.sketch.cancelCoverRect();
  }

  setZoneTool(settings: ZoneSettings): void {
    this.map.tools.setZoneTool(settings);
  }

  cancelZoneRect(): boolean {
    return this.map.sketch.cancelZoneRect();
  }

  setChaseBandEdit(on: boolean): void {
    this.map.chaseGrab.setChaseBandEdit(on);
  }

  setWallTool(settings: WallSettings): void {
    this.map.tools.setWallTool(settings);
  }

  cancelWallChain(): boolean {
    return this.map.sketch.cancelWallChain();
  }

  finishWallChain(): void {
    this.map.sketch.finishWallChain();
  }

  setLightTool(settings: LightSettings): void {
    this.map.tools.setLightTool(settings);
  }

  setAccessPointTool(settings: AccessPointSettings): void {
    this.map.tools.setAccessPointTool(settings);
  }

  showDropGhost(centre: ScenePoint | null, size = 1): void {
    this.map.tokenDrag.showDropGhost(centre, size);
  }

  snapTokenBack(tokenId: string, x: number, y: number): void {
    this.map.tokenDrag.snapTokenBack(tokenId, x, y);
  }

  frameScene(rightInset = 0, refit = true): void {
    this.map.camera.frameScene(rightInset, refit);
  }
}
