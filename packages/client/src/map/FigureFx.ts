import { type ScenePoint, tokenHpShare } from '@vtt/shared';
import type { MapBoard } from './map-board.js';
import { furnitureRadius } from './token-ring.js';
import type { TokenNode } from './TokenNode.js';

/** Co na figurach rusza się z zegarem: tętno tury, obwódki, plamy ciepła, piki, dymki i drgnięcia. */
export class FigureFx {
  /** Ruch ograniczony w systemie zatrzymuje obrót, tętno i falę. */
  readonly reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

  constructor(private readonly map: MapBoard) {}

  /**
   * The „it is this one's turn" heartbeat (stage 27j).
   *
   * A halo that merely sits there is one more ring on a figure that already has
   * three; a halo that breathes is the only thing on the map that moves while
   * nothing is happening, and the eye finds it without being told. Slow — one
   * beat every two seconds — because the point is to be findable, not urgent.
   */
  readonly tickTurn = (): void => {
    const id = this.map.activeTokenId;
    if (!id) return;
    const node = this.map.tokenNodes.get(id);
    if (!node || node.destroyed) return;
    const phase = 0.5 + 0.5 * Math.sin((performance.now() / 1000) * Math.PI);
    node.pulseTurn(Math.round(phase * 20) / 20);
  };

  /**
   * Żywe obwódki figur (26.11, „Dynamic Token Rings” z Foundry) — jeden zegar
   * na wszystkie, jak tętno tury. Przy ograniczonym ruchu pierścień zostaje
   * z samym gradientem.
   */
  readonly tickRings = (): void => {
    const now = performance.now();
    for (const node of this.map.tokenNodes.values()) {
      if (!node.destroyed && node.visible) node.animateRing(now, this.reducedMotion);
    }
  };

  /** Termowizja (etap 75b): oddech plam i obwódki pod figurami, które idą. */
  readonly tickThermal = (): void => {
    if (this.map.destroyed) return;
    this.map.thermal.tick(performance.now(), this.reducedMotion, this.figureCircle);
  };

  /** Klatka pików radaru (etap 79h1): strzałka idzie za figurą i gaśnie. */
  readonly tickRadar = (): void => {
    if (this.map.destroyed) return;
    this.map.radar.setGrid(this.gridPx());
    this.map.radar.tick(Date.now(), this.reducedMotion, this.figureCircle);
  };

  private gridPx(): number {
    return this.map.scene?.grid.sizePx ?? 100;
  }

  /** Okrąg za całą oprawą figury (obrączka PW, obwódka właściciela) — pod nią znak by zginął. */
  private readonly figureCircle = (tokenId: string): { x: number; y: number; r: number } | null => {
    const node = this.map.tokenNodes.get(tokenId);
    if (!node || node.destroyed || !node.visible) return null;
    const extent = node.token.size * this.gridPx();
    const r = furnitureRadius(extent, tokenHpShare(node.token) !== null);
    return { x: node.x + extent / 2, y: node.y + extent / 2, r };
  };

  readonly tickBubbles = (): void => {
    if (this.map.destroyed || !this.map.bubbles.busy) return;
    const scene = this.map.scene;
    this.map.bubbles.tick(this.map.app.ticker.deltaMS, this.map.overlayScale(), (tokenId) => {
      const node = this.map.tokenNodes.get(tokenId);
      if (!node || node.destroyed || !scene) return null;
      return { x: node.x, y: node.y, extent: node.token.size * scene.grid.sizePx };
    });
  };

  /**
   * Figures caught mid-flinch, by the point the hit named (17.10). Found once
   * and remembered, so a figure that walks off during its shudder still gets
   * put back straight instead of staying a few pixels askew.
   */
  private readonly flinching = new Map<string, TokenNode>();

  /**
   * `MapFxLayer.shake`: the hit carries a point, not a token id (a hidden
   * figure's id must not reach a player), so the figure is the one centred
   * there. `pivot`, not `position` — the march and the sync own the position,
   * and a shudder written into it would fight them.
   */
  readonly shakeFigure = (at: ScenePoint, dx: number, dy: number): void => {
    const key = `${at.x}:${at.y}`;
    let node = this.flinching.get(key);
    if (!node || node.destroyed) {
      node = undefined;
      for (const candidate of this.map.tokenNodes.values()) {
        const half = candidate.side / 2;
        if (Math.abs(candidate.x + half - at.x) < 1 && Math.abs(candidate.y + half - at.y) < 1) {
          node = candidate;
          break;
        }
      }
      if (!node) return;
      this.flinching.set(key, node);
    }
    node.pivot.set(-dx, -dy);
    if (dx === 0 && dy === 0) this.flinching.delete(key);
  };
}
