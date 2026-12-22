import { Container, Graphics, Text, type FederatedPointerEvent } from 'pixi.js';
import {
  isOpening,
  wallMidpoint,
  type ScenePoint,
  type WallKind,
  type WallView,
} from '@vtt/shared';
import type { HandleClicks, LayerView } from './layer-view.js';
import { DESTROY_TREE } from './pixi-destroy.js';

/**
 * How each kind of wall is drawn on the GM's layer. Players never receive a
 * wall, so this palette is read by exactly one person at the table — it only
 * has to make „what blocks sight right now?" legible at a glance.
 */
/** The handle drawn on an opening; a plain wall or barrier never gets one. */
const OPENING_GLYPHS: Partial<Record<WallKind, string>> = {
  door: '🚪',
  window: '🪟',
  gate: '🚧',
};

const WALL_COLORS: Record<WallKind, number> = {
  wall: 0xf87171,
  door: 0xfbbf24,
  window: 0x38bdf8,
  // Stage 42a: the two kinds that never stop the eye get their own hue family —
  // violet for a barrier, pink for its gate — so a fence is not read as a wall.
  barrier: 0xa78bfa,
  gate: 0xf472b6,
};

/**
 * A bolted door (stage 18d). Violet rather than a shade of the door's amber: the
 * GM has to be able to count the locked doors on a floor plan at a glance, and a
 * brightness difference already means „open" on this layer.
 */
const WALL_LOCKED_COLOR = 0xc084fc;

/** Łańcuch ścian w trakcie rysowania: potwierdzone rogi i punkt pod kursorem. */
export interface WallTrace {
  points: readonly ScenePoint[] | null;
  cursor: ScenePoint | null;
  kind: WallKind;
}

/** Ściany u MG i klamki drzwi, okien i bram u wszystkich (etapy 18a i 18d). */
export class WallLayer {
  /** Walls and door glyphs — GM only, above the fog like the note pins. */
  readonly layer = new Container();
  private readonly graphics = new Graphics();
  private readonly openingNodes = new Map<number, Container>();
  walls: WallView[] = [];
  openings: WallView[] = [];

  constructor(
    private readonly view: LayerView,
    private readonly trace: () => WallTrace,
    private readonly clicks: HandleClicks<number>,
  ) {
    this.layer.addChild(this.graphics);
  }

  /**
   * The wall layer (GM only) plus the opening glyphs (also the players', for the
   * doors and windows they were given). Redrawn whole on every change — a scene
   * holds tens of segments, and a diff would buy nothing but a way to get out of
   * step.
   */
  set(walls: WallView[], openings: WallView[]): void {
    this.walls = walls;
    this.openings = openings;
    this.draw();
  }

  draw(): void {
    const k = this.view.scale();
    this.graphics.clear();

    for (const wall of this.walls) {
      const open = isOpening(wall) && wall.open;
      this.graphics
        .moveTo(wall.x1, wall.y1)
        .lineTo(wall.x2, wall.y2)
        .stroke({
          color: wall.locked ? WALL_LOCKED_COLOR : WALL_COLORS[wall.kind],
          width: 4 * k,
          // Anything standing open lets sight through; drawing it paler is what
          // makes „what is blocking right now?" readable without clicking. A
          // *closed* window is drawn solid since stage 18d — it stops everyone
          // who is not standing at it — and stays cyan, so the kind is still
          // legible at a glance.
          alpha: open ? 0.35 : 0.85,
          cap: 'round',
        });
      // Endpoints are the thing that has to line up exactly — a two-pixel gap
      // between segments is a slit light pours through, and invisible at the
      // zoom a floor plan is traced at.
      for (const end of [
        { x: wall.x1, y: wall.y1 },
        { x: wall.x2, y: wall.y2 },
      ]) {
        this.graphics.circle(end.x, end.y, 4 * k).fill({ color: 0xffffff, alpha: 0.5 });
      }
    }

    // The chain in progress, with the segment that follows the pointer.
    const trace = this.trace();
    const chain = trace.points;
    if (chain && chain.length > 0) {
      const preview = trace.cursor ? [...chain, trace.cursor] : chain;
      const first = preview[0]!;
      this.graphics.moveTo(first.x, first.y);
      for (const point of preview.slice(1)) this.graphics.lineTo(point.x, point.y);
      this.graphics.stroke({
        color: WALL_COLORS[trace.kind],
        width: 4 * k,
        alpha: 0.6,
        cap: 'round',
      });
      for (const point of preview) {
        this.graphics.circle(point.x, point.y, 5 * k).fill({ color: 0xffffff, alpha: 0.8 });
      }
    }

    this.syncOpeningGlyphs(k);
  }

  /**
   * Clickable handles for doors and windows — the only wall objects a player may
   * ever touch.
   *
   * The padlock badge (stage 18d) is driven by `locked` alone and needs no notion
   * of who is looking: the server scrubs that flag out of every player's opening
   * list, so a `true` here can only have arrived on the GM's own socket. The data
   * is the gate, which is one fewer thing to get wrong than a role check would be.
   *
   * Both the glyph and the badge are refreshed on every pass rather than only at
   * creation: the GM can retype a door into a window under the same row id, and a
   * cached 🚪 over a window would be the map lying about what is there.
   */
  private syncOpeningGlyphs(k: number): void {
    const seen = new Set<number>();
    for (const opening of this.openings) {
      seen.add(opening.id);
      let node = this.openingNodes.get(opening.id);
      if (!node) {
        node = new Container();
        const glyph = new Text({
          text: '🚪',
          style: { fontFamily: 'system-ui, sans-serif', fontSize: 30 },
        });
        glyph.anchor.set(0.5, 0.5);
        glyph.label = 'glyph';
        node.addChild(glyph);
        const bolt = new Text({
          text: '🔒',
          style: { fontFamily: 'system-ui, sans-serif', fontSize: 16 },
        });
        bolt.anchor.set(0.5, 0.5);
        // Off the corner rather than over it: the glyph still has to read as a
        // door or a pane, and the eye is meant to catch the lock second.
        bolt.position.set(15, -15);
        bolt.visible = false;
        bolt.label = 'bolt';
        node.addChild(bolt);
        node.eventMode = 'static';
        node.cursor = 'pointer';
        node.on('pointerdown', (event: FederatedPointerEvent) => {
          if (event.button !== 0) return;
          // Przy uzbrojonym narzędziu ścian klik należy do warstwy (27k):
          // pierwszy zaznacza segment, dwuklik otwiera jego kartę. Klamka
          // działa wtedy, gdy narzędzie jest odłożone — tak jak przy stole.
          if (this.clicks.armed()) return;
          event.stopPropagation();
          this.clicks.click(opening.id);
        });
        this.openingNodes.set(opening.id, node);
        this.layer.addChild(node);
      }
      const centre = wallMidpoint(opening);
      node.position.set(centre.x, centre.y);
      node.scale.set(k);
      // Anything standing open is dimmed, so „what is blocking right now?" reads
      // from across the map without clicking — the same language the segments
      // themselves speak.
      node.alpha = opening.open ? 0.45 : 1;
      const glyph = node.getChildByLabel('glyph');
      if (glyph instanceof Text) glyph.text = OPENING_GLYPHS[opening.kind] ?? '🚪';
      const bolt = node.getChildByLabel('bolt');
      if (bolt) bolt.visible = opening.locked;
    }

    for (const [id, node] of this.openingNodes) {
      if (seen.has(id)) continue;
      this.openingNodes.delete(id);
      node.destroy(DESTROY_TREE);
    }
  }

  destroy(): void {
    this.openingNodes.clear();
  }
}
