/**
 * Scena pościgu (etap 65b) — rdzeń VTT, bez liczb CP RED.
 *
 * Model ruchu to „bieżnia” (decyzja MG 1 z 30.10, wzór: Tile Scroll w Foundry):
 * tło sceny przewija się w kółko pod autami, a auta stoją w kadrze i przesuwają
 * się tylko względem siebie. Odległości między autami są prawdziwymi
 * odległościami na mapie, więc zasięg, linia strzału i PT działają jak na
 * każdej scenie. Przewijanie tła to dekoracja klienta — serwer niesie tylko
 * tempo i przełącznik „droga jedzie”.
 *
 * Figury w fotelach mają prawdziwe `x`, `y`: serwer przelicza je przy każdym
 * ruchu auta (`vehicleSeatCentre`), więc reszta kodu o pojazdach nie wie.
 */
import type { ScenePoint } from './measure.js';
import type { VehicleLayoutId } from './vehicles.js';
import { VEHICLE_LAYOUTS } from './vehicles.js';
import type { ChaseObstacleView } from './chase-obstacles.js';
import type { ChasePlanEntry } from './chase-plan.js';
import type { ChaseIntent } from './chase-drive.js';
import type { RollBreakdownEntry } from './dice.js';

export const SCENE_KINDS = ['map', 'chase'] as const;
/** `map` — zwykła mapa, `chase` — scena pościgu z bieżnią i autami. */
export type SceneKind = (typeof SCENE_KINDS)[number];

export function isSceneKind(value: unknown): value is SceneKind {
  return value === 'map' || value === 'chase';
}

export const CHASE_DIRECTIONS = ['right', 'left', 'up', 'down'] as const;
/** Kierunek jazdy aut na scenie pościgu — droga przewija się w przeciwną stronę. */
export type ChaseDirection = (typeof CHASE_DIRECTIONS)[number];

export function isChaseDirection(value: unknown): value is ChaseDirection {
  return (CHASE_DIRECTIONS as readonly unknown[]).includes(value);
}

export const CHASE_DIRECTION_LABELS: Record<ChaseDirection, string> = {
  right: 'w prawo',
  left: 'w lewo',
  up: 'w górę',
  down: 'w dół',
};

/** Najmniej i najwięcej pasów jezdni (pole „Liczba pasów” MG, etap 72). */
export const CHASE_LANES_MIN = 1;
export const CHASE_LANES_MAX = 8;

/** Liczba pasów przycięta do granic pola MG. */
export function clampChaseLanes(lanes: number): number {
  if (!Number.isFinite(lanes)) return CHASE_LANES_MIN;
  return Math.min(CHASE_LANES_MAX, Math.max(CHASE_LANES_MIN, Math.round(lanes)));
}

export const CHASE_ROLES = ['pursue', 'flee'] as const;
/** Drużyna goni (cel widać z przodu) albo ucieka (pogoń widać z tyłu) — etap 72. */
export type ChaseRole = (typeof CHASE_ROLES)[number];

export function isChaseRole(value: unknown): value is ChaseRole {
  return (CHASE_ROLES as readonly unknown[]).includes(value);
}

export const CHASE_TEMPO_DEFAULT = 40;
export const CHASE_TEMPO_MIN = 0;
export const CHASE_TEMPO_MAX = 200;
/** Najwięcej kratek pasa jezdni — granica sceny i tak przycina wcześniej. */
export const CHASE_ROAD_MAX_SQ = 1000;
/**
 * Długość rundy, w której tempo przelicza się na prędkość bieżni. Rdzeń nie
 * importuje systemu, a prędkość tła to wyłącznie dekoracja — 3 s to runda
 * CP RED, której i tak używa stół.
 */
export const CHASE_ROUND_SECONDS = 3;

/**
 * Krok, co który serwer przesuwa zatrzymane auta poza walką w tył z drogą
 * (24.11.2026, `realtime/chase-coast.ts`); klient prowadzi taki krok liniowo
 * przez ten sam czas, żeby auto jechało razem z asfaltem.
 */
export const CHASE_COAST_TICK_MS = 1000;
/** Ile kratek przenikania na szwie zapętlonego tła (`buildSeamlessStrip` u klienta). */
export const CHASE_SEAM_SQUARES = 3;

/** Ustawienia pościgu sceny — jadą do wszystkich, bo to ich bieżnia. */
export interface ChaseSettings {
  direction: ChaseDirection;
  /**
   * Prędkość startowa (Ruch; do etapu 72 „Tempo”): przy starcie walki auto
   * z kierowcą i pracującym silnikiem dostaje `min(Ruch, prędkość startowa)`.
   * Poza walką od niej przewija się bieżnia (`chaseFrameTempo`).
   */
  tempo: number;
  /** Droga jedzie (bieżnia się przewija) albo stoi. */
  running: boolean;
  /**
   * Pas jezdni w poprzek kierunku jazdy, w kratkach od krawędzi sceny
   * (`from` włącznie, `to` bez). Null — cała szerokość sceny.
   */
  road: { from: number; to: number } | null;
  /**
   * Liczba pasów jezdni (etap 72) — wpisana przez MG albo z drogi
   * (`chaseDefaultLanes`). Serwer zawsze podaje liczbę już ustaloną.
   */
  lanes: number;
  /**
   * Liczba pasów idzie z drogi (etap 72f1): wbudowana niesie namalowaną,
   * własna mapa — szerokość jezdni / 4 kratki. `false` — MG wpisał ją sam.
   * Szkic w kreatorze liczy pasy na żywo z tej flagi (`chaseEffectiveLanes`).
   */
  lanesFromRoad: boolean;
  /** Drużyna goni albo ucieka — gdzie w kadrze stoi auto kadru (etap 72). */
  role: ChaseRole;
  /** Auto kadru wskazane przez MG; `null` — reguła domyślna (`chaseAnchorVehicle`). */
  anchorId: string | null;
  /**
   * Prędkość pościgu tej rundy w punktach Ruchu (auto kadru z początku rundy)
   * — z nią przewija się bieżnia w walce; `null` poza walką.
   */
  pursuitSpeed: number | null;
  /**
   * Suma sztywnych przesunięć kadru w kratkach wzdłuż jazdy (etap 72). Klient
   * przesuwa o różnicę teksturę drogi, więc przesunięcie wygląda jak kamera.
   */
  shiftSq: number;
  /**
   * Wyścig tej rundy, gdy czeka na kubki kierowców-graczy (etap 72c) — runda
   * stoi bez tury, a pas inicjatywy pisze „Wyścig — czekam na: …”. `null`
   * poza walką, bez Wyścigu i po jego rozstrzygnięciu.
   */
  race: ChaseRaceWaitView | null;
  /** Autopilot aut NPC-ów działa na tej scenie (etap 72e) — hamulec MG. */
  autopilot: boolean;
}

/** Wyścig czekający na kubki (etap 72c) — tyle, ile pas inicjatywy musi wiedzieć. */
export interface ChaseRaceWaitView {
  round: number;
  /** Karta czatu „Wyścig — runda N”. */
  messageId: number;
  /** Kierowcy, na których kubek runda czeka — imiona postaci, nigdy kont. */
  waitingFor: string[];
}

