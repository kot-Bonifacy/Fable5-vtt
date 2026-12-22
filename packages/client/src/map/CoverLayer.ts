import { Container, Graphics, Text } from 'pixi.js';
import { coverStanding, type CoverView, type Rect, type ScenePoint } from '@vtt/shared';
import {
  coversAtPoint,
  newCoverRevealState,
  setCoverHovered,
  stepCoverReveal,
  type CoverRevealState,
} from './cover-reveal.js';
import { strokeDashedRect } from './dashed-rect.js';
import type { LayerView } from './layer-view.js';
import { DESTROY_TREE } from './pixi-destroy.js';

/**
 * Cover (stage 16c). Steel-grey rather than a colour of its own: a car is part
 * of the map, and the palette of this layer has to stay quieter than the tokens
 * standing on it. A wreck keeps the shape and loses the weight.
 */
const COVER_FILL_COLOR = 0x64748b;

const COVER_STROKE_COLOR = 0xcbd5e1;

const COVER_WRECK_COLOR = 0x94a3b8;

/** Green while it will hold, amber while it might, red when it is nearly gone. */
function coverBarColor(ratio: number): number {
  if (ratio > 0.6) return 0x4ade80;
  if (ratio > 0.25) return 0xfbbf24;
  return 0xf87171;
}

/** Osłony (etap 16c): MG widzi je zawsze, gracz pod kursorem (10.12, `cover-reveal.ts`). */
export class CoverLayer {
  /**
   * Cover (stage 16c). Map content like the public drawings, so it sits *under*
   * the tokens — a figure crouching behind a car must not be hidden by the car
   * — and under the fog, which conceals it exactly as it conceals the map.
   */
  readonly layer = new Container();
  private readonly graphics = new Graphics();
  /**
   * One node per cover — rectangle, bar and label („Samochód 18/25") — kept in
   * step with the rows. Its own node because each cover fades on its own: the
   * players see one only under the pointer (10.12.2026, `cover-reveal.ts`).
   */
  private readonly nodes = new Map<
    number,
    { node: Container; graphics: Graphics; label: Text; reveal: CoverRevealState }
  >();
  private readonly nodeLayer = new Container();
  /** Covers under the pointer on the last move — the ones to keep shown. */
  private hovered = new Set<number>();
  covers: CoverView[] = [];

  constructor(
    private readonly view: LayerView,
    /** Prostokąt spod palca MG, póki go nie puści. */
    private readonly pending: () => Rect | null,
  ) {
    // The covers themselves under the GM's half-drawn rectangle.
    this.layer.addChild(this.nodeLayer, this.graphics);
  }

  /** Ile osłon świeci w tej chwili — dla haka E2E. */
  get shown(): number {
    return [...this.nodes.values()].filter((entry) => entry.node.visible).length;
  }

  /**
   * The cover layer (stage 16c) — the one map object everybody sees, so this
   * runs for players as well as for the GM.
   *
   * What it has to say in one glance is „will this stop a bullet, and for how
   * much longer": hence the body-point bar along the top edge, and hence a
   * wrecked cover drawn as a pale outline rather than removed. A wreck is still
   * scenery, and „the car is gone" would be a worse lie than „the car is a
   * wreck" — it stopped being cover, not being there.
   */
  set(covers: CoverView[]): void {
    this.covers = covers;
    this.draw();
  }

  /**
   * Which covers the pointer stands on (10.12.2026). Geometry rather than Pixi
   * hit-testing: the layer is not interactive, a figure standing on the cover
   * still counts as „on it", and a faded cover has nothing to hit.
   */
  trackHover(point: ScenePoint | null): void {
    const now = performance.now();
    const under = point ? coversAtPoint(this.covers, point) : new Set<number>();
    for (const [id, entry] of this.nodes) {
      setCoverHovered(entry.reveal, under.has(id), now);
    }
    this.hovered = under;
  }

