import type { FederatedPointerEvent } from 'pixi.js';
import type { Viewport } from 'pixi-viewport';
import type { ScenePoint } from '@vtt/shared';
import { DRAG_CLICK_GRACE_MS } from './gesture-limits.js';
import type { MapBoard } from './map-board.js';
import { TokenNode } from './TokenNode.js';

/**
 * Did this pointer event land on a token (stage 16e)?
 *
 * Asked of `clicked`, which fires whatever the pointer was over — the viewport
 * cannot tell the map from the figures standing on it. A click on a token has
 * already been answered by the token's own handler, so the walk branch has to
 * stand down or one click would both select a figure and send it walking.
 */
function tokenNodeOf(target: unknown): TokenNode | null {
  let node = target as { parent?: unknown } | null;
  while (node) {
    if (node instanceof TokenNode) return node;
    node = (node.parent ?? null) as { parent?: unknown } | null;
  }
  return null;
}

function isTokenTarget(target: unknown): boolean {
  return tokenNodeOf(target) !== null;
}

/**
 * Co znaczy gest wskaźnika na mapie (92f): cała kolejność pierwszeństwa w jednym
 * miejscu. Tutaj stoi wyłącznie pytanie „czyj jest ten gest” — zaczyna go,
 * prowadzi i kończy klasa, do której należy. Klik w figurę bierze sama figura
 * (`TokenDragGesture.wireInteraction`), zanim zdarzenie dojdzie do widoku.
 */
export class MapPointer {
  /**
   * Drugi klik dwukliku w figurę otworzył kartę (21.11.2026) — ten sam gest
   * nie jest już klikiem w mapę. Bez tego puszczenie dwukliku na figurze
   * w fotelu szło do `onMapClick` jako klik w auto.
   * Żyje jeden gest: zeruje go każde następne naciśnięcie i `clicked`.
   */
  tokenActivateSpent = false;
  /**
   * Czy `pointerdown` już zużył ten klik na zaznaczenie.
   *
   * Potrzebne dla **notatek**: pinezka stawia się w `clicked`, a nie w
   * `pointerdown`, więc bez tej flagi klik w istniejącą pinezkę zaznaczyłby ją
   * i od razu wbił obok drugą. Zerowane na początku każdego `pointerdown`, więc
   * gest przerwany przeciągnięciem niczego nie zostawia na potem.
   */
  layerPickSpent = false;
  /**
   * When a token drag last ended, in ticker time.
   *
   * The viewport does not pan while a figure is being dragged (its drag plugin
   * is paused), so as far as `pixi-viewport` is concerned nothing moved and the
   * drop still counts as a *click* on the map. Without this the release of a
   * drag would immediately send the same figure walking somewhere else — and it
   * would only happen when the pointer left the portrait during the drag, which
   * is exactly the kind of bug that survives a demo and shows up at the table.
   */
  private dragEndedAt = 0;

  constructor(private readonly map: MapBoard) {}

  wire(viewport: Viewport): void {
    viewport.eventMode = 'static';
    viewport.on('clicked', (event) =>
      this.onClick(event.event as FederatedPointerEvent, event.world),
    );
    viewport.on('pointerdown', (event: FederatedPointerEvent) => this.onDown(viewport, event));
    viewport.on('pointermove', (event: FederatedPointerEvent) => this.onMove(viewport, event));
    viewport.on('pointerup', this.onRelease);
    viewport.on('pointerupoutside', this.onRelease);
  }

  /** Puszczenie przeciągnięcia nie jest rozkazem marszu — patrz `dragEndedAt`. */
  dragEnded(): void {
    this.dragEndedAt = performance.now();
  }