/**
 * Jeden kierowca na karcie „Wyścig — runda N” (etap 72c). Karta jest jawna:
 * zryw i tak widać na mapie, a gracz ma wiedzieć, z kim przegrał.
 */
export interface ChaseRaceRow {
  vehicleId: string;
  vehicleName: string;
  /** Imię kierowcy dla stołu (`tokenTableName`); `''` — figura ukryta. */
  driverName: string;
  /** Właściciel karty kierowcy — rzuca kubkiem na wezwanie; `null` — rzuca serwer. */
  ownerId: string | null;
  /** Wezwanie na kubek gracza (`check`). */
  callMessageId?: number;
  /** Słaby kierowca z pełną kartą — jego rzut jest też Testem zwykłej jazdy (PT 10). */
  weak: boolean;
  /** Wynik; brak — rzut jeszcze nie padł. */
  total?: number;
  /** Kto rzucił: gracz kubkiem, MG za gracza, serwer za NPC-a. */
  by?: 'player' | 'gm' | 'npc';
  /** Kości (1k10 z ewentualnym dorzutem) i to, co do nich doszło — do podpowiedzi. */
  dice?: number[];
  breakdown?: RollBreakdownEntry[];
  /** MG pominął rzut (gracz odszedł od stołu) — bez zrywu, bez utraty kontroli. */
  skipped?: boolean;
  /**
   * „Mistrz prostej” z poprzedniej rundy (21.11): kierowca nie rzuca, zryw 0,
   * kontroli nie traci. Wiersz stoi na karcie tylko dla stołu.
   */
  straight?: boolean;
  /** Po rozstrzygnięciu: zryw w kratkach i utrata kontroli słabego kierowcy. */
  bonus?: number;
  lostControl?: boolean;
}

export const CHASE_RACE_STATUSES = ['waiting', 'done', 'cancelled'] as const;
export type ChaseRaceStatus = (typeof CHASE_RACE_STATUSES)[number];

/** Karta czatu `chaserace` — Wyścig jednej rundy (etap 72c). */
export interface ChaseRaceLogEntry {
  sceneId: string;
  round: number;
  /**
   * Jedno auto z kierowcą w kadrze: Wyścigu nie ma, a rzut słabego kierowcy
   * jest samym Testem zwykłej jazdy, bez zrywu (decyzja MG z 19.11).
   */
  solo: boolean;
  /** `cancelled` — walka skończyła się, zanim wszyscy rzucili. */
  status: ChaseRaceStatus;
  rows: ChaseRaceRow[];
}

/** Kierowcy, na których kubek Wyścig jeszcze czeka. */
export function chaseRacePending(entry: Pick<ChaseRaceLogEntry, 'rows'>): ChaseRaceRow[] {
  return entry.rows.filter(
    (row) => row.total === undefined && row.skipped !== true && row.straight !== true,
  );
}

/**
 * Ustawienia pościgu sceny, która nigdy ich nie zmieniała. Domyślnie auta jadą
 * w lewo (decyzja MG z 04.11).
 */
export const DEFAULT_CHASE_SETTINGS: ChaseSettings = {
  direction: 'left',
  tempo: CHASE_TEMPO_DEFAULT,
  running: true,
  road: null,
  lanes: 1,
  lanesFromRoad: true,
  role: 'pursue',
  anchorId: null,
  pursuitSpeed: null,
  shiftSq: 0,
  race: null,
  autopilot: true,
};

/**
 * Kierunek jazdy z proporcji tła: szersze niż wyższe — w lewo (decyzja MG
 * z 04.11; do 03.11 w prawo), inaczej w górę.
 */
export function defaultChaseDirection(width: number, height: number): ChaseDirection {
  return width >= height ? 'left' : 'up';
}

/** Kierunek jazdy w stopniach zgodnie z ruchem wskazówek od „w górę” (jak `Token.facing`). */
export function chaseHeadingDeg(direction: ChaseDirection): number {
  switch (direction) {
    case 'up':
      return 0;
    case 'right':
      return 90;
    case 'down':
      return 180;
    case 'left':
      return 270;
  }
}

/** Czy jazda idzie w poziomie — pas jezdni to wtedy wiersze kratek, nie kolumny. */
export function chaseIsHorizontal(direction: ChaseDirection): boolean {
  return direction === 'right' || direction === 'left';
}

/**
 * Ile punktów Ruchu to jedna kratka drogi na rundę — jedna miara pościgu:
 * przewijanie tła, dryf przeszkód, toczenie się stojących aut i jazda aut
 * (`CPRED_MOVE_PER_SQUARE` to ta sama liczba). Do 26.11.2026 było 4; MG
 * podwoił tempo, bo kolczatka za długo jechała przez kadr.
 */
export const CHASE_MOVE_PER_SQUARE = 2;

/**
 * Prędkość przewijania tła w pikselach sceny na sekundę: tempo / `CHASE_MOVE_PER_SQUARE`
 * kratek na rundę (decyzja MG 12 — ta sama miara, co budżet auta w turze).
 */
export function chaseScrollSpeed(tempo: number, gridSizePx: number): number {
  return ((Math.max(0, tempo) / CHASE_MOVE_PER_SQUARE) * gridSizePx) / CHASE_ROUND_SECONDS;
}

/** Auto w rachunku ramy: gdzie stoi, czy wiezie drużynę, jak szybko jedzie i kto prowadzi. */
export interface ChaseFrameVehicle {
  status: SceneVehicleStatus;
  party: boolean;
  speed: number;
  control: ChaseControl;
}

/**
 * Prędkość ramy pościgu — z nią przewija się bieżnia i od niej liczy się dryf
 * (decyzja MG z 05.11.2026: „przewijana pod autem droga to jednoznaczna cecha
 * poruszania się auta”). Kadr jedzie z autem drużyny: dopóki któreś auto
 * drużyny w kadrze ma kierowcę i jedzie, rama ma tempo sceny; gdy wszystkie
 * stoją albo toczą się bez kierowcy — tyle, ile najszybsze z nich (najwyżej
 * tempo), więc stojące auto drużyny zatrzymuje drogę, a jadące auta odpływają
 * do przodu. Bez auta drużyny w kadrze rama stoi (24.11.2026, MG: kadr trzyma
 * się drużyny — piesi na jezdni nie jadą). Zatrzymane auto, póki rama jedzie,
 * zostaje w tyle z asfaltem (serwer, `realtime/chase-coast.ts`).
 */
export function chaseFrameTempo(tempo: number, vehicles: readonly ChaseFrameVehicle[]): number {
  const limit = Math.max(0, tempo);
  const party = vehicles.filter(
    (vehicle) => vehicle.party && (vehicle.status === 'racing' || vehicle.status === 'wrecked'),
  );
  // Bez auta drużyny w kadrze (wszyscy wysiedli albo jeszcze nie wsiedli) droga
  // stoi — kadr trzyma się drużyny (24.11.2026, decyzja MG).
  if (party.length === 0) return 0;
  if (party.some((vehicle) => vehicle.control !== 'none' && vehicle.speed > 0)) return limit;
  return Math.min(limit, Math.max(0, ...party.map((vehicle) => vehicle.speed)));
}

