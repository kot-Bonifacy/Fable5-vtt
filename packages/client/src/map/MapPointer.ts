import type { FederatedPointerEvent } from 'pixi.js';
import type { Viewport } from 'pixi-viewport';
import {
  DRAWING_PATH_MAX_POINTS,
  FOG_STROKE_MAX_POINTS,
  simplifyPath,
  wallEndpointNear,
} from '@vtt/shared';
import { DRAG_THRESHOLD_PX } from './gesture-limits.js';
import type { MapBoard } from './map-board.js';
import { DRAW_SAMPLE_STEP, DRAW_SIMPLIFY_TOLERANCE } from './SketchGesture.js';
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

export function isTokenTarget(target: unknown): boolean {
  return tokenNodeOf(target) !== null;
}

/** Co znaczy gest wskaźnika na mapie — cała kolejność pierwszeństwa w jednym miejscu. */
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
  dragEndedAt = 0;

  constructor(private readonly map: MapBoard) {}

  /**
   * Pointer handling of the ruler. It lives on the viewport rather than on the
   * stage so the coordinates are already world-space, and it only takes over
   * the left button while the tool is armed.
   */
  wireRuler(viewport: Viewport): void {
    viewport.eventMode = 'static';

    viewport.on('pointerdown', (event: FederatedPointerEvent) => {
      // Figura dostaje `pointerdown` przed widokiem — tamten gest sam ustawił
      // flagę dwukliku, a każdy inny ją zdejmuje.
      if (!isTokenTarget(event.target)) this.tokenActivateSpent = false;
      // Right button on bare map drops the selection (stage 16e) — the same
      // „never mind" every game of this shape uses, and it never competes with
      // the GM's token menu, which is a right click *on a figure*.
      // Etap 54: najpierw schodzi wskazany cel marszu (i punkty trasy), dopiero
      // gdy go nie ma — zaznaczenie. Klik w podłoże już nie odznacza: rusza.
      if (event.button === 2 && !isTokenTarget(event.target)) {
        const world = viewport.toWorld(event.global.x, event.global.y);
        const rect = this.map.app.canvas.getBoundingClientRect();
        if (
          this.map.events.onMapContextMenu?.(
            world.x,
            world.y,
            rect.left + event.global.x,
            rect.top + event.global.y,
          )
        ) {
          return;
        }
        if (!this.map.marching.march && this.map.walkPreview.cancelWalkTarget()) return;
        this.map.marching.finishMarch(null);
        this.map.selection.setSelection(null, 'dismiss');
        return;
      }
      if (event.button !== 0 || this.map.tokenDrag.drag) return;
      const world = viewport.toWorld(event.global.x, event.global.y);
      const point = { x: Math.round(world.x), y: Math.round(world.y) };
      // Nowy gest zaczyna się z czystym kontem: flaga „ten klik już poszedł na
      // zaznaczenie" nie może przeżyć do następnego naciśnięcia (etap 27k).
      this.layerPickSpent = false;
      this.map.scenePick.dragPick = null;

      // The rotation knob outranks the bare map but not an armed tool (stage
      // 27j): a click meant to paint fog must not turn a figure standing under
      // the brush, and the knob is a handle on the selection, not a tool of
      // its own.
      if (!this.map.tools.mapToolArmed && this.map.facing.grabFacingKnob(world, event.global))
        return;

      // Uchwyty zaznaczonego obiektu (27l) wyprzedzają wszystkie narzędzia:
      // klik zaznaczył, więc drugi gest **z niego** znaczy „przesuń to", a nie
      // „narysuj obok". Rozstrzygnięcie MG z 24.08.
      if (this.map.scenePick.grabSceneHandle(point)) return;

      // Krawędź pasa jezdni (kreator pościgu, 03.11) — tylko przy otwartej
      // zakładce „Pościg” albo kroku „Droga”, więc nie zabiera klików autom
      // w grze; przy krawędzi wygrywa z autem, bo to po nią MG sięga.
      if (
        this.map.chaseGrab.chaseBandEdit &&
        !this.map.tools.mapToolArmed &&
        !isTokenTarget(event.target)
      ) {
        const edge = this.map.chase.bandHandleAt(point, this.map.scenePick.handleTolerance() * 1.4);
        if (edge) {
          this.map.chaseGrab.bandGrab = { edge };
          viewport.plugins.pause('drag');
          return;
        }
      }

      // Auto na scenie pościgu (65b): MG chwyta je i przeciąga po drodze. Figura
      // siedząca w aucie bierze klik sama (jej menu, zaznaczenie, przeciąganie
      // do innego fotela), a gest bez ruchu zostaje kliknięciem (`onMapClick`;
      // menu auta jest od 21.11 tylko pod prawym przyciskiem).
      // Od 65c także kierowca swoje auto — z limitem budżetu tury w walce.
      const grabbed =
        !this.map.tools.mapToolArmed && !isTokenTarget(event.target)
          ? this.map.chase.pick(point)
          : null;
      // `null` z reguły znaczy „bez limitu”, więc brak reguły to osobne `false`.
      const rule = this.map.events.vehicleDragRule;
      const limitPx = !grabbed ? false : this.map.viewerIsGm ? null : rule ? rule(grabbed) : false;
      if (grabbed && limitPx !== false) {
        this.map.chaseGrab.vehicleGrab = {
          id: grabbed.id,
          start: point,
          offset: { x: grabbed.x - point.x, y: grabbed.y - point.y },
          moved: false,
          limitPx,
        };
        viewport.plugins.pause('drag');
        return;
      }

      // Ramka zaznaczenia (etap 35). Przed wszystkimi narzędziami rysowania,
      // ale **po** uchwytach: `Shift` na pustym tle jest wolny (panorama zostaje
      // na gołym lewym przycisku — rozstrzygnięcie MG z 05.09), a `Shift`+klik
      // bez przeciągnięcia dalej dokłada załamanie trasy marszu, bo `clicked`
      // nie pada po geście, który przekroczył próg przesunięcia.
      if (!this.map.tools.mapToolArmed && event.shiftKey && !isTokenTarget(event.target)) {
        this.map.selection.marquee = { start: point, end: { ...point } };
        viewport.plugins.pause('drag');
        this.map.selection.drawGroupRings();
        return;
      }
      if (this.map.tools.fogBrush.armed) {
        if (this.map.tools.fogBrush.shape === 'brush') {
          this.map.sketch.fogStroke = [point];
        } else {
          this.map.sketch.fogRectStart = point;
          this.map.sketch.fogRectEnd = { ...point };
        }
        viewport.plugins.pause('drag');
        this.map.events.onFogPreview?.(this.map.sketch.fogGestureShape());
        return;
      }
      if (this.map.tools.cover.armed) {
        // Warstwa rysowana przeciągnięciem (27k): gest zaczyna się normalnie,
        // a decyzja „to było zaznaczenie, nie nowy prostokąt" zapada dopiero
        // przy puszczeniu przycisku — inaczej nie dałoby się narysować osłony
        // nachodzącej na już stojącą.
        this.map.scenePick.rememberDragPick(point);
        // A cover *is* an extent, so unlike a lamp it is dragged out: the GM
        // draws the car the size the car is.
        this.map.sketch.coverRectStart = point;
        this.map.sketch.coverRectEnd = { ...point };
        viewport.plugins.pause('drag');
        this.map.coverLayer.draw();
        return;
      }
      if (this.map.tools.zone.armed) {
        this.map.scenePick.rememberDragPick(point);
        // A defended zone is an extent, like a cover: the GM drags out the piece
        // of floor that is trapped.
        this.map.sketch.zoneRectStart = point;
        this.map.sketch.zoneRectEnd = { ...point };
        viewport.plugins.pause('drag');
        this.map.zoneLayer.draw();
        return;
      }
      if (this.map.tools.light.armed) {
        // A lamp is placed, not dragged: it has no extent of its own, only a
        // position and a reach set in the panel. Klik w istniejącą lampę ją
        // **zaznacza** (27k); przestrojenie do ustawień z paska przeszło na
        // dwuklik, bo pierwszy klik musi znaczyć to samo co na każdej warstwie.
        const hit = this.map.scenePick.pickOnArmedLayer(point);
        if (hit) {
          this.map.scenePick.takeScenePick(hit);
          return;
        }
        this.map.events.onLightPlace?.(point.x, point.y);
        return;
      }
      if (this.map.tools.netPoint.armed) {
        // A socket is a spot on a wall — placed like a lamp, never dragged.
        const hit = this.map.scenePick.pickOnArmedLayer(point);
        if (hit) {
          this.map.scenePick.takeScenePick(hit);
          return;
        }
        this.map.events.onAccessPointPlace?.(point.x, point.y);
        return;
      }
      // Pinezka MG. Sama się stawia dopiero w `clicked`, więc tu jest wyłącznie
      // łapanie istniejącej — a `layerPickSpent` pilnuje, żeby po zaznaczeniu
      // nie wbić obok drugiej.
      if (this.map.tools.notePlacing) {
        const hit = this.map.scenePick.pickOnArmedLayer(point);
        if (hit) {
          this.map.scenePick.takeScenePick(hit);
          return;
        }
      }
      if (this.map.tools.wall.armed) {
        // „Końcówka rysuje, środek zaznacza" (decyzja MG z 23.08). Promień
        // trafienia w segment jest większy od promienia przyciągania do
        // narożnika, więc bez tego wyjątku nie dałoby się rozpocząć nowego
        // łańcucha dokładnie na rogu istniejącego muru. Trwający łańcuch ma
        // pierwszeństwo nad jednym i drugim: raz zaczętego obrysu pokoju nie
        // przerywa się zaznaczeniem.
        if (!this.map.sketch.wallPoints) {
          const onEndpoint = wallEndpointNear(this.map.wallLayer.walls, point) !== null;
          if (!onEndpoint) {
            const hit = this.map.scenePick.pickOnArmedLayer(point);
            if (hit) {
              this.map.scenePick.takeScenePick(hit);
              return;
            }
          }
        }
        // Walls are traced click by click, not dragged: a floor plan is a
        // sequence of corners, and holding the button down for twenty metres
        // of corridor is neither accurate nor comfortable.
        const snapped = this.map.sketch.snapWall(point);
        const chain = this.map.sketch.wallPoints;
        if (!chain) {
          this.map.sketch.wallPoints = [snapped];
          this.map.sketch.wallCursor = { ...snapped };
          viewport.plugins.pause('drag');
          this.map.wallLayer.draw();
          return;
        }
        const last = chain[chain.length - 1]!;
        // Clicking the same corner twice closes the chain — the same gesture
        // that ends a polygon in every drawing program.
        if (snapped.x === last.x && snapped.y === last.y) {
          this.map.sketch.finishWallChain();
          return;
        }
        chain.push(snapped);
        this.map.sketch.wallCursor = { ...snapped };
        this.map.wallLayer.draw();
        return;
      }
      if (this.map.tools.draw.armed) {
        // Text is placed, not dragged: the click only says where, the words
        // come from a dialog — więc na tej jednej odmianie narzędzia
        // zaznaczenie musi zapaść od razu, jak przy lampie.
        if (this.map.tools.draw.tool === 'text') {
          const hit = this.map.scenePick.pickOnArmedLayer(point);
          if (hit) {
            this.map.scenePick.takeScenePick(hit);
            return;
          }
          this.map.events.onDrawingTextPlace?.(point.x, point.y);
          return;
        }
        this.map.scenePick.rememberDragPick(point);
        if (this.map.tools.draw.tool === 'pencil') {
          this.map.sketch.drawPoints = [point];
        } else if (this.map.tools.draw.tool === 'line') {
          // A straight line is a two-point polyline; the second end follows
          // the pointer, exactly like the ruler's.
          this.map.sketch.drawPoints = [point, { ...point }];
        } else {
          this.map.sketch.drawStart = point;
          this.map.sketch.drawEnd = { ...point };
        }
        viewport.plugins.pause('drag');
        this.map.sketch.renderDrawPreview();
        return;
      }
      if (!this.map.tools.rulerMode) return;
      // Two points from the start: the second one follows the pointer.
      this.map.ruler.rulerPoints = [point, { ...point }];
      viewport.plugins.pause('drag');
      this.map.ruler.emitRuler();
    });

    viewport.on('pointermove', (event: FederatedPointerEvent) => {
      const world = viewport.toWorld(event.global.x, event.global.y);
      const point = { x: Math.round(world.x), y: Math.round(world.y) };

      // Who is under the pointer decides everything below it (stage 16f): a
      // token the selected figure can aim at gets the reticle and suppresses
      // the route, while empty ground keeps behaving exactly as in 16e — that
      // is what „bez wchodzenia w tryb" means in code.
      const hovered = tokenNodeOf(event.target);
      this.map.aim.hoveredTokenId = hovered && !hovered.destroyed ? hovered.tokenId : null;
      this.map.coverLayer.trackHover(point);
      this.map.aim.updateAim(hovered, event);

      // The route follows the cursor before any tool gets a say: it is not a
      // gesture, it is what the map looks like while a figure is selected, and
      // the method itself stands down when a tool is armed.
      //
      // …a od 35 stoi też pod `Alt`, bo ten klawisz zabrał temu kliknięciu
      // znaczenie: z `Alt` klik w podłogę pinguje, a nie wysyła figurę w drogę.
      // Ślady butów obiecywałyby marsz, którego ten gest nie zrobi (znalezione
      // przy oględzinach 05.09).
      this.map.walkPreview.pingArmed = event.altKey === true;
      this.map.walkPreview.trackWalkHover(point);
      // …and the explosion template follows it in the same breath, for the same
      // reason: with a grenade in hand it *is* what the map looks like.
      this.map.area.trackAreaHover(point);
      this.map.area.trackJumpHover(point);
      // Przeciąganie uchwytu wyprzedza wszystko poniżej (27l): to jest gest,
      // a nie stan mapy, i trwa aż do puszczenia przycisku.
      if (this.map.scenePick.sceneDrag) {
        this.map.scenePick.moveSceneHandle(point, event.ctrlKey || event.metaKey);
        return;
      }
      if (this.map.chaseGrab.bandGrab) {
        this.map.chaseGrab.dragBandEdge(this.map.chaseGrab.bandGrab.edge, point);
        return;
      }
      const grab = this.map.chaseGrab.vehicleGrab;
      if (grab) {
        if (
          !grab.moved &&
          Math.hypot(point.x - grab.start.x, point.y - grab.start.y) <
            DRAG_THRESHOLD_PX * this.map.overlayScale()
        ) {
          return;
        }
        if (!grab.moved) {
          grab.moved = true;
          this.map.chase.beginDrag(
            grab.id,
            { x: point.x + grab.offset.x, y: point.y + grab.offset.y },
            grab.limitPx,
          );
        }
        this.map.chase.dragTo({ x: point.x + grab.offset.x, y: point.y + grab.offset.y });
        return;
      }

      // Obrys pod kursorem na uzbrojonej warstwie (27k). Tylko poza trwającym
      // gestem: w połowie ciągnięcia prostokąta pytanie „co tu leży" nie ma
      // adresata, a pickowanie na każdym `pointermove` kosztowałoby za darmo.
      if (!this.map.sketch.gestureInFlight()) {
        this.map.scenePick.setSceneHover(
          this.map.tools.armedLayerKind() ? this.map.scenePick.pickOnArmedLayer(point) : null,
        );
        this.map.scenePick.applyHandleCursor(point);
        this.map.chaseGrab.applyBandCursor(point);
      }

      if (this.map.sketch.fogStroke) {
        const last = this.map.sketch.fogStroke[this.map.sketch.fogStroke.length - 1]!;
        // Thin the stroke as it is drawn: samples closer than a fifth of the
        // brush add nothing the round caps do not already cover, and the cap
        // on stroke length is what keeps a slow drag from being rejected.
        const minStep = Math.max(4, this.map.tools.fogBrush.radius / 5);
        if (Math.hypot(point.x - last.x, point.y - last.y) >= minStep) {
          if (this.map.sketch.fogStroke.length < FOG_STROKE_MAX_POINTS)
            this.map.sketch.fogStroke.push(point);
          this.map.events.onFogPreview?.(this.map.sketch.fogGestureShape());
        }
        return;
      }
      if (this.map.sketch.fogRectStart) {
        this.map.sketch.fogRectEnd = point;
        this.map.events.onFogPreview?.(this.map.sketch.fogGestureShape());
        return;
      }
      if (this.map.sketch.coverRectStart) {
        this.map.sketch.coverRectEnd = point;
        this.map.coverLayer.draw();
        return;
      }
      if (this.map.sketch.zoneRectStart) {
        this.map.sketch.zoneRectEnd = point;
        this.map.zoneLayer.draw();
        return;
      }

      if (this.map.sketch.wallPoints) {
        const snapped = this.map.sketch.snapWall(point);
        const cursor = this.map.sketch.wallCursor;
        if (!cursor || cursor.x !== snapped.x || cursor.y !== snapped.y) {
          this.map.sketch.wallCursor = snapped;
          this.map.wallLayer.draw();
        }
        return;
      }

      if (this.map.sketch.drawPoints) {
        if (this.map.tools.draw.tool === 'line') {
          // The line tool keeps two points: the anchor and the pointer.
          this.map.sketch.drawPoints[1] = point;
        } else {
          const last = this.map.sketch.drawPoints[this.map.sketch.drawPoints.length - 1]!;
          // Thin the stroke as it is drawn; what survives this still goes
          // through Douglas–Peucker before it is sent.
          if (Math.hypot(point.x - last.x, point.y - last.y) < DRAW_SAMPLE_STEP) return;
          if (this.map.sketch.drawPoints.length < DRAWING_PATH_MAX_POINTS)
            this.map.sketch.drawPoints.push(point);
        }
        this.map.sketch.renderDrawPreview();
        return;
      }
      if (this.map.sketch.drawStart) {
        this.map.sketch.drawEnd = point;
        this.map.sketch.renderDrawPreview();
        return;
      }

      if (this.map.selection.marquee) {
        this.map.selection.marquee.end = point;
        this.map.selection.drawGroupRings();
        return;
      }

      const points = this.map.ruler.rulerPoints;
      if (!points) return;
      points[points.length - 1] = point;
      this.map.ruler.emitRuler();
    });

    const end = () => {
      if (this.map.chaseGrab.bandGrab) {
        this.map.chaseGrab.bandGrab = null;
        this.map.viewport?.plugins.resume('drag');
        const road = this.map.chase.bandRoad();
        if (road) this.map.events.onRoadBandChange?.(road);
        this.dragEndedAt = performance.now();
        this.layerPickSpent = true;
        return;
      }
      const grab = this.map.chaseGrab.vehicleGrab;
      if (grab) {
        this.map.chaseGrab.vehicleGrab = null;
        this.map.viewport?.plugins.resume('drag');
        if (!grab.moved) return;
        const centre = this.map.chase.commitDrag();
        if (centre) this.map.events.onVehicleMove?.(grab.id, centre.x, centre.y);
        // Puszczenie przeciągnięcia nie jest rozkazem marszu ani klikiem w auto.
        this.dragEndedAt = performance.now();
        this.layerPickSpent = true;
        return;
      }
      if (this.map.selection.marquee) {
        const marquee = this.map.selection.marquee;
        const dragged =
          Math.abs(marquee.end.x - marquee.start.x) >= DRAG_THRESHOLD_PX ||
          Math.abs(marquee.end.y - marquee.start.y) >= DRAG_THRESHOLD_PX;
        const picked = dragged ? this.map.selection.tokensInMarquee() : null;
        this.map.selection.marquee = null;
        this.map.viewport?.plugins.resume('drag');
        this.map.selection.drawGroupRings();
        // Gest, który nie ruszył się z miejsca, **nie jest ramką** — to zwykły
        // `Shift`+klik, czyli załamanie trasy marszu z 16e, i `clicked` zaraz
        // je dołoży. Bez tego progu każde takie kliknięcie zdejmowałoby przy
        // okazji zaznaczenie grupowe.
        if (picked === null) return;
        // Pusta ramka też coś znaczy: „nie ci" — zdejmuje zaznaczenie, zamiast
        // zostawiać pod spodem poprzednie sześć figur.
        this.map.events.onGroupSelect?.(picked);
        return;
      }
      // Uchwyt puszczony (27l) — przed wszystkimi gestami rysowania, bo żaden
      // z nich nie mógł się zacząć: chwyt uchwytu kończy `pointerdown`.
      if (this.map.scenePick.sceneDrag) {
        this.map.scenePick.releaseSceneHandle();
        return;
      }
      if (this.map.sketch.coverRectStart) {
        const rect = this.map.sketch.coverGestureRect();
        const at = this.map.sketch.coverRectEnd;
        this.map.sketch.coverRectStart = null;
        this.map.sketch.coverRectEnd = null;
        this.map.viewport?.plugins.resume('drag');
        this.map.coverLayer.draw();
        if (this.map.scenePick.tapPick(at)) return;
        if (rect) this.map.events.onCoverRect?.(rect);
        return;
      }
      if (this.map.sketch.zoneRectStart) {
        const rect = this.map.sketch.zoneGestureRect();
        const at = this.map.sketch.zoneRectEnd;
        this.map.sketch.zoneRectStart = null;
        this.map.sketch.zoneRectEnd = null;
        this.map.viewport?.plugins.resume('drag');
        this.map.zoneLayer.draw();
        if (this.map.scenePick.tapPick(at)) return;
        if (rect) this.map.events.onZoneRect?.(rect);
        return;
      }
      if (this.map.sketch.fogStroke || this.map.sketch.fogRectStart) {
        const shape = this.map.sketch.fogGestureShape();
        this.map.sketch.fogStroke = null;
        this.map.sketch.fogRectStart = null;
        this.map.sketch.fogRectEnd = null;
        this.map.viewport?.plugins.resume('drag');
        this.map.events.onFogPreview?.(null);
        if (shape) this.map.events.onFogPaint?.(shape);
        return;
      }
      if (this.map.sketch.drawPoints || this.map.sketch.drawStart) {
        let shape = this.map.sketch.drawGestureShape();
        // Freehand arrives at pointer rate; simplifying here — before the wire,
        // not after — is what keeps one stroke a single small row.
        if (shape?.kind === 'path' && this.map.tools.draw.tool === 'pencil') {
          shape = { kind: 'path', points: simplifyPath(shape.points, DRAW_SIMPLIFY_TOLERANCE) };
        }
        const at =
          this.map.sketch.drawEnd ??
          this.map.sketch.drawPoints?.[this.map.sketch.drawPoints.length - 1] ??
          null;
        this.map.sketch.drawPoints = null;
        this.map.sketch.drawStart = null;
        this.map.sketch.drawEnd = null;
        this.map.viewport?.plugins.resume('drag');
        if (this.map.scenePick.tapPick(at)) {
          this.map.sketch.drawPreview.clear();
          return;
        }
        // The preview stays on screen until the server answers, so a stroke
        // never blinks out of existence while the ack is in flight.
        if (shape) this.map.events.onDrawingCreate?.(shape);
        else this.map.sketch.drawPreview.clear();
        return;
      }
      if (this.map.ruler.rulerPoints) this.map.ruler.finishRuler();
    };
    viewport.on('pointerup', end);
    viewport.on('pointerupoutside', end);
  }
}
