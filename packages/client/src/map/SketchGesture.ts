import { Graphics } from 'pixi.js';
import {
  COVER_MIN_SIZE_PX,
  DRAWING_PATH_MAX_POINTS,
  type DrawingShape,
  FOG_STROKE_MAX_POINTS,
  type FogShape,
  type Rect,
  type ScenePoint,
  simplifyPath,
  snapWallPoint,
  wallEndpointNear,
  ZONE_MIN_SIZE_PX,
} from '@vtt/shared';
import { type DragSpan, spanAt, spanRectOver } from './drag-span.js';
import { drawDrawingShape } from './DrawingLayer.js';
import type { MapBoard } from './map-board.js';

/**
 * How far a freehand stroke may stray from the simplified line, in scene
 * pixels. Three is under a tenth of a grid square: the eye cannot tell, and a
 * long stroke loses nine samples in ten (see `simplifyPath` in shared).
 */
const DRAW_SIMPLIFY_TOLERANCE = 3;
/** Minimum pointer travel between freehand samples, in scene pixels. */
const DRAW_SAMPLE_STEP = 4;

/** Obiekty, które są obszarem, więc rysuje się je przeciągnięciem. */
type ExtentKind = 'cover' | 'zone';
const EXTENT_MIN_SIZE_PX: Record<ExtentKind, number> = {
  cover: COVER_MIN_SIZE_PX,
  zone: ZONE_MIN_SIZE_PX,
};

/** Kształty kreślone na scenie: mgła, rysunek, osłona, strefa i łańcuch ścian. */
export class SketchGesture {
  /** The gesture in progress; never leaves the renderer until it is finished. */
  readonly drawPreview = new Graphics();
  /** Fog gesture in progress: brush samples, or the rectangle's corners. */
  private fogStroke: ScenePoint[] | null = null;
  private fogSpan: DragSpan | null = null;
  /** Drawing gesture in progress: freehand samples, or the drag's two corners. */
  private drawPoints: ScenePoint[] | null = null;
  private drawSpan: DragSpan | null = null;
  /** The chain being traced: confirmed points plus the one under the pointer. */
  wallPoints: ScenePoint[] | null = null;
  wallCursor: ScenePoint | null = null;
  /** Cover or zone being dragged out, null when no drag is in flight. */
  private extent: (DragSpan & { kind: ExtentKind }) | null = null;

  constructor(private readonly map: MapBoard) {}

  /** Czy właśnie trwa gest rysowania — prostokąt, kształt albo łańcuch ścian. */
  gestureInFlight(): boolean {
    return (
      this.extent !== null ||
      this.drawPoints !== null ||
      this.drawSpan !== null ||
      this.wallPoints !== null ||
      this.fogStroke !== null ||
      this.fogSpan !== null
    );
  }

  /** Kursor idzie dalej w gescie, który trwa. */
  move(point: ScenePoint): void {
    if (this.fogStroke || this.fogSpan) this.moveFog(point);
    else if (this.extent) {
      this.extent.end = point;
      this.drawExtent(this.extent.kind);
    } else if (this.wallPoints) this.moveWall(point);
    else this.moveDrawing(point);
  }

  /** Przycisk puszczony; `false`, gdy żaden z tych gestów nie kończył się puszczeniem. */
  release(): boolean {
    if (this.extent) this.releaseExtent();
    else if (this.fogStroke || this.fogSpan) this.releaseFog();
    else if (this.drawPoints || this.drawSpan) this.releaseDrawing();
    else return false;
    return true;
  }

  // ─────────────── mgła ───────────────

  beginFog(point: ScenePoint): void {
    if (this.map.tools.fogBrush.shape === 'brush') this.fogStroke = [point];
    else this.fogSpan = spanAt(point);
    this.map.pausePan();
    this.map.events.onFogPreview?.(this.fogGestureShape());
  }

  private moveFog(point: ScenePoint): void {
    if (this.fogStroke) {
      const last = this.fogStroke[this.fogStroke.length - 1]!;
      // Thin the stroke as it is drawn: samples closer than a fifth of the
      // brush add nothing the round caps do not already cover, and the cap
      // on stroke length is what keeps a slow drag from being rejected.
      const minStep = Math.max(4, this.map.tools.fogBrush.radius / 5);
      if (Math.hypot(point.x - last.x, point.y - last.y) < minStep) return;
      if (this.fogStroke.length < FOG_STROKE_MAX_POINTS) this.fogStroke.push(point);
    } else if (this.fogSpan) {
      this.fogSpan.end = point;
    }
    this.map.events.onFogPreview?.(this.fogGestureShape());
  }

  private releaseFog(): void {
    const shape = this.fogGestureShape();
    this.cancelFogGesture();
    if (shape) this.map.events.onFogPaint?.(shape);
  }

  cancelFogGesture(): void {
    if (!this.fogStroke && !this.fogSpan) return;
    this.fogStroke = null;
    this.fogSpan = null;
    this.map.resumePan();
    this.map.events.onFogPreview?.(null);
  }