/** Bryła auta, z której liczy się miejsce na mapie — pola z `Vehicle`. */
export interface ChaseBody {
  widthSq: number;
  lengthSq: number;
  layout: VehicleLayoutId;
}

/** Połowy wymiarów bryły w osiach sceny (po obrocie do kierunku jazdy). */
export function chaseBodyHalfExtents(
  body: Pick<ChaseBody, 'widthSq' | 'lengthSq'>,
  direction: ChaseDirection,
  gridSizePx: number,
): { hx: number; hy: number } {
  const across = (body.widthSq * gridSizePx) / 2;
  const along = (body.lengthSq * gridSizePx) / 2;
  return chaseIsHorizontal(direction) ? { hx: along, hy: across } : { hx: across, hy: along };
}

/**
 * Środek fotela w pikselach sceny. Układ foteli jest rysowany przodem do góry
 * (`x` w poprzek od lewej burty, `y` wzdłuż od przodu), więc punkt obraca się
 * o kierunek jazdy wokół środka bryły — przy jeździe w prawo lewa burta
 * (kierowca) jest u góry.
 */
export function vehicleSeatCentre(
  centre: ScenePoint,
  body: ChaseBody,
  seat: number,
  direction: ChaseDirection,
  gridSizePx: number,
): ScenePoint | null {
  const point = VEHICLE_LAYOUTS[body.layout][seat];
  if (!point) return null;
  const lx = (point.x - 0.5) * body.widthSq * gridSizePx;
  const ly = (point.y - 0.5) * body.lengthSq * gridSizePx;
  const rad = (chaseHeadingDeg(direction) * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  return { x: centre.x + lx * cos - ly * sin, y: centre.y + lx * sin + ly * cos };
}

/** Lewy górny róg figury o boku `size` kratek siedzącej w fotelu o tym środku. */
export function seatedTokenPosition(
  seatCentre: ScenePoint,
  size: number,
  gridSizePx: number,
): ScenePoint {
  const half = (size * gridSizePx) / 2;
  return { x: seatCentre.x - half, y: seatCentre.y - half };
}

/**
 * Środki pól, na które figura może wysiąść z fotela stojącego auta (24.11.2026,
 * zlecenie MG): najpierw obok swojej burty, na wysokości fotela, potem obok
 * drugiej, za tyłem i przed przodem. Kolejność to preferencja — co z nich
 * wolne (inne auta, krawędź sceny, kratka), rozstrzyga wołający.
 */
export function vehicleExitCentres(
  centre: ScenePoint,
  body: ChaseBody,
  seat: number,
  direction: ChaseDirection,
  gridSizePx: number,
  size: number,
): ScenePoint[] {
  const at = vehicleSeatCentre(centre, body, seat, direction, gridSizePx);
  if (!at) return [];
  const half = (size * gridSizePx) / 2;
  const { hx, hy } = chaseBodyHalfExtents(body, direction, gridSizePx);
  const horizontal = chaseIsHorizontal(direction);
  // Oś poprzeczna: y przy jeździe poziomej. Burta fotela to strona, po której
  // leży jego środek względem środka bryły.
  const acrossSeat = horizontal ? at.y - centre.y : at.x - centre.x;
  const sideSign = acrossSeat < 0 ? -1 : 1;
  const acrossReach = (horizontal ? hy : hx) + half;
  const alongReach = (horizontal ? hx : hy) + half;
  const forward = direction === 'right' || direction === 'down' ? 1 : -1;
  const across = (sign: number): ScenePoint =>
    horizontal
      ? { x: at.x, y: centre.y + sign * acrossReach }
      : { x: centre.x + sign * acrossReach, y: at.y };
  const along = (sign: number): ScenePoint =>
    horizontal
      ? { x: centre.x + sign * alongReach, y: at.y }
      : { x: at.x, y: centre.y + sign * alongReach };
  return [across(sideSign), across(-sideSign), along(-forward), along(forward)];
}

/** Pas jezdni w pikselach wzdłuż osi poprzecznej (y przy jeździe poziomej). */
export function chaseRoadSpanPx(
  settings: Pick<ChaseSettings, 'direction' | 'road'>,
  scene: {
    width: number;
    height: number;
    gridSizePx: number;
    gridOffsetX: number;
    gridOffsetY: number;
  },
): { from: number; to: number } {
  const horizontal = chaseIsHorizontal(settings.direction);
  const extent = horizontal ? scene.height : scene.width;
  if (!settings.road) return { from: 0, to: extent };
  const offset = horizontal ? scene.gridOffsetY : scene.gridOffsetX;
  const from = Math.max(0, offset + settings.road.from * scene.gridSizePx);
  const to = Math.min(extent, offset + settings.road.to * scene.gridSizePx);
  return to > from ? { from, to } : { from: 0, to: extent };
}

/**
 * Środek auta po przycięciu: bryła cała na scenie, a w poprzek — w pasie
 * jezdni. Pas węższy od auta stawia je na środku pasa.
 */
export function clampChaseVehicle(
  centre: ScenePoint,
  body: Pick<ChaseBody, 'widthSq' | 'lengthSq'>,
  settings: Pick<ChaseSettings, 'direction' | 'road'>,
  scene: {
    width: number;
    height: number;
    gridSizePx: number;
    gridOffsetX: number;
    gridOffsetY: number;
  },
): ScenePoint {
  const { hx, hy } = chaseBodyHalfExtents(body, settings.direction, scene.gridSizePx);
  const road = chaseRoadSpanPx(settings, scene);
  const fit = (value: number, min: number, max: number) =>
    max < min ? (min + max) / 2 : Math.min(max, Math.max(min, value));
  if (chaseIsHorizontal(settings.direction)) {
    return {
      x: fit(centre.x, hx, scene.width - hx),
      y: fit(centre.y, road.from + hy, road.to - hy),
    };
  }
  return {
    x: fit(centre.x, road.from + hx, road.to - hx),
    y: fit(centre.y, hy, scene.height - hy),
  };
}

/** Środek przesunięty wzdłuż kierunku jazdy o `squares` kratek (ujemne — w tył). */
export function chaseShiftAlong(
  centre: ScenePoint,
  direction: ChaseDirection,
  squares: number,
  gridSizePx: number,
): ScenePoint {
  const step = squares * gridSizePx;
  switch (direction) {
    case 'right':
      return { x: centre.x + step, y: centre.y };
    case 'left':
      return { x: centre.x - step, y: centre.y };
    case 'down':
      return { x: centre.x, y: centre.y + step };
    case 'up':
      return { x: centre.x, y: centre.y - step };
  }
}

/**
 * Czy bryła **cała** wyjechała za krawędź sceny: za tylną — `behind` (zostaje
 * w tyle), za przednią — `escaped` (ucieka). Bryła choć trochę w kadrze — `null`.
 */
export function chaseOffscreen(
  centre: ScenePoint,
  body: Pick<ChaseBody, 'widthSq' | 'lengthSq'>,
  direction: ChaseDirection,
  scene: { width: number; height: number; gridSizePx: number },
): 'behind' | 'escaped' | null {
  const { hx, hy } = chaseBodyHalfExtents(body, direction, scene.gridSizePx);
  switch (direction) {
    case 'right':
      if (centre.x + hx <= 0) return 'behind';
      if (centre.x - hx >= scene.width) return 'escaped';
      return null;
    case 'left':
      if (centre.x - hx >= scene.width) return 'behind';
      if (centre.x + hx <= 0) return 'escaped';
      return null;
    case 'down':
      if (centre.y + hy <= 0) return 'behind';
      if (centre.y - hy >= scene.height) return 'escaped';
      return null;
    case 'up':
      if (centre.y - hy >= scene.height) return 'behind';
      if (centre.y + hy <= 0) return 'escaped';
      return null;
  }
}

/**
 * Co stoi na asfalcie, a nie w aucie — figura piesza (pojemnik, urządzenie)
 * albo chmura dymu — jedzie z drogą (28.11.2026, zlecenie MG: „gdy gracze
 * siedzą w aucie, elementy na jezdni zostają z tyłu”). `squares` ze znakiem
 * jak w `chaseShiftAlong` (ujemne — w tył kadru); `sizeSq` to bok kwadratu
 * w kratkach. Zwraca nowy środek i to, czy właśnie cały wyjechał za tylną
 * krawędź (`behind`), albo `null`, gdy był za nią już wcześniej — tego nikt
 * nie widzi, więc nie jedzie dalej. Auta przenika (decyzja MG 28.11):
 * potrącenia pieszego nie ma.
 */
export function chaseRoadsideStep(
  centre: ScenePoint,
  sizeSq: number,
  direction: ChaseDirection,
  squares: number,
  scene: { width: number; height: number; gridSizePx: number },
): { centre: ScenePoint; behind: boolean } | null {
  const body = { widthSq: sizeSq, lengthSq: sizeSq };
  if (chaseOffscreen(centre, body, direction, scene) === 'behind') return null;
  const to = chaseShiftAlong(centre, direction, squares, scene.gridSizePx);
  return { centre: to, behind: chaseOffscreen(to, body, direction, scene) === 'behind' };
}

/**
 * Cel przeciągnięcia auta przycięty do budżetu: punkt na odcinku `from → to`
 * najwyżej `limitPx` pikseli od `from` (miara jak marsz figury — w linii prostej).
 */
export function chaseLimitMove(from: ScenePoint, to: ScenePoint, limitPx: number): ScenePoint {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  if (distance <= limitPx || distance === 0) return to;
  const ratio = Math.max(0, limitPx) / distance;
  return { x: from.x + (to.x - from.x) * ratio, y: from.y + (to.y - from.y) * ratio };
}

/** Przeszkoda na drodze jadącego auta (65d2): bryła innego auta albo pieszy — prostokąt w osiach sceny. */
export interface ChaseObstacleBox {
  id: string;
  centre: ScenePoint;
  hx: number;
  hy: number;
}

/** Pierwsze zetknięcie jadącego auta z przeszkodą (`chaseFirstContact`). */
export interface ChaseContact {
  id: string;
  /** Ułamek odcinka `from → to`, na którym bryły się zetknęły (0…1). */
  t: number;
  /** Środek jadącego auta w chwili zetknięcia. */
  centre: ScenePoint;
  /** Oś, w której bryły się zetknęły — `x` to zderzenie bokiem pionowej krawędzi. */
  axis: 'x' | 'y';
}

const CONTACT_EPSILON = 1e-6;
/** Bryły zachodzące na siebie na starcie mniej niż o tyle pikseli tylko się dotykają (cofka po zderzeniu). */
const TOUCH_TOLERANCE_PX = 0.05;
/**
 * Otarcie zamiast zderzenia (05.11.2026, przebieg 66c): bryły, które w chwili
 * zetknięcia zachodzą na siebie w drugiej osi o mniej niż tyle połowy jadącego,
 * tylko się mijają. Auto przeciągnięte przez MG o ułamek kratki w poprzek
 * (eskorta y = 9,03 obok Wozu y = 12, szerokość 3) nie może zahaczać o sąsiedni
 * pas przy wyprzedzaniu — 0,1 połowy to przy aucie szerokości 3 kratek
 * 0,15 kratki.
 */
const GRAZE_FRACTION = 0.1;

/**
 * Taranowanie (65d2): auto jedzie w linii prostej `from → to` (jak marsz
 * figury), a to jest pierwsza przeszkoda, na którą wjedzie jego bryła. Metoda
 * płyt na prostokątach powiększonych o połowy jadącego. Przeszkoda, na której
 * auto już stoi (bryły zachodzą na starcie), się nie liczy — wyjazd z niej to
 * nie zderzenie. Samo dotknięcie krawędzią też nie.
 */
export function chaseFirstContact(
  from: ScenePoint,
  to: ScenePoint,
  mover: { hx: number; hy: number },
  obstacles: readonly ChaseObstacleBox[],
): ChaseContact | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  let best: ChaseContact | null = null;
  for (const box of obstacles) {
    const ex = box.hx + mover.hx;
    const ey = box.hy + mover.hy;
    const relX = from.x - box.centre.x;
    const relY = from.y - box.centre.y;
    if (Math.abs(relX) < ex - TOUCH_TOLERANCE_PX && Math.abs(relY) < ey - TOUCH_TOLERANCE_PX) {
      continue;
    }
    const slab = (rel: number, d: number, extent: number): [number, number] | null => {
      if (Math.abs(d) < CONTACT_EPSILON) {
        return Math.abs(rel) < extent - CONTACT_EPSILON ? [-Infinity, Infinity] : null;
      }
      const a = (-extent - rel) / d;
      const b = (extent - rel) / d;
      return a < b ? [a, b] : [b, a];
    };
    const sx = slab(relX, dx, ex);
    const sy = slab(relY, dy, ey);
    if (!sx || !sy) continue;
    const enter = Math.max(sx[0], sy[0]);
    const exit = Math.min(sx[1], sy[1]);
    // Auto, które po zderzeniu stoi przy przeszkodzie (cofka o setną piksela),
    // wjeżdża w nią od razu — wejście „trochę przed startem” to zero.
    const length = Math.max(CONTACT_EPSILON, Math.hypot(dx, dy));
    if (enter < -TOUCH_TOLERANCE_PX / length) continue;
    if (enter >= 1 - CONTACT_EPSILON || exit <= Math.max(0, enter) + CONTACT_EPSILON) continue;
    if (best && best.t <= enter) continue;
    const axis: ChaseContact['axis'] = sx[0] >= sy[0] ? 'x' : 'y';
    // Otarcie: w osi, w której bryły się nie czołowały, zachodzą o włos przez
    // cały odcinek w przeszkodzie — nie tylko w chwili zetknięcia, bo skośny
    // wjazd zaczyna się od rogu, a kończy głęboko.
    const deepest = (rel: number, d: number, extent: number): number => {
      const start = Math.max(0, enter);
      const end = Math.min(1, exit);
      const offsets = [rel + d * start, rel + d * end];
      if (Math.abs(d) >= CONTACT_EPSILON && -rel / d > start && -rel / d < end) offsets.push(0);
      return extent - Math.min(...offsets.map(Math.abs));
    };
    const graze =
      axis === 'x'
        ? deepest(relY, dy, ey) < GRAZE_FRACTION * mover.hy
        : deepest(relX, dx, ex) < GRAZE_FRACTION * mover.hx;
    if (graze) continue;
    // Cofka o setną piksela, żeby bryły po zatrzymaniu nie zachodziły na siebie.
    const t = Math.max(0, enter - 0.01 / length);
    best = {
      id: box.id,
      t,
      centre: { x: from.x + dx * t, y: from.y + dy * t },
      axis,
    };
  }
  return best;
}

