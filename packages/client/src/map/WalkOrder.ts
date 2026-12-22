import {
  isWallWithinReach,
  metresPerPixel,
  openingApproachPoint,
  type Rect,
  type ScenePoint,
  thinWalk,
  TOKEN_PATH_MAX_POINTS,
  WALL_REACH_M,
} from '@vtt/shared';
import { approachCandidates, type ApproachTarget, reachesTarget } from './approach.js';
import type { MapBoard } from './map-board.js';
import type { LandingIntent } from './MarchGesture.js';
import type { TokenNode } from './TokenNode.js';
import {
  WALK_CONFIRM_NOTE,
  WALK_FOG_CONFIRM_NOTE,
  type WalkClickBand,
  walkClickNeedsConfirm,
  walkExtraConfirmNote,
} from './walk-click.js';
import type { WalkPlan } from './WalkPlanner.js';

/**
 * Owns the Pixi Application and the scene display list. React only calls
 * `init` / `setScene` / `destroy` — rendering never goes through React state,
 * so chat re-renders cannot touch the canvas or the viewport transform.
 *
 * Layer order (stage 04): background → grid. Later stages append containers:
 * drawings → tokens → lighting → fog → UI overlay.
 */
const APPROACH_NO_ROUTE_NOTE = 'Postać nie widzi drogi do celu.';
const APPROACH_SHORT_NOTE = 'Postać nie doszła na wyciągnięcie ręki.';
/** Klik w otwór z daleka bez zaznaczonej postaci (20.12.2026, decyzja MG). */
const OPENING_PICK_NOTE = 'Zaznacz postać, która ma tam podejść.';
/** Zaznaczone zwierzę nie idzie do klamki (20.12.2026, decyzja MG). */
const OPENING_ANIMAL_NOTE = 'Zwierzę nie podejdzie do klamki — zaznacz postać.';
/** Zaznaczone zwierzę nie idzie handlować, leczyć ani rozbrajać (20.12.2026, decyzja MG). */
const APPROACH_ANIMAL_NOTE = 'Zwierzę tego nie zrobi — zaznacz postać.';
/** Ilu najbliższym polom „podejdź sam” liczy trasę, zanim wybierze. */
const APPROACH_CANDIDATES_TRIED = 8;

/**
 * Klik w podłoże (etap 70d): `screen` — gdzie kliknięto (okienko strefy staje
 * przy kursorze), `zoneWaived` — „Wejdź mimo to” z tego okienka.
 */
interface WalkClickOptions {
  screen?: ScenePoint;
  zoneWaived?: boolean;
  /** „Podejdź sam” (20.12.2026): marsz kończy się akcją, po którą figura szła. */
  landing?: LandingIntent;
}

/** Klik, który wysyła figurę w drogę: podłoga, klamka i „podejdź sam”. */
export class WalkOrder {
  /** Trasa czeka na zgodę serwera — drugi klik nie zaczyna drugiego marszu. */
  private walkPending = false;
  /** Podpowiedź „kliknij jeszcze raz” pada raz na wczytanie strony. */
  private walkConfirmNoted = false;
  /** Akcja „podejdź sam” czekająca, aż serwer przyjmie lądowanie marszu (20.12.2026). */
  landingAction: { tokenId: string; run: () => void } | null = null;

  constructor(private readonly map: MapBoard) {}

