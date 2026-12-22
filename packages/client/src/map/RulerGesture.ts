import { Graphics, Text } from 'pixi.js';
import {
  formatMetres,
  formatSquares,
  polylineMetres,
  type ScenePoint,
  squaresForDistance,
} from '@vtt/shared';
import type { MapBoard } from './map-board.js';

/** One measurement drawn on the map: the line plus who is holding it. */
export interface RulerLine {
  points: ScenePoint[];
  /** Label shown at the far end; the local line has none (it is the user's). */
  userName?: string;
  /** Line colour as 0xrrggbb. */
  color: number;
}

/** Linijka: własny pomiar pod palcem i pomiary reszty stołu. */
export class RulerGesture {
  readonly graphics = new Graphics();
  /** Waypoints of the measurement in progress; the last one follows the pointer. */
  private points: ScenePoint[] | null = null;
  /** Labels drawn on the overlay layer — rebuilt on every redraw. */
  private readonly labels: Text[] = [];
  /** Last overlay input, so a zoom can redraw at the new screen scale. */
  private lines: RulerLine[] = [];

  constructor(private readonly map: MapBoard) {}

  begin(point: ScenePoint): void {
    // Two points from the start: the second one follows the pointer.
    this.points = [point, { ...point }];
    this.map.pausePan();
    this.emitRuler();
  }

  move(point: ScenePoint): void {
    if (!this.points) return;
    this.points[this.points.length - 1] = point;
    this.emitRuler();
  }

  release(): void {
    if (this.points) this.finishRuler();
  }

  /** Bieżące pomiary w nowym zbliżeniu — podpisy mają rozmiar ekranowy. */
  redraw(): void {
    this.setRulers(this.lines);
  }

  /**
   * Drops a waypoint at the pointer, turning the measurement into a polyline.
   * Called from the map component on Space, the way Foundry uses Ctrl.
   */
  addRulerWaypoint(): void {
    const points = this.points;
    if (!points || points.length >= 24) return;
    const last = points[points.length - 1]!;
    points.push({ ...last });
    this.emitRuler();
  }

  finishRuler(): void {
    this.points = null;
    this.map.resumePan();
    this.map.events.onRulerChange?.(null);
  }

  private emitRuler(): void {
    if (this.points) this.map.events.onRulerChange?.(this.points.map((p) => ({ ...p })));
  }

  /** Redraws every measurement on the map — the local one plus the remote ones. */
  setRulers(lines: RulerLine[]): void {
    if (this.map.destroyed) return;
    this.lines = lines;
    this.graphics.clear();
    for (const text of this.labels) text.destroy();
    this.labels.length = 0;
    const scene = this.map.scene;
    if (!scene) return;
    const k = this.map.overlayScale();

    for (const line of lines) {
      if (line.points.length < 2) continue;
      const first = line.points[0]!;
      this.graphics.moveTo(first.x, first.y);
      for (const point of line.points.slice(1)) this.graphics.lineTo(point.x, point.y);
      this.graphics.stroke({ color: line.color, width: 3 * k, alpha: 0.9 });
      for (const point of line.points) {
        this.graphics.circle(point.x, point.y, 5 * k).fill({ color: line.color, alpha: 0.9 });
      }

      const metres = polylineMetres(line.points, scene);
      const squares = squaresForDistance(metres, scene);
      const end = line.points[line.points.length - 1]!;
      const label = new Text({
        text: `${line.userName ? `${line.userName}: ` : ''}${formatMetres(metres)} · ${formatSquares(squares)}`,
        style: {
          fontFamily: 'system-ui, sans-serif',
          fontSize: 18,
          fill: 0xffffff,
          stroke: { color: 0x000000, width: 4 },
        },
      });
      label.scale.set(k);
      label.position.set(end.x + 12 * k, end.y - 28 * k);
      this.map.overlayLayer.addChild(label);
      this.labels.push(label);
    }
  }
}
