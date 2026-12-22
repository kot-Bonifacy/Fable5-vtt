import {
  firstClosedFloorStep,
  laneHitsFigure,
  metresPerPixel,
  normalizeGridOffset,
  overlapsFigure,
  planWalk,
  pointInFigure,
  polylineMetres,
  type ScenePoint,
  type SceneView,
  snapTokenPosition,
  WALK_RADIUS_CELLS,
  type WalkFigure,
  walkGridForScene,
  type WalkPassable,
  type WalkStep,
} from '@vtt/shared';
import type { MapBoard } from './map-board.js';
import type { TokenNode } from './TokenNode.js';
import { walkClickBand, type WalkClickBand } from './walk-click.js';

/**
 * Longest route planned outside a fight, in metres. Inside one the turn budget
 * decides, and it is always smaller than this.
 */
const WALK_FREE_RANGE_M = 80;

/**
 * What is left of the dragged token's movement, as the tracker reports it
 * (stage 14c). Orientation only: the client cannot know about walls, and from
 * this stage it does not know about hard going either — the server does the
 * arithmetic and the reach circle is drawn from its answer.
 */
export interface MoveAllowance {
  tokenId: string;
  /** Metres still walkable this turn. */
  metresLeft: number;
  /** Metres of budget one metre of ground costs (2 in hard going). */
  costFactor: number;
  /**
   * Would going past this be refused? False for the GM, who may overspend — the
   * server logs it as „poza budżetem" and lets the figure walk (stage 14b).
   *
   * It decides whether a planned route is *cut* at the budget (stage 16e). Cut
   * for a player, because the alternative is a refusal and a snap-back; drawn
   * but not cut for the GM, because clipping them would be a rule the server
   * does not have.
   */
  enforced?: boolean;
  /**
   * Draw the reach circle around the token? Since 11.10.2026 only the GM's
   * view does (zlecenie MG): a ring of „how far you may go" around a player's
   * own figure broke immersion. The player still gets red footprints and a
   * route cut at the budget — they learn the limit while dragging.
   */
  showReach?: boolean;
  /**
   * Metres of budget the participant could still buy by taking the trade the
   * system offers — absent when that trade is gone.
   *
   * Orientation only, exactly like the rest of this record: the route is drawn
   * a second colour that far, and *nothing here spends anything*. Taking the
   * trade is still a button in the action bar, and the server still books it.
   */
  extraMetres?: number;
  /** What the system calls that trade („Bieg"), for the label on the map. */
  extraLabel?: string;
  /** Co ten handel kosztuje, zdaniem systemu („Bieg zużyje Akcję", etap 54). */
  extraHint?: string;
}

/** Trasa do celu z budżetem już przyłożonym (`planWalkRoute`). */
export interface WalkPlan {
  /** Cała trasa od figury do celu (albo do miejsca, gdzie się urwała). */
  points: ScenePoint[];
  /** Część trasy, którą Tura opłaca bez handlu. */
  walkable: ScenePoint[];
  truncated: boolean;
  metres: number;
  spent: number;
  complete: boolean;
  /** Metry gruntu całej trasy — z nich pas celu (etap 54). */
  fullMetres: number;
  /**
   * Trasa opłacona razem z drugim pasem (etap 54) — tylko gdy wychodzi poza
   * pierwszy pas, a budżet jest wymuszany; inaczej `null`.
   */
  extraWalk: { points: ScenePoint[]; complete: boolean } | null;
}

/** Trasa marszu: którędy, dokąd starcza Tury i gdzie wolno stanąć. */
export class WalkPlanner {
  moveAllowance: MoveAllowance | null = null;
  /**
   * „May a token stand here?", injected by the caller (stage 16e).
   *
   * The renderer deliberately never learns what makes a point passable. The GM
   * hands in a predicate reading real walls, a player one reading their own
   * field of view and the party's memory, and neither shape reaches this file —
   * the same bargain `planWalk` strikes in `shared`, one layer down.
   */
  walkPassable: WalkPassable | null = null;
  /** Edge test for callers whose obstacles are lines (the GM's walls). */
  walkCanStep: WalkStep | undefined = undefined;
  /**
   * The floor the server itself holds a player to on the drop (painted fog,
   * 13.09.2026), or undefined where it holds them to none. Unlike
   * `walkPassable` it also guards the landings snapped off a planned route.
   */
  walkEnforcedFloor: WalkPassable | undefined = undefined;

  constructor(private readonly map: MapBoard) {}