  /**
   * Sends the steered token where the floor was clicked.
   *
   * A click while a march is running stops it instead — the fourth reason a
   * march ends (stage 16e), and the only one that is a hand rather than an
   * event.
   *
   * Etap 54 (wzór BG3): bez podglądu jeden klik rusza. W turze figury pas celu
   * rozstrzyga: zielony rusza od razu, bursztyn, szary i mgła wskazują cel,
   * a drugi klik w to samo pole go potwierdza.
   */
  walkTo(worldX: number, worldY: number, options?: WalkClickOptions): void {
    if (this.map.marching.march) {
      this.map.marching.finishMarch('Marsz przerwany.');
      return;
    }
    if (this.walkPending) return;
    const node = this.map.selection.selectedTokenId
      ? this.map.tokenNodes.get(this.map.selection.selectedTokenId)
      : undefined;
    const scene = this.map.scene;
    if (!node || node.destroyed || !scene) return;
    const goal = { x: worldX, y: worldY };
    // Etap 70d: klik w zauważoną strefę pyta, zanim cokolwiek odmówi — okienko
    // daje też „Rozbrój” i przełącznik Sieci, które tury nie potrzebują.
    const askZone = (route: readonly ScenePoint[] | null) =>
      options?.zoneWaived !== true &&
      this.map.events.onWalkZoneAsk?.({
        tokenId: node.tokenId,
        goal,
        route,
        screen: options?.screen ?? null,
      }) === true;
    if (askZone(null)) return;
    if (this.map.walkPreview.walkRefusal) {
      this.map.events.onWalkNote?.(this.map.walkPreview.walkRefusal);
      return;
    }
    const cell = scene.grid.sizePx || 1;
    const target = this.map.walkPreview.walkTarget;
    const confirmed =
      target !== null &&
      Math.floor(target.x / cell) === Math.floor(worldX / cell) &&
      Math.floor(target.y / cell) === Math.floor(worldY / cell);
    const plan = this.map.planner.planWalkRoute(goal);
    if (!plan) {
      this.map.walkPreview.cancelWalkTarget();
      if (options?.landing !== undefined) this.map.events.onWalkNote?.(APPROACH_NO_ROUTE_NOTE);
      return;
    }
    const band = this.map.planner.walkPlanBand(plan);
    if (!confirmed && walkClickNeedsConfirm(band, this.map.walkPreview.walkInTurn())) {
      this.map.walkPreview.walkTarget = goal;
      this.map.walkPreview.walkHover = null;
      this.map.walkPreview.trackWalkHover(goal);
      this.noteWalkConfirm(band);
      return;
    }
    // Trasa przez zauważoną strefę do punktu za nią pyta tym samym okienkiem.
    const lane = band === 'extra' ? plan.extraWalk?.points : plan.walkable;
    if (askZone(lane ?? plan.walkable)) return;
    this.map.walkPreview.walkTarget = null;
    this.startWalk(node, plan, {
      extra: band === 'extra',
      landing: options?.landing ?? null,
    });
  }

  /** Środki figur, którymi ten gracz sięga do klamki — miara serwera (`isWallInReach`). */
  private ownHandNodes(): TokenNode[] {
    if (this.map.viewerId === null) return [];
    return [...this.map.tokenNodes.values()].filter(
      (node) =>
        !node.destroyed && !node.token.container && node.token.ownerId === this.map.viewerId,
    );
  }

  private nodeCentre(node: TokenNode, cell: number): ScenePoint {
    const half = (node.token.size * cell) / 2;
    return { x: node.x + half, y: node.y + half };
  }

  private wallReachPx(): number {
    const perPixel = this.map.scene ? metresPerPixel(this.map.scene) : 0;
    return perPixel > 0 ? WALL_REACH_M / perPixel : Number.POSITIVE_INFINITY;
  }

