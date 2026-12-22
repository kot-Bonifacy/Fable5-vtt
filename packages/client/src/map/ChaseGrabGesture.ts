import {
  chaseIsHorizontal,
  chaseRoadCells,
  chaseRoadWithEdge,
  type ScenePoint,
  type SceneVehicleView,
} from '@vtt/shared';
import { DRAG_THRESHOLD_PX } from './gesture-limits.js';
import type { MapBoard } from './map-board.js';

/** Auto i krawędź pasa jezdni chwycone na scenie pościgu. */
export class ChaseGrabGesture {
  /** Auto ciągnięte przez MG (65b): skąd chwycone i czy już ruszyło. */
  private vehicleGrab: {
    id: string;
    start: ScenePoint;
    offset: ScenePoint;
    moved: boolean;
    /** Budżet kierowcy w pikselach (65c); `null` — bez limitu (MG, poza walką). */
    limitPx: number | null;
  } | null = null;
  /** Uchwyty pasa jezdni u MG (kreator pościgu, 03.11) i krawędź w ręku. */
  private chaseBandEdit = false;
  private bandGrab: 'from' | 'to' | null = null;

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
      this.map.resumePan();
    }
    this.map.chase.setBandEdit(next);
  }

  /**
   * Krawędź pasa jezdni (kreator pościgu, 03.11) — tylko przy otwartej
   * zakładce „Pościg” albo kroku „Droga”, więc nie zabiera klików autom w grze.
   */
  grabBandEdge(point: ScenePoint): boolean {
    const edge = this.chaseBandEdit ? this.bandEdgeAt(point) : null;
    if (!edge) return false;
    this.bandGrab = edge;
    this.map.pausePan();
    return true;
  }

  private bandEdgeAt(point: ScenePoint): 'from' | 'to' | null {
    return this.map.chase.bandHandleAt(point, this.map.scenePick.handleTolerance() * 1.4);
  }

  /**
   * Auto na scenie pościgu (65b): MG chwyta je i przeciąga po drodze. Figura
   * siedząca w aucie bierze klik sama (jej menu, zaznaczenie, przeciąganie
   * do innego fotela), a gest bez ruchu zostaje kliknięciem (`onMapClick`;
   * menu auta jest od 21.11 tylko pod prawym przyciskiem).
   * Od 65c także kierowca swoje auto — z limitem budżetu tury w walce.
   */
  grabVehicle(point: ScenePoint): boolean {
    const vehicle = this.map.chase.pick(point);
    if (!vehicle) return false;
    const limitPx = this.dragLimitOf(vehicle);
    if (limitPx === false) return false;
    this.vehicleGrab = {
      id: vehicle.id,
      start: point,
      offset: { x: vehicle.x - point.x, y: vehicle.y - point.y },
      moved: false,
      limitPx,
    };
    this.map.pausePan();
    return true;
  }

  /** `null` z reguły znaczy „bez limitu”, więc brak reguły to osobne `false`. */
  private dragLimitOf(vehicle: SceneVehicleView): number | null | false {
    if (this.map.viewerIsGm) return null;
    const rule = this.map.events.vehicleDragRule;
    return rule ? rule(vehicle) : false;
  }

  /** Kursor idzie z autem albo krawędzią; `false`, gdy nic nie jest chwycone. */
  move(point: ScenePoint): boolean {
    if (this.bandGrab) {
      this.dragBandEdge(this.bandGrab, point);
      return true;
    }
    const grab = this.vehicleGrab;
    if (!grab) return false;
    const at = { x: point.x + grab.offset.x, y: point.y + grab.offset.y };
    if (!grab.moved) {
      const travelled = Math.hypot(point.x - grab.start.x, point.y - grab.start.y);
      if (travelled < DRAG_THRESHOLD_PX * this.map.overlayScale()) return true;
      grab.moved = true;
      this.map.chase.beginDrag(grab.id, at, grab.limitPx);
    }
    this.map.chase.dragTo(at);
    return true;
  }

  /** Przycisk puszczony; `false`, gdy nic nie było chwycone. */
  release(): boolean {
    if (this.bandGrab) {
      this.bandGrab = null;
      this.map.resumePan();
      const road = this.map.chase.bandRoad();
      if (road) this.map.events.onRoadBandChange?.(road);
      this.spendClick();
      return true;
    }
    const grab = this.vehicleGrab;
    if (!grab) return false;
    this.vehicleGrab = null;
    this.map.resumePan();
    if (!grab.moved) return true;
    const centre = this.map.chase.commitDrag();
    if (centre) this.map.events.onVehicleMove?.(grab.id, centre.x, centre.y);
    this.spendClick();
    return true;
  }

  /** Puszczenie przeciągnięcia nie jest rozkazem marszu ani klikiem w auto. */
  private spendClick(): void {
    this.map.pointer.dragEnded();
    this.map.pointer.layerPickSpent = true;
  }

  /** Krawędź pasa idzie za kursorem — przyciągnięta do linii siatki. */
  private dragBandEdge(edge: 'from' | 'to', point: ScenePoint): void {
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
    const edge = this.bandEdgeAt(point);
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
