import type {
  CombatView,
  CpredCharacterData,
  NetDeviceMoveSlot,
  NetDeviceOperation,
  NetDeviceVerbSlot,
  NetOperatedFigure,
  NetRunPayload,
} from '@vtt/shared';
import {
  NET_CAMERA_TURN_RATE_DEG_S,
  NET_DEVICE_MESSAGES,
  ROLE_GM,
  netDeviceFigureProfile,
  netDeviceMoveSlot,
  netDeviceVerbSlots,
  netOperatedMoveLeft,
  netOperatedRefusal,
} from '@vtt/shared';
import { create } from 'zustand';
import { useAuthStore } from './stores/authStore.js';
import { useNetRunStore } from './stores/netRunStore.js';
import { useSelectionStore } from './stores/selectionStore.js';
import { useTokenStore } from './stores/tokenStore.js';
import { operateNetDevice } from './socket/netrun.js';
import { netErrorText } from './netErrors.js';
import { clearNotices, notifyInfo, notifyRefusal } from './notices.js';

/**
 * Figury urządzeń przejęte w Sieci, po stronie klienta (etap 70b).
 *
 * Jeden stan dla wszystkich miejsc, które o nie pytają — mapa (kogo wolno
 * zaznaczyć), lewa belka (co figura umie), podgląd strzału (czym rzuca)
 * i zakładka „Postacie” (sekcja „Przejęte”): `NetRunPayload.operated`
 * z ładunku runu. Serwer przysyła ją tylko netrunnerowi i MG, a prawo do
 * figury i tak sprawdza sam (`operatorOf`) — tu jest wygoda, nie uprawnienie.
 */
export type OperatedFigure = NetOperatedFigure<CpredCharacterData>;

export interface OperatedEntry {
  figure: OperatedFigure;
  run: NetRunPayload;
}

function isGm(): boolean {
  return useAuthStore.getState().user?.role === ROLE_GM;
}

/** Wszystkie przejęte figury z runów, które ten widz dostał. */
export function operatedEntries(runs: readonly NetRunPayload[]): OperatedEntry[] {
  return runs.flatMap((run) => (run.operated ?? []).map((figure) => ({ figure, run })));
}

/**
 * Przejęta figura, którą **ten gracz prowadzi** — albo null. MG nie jest
 * operatorem: prowadzi każdą figurę zwykłą drogą, a wpisy w jego ładunku
 * służą tylko podpisowi „przejęta: <postać>”.
 */
export function operatedFigureOf(tokenId: string | null | undefined): OperatedEntry | null {
  if (!tokenId || isGm()) return null;
  return (
    operatedEntries(useNetRunStore.getState().runs).find(
      (entry) => entry.figure.tokenId === tokenId,
    ) ?? null
  );
}

/** Figury, które ten gracz może zaznaczyć jako przejęte (puste u MG). */
export function myOperatedTokenIds(runs: readonly NetRunPayload[]): ReadonlySet<string> {
  if (isGm()) return new Set();
  return new Set(operatedEntries(runs).map((entry) => entry.figure.tokenId));
}

/** Kto trzyma figurę — podpis MG przy naklejce „Przejęty w Sieci”. */
export function seizedByName(tokenId: string, runs: readonly NetRunPayload[]): string | null {
  return (
    operatedEntries(runs).find((entry) => entry.figure.tokenId === tokenId)?.run.characterName ??
    null
  );
}

/**
 * Dlaczego przejęta figura nie może teraz działać — zdaniem. Jej czynności
 * płaci netrunner swoją Akcją Sieciową, więc liczy się **jego** tura, nie tura
 * urządzenia w kolejce (ta jest pomijana).
 */
export function operatedTurnRefusal(
  entry: OperatedEntry,
  combat: CombatView | null,
): string | null {
  return operatedRunnerRefusal(entry, combat) ?? netOperatedRefusal(entry.figure.state);
}