  /**
   * How far the token being dragged may still go (stage 14c).
   *
   * The circle it draws is explicitly *orientation*: it measures straight-line
   * reach, while the server charges the length of the route — so walking round
   * a corner runs out sooner than the ring suggests, and the ring is drawn
   * dashed and labelled to admit it. Walls are not in it at all: they never
   * leave the server, which is the whole reason the truth lives there.
   */
  setMoveAllowance(allowance: MoveAllowance | null): void {
    if (this.map.destroyed) return;
    this.moveAllowance = allowance;
    this.map.tokenDrag.drawMoveOverlay();
    this.map.walkPreview.updateReach();
  }

  /** The turn's remaining movement, but only when it belongs to the steered token. */
  walkBudget(): {
    metresLeft: number;
    costFactor: number;
    enforced: boolean;
    extraMetres: number;
    extraLabel: string | null;
    extraHint: string | null;
  } | null {
    const allowance = this.moveAllowance;
    if (!allowance || allowance.tokenId !== this.map.selection.selectedTokenId) return null;
    const extra = allowance.extraMetres ?? 0;
    return {
      metresLeft: allowance.metresLeft,
      costFactor: allowance.costFactor > 0 ? allowance.costFactor : 1,
      enforced: allowance.enforced !== false,
      extraMetres: extra > 0 ? extra : 0,
      extraLabel: extra > 0 ? (allowance.extraLabel ?? null) : null,
      extraHint: extra > 0 ? (allowance.extraHint ?? null) : null,
    };
  }

  /**
   * Plans the route to a point under the cursor, budget already applied.
   *
   * The route starts at the token's **real** position rather than at the cell it
   * snaps to: the server measures from where the figure stands, and a plan
   * measured from anywhere else would be billed differently than it was drawn.
   */
  planWalkRoute(goal: ScenePoint): WalkPlan | null {
    const scene = this.map.scene;
    const isPassable = this.walkPassable;
    const node = this.map.selection.selectedTokenId
      ? this.map.tokenNodes.get(this.map.selection.selectedTokenId)
      : undefined;
    if (!scene || !isPassable || !node || node.destroyed) return null;
    const cell = scene.grid.sizePx;
    const perPixel = metresPerPixel(scene);
    if (cell <= 0 || perPixel <= 0) return null;

    const grid = walkGridForScene(
      scene,
      normalizeGridOffset(scene.grid.offsetX, cell),
      normalizeGridOffset(scene.grid.offsetY, cell),
    );
    const budget = this.walkBudget();
    const enforced = budget?.enforced ? budget : null;
    // The search reaches exactly as far as the turn can pay for, plus a cell of
    // slack so the route may bulge round a corner on its way to the far edge.
    // „What the turn can pay for" now includes the trade — a band the player is
    // not allowed to walk into is still a band they have to be able to *see*,
    // and a route that stops at the green edge cannot show them where the amber
    // one ends.
    const reachM = enforced
      ? (enforced.metresLeft + enforced.extraMetres) / enforced.costFactor
      : WALK_FREE_RANGE_M;
    const radiusCells = Math.min(
      WALK_RADIUS_CELLS,
      Math.max(1, Math.ceil(reachM / (cell * perPixel)) + 1),
    );
    const extent = node.token.size * cell;
    const from = { x: node.x, y: node.y };
    // Etap 52: figury na drodze. Cel na zajętym polu planuje się z figurami,
    // na których nie wolno stanąć, jako przeszkodą — trasa kończy się obok.
    const rules = this.walkRulesFor(node) ?? { isPassable };
    const options = {
      grid,
      ...rules,
      size: node.token.size,
      radiusCells,
    };
    const snapScene = this.map.snapScene();
    const landing = (leg: ScenePoint): ScenePoint => {
      const corner = { x: leg.x - extent / 2, y: leg.y - extent / 2 };
      return snapScene ? snapTokenPosition(corner.x, corner.y, node.token.size, snapScene) : corner;
    };
    // One leg per insisted-on corner, then the leg to the cursor. A leg that
    // could not be finished ends the route there: walking past a waypoint you
    // asked for would be worse than stopping at it.
    const legs = [...this.map.walkPreview.walkWaypoints, goal];
    const points: ScenePoint[] = [from];
    let truncated = false;
    for (const [index, leg] of legs.entries()) {
      const start = points[points.length - 1]!;
      const occupied = index === legs.length - 1 && !this.canStandAt(node, landing(leg));
      const legOptions = occupied
        ? { ...options, ...(this.walkRulesFor(node, false) ?? rules) }
        : options;
      const plan = planWalk(start, { x: leg.x - extent / 2, y: leg.y - extent / 2 }, legOptions);
      if (!plan) return null;
      points.push(...plan.points.slice(1));
      if (plan.truncated) {
        truncated = true;
        break;
      }
    }
    const canStand = (end: ScenePoint): boolean => this.canStandAt(node, end);
    const clipped = this.clipToBudget(points, scene, node.token.size, enforced, canStand);
    // Etap 54: drugi pas (Bieg) przycina tę samą trasę dalej — marsz w bursztyn
    // dochodzi do celu, a nie do granicy zieleni.
    const extraWalk =
      enforced && !clipped.complete && enforced.extraMetres > 0
        ? this.clipToBudget(
            points,
            scene,
            node.token.size,
            {
              metresLeft: enforced.metresLeft + enforced.extraMetres,
              costFactor: enforced.costFactor,
            },
            canStand,
          )
        : null;
    return {
      points,
      walkable: clipped.points,
      truncated,
      metres: clipped.metres,
      spent: clipped.spent,
      complete: clipped.complete,
      fullMetres: polylineMetres(points, scene),
      extraWalk: extraWalk ? { points: extraWalk.points, complete: extraWalk.complete } : null,
    };
  }