/**
 * Czy auto uderzyło przodem (Pług bojowy, s. 164): zetknięcie na osi jazdy
 * i ruch do przodu — auto, które cofa się albo ociera bokiem, przodem nie bije.
 */
export function chaseHitsWithFront(
  direction: ChaseDirection,
  from: ScenePoint,
  to: ScenePoint,
  contact: Pick<ChaseContact, 'axis'>,
): boolean {
  const horizontal = chaseIsHorizontal(direction);
  if ((contact.axis === 'x') !== horizontal) return false;
  const along = horizontal ? to.x - from.x : to.y - from.y;
  const forward = direction === 'right' || direction === 'down' ? 1 : -1;
  return along * forward > 0;
}

/** Czy punkt leży na bryle auta (do trafiania kliknięciem i upuszczeniem). */
export function chaseBodyContains(
  centre: ScenePoint,
  body: Pick<ChaseBody, 'widthSq' | 'lengthSq'>,
  direction: ChaseDirection,
  gridSizePx: number,
  point: ScenePoint,
): boolean {
  const { hx, hy } = chaseBodyHalfExtents(body, direction, gridSizePx);
  return Math.abs(point.x - centre.x) <= hx && Math.abs(point.y - centre.y) <= hy;
}

/** Punkt bryły auta najbliższy `point` — tam celuje strzał w auto (65d, jak osłona z 16c). */
export function chaseBodyNearestPoint(
  centre: ScenePoint,
  body: Pick<ChaseBody, 'widthSq' | 'lengthSq'>,
  direction: ChaseDirection,
  gridSizePx: number,
  point: ScenePoint,
): ScenePoint {
  const { hx, hy } = chaseBodyHalfExtents(body, direction, gridSizePx);
  return {
    x: Math.min(Math.max(point.x, centre.x - hx), centre.x + hx),
    y: Math.min(Math.max(point.y, centre.y - hy), centre.y + hy),
  };
}

