import type { Viewport } from 'pixi-viewport';
import type { ScenePoint, SceneView } from '@vtt/shared';
import {
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
  PLAYER_VIEW_SQUARES_AROUND,
  playerMinZoom,
  startCamera,
} from './camera.js';
import type { MapBoard } from './map-board.js';

/** Extra pannable margin around the scene, as a fraction of its size. */
const PAN_MARGIN = 0.5;
/** Zbliżenia i kadr startowy mieszkają w `camera.ts` — tu tylko z nich korzystamy. */
export const MIN_ZOOM = MAP_MIN_ZOOM;
export const MAX_ZOOM = MAP_MAX_ZOOM;
/** Przejazd kamery na figurę w turze NPC-a i z portretu pasa (etap 50b). */
const FRAME_TOKEN_MS = 350;

/** Lewy górny róg elementu na stronie, w pikselach CSS. */
function cornerOf(element: HTMLElement): { left: number; top: number } {
  const rect = element.getBoundingClientRect();
  return { left: rect.left, top: rect.top };
}

/** Kamera mapy: granice, kadry i jazda za autem. */
export class MapCamera {
  /** Szerokość mapy zasłonięta oknem z prawej (`frameScene`), w pikselach ekranu. */
  private frameInsetPx = 0;
  /**
   * Część mapy zasłonięta oknem Sieci (70f pkt 1, 14.11), w pikselach ekranu —
   * granica kamery z tej strony rośnie o tyle, żeby kadr urządzenia przy
   * krawędzi sceny wyjechał spod okna. W odróżnieniu od `frameInsetPx` nie
   * rusza `worldWidth`: mała scena ma zostać na środku, jak stała.
   */
  private sideInsetPx = { left: 0, right: 0 };
  /** Czy kamera jest zamknięta w granicach mapy (gracz) — patrz `setCameraLocked`. */
  private cameraLocked = false;
  /**
   * Pilnuje, żeby płótno miało rozmiar swojego gospodarza (zlecenie MG, 12.09).
   *
   * `resizeTo` Pixi słucha **wyłącznie** `window.resize` — nie obserwuje
   * elementu, choć się nim mierzy. Mapa siedzi między dwoma paskami, które
   * zmieniają szerokość bez ruszania oknem (lewy HUD się zwija, prawy panel ma
   * uchwyt), więc po każdym takim ruchu płótno zostawało w starym rozmiarze,
   * a w odsłoniętym pasie świeciła kratka z CSS-a `.map-area`.
   */
  hostResize: ResizeObserver | null = null;
  /** Gospodarz płótna i jego lewy górny róg na stronie — do trzymania kadru (#70). */
  private host: HTMLElement | null = null;
  private hostCorner: { left: number; top: number } | null = null;

  /** Auto, za którym jedzie kamera gracza (65c; od 72d2 płynnie) i jego ostatni widoczny środek. */
  private followedVehicle: { id: string; at: ScenePoint | null } | null = null;

  constructor(private readonly map: MapBoard) {}

  /** Obserwator trzyma gospodarza, a ten trzyma płótno — rozłączany przed `app.destroy`. */
  destroy(): void {
    this.hostResize?.disconnect();
    this.hostResize = null;
  }

  /**
   * Płótno nadąża za gospodarzem, nie tylko za oknem (zlecenie MG, 12.09).
   *
   * Pixi mierzy się elementem (`resizeTo: host`), ale przelicza rozmiar
   * **wyłącznie** na `window.resize` — a mapa stoi w rzędzie z dwoma paskami,
   * które zmieniają szerokość, nie ruszając oknem: lewy HUD zwija się do
   * 2,6 rem, prawy panel ma uchwyt i pamięta szerokość między sesjami. Po
   * każdym takim ruchu płótno zostawało w starym rozmiarze i w odsłoniętym
   * pasie świeciła kratka rysowana przez CSS pod płótnem — czyli dokładnie ta
   * „czysta siatka", której gracz ma nie oglądać.
   *
   * `queueResize`, a nie `resize`: przeliczenie idzie na następną klatkę.
   * Renderowanie wprost z wywołania obserwatora to przepis na „ResizeObserver
   * loop completed with undelivered notifications" i na pełne przeliczenie
   * układu na każdy piksel przeciągania uchwytu.
   *
   * Kamera zostaje tam, gdzie była (decyzja MG, 12.09) — dochodzi sam pas
   * mapy. Jedyne, co się samo poprawia, to dolna granica zbliżenia u gracza,
   * bo `coverZoom` zależy od kształtu płótna; robi to `applyCameraBounds`
   * w obsłudze `resize` wyżej.
   */
  watchHostSize(host: HTMLElement): void {
    this.host = host;
    this.hostCorner = cornerOf(host);
    if (typeof ResizeObserver === 'undefined') return;
    this.hostResize = new ResizeObserver(() => {
      if (this.map.destroyed) return;
      this.map.app.queueResize();
    });
    this.hostResize.observe(host);
  }