/** Tylko odmowa tury netrunnera (cudza tura, walka przed rundą 1) — bez stanu aktywacji. */
function operatedRunnerRefusal(entry: OperatedEntry, combat: CombatView | null): string | null {
  if (combat) {
    const runner = combat.combatants.find((row) => row.tokenId === entry.run.tokenId);
    if (runner) {
      if (combat.round === 0) {
        return 'Walka jeszcze się nie zaczęła — poczekaj, aż MG rozpocznie pierwszą rundę.';
      }
      if (combat.activeCombatantId !== runner.id) {
        return 'Urządzeniem działasz w turze swojego netrunnera — poczekaj na nią.';
      }
    }
  }
  return null;
}

/**
 * Co z odmowy przejętej figury trafia na czerwone pole belki (`hud-refusal`).
 * Tylko odmowa **tury** (cudza tura, walka przed rundą 1). „Czynność wykonana”
 * i „węzeł użyty” to stan aktywacji, nie błąd: mówi go wiersz „przez: …”
 * pod portretem, a kafle gasną same — czerwone „ODMOWA” zaraz po udanym
 * strzale wyglądało na awarię (zaległość 14.11, pkt 2), a dron po strzale
 * dalej może jechać.
 */
export function operatedRailRefusal(refusal: string | null): string | null {
  if (
    refusal === NET_DEVICE_MESSAGES.NET_DEVICE_SPENT ||
    refusal === NET_DEVICE_MESSAGES.NET_NODE_USED
  ) {
    return null;
  }
  return refusal;
}

/**
 * Dlaczego przejęta figura nie pojedzie teraz klikiem w podłoże — albo null
 * (70c). Wieżyczka i kamera stoją; dron jedzie w turze netrunnera, z metrów
 * aktywacji, także po strzale, i nie wtedy, gdy węzeł zużyło inne urządzenie.
 */
export function operatedWalkRefusal(
  entry: OperatedEntry,
  combat: CombatView | null,
): string | null {
  const { figure } = entry;
  if (!netDeviceFigureProfile(figure.deviceKind).moves) {
    return NET_DEVICE_MESSAGES.NET_DEVICE_STATIONARY;
  }
  if ((figure.moveM ?? 0) <= 0) return NET_DEVICE_MESSAGES.NET_DEVICE_NO_MOVE;
  const turn = operatedTurnRefusal(entry, combat);
  // „Czynność wykonana” zamyka strzał, nie jazdę — metry mogą jeszcze zostać.
  if (turn && turn !== NET_DEVICE_MESSAGES.NET_DEVICE_SPENT) return turn;
  return netOperatedMoveLeft(figure) === 0 ? NET_DEVICE_MESSAGES.NET_DEVICE_NO_MOVE_LEFT : null;
}

/**
 * Ile metrów przejęty dron przejedzie jednym marszem (70c) — kółko zasięgu
 * i przycięcie trasy w planerze. Null, gdy nikt metrów nie liczy (poza walką).
 */
export function operatedMoveMetresLeft(entry: OperatedEntry): number | null {
  return netOperatedMoveLeft(entry.figure);
}

/** Kafel „Ruch” drona na belce, z odmową tury netrunnera (70c). */
export function operatedMoveSlot(
  entry: OperatedEntry,
  combat: CombatView | null,
): NetDeviceMoveSlot | null {
  const slot = netDeviceMoveSlot(entry.figure);
  if (!slot) return null;
  const refusal = operatedWalkRefusal(entry, combat);
  return refusal ? { ...slot, disabled: refusal } : slot;
}

/**
 * Przyciski czynności przejętej figury poza strzałem (obrót kamery, „Wyłącz”).
 * Stan aktywacji rozstrzyga `netDeviceVerbSlots` — dalszy obrót po pierwszym
 * kroku działa mimo „czynność wykonana” — a tu dochodzi tylko tura netrunnera.
 */
export function operatedVerbSlots(
  entry: OperatedEntry,
  combat: CombatView | null,
): NetDeviceVerbSlot[] {
  const refusal = operatedRunnerRefusal(entry, combat);
  return netDeviceVerbSlots(entry.figure).map((slot) =>
    refusal ? { ...slot, disabled: refusal } : slot,
  );
}

