import { Graphics } from 'pixi.js';
import {
  COVER_MIN_SIZE_PX,
  type DrawingShape,
  type FogShape,
  type ScenePoint,
  snapWallPoint,
  ZONE_MIN_SIZE_PX,
} from '@vtt/shared';
import { drawDrawingShape } from './DrawingLayer.js';
import type { MapBoard } from './map-board.js';

/**
 * How far a freehand stroke may stray from the simplified line, in scene
 * pixels. Three is under a tenth of a grid square: the eye cannot tell, and a
 * long stroke loses nine samples in ten (see `simplifyPath` in shared).
 */
export const DRAW_SIMPLIFY_TOLERANCE = 3;
/** Minimum pointer travel between freehand samples, in scene pixels. */
export const DRAW_SAMPLE_STEP = 4;

/** Kształty kreślone na scenie: mgła, rysunek, osłona, strefa i łańcuch ścian. */
export class SketchGesture {
  /** The gesture in progress; never leaves the renderer until it is finished. */
  readonly drawPreview = new Graphics();
  /** Fog gesture in progress: brush samples, or the rectangle's origin. */
  fogStroke: ScenePoint[] | null = null;
  fogRectStart: ScenePoint | null = null;
  fogRectEnd: ScenePoint | null = null;
  /** Eraser armed: a click reports the world point, the caller picks the shape. */
  /** Drawing gesture in progress: freehand samples, or the drag's two corners. */
  drawPoints: ScenePoint[] | null = null;
  drawStart: ScenePoint | null = null;
  drawEnd: ScenePoint | null = null;
  /** The chain being traced: confirmed points plus the one under the pointer. */
  wallPoints: ScenePoint[] | null = null;
  wallCursor: ScenePoint | null = null;
  /** Corners of the rectangle being dragged, null when no drag is in flight. */
  coverRectStart: ScenePoint | null = null;
  coverRectEnd: ScenePoint | null = null;
  zoneRectStart: ScenePoint | null = null;
  zoneRectEnd: ScenePoint | null = null;

  constructor(private readonly map: MapBoard) {}

  cancelFogGesture(): void {
    if (!this.fogStroke && !this.fogRectStart) return;
    this.fogStroke = null;
    this.fogRectStart = null;
    this.map.viewport?.plugins.resume('drag');
    this.map.events.onFogPreview?.(null);
  }

  /** The shape the current gesture describes; null when nothing is usable yet. */
  fogGestureShape(): FogShape | null {
    const { mode, radius } = this.map.tools.fogBrush;
    if (this.fogStroke && this.fogStroke.length > 0) {
      return { kind: 'stroke', mode, radius, points: this.fogStroke.map((p) => ({ ...p })) };
    }
    const start = this.fogRectStart;
    const end = this.fogRectEnd;
    if (!start || !end) return null;
    const x = Math.min(start.x, end.x);
    const y = Math.min(start.y, end.y);
    const width = Math.abs(end.x - start.x);
    const height = Math.abs(end.y - start.y);
    if (width < 1 || height < 1) return null;
    return { kind: 'rect', mode, x, y, width, height };
  }

  cancelDrawGesture(): void {
    if (!this.drawPoints && !this.drawStart) return;
    this.drawPoints = null;
    this.drawStart = null;
    this.drawEnd = null;
    this.drawPreview.clear();
    this.map.viewport?.plugins.resume('drag');
  }

  /** The shape the drawing gesture describes; null when nothing is usable yet. */
  drawGestureShape(): DrawingShape | null {
    if (this.drawPoints && this.drawPoints.length > 0) {
      return { kind: 'path', points: this.drawPoints.map((point) => ({ ...point })) };
    }
    const start = this.drawStart;
    const end = this.drawEnd;
    if (!start || !end) return null;
    if (this.map.tools.draw.tool === 'ellipse') {
      const radiusX = Math.abs(end.x - start.x) / 2;
      const radiusY = Math.abs(end.y - start.y) / 2;
      if (radiusX < 1 || radiusY < 1) return null;
      return {
        kind: 'ellipse',
        x: (start.x + end.x) / 2,
        y: (start.y + end.y) / 2,
        radiusX,
        radiusY,
      };
    }
    const width = Math.abs(end.x - start.x);
    const height = Math.abs(end.y - start.y);
    if (width < 1 || height < 1) return null;
    return {
      kind: 'rect',
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width,
      height,
    };
  }

  /** Redraws the shape under the cursor on the overlay, above everything else. */
  renderDrawPreview(): void {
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

  /** Czy właśnie trwa gest rysowania — prostokąt, kształt albo łańcuch ścian. */
  gestureInFlight(): boolean {
    return (
      this.coverRectStart !== null ||
      this.zoneRectStart !== null ||
      this.drawPoints !== null ||
      this.drawStart !== null ||
      this.wallPoints !== null ||
      this.fogStroke !== null ||
      this.fogRectStart !== null
    );
  }

  /** Drops the rectangle being dragged without sending it (Esc, tool change). */
  cancelCoverRect(): boolean {
    if (!this.coverRectStart) return false;
    this.coverRectStart = null;
    this.coverRectEnd = null;
    this.map.viewport?.plugins.resume('drag');
    this.map.coverLayer.draw();
    return true;
  }

  /** The dragged rectangle in scene pixels, or null when it was a stray click. */
  coverGestureRect(): {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null {
    const start = this.coverRectStart;
    const end = this.coverRectEnd;
    if (!start || !end) return null;
    const x = Math.min(start.x, end.x);
    const y = Math.min(start.y, end.y);
    const width = Math.abs(end.x - start.x);
    const height = Math.abs(end.y - start.y);
    if (width < COVER_MIN_SIZE_PX || height < COVER_MIN_SIZE_PX) return null;
    return { x, y, width, height };
  }

  cancelZoneRect(): boolean {
    if (!this.zoneRectStart) return false;
    this.zoneRectStart = null;
    this.zoneRectEnd = null;
    this.map.viewport?.plugins.resume('drag');
    this.map.zoneLayer.draw();
    return true;
  }

  zoneGestureRect(): { x: number; y: number; width: number; height: number } | null {
    const start = this.zoneRectStart;
    const end = this.zoneRectEnd;
    if (!start || !end) return null;
    const x = Math.min(start.x, end.x);
    const y = Math.min(start.y, end.y);
    const width = Math.abs(end.x - start.x);
    const height = Math.abs(end.y - start.y);
    if (width < ZONE_MIN_SIZE_PX || height < ZONE_MIN_SIZE_PX) return null;
    return { x, y, width, height };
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
    this.map.viewport?.plugins.resume('drag');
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
    this.map.viewport?.plugins.resume('drag');
    if (points && points.length >= 2)
      this.map.events.onWallChain?.(points.map((point) => ({ ...point })));
    this.map.wallLayer.draw();
  }

  /** Where a drawn point actually lands: existing endpoints first, grid second. */
  snapWall(point: ScenePoint): ScenePoint {
    const scene = this.map.scene;
    const gridSizePx =
      this.map.tools.wall.snapGrid && scene && scene.gridMode === 'grid' ? scene.grid.sizePx : null;
    return snapWallPoint(point, this.map.wallLayer.walls, { gridSizePx });
  }
}
