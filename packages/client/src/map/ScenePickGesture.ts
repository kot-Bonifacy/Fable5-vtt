import { Graphics } from 'pixi.js';
import {
  dragSceneShape,
  drawingBounds,
  pickSceneHandle,
  pickSceneObject,
  SCENE_HANDLE_SIZE_PX,
  sceneHandleCursor,
  type SceneHandleId,
  sceneHandlesOf,
  type SceneObjectKind,
  type SceneObjectRef,
  type SceneObjectShape,
  type ScenePoint,
  snapScenePoint,
  snapWallPoint,
} from '@vtt/shared';
import { DOUBLE_CLICK_MS, TAP_SLOP_PX } from './gesture-limits.js';
import type { MapBoard } from './map-board.js';

/**
 * Czy to ten sam obiekt scenerii (etap 27k). Porównanie po wartości, bo każdy
 * `pickSceneObject` oddaje świeżą parę `{ kind, id }` — porównanie referencji
 * nie zgodziłoby się nigdy, więc obrys przerysowywałby się na każdym ruchu myszy.
 */
function sameRef(a: SceneObjectRef | null, b: SceneObjectRef | null): boolean {
  if (a === null || b === null) return a === b;
  return a.kind === b.kind && a.id === b.id;
}

/** Zaznaczanie obiektów sceny, ich obrys i uchwyty (etapy 27k i 27l). */
export class ScenePickGesture {
  /**
   * Zaznaczony i najechany obiekt scenerii (etap 27k) — lustro
   * `sceneSelectionStore`, tak jak `selectedTokenId` jest lustrem
   * `selectionStore`. Renderer trzyma własną kopię, bo maluje obrys w każdej
   * klatce przeskalowania, a store czyta React.
   */
  sceneSelected: SceneObjectRef | null = null;
  sceneHovered: SceneObjectRef | null = null;
  readonly sceneSelectGraphics = new Graphics();
  /**
   * Ostatnie trafienie i jego czas — Pixi nie ma dwukliku, więc liczymy dwa
   * szybkie kliknięcia w ten sam obiekt (tak samo jak otwieranie karty figury).
   */
  lastScenePick: { ref: SceneObjectRef; at: number } | null = null;
  /**
   * Gdzie zaczął się gest na warstwie rysowanej przeciągnięciem i co pod nim
   * leżało. Prostokąt osłony, strefy i kształt rysunku powstają z **ruchu**, a
   * krótkie kliknięcie w istniejący obiekt ma go zaznaczyć — więc decyzja
   * zapada dopiero przy puszczeniu przycisku (patrz `tapPick`).
   */
  dragPick: { ref: SceneObjectRef; at: ScenePoint } | null = null;
  /**
   * Trwające przeciąganie uchwytu zaznaczonego obiektu (etap 27l).
   *
   * `base` to kształt sprzed gestu, `current` to jego podgląd — obrys idzie za
   * kursorem, a obiekt przeskakuje dopiero na puszczenie przycisku. Podgląd
   * zamiast ruchu na żywo z tego samego powodu, dla którego trasa figury jest
   * podglądem: przesunięcie ściany o piksel to przeliczenie widoczności całej
   * sceny na serwerze, więc dwadzieścia razy na sekundę byłoby dwadzieścia
   * razy za dużo.
   */
  sceneDrag: {
    ref: SceneObjectRef;
    handle: SceneHandleId;
    origin: ScenePoint;
    base: SceneObjectShape;
    current: SceneObjectShape;
    /** Rysunki wolno przesuwać, ale nie skalować — ścieżki nie da się rozciągnąć. */
    moveOnly: boolean;
  } | null = null;

  constructor(private readonly map: MapBoard) {}

