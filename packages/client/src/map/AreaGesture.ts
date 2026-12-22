import { Graphics } from 'pixi.js';
import { metresPerPixel, type ScenePoint, snapToSquareCentre } from '@vtt/shared';
import type { MapBoard } from './map-board.js';

/**
 * A template the pointer drags around (stage 16d): the square a charge covers.
 * Klin śrutu (16g) zniknął spod kursora 17.10 (MG: „tego też nie powinno być”)
 * — strzał śrutem to zwykły klik w figurę, a stożek pokazuje dopiero efekt.
 */
export type AreaPreview = { kind: 'blast'; sideM: number };

/** Two previews are the same when their size is. */
function samePreview(a: AreaPreview | null, b: AreaPreview | null): boolean {
  if (a === null || b === null) return a === b;
  return a.sideM === b.sideM;
}

/** Skok z paska (19.10.2026): figura i lewe górne rogi pól, na które może skoczyć. */
export interface JumpTargets {
  tokenId: string;
  cells: readonly ScenePoint[];
}

function sameJumpTargets(a: JumpTargets | null, b: JumpTargets | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.tokenId === b.tokenId &&
    a.cells.length === b.cells.length &&
    a.cells.every((cell, index) => cell.x === b.cells[index]!.x && cell.y === b.cells[index]!.y)
  );
}
/**
 * The explosion template (stage 16d). Amber, and it is the only warm fill on
 * the map: everything else the overlay draws is a line, so a filled patch in a
 * colour nothing else uses reads as „this ground is about to be dangerous"
 * without a legend.
 */
const BLAST_COLOR = 0xfb923c;

/** Pola lądowania Skoku (19.10.2026) — inne niż zieleń marszu, bo to inny gest. */
const JUMP_COLOR = 0x2dd4bf;

/** Wzornik wybuchu pod kursorem i pola lądowania Skoku. */
export class AreaGesture {
  /**
   * The area template that follows the pointer (stages 16d, 16g).
   *
   * Set while a charge — or a shotgun loaded with shot — is in hand, and it is
   * the only thing in this file that knows about areas: the size comes from the
   * rules module through the action bar, and where the square lands comes from
   * the grid. The renderer's job is to make „it goes off *here*" visible before
   * the click, because the shape is the whole decision: a metre of pointer
   * travel is a person in or out.
   *
   * The two shapes differ in what the click then means, and the flag says so
   * without this file having to know why: a blast **replaces** the target (the
   * click lands on the ground), a cone only *shows* what a perfectly ordinary
   * shot at a figure will also sweep.
   */
  areaPreview: AreaPreview | null = null;
  /** Centre of the square (snapped) or the point the cone is aimed at. */
  private areaHover: ScenePoint | null = null;
  readonly blastGraphics = new Graphics();
  /** Pola lądowania Skoku wziętego z paska. */
  readonly jumpGraphics = new Graphics();
  jumpTargets: JumpTargets | null = null;
  /** Które z pól lądowania jest pod kursorem; -1 — żadne. */
  jumpHover = -1;

  constructor(private readonly map: MapBoard) {}

  /**
   * Arms — or puts away — the area template (stages 16d, 16g).
   *
   * `null` is „nothing of the sort in hand", which takes the shape off the map
   * and hands the pointer back to the route preview. Nothing here decides
   * whether the shot is legal; the bar has already asked the rules that
   * question, and the server asks it again when the dice fly.
   */
  setAreaPreview(preview: AreaPreview | null): void {
    if (this.map.destroyed) return;
    if (samePreview(this.areaPreview, preview)) return;
    this.areaPreview = preview;
    if (!preview) {
      this.areaHover = null;
      this.blastGraphics.clear();
    }
    this.map.tools.applyMapCursor();
  }

  /**
   * Skok z paska (19.10.2026): pola, na które figura może skoczyć — te, które
   * serwer przyjmie (`token:jump-options`), i tylko te. Null zdejmuje warstwę.
   *
   * Podgląd marszu stoi wtedy w miejscu (`trackWalkHover`): następny klik mówi,
   * gdzie figura wyląduje, a ślady butów obiecywałyby marsz.
   */
  setJumpTargets(targets: JumpTargets | null): void {
    if (this.map.destroyed) return;
    if (sameJumpTargets(this.jumpTargets, targets)) return;
    this.jumpTargets = targets;
    this.jumpHover = -1;
    if (targets) {
      this.map.walkPreview.walkHover = null;
      this.map.walkPreview.walkCursor = '';
      this.map.walkPreview.drawWalkPreview();
    }
    this.drawJumpTargets();
    this.map.tools.applyMapCursor();
  }