  /**
   * Klik w klamkę (20.12.2026, decyzje MG). Rusza się wyłącznie postać
   * zaznaczona — jak przy kliku w podłogę, gdzie figura tylko pokazana
   * w belce stoi (umowa z 01.08). Zaznaczona na wyciągnięcie ręki — od razu
   * `onOpeningToggle`; z daleka sama podchodzi tym samym marszem co klik
   * w podłogę, więc w turze bursztyn i szary chcą drugiego kliku, a ruch
   * kosztuje jak zawsze. Bez zaznaczenia przełącza tylko, gdy którakolwiek
   * figura gracza już sięga (miara serwera), inaczej notka i nikt nie idzie.
   * Zaznaczone zwierzę do klamki nie podchodzi. Samo przełączenie po dojściu
   * jest darmowe — idzie przez `takeLandingAction` po zatwierdzonym
   * lądowaniu, bo serwer mierzy zasięg od figury, którą już ma u siebie.
   */
  clickOpening(wallId: number): void {
    const opening = this.map.wallLayer.openings.find((wall) => wall.id === wallId);
    const scene = this.map.scene;
    if (!opening || !scene || this.map.viewerIsGm) {
      this.map.events.onOpeningToggle?.(wallId);
      return;
    }
    const cell = scene.grid.sizePx || 1;
    const reachPx = this.wallReachPx();
    const hands = this.ownHandNodes();
    const walker = this.map.selection.selectedTokenId
      ? hands.find((node) => node.tokenId === this.map.selection.selectedTokenId)
      : undefined;
    // Z zaznaczeniem liczy się ręka tej postaci; bez niego — każdej figury
    // gracza, jak u serwera. Bez własnej figury odmowę mówi serwer.
    const reachers = walker ? [walker] : hands;
    if (
      hands.length === 0 ||
      isWallWithinReach(
        opening,
        reachers.map((node) => this.nodeCentre(node, cell)),
        reachPx,
      )
    ) {
      this.map.events.onOpeningToggle?.(wallId);
      return;
    }
    if (!walker) {
      this.map.events.onWalkNote?.(OPENING_PICK_NOTE);
      return;
    }
    if (this.map.events.isAnimalToken?.(walker.token) === true) {
      this.map.events.onWalkNote?.(OPENING_ANIMAL_NOTE);
      return;
    }
    const standOff = Math.min((walker.token.size * cell) / 2, reachPx * 0.9);
    const goal = openingApproachPoint(opening, this.nodeCentre(walker, cell), standOff);
    this.walkTo(goal.x, goal.y, {
      landing: {
        reaches: (node) => {
          const current = this.map.wallLayer.openings.find((wall) => wall.id === wallId);
          const at = this.map.scene;
          if (!current || !at) return false;
          const centre = this.nodeCentre(node, at.grid.sizePx || 1);
          return isWallWithinReach(current, [centre], this.wallReachPx());
        },
        run: () => this.map.events.onOpeningToggle?.(wallId),
      },
    });
  }

  /**
   * „Podejdź sam” poza klamką (20.12.2026, zaległość; decyzje MG): pojemnik,
   * handlarz i „Wymiana”, lekarz, Medyk, technik, dawka, Ustabilizowanie,
   * krawędź strefy. Ten sam wzór co `clickOpening`:
   *
   * - MG nie podchodzi — `run()` od razu, zasięg mierzy serwer, jak dotąd.
   * - `walkerTokenId` podany (karta z dawką, pasek akcji medyka) — idzie ta
   *   figura; to wybór gracza tak samo jak zaznaczenie.
   * - Bez niego idzie wyłącznie **zaznaczona** postać gracza. Zaznaczona sięga
   *   albo — bez zaznaczenia — sięga którakolwiek jego figura (zwierzęta poza)
   *   → `run()` od razu. Bez zaznaczenia i bez zasięgu — notka, nikt nie idzie;
   *   zaznaczone zwierzę też nie idzie.
   * - Z daleka: najbliższe pole, z którego ręka sięga celu, wybrane trasą
   *   (do kilku kandydatów z `approachCandidates`), i **zwykły** `walkTo` —
   *   w turze bursztyn i szary chcą drugiego wyboru tej samej pozycji, a ruch
   *   kosztuje jak klik w podłogę. Akcja po zatwierdzonym lądowaniu.
   *
   * `run` dostaje id karty figury, która sięga (zaznaczonej albo idącej) —
   * `undefined`, gdy sięga którakolwiek bez zaznaczenia.
   */
  approachThen(
    target: { tokenId: string } | { rect: Rect },
    reachM: number,
    run: (characterId: string | undefined) => void,
    walkerTokenId?: string,
  ): void {
    const scene = this.map.scene;
    if (!scene || this.map.viewerIsGm) {
      run(undefined);
      return;
    }
    let goalTarget: ApproachTarget;
    if ('tokenId' in target) {
      const node = this.map.tokenNodes.get(target.tokenId);
      // Figury nie ma na mapie (inna scena, ukryta) — odmowę mówi serwer.
      if (!node || node.destroyed) {
        run(undefined);
        return;
      }
      goalTarget = { kind: 'token', token: node.token };
    } else {
      goalTarget = { kind: 'rect', rect: target.rect };
    }
    // Przed marszem — pozycja ze stanu, którą zna serwer (rysunek figury
    // przestawionej przez MG może jeszcze dojeżdżać); na mecie — narysowana,
    // bo stan dostanie lądowanie dopiero z odpowiedzią serwera.
    const reachesAt = (node: TokenNode, corner: ScenePoint) =>
      reachesTarget(corner, node.token.size, goalTarget, reachM, scene);
    const reachesNow = (node: TokenNode) => reachesAt(node, { x: node.token.x, y: node.token.y });
    const explicit = walkerTokenId ? this.map.tokenNodes.get(walkerTokenId) : undefined;
    const selectedNode = this.map.selection.selectedTokenId
      ? this.ownHandNodes().find((node) => node.tokenId === this.map.selection.selectedTokenId)
      : undefined;
    const walker = explicit && !explicit.destroyed ? explicit : selectedNode;
    if (walkerTokenId === undefined && !walker) {
      const hands = this.ownHandNodes().filter(
        (node) => this.map.events.isAnimalToken?.(node.token) !== true,
      );
      // Bez własnej figury nie ma kim podejść — odmowę mówi serwer, jak dotąd.
      if (hands.length === 0 || hands.some(reachesNow)) {
        run(undefined);
        return;
      }
      this.map.events.onWalkNote?.(OPENING_PICK_NOTE);
      return;
    }
    if (!walker) {
      run(undefined);
      return;
    }
    const characterId = walker.token.characterId ?? undefined;
    if (reachesNow(walker)) {
      run(characterId);
      return;
    }
    if (this.map.events.isAnimalToken?.(walker.token) === true) {
      this.map.events.onWalkNote?.(APPROACH_ANIMAL_NOTE);
      return;
    }
    if (walker.tokenId !== this.map.selection.selectedTokenId)
      this.map.selection.setSelection(walker.tokenId, 'pick');
    const goal = this.approachGoal(walker, goalTarget, reachM);
    if (!goal) {
      this.map.events.onWalkNote?.(APPROACH_NO_ROUTE_NOTE);
      return;
    }
    this.walkTo(goal.x, goal.y, {
      landing: {
        reaches: (node) => reachesAt(node, { x: node.x, y: node.y }),
        run: () => run(characterId),
      },
    });
  }