  /** Co leży pod tym punktem na uzbrojonej warstwie (i tylko na niej). */
  pickOnArmedLayer(point: ScenePoint): SceneObjectRef | null {
    const kind = this.map.tools.armedLayerKind();
    if (!kind) return null;
    const gridSizePx = this.map.scene?.grid.sizePx ?? 100;
    return pickSceneObject(
      point,
      {
        wall: { walls: this.map.wallLayer.walls },
        cover: { covers: this.map.coverLayer.covers },
        zone: { zones: this.map.zoneLayer.zones },
        light: { lights: this.map.lightMarkerLayer.lights },
        netpoint: { netpoints: this.map.netPointLayer.points },
        note: { notes: this.map.noteLayer.notes },
        drawing: { drawings: this.map.drawingLayer.drawings },
      }[kind],
      {
        gridSizePx,
        // Gracz sięga przez cudzą kreskę do własnej pod nią — ta sama reguła,
        // którą serwer i tak wymusza przy usuwaniu.
        canPickDrawing: (drawing) =>
          this.map.viewerIsGm ||
          (this.map.viewerId !== null && drawing.authorId === this.map.viewerId),
      },
    );
  }

  /**
   * Lustro `sceneSelectionStore`: obrys idzie za tym, co wybrał React.
   *
   * Renderer trzyma własną kopię zamiast czytać store w pętli rysowania, bo
   * obrys przerysowuje się przy każdej zmianie powiększenia — tak samo jak
   * pierścień zaznaczonej figury.
   */
  setSceneSelection(ref: SceneObjectRef | null): void {
    if (this.map.destroyed) return;
    if (sameRef(this.sceneSelected, ref)) return;
    this.sceneSelected = ref;
    this.drawSceneSelectOutline();
  }

  /** Podświetlenie pod kursorem — zgłaszane na zewnątrz, żeby pasek mógł mówić. */
  setSceneHover(ref: SceneObjectRef | null): void {
    if (sameRef(this.sceneHovered, ref)) return;
    this.sceneHovered = ref;
    this.drawSceneSelectOutline();
    this.map.tools.applyMapCursor();
    this.map.events.onSceneHover?.(ref);
  }

  /**
   * Klik na uzbrojonej warstwie: zaznacza, a przy drugim szybkim kliknięciu w
   * to samo — otwiera kartę.
   */
  takeScenePick(ref: SceneObjectRef): void {
    const now = performance.now();
    const previous = this.lastScenePick;
    this.lastScenePick = { ref, at: now };
    this.map.pointer.layerPickSpent = true;
    if (previous && sameRef(previous.ref, ref) && now - previous.at < DOUBLE_CLICK_MS) {
      // Dwuklik nie zdejmuje zaznaczenia: karta otwiera się nad obiektem, który
      // nadal jest wybrany, więc `Delete` po jej zamknięciu robi to samo.
      this.map.events.onSceneActivate?.(ref);
      return;
    }
    this.setSceneSelection(ref);
    this.map.events.onSceneSelect?.(ref);
  }

  /**
   * Klik na uzbrojonej warstwie w istniejący obiekt zaznacza go; `false` — pod
   * kursorem nic nie leży i klik należy do narzędzia.
   */
  takeOnArmedLayer(point: ScenePoint): boolean {
    const hit = this.pickOnArmedLayer(point);
    if (hit) this.takeScenePick(hit);
    return hit !== null;
  }

  /** Zaznaczenie obiektu należy do sceny — id z poprzedniej mapy obrysowałoby pustkę (27k). */
  clear(): void {
    this.sceneSelected = null;
    this.sceneHovered = null;
    this.lastScenePick = null;
    this.drawSceneSelectOutline();
    this.map.events.onSceneSelect?.(null);
  }

  /**
   * Zapamiętuje, co leżało pod początkiem gestu na warstwie rysowanej
   * przeciągnięciem (osłona, strefa, kształt rysunku).
   */
  rememberDragPick(point: ScenePoint): void {
    const hit = this.pickOnArmedLayer(point);
    this.dragPick = hit ? { ref: hit, at: point } : null;
  }

  /**
   * Czy ten gest był krótkim kliknięciem w obiekt, a nie rysowaniem?
   *
   * Próg liczony w pikselach **ekranu**, nie sceny: przy oddaleniu 0,18× ta
   * sama drobna nieuwaga ręki to trzydzieści kilka pikseli mapy, więc stały
   * próg w jednostkach świata robiłby z każdego kliknięcia przeciągnięcie.
   */
  tapPick(at: ScenePoint | null): boolean {
    const pending = this.dragPick;
    this.dragPick = null;
    if (!pending) return false;
    const slop = TAP_SLOP_PX * this.map.overlayScale();
    if (at && Math.hypot(at.x - pending.at.x, at.y - pending.at.y) > slop) return false;
    this.takeScenePick(pending.ref);
    return true;
  }