  /**
   * What one left click on the map means — the whole order of precedence in
   * one place (stage 16e), rather than a condition per feature scattered over
   * the file. The same treatment the refusals of `door:toggle` got in 18d, and
   * for the same reason: a click is one gesture with six possible meanings,
   * and the only way to keep them straight is to write the order down.
   *
   *   placing a token → map tool (ruler, fog, drawing, walls, lights)
   *   → armed crosshair (16b) → steered token walks → empty click
   */
  private onClick(pointer: FederatedPointerEvent, world: ScenePoint): void {
    const { tools, facing, events } = this.map;
    // Grot złapany i puszczony w miejscu (#36): to klik, nie obrót. Chwyt
    // puszcza się tutaj, bo `trackWalkHover` przy trwającym obrocie nie
    // planuje trasy — resztę sprząta `onRotateEnd`.
    if (facing.rotating && !facing.rotating.moved) facing.rotating = null;
    // `pixi-viewport` woła `clicked` dla każdego przycisku. Prawy na figurze
    // otwiera menu już na `pointerdown`, więc puszczenie ląduje na tle menu,
    // a nie na figurze — i strażnik „klik w figurę” niżej go nie łapał:
    // prowadzona figura szła marszem na pole tej, której menu MG otwierał
    // (oględziny 50b). Klik w mapę to wyłącznie lewy przycisk.
    if (pointer.button !== 0) return;
    // The tools that finish their gesture on pointerdown have already spent
    // this click; letting it through here would also drop a token in the
    // middle of a floor plan or send a figure marching (see the getter).
    if (tools.toolSpentThisClick) return;
    // `pointerdown` zaznaczył obiekt na tej warstwie — ten klik jest zużyty
    // (27k). Bez tego klik w istniejącą pinezkę zaznaczyłby ją i od razu wbił
    // obok drugą, bo notatka stawia się dopiero tutaj.
    if (this.layerPickSpent) return;
    if (this.tokenActivateSpent) {
      this.tokenActivateSpent = false;
      return;
    }
    if (tools.notePlacing) {
      events.onNotePlace?.(Math.round(world.x), Math.round(world.y));
      return;
    }
    if (tools.spawnPlacing) {
      events.onSpawnPlace?.(Math.round(world.x), Math.round(world.y));
      return;
    }
    if (events.onMapClick?.(world.x, world.y)) return;
    // A weapon in hand used to swallow this click; since stage 16f it does
    // not — the ground under an armed figure still means „walk there", which
    // is the difference between a crosshair and a modal targeting mode.
    if (tools.rulerMode || tools.fogBrush.armed || tools.draw.armed) return;
    // A click that landed on a token has already been answered by the token
    // itself — selecting it, opening its sheet, stopping a march.
    if (isTokenTarget(pointer.target)) return;
    // The release of a drag is not an order to walk (see `dragEndedAt`).
    if (performance.now() - this.dragEndedAt < DRAG_CLICK_GRACE_MS) return;
    // Ping (etap 35) przed wszystkim, co klik w podłogę znaczył do tej pory.
    // `Alt` był na pustym polu wolny: znaczy coś **na figurze** („to jest cel,
    // nie moja następna figura", 16f), a tam ten klik i tak nie dochodzi.
    // `Alt+Shift` u MG dokłada przyciągnięcie widoku; u gracza serwer zetnie
    // je do zwykłego pingu, więc gest nie wywala się, tylko robi mniej.
    if (pointer.altKey === true) {
      events.onPing?.(Math.round(world.x), Math.round(world.y), pointer.shiftKey === true);
      return;
    }
    if (pointer.shiftKey === true) {
      this.map.walkPreview.addWalkWaypoint(world.x, world.y);
      return;
    }
    this.map.walkOrder.walkTo(world.x, world.y, {
      screen: { x: pointer.clientX, y: pointer.clientY },
    });
  }

