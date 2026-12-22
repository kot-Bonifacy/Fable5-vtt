import { Graphics } from 'pixi.js';
import {
  facingFromDelta,
  firstClosedFloorStep,
  metresPerPixel,
  polylineMetres,
  type ScenePoint,
  type SceneView,
  snapTokenPosition,
  thinWalk,
  TOKEN_PATH_MAX_POINTS,
} from '@vtt/shared';
import { playStepSound } from '../sfx.js';
import { trailFadeStrength } from './footprints.js';
import { FootprintPool } from './FootprintTrail.js';
import type { MapBoard } from './map-board.js';
import { type MarchLanding, marchStopPoint } from './march-landing.js';
import type { TokenNode } from './TokenNode.js';
import { WALK_BLIND_STOP_NOTE } from './walk-click.js';
import type { WalkPlanner } from './WalkPlanner.js';

/**
 * Longest gap between two march frames that counts as real time, in ms. Beyond
 * it the renderer is assumed to have stalled and the march simply resumes.
 */
const MARCH_MAX_FRAME_MS = 100;
/**
 * How fast a token walks a planned route, in metres of ground per second
 * (stage 16e, chosen by the GM). A full CP RED turn of a MOVE 6 character is
 * twelve metres, so a turn's worth of walking takes about four seconds: slow
 * enough that the table sees *which way* the figure went — which is often the
 * content of the scene — and slow enough to stop it by hand halfway.
 */
const WALK_SPEED_M_PER_S = 3;
/**
 * How long a walked route lingers behind the figure, in ms (stage 27j, raised
 * on the GM's instruction of 12.09).
 *
 * The trail is not decoration: at a table two people ask „wait, which way did
 * he come in?" the moment a figure stops, and by then the line the march drew
 * has already been cleared. A second and a half answered that only for whoever
 * happened to be looking at the map; boot prints are quiet enough to lie there
 * five seconds without turning a fight into a drawing.
 */
const TRAIL_FADE_MS = 5000;
/**
 * Share of `TRAIL_FADE_MS` the whole trail stands at full strength before the
 * oldest print starts to go (MG, 26.09) — the moment right after a stop is when
 * the table asks which way the figure came in.
 */
const TRAIL_HOLD = 0.2;
/**
 * How soft the fading front is, as a share of the trail's length: a handful of
 * prints are on their way out at once, so the trail thins out along the route
 * rather than blinking off one boot at a time.
 */
const TRAIL_FADE_EDGE = 0.3;

/**
 * Metres of ground between footsteps (stage 27j).
 *
 * A stride, near enough — the walk speed is 3 m/s, so this is a step about
 * every half second, which is the rate a person walking sounds like.
 */
const STEP_EVERY_M = 1.5;

/**
 * A march in progress (stage 16e): the token walking a planned route on its
 * own, in front of the whole table.
 *
 * It rides the *drag* channel rather than a new one — intermediate `token:move`
 * frames with `final: false`, exactly what a hand dragging the figure sends —
 * and that is what makes the fog open in front of it for free: the server
 * already refreshes the mover's own field of view on every intermediate frame
 * (`emitDragVision`). A march is a drag without the hand.
 */