export const VEHICLE_WINDOW_SIDES = ['front', 'rear', 'left', 'right'] as const;
/**
 * Burta auta względem kierunku jazdy (65d): szyby kuloodporne przyjmują
 * obrażenia osobno na każdej burcie, a strzał w pasażera idzie przez burtę
 * zwróconą do strzelca. Lewa burta to strona kierowcy (`VEHICLE_LAYOUTS`).
 */
export type VehicleWindowSide = (typeof VEHICLE_WINDOW_SIDES)[number];

export function isVehicleWindowSide(value: unknown): value is VehicleWindowSide {
  return (VEHICLE_WINDOW_SIDES as readonly unknown[]).includes(value);
}

export const VEHICLE_WINDOW_LABELS: Record<VehicleWindowSide, string> = {
  front: 'przednia szyba',
  rear: 'tylna szyba',
  left: 'lewe szyby',
  right: 'prawe szyby',
};

/**
 * Burta zwrócona do punktu: współrzędne punktu w układzie auta (przód wzdłuż
 * kierunku jazdy, lewo — w stronę kierowcy) dzielone przez połowy bryły; wygrywa
 * oś, w której punkt leży dalej od środka. Punkt w środku bryły (strzelec
 * w aucie) daje przód — wołający i tak nie pyta o szybę z wnętrza.
 */
export function vehicleSideFacing(
  centre: ScenePoint,
  body: Pick<ChaseBody, 'widthSq' | 'lengthSq'>,
  direction: ChaseDirection,
  point: ScenePoint,
): VehicleWindowSide {
  const forward =
    direction === 'right'
      ? { x: 1, y: 0 }
      : direction === 'left'
        ? { x: -1, y: 0 }
        : direction === 'up'
          ? { x: 0, y: -1 }
          : { x: 0, y: 1 };
  const left = { x: forward.y, y: -forward.x };
  const dx = point.x - centre.x;
  const dy = point.y - centre.y;
  const along = (dx * forward.x + dy * forward.y) / Math.max(1e-6, body.lengthSq);
  const across = (dx * left.x + dy * left.y) / Math.max(1e-6, body.widthSq);
  if (Math.abs(along) >= Math.abs(across)) return along >= 0 ? 'front' : 'rear';
  return across >= 0 ? 'left' : 'right';
}

/**
 * Szyba kuloodporna, która osłania ten fotel przed strzelcem: burta zwrócona do
 * niego, dopóki ma PW. `null` — nic nie osłania (zwykłe albo wybite szyby, fotel
 * bez osłony). To samo pyta `windowBlockFor` serwera.
 */
export function vehicleGlassBefore(
  vehicle: Pick<SceneVehicleView, 'x' | 'y' | 'widthSq' | 'lengthSq' | 'windows' | 'unglazedSeats'>,
  seat: number,
  direction: ChaseDirection,
  shooter: ScenePoint,
): VehicleWindowSide | null {
  if (!vehicle.windows || (vehicle.unglazedSeats ?? []).includes(seat)) return null;
  const side = vehicleSideFacing(vehicle, vehicle, direction, shooter);
  return vehicle.windows[side].hp > 0 ? side : null;
}

/**
 * W co idzie atak w auto „Bez celowania” (zasada domowa MG z 29.11.2026).
 * Kadłub z kimś w środku bierze się wyłącznie Celowaniem (słaby punkt, koło),
 * więc zwykły strzał w karoserię idzie w figurę w fotelu najbliższym
 * kliknięcia — a gdy ta siedzi za szybą kuloodporną burty zwróconej do
 * strzelca, która ma jeszcze PW, w tę szybę (tak jak `windowBlockFor`
 * serwera). Puste auto — kadłub, jak dotąd.
 */
export type VehiclePlainShot =
  | { kind: 'hull' }
  | { kind: 'window'; side: VehicleWindowSide }
  | { kind: 'occupant'; tokenId: string };

export function vehiclePlainShot(
  vehicle: Pick<SceneVehicleView, 'x' | 'y' | 'widthSq' | 'lengthSq' | 'windows' | 'unglazedSeats'>,
  occupants: readonly { tokenId: string; seat: number; centre: ScenePoint }[],
  direction: ChaseDirection,
  shooter: ScenePoint,
  click: ScenePoint,
): VehiclePlainShot {
  let nearest: (typeof occupants)[number] | null = null;
  let best = Infinity;
  for (const occupant of occupants) {
    const distance = Math.hypot(occupant.centre.x - click.x, occupant.centre.y - click.y);
    if (distance < best) {
      best = distance;
      nearest = occupant;
    }
  }
  if (!nearest) return { kind: 'hull' };
  const side = vehicleGlassBefore(vehicle, nearest.seat, direction, shooter);
  if (side) return { kind: 'window', side };
  return { kind: 'occupant', tokenId: nearest.tokenId };
}

