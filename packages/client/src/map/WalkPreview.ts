import { Graphics } from 'pixi.js';
import {
  metresPerPixel,
  normalizeGridOffset,
  reachableCells,
  type ScenePoint,
  WALK_RADIUS_CELLS,
  walkGridForScene,
  type WalkPassable,
  type WalkStep,
} from '@vtt/shared';
import { FootprintPool } from './FootprintTrail.js';
import type { MapBoard } from './map-board.js';
import type { WalkPlan } from './WalkPlanner.js';

/**
 * Shaded floor: the squares the turn can still pay for (stage 27j).
 *
 * Cool and faint on purpose. The route is the loud thing on this layer, and a
 * fill that competed with it would turn „where may I go" and „where am I
 * going" into one indistinguishable green.
 */
const REACH_FILL = 0x38bdf8;
const REACH_FILL_ALPHA = 0.1;
const REACH_EDGE_ALPHA = 0.45;

/** Route preview colours: what will be walked, and what will not. */
const WALK_COLOR = 0x4ade80;
const WALK_COLOR_BEYOND = 0x94a3b8;
/**
 * The second reach band: ground this turn still reaches, but only by taking the
 * trade the system offers („Bieg" — the Action spent on another Move Action).
 *
 * Amber because the two questions are „will I get there" and „what will it
 * cost me", and a second green would answer the first one twice. It is a
 * *line* colour: the one warm **fill** on the map is still the blast template
 * below, which nothing else may take.
 */
const WALK_COLOR_EXTRA = 0xfbbf24;
/** „Walk that way" — a route that ends at the edge of what is known. */
const WALK_COLOR_UNKNOWN = 0x38bdf8;

/** Podgląd trasy pod kursorem, wskazany cel, punkty trasy i zasięg Tury. */
export class WalkPreview {
  walkPreviewFor: string | null = null;
  /**
   * Cel wskazany pierwszym kliknięciem (etap 52; od etapu 54 tylko w turze
   * figury, gdy cel leży poza zielonym pasem): podgląd trasy stoi na nim,
   * a drugi klik w to samo pole rusza figurę. Klik gdzie indziej przestawia
   * cel, `Esc`, prawy klik w puste i zmiana figury go zdejmują.
   */
  walkTarget: ScenePoint | null = null;
  /**
   * Czy kursor niesie teraz `Alt`, czyli czy klik w podłogę byłby pingiem.
   *
   * Wyłącznie po to, żeby mapa nie rysowała trasy marszu, której ten klik nie
   * wykona — ping sam z siebie nie potrzebuje żadnego stanu.
   */
  pingArmed = false;
  /** Why this token may not walk at all („Powalony"), or null when it may. */
  walkRefusal: string | null = null;
  /** The route under the cursor and the march, drawn above everything. */
  readonly walkGraphics = new Graphics();
  /**
   * Footprints along that route (repair session 23.08) — the plan under the
   * cursor, drawn before a single metre is walked.
   */
  readonly routePrints = new FootprintPool();
  /**
   * The floor the turn can still pay for (stage 27j).
   *
   * Its own layer under the route, because the two answer different questions
   * and change at different rates: the shading moves when the figure or its
   * budget does, the route moves with every pointer event.
   */
  readonly reachGraphics = new Graphics();
  /** Cells the shading was computed for, keyed like `walkHover`. */
  reach: { key: string; cells: ScenePoint[] } | null = null;
  /**
   * Last planned route, keyed by the goal cell. A* would otherwise run on every
   * pointer event — dozens of times a second — to produce the same polyline.
   */
  walkHover: (WalkPlan & { key: string }) | null = null;
  /** Cursor the route preview asks for; '' leaves the tool cursors alone. */
  walkCursor = '';
  /**
   * Corners the player insisted on with Shift+click (stage 16e).
   *
   * The escape hatch for the one thing an automatic route cannot know: *why*
   * you are going somewhere. The shortest way past a doorway may be the way
   * past the doorway somebody is aiming through, and no pathfinder is going to
   * work that out. Each waypoint is planned to in turn, so the legs still go
   * round corners — this bends the route, it does not replace it.
   */
  walkWaypoints: ScenePoint[] = [];

  constructor(private readonly map: MapBoard) {}

  /** Zmiana sceny: cel, punkty trasy i zasięg należą do figury, której już nie ma. */
  clear(): void {
    this.dropRoute();
    this.reach = null;
    this.reachGraphics.clear();
    this.setWalkCursor('');
  }

  /** Zdejmuje trasę z mapy razem z celem i punktami, które ją prowadziły. */
  dropRoute(): void {
    this.walkWaypoints = [];
    this.walkTarget = null;
    this.walkHover = null;
    this.walkGraphics.clear();
    this.routePrints.hide();
  }