interface MarchState {
  node: TokenNode;
  /** Where the figure set off from — the server measures the route from here. */
  start: ScenePoint;
  /** Waypoints of the walk, as token top-left positions. */
  route: ScenePoint[];
  /**
   * Distance from `start` to each waypoint, in scene pixels — the prefix sums
   * that turn „how long have I been walking" into „where am I". Computed once,
   * because the route never changes while it is being walked.
   */
  distances: number[];
  /**
   * `performance.now()` when the figure set off — pushed forward whenever the
   * renderer stalls, so a gap between frames is absorbed instead of being
   * covered at once. See `MARCH_MAX_FRAME_MS`.
   */
  startedAt: number;
  /** When the march was last advanced, for spotting those gaps. */
  lastTickAt: number;
  /** Where the figure is right now, between two waypoints. */
  x: number;
  y: number;
  /**
   * The route already covered. The server charges by what it is sent, so an
   * interrupted march must report the ground it walked and never the plan it
   * abandoned — otherwise stopping halfway would still cost the whole trip.
   */
  walked: ScenePoint[];
  /** Scene pixels per second. */
  speedPx: number;
  /** Metres walked when the last footstep was played (stage 27j). */
  lastStepAt: number;
  /**
   * Where the figure was when it last turned (stage 27j).
   *
   * Not the previous frame: at three metres a second a frame is under a
   * pixel of travel, which `facingFromDelta` rightly refuses to call a
   * direction. Keeping the last *turn* as the anchor means the nose swings
   * once the figure has actually gone somewhere.
   */
  lastFacingX: number;
  lastFacingY: number;
  /** The plan was cut by the turn budget — say so when the figure stops. */
  clipped: boolean;
  /**
   * Trasa nie doszła do celu, bo dalej drogi nie widać (`WalkPlan.truncated`:
   * ciemność, mgła, skraj szukania) — figura staje pod ścianą, więc mówi
   * dlaczego (66e pkt 12, 14.11). Bez tego cisza wyglądała jak zepsuty klik.
   */
  blind: boolean;
  /**
   * Budget as it stood when the march started, for the landing arithmetic —
   * with the second band added when the march takes it (etap 54).
   */
  budget: { metresLeft: number; costFactor: number } | null;
  /** Marsz idzie w drugi pas (etap 54, CP RED — Bieg): lądowanie bierze handel. */
  extra: boolean;
  /**
   * Po ilu metrach gruntu ślad tej drogi robi się czerwony — albo `null`, gdy
   * nie ma Tury (poza walką) i nic nie jest za daleko (12.09).
   *
   * Osobno od `budget`, bo tamten jest **wyłącznie** do rachunku lądowania i
   * dlatego stoi na `null` przy budżecie niewymuszanym (MG). Kolor śladu pyta
   * o co innego: „dokąd starcza Tura" jest prawdą także dla MG, któremu wolno
   * ją przekroczyć — tyle że wtedy przekroczenie widać, zamiast być cicho
   * zaksięgowanym.
   */
  overFrom: number | null;
  /**
   * Po co figura idzie (20.12.2026, „podejdź sam”): klamka, handlarz, lekarz,
   * pojemnik, pacjent, strefa. Po dojściu na wyciągnięcie ręki klient robi
   * to, po co szła — dopiero po zatwierdzonym lądowaniu.
   */
  landing: LandingIntent | null;
}

/**
 * Zamiar marszu „podejdź i zrób” (20.12.2026). `reaches` pyta na mecie, czy
 * figura sięga celu tą samą miarą co serwer; `run` idzie po zatwierdzonym
 * lądowaniu (`takeLandingAction`), bo serwer mierzy zasięg od pozycji, którą
 * już ma u siebie.
 */
export interface LandingIntent {
  reaches: (node: TokenNode) => boolean;
  run: () => void;
}

/** Marsz figury po zatwierdzonej trasie i ślad, który po nim zostaje. */
export class MarchGesture {
  /**
   * Ta sama droga, już przebyta: ślad dogasający po zatrzymaniu figury.
   *
   * Osobna pula, bo to jedyne dwa ślady, które **naprawdę** stoją na mapie
   * naraz: marsz kończy się, poświata gaśnie pięć sekund, a gracz w tym czasie
   * zdąży złapać drugą figurę myszą.
   */
  readonly fadingPrints = new FootprintPool();
  /**
   * The line a finished march leaves behind, and how much of its life is left.
   *
   * Kept as geometry rather than as a fading `Graphics.alpha` so a second march
   * can start while the first is still fading without the two sharing a dial.
   */
  trail: {
    points: ScenePoint[];
    half: number;
    life: number;
    /**
     * Metrów gruntu, za którymi marsz przestał się mieścić w Turze — albo
     * `null`, gdy mieścił się cały (poza walką zawsze).
     *
     * Trzymane razem z geometrią, bo poświata przeżywa marsz, a budżet Tury
     * przez te pięć sekund zdąży się zmienić: odczytany na nowo pomalowałby
     * przebytą drogę wedle tego, co figurze zostało **teraz**.
     */
    overFrom: number | null;
  } | null = null;
  readonly trailGraphics = new Graphics();
  march: MarchState | null = null;

  constructor(private readonly map: MapBoard) {}

  /** Figura znika z mapy — marsz urywa się bez lądowania. */
  forget(node: TokenNode): void {
    if (this.march?.node === node) this.finishMarch(null, false);
  }