  /** Które pole lądowania leży pod punktem — indeks w `JumpTargets.cells` albo -1. */
  jumpCellAt(point: ScenePoint): number {
    const targets = this.jumpTargets;
    const scene = this.map.scene;
    const node = targets ? this.map.tokenNodes.get(targets.tokenId) : undefined;
    if (!targets || !scene || !node) return -1;
    const extent = node.token.size * scene.grid.sizePx;
    return targets.cells.findIndex(
      (cell) =>
        point.x >= cell.x &&
        point.x < cell.x + extent &&
        point.y >= cell.y &&
        point.y < cell.y + extent,
    );
  }

  trackJumpHover(point: ScenePoint): void {
    if (!this.jumpTargets) return;
    const hover = this.jumpCellAt(point);
    if (hover === this.jumpHover) return;
    this.jumpHover = hover;
    this.drawJumpTargets();
    this.map.tools.applyMapCursor();
  }

  /**
   * Pola lądowania: wypełniony kwadrat z obwódką, pod kursorem mocniejszy,
   * a od figury do niego kreska — skąd i dokąd figura przeleci.
   */
  drawJumpTargets(): void {
    this.jumpGraphics.clear();
    const targets = this.jumpTargets;
    const scene = this.map.scene;
    const node = targets ? this.map.tokenNodes.get(targets.tokenId) : undefined;
    if (!targets || !scene || !node || node.destroyed) return;
    const k = this.map.overlayScale();
    const extent = node.token.size * scene.grid.sizePx;
    const inset = Math.min(extent * 0.08, 6 * k);
    targets.cells.forEach((cell, index) => {
      const hovered = index === this.jumpHover;
      this.jumpGraphics
        .roundRect(
          cell.x + inset,
          cell.y + inset,
          extent - inset * 2,
          extent - inset * 2,
          Math.min(8 * k, extent / 6),
        )
        .fill({ color: JUMP_COLOR, alpha: hovered ? 0.34 : 0.14 })
        .stroke({ color: JUMP_COLOR, width: (hovered ? 3 : 2) * k, alpha: hovered ? 1 : 0.7 });
    });
    const hovered = targets.cells[this.jumpHover];
    if (!hovered) return;
    const half = extent / 2;
    this.jumpGraphics
      .moveTo(node.x + half, node.y + half)
      .lineTo(hovered.x + half, hovered.y + half)
      .stroke({ color: JUMP_COLOR, width: 2.5 * k, alpha: 0.85 });
  }

  /** Follows the pointer with the template; called from the move handler. */
  trackAreaHover(point: ScenePoint): void {
    const scene = this.map.scene;
    if (!this.areaPreview || !scene) {
      if (this.areaHover) {
        this.areaHover = null;
        this.blastGraphics.clear();
      }
      return;
    }
    // A blast snaps to the square it will be centred on.
    const aim = snapToSquareCentre(point, scene);
    if (this.areaHover && this.areaHover.x === aim.x && this.areaHover.y === aim.y) return;
    this.areaHover = aim;
    this.drawAreaPreview();
  }

  /**
   * The patch the shot would cover, drawn on the grid it snaps to.
   *
   * Deliberately a filled shape rather than an outline: the question the player
   * is answering is „who is inside", and an outline makes that a guess at the
   * edges — which is exactly where the rule bites.
   */
  private drawAreaPreview(): void {
    this.blastGraphics.clear();
    const scene = this.map.scene;
    const aim = this.areaHover;
    const preview = this.areaPreview;
    if (!scene || !aim || !preview) return;
    const perPixel = metresPerPixel(scene);
    if (perPixel <= 0) return;
    const k = this.map.overlayScale();
    const half = preview.sideM / perPixel / 2;
    this.blastGraphics
      .rect(aim.x - half, aim.y - half, half * 2, half * 2)
      .fill({ color: BLAST_COLOR, alpha: 0.18 })
      .stroke({ color: BLAST_COLOR, width: 2.5 * k, alpha: 0.9 });
    // A cross on the centre square: the charge lands on *that* one, and on a
    // 5×5 template the middle is otherwise impossible to point at.
    const cell = scene.grid.sizePx / 2;
    this.blastGraphics
      .moveTo(aim.x - cell, aim.y)
      .lineTo(aim.x + cell, aim.y)
      .moveTo(aim.x, aim.y - cell)
      .lineTo(aim.x, aim.y + cell)
      .stroke({ color: BLAST_COLOR, width: 2 * k, alpha: 0.75 });
  }
}