  /**
   * Obrys zaznaczenia i podświetlenie pod kursorem.
   *
   * Jedna ścieżka `Graphics` na oba stany, bo nigdy nie ma ich więcej niż dwa,
   * a osobna warstwa na najechanie kosztowałaby tyle samo rysowania i jeden
   * dodatkowy powód do rozjechania się. Grubość liczona `overlayScale()` —
   * obrys ma być tak samo widoczny przy każdym powiększeniu, jak pierścień
   * figury obok niego.
   */
  drawSceneSelectOutline(): void {
    if (this.map.destroyed) return;
    const g = this.sceneSelectGraphics;
    g.clear();
    const k = this.map.overlayScale();
    // Najechanie najpierw, żeby zaznaczenie rysowało się nad nim, gdy to ten
    // sam obiekt (kursor stoi nad tym, co się właśnie kliknęło — częsty stan).
    if (this.sceneHovered && !sameRef(this.sceneHovered, this.sceneSelected)) {
      this.strokeSceneObject(g, this.sceneHovered, 0xd6f5ff, 2 * k, 0.55, 4 * k);
    }
    if (this.sceneSelected) {
      // W trakcie przeciągania obrys pokazuje **cel**, nie stan zapisany:
      // to jest jedyna informacja zwrotna, jaką gest ma przed puszczeniem.
      const drag = this.sceneDrag;
      if (drag && sameRef(drag.ref, this.sceneSelected)) {
        this.strokeSceneShape(g, drag.current, 0xffd166, 3 * k, 0.95, 6 * k, drag.ref.kind);
      } else {
        this.strokeSceneObject(g, this.sceneSelected, 0xffd166, 3 * k, 0.95, 6 * k);
      }
      this.drawSceneHandles(g, k);
    }
  }

  /**
   * Kwadraciki w rogach prostokąta i na końcach odcinka (etap 27l).
   *
   * Obiekty punktowe i rysunki ich nie dostają: lampa nie ma czego skalować,
   * a rysunek jest w prostokąt tylko **wpisany** — kwadracik w jego rogu
   * obiecywałby rozciąganie, którego nie ma. Jedno i drugie przesuwa się
   * chwytając samo siebie.
   */
  private drawSceneHandles(g: Graphics, k: number): void {
    const ref = this.sceneSelected;
    if (!ref) return;
    const drag = this.sceneDrag;
    const found =
      drag && sameRef(drag.ref, ref)
        ? { shape: drag.current, moveOnly: drag.moveOnly }
        : this.sceneShapeOf(ref);
    if (!found || found.moveOnly) return;
    const side = SCENE_HANDLE_SIZE_PX * k;
    for (const handle of sceneHandlesOf(found.shape)) {
      g.rect(handle.x - side / 2, handle.y - side / 2, side, side)
        .fill({ color: 0x0b1220, alpha: 0.9 })
        .stroke({ color: 0xffd166, width: 2 * k, alpha: 0.95 });
    }
  }

  /** Obrys dowolnego z trzech kształtów — używany przez podgląd przeciągania. */
  private strokeSceneShape(
    g: Graphics,
    shape: SceneObjectShape,
    color: number,
    width: number,
    alpha: number,
    pad: number,
    kind: SceneObjectKind,
  ): void {
    const stroke = { color, width, alpha };
    if (shape.form === 'segment') {
      g.moveTo(shape.x1, shape.y1)
        .lineTo(shape.x2, shape.y2)
        .stroke({ ...stroke, width: width * 2 });
      for (const end of [
        { x: shape.x1, y: shape.y1 },
        { x: shape.x2, y: shape.y2 },
      ]) {
        g.circle(end.x, end.y, pad * 0.7).fill({ color, alpha });
      }
      return;
    }
    if (shape.form === 'point') {
      // Pinezka ma kotwicę u dołu, więc jej obrys siedzi wyżej niż punkt —
      // ta sama poprawka, którą ma `strokeSceneObject`. Bez niej kółko
      // przeskakiwałoby o własną wysokość w chwili złapania uchwytu.
      const dy = kind === 'note' ? pad * 1.4 : 0;
      g.circle(shape.x, shape.y - dy, pad * 2.2).stroke(stroke);
      return;
    }
    g.rect(shape.x - pad, shape.y - pad, shape.width + pad * 2, shape.height + pad * 2).stroke(
      stroke,
    );
  }