  /**
   * A march belongs to one scene. It is dropped without a final frame: the
   * token it refers to is about to be destroyed, and the server's own position
   * is the one that survives a scene switch.
   */
  clear(): void {
    this.finishMarch(null, false);
    this.clearTrail();
  }

  private clearTrail(): void {
    this.trail = null;
    this.trailGraphics.clear();
    this.fadingPrints.hide();
  }

  /** Is a token walking a planned route right now? */
  isMarching(): boolean {
    return this.march !== null;
  }

  /**
   * Stops a march where the figure stands (stage 16e) — the hand of the player,
   * or one of the three automatic reasons the caller watches for. The ground
   * already covered is what gets sent and therefore what gets charged.
   *
   * `landing` is `ahead` only for a sighting: see `marchStopPoint`.
   */
  interruptWalk(note: string | null, landing: MarchLanding = 'nearest'): void {
    if (!this.march) return;
    this.finishMarch(note, true, landing);
  }

  /**
   * Serwer zatrzymał marsz tych figur (etap 56 — drużyna zobaczyła wroga).
   * Pole zatrzymania już jest w magazynie, więc marsz kończy się **bez
   * lądowania** — lądowanie przed walką i tak padłoby na `COMBAT_PENDING`.
   */
  haltWalk(tokenIds: readonly string[]): void {
    const march = this.march;
    if (march && tokenIds.includes(march.node.token.id)) {
      this.finishMarch(null, false);
      // Pole zatrzymania przyszło przed `token:halt`, kiedy marsz jeszcze
      // trzymał figurę (`update(…, skipPosition)`) — węzeł zna je, ale stał
      // tam, gdzie zastało go lądowanie, a obwódka zaznaczenia razem z nim
      // (58a: pierścień obok figury po zatrzymaniu przy pułapce).
      const node = march.node;
      if (!node.destroyed) node.position.set(node.token.x, node.token.y);
      this.map.facing.drawSelectionRing();
      this.map.selection.drawGroupRings();
    }
    if (this.map.selection.selectedTokenId && tokenIds.includes(this.map.selection.selectedTokenId))
      this.map.walkPreview.cancelWalkTarget();
  }

  /** Where the walking figure is this frame — the store still holds the old spot. */
  marchPosition(): ScenePoint | null {
    return this.march ? { x: this.march.x, y: this.march.y } : null;
  }

  /** Fades the prints a finished march left behind (stage 27j). */
  readonly tickTrail = (): void => {
    const trail = this.trail;
    if (!trail) return;
    trail.life -= this.map.app.ticker.deltaMS;
    if (trail.life <= 0) {
      this.clearTrail();
      return;
    }
    this.drawTrail();
  };

  drawTrail(): void {
    this.trailGraphics.clear();
    const trail = this.trail;
    const scene = this.map.scene;
    if (!trail || !scene || trail.points.length < 2) {
      this.fadingPrints.hide();
      return;
    }
    // Ślad gaśnie tak, jak go stawiano — od najstarszego odcisku do najnowszego
    // (MG, 26.09: „a nie wszystkie na raz"). Przez `TRAIL_HOLD` życia stoi cały
    // w pełnej sile, bo zaraz po zatrzymaniu pada pytanie „którędy on tu
    // wszedł?"; potem wzdłuż drogi idzie fala z miękkim brzegiem szerokim na
    // `TRAIL_FADE_EDGE` trasy i ostatni odcisk znika razem z końcem życia.
    const elapsed = 1 - trail.life / TRAIL_FADE_MS;
    const perPixel = metresPerPixel(scene);
    let totalMetres = 0;
    for (let i = 1; i < trail.points.length; i++) {
      const from = trail.points[i - 1]!;
      const to = trail.points[i]!;
      totalMetres += Math.hypot(to.x - from.x, to.y - from.y) * perPixel;
    }
    // Pełna siła, ta sama co marszu i ciągnięcia: poświata przejmuje ślad bez
    // skoku. Z mnożnikiem 0,7 cała trasa bladła naraz w chwili, gdy figura
    // stawała (MG, 26.09: „przyciemniają się, gdy przestaje iść").
    const alpha = (metres: number): number =>
      trailFadeStrength(metres, totalMetres, elapsed, TRAIL_HOLD, TRAIL_FADE_EDGE);
    this.map.prints.drawWalkedTrail(
      this.fadingPrints,
      this.trailGraphics,
      trail.points,
      scene,
      trail.half,
      trail.overFrom,
      alpha,
    );
  }

