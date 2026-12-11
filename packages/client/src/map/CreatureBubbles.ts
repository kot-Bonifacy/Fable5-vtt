import { Container, Graphics, Text } from 'pixi.js';
import { DESTROY_TREE } from './pixi-destroy.js';
import { bubbleTextOf } from '../creature-voice.js';

/**
 * Dymek nad figurą psa (etap 83c2, zlecenie MG z 11.12.2026): „Hau! Hau!”,
 * „warczy nisko” — ten sam tekst, który poszedł na czat wierszem `animal`.
 *
 * Rysuje go tylko klient, który ma figurę psa u siebie — serwer nie wysyła
 * figur spoza pola widzenia, więc „mam figurę” znaczy „widzę psa”. Dymek jedzie
 * za figurą (pies może iść, gdy szczeka) i ma stały rozmiar na ekranie, jak
 * każda nakładka mapy (`overlayScale`).
 *
 * Osobna klasa, a nie kolejne pole `MapRenderer`: to zdarzenie, nie stan, jak
 * strzały w `MapFxLayer` — przychodzi, starzeje się i znika.
 */

/** Ile dymek wisi nad figurą (ms) — krótka linia, ale ma się dać przeczytać. */
export const CREATURE_BUBBLE_MS = 3200;
const FADE_IN_MS = 140;
const FADE_OUT_MS = 520;
/** Rozmiary w pikselach ekranu (mnożone przez `overlayScale`). */
const FONT_PX = 15;
const PAD_X = 9;
const PAD_Y = 5;
const TAIL_PX = 8;
const GAP_PX = 6;
const MAX_WIDTH_PX = 240;

const PAPER = 0xf8f5ec;
const INK = 0x16130f;
const EDGE = 0x3b3326;

/** Gdzie stoi figura: lewy górny róg i bok w pikselach świata. */
export interface BubbleAnchor {
  x: number;
  y: number;
  extent: number;
}

interface Bubble {
  tokenId: string;
  node: Container;
  age: number;
}

export class CreatureBubbles {
  readonly container = new Container();
  private readonly bubbles: Bubble[] = [];

  constructor() {
    this.container.eventMode = 'none';
  }

  get busy(): boolean {
    return this.bubbles.length > 0;
  }

  /** Nowy dymek nad figurą; poprzedni tej samej figury znika od razu. */
  show(tokenId: string, line: string): void {
    this.drop(tokenId);
    const { text, italic } = bubbleTextOf(line);
    if (text.length === 0) return;
    const node = new Container();
    const label = new Text({
      text,
      style: {
        fontFamily: 'system-ui, sans-serif',
        fontSize: FONT_PX,
        fontStyle: italic ? 'italic' : 'normal',
        fontWeight: italic ? 'normal' : '600',
        fill: INK,
        wordWrap: true,
        wordWrapWidth: MAX_WIDTH_PX - 2 * PAD_X,
      },
    });
    const width = Math.ceil(label.width) + 2 * PAD_X;
    const height = Math.ceil(label.height) + 2 * PAD_Y;
    // Dymek rysowany od czubka ogonka (0, 0) w górę — ogonek wskazuje figurę.
    const shape = new Graphics();
    shape
      .roundRect(-width / 2, -height - TAIL_PX, width, height, 7)
      .fill({ color: PAPER, alpha: 0.96 })
      .stroke({ color: EDGE, width: 1.5 });
    shape
      .poly([-TAIL_PX * 0.7, -TAIL_PX - 0.5, TAIL_PX * 0.7, -TAIL_PX - 0.5, 0, 0])
      .fill({ color: PAPER, alpha: 0.96 });
    shape
      .moveTo(-TAIL_PX * 0.7, -TAIL_PX)
      .lineTo(0, 0)
      .lineTo(TAIL_PX * 0.7, -TAIL_PX)
      .stroke({ color: EDGE, width: 1.5 });
    label.position.set(-width / 2 + PAD_X, -height - TAIL_PX + PAD_Y);
    node.addChild(shape, label);
    node.alpha = 0;
    this.container.addChild(node);
    this.bubbles.push({ tokenId, node, age: 0 });
  }

  /**
   * Postarza dymki i stawia je nad figurami. `anchorOf` zwraca `null`, gdy
   * figury już nie ma (zeszła ze sceny, zniknęła z pola widzenia) — dymek znika
   * razem z nią.
   */
  tick(deltaMs: number, scale: number, anchorOf: (tokenId: string) => BubbleAnchor | null): void {
    for (let index = this.bubbles.length - 1; index >= 0; index--) {
      const bubble = this.bubbles[index]!;
      bubble.age += deltaMs;
      const anchor = anchorOf(bubble.tokenId);
      if (!anchor || bubble.age >= CREATURE_BUBBLE_MS) {
        bubble.node.destroy(DESTROY_TREE);
        this.bubbles.splice(index, 1);
        continue;
      }
      bubble.node.scale.set(scale);
      bubble.node.position.set(anchor.x + anchor.extent / 2, anchor.y - GAP_PX * scale);
      const left = CREATURE_BUBBLE_MS - bubble.age;
      bubble.node.alpha = Math.min(1, bubble.age / FADE_IN_MS, left / FADE_OUT_MS);
    }
  }

  clear(): void {
    for (const bubble of this.bubbles) {
      if (!bubble.node.destroyed) bubble.node.destroy(DESTROY_TREE);
    }
    this.bubbles.length = 0;
  }

  /** Widok zdejmuje kontener razem z całym drzewem — tu tylko to, czego nie sięgnął. */
  destroy(): void {
    this.clear();
    if (!this.container.destroyed) this.container.destroy(DESTROY_TREE);
  }

  private drop(tokenId: string): void {
    const index = this.bubbles.findIndex((bubble) => bubble.tokenId === tokenId);
    if (index < 0) return;
    this.bubbles[index]!.node.destroy(DESTROY_TREE);
    this.bubbles.splice(index, 1);
  }
}
