import { Graphics } from 'pixi.js';
import { normalizeGridOffset, type SceneView } from '@vtt/shared';
import { gridLinePositions, gridShownTo, gridStrokes } from './grid-style.js';
import type { LayerView } from './layer-view.js';

/** Siatka sceny: zwykła i kontrastowa z edytora (`grid-style.ts`). */
export class GridLayer {
  readonly graphics = new Graphics();
  /** Kontrastowa siatka przy otwartym edytorze sceny (12.09) — patrz `map/grid-style.ts`. */
  contrast = false;

  constructor(private readonly view: LayerView) {}

  draw(scene: SceneView): void {
    this.graphics.clear();
    // Gracz widzi siatkę tylko wtedy, gdy MG ją dla niego włączy (15.10);
    // kontrast edytora jest wyłącznie MG, bo edytor otwiera tylko MG.
    if (!gridShownTo(scene, this.view.isGm())) return;
    const size = scene.grid.sizePx;
    if (size < 4) return;

    const offsetX = normalizeGridOffset(scene.grid.offsetX, size);
    const offsetY = normalizeGridOffset(scene.grid.offsetY, size);
    // Pixi v8 zużywa ścieżkę przy `stroke`, więc każda kreska (obwódka, linia)
    // dostaje ją narysowaną od nowa.
    // Linie na brzegu mapy odpadają: to ramka, nie kratka (patrz `gridLinePositions`).
    const columns = gridLinePositions(offsetX, size, scene.width);
    const rows = gridLinePositions(offsetY, size, scene.height);
    for (const stroke of gridStrokes(
      scene.grid,
      this.contrast && this.view.isGm(),
      this.view.scale(),
    )) {
      for (const x of columns) this.graphics.moveTo(x, 0).lineTo(x, scene.height);
      for (const y of rows) this.graphics.moveTo(0, y).lineTo(scene.width, y);
      // pixelLine keeps the grid crisp at 1 device pixel across zoom levels;
      // the contrast casing is measured in screen pixels instead.
      this.graphics.stroke(
        stroke.width === undefined
          ? { color: stroke.color, alpha: stroke.alpha, pixelLine: true }
          : { color: stroke.color, alpha: stroke.alpha, width: stroke.width },
      );
    }
  }
}