/**
 * Fotel najbliższy punktu, o ile punkt leży w promieniu połowy kratki od jego
 * środka — upuszczenie figury przez MG i klik gracza w znacznik fotela.
 */
export function seatAtPoint(
  centre: ScenePoint,
  body: ChaseBody,
  direction: ChaseDirection,
  gridSizePx: number,
  point: ScenePoint,
): number | null {
  let best: { seat: number; distance: number } | null = null;
  const seats = VEHICLE_LAYOUTS[body.layout].length;
  for (let seat = 0; seat < seats; seat += 1) {
    const at = vehicleSeatCentre(centre, body, seat, direction, gridSizePx);
    if (!at) continue;
    const distance = Math.hypot(at.x - point.x, at.y - point.y);
    if (distance <= gridSizePx * 0.5 && (!best || distance < best.distance)) {
      best = { seat, distance };
    }
  }
  return best?.seat ?? null;
}

/**
 * Łata ustawień pościgu z drutu — pola spoza zakresu odpadają po cichu,
 * jak w `sanitizeScenePatch`. `road: null` kasuje pas.
 */
export function sanitizeChasePatch(raw: unknown): Partial<ChaseSettings> | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const input = raw as Record<string, unknown>;
  const patch: Partial<ChaseSettings> = {};
  if (isChaseDirection(input.direction)) patch.direction = input.direction;
  if (typeof input.tempo === 'number' && Number.isFinite(input.tempo)) {
    patch.tempo = Math.round(Math.min(CHASE_TEMPO_MAX, Math.max(CHASE_TEMPO_MIN, input.tempo)));
  }
  if (typeof input.running === 'boolean') patch.running = input.running;
  // Etap 72f1: liczba pasów wpisana przez MG, powrót do „z drogi” i rola drużyny.
  if (typeof input.lanes === 'number' && Number.isFinite(input.lanes)) {
    patch.lanes = clampChaseLanes(input.lanes);
    patch.lanesFromRoad = false;
  } else if (input.lanesFromRoad === true) {
    patch.lanesFromRoad = true;
  }
  if (isChaseRole(input.role)) patch.role = input.role;
  if ('road' in input) {
    const road = input.road;
    if (road === null) patch.road = null;
    else if (typeof road === 'object' && road !== null) {
      const { from, to } = road as Record<string, unknown>;
      if (
        typeof from === 'number' &&
        typeof to === 'number' &&
        Number.isInteger(from) &&
        Number.isInteger(to) &&
        from >= 0 &&
        to > from &&
        to <= CHASE_ROAD_MAX_SQ
      ) {
        patch.road = { from, to };
      }
    }
  }
  return patch;
}

export const SCENE_VEHICLE_STATUSES = ['racing', 'behind', 'escaped', 'wrecked'] as const;
/**
 * Stan auta w pościgu: `racing` — w kadrze, `behind` / `escaped` — odpadło za
 * tylną albo przednią krawędzią (65c), `wrecked` — PUK 0 (65d).
 */
export type SceneVehicleStatus = (typeof SCENE_VEHICLE_STATUSES)[number];

export function isSceneVehicleStatus(value: unknown): value is SceneVehicleStatus {
  return (SCENE_VEHICLE_STATUSES as readonly unknown[]).includes(value);
}

/**
 * Auto poza pościgiem (`behind`, `escaped`): gracz nie widzi ani auta, ani
 * figur w jego fotelach (poza własnymi), a załoga nie wchodzi do walki, póki
 * MG nie przywróci auta (66c — także auto w rezerwie ze wzorca).
 */
export function sceneVehicleOffstage(status: string): boolean {
  return status === 'behind' || status === 'escaped';
}

/** Auto na scenie pościgu tak, jak widzi je klient — bryła jedzie razem z miejscem. */
export interface SceneVehicleView {
  id: string;
  sceneId: string;
  vehicleId: string;
  /** Środek bryły w pikselach sceny. */
  x: number;
  y: number;
  status: SceneVehicleStatus;
  name: string;
  imageUrl: string | null;
  widthSq: number;
  lengthSq: number;
  layout: VehicleLayoutId;
  /** Karta właściciela; `null` = auto MG albo NPC-a. */
  ownerCharacterId: string | null;
  /**
   * Figury tej sceny, których kartom wolno siąść za kierownicą poza
   * właścicielem. Figury, nie karty: `characterId` cudzej figury do gracza
   * nie jedzie (`TokenView` w widoku publicznym).
   */
  driverTokenIds: string[];
  /** Silnik pracuje (65c). Auto postawione przez MG jest już uruchomione. */
  started: boolean;
  /**
   * Kto panuje nad autem (65c): `driver` — kierowca zdolny do działania,
   * `none` — pusty fotel kierowcy albo kierowca leży, `lost` — utrata
   * kontroli (zwykła jazda, puszczona kierownica) do następnej rundy.
   */
  control: ChaseControl;
  /** Pas, na którym stoi środek auta (etap 72) — od krawędzi `road.from`, od zera. */
  lane: number;
  /** Ruch pojazdu — najwyższa prędkość (etap 72); na ekranie × 5 mil/h. */
  maxSpeed: number;
  /** Zryw z Wyścigu tej rundy w kratkach (etap 72c); 0 bez Wyścigu. */
  raceBonus: number;
  /**
   * Udany Gwałtowny skręt w tej rundzie, a auto jeszcze nie jechało (etap 72d):
   * „Jedź” może zmienić pas o dwa naraz.
   */
  swerveReady: boolean;
  /**
   * Kierowca ogłosił w tej rundzie „Mistrza prostej” (21.11): w następnej
   * nie rzuca Wyścigu.
   */
  straightNext: boolean;
  /**
   * Kierowca odpalił Nitro w trwającej turze, a auto jeszcze nie jechało
   * (etap 72d): „Jedź” doliczy `Ruch / CHASE_MOVE_PER_SQUARE` kratek.
   */
  nitroArmed: boolean;
  /** Auto już przesunęło się w tej rundzie walki (etap 72: „Jedź” albo ruch serwera). */
  moved: boolean;
  /** Zbiorniki Nitro, które jeszcze zostały na ten pościg. */
  nitroLeft: number;
  /** Kolczatki w wyrzutni na ten pościg (65e); 0 — brak wyrzutni albo pusta. */
  spikesLeft: number;
  /** Czy auto zużyło Nitro albo kolczatkę — MG może je uzupełnić (`vehicle:refill`). */
  refillable: boolean;
  /**
   * Punkty kadłuba (65d) — jawne dla całego stołu, jak PW osłony (16c): każdy
   * widzi, jak maska się sypie. 0 = wrak (`status: 'wrecked'` w kadrze).
   */
  hp: number;
  hpMax: number;
  /** OB kadłuba (0 bez opancerzenia). */
  armorSp: number;
  /** Szyby, które są osłoną (kuloodporne) — PW każdej burty; `null` = szyby nie chronią. */
  windows: Record<VehicleWindowSide, { hp: number; max: number }> | null;
  /**
   * Fotele, których szyby nie osłaniają (motocykl: kierowca i tandem, 28.11) —
   * system liczy, rdzeń czyta przy strzale w auto „Bez celowania”
   * (`vehiclePlainShot`). Brak pola — szyby osłaniają każdy fotel albo ich nie ma.
   */
  unglazedSeats?: number[];
  /**
   * Koła (zasada domowa 24.11): ile przestrzelonych z ilu — jawne jak PUK.
   * Brak pola — pojazd bez kół (łódź, żyrokopter); w co celować, mówi `shot < total`.
   */
  wheels?: { shot: number; total: number };
  /** Nazwy ulepszeń do panelu auta — system liczy, rdzeń wypisuje. */
  upgrades: string[];
  /**
   * Auto ma Pług bojowy (zaległość 66c z 04.11): pasek „Zderzenie” mówi przed
   * taranowaniem, kto ile bierze — system liczy, rdzeń wypisuje.
   */
  ramPlow: boolean;
  /** Manewry, które pasują do tego pojazdu (65d2) — system liczy, menu auta wypisuje. */
  maneuvers: ChaseManeuverOption[];
  /**
   * Wezwanie MG do Manewru (65d2), które czeka na kierowcę; `null` — brak.
   * Kierowca-gracz widzi pasek z „Wykonaj”, a za NPC-a MG rzuca od razu.
   */
  maneuverCall: ChaseManeuverOption | null;
  /**
   * Bronie pokładowe (65d2): wiersz ulepszenia, jego rodzaj i naboje w magazynku
   * (brak — pełny). Klient kierowcy składa z nich wiersze broni paska.
   */
  mounts: { id: string; upgradeId: string; ammo?: number }[];
  /**
   * Auto jedzie (05.11.2026): droga jedzie, a auto ma własną prędkość — kierowcę
   * i silnik albo jeszcze się toczy bez kierowcy. Przeładowanie broni
   * pokładowej, „nieruchomy pojazd” w ataku, odgłos jazdy.
   */
  moving: boolean;
  /**
   * Prędkość auta w punktach Ruchu (etap 72; na ekranie × 5 mil/h). W walce
   * trwa między turami (gaz, hamulec, wybieg bez kierowcy); poza walką to
   * prędkość, z którą auto ruszy na starcie walki — z niej bieżnia składa
   * ramę (`chaseFrameTempo`).
   */
  speed: number;
  /**
   * Własna prędkość startowa auta w punktach Ruchu (etap 72f2, okno „Pościg”):
   * na starcie walki auto rusza z nią zamiast z prędkości startowej sceny.
   * `null` — ze sceny (`ChaseSettings.tempo`).
   */
  startSpeed: number | null;
  /** Auto wiezie drużynę: karta gracza jest jego właścicielem albo figura gracza siedzi w fotelu. */
  party: boolean;
  /**
   * To auto stoi na drodze (wrak, zgaszony silnik) i dryfem stanęło przed
   * zderzakiem auta o tym id — czeka na wybór jego kierowcy, jak przeszkoda
   * z 65e (przegląd 03.11). `null` — nikogo nie blokuje.
   */
  blockingVehicleId: string | null;
  /**
   * Zamiar auta i plan autopilota (etap 72e) — **tylko w widoku MG**: graczom
   * serwer go nie wysyła (zamiar NPC-a to tajemnica MG). Brak — gracz.
   */
  intent?: ChaseIntentView;
}