  /** The shape the current gesture describes; null when nothing is usable yet. */
  private fogGestureShape(): FogShape | null {
    const { mode, radius } = this.map.tools.fogBrush;
    if (this.fogStroke && this.fogStroke.length > 0) {
      return { kind: 'stroke', mode, radius, points: this.fogStroke.map((p) => ({ ...p })) };
    }
    const rect = this.fogSpan && spanRectOver(this.fogSpan, 1);
    return rect ? { kind: 'rect', mode, ...rect } : null;
  }

  // ─────────────── osłona i strefa ───────────────

  /**
   * A cover *is* an extent, and so is a defended zone: unlike a lamp both are
   * dragged out, so the GM draws the car the size the car is.
   *
   * Warstwa rysowana przeciągnięciem (27k): gest zaczyna się normalnie, a decyzja
   * „to było zaznaczenie, nie nowy prostokąt" zapada dopiero przy puszczeniu
   * przycisku — inaczej nie dałoby się narysować osłony nachodzącej na już stojącą.
   */
  beginExtent(kind: ExtentKind, point: ScenePoint): void {
    this.map.scenePick.rememberDragPick(point);
    this.extent = { kind, ...spanAt(point) };
    this.map.pausePan();
    this.drawExtent(kind);
  }

  private releaseExtent(): void {
    const extent = this.extent;
    if (!extent) return;
    const rect = this.extentRect(extent.kind);
    this.cancelExtent(extent.kind);
    if (this.map.scenePick.tapPick(extent.end) || !rect) return;
    if (extent.kind === 'cover') this.map.events.onCoverRect?.(rect);
    else this.map.events.onZoneRect?.(rect);
  }

  /** Drops the rectangle being dragged without sending it (Esc, tool change). */
  cancelExtent(kind: ExtentKind): boolean {
    if (this.extent?.kind !== kind) return false;
    this.extent = null;
    this.map.resumePan();
    this.drawExtent(kind);
    return true;
  }

  /** The dragged rectangle in scene pixels, or null when it was a stray click. */
  extentRect(kind: ExtentKind): Rect | null {
    if (this.extent?.kind !== kind) return null;
    return spanRectOver(this.extent, EXTENT_MIN_SIZE_PX[kind]);
  }

  private drawExtent(kind: ExtentKind): void {
    (kind === 'cover' ? this.map.coverLayer : this.map.zoneLayer).draw();
  }

  // ─────────────── ściany ───────────────

  /**
   * Walls are traced click by click, not dragged: a floor plan is a sequence of
   * corners, and holding the button down for twenty metres of corridor is
   * neither accurate nor comfortable.
   *
   * „Końcówka rysuje, środek zaznacza" (decyzja MG z 23.08). Promień trafienia
   * w segment jest większy od promienia przyciągania do narożnika, więc bez tego
   * wyjątku nie dałoby się rozpocząć nowego łańcucha dokładnie na rogu
   * istniejącego muru. Trwający łańcuch ma pierwszeństwo nad jednym i drugim:
   * raz zaczętego obrysu pokoju nie przerywa się zaznaczeniem.
   */
  traceWall(point: ScenePoint): void {
    const chain = this.wallPoints;
    if (
      !chain &&
      wallEndpointNear(this.map.wallLayer.walls, point) === null &&
      this.map.scenePick.takeOnArmedLayer(point)
    ) {
      return;
    }
    const snapped = this.snapWall(point);
    if (chain) {
      const last = chain[chain.length - 1]!;
      // Clicking the same corner twice closes the chain — the same gesture
      // that ends a polygon in every drawing program.
      if (snapped.x === last.x && snapped.y === last.y) {
        this.finishWallChain();
        return;
      }
      chain.push(snapped);
    } else {
      this.wallPoints = [snapped];
      this.map.pausePan();
    }
    this.wallCursor = { ...snapped };
    this.map.wallLayer.draw();
  }

  private moveWall(point: ScenePoint): void {
    const snapped = this.snapWall(point);
    const cursor = this.wallCursor;
    if (cursor && cursor.x === snapped.x && cursor.y === snapped.y) return;
    this.wallCursor = snapped;
    this.map.wallLayer.draw();
  }

  /**
   * Drops the chain being traced without sending it (Esc, tool change).
   * Returns whether there was anything to drop, so Esc can cancel the chain
   * first and only put the tool away on a second press — one mis-click must
   * not cost a whole floor plan, and an Esc that only ever cancelled would
   * leave no way out of the tool.
   */
  cancelWallChain(): boolean {
    if (!this.wallPoints) return false;
    this.wallPoints = null;
    this.wallCursor = null;
    this.map.resumePan();
    this.map.wallLayer.draw();
    return true;
  }

  /**
   * Closes the chain being traced and hands it over. Called on a double click,
   * on Enter, and on the click that lands back on the starting point — the
   * three ways a floor plan is normally finished.
   */
  finishWallChain(): void {
    const points = this.wallPoints;
    this.wallPoints = null;
    this.wallCursor = null;
    // Tracing paused the viewport's drag so a chain click could never also pan
    // the map; every exit from the gesture has to hand it back.
    this.map.resumePan();
    if (points && points.length >= 2) {
      this.map.events.onWallChain?.(points.map((point) => ({ ...point })));
    }
    this.map.wallLayer.draw();
  }