  private onDown(viewport: Viewport, event: FederatedPointerEvent): void {
    const { tools, scenePick, chaseGrab, sketch, events } = this.map;
    const onToken = isTokenTarget(event.target);
    // Figura dostaje `pointerdown` przed widokiem — tamten gest sam ustawił
    // flagę dwukliku, a każdy inny ją zdejmuje.
    if (!onToken) this.tokenActivateSpent = false;
    if (event.button === 2 && !onToken) {
      this.onRightClick(viewport, event);
      return;
    }
    if (event.button !== 0 || this.map.tokenDrag.drag) return;
    const world = viewport.toWorld(event.global.x, event.global.y);
    const point = { x: Math.round(world.x), y: Math.round(world.y) };
    // Nowy gest zaczyna się z czystym kontem: flaga „ten klik już poszedł na
    // zaznaczenie" nie może przeżyć do następnego naciśnięcia (etap 27k).
    this.layerPickSpent = false;
    scenePick.dragPick = null;

    // The rotation knob outranks the bare map but not an armed tool (stage
    // 27j): a click meant to paint fog must not turn a figure standing under
    // the brush, and the knob is a handle on the selection, not a tool of
    // its own.
    if (!tools.mapToolArmed && this.map.facing.grabFacingKnob(world, event.global)) return;

    // Uchwyty zaznaczonego obiektu (27l) wyprzedzają wszystkie narzędzia:
    // klik zaznaczył, więc drugi gest **z niego** znaczy „przesuń to", a nie
    // „narysuj obok". Rozstrzygnięcie MG z 24.08.
    if (scenePick.grabSceneHandle(point)) return;

    if (!tools.mapToolArmed && !onToken) {
      // Przy krawędzi pas wygrywa z autem, bo to po nią MG sięga (03.11).
      if (chaseGrab.grabBandEdge(point) || chaseGrab.grabVehicle(point)) return;
      // Ramka zaznaczenia (etap 35). Przed wszystkimi narzędziami rysowania,
      // ale **po** uchwytach: `Shift` na pustym tle jest wolny (panorama zostaje
      // na gołym lewym przycisku — rozstrzygnięcie MG z 05.09), a `Shift`+klik
      // bez przeciągnięcia dalej dokłada załamanie trasy marszu, bo `clicked`
      // nie pada po geście, który przekroczył próg przesunięcia.
      if (event.shiftKey) {
        this.map.selection.beginMarquee(point);
        return;
      }
    }

    if (tools.fogBrush.armed) sketch.beginFog(point);
    else if (tools.cover.armed) sketch.beginExtent('cover', point);
    else if (tools.zone.armed) sketch.beginExtent('zone', point);
    else if (tools.light.armed) {
      // A lamp is placed, not dragged: it has no extent of its own, only a
      // position and a reach set in the panel. Klik w istniejącą lampę ją
      // **zaznacza** (27k); przestrojenie do ustawień z paska przeszło na
      // dwuklik, bo pierwszy klik musi znaczyć to samo co na każdej warstwie.
      if (!scenePick.takeOnArmedLayer(point)) events.onLightPlace?.(point.x, point.y);
    } else if (tools.netPoint.armed) {
      // A socket is a spot on a wall — placed like a lamp, never dragged.
      if (!scenePick.takeOnArmedLayer(point)) events.onAccessPointPlace?.(point.x, point.y);
    }
    // Pinezka MG. Sama się stawia dopiero w `clicked`, więc tu jest wyłącznie
    // łapanie istniejącej — a `layerPickSpent` pilnuje, żeby po zaznaczeniu
    // nie wbić obok drugiej.
    else if (tools.notePlacing) scenePick.takeOnArmedLayer(point);
    else if (tools.wall.armed) sketch.traceWall(point);
    else if (tools.draw.armed) sketch.beginDrawing(point);
    else if (tools.rulerMode) this.map.ruler.begin(point);
  }