/**
 * Jedna czynność przejętej figury wysłana serwerowi, z wynikiem nad mapą.
 * Krok obrotu w trakcie przytrzymania (`quiet`) wyniku nie ogłasza — tylko
 * odmowę. Zwraca, czy serwer czynność przyjął.
 */
async function runVerb(
  entry: OperatedEntry,
  operation: NetDeviceOperation,
  turn?: { by: number; quiet: boolean },
): Promise<boolean> {
  const ack = await operateNetDevice({
    runId: entry.run.runId,
    floorId: entry.figure.floorId,
    deviceId: entry.figure.deviceId,
    operation,
    ...(turn ? { turnBy: turn.by, ...(turn.quiet ? { quiet: true } : {}) } : {}),
  });
  if (!ack.ok) {
    notifyRefusal('net', netErrorText(ack.error));
    return false;
  }
  if (turn?.quiet) return true;
  if (ack.data?.summary) notifyInfo(ack.data.summary, { title: 'Sieć', topic: 'net' });
  else clearNotices('net');
  return true;
}

/**
 * Kierunek, w którym mapa rysuje obracaną właśnie kamerę (10.12) — co klatkę,
 * zanim serwer potwierdzi krok. `MapArea` przekłada go na
 * `MapRenderer.holdTokenFacing`; null — mapa wraca do kierunku z serwera.
 */
interface DeviceTurnPreview {
  tokenId: string | null;
  facing: number | null;
}

export const useDeviceTurnPreview = create<DeviceTurnPreview>(() => ({
  tokenId: null,
  facing: null,
}));

/**
 * Obrót kamery przytrzymanym „W lewo” / „W prawo” (10.12, zlecenie MG): póki
 * przycisk jest wciśnięty, kamera obraca się z prędkością
 * `NET_CAMERA_TURN_RATE_DEG_S`. Grot figury kręci się lokalnie co klatkę,
 * serwer dostaje krok co `TURN_SEND_MS` (stożek widzenia nadąża za ręką),
 * a puszczenie wysyła krok końcowy — tylko on pisze zdanie na czacie.
 * Kroki idą po kolei: następny czeka, aż poprzedni wróci.
 */
const TURN_SEND_MS = 200;
/** Najmniejszy obrót krótkiego kliknięcia — inaczej klik nie robiłby nic widocznego. */
const TURN_TAP_DEG = 5;

interface HeldTurn {
  tokenId: string;
  entry: OperatedEntry;
  direction: -1 | 1;
  startFacing: number;
  startedAt: number;
  /** Obrót od początku przytrzymania, w stopniach (ze znakiem). */
  angle: number;
  /** Ile z niego serwer już dostał (całe stopnie). */
  sent: number;
  frame: number | null;
  timer: number | null;
  inFlight: boolean;
  released: boolean;
}

let held: HeldTurn | null = null;