  /** Where a drawn point actually lands: existing endpoints first, grid second. */
  private snapWall(point: ScenePoint): ScenePoint {
    const scene = this.map.scene;
    const gridSizePx =
      this.map.tools.wall.snapGrid && scene && scene.gridMode === 'grid' ? scene.grid.sizePx : null;
    return snapWallPoint(point, this.map.wallLayer.walls, { gridSizePx });
  }

  // ─────────────── rysunek ───────────────

  beginDrawing(point: ScenePoint): void {
    const { tool } = this.map.tools.draw;
    // Text is placed, not dragged: the click only says where, the words
    // come from a dialog — więc na tej jednej odmianie narzędzia
    // zaznaczenie musi zapaść od razu, jak przy lampie.
    if (tool === 'text') {
      if (!this.map.scenePick.takeOnArmedLayer(point)) {
        this.map.events.onDrawingTextPlace?.(point.x, point.y);
      }
      return;
    }
    this.map.scenePick.rememberDragPick(point);
    if (tool === 'pencil') this.drawPoints = [point];
    // A straight line is a two-point polyline; the second end follows
    // the pointer, exactly like the ruler's.
    else if (tool === 'line') this.drawPoints = [point, { ...point }];
    else this.drawSpan = spanAt(point);
    this.map.pausePan();
    this.renderDrawPreview();
  }

  private moveDrawing(point: ScenePoint): void {
    if (this.drawPoints) {
      if (this.map.tools.draw.tool === 'line') {
        // The line tool keeps two points: the anchor and the pointer.
        this.drawPoints[1] = point;
      } else {
        const last = this.drawPoints[this.drawPoints.length - 1]!;
        // Thin the stroke as it is drawn; what survives this still goes
        // through Douglas–Peucker before it is sent.
        if (Math.hypot(point.x - last.x, point.y - last.y) < DRAW_SAMPLE_STEP) return;
        if (this.drawPoints.length < DRAWING_PATH_MAX_POINTS) this.drawPoints.push(point);
      }
    } else if (this.drawSpan) {
      this.drawSpan.end = point;
    }
    this.renderDrawPreview();
  }

  private releaseDrawing(): void {
    let shape = this.drawGestureShape();
    // Freehand arrives at pointer rate; simplifying here — before the wire,
    // not after — is what keeps one stroke a single small row.
    if (shape?.kind === 'path' && this.map.tools.draw.tool === 'pencil') {
      shape = { kind: 'path', points: simplifyPath(shape.points, DRAW_SIMPLIFY_TOLERANCE) };
    }
    const at = this.drawSpan?.end ?? this.drawPoints?.[this.drawPoints.length - 1] ?? null;
    this.drawPoints = null;
    this.drawSpan = null;
    this.map.resumePan();
    // The preview stays on screen until the server answers, so a stroke
    // never blinks out of existence while the ack is in flight.
    if (!this.map.scenePick.tapPick(at) && shape) this.map.events.onDrawingCreate?.(shape);
    else this.drawPreview.clear();
  }

  cancelDrawGesture(): void {
    if (!this.drawPoints && !this.drawSpan) return;
    this.drawPoints = null;
    this.drawSpan = null;
    this.drawPreview.clear();
    this.map.resumePan();
  }

  /** The shape the drawing gesture describes; null when nothing is usable yet. */
  private drawGestureShape(): DrawingShape | null {
    if (this.drawPoints && this.drawPoints.length > 0) {
      return { kind: 'path', points: this.drawPoints.map((point) => ({ ...point })) };
    }
    if (!this.drawSpan) return null;
    if (this.map.tools.draw.tool === 'ellipse') {
      // Próg na promieniu, nie na boku: elipsa o boku 1 px nie ma czego obrysować.
      const box = spanRectOver(this.drawSpan, 2);
      if (!box) return null;
      const { start, end } = this.drawSpan;
      return {
        kind: 'ellipse',
        x: (start.x + end.x) / 2,
        y: (start.y + end.y) / 2,
        radiusX: box.width / 2,
        radiusY: box.height / 2,
      };
    }
    const rect = spanRectOver(this.drawSpan, 1);
    return rect ? { kind: 'rect', ...rect } : null;
  }

  /** Redraws the shape under the cursor on the overlay, above everything else. */
  private renderDrawPreview(): void {
    this.drawPreview.clear();
    const shape = this.drawGestureShape();
    if (!shape) return;
    drawDrawingShape(this.drawPreview, shape, this.map.tools.draw.style);
    // A GM-layer shape is previewed dimmer, so „nobody else will see this" is
    // visible while it is being drawn rather than only afterwards.
    this.drawPreview.alpha = this.map.tools.draw.gmOnly ? 0.65 : 0.9;
  }

  /** Drops the preview once the server has answered (ack or rejection). */
  clearDrawingPreview(): void {
    if (this.map.destroyed) return;
    this.drawPreview.clear();
  }
}