  /**
   * Right button on bare map drops the selection (stage 16e) — the same
   * „never mind" every game of this shape uses, and it never competes with
   * the GM's token menu, which is a right click *on a figure*.
   *
   * Etap 54: najpierw schodzi wskazany cel marszu (i punkty trasy), dopiero
   * gdy go nie ma — zaznaczenie. Klik w podłoże już nie odznacza: rusza.
   */
  private onRightClick(viewport: Viewport, event: FederatedPointerEvent): void {
    const { marching, walkPreview, selection, events } = this.map;
    const world = viewport.toWorld(event.global.x, event.global.y);
    const client = this.map.toClient(event.global);
    if (events.onMapContextMenu?.(world.x, world.y, client.x, client.y)) return;
    if (!marching.march && walkPreview.cancelWalkTarget()) return;
    marching.finishMarch(null);
    selection.setSelection(null, 'dismiss');
  }

  private onMove(viewport: Viewport, event: FederatedPointerEvent): void {
    const { aim, walkPreview, area, scenePick, chaseGrab, sketch, tools } = this.map;
    const world = viewport.toWorld(event.global.x, event.global.y);
    const point = { x: Math.round(world.x), y: Math.round(world.y) };

    // Who is under the pointer decides everything below it (stage 16f): a
    // token the selected figure can aim at gets the reticle and suppresses
    // the route, while empty ground keeps behaving exactly as in 16e — that
    // is what „bez wchodzenia w tryb" means in code.
    const hovered = tokenNodeOf(event.target);
    aim.hoveredTokenId = hovered && !hovered.destroyed ? hovered.tokenId : null;
    this.map.coverLayer.trackHover(point);
    aim.updateAim(hovered, event);

    // The route follows the cursor before any tool gets a say: it is not a
    // gesture, it is what the map looks like while a figure is selected, and
    // the method itself stands down when a tool is armed.
    //
    // …a od 35 stoi też pod `Alt`, bo ten klawisz zabrał temu kliknięciu
    // znaczenie: z `Alt` klik w podłogę pinguje, a nie wysyła figurę w drogę.
    // Ślady butów obiecywałyby marsz, którego ten gest nie zrobi (znalezione
    // przy oględzinach 05.09).
    walkPreview.pingArmed = event.altKey === true;
    walkPreview.trackWalkHover(point);
    // …and the explosion template follows it in the same breath, for the same
    // reason: with a grenade in hand it *is* what the map looks like.
    area.trackAreaHover(point);
    area.trackJumpHover(point);

    // Przeciąganie uchwytu wyprzedza wszystko poniżej (27l): to jest gest,
    // a nie stan mapy, i trwa aż do puszczenia przycisku.
    if (scenePick.sceneDrag) {
      scenePick.moveSceneHandle(point, event.ctrlKey || event.metaKey);
      return;
    }
    if (chaseGrab.move(point)) return;
    if (sketch.gestureInFlight()) {
      sketch.move(point);
      return;
    }
    // Obrys pod kursorem na uzbrojonej warstwie (27k). Tylko poza trwającym
    // gestem: w połowie ciągnięcia prostokąta pytanie „co tu leży" nie ma
    // adresata, a pickowanie na każdym `pointermove` kosztowałoby za darmo.
    scenePick.setSceneHover(tools.armedLayerKind() ? scenePick.pickOnArmedLayer(point) : null);
    scenePick.applyHandleCursor(point);
    chaseGrab.applyBandCursor(point);
    if (this.map.selection.moveMarquee(point)) return;
    this.map.ruler.move(point);
  }

  private readonly onRelease = (): void => {
    const { chaseGrab, selection, scenePick, sketch, ruler } = this.map;
    if (chaseGrab.release() || selection.releaseMarquee()) return;
    // Uchwyt puszczony (27l) — przed wszystkimi gestami rysowania, bo żaden
    // z nich nie mógł się zacząć: chwyt uchwytu kończy `pointerdown`.
    if (scenePick.sceneDrag) scenePick.releaseSceneHandle();
    else if (!sketch.release()) ruler.release();
  };
}
