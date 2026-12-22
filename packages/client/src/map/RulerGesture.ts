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
  readonly rulerGraphics = new Graphics();
  /** Waypoints of the measurement in progress; the last one follows the pointer. */
  rulerPoints: ScenePoint[] | null = null;
  /** Labels drawn on the overlay layer — rebuilt on every redraw. */
  private readonly overlayTexts: Text[] = [];
  /** Last overlay input, so a zoom can redraw at the new screen scale. */
  lastRulers: RulerLine[] = [];

  constructor(private readonly map: MapBoard) {}

  /**
   * Drops a waypoint at the pointer, turning the measurement into a polyline.
   * Called from the map component on Space, the way Foundry uses Ctrl.
   */
  addRulerWaypoint(): void {
    const points = this.rulerPoints;
    if (!points || points.length >= 24) return;
    const last = points[points.length - 1]!;
    points.push({ ...last });
    this.emitRuler();
  }

  finishRuler(): void {
    this.rulerPoints = null;
    this.map.viewport?.plugins.resume('drag');
    this.map.events.onRulerChange?.(null);
  }

  emitRuler(): void {
    if (this.rulerPoints) this.map.events.onRulerChange?.(this.rulerPoints.map((p) => ({ ...p })));
  }

  /** Redraws every measurement on the map — the local one plus the remote ones. */
  setRulers(lines: RulerLine[]): void {
    if (this.map.destroyed) return;
    this.lastRulers = lines;
    this.rulerGraphics.clear();
    for (const text of this.overlayTexts) text.destroy();
    this.overlayTexts.length = 0;
    const scene = this.map.scene;
    if (!scene) return;
    const k = this.map.overlayScale();

    for (const line of lines) {
      if (line.points.length < 2) continue;
      const first = line.points[0]!;
      this.rulerGraphics.moveTo(first.x, first.y);
      for (const point of line.points.slice(1)) this.rulerGraphics.lineTo(point.x, point.y);
      this.rulerGraphics.stroke({ color: line.color, width: 3 * k, alpha: 0.9 });
      for (const point of line.points) {
        this.rulerGraphics.circle(point.x, point.y, 5 * k).fill({ color: line.color, alpha: 0.9 });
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
      this.overlayTexts.push(label);
    }
  }
}