  /** Rusza marsz po trasie, którą już wolno przejść (etap 16e; od 52 po zgodzie serwera). */
  beginMarch(
    node: TokenNode,
    start: ScenePoint,
    route: ScenePoint[],
    clipped: boolean,
    budget: ReturnType<WalkPlanner['walkBudget']>,
    extra = false,
    previewed = false,
    blind = false,
    landing: LandingIntent | null = null,
  ): void {
    const scene = this.map.scene;
    if (!scene || route.length === 0) return;
    // Etap 54: marsz w drugi pas liczy lądowanie i czerwień śladu od jego końca.
    const reach =
      budget && extra ? { ...budget, metresLeft: budget.metresLeft + budget.extraMetres } : budget;
    // Figura idzie: odmowa i „kliknij jeszcze raz” z poprzedniej próby nie obowiązują.
    this.map.events.onWalkNote?.(null);
    // Nowy marsz to nowy zamiar: akcja sprzed niego już nie czeka.
    this.map.walkOrder.landingAction = null;
    const perPixel = metresPerPixel(scene);
    const distances: number[] = [];
    let running = 0;
    let previous = start;
    for (const point of route) {
      running += Math.hypot(point.x - previous.x, point.y - previous.y);
      distances.push(running);
      previous = point;
    }
    this.march = {
      node,
      start,
      route,
      distances,
      startedAt: performance.now(),
      lastTickAt: performance.now(),
      lastStepAt: 0,
      lastFacingX: node.x,
      lastFacingY: node.y,
      x: node.x,
      y: node.y,
      walked: [],
      speedPx: perPixel > 0 ? WALK_SPEED_M_PER_S / perPixel : node.token.size * scene.grid.sizePx,
      clipped,
      blind,
      // Only an enforced budget can refuse a landing, so only an enforced one
      // has any say in where an interrupted march is allowed to stop.
      budget: reach?.enforced ? reach : null,
      extra,
      overFrom: this.map.prints.trailOverFrom(reach),
      landing,
    };
    // The corners were an instruction for *this* walk; the next click starts
    // from the automatic route again.
    this.map.walkPreview.dropRoute();
    // Jeden ślad na mapie naraz: poświata po poprzednim marszu tej samej figury
    // dogasałaby obok świeżego, a dwie równoległe ścieżki czyta się jak dwie
    // figury, nie jak jedną, która przystanęła.
    this.clearTrail();
    this.map.walkPreview.setWalkCursor('');
    this.map.events.onWalkStateChange?.(node.tokenId, previewed);
  }