  /** Pas, w którym leży cel tej trasy (etap 54) — z tego samego budżetu, co kolory śladów. */
  walkPlanBand(plan: WalkPlan): WalkClickBand {
    return walkClickBand({ metres: plan.fullMetres, truncated: plan.truncated }, this.walkBudget());
  }

  /**
   * How much of a planned route the turn can actually pay for.
   *
   * `clipWalkToBudget` in `shared` cuts on a **waypoint**, which is right for
   * the bot — its routes are planned unsmoothed precisely so that every cell is
   * a waypoint the cut can land on (20b) — and wrong here. A smoothed route
   * across open ground has exactly two points, start and end, so that cut
   * collapses to the start: „idź, ile starczy" would answer „nie ruszysz się"
   * for every click past the budget, which is what the search radius used to
   * hide by never planning that far in the first place.
   *
   * So the cut lands **on the metre** — and then snaps, because the server
   * snaps whatever landing it is sent and bills the path it arrives with
   * (`movementPath` appends the snapped position). An unsnapped end would be
   * nudged up to half a square further and refused for the difference, which is
   * the same trap `marchLanding` walks back out of. A snap that no longer fits
   * steps back a square at a time; a route with nowhere left to stand falls
   * back to the last whole waypoint, which is where this started.
   */
  private clipToBudget(
    points: readonly ScenePoint[],
    scene: SceneView,
    size: number,
    budget: { metresLeft: number; costFactor: number } | null,
    canStand: (landing: ScenePoint) => boolean = () => true,
  ): { points: ScenePoint[]; metres: number; spent: number; complete: boolean } {
    const first = points[0];
    const factor = budget && budget.costFactor > 0 ? budget.costFactor : 1;
    const full = polylineMetres(points, scene);
    if (!first) return { points: [], metres: 0, spent: 0, complete: true };
    if (!budget) return { points: [...points], metres: full, spent: full * factor, complete: true };

    // A tenth of a metre of slack: the metre count is rounded to one decimal on
    // both ends of the wire, and „12 m of 12 m" must not come back refused.
    const allowed = Math.max(0, budget.metresLeft) / factor;
    if (full <= allowed + 0.05) {
      return { points: [...points], metres: full, spent: full * factor, complete: true };
    }

    const kept: ScenePoint[] = [first];
    let overflow = 1;
    for (; overflow < points.length; overflow++) {
      const candidate = [...kept, points[overflow]!];
      if (polylineMetres(candidate, scene) > allowed + 0.05) break;
      kept.push(points[overflow]!);
    }
    const short = (): {
      points: ScenePoint[];
      metres: number;
      spent: number;
      complete: boolean;
    } => {
      const metres = polylineMetres(kept, scene);
      return { points: kept, metres, spent: metres * factor, complete: false };
    };

    const from = kept[kept.length - 1]!;
    const to = points[overflow];
    const snapScene = this.map.snapScene();
    const perPixel = metresPerPixel(scene);
    const cell = scene.grid.sizePx;
    if (!to || !snapScene || perPixel <= 0 || cell <= 0) return short();
    const legPx = Math.hypot(to.x - from.x, to.y - from.y);
    if (legPx <= 0) return short();

    const half = (size * cell) / 2;
    let along = (allowed - polylineMetres(kept, scene)) / perPixel;
    for (let tries = 0; tries < 6 && along > 0; tries++, along -= cell) {
      const reach = Math.min(along, legPx);
      const landing = snapTokenPosition(
        from.x + ((to.x - from.x) * reach) / legPx,
        from.y + ((to.y - from.y) * reach) / legPx,
        size,
        snapScene,
      );
      // A snap that lands back where the figure already stands is not a step.
      if (Math.abs(landing.x - from.x) < 1 && Math.abs(landing.y - from.y) < 1) continue;
      const candidate = [...kept, landing];
      const metres = polylineMetres(candidate, scene);
      if (metres > allowed + 0.05) continue;
      // The leg was planned clear for the whole figure, but the snap moves the
      // landing off it by up to half a square — enough to clip the corner of a
      // wall the route was hugging.
      if (
        this.walkCanStep &&
        !this.walkCanStep(
          { x: from.x + half, y: from.y + half },
          { x: landing.x + half, y: landing.y + half },
        )
      ) {
        continue;
      }
      // …and onto floor the server lets the figure stand on (13.09.2026): the
      // snap can put a corner of the body on a cell the leg never crossed.
      if (
        this.walkEnforcedFloor &&
        firstClosedFloorStep(
          [from, landing],
          this.walkFloorGrid(scene),
          this.walkEnforcedFloor,
          size,
        )
      ) {
        continue;
      }
      // …i nie na zajętym polu (etap 52): przez kompana się przechodzi, ale
      // cięcie budżetu nie może postawić figury na nim.
      if (!canStand(landing)) continue;
      return { points: candidate, metres, spent: metres * factor, complete: false };
    }
    return short();
  }