  /**
   * Mapa nie podskakuje, gdy jej krawędź się przesuwa (#70, T8b).
   *
   * Pas inicjatywy wjeżdża nad mapę i spycha jej górną krawędź w dół; lewy panel
   * zwija się i odsłania pas z boku. `pixi-viewport` trzyma po zmianie rozmiaru
   * lewy górny róg świata, więc cały obraz jechał razem z krawędzią — żeton
   * gracza przy dolnej krawędzi wypadał za nią z podpisem. Tu świat zostaje
   * w tym samym miejscu **na stronie**: nowa krawędź tylko zasłania albo
   * odsłania pas mapy. To jest dosłownie decyzja MG z 12.09 („kamera zostaje,
   * dochodzi sam pas mapy”), której stary kod dotrzymywał tylko przy prawej
   * i dolnej krawędzi.
   */
  holdViewOnPage(viewport: Viewport): void {
    const host = this.host;
    if (!host) return;
    const corner = cornerOf(host);
    const before = this.hostCorner;
    this.hostCorner = corner;
    if (!before) return;
    const dx = corner.left - before.left;
    const dy = corner.top - before.top;
    if (dx === 0 && dy === 0) return;
    const scale = viewport.scale.x || 1;
    viewport.moveCorner(viewport.left + dx / scale, viewport.top + dy / scale);
    this.map.refreshOverlays();
  }

  /**
   * Przesuwa widok na ten punkt — ping MG w wariancie „przyciągnij widok".
   *
   * Bez animacji i bez zmiany zoomu: to jest gest „popatrz tutaj", a nie
   * podróż. Kto oglądał inny róg mapy, ma zobaczyć wskazane miejsce w tej samej
   * skali, w której pracował.
   */
  pullViewTo(x: number, y: number): void {
    if (this.map.destroyed) return;
    this.map.viewport?.moveCenter(x, y);
    this.map.refreshOverlays();
  }

  /**
   * Kadr na figurze — tura NPC-a i portret z pasa inicjatywy u MG (etap 50b).
   *
   * Zawsze środek, także gdy figura już jest w widoku (decyzja MG z 10.10,
   * wzór Foundry), krótkim przejazdem zamiast skoku, żeby było widać, skąd
   * kamera przyszła. Zoom zostaje. Ręka na mapie przerywa przejazd.
   */
  frameToken(tokenId: string): void {
    const node = this.map.tokenNodes.get(tokenId);
    const scene = this.map.scene;
    if (!node || node.destroyed || !scene) return;
    const half = (node.token.size * scene.grid.sizePx) / 2;
    this.framePoint(node.x + half, node.y + half);
  }

  /**
   * Kadr na punkcie sceny — tym samym przejazdem co `frameToken`. Urządzenie
   * przejęte w Sieci (20.10) bywa figurą, której gracz na mapie nie ma, więc
   * okno Sieci podaje punkt, a nie figurę. `screenOffset` (px ekranu) stawia
   * punkt obok środka — tam, gdzie mapy nie zasłania okno.
   */
  framePoint(
    x: number,
    y: number,
    screenOffset?: { x: number; y: number },
    sideInsets?: { left: number; right: number },
  ): void {
    const viewport = this.map.viewport;
    if (this.map.destroyed || !viewport) return;
    if (sideInsets) this.setSideInsets(sideInsets);
    const scale = viewport.scale.x || 1;
    viewport.animate({
      position: {
        x: x - (screenOffset?.x ?? 0) / scale,
        y: y - (screenOffset?.y ?? 0) / scale,
      },
      time: FRAME_TOKEN_MS,
      ease: 'easeInOutSine',
      removeOnInterrupt: true,
    });
  }

