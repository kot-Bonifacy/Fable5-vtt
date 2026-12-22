import { Container, Graphics, Text } from 'pixi.js';
import {
  DRAWING_FILL_ALPHA,
  type DrawingShape,
  type DrawingStyle,
  type DrawingView,
} from '@vtt/shared';
import { DESTROY_TREE } from './pixi-destroy.js';

/** `#rrggbb` → the number Pixi wants. Sanitized upstream, so this cannot fail. */
function colorOf(style: DrawingStyle): number {
  return parseInt(style.color.slice(1), 16);
}

/**
 * Paints one drawing. Rect and ellipse take their optional fill first and the
 * outline on top, so a filled area still reads as a bounded shape rather than
 * a smudge; a one-point path is a dot, the mark a click of the pencil leaves.
 */
export function drawDrawingShape(
  graphics: Graphics,
  shape: DrawingShape,
  style: DrawingStyle,
): void {
  const color = colorOf(style);
  const stroke = { color, width: style.width, cap: 'round', join: 'round', alpha: 1 } as const;

  if (shape.kind === 'path') {
    const [first, ...rest] = shape.points;
    if (!first) return;
    if (rest.length === 0) {
      graphics.circle(first.x, first.y, Math.max(style.width / 2, 1)).fill({ color });
      return;
    }
    graphics.moveTo(first.x, first.y);
    for (const point of rest) graphics.lineTo(point.x, point.y);
    graphics.stroke(stroke);
    return;
  }

  if (shape.kind === 'rect') {
    graphics.rect(shape.x, shape.y, shape.width, shape.height);
  } else if (shape.kind === 'ellipse') {
    graphics.ellipse(shape.x, shape.y, shape.radiusX, shape.radiusY);
  } else {
    return; // text is a Text node, not geometry
  }
  if (style.filled) graphics.fill({ color, alpha: DRAWING_FILL_ALPHA });
  graphics.stroke(stroke);
}

/**
 * Odcisk namalowanego rysunku (etap 27l): kształt, styl i warstwa. Węzeł
 * przemalowuje się dokładnie wtedy, gdy odcisk się zmienił.
 */
function drawingSignature(drawing: DrawingView): string {
  return JSON.stringify([drawing.shape, drawing.style, drawing.gmOnly]);
}

/** A label as it sits on the map: sized in scene pixels, so it zooms with it. */
function createDrawingText(text: string, fontSize: number, style: DrawingStyle): Text {
  const label = new Text({
    text,
    style: {
      fontFamily: 'system-ui, sans-serif',
      fontSize,
      fill: colorOf(style),
      // The outline is what keeps a caption readable over both a lit floor
      // plan and a dark alley without the user having to pick a colour twice.
      stroke: { color: 0x000000, width: Math.max(2, fontSize / 10) },
    },
  });
  label.resolution = 2;
  return label;
}

/** Rysunki stołu pod figurami i rysunki warstwy MG nad mgłą (etapy 17b i 27l). */
export class DrawingLayer {
  /** Public drawings: map content, so they sit under the tokens (stage 17b). */
  readonly layer = new Container();
  /** GM-layer drawings — above the fog, next to the note pins. */
  readonly gmLayer = new Container();
  private readonly nodes = new Map<number, Container>();
  /**
   * Czym namalowano węzeł rysunku — kształt, styl i warstwa w jednym napisie
   * (etap 27l). Porównanie napisów zamiast pola po polu, bo kształtów jest
   * cztery i każdy ma inne pola; koszt to jedno `JSON.stringify` na rysunek
   * przy zdarzeniu, a zdarzenia przychodzą tylko wtedy, gdy ktoś coś zmienił.
   */
  private readonly signatures = new Map<number, string>();
  drawings: DrawingView[] = [];

  /**
   * Reconciles the drawing layers with the store (diff by id).
   *
   * Do 27l rysunek był **niezmienny** — nie istniało `drawing:update` — więc
   * węzeł raz namalowany nigdy nie musiał się przemalować i wystarczyło pytać
   * o samo id. Karta rysunku to zmieniła: kolor, grubość, treść etykiety i
   * **warstwa** dają się teraz zmienić po fakcie, a poprawiona literówka
   * zostawała na mapie w starym brzmieniu (błąd znaleziony przy oględzinach
   * 24.08). Stąd odcisk: gdy się różni, węzeł powstaje od nowa — co przy okazji
   * jest jedynym poprawnym sposobem na przeniesienie go między warstwą MG
   * a wspólną, bo to jest zmiana rodzica, a nie właściwości.
   */
  set(drawings: DrawingView[]): void {
    // Trzymamy listę, mimo że węzły są diffowane po id: od 27k warstwa rysunku
    // daje się zaznaczyć, a trafienie liczy geometria z `shared`, nie hit-test
    // Pixi (kreska ma szerokość jednego piksela ekranu przy oddaleniu 0,18×).
    this.drawings = drawings;
    const seen = new Set<number>();

    for (const drawing of drawings) {
      seen.add(drawing.id);
      const signature = drawingSignature(drawing);
      const existing = this.nodes.get(drawing.id);
      if (existing) {
        if (this.signatures.get(drawing.id) === signature) continue;
        this.nodes.delete(drawing.id);
        existing.destroy(DESTROY_TREE);
      }
      this.signatures.set(drawing.id, signature);
      const layer = drawing.gmOnly ? this.gmLayer : this.layer;
      let node: Container;
      if (drawing.shape.kind === 'text') {
        const label = createDrawingText(drawing.shape.text, drawing.shape.fontSize, drawing.style);
        label.position.set(drawing.shape.x, drawing.shape.y);
        node = label;
      } else {
        const graphics = new Graphics();
        drawDrawingShape(graphics, drawing.shape, drawing.style);
        node = graphics;
      }
      // The GM's own layer is dimmed a touch: at the table it has to be
      // instantly distinguishable from what the players are also looking at.
      node.alpha = drawing.gmOnly ? 0.75 : 1;
      this.nodes.set(drawing.id, node);
      layer.addChild(node);
    }

    for (const [id, node] of this.nodes) {
      if (seen.has(id)) continue;
      this.nodes.delete(id);
      this.signatures.delete(id);
      node.destroy(DESTROY_TREE);
    }
  }

  destroy(): void {
    this.nodes.clear();
  }
}