  /**
   * Hands in what counts as walkable ground (stage 16e).
   *
   * Null switches route planning off entirely, which is what a scene with no
   * visibility model wants: with no walls and no polygons there is nothing to
   * walk *round*, and a straight line is the whole of the answer.
   *
   * `enforcedFloor` is the part of that ground the server holds a player to on
   * the drop — revealed floor under painted fog (13.09.2026). A landing snapped
   * off a planned route has to stay on it. A field of view is left out on
   * purpose: the server does not judge one, and a sight that has moved on
   * behind a marching figure would pull every interrupted march back a square.
   */
  setWalkPassable(
    isPassable: WalkPassable | null,
    canStep?: WalkStep,
    enforcedFloor?: WalkPassable,
  ): void {
    if (this.map.destroyed) return;
    this.map.planner.walkPassable = isPassable;
    this.map.planner.walkCanStep = canStep;
    this.map.planner.walkEnforcedFloor = enforcedFloor;
    this.walkHover = null;
    // New rules, so the shaded floor has to be flooded again even though the
    // figure has not moved and its turn has not changed: those are all the
    // cache key knows about. Without this line a wall drawn — or rubbed out —
    // during somebody's turn left the old shape on the map until the token was
    // nudged, which is exactly what it looked like when 27j was checked.
    this.reach = null;
    this.drawWalkPreview();
    this.updateReach();
  }

  /**
   * Why the selected token may not walk right now — „Powalony", „nie twoja
   * tura" — or null when it may. The sentence is the caller's, because every
   * one of those reasons is a rule and rules live in the game system.
   */
  setWalkRefusal(reason: string | null): void {
    if (this.map.destroyed || this.walkRefusal === reason) return;
    this.walkRefusal = reason;
    this.walkHover = null;
    this.drawWalkPreview();
    this.updateReach();
    this.map.tools.applyMapCursor();
  }

  /** Czy klik wskazał cel, który czeka na drugi klik (etap 54) — dla haka E2E. */
  hasWalkTarget(): boolean {
    return this.walkTarget !== null;
  }

  /**
   * Zdejmuje cel wskazany pierwszym kliknięciem (etap 52) i punkty trasy
   * z `Shift` + klik (etap 54); `true`, gdy coś z tego było.
   */
  cancelWalkTarget(): boolean {
    if (!this.walkTarget && this.walkWaypoints.length === 0) return false;
    this.walkTarget = null;
    this.walkWaypoints = [];
    this.walkHover = null;
    this.setWalkCursor('');
    this.drawWalkPreview();
    this.map.events.onWalkNote?.(null);
    return true;
  }

  /**
   * Czy zaznaczenie rysuje trasę pod kursorem (etap 54, decyzje MG z 17.10,
   * wzór BG3): tylko w turze tej figury — z budżetu Tury — i
   * przy jawnym planowaniu punktami trasy (`Shift` + klik). Poza walką i w
   * cudzej turze pod kursorem nie ma nic, a klik w podłoże od razu rusza.
   */
  private walkPreviewShown(): boolean {
    return this.walkWaypoints.length > 0 || this.walkInTurn();
  }

  /**
   * Czy figura chodzi z budżetu Tury (jej tura w walce) — tylko wtedy klik poza
   * zielonym pasem czeka na drugi (etap 54). Punkty trasy poza walką rysują
   * trasę, ale klik w cel i tak rusza od razu.
   */
  walkInTurn(): boolean {
    return this.map.planner.walkBudget() !== null;
  }