  /**
   * Geometria zaznaczonego obiektu sprowadzona do trzech kształtów (etap 27l).
   *
   * `moveOnly` odróżnia rysunek od osłony: prostokąt osłony da się rozciągnąć
   * za róg, a rysunek jest tylko **wpisany** w prostokąt — jego rogi nie są
   * niczyimi uchwytami, bo skalowanie ścieżki to inna operacja niż przesunięcie
   * jej ramki (i osobny pomysł, nie ten etap).
   */
  private sceneShapeOf(ref: SceneObjectRef): { shape: SceneObjectShape; moveOnly: boolean } | null {
    switch (ref.kind) {
      case 'wall': {
        const wall = this.map.wallLayer.walls.find((entry) => entry.id === ref.id);
        return wall
          ? {
              shape: { form: 'segment', x1: wall.x1, y1: wall.y1, x2: wall.x2, y2: wall.y2 },
              moveOnly: false,
            }
          : null;
      }
      case 'cover': {
        const cover = this.map.coverLayer.covers.find((entry) => entry.id === ref.id);
        return cover
          ? {
              shape: {
                form: 'rect',
                x: cover.x,
                y: cover.y,
                width: cover.width,
                height: cover.height,
              },
              moveOnly: false,
            }
          : null;
      }
      case 'zone': {
        const zone = this.map.zoneLayer.zones.find((entry) => entry.id === ref.id);
        return zone
          ? {
              shape: { form: 'rect', x: zone.x, y: zone.y, width: zone.width, height: zone.height },
              moveOnly: false,
            }
          : null;
      }
      case 'light': {
        const light = this.map.lightMarkerLayer.lights.find((entry) => entry.id === ref.id);
        return light ? { shape: { form: 'point', x: light.x, y: light.y }, moveOnly: true } : null;
      }
      case 'netpoint': {
        const point = this.map.netPointLayer.points.find((entry) => entry.id === ref.id);
        return point ? { shape: { form: 'point', x: point.x, y: point.y }, moveOnly: true } : null;
      }
      case 'note': {
        const note = this.map.noteLayer.notes.find((entry) => entry.id === ref.id);
        return note ? { shape: { form: 'point', x: note.x, y: note.y }, moveOnly: true } : null;
      }
      case 'drawing': {
        const drawing = this.map.drawingLayer.drawings.find((entry) => entry.id === ref.id);
        if (!drawing) return null;
        const box = drawingBounds(drawing.shape);
        return {
          shape: { form: 'rect', x: box.x, y: box.y, width: box.width, height: box.height },
          moveOnly: true,
        };
      }
    }
  }

  /**
   * Kursor mówi, że coś da się złapać — jedyna podpowiedź, jaką uchwyt ma
   * przed pierwszym przeciągnięciem. Bez wpisu zostawia kursor warstwy, którym
   * zajmuje się `applyMapCursor`.
   */
  applyHandleCursor(point: ScenePoint): void {
    const ref = this.sceneSelected;
    const canvas = this.map.app.canvas as HTMLCanvasElement | undefined;
    if (!canvas) return;
    if (!ref || this.map.tools.armedLayerKind() !== ref.kind) return;
    const found = this.sceneShapeOf(ref);
    if (!found) return;
    const handle = pickSceneHandle(found.shape, point, this.handleTolerance());
    if (!handle || (found.moveOnly && handle !== 'move')) {
      this.map.tools.applyMapCursor();
      return;
    }
    canvas.style.cursor = sceneHandleCursor(handle);
  }