/** Zamiar auta w widoku MG (etap 72e). */
export interface ChaseIntentView {
  intent: ChaseIntent;
  /** Auto, względem którego jedzie zamiar (`chaseIntentNeedsTarget`); `null` — brak. */
  targetId: string | null;
  /**
   * „Trzymaj dystans” — odstęp środków wzdłuż drogi z chwili nadania zamiaru
   * w kratkach (dodatni — to auto jest przed celem). `null` przy innych.
   */
  gapSq: number | null;
  /**
   * Plan autopilota na tę turę: tylko w turze kierowcy tego auta, póki nie
   * jechało, przy włączonym autopilocie sceny. Bez „Jedź” auto pojedzie tak
   * na koniec tury (decyzja MG 20.11). `null` — autopilot nie prowadzi.
   */
  plan: ChaseAutopilotPlan | null;
}

/** Wybór autopilota: pedał i zmiana pasa o najwyżej jeden (etap 72e). */
export interface ChaseAutopilotPlan {
  pedal: 'gas' | 'brake' | null;
  laneDelta: -1 | 0 | 1;
}

/**
 * MG: `chase:intent` — zamiar auta NPC-a (etap 72e). Zamiar z celem wymaga
 * `targetId` innego auta w kadrze; „Trzymaj dystans” zapamiętuje odstęp z tej
 * chwili. Auto prowadzone przez figurę gracza zamiaru nie dostaje.
 */
export interface ChaseIntentPayload {
  sceneVehicleId: string;
  intent: ChaseIntent;
  targetId?: string | null;
}

/** MG: `chase:autopilot` — hamulec autopilota całej sceny (etap 72e). */
export interface ChaseAutopilotPayload {
  sceneId: string;
  on: boolean;
}

/**
 * `chase:vehicle-answer` — kierowca auta, przed którym stanęło stojące auto
 * (`blockingVehicleId`), wybiera Gwałtowny skręt albo taranowanie; MG za każdego.
 */
export interface ChaseVehicleAnswerPayload {
  /** Auto stojące na drodze — to, które blokuje. */
  sceneVehicleId: string;
  choice: 'swerve' | 'stop' | 'ram';
}

/** Manewr pojazdu na liście menu auta: id systemu i podpis z PT. */
export interface ChaseManeuverOption {
  id: string;
  label: string;
}

export const CHASE_CONTROLS = ['driver', 'none', 'lost'] as const;
export type ChaseControl = (typeof CHASE_CONTROLS)[number];

export const CHASE_CONTROL_LABELS: Record<ChaseControl, string> = {
  driver: 'kierowca prowadzi',
  none: 'bez kierowcy',
  lost: 'utrata kontroli',
};

/** Server → client `chase:sync` — wszystkie auta jednej sceny (wzór `smoke:sync`). */
export interface ChaseSyncBroadcast {
  seq?: number;
  sceneId: string;
  vehicles: SceneVehicleView[];
  /** Przeszkody tej sceny (65e) — wszyscy widzą wszystkie. */
  obstacles: ChaseObstacleView[];
  /** Plan rund (72f3) — tylko MG; gracze dostają zdarzenie bez tego pola. */
  plan?: ChasePlanEntry[];
}

/** MG: `chase:place` — auto kampanii na drogę tej sceny (albo przestawienie). */
export interface ChasePlacePayload {
  sceneId: string;
  vehicleId: string;
  x: number;
  y: number;
}

/**
 * `chase:move` — przesunięcie auta; figury w fotelach jadą z nim. MG przesuwa
 * każde auto bez budżetu, gracz — auto, w którym jego figura siedzi za
 * kierownicą (65c): poza walką bez budżetu, w walce w swojej turze za Akcję
 * Ruchu kierowcy.
 */
export interface ChaseMovePayload {
  sceneVehicleId: string;
  x: number;
  y: number;
  /**
   * Taranowanie (65d2): w walce auto, którego droga trafia na inne auto albo
   * pieszego, bez tej flagi staje przed przeszkodą, a z nią w nią wjeżdża.
   */
  ram?: boolean;
}