  /**
   * Recomputes the route under the cursor, at most once per destination cell.
   *
   * Without the cache A* runs on every pointer event — dozens of times a second
   * — to produce the polyline it produced last time. The key carries everything
   * that can change the answer, so it also serves as the invalidation.
   */
  trackWalkHover(point: ScenePoint): void {
    // Wskazany cel trzyma podgląd na sobie, póki ręka nie wskaże innego (etap 52).
    if (this.walkTarget) point = this.walkTarget;
    const scene = this.map.scene;
    const node = this.map.selection.node;
    const blocked =
      this.map.marching.march !== null ||
      this.map.tokenDrag.drag !== null ||
      // Turning a figure is not planning a walk (stage 27j): the knob is
      // dragged across the map, and every frame of that would otherwise draw a
      // route to wherever the hand happened to be.
      this.map.facing.rotating !== null ||
      this.map.tools.rulerMode ||
      // `Alt` w dłoni: ten klik jest pingiem, nie marszem (etap 35).
      this.pingArmed ||
      // A charge in hand owns the click: the next one says where it lands, not
      // where the figure walks (stage 16d).
      this.map.area.areaPreview !== null ||
      // Skok w ręku tak samo: następny klik mówi, gdzie figura wyląduje.
      this.map.area.jumpTargets !== null ||
      // A weapon in hand no longer freezes the map (stage 16f): only the
      // pointer actually resting on a target does, because that click is
      // already spoken for.
      this.map.aim.aimTokenId !== null ||
      this.map.tools.mapToolArmed;
    if (!scene || !node || node.destroyed || blocked || !this.map.planner.walkPassable) {
      if (this.walkHover || this.walkCursor) {
        this.walkHover = null;
        this.walkCursor = '';
        this.drawWalkPreview();
        this.map.tools.applyMapCursor();
      }
      return;
    }
    if (this.walkRefusal) {
      this.walkHover = null;
      this.setWalkCursor('not-allowed');
      this.drawWalkPreview();
      return;
    }
    // Etap 54: bez podglądu (poza walką, cudza tura) pod kursorem nie ma nic —
    // ani śladów, ani liczenia trasy. Wskazany cel trzyma podgląd na sobie.
    if (!this.walkTarget && !this.walkPreviewShown()) {
      if (this.walkHover || this.walkCursor) {
        this.walkHover = null;
        this.setWalkCursor('');
        this.drawWalkPreview();
      }
      return;
    }

    const cell = scene.grid.sizePx || 1;
    const budget = this.map.planner.walkBudget();
    const key = [
      node.tokenId,
      Math.round(node.x),
      Math.round(node.y),
      Math.floor(point.x / cell),
      Math.floor(point.y / cell),
      budget ? budget.metresLeft : -1,
      budget ? budget.costFactor : 1,
      budget ? budget.extraMetres : 0,
      this.walkWaypoints.length,
      this.map.planner.walkFiguresFor(node)?.key ?? '',
    ].join(':');
    if (this.walkHover?.key === key) return;

    const route = this.map.planner.planWalkRoute(point);
    this.walkHover = route ? { key, ...route } : null;
    this.setWalkCursor(route === null ? '' : route.truncated ? 'alias' : 'pointer');
    this.drawWalkPreview();
  }

  setWalkCursor(cursor: string): void {
    if (this.walkCursor === cursor) return;
    this.walkCursor = cursor;
    this.map.tools.applyMapCursor();
  }