  /**
   * Obiekt spod obrysu się zmienił — przerysuj obrys i uchwyty (etap 27l).
   *
   * Wołane z każdego settera list obiektów, bo obrys nie jest kopiowany: rysuje
   * się z **bieżącej** geometrii. Bez tego przesunięta ściana zostawiała żółty
   * ślad tam, gdzie stała przed chwilą — pierwszy błąd znaleziony przy
   * oględzinach 24.08. Redraw kosztuje jedną ścieżkę `Graphics`, a listy
   * przychodzą tylko wtedy, gdy MG coś zmienił.
   */
  refreshSceneSelectOutline(kind: SceneObjectKind): void {
    if (this.sceneSelected?.kind !== kind && this.sceneHovered?.kind !== kind) return;
    this.drawSceneSelectOutline();
  }

  /** Promień trafienia w uchwyt w pikselach **sceny** — stały na ekranie. */
  handleTolerance(): number {
    return SCENE_HANDLE_SIZE_PX * this.map.overlayScale();
  }

  /**
   * Czy ten `pointerdown` złapał uchwyt zaznaczonego obiektu?
   *
   * Uchwyty należą do warstwy, tak samo jak zaznaczenie (27k): narzędzie
   * świateł nie przesunie osłony, choćby leżała pod kursorem. Trwający łańcuch
   * ścian wygrywa z uchwytami — raz zaczętego obrysu pokoju nie przerywa się
   * przesunięciem sąsiedniego muru.
   */
  grabSceneHandle(point: ScenePoint): boolean {
    const ref = this.sceneSelected;
    if (!ref || this.map.sketch.wallPoints) return false;
    if (this.map.tools.armedLayerKind() !== ref.kind) return false;
    const found = this.sceneShapeOf(ref);
    if (!found) return false;
    const handle = pickSceneHandle(found.shape, point, this.handleTolerance());
    if (!handle) return false;
    if (found.moveOnly && handle !== 'move') return false;
    this.sceneDrag = {
      ref,
      handle,
      origin: point,
      base: found.shape,
      current: found.shape,
      moveOnly: found.moveOnly,
    };
    this.map.pausePan();
    return true;
  }

  /**
   * Dokąd trafi przeciągany punkt. Przyciąganie do kratki jest domyślne,
   * `Ctrl` je wyłącza na czas gestu (rozstrzygnięcie MG z 24.08) — a końcówka
   * ściany łapie **końcówki innych ścian** przed kratką, dokładnie tak jak
   * przy rysowaniu, bo szczelina między dwoma murami jest dziurą, przez którą
   * leje się światło.
   */
  private snapForDrag(ref: SceneObjectRef, precise: boolean): (point: ScenePoint) => ScenePoint {
    const scene = this.map.scene;
    const grid = scene
      ? { sizePx: scene.grid.sizePx, offsetX: scene.grid.offsetX, offsetY: scene.grid.offsetY }
      : null;
    if (ref.kind === 'wall') {
      const others = this.map.wallLayer.walls.filter((wall) => wall.id !== ref.id);
      // Przełącznik „przyciągaj do kratki" z paska nadal obowiązuje — tak jak
      // przy rysowaniu, gdzie jego opis obiecuje „końce ścian nadal łapią".
      const useGrid = this.map.tools.wall.snapGrid && !precise;
      return (point) =>
        snapWallPoint(point, others, {
          gridSizePx: useGrid ? (grid?.sizePx ?? null) : null,
          gridOffsetX: grid?.offsetX,
          gridOffsetY: grid?.offsetY,
        });
    }
    if (precise) return (point) => ({ x: Math.round(point.x), y: Math.round(point.y) });
    return (point) => snapScenePoint(point, grid);
  }

  /** Uchwyt jedzie za kursorem; obiekt stoi, dopóki nie puścimy przycisku. */
  moveSceneHandle(point: ScenePoint, precise: boolean): void {
    const drag = this.sceneDrag;
    if (!drag) return;
    drag.current = dragSceneShape(drag.base, drag.handle, point, {
      origin: drag.origin,
      snap: this.snapForDrag(drag.ref, precise),
    });
    this.drawSceneSelectOutline();
  }