/** Co auto zrobi na drodze ruchu, gdy coś na niej stoi (etap 72). */
export type VehicleDriveContact = 'ram' | 'slow';

/** Zmiana pasa w jednym „Jedź”: o jeden, a po udanym Gwałtownym skręcie o dwa (etap 72d). */
export type ChaseLaneDelta = -2 | -1 | 0 | 1 | 2;

/**
 * `vehicle:drive` — ruch auta w turze jego kierowcy (etap 72): pedał (gaz,
 * hamulec albo nic), zmiana pasa o jeden i — gdy na drodze ruchu coś stoi —
 * wybór „Taranuj” albo „Zwolnij za nim”. Gracz prowadzi auto, w którym jego
 * figura siedzi za kierownicą, MG — każde auto z kierowcą. Raz na rundę;
 * pedał albo zmiana pasa kosztują Akcję Ruchu, jazda prosto — nic.
 */
export interface VehicleDrivePayload {
  sceneVehicleId: string;
  /** `gas` (+10 Ruchu), `brake` (−20 Ruchu) albo `null` — ta sama prędkość. */
  pedal: 'gas' | 'brake' | null;
  /**
   * −1 — pas wyżej (w stronę `road.from`), 0 — ten sam, +1 — pas niżej; ±2 tylko
   * po udanym Gwałtownym skręcie w tej turze (`swerveReady`, etap 72d).
   */
  laneDelta: ChaseLaneDelta;
  /** Odpowiedź na zderzenie z poprzedniej próby (`contact` w wyniku). */
  onContact?: VehicleDriveContact;
}

/** Co stoi na drodze ruchu — serwer pyta o wybór, zanim cokolwiek wyda. */
export interface VehicleDriveContactInfo {
  /** Nazwa auta, przeszkody albo figury. */
  name: string;
  kind: 'vehicle' | 'obstacle' | 'token';
  /** Uderzenie bokiem przy zmianie pasa — „Zepchnij” (bez Pługa). */
  side: boolean;
  /** Mieści się w zwykłym hamulcu — „Zwolnij za nim” bez Testu. */
  canSlow: boolean;
  /** Prędkość blokującego w punktach Ruchu (przeszkoda i pieszy — 0). */
  speed: number;
}

/** Wynik `vehicle:drive`: auto pojechało albo serwer pyta o wybór przy zderzeniu. */
export type VehicleDriveResult =
  { moved: true; vehicle: SceneVehicleView } | { moved: false; contact: VehicleDriveContactInfo };

/**
 * `vehicle:maneuver` — kierowca wykonuje Manewr (65d2, s. 192): sam za Akcję
 * w swojej turze albo na wezwanie MG (bez kosztu). MG rzuca za kierowcę-NPC-a.
 */
export interface VehicleManeuverPayload {
  sceneVehicleId: string;
  maneuverId: string;
}

/** MG: `vehicle:maneuver-call` — wzywa kierowcę do Manewru; `maneuverId: null` odwołuje. */
export interface VehicleManeuverCallPayload {
  sceneVehicleId: string;
  maneuverId: string | null;
}

/** `vehicle:mount-reload` — kierowca przeładowuje broń pokładową na postoju (65d2). */
export interface VehicleMountReloadPayload {
  sceneVehicleId: string;
  upgradeRowId: string;
}

/**
 * `vehicle:engine` — uruchomienie albo zatrzymanie auta (65c). Kierowca
 * w walce płaci Akcją, a uruchomienie przesuwa go na początek kolejki; MG
 * przełącza bez kosztu.
 */
export interface VehicleEnginePayload {
  sceneVehicleId: string;
  on: boolean;
}

/** `vehicle:nitro` — kierowca w walce za Akcję dostaje drugi Ruch pojazdu (65c). */
export interface VehicleNitroPayload {
  sceneVehicleId: string;
}

/**
 * MG: `vehicle:refill` — auto znowu ma pełne zbiorniki Nitro i pełną wyrzutnię
 * kolczatki (decyzja MG z 03.11: „raz dziennie” bez zegara świata).
 */
export interface VehicleRefillPayload {
  sceneVehicleId: string;
}

/** MG: `chase:restore` — auto, które odpadło z pościgu, wraca na drogę (65c). */
export interface ChaseRestorePayload {
  sceneVehicleId: string;
  /**
   * Okno „Pościg” (etap 72f2): pas i strona kadru, przy której auto wjeżdża
   * (najbliższe wolne miejsce od krawędzi). Bez nich — przy krawędzi, za
   * którą wypadło, w tym samym miejscu w poprzek.
   */
  lane?: number;
  side?: ChaseEntrySide;
  /**
   * Prędkość wjazdu w punktach Ruchu (tylko w walce; najwyżej Ruch auta).
   * Brak — prędkość pościgu tej rundy: auto trzyma się kadru.
   */
  speed?: number;
}

/** Strona kadru, przy której wjeżdża auto przywrócone do pościgu (72f2). */
export type ChaseEntrySide = 'front' | 'rear';

/**
 * MG: `chase:set-speed` — poprawka prędkości auta bez kosztu (etap 72f2).
 * W walce zmienia prędkość trwałą (0…Ruch), przed walką — własną prędkość
 * startową auta (`null` — wraca do prędkości startowej sceny).
 */
export interface ChaseSetSpeedPayload {
  sceneVehicleId: string;
  speed: number | null;
}

/**
 * MG: `chase:anchor` — auto, którego trzyma się kadr (etap 72f2). Działa od
 * początku następnej rundy; `null` — reguła domyślna (`chaseAnchorVehicle`).
 */
export interface ChaseAnchorPayload {
  sceneId: string;
  vehicleId: string | null;
}

/**
 * MG: `chase:escape` — auto ucieka z pościgu ręką MG (zaległość z 04.11):
 * tak samo jak za przednią krawędzią — `escaped`, załoga znika graczom
 * i wychodzi z kolejki, a „Przywróć do pościgu” je cofa.
 */
export interface ChaseEscapePayload {
  sceneVehicleId: string;
}

/** MG: `vehicle:control` — oddaje kierowcy kontrolę przed następną rundą (65c). */
export interface VehicleControlPayload {
  sceneVehicleId: string;
}

/** MG: `chase:remove` — auto schodzi z drogi, figury zostają, gdzie siedziały. */
export interface ChaseRemovePayload {
  sceneVehicleId: string;
}

/** `vehicle:seat` — figura siada w fotelu (gracz własną, MG każdą). */
export interface VehicleSeatPayload {
  tokenId: string;
  sceneVehicleId: string;
  seat: number;
}

/**
 * `vehicle:exit` — figura wysiada ze stojącego auta na jezdnię obok swojego
 * fotela (gracz własną, MG każdą; w walce za Akcję Ruchu).
 */
export interface VehicleExitPayload {
  tokenId: string;
}

/**
 * `vehicle:allow-driver` — właściciel auta (albo MG) daje kierownicę karcie
 * tej figury. Zgoda trzyma się karty, więc przeżywa nową figurę tej postaci.
 */
export interface VehicleAllowDriverPayload {
  sceneVehicleId: string;
  tokenId: string;
  allow: boolean;
}