  /**
   * Paints the route as a trail of boot prints, coloured by how much of the
   * turn each metre of it costs: green while this turn's movement pays for it,
   * amber where it is reached only by taking the trade the system offers
   * („Bieg" — the Action spent on a second Move Action), grey where the turn
   * cannot reach at all. Where the green runs out is where the figure stops.
   *
   * The bands are the point of the preview (repair session 23.08). „Idź, ile
   * starczy" (16e) told the player where they would *land*; it never told them
   * how far this turn could go **at most**, and that is the number a plan is
   * made of — whether the cover across the street is one Action away or two
   * decides the turn before a single metre is spent.
   *
   * Prints and nothing else (MG, 23.08). The route started out with a line
   * under the prints, a number on every leg, a total and a „Bieg" figure, a bar
   * where each band ended and an ✖ on the landing square; one by one they all
   * came off. What is left says the same thing: the prints have a direction, a
   * gait and a spacing of one metre, and their colour is the answer. Precision
   * past that is the ruler's job, not the route's.
   *
   * The amber band is a decision since stage 54 (MG, wzór BG3): the first
   * click into it marks the target and says what it costs, the second walks
   * the whole way and the server books the trade (`token:walk` with `extra`).
   * The preview itself is drawn only in the figure's turn (`walkPreviewShown`).
   */
  drawWalkPreview(): void {
    // Czyja trasa jest narysowana — dla legendy śladów (#69). `finally`, bo
    // podgląd ma kilka wyjść, a każde musi powiedzieć, co zostało na mapie.
    let shown: string | null = null;
    try {
      this.walkGraphics.clear();
      this.routePrints.hide();
      const hover = this.walkHover;
      const scene = this.map.scene;
      const node = this.map.selection.node;
      if (!hover || !scene || !node || node.destroyed || this.map.marching.march) return;
      if (hover.points.length < 2) return;
      // Etap 54: trasa liczona dla kliku bez podglądu nie trafia na mapę.
      if (!this.walkTarget && !this.walkPreviewShown()) return;

      const half = (node.token.size * scene.grid.sizePx) / 2;
      const k = this.map.overlayScale();
      const budget = this.map.planner.walkBudget();
      const color = hover.truncated ? WALK_COLOR_UNKNOWN : WALK_COLOR;
      // Band edges in metres of *ground*, which is what the route is measured in;
      // the budget is in metres of turn, and hard going makes the two differ.
      const moveGround = budget ? budget.metresLeft / budget.costFactor : Infinity;
      const extraGround = budget
        ? (budget.metresLeft + budget.extraMetres) / budget.costFactor
        : Infinity;
      const bandAt = (metres: number): { color: number; alpha: number } => {
        if (metres <= moveGround + 0.05) return { color, alpha: 0.95 };
        if (metres <= extraGround + 0.05) return { color: WALK_COLOR_EXTRA, alpha: 0.9 };
        return { color: WALK_COLOR_BEYOND, alpha: 0.45 };
      };
      this.map.prints.drawFootprints(this.routePrints, hover.points, scene, half, bandAt);

      // Wskazany cel (etap 52): pole, na którym figura stanie, podświetlone,
      // póki drugi klik go nie potwierdzi. Samo wypełnienie — kresek na trasie
      // nie ma (MG, 23.08).
      // Etap 54: cel w bursztynie stoi tam, dokąd dojdzie Bieg, i ma jego kolor.
      const band = this.map.planner.walkPlanBand(hover);
      const lane = band === 'extra' && hover.extraWalk ? hover.extraWalk.points : hover.walkable;
      const landing = lane[lane.length - 1];
      if (this.walkTarget && landing && lane.length > 1) {
        const extent = node.token.size * scene.grid.sizePx;
        this.walkGraphics
          .rect(landing.x, landing.y, extent, extent)
          .fill({ color: band === 'extra' ? WALK_COLOR_EXTRA : WALK_COLOR, alpha: 0.28 });
      }

      // The corners the player insisted on, so „I asked for this route" is visible
      // while it is being built rather than only inferable from its shape.
      for (const waypoint of this.walkWaypoints) {
        this.walkGraphics
          .circle(waypoint.x, waypoint.y, 5 * k)
          .fill({ color: 0xfacc15, alpha: 0.9 });
      }

      // Nothing else on the route (MG, 23.08).
      //
      // The preview grew a bar where each band ended, a big ✖ on the landing
      // square, a number on every leg, a total, and what „Bieg" would buy — and
      // one by one they all came off. Each was a second way of saying what the
      // colours already say, drawn at a precision nobody plans a turn to. Where
      // the green runs out is where the figure stops; that is the whole message,
      // and anyone who wants the exact metre has the ruler.
      shown = node.tokenId;
    } finally {
      if (shown !== this.walkPreviewFor) {
        this.walkPreviewFor = shown;
        this.map.events.onWalkPreview?.(shown);
      }
    }
  }

  /**
   * The floor this turn can still pay for (stage 27j).
   *
   * Only inside a fight, where a turn has a number: out of combat the answer is
   * „anywhere you can see", and flooding eighty metres of map to say so would
   * be a lot of work to draw a shrug.
   *
   * Drawn for the GM only since 17.10 — players were never meant to see ranges
   * of this kind. The GM's budget is **not** enforced (14b: going over is
   * logged, not refused), so the shading is a reading, not a fence.
   *
   * Recomputed on the same three things that can change the answer — which
   * figure is steered, where it stands, how much of its turn is left — and
   * cached on exactly those, because the flood is a few hundred nodes and the
   * pointer moves sixty times a second.
   */
  updateReach(): void {
    const scene = this.map.scene;
    const node = this.map.selection.node;
    const budget = this.map.planner.walkBudget();
    const isPassable = this.map.planner.walkPassable;
    const cell = scene?.grid.sizePx ?? 0;
    const perPixel = scene ? metresPerPixel(scene) : 0;
    // Graczowi zasięgu się nie maluje (MG, 17.10: „nie chcę, żeby gracze
    // widzieli tego typu zasięgi”) — tak jak siatki. Odpowiedź „tu już nie
    // dojdziesz” daje mu podgląd trasy z pasami pod kursorem.
    if (
      !this.map.viewerIsGm ||
      !scene ||
      !node ||
      node.destroyed ||
      !isPassable ||
      !budget ||
      this.walkRefusal ||
      cell <= 0 ||
      perPixel <= 0
    ) {
      if (this.reach) {
        this.reach = null;
        this.reachGraphics.clear();
      }
      return;
    }
    // A figure with nothing left to spend gets no shading at all (stage 27j
    // backlog): the flood would answer with the starting cell alone, and one
    // pale square under the feet reads as „this token is selected", not as
    // „you have no way out of here". The route preview under the cursor still
    // says no with its ✖, which is the message that was wanted.
    if (budget.metresLeft <= 0) {
      if (this.reach) {
        this.reach = null;
        this.reachGraphics.clear();
      }
      return;
    }
    const metresPerCell = cell * perPixel;
    const budgetCells = budget.metresLeft / budget.costFactor / metresPerCell;
    const figures = this.map.planner.walkFiguresFor(node);
    const key = [
      node.tokenId,
      Math.round(node.x),
      Math.round(node.y),
      budget.metresLeft,
      budget.costFactor,
      node.token.size,
      figures?.key ?? '',
    ].join(':');
    if (this.reach?.key === key) return;

    const grid = walkGridForScene(
      scene,
      normalizeGridOffset(scene.grid.offsetX, cell),
      normalizeGridOffset(scene.grid.offsetY, cell),
    );
    const rules = this.map.planner.walkRulesFor(node) ?? { isPassable };
    const cells = reachableCells(
      { x: node.x, y: node.y },
      {
        grid,
        ...rules,
        size: node.token.size,
        radiusCells: Math.min(WALK_RADIUS_CELLS, Math.max(1, Math.ceil(budgetCells) + 1)),
        budgetCells,
      },
    ).filter((spot) => this.map.planner.canStandAt(node, spot));
    this.reach = { key, cells };
    this.drawReach();
  }