  /**
   * Zasłonięte brzegi mapy (okno Sieci, 70f pkt 1): o tyle granica kamery
   * wychodzi poza scenę z każdej strony. Zera oddają zwykłą granicę.
   */
  setSideInsets(insets: { left: number; right: number }): void {
    const left = Math.max(0, insets.left);
    const right = Math.max(0, insets.right);
    if (left === this.sideInsetPx.left && right === this.sideInsetPx.right) return;
    this.sideInsetPx = { left, right };
    this.applyCameraBounds();
  }

  /** Środek widoku w punktach sceny — `map-frame.ts` po nim poznaje rękę na mapie. */
  viewCentre(): { x: number; y: number } | null {
    const viewport = this.map.viewport;
    if (this.map.destroyed || !viewport) return null;
    const { x, y } = viewport.center;
    return { x, y };
  }

  /**
   * Zamyka kamerę w granicach mapy albo ją wypuszcza (decyzja MG, 11.09).
   *
   * Zamknięta jest u **gracza**: ani przeciągnięciem, ani oddaleniem nie wyjdzie
   * poza obraz — ekran zawsze leży w całości wewnątrz mapy. MG zostaje
   * z marginesem, bo ścianę albo osłonę na samej krawędzi rysuje się, mając
   * dokąd wyjechać.
   */
  setCameraLocked(locked: boolean): void {
    if (this.cameraLocked === locked) return;
    this.cameraLocked = locked;
    this.applyCameraBounds();
  }

  /**
   * Przykłada granice przesuwania i oddalania do bieżącej sceny.
   *
   * Wołane przy każdej zmianie sceny **i przy zmianie rozmiaru okna**: dolna
   * granica zbliżenia to `coverZoom`, a ta zależy od kształtu płótna — bez tego
   * rozciągnięte okno odsłania czerń przy niezmienionym zoomie.
   *
   * Uwaga na `clampZoom`: wtyczka pixi-viewport czyta **albo** `minWidth`/
   * `maxWidth`, **albo** `minScale`/`maxScale` (pierwsza para wygrywa i drugiej
   * już nie patrzy), więc granica „nie oddalaj się poniżej pokrycia" musi być
   * policzona tutaj i podana jako skala.
   */
  applyCameraBounds(): void {
    const viewport = this.map.viewport;
    const scene = this.map.scene;
    if (!viewport || !scene || this.map.destroyed) return;
    const margin = this.cameraLocked ? 0 : PAN_MARGIN;
    // Okno kreatora pościgu przy prawej krawędzi (03.11) poszerza świat w prawo.
    // `underflow` centruje według `worldWidth`, nie według granic `clamp`, więc
    // rośnie jedno i drugie — scena mniejsza od ekranu staje na lewo od okna.
    const inset = this.frameInsetPx / Math.max(1e-3, viewport.scale.x);
    viewport.worldWidth = scene.width + inset;
    const scale = Math.max(1e-3, viewport.scale.x);
    viewport.clamp({
      left: -scene.width * margin - this.sideInsetPx.left / scale,
      top: -scene.height * margin,
      right: scene.width * (1 + margin) + inset + this.sideInsetPx.right / scale,
      bottom: scene.height * (1 + margin),
      underflow: 'center',
    });
    // Gracz: ani poza mapę, ani dalej niż dwa kadry startowe (11.10.2026).
    const floor = this.cameraLocked
      ? playerMinZoom(scene, { width: viewport.screenWidth, height: viewport.screenHeight })
      : MIN_ZOOM;
    viewport.clampZoom({ minScale: Math.min(floor, MAX_ZOOM), maxScale: MAX_ZOOM });
  }