  /** Rozjaśnia i wygasza osłony gracza (10.12.2026); MG ma je zawsze. */
  tick(deltaMS: number, reducedMotion: boolean): void {
    const now = performance.now();
    for (const { node, reveal } of this.nodes.values()) {
      if (!stepCoverReveal(reveal, now, deltaMS, this.view.isGm(), reducedMotion)) {
        continue;
      }
      node.alpha = reveal.alpha;
      node.visible = reveal.alpha > 0;
    }
  }

  draw(): void {
    const k = this.view.scale();
    this.graphics.clear();
    const seen = new Set<number>();
    const now = performance.now();

    for (const cover of this.covers) {
      seen.add(cover.id);
      let entry = this.nodes.get(cover.id);
      if (!entry) {
        const node = new Container();
        const graphics = new Graphics();
        const label = new Text({
          text: '',
          style: {
            fontFamily: 'system-ui, sans-serif',
            fontSize: 14,
            fill: 0xf2f4f8,
            stroke: { color: 0x000000, width: 3 },
          },
        });
        label.anchor.set(0.5, 0.5);
        node.addChild(graphics, label);
        const reveal = newCoverRevealState(this.view.isGm());
        // A cover that appears under a pointer already standing there (a GM
        // drawing it, a row from the server) is under the pointer.
        if (this.hovered.has(cover.id)) setCoverHovered(reveal, true, now);
        node.alpha = reveal.alpha;
        node.visible = reveal.alpha > 0;
        entry = { node, graphics, label, reveal };
        this.nodes.set(cover.id, entry);
        this.nodeLayer.addChild(node);
      }
      const { graphics, label } = entry;
      graphics.clear();
      const standing = coverStanding(cover);
      // A cover hidden from the players (21.10.2026) only ever reaches the GM,
      // and is drawn the way a hidden zone is: dashed and fainter.
      const hidden = cover.hidden;
      const edge = {
        color: standing ? COVER_STROKE_COLOR : COVER_WRECK_COLOR,
        width: (standing ? 3 : 2) * k,
        alpha: (standing ? 0.95 : 0.5) * (hidden ? 0.7 : 1),
      };
      graphics
        .rect(cover.x, cover.y, cover.width, cover.height)
        .fill({ color: COVER_FILL_COLOR, alpha: (standing ? 0.32 : 0.1) * (hidden ? 0.5 : 1) });
      if (hidden) {
        strokeDashedRect(graphics, cover, 14 * k, 9 * k, edge);
      } else {
        graphics.rect(cover.x, cover.y, cover.width, cover.height).stroke(edge);
      }

      if (standing && cover.hpMax > 0) {
        // The bar rides on the top edge rather than floating above it: at table
        // zoom anything detached from the rectangle reads as a separate object.
        const ratio = Math.max(0, Math.min(1, cover.hpCurrent / cover.hpMax));
        const height = 4 * k;
        graphics
          .rect(cover.x, cover.y, cover.width, height)
          .fill({ color: 0x000000, alpha: 0.45 })
          .rect(cover.x, cover.y, cover.width * ratio, height)
          .fill({ color: coverBarColor(ratio), alpha: 0.9 });
      }

      label.text =
        (standing ? `${cover.name} ${cover.hpCurrent}/${cover.hpMax}` : `${cover.name} (wrak)`) +
        (hidden ? ' (ukryta)' : '');
      label.scale.set(k);
      label.alpha = standing ? 0.95 : 0.5;
      label.position.set(cover.x + cover.width / 2, cover.y + cover.height / 2);
    }

    for (const [id, entry] of this.nodes) {
      if (seen.has(id)) continue;
      this.nodes.delete(id);
      entry.node.destroy(DESTROY_TREE);
    }

    // The rectangle under the pointer, while the GM is dragging one out.
    const pending = this.pending();
    if (pending) {
      this.graphics
        .rect(pending.x, pending.y, pending.width, pending.height)
        .fill({ color: COVER_FILL_COLOR, alpha: 0.2 })
        .stroke({ color: COVER_STROKE_COLOR, width: 2 * k, alpha: 0.8 });
    }
  }
}