  /**
   * Shades the reachable floor and draws a line round the outside of it.
   *
   * Drawn as a *union of squares*, not as one square per answer: a 2×2 figure
   * gets one anchor per position and four squares of floor, and painting the
   * footprints one on top of another would stack their alpha into a mess. The
   * outline is the edges no neighbour claims, which is what makes the shape
   * read as one area instead of a mosaic.
   */
  drawReach(): void {
    this.reachGraphics.clear();
    const scene = this.map.scene;
    const reach = this.reach;
    const node = this.map.selection.node;
    if (!scene || !reach || !node || node.destroyed) return;
    const cell = scene.grid.sizePx;
    const size = node.token.size;
    const covered = new Set<string>();
    for (const anchor of reach.cells) {
      const col = Math.round((anchor.x - normalizeGridOffset(scene.grid.offsetX, cell)) / cell);
      const row = Math.round((anchor.y - normalizeGridOffset(scene.grid.offsetY, cell)) / cell);
      for (let dr = 0; dr < size; dr++) {
        for (let dc = 0; dc < size; dc++) covered.add(`${col + dc},${row + dr}`);
      }
    }
    const originX = normalizeGridOffset(scene.grid.offsetX, cell);
    const originY = normalizeGridOffset(scene.grid.offsetY, cell);
    for (const cellKey of covered) {
      const [col, row] = cellKey.split(',').map(Number) as [number, number];
      this.reachGraphics.rect(originX + col * cell, originY + row * cell, cell, cell);
    }
    this.reachGraphics.fill({ color: REACH_FILL, alpha: REACH_FILL_ALPHA });

    const k = this.map.overlayScale();
    for (const cellKey of covered) {
      const [col, row] = cellKey.split(',').map(Number) as [number, number];
      const x = originX + col * cell;
      const y = originY + row * cell;
      if (!covered.has(`${col},${row - 1}`)) this.reachGraphics.moveTo(x, y).lineTo(x + cell, y);
      if (!covered.has(`${col},${row + 1}`)) {
        this.reachGraphics.moveTo(x, y + cell).lineTo(x + cell, y + cell);
      }
      if (!covered.has(`${col - 1},${row}`)) this.reachGraphics.moveTo(x, y).lineTo(x, y + cell);
      if (!covered.has(`${col + 1},${row}`)) {
        this.reachGraphics.moveTo(x + cell, y).lineTo(x + cell, y + cell);
      }
    }
    this.reachGraphics.stroke({ color: REACH_FILL, width: 2 * k, alpha: REACH_EDGE_ALPHA });
  }

  /**
   * Shift+click: „go through here first". Only accepted where the figure can
   * actually get to" — a corner it cannot reach would silently end every route
   * at the same place, which reads as the map being broken.
   */
  addWalkWaypoint(worldX: number, worldY: number): void {
    if (this.map.marching.march || !this.map.selection.selectedTokenId || this.walkRefusal) return;
    this.walkTarget = null;
    if (this.walkWaypoints.length >= 8) return;
    const route = this.map.planner.planWalkRoute({ x: worldX, y: worldY });
    if (!route || route.truncated || route.points.length < 2) return;
    this.walkWaypoints.push({ x: worldX, y: worldY });
    this.walkHover = null;
    this.trackWalkHover({ x: worldX, y: worldY });
  }
}