  /**
   * One frame of a march.
   *
   * Interpolated in Pixi's own ticker rather than a `setInterval`, so the figure
   * moves in step with the frame it is drawn in. The network frames are *not*
   * per-frame: `sendTokenMove` throttles the intermediate ones to 20 Hz on its
   * way out, exactly as it does for a drag.
   */
  readonly tickMarch = (): void => {
    const march = this.march;
    if (!march) return;
    if (march.node.destroyed || !this.map.scene) {
      this.finishMarch(null, false);
      return;
    }
    // A stall is absorbed, never covered. If the renderer went away for a
    // while — a background tab, a long frame, the browser reflowing a window —
    // the figure carries on from where it was instead of appearing at the spot
    // it „should" have reached. Walking is something the table watches, and a
    // figure that jumps two rooms because a frame was late is worse than a
    // figure that arrives a moment late.
    const now = performance.now();
    const gap = now - march.lastTickAt;
    if (gap > MARCH_MAX_FRAME_MS) march.startedAt += gap - MARCH_MAX_FRAME_MS;
    march.lastTickAt = now;

    // How far along the route the figure should be *now*, measured from the
    // wall clock rather than by adding up frame deltas.
    //
    // The difference matters more than it looks. An accumulating walker drifts
    // with every irregular frame and, worse, is not idempotent: run the same
    // frame twice and the figure moves twice as far. Reading the clock makes
    // the position a pure function of „when did this march start", so a stutter,
    // a slow frame or a doubled tick all land in exactly the same place — and a
    // march can never outrun its own speed.
    const travelled = (march.speedPx * (now - march.startedAt)) / 1000;
    const total = march.distances[march.distances.length - 1] ?? 0;
    const done = travelled >= total;

    let leg = 0;
    while (leg < march.distances.length && march.distances[leg]! <= travelled) leg++;
    if (done || leg >= march.distances.length) {
      const last = march.route[march.route.length - 1];
      if (last) {
        march.x = last.x;
        march.y = last.y;
      }
      march.walked = march.route.map((point) => ({ ...point }));
    } else {
      const from = leg === 0 ? march.start : march.route[leg - 1]!;
      const to = march.route[leg]!;
      const legStart = leg === 0 ? 0 : march.distances[leg - 1]!;
      const legLength = march.distances[leg]! - legStart;
      const t = legLength > 0 ? (travelled - legStart) / legLength : 1;
      march.x = from.x + (to.x - from.x) * t;
      march.y = from.y + (to.y - from.y) * t;
      // Only whole waypoints count as walked: the leg in progress is charged
      // from where the figure actually stands if the march is cut short.
      march.walked = march.route.slice(0, leg).map((point) => ({ ...point }));
    }

    march.node.position.set(march.x, march.y);
    // The figure turns as it walks, one frame ahead of the server: the drop
    // will confirm the same angle, and a figure that walked a corridor
    // backwards until it arrived would be the map lying for four seconds.
    const facing = facingFromDelta(march.x - march.lastFacingX, march.y - march.lastFacingY);
    if (facing !== null) {
      march.node.showFacing(facing);
      march.lastFacingX = march.x;
      march.lastFacingY = march.y;
    }
    // A step every stride of ground rather than every so many milliseconds:
    // the march can be interrupted, resumed and stalled, and only distance
    // walked is the same thing a footstep is.
    const scene = this.map.scene;
    if (scene) {
      const walkedM = travelled * metresPerPixel(scene);
      if (walkedM - march.lastStepAt >= STEP_EVERY_M) {
        march.lastStepAt = walkedM;
        playStepSound();
      }
    }
    this.map.facing.drawSelectionRing();
    this.drawMarchTrail(march);
    // Okienko w mgle idzie z figurą krok w krok — inaczej gracz szedłby przez
    // czerń i wracał do widoku dopiero na mecie.
    this.map.refreshFogPeepholes();
    this.map.events.onTokenMove?.(march.node.token.id, march.x, march.y, false);
    if (done) {
      this.finishMarch(
        march.clipped
          ? 'Koniec ruchu w tej turze — postać zatrzymuje się.'
          : march.blind
            ? WALK_BLIND_STOP_NOTE
            : null,
      );
      if (march.landing !== null)
        this.map.walkOrder.armLanding(march.node, march.landing, march.clipped);
    }
  };

  /** The ground behind a walking figure, so the table can see which way it went. */
  private drawMarchTrail(march: MarchState): void {
    this.map.walkPreview.walkGraphics.clear();
    this.map.walkPreview.routePrints.hide();
    const scene = this.map.scene;
    if (!scene) return;
    const half = (march.node.token.size * scene.grid.sizePx) / 2;
    const walked = [march.start, ...march.walked, { x: march.x, y: march.y }];
    let walkedPx = 0;
    for (let i = 1; i < walked.length; i++) {
      walkedPx += Math.hypot(walked[i]!.x - walked[i - 1]!.x, walked[i]!.y - walked[i - 1]!.y);
    }
    // The whole plan, cut at the figure: the ground still ahead only bends the
    // corner the prints stand on, so a print laid just past it does not slide
    // onto the curve as the figure walks on (`placeFootprints`, 26.09).
    this.map.prints.drawWalkedTrail(
      this.map.prints.trailPrints,
      this.map.walkPreview.walkGraphics,
      [march.start, ...march.route],
      scene,
      half,
      march.overFrom,
      1,
      walkedPx,
    );
  }