  /**
   * Figury na drodze figury gracza (etap 52) — te same reguły co
   * `refuseWalkThroughFigures` na serwerze: gracz widzi dokładnie te figury,
   * które serwer bierze pod uwagę, bo dostaje tę samą listę. MG chodzi bez
   * nich. Figura, na którą idący już nachodzi, nie liczy się (może z niej zejść).
   */
  walkFiguresFor(mover: TokenNode): { pass: WalkFigure[]; land: WalkFigure[]; key: string } | null {
    const scene = this.map.scene;
    if (this.map.viewerIsGm || !scene) return null;
    const cell = scene.grid.sizePx;
    const start = { x: mover.x, y: mover.y };
    const pass: WalkFigure[] = [];
    const land: WalkFigure[] = [];
    const parts: string[] = [];
    for (const node of this.map.tokenNodes.values()) {
      if (node === mover || node.destroyed) continue;
      const token = node.token;
      if (token.container) continue;
      const figure = { x: node.x, y: node.y, size: token.size };
      if (overlapsFigure(start, mover.token.size, cell, figure)) continue;
      const blocks = this.map.events.figureBlocksPassage
        ? this.map.events.figureBlocksPassage(token)
        : token.ownerId === null && token.partyVision !== true;
      land.push(figure);
      if (blocks) pass.push(figure);
      parts.push(
        [Math.round(figure.x), Math.round(figure.y), figure.size, blocks ? 1 : 0].join(','),
      );
    }
    return { pass, land, key: parts.join(';') };
  }

  /**
   * Predykaty planera z figurami na drodze. `standOn: false` — figury, na
   * których nie da się stanąć, też są przeszkodą (cel na zajętym polu: trasa
   * kończy się obok).
   */
  walkRulesFor(
    mover: TokenNode,
    standOn = true,
  ): { isPassable: WalkPassable; canStep?: WalkStep } | null {
    const isPassable = this.walkPassable;
    const scene = this.map.scene;
    if (!isPassable || !scene) return null;
    const canStep = this.walkCanStep;
    const figures = this.walkFiguresFor(mover);
    const blocking = figures ? (standOn ? figures.pass : figures.land) : [];
    if (blocking.length === 0) return { isPassable, ...(canStep ? { canStep } : {}) };
    const cell = scene.grid.sizePx;
    return {
      isPassable: (point) =>
        isPassable(point) && !blocking.some((figure) => pointInFigure(point, figure, cell)),
      canStep: (a, b) =>
        (!canStep || canStep(a, b)) &&
        !blocking.some((figure) => laneHitsFigure(a, b, figure, cell)),
    };
  }

  /** Czy figura gracza może stanąć w `landing` (etap 52: nie na zajętym polu). */
  canStandAt(mover: TokenNode, landing: ScenePoint): boolean {
    const figures = this.walkFiguresFor(mover);
    const scene = this.map.scene;
    if (!figures || !scene) return true;
    const cell = scene.grid.sizePx;
    return !figures.land.some((figure) => overlapsFigure(landing, mover.token.size, cell, figure));
  }

  /** The lattice `firstClosedFloorStep` samples a landing on — the planner's own. */
  walkFloorGrid(scene: SceneView): { cell: number; originX: number; originY: number } {
    const cell = scene.grid.sizePx;
    return {
      cell,
      originX: normalizeGridOffset(scene.grid.offsetX, cell),
      originY: normalizeGridOffset(scene.grid.offsetY, cell),
    };
  }
}