  /**
   * Środek pola, na które figura ma dojść, żeby sięgnąć celu — z kilku
   * najbliższych kandydatów ten z najkrótszą pełną trasą. Żaden nie ma trasy
   * do końca (mgła, ciemność) — najbliższy, a marsz pójdzie, dokąd zdoła.
   */
  private approachGoal(
    walker: TokenNode,
    target: ApproachTarget,
    reachM: number,
  ): ScenePoint | null {
    const scene = this.map.scene;
    if (!scene) return null;
    const half = (walker.token.size * (scene.grid.sizePx || 1)) / 2;
    const candidates = approachCandidates(
      { x: walker.x, y: walker.y, size: walker.token.size },
      target,
      reachM,
      scene,
    )
      .filter((corner) => this.map.planner.canStandAt(walker, corner))
      .slice(0, APPROACH_CANDIDATES_TRIED);
    let best: { goal: ScenePoint; metres: number } | null = null;
    for (const corner of candidates) {
      const goal = { x: corner.x + half, y: corner.y + half };
      const plan = this.map.planner.planWalkRoute(goal);
      if (!plan || plan.truncated) continue;
      if (!best || plan.fullMetres < best.metres) best = { goal, metres: plan.fullMetres };
    }
    if (best) return best.goal;
    const nearest = candidates[0];
    return nearest ? { x: nearest.x + half, y: nearest.y + half } : null;
  }

  /** Marsz „podejdź sam” doszedł: czy ręka sięga, i jeśli tak — akcja po lądowaniu. */
  armLanding(node: TokenNode, landing: LandingIntent, clipped: boolean): void {
    if (!this.map.scene || node.destroyed) return;
    if (!landing.reaches(node)) {
      // Uciętą przez Turę mówi już „Koniec ruchu w tej turze”.
      if (!clipped) this.map.events.onWalkNote?.(APPROACH_SHORT_NOTE, 'warn', true);
      return;
    }
    this.landingAction = { tokenId: node.token.id, run: landing.run };
  }

  /**
   * Akcja czekająca na zatwierdzone lądowanie tej figury — jednorazowo.
   * Wołane z odpowiedzi serwera na lądowanie: przy zgodzie klient ją robi,
   * przy odmowie tylko kasuje zamiar.
   */
  takeLandingAction(tokenId: string): (() => void) | null {
    const pending = this.landingAction;
    if (!pending || pending.tokenId !== tokenId) return null;
    this.landingAction = null;
    return pending.run;
  }