  /**
   * Where a stopped figure actually stands, and the route it is billed for.
   *
   * The snap is the awkward part. A march is cut mid-leg, the server snaps
   * whatever position it is sent, and a snap forward can cost up to half a
   * square that the budget no longer has — turning an interruption into a
   * refusal and a snap-back. So a landing that no longer fits walks *back* to
   * the last waypoint that does; the figure stops a step short rather than
   * having the whole move rejected.
   */
  private marchLanding(
    march: MarchState,
    scene: SceneView,
    landing: MarchLanding,
  ): { point: ScenePoint; walked: ScenePoint[] } {
    const snapScene = this.map.snapScene();
    const snapped = snapScene
      ? snapTokenPosition(march.x, march.y, march.node.token.size, snapScene)
      : { x: march.x, y: march.y };
    // A sighting tries the square being stepped into first (13.09.2026); a
    // gridless scene has no square to round to, so it stops where it stands.
    const aim = marchStopPoint(
      { x: march.x, y: march.y },
      march.route[march.walked.length],
      scene.grid.sizePx,
      landing,
    );
    const probed = snapScene
      ? snapTokenPosition(aim.x, aim.y, march.node.token.size, snapScene)
      : snapped;
    // The snap can leave the leg by half a square — past the end of a wall the
    // route was hugging, which the server refuses. Same guard as `clipToBudget`:
    // the step from the last whole waypoint has to clear the planner's edge test.
    const lastWaypoint = march.walked[march.walked.length - 1] ?? march.start;
    const half = (march.node.token.size * scene.grid.sizePx) / 2;
    const clearsEdges =
      !this.map.planner.walkCanStep ||
      this.map.planner.walkCanStep(
        { x: lastWaypoint.x + half, y: lastWaypoint.y + half },
        { x: probed.x + half, y: probed.y + half },
      );
    // Under painted fog the square ahead also has to be floor the server lets
    // the figure onto: a march at the edge of the revealed floor stops on it.
    const clearsFloor =
      !this.map.planner.walkEnforcedFloor ||
      !firstClosedFloorStep(
        [lastWaypoint, probed],
        this.map.planner.walkFloorGrid(scene),
        this.map.planner.walkEnforcedFloor,
        march.node.token.size,
      );
    // …i nie na zajętym polu (etap 52) — tam serwer lądowania nie przyjmie.
    const ahead =
      clearsEdges && clearsFloor && this.map.planner.canStandAt(march.node, probed)
        ? probed
        : snapped;
    const budget = march.budget;
    if (!budget) return { point: ahead, walked: march.walked };
    const limit = budget.metresLeft / budget.costFactor + 0.05;
    const fits = (walked: readonly ScenePoint[], end: ScenePoint): boolean =>
      polylineMetres([march.start, ...walked, end], scene) <= limit;
    if (fits(march.walked, ahead)) return { point: ahead, walked: march.walked };
    if (fits(march.walked, snapped)) return { point: snapped, walked: march.walked };
    for (let i = march.walked.length - 1; i >= 0; i--) {
      const walked = march.walked.slice(0, i);
      const end = march.walked[i]!;
      if (fits(walked, end)) return { point: end, walked };
    }
    return { point: march.start, walked: [] };
  }

  /**
   * Ends a march: commit where the figure stopped, and say why if it matters.
   *
   * `commit` is false when the march ended because its *token* did — a scene
   * switch, a deleted figure, the renderer being torn down. Reporting a landing
   * for a token that no longer exists would charge a turn for a walk nobody can
   * see, and the position the server holds is already the right one.
   */
  finishMarch(note: string | null, commit = true, landing: MarchLanding = 'nearest'): void {
    const march = this.march;
    if (!march) return;
    this.march = null;
    this.map.walkPreview.walkGraphics.clear();
    this.map.prints.trailPrints.hide();

    const scene = this.map.scene;
    if (commit && scene && !march.node.destroyed) {
      const { point, walked } = this.marchLanding(march, scene, landing);
      march.node.position.set(point.x, point.y);
      const path = thinWalk([...walked, point], TOKEN_PATH_MAX_POINTS);
      this.map.events.onTokenMove?.(march.node.token.id, point.x, point.y, true, path, march.extra);
      // Ślad przebytej drogi przeżywa marsz o pięć sekund (27j, wydłużone
      // 12.09): „którędy on tu wszedł?" pada *po* tym, jak ktoś się zatrzyma,
      // a do 27j odpowiedź znikała w tej samej klatce.
      this.trail = {
        points: [march.start, ...walked, point],
        half: (march.node.token.size * scene.grid.sizePx) / 2,
        life: TRAIL_FADE_MS,
        overFrom: march.overFrom,
      };
      this.drawTrail();
    }
    this.map.events.onWalkStateChange?.(null);
    // Relacja z końca marszu znika sama.
    if (note) this.map.events.onWalkNote?.(note, 'warn', true);
  }
}