function wrapFacing(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

function previewTurn(turn: HeldTurn): void {
  useDeviceTurnPreview.setState({
    tokenId: turn.tokenId,
    facing: wrapFacing(turn.startFacing + turn.angle),
  });
}

function endTurn(turn: HeldTurn): void {
  if (turn.frame !== null) cancelAnimationFrame(turn.frame);
  if (turn.timer !== null) window.clearInterval(turn.timer);
  turn.frame = null;
  turn.timer = null;
  if (held !== turn) return;
  held = null;
  useDeviceTurnPreview.setState({ tokenId: null, facing: null });
}

/** Wysyła to, czego serwer jeszcze nie dostał — krok pośredni albo końcowy. */
function sendTurn(turn: HeldTurn): void {
  if (turn.inFlight) return;
  const final = turn.released;
  const by = Math.round(turn.angle) - turn.sent;
  if (!final && by === 0) return;
  turn.sent += by;
  turn.inFlight = true;
  void runVerb(turn.entry, 'turn', { by, quiet: !final }).then((ok) => {
    turn.inFlight = false;
    if (!ok || final) {
      endTurn(turn);
      return;
    }
    // Puszczony w trakcie kroku — teraz krok końcowy.
    if (turn.released) sendTurn(turn);
  });
}

/**
 * Wciśnięcie „W lewo” / „W prawo” na belce przejętej kamery: zaczyna obrót,
 * który trwa do `stopDeviceTurn`.
 */
export function startDeviceTurn(tokenId: string, slot: NetDeviceVerbSlot): void {
  if (slot.disabled) {
    notifyRefusal('action', slot.disabled);
    return;
  }
  if (slot.verb !== 'turn' || !slot.turnDirection) return;
  // Jeden obrót naraz: poprzedni trwa albo kończy krok końcowy (chwila),
  // a kroki dwóch obrotów mogłyby się na serwerze minąć.
  if (held) return;
  const entry = operatedFigureOf(tokenId);
  if (!entry) return;
  const turn: HeldTurn = {
    tokenId,
    entry,
    direction: slot.turnDirection,
    startFacing: useTokenStore.getState().tokens[tokenId]?.facing ?? 0,
    startedAt: performance.now(),
    angle: 0,
    sent: 0,
    frame: null,
    timer: null,
    inFlight: false,
    released: false,
  };
  held = turn;
  const tick = () => {
    if (held !== turn || turn.released) return;
    const seconds = (performance.now() - turn.startedAt) / 1000;
    turn.angle = turn.direction * NET_CAMERA_TURN_RATE_DEG_S * seconds;
    previewTurn(turn);
    turn.frame = requestAnimationFrame(tick);
  };
  turn.frame = requestAnimationFrame(tick);
  turn.timer = window.setInterval(() => sendTurn(turn), TURN_SEND_MS);
  previewTurn(turn);
}

/** Puszczenie przycisku (albo utrata figury): obrót staje, serwer dostaje resztę. */
export function stopDeviceTurn(): void {
  const turn = held;
  if (!turn || turn.released) return;
  turn.released = true;
  if (turn.frame !== null) cancelAnimationFrame(turn.frame);
  if (turn.timer !== null) window.clearInterval(turn.timer);
  turn.frame = null;
  turn.timer = null;
  if (Math.abs(turn.angle) < TURN_TAP_DEG) turn.angle = turn.direction * TURN_TAP_DEG;
  turn.angle = Math.round(turn.angle);
  previewTurn(turn);
  sendTurn(turn);
}

/** Klik w przycisk czynności na belce przejętej figury. */
export function activateDeviceVerb(tokenId: string, slot: NetDeviceVerbSlot): void {
  if (slot.disabled) {
    notifyRefusal('action', slot.disabled);
    return;
  }
  // Obrót kamery idzie przytrzymaniem (`startDeviceTurn`), nie kliknięciem.
  if (slot.verb === 'turn') return;
  const entry = operatedFigureOf(tokenId);
  if (!entry) return;
  void runVerb(entry, slot.verb);
}

/**
 * Pilnuje zaznaczenia po utracie kontroli (odłączenie, Demon, „Wyłącz”):
 * figura, której gracz już nie prowadzi, wypada spod ręki, a belka wraca do
 * netrunnera. Woła `MapArea` przy każdej zmianie runów.
 */
export function dropLostOperated(
  previous: ReadonlySet<string>,
  current: ReadonlySet<string>,
  runnerTokenIdOf: (tokenId: string) => string | null,
  steer: (tokenId: string | null) => void,
): void {
  const selection = useSelectionStore.getState();
  const selected = selection.tokenId ?? selection.focusTokenId;
  if (!selected || !previous.has(selected) || current.has(selected)) return;
  if (held?.tokenId === selected) {
    endTurn(held);
  }
  const runner = runnerTokenIdOf(selected);
  const tokens = useTokenStore.getState().tokens;
  steer(runner && tokens[runner] ? runner : null);
}