  /**
   * Kadr startowy gracza: przybliżenie na `PLAYER_VIEW_SQUARES_AROUND` kratek wokół punktu.
   *
   * Osobne od `fitScene`, bo mówi co innego — `fitScene` odpowiada „gdzie jest
   * ta mapa", a to „gdzie jesteś ty". Wołane raz na wejście na scenę; dalej
   * widok należy do gracza.
   */
  frameAround(point: ScenePoint, squaresAround = PLAYER_VIEW_SQUARES_AROUND): void {
    const viewport = this.map.viewport;
    const scene = this.map.scene;
    if (!viewport || !scene || this.map.destroyed) return;
    // Płótno bez rozmiaru to układ strony, który jeszcze nie usiadł — kadr
    // policzony z zera nie miałby z czego wyjść.
    if (viewport.screenWidth <= 0 || viewport.screenHeight <= 0) return;
    const shot = startCamera(
      scene,
      { width: viewport.screenWidth, height: viewport.screenHeight },
      point,
      squaresAround,
    );
    viewport.setZoom(shot.zoom, true);
    viewport.moveCenter(shot.x, shot.y);
    this.map.refreshOverlays();
  }

  /**
   * Czy punkt sceny stoi w widoku z zapasem od krawędzi (#70) — piątą częścią
   * kadru z każdej strony, żeby figura z podpisem nie siedziała na krawędzi.
   */
  showsWell(point: ScenePoint): boolean {
    const viewport = this.map.viewport;
    if (!viewport || this.map.destroyed) return false;
    const marginX = viewport.worldScreenWidth * 0.2;
    const marginY = viewport.worldScreenHeight * 0.2;
    return (
      point.x >= viewport.left + marginX &&
      point.x <= viewport.right - marginX &&
      point.y >= viewport.top + marginY &&
      point.y <= viewport.bottom - marginY
    );
  }

  /**
   * Kamera gracza jedzie za autem, w którym siedzi jego figura (65c): o tyle,
   * o ile przesunęło się auto na ekranie, więc stoi ono w tym samym miejscu.
   * `null` — kamera stoi (MG, pieszy).
   */
  setFollowedVehicle(id: string | null): void {
    if (this.followedVehicle?.id === id) return;
    this.followedVehicle = id ? { id, at: this.map.chase.shownVehicleCentre(id) } : null;
  }

  /** Przesuwa kamerę za śledzonym autem o jego ruch na ekranie od ostatniej klatki. */
  followCamera(): void {
    const followed = this.followedVehicle;
    const viewport = this.map.viewport;
    if (!followed || !viewport) return;
    const at = this.map.chase.shownVehicleCentre(followed.id);
    const was = followed.at;
    followed.at = at;
    // Ciągnięcia nie śledzimy — kamera uciekałaby spod kursora.
    if (!at || !was || this.map.chase.isDragging(followed.id)) return;
    const dx = at.x - was.x;
    const dy = at.y - was.y;
    if (dx === 0 && dy === 0) return;
    const { x, y } = viewport.center;
    viewport.moveCenter(x + dx, y + dy);
  }

  /**
   * Cała scena w kadrze, w części mapy, której nie zasłania okno stojące przy
   * prawej krawędzi (kreator pościgu, 03.11): po wyborze drogi MG widzi ją
   * całą obok okna, a nie pod nim. Granica kamery z prawej rośnie o szerokość
   * okna, więc `underflow: 'center'` sam stawia scenę na lewo od niego;
   * `frameScene(0, false)` po zamknięciu okna oddaje zwykłą granicę.
   */
  frameScene(rightInset = 0, refit = true): void {
    const viewport = this.map.viewport;
    const scene = this.map.scene;
    if (!viewport || !scene || this.map.destroyed) return;
    this.frameInsetPx = Math.max(0, rightInset);
    if (refit) {
      const margin = 24;
      const width = Math.max(200, viewport.screenWidth - this.frameInsetPx) - margin * 2;
      const height = viewport.screenHeight - margin * 2;
      const scale = Math.min(width / scene.width, height / scene.height);
      viewport.setZoom(Math.min(Math.max(scale, MIN_ZOOM), 1), true);
    }
    this.applyCameraBounds();
    if (refit) {
      const shift = this.frameInsetPx / 2 / viewport.scale.x;
      viewport.moveCenter(scene.width / 2 + shift, scene.height / 2);
    }
    this.map.refreshOverlays();
  }

  fitScene(scene: SceneView): void {
    const viewport = this.map.viewport;
    if (!viewport) return;
    const scale = Math.min(
      viewport.screenWidth / scene.width,
      viewport.screenHeight / scene.height,
    );
    viewport.setZoom(Math.min(Math.max(scale, MIN_ZOOM), 1), true);
    viewport.moveCenter(scene.width / 2, scene.height / 2);
  }
}