  /** „Wejdź mimo to” z okienka strefy (70d): ten sam klik, bez pytania o strefę. */
  walkToWaived(tokenId: string, worldX: number, worldY: number): void {
    if (this.map.selection.selectedTokenId !== tokenId) return;
    this.walkTo(worldX, worldY, { zoneWaived: true });
  }

  /** Zdanie przy wskazanym celu: o koszcie za każdym razem, reszta raz na wczytanie. */
  private noteWalkConfirm(band: WalkClickBand): void {
    if (band === 'extra') {
      this.map.events.onWalkNote?.(
        walkExtraConfirmNote(this.map.planner.walkBudget()?.extraHint ?? null),
        'warn',
      );
      return;
    }
    if (this.walkConfirmNoted) return;
    this.walkConfirmNoted = true;
    this.map.events.onWalkNote?.(
      band === 'unknown' ? WALK_FOG_CONFIRM_NOTE : WALK_CONFIRM_NOTE,
      'warn',
    );
  }

  /**
   * Rusza figurę trasą `plan` po kliknięciu. `extra` (etap 54): marsz bierze
   * drugi pas, więc idzie trasą przyciętą razem z nim, a lądowanie prosi
   * serwer o handel.
   */
  private startWalk(
    node: TokenNode,
    plan: WalkPlan,
    options: { extra?: boolean; landing?: LandingIntent | null },
  ): void {
    const budget = this.map.planner.walkBudget();
    if (plan.points.length < 2) return;
    const lane = options.extra === true ? plan.extraWalk : null;
    const walkable = lane ? lane.points : plan.walkable;
    const complete = lane ? lane.complete : plan.complete;
    if (walkable.length < 2) {
      this.map.events.onWalkNote?.('Nie starcza ruchu w tej turze — postać zostaje w miejscu.');
      return;
    }

    const start = { x: node.x, y: node.y };
    const route = thinWalk(walkable.slice(1), TOKEN_PATH_MAX_POINTS);
    const clipped = !complete;
    // Handel bierze tylko marsz, który po niego poszedł (etap 54) — MG także,
    // choć jego trasy budżet nie tnie.
    const extra = options.extra === true && budget !== null && budget.extraMetres > 0;
    // Legenda śladów uczy się z marszu, który ruszył z narysowanej trasy.
    const previewed = this.map.walkPreview.walkPreviewFor === node.tokenId;
    // Etap 52: gracz idzie dopiero, gdy serwer zatwierdzi całą trasę — klatek
    // marszu bez niej nie przyjmie. MG nie pyta: jego ruchu nic nie pilnuje —
    // poza figurą w fotelu auta (07.11.2026), której marsz serwer odmawia
    // (`IN_VEHICLE`, „przeciągnij ją na jezdnię”) zamiast wyprowadzić ją z auta.
    const approve =
      this.map.viewerIsGm && !node.token.vehicleSeat ? null : this.map.events.onWalkApprove;
    if (!approve) {
      this.map.marching.beginMarch(
        node,
        start,
        route,
        clipped,
        budget,
        extra,
        previewed,
        plan.truncated,
        options.landing ?? null,
      );
      return;
    }
    this.walkPending = true;
    void approve(node.tokenId, route, extra)
      .then((refusal) => {
        if (refusal) {
          this.map.events.onWalkNote?.(refusal);
          return;
        }
        // Przez czas pytania świat mógł się zmienić: figura zniknęła, ruszył ją
        // MG, ktoś zaczął inny marsz. Wtedy ta trasa nie jest już tą trasą.
        if (
          this.map.marching.march ||
          node.destroyed ||
          this.map.selection.selectedTokenId !== node.tokenId
        )
          return;
        if (Math.abs(node.x - start.x) >= 1 || Math.abs(node.y - start.y) >= 1) return;
        this.map.marching.beginMarch(
          node,
          start,
          route,
          clipped,
          this.map.planner.walkBudget(),
          extra,
          previewed,
          plan.truncated,
          options.landing ?? null,
        );
      })
      .finally(() => {
        this.walkPending = false;
      });
  }
}