  /**
   * Koniec gestu. Ruch idzie do wywołującego; **gest bez ruchu wraca jako
   * zwykłe kliknięcie** i to jest tu najważniejsze zdanie.
   *
   * Uchwyt „przesuń" pokrywa cały zaznaczony obiekt, więc drugie kliknięcie
   * dwukliku ląduje na nim, a nie na warstwie. Bez tego przejścia karta nie
   * otwierałaby się nigdy na obiekcie, który jest już zaznaczony — czyli
   * dokładnie na tym, w który MG właśnie kliknął (znalezione przy oględzinach
   * 24.08).
   */
  releaseSceneHandle(): void {
    const drag = this.sceneDrag;
    if (!drag) return;
    this.sceneDrag = null;
    this.map.resumePan();
    this.drawSceneSelectOutline();
    this.map.tools.applyMapCursor();
    if (JSON.stringify(drag.base) === JSON.stringify(drag.current)) {
      this.takeScenePick(drag.ref);
      return;
    }
    this.map.events.onSceneTransform?.(drag.ref, drag.current);
    this.map.pointer.layerPickSpent = true;
  }

  /** Rysuje obrys jednego obiektu — kształt zależy od tego, czym obiekt jest. */
  private strokeSceneObject(
    g: Graphics,
    ref: SceneObjectRef,
    color: number,
    width: number,
    alpha: number,
    pad: number,
  ): void {
    const stroke = { color, width, alpha };
    switch (ref.kind) {
      case 'wall': {
        const wall = this.map.wallLayer.walls.find((entry) => entry.id === ref.id);
        if (!wall) return;
        g.moveTo(wall.x1, wall.y1)
          .lineTo(wall.x2, wall.y2)
          .stroke({ ...stroke, width: width * 2 });
        // Kropki na końcach: bez nich zaznaczona ściana jest tylko grubszą
        // kreską i nie widać, gdzie się kończy w łańcuchu sąsiadów.
        for (const end of [
          { x: wall.x1, y: wall.y1 },
          { x: wall.x2, y: wall.y2 },
        ]) {
          g.circle(end.x, end.y, pad * 0.7).fill({ color, alpha });
        }
        return;
      }
      case 'cover': {
        const cover = this.map.coverLayer.covers.find((entry) => entry.id === ref.id);
        if (!cover) return;
        g.rect(cover.x - pad, cover.y - pad, cover.width + pad * 2, cover.height + pad * 2).stroke(
          stroke,
        );
        return;
      }
      case 'zone': {
        const zone = this.map.zoneLayer.zones.find((entry) => entry.id === ref.id);
        if (!zone) return;
        g.rect(zone.x - pad, zone.y - pad, zone.width + pad * 2, zone.height + pad * 2).stroke(
          stroke,
        );
        return;
      }
      case 'light': {
        const light = this.map.lightMarkerLayer.lights.find((entry) => entry.id === ref.id);
        if (!light) return;
        g.circle(light.x, light.y, pad * 2.2).stroke(stroke);
        return;
      }
      case 'netpoint': {
        const point = this.map.netPointLayer.points.find((entry) => entry.id === ref.id);
        if (!point) return;
        g.circle(point.x, point.y, pad * 2.2).stroke(stroke);
        return;
      }
      case 'note': {
        const note = this.map.noteLayer.notes.find((entry) => entry.id === ref.id);
        if (!note) return;
        // Pinezka ma kotwicę u dołu (`anchor.set(0.5, 1)`), więc kółko wokół
        // punktu minęłoby się z glifem o całą jego wysokość.
        g.circle(note.x, note.y - pad * 1.4, pad * 2.2).stroke(stroke);
        return;
      }
      case 'drawing': {
        const drawing = this.map.drawingLayer.drawings.find((entry) => entry.id === ref.id);
        if (!drawing) return;
        const box = drawingBounds(drawing.shape);
        g.rect(box.x - pad, box.y - pad, box.width + pad * 2, box.height + pad * 2).stroke(stroke);
        return;
      }
    }
  }
}
