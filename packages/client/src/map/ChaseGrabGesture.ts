import { chaseIsHorizontal, chaseRoadCells, chaseRoadWithEdge, type ScenePoint } from '@vtt/shared';
import type { MapBoard } from './map-board.js';

/** Auto i krawędź pasa jezdni chwycone na scenie pościgu. */
export class ChaseGrabGesture {
  /** Auto ciągnięte przez MG (65b): skąd chwycone i czy już ruszyło. */
  vehicleGrab: {
    id: string;
    start: ScenePoint;
    offset: ScenePoint;
    moved: boolean;
    /** Budżet kierowcy w pikselach (65c); `null` — bez limitu (MG, poza walką). */
    limitPx: number | null;
  } | null = null;
  /** Uchwyty pasa jezdni u MG (kreator pościgu, 03.11) i krawędź w ręku. */
  chaseBandEdit = false;
  bandGrab: { edge: 'from' | 'to' } | null = null;

  constructor(private readonly map: MapBoard) {}

  /**
   * Uchwyty pasa jezdni (kreator pościgu, 03.11): włącza je otwarta zakładka
   * „Pościg” w Edycji sceny albo krok „Droga” kreatora. Tylko MG.
   */
  setChaseBandEdit(on: boolean): void {
    if (this.map.destroyed) return;
    const next = on && this.map.viewerIsGm;
    if (this.chaseBandEdit === next) return;
    this.chaseBandEdit = next;
    if (!next && this.bandGrab) {
      this.bandGrab = null;
      this.map.viewport?.plugins.resume('drag');
    }
    this.map.chase.setBandEdit(next);
  }

  /** Krawędź pasa idzie za kursorem — przyciągnięta do linii siatki. */
  dragBandEdge(edge: 'from' | 'to', point: ScenePoint): void {
    const scene = this.map.scene;
    const road = this.map.chase.bandRoad();
    if (!scene || !road) return;
    const horizontal = chaseIsHorizontal(scene.chase.direction);
    const cells = chaseRoadCells(scene.chase.direction, {
      width: scene.width,
      height: scene.height,
      gridSizePx: scene.grid.sizePx,
      gridOffsetX: scene.grid.offsetX,
      gridOffsetY: scene.grid.offsetY,
    });
    const next = chaseRoadWithEdge(
      road,
      edge,
      horizontal ? point.y : point.x,
      { sizePx: scene.grid.sizePx, offset: horizontal ? scene.grid.offsetY : scene.grid.offsetX },
      cells,
    );
    this.map.chase.setBandHover(edge);
    this.map.chase.previewBand(next);
  }

  /** Kursor „ciągnij w poprzek” nad krawędzią pasa. */
  applyBandCursor(point: ScenePoint): void {
    if (!this.chaseBandEdit || this.map.tools.mapToolArmed) {
      this.map.chase.setBandHover(null);
      return;
    }
    const edge = this.map.chase.bandHandleAt(point, this.map.scenePick.handleTolerance() * 1.4);
    this.map.chase.setBandHover(edge);
    const canvas = this.map.app.canvas as HTMLCanvasElement | undefined;
    const scene = this.map.scene;
    if (!canvas || !scene) return;
    if (edge) {
      canvas.style.cursor = chaseIsHorizontal(scene.chase.direction) ? 'row-resize' : 'col-resize';
    } else if (canvas.style.cursor === 'row-resize' || canvas.style.cursor === 'col-resize') {
      this.map.tools.applyMapCursor();
    }
  }
}
