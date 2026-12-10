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
  NET_DEVICE_MESSAGES,
  ROLE_GM,
  netDeviceFigureProfile,
  netDeviceMoveSlot,
  netDeviceVerbSlots,
  netOperatedMoveLeft,
  netOperatedRefusal,
} from '@vtt/shared';
import { useAuthStore } from './stores/authStore.js';
import { useNetRunStore } from './stores/netRunStore.js';
import { useSelectionStore } from './stores/selectionStore.js';
import { useTokenStore } from './stores/tokenStore.js';
import { operateNetDevice } from './socket.js';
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

/** Jedna czynność przejętej figury wysłana serwerowi, z wynikiem nad mapą. */
async function runVerb(
  entry: OperatedEntry,
  operation: NetDeviceOperation,
  turnBy?: number,
): Promise<void> {
  const ack = await operateNetDevice({
    runId: entry.run.runId,
    floorId: entry.figure.floorId,
    deviceId: entry.figure.deviceId,
    operation,
    ...(turnBy !== undefined ? { turnBy } : {}),
  });
  if (!ack.ok) {
    notifyRefusal('net', netErrorText(ack.error));
    return;
  }
  if (ack.data?.summary) notifyInfo(ack.data.summary, { title: 'Sieć', topic: 'net' });
  else clearNotices('net');
}

/**
 * Obrót kamery z belki (10.12): kliknięcia „W lewo” / „W prawo” zbierają się
 * w jedno żądanie, gdy gracz na chwilę przestanie klikać — seria kroków to
 * jeden obrót i jedno zdanie na czacie, nie pięć. Kliknięcia w trakcie
 * żądania czekają na jego koniec, żeby kroki się nie wyprzedzały.
 */
const TURN_BATCH_MS = 250;

interface PendingTurn {
  by: number;
  timer: number | null;
  inFlight: boolean;
}

const pendingTurns = new Map<string, PendingTurn>();

function queueTurn(tokenId: string, by: number): void {
  const pending = pendingTurns.get(tokenId) ?? { by: 0, timer: null, inFlight: false };
  pending.by += by;
  if (pending.timer !== null) window.clearTimeout(pending.timer);
  pending.timer = window.setTimeout(() => flushTurn(tokenId), TURN_BATCH_MS);
  pendingTurns.set(tokenId, pending);
}

function flushTurn(tokenId: string): void {
  const pending = pendingTurns.get(tokenId);
  if (!pending) return;
  pending.timer = null;
  if (pending.inFlight) return;
  // Pełne obroty nic nie zmieniają; reszta w przedziale (−180, 180].
  const turnBy = ((((pending.by + 180) % 360) + 360) % 360) - 180;
  pending.by = 0;
  const entry = operatedFigureOf(tokenId);
  if (!entry || turnBy === 0) {
    pendingTurns.delete(tokenId);
    return;
  }
  pending.inFlight = true;
  void runVerb(entry, 'turn', turnBy === -180 ? 180 : turnBy).finally(() => {
    pending.inFlight = false;
    if (pending.by !== 0 && pending.timer === null) flushTurn(tokenId);
    else if (pending.by === 0 && pending.timer === null) pendingTurns.delete(tokenId);
  });
}

/** Klik w przycisk czynności na belce przejętej figury. */
export function activateDeviceVerb(tokenId: string, slot: NetDeviceVerbSlot): void {
  if (slot.disabled) {
    notifyRefusal('action', slot.disabled);
    return;
  }
  if (slot.verb === 'turn' && slot.turnBy !== undefined) {
    queueTurn(tokenId, slot.turnBy);
    return;
  }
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
  const runner = runnerTokenIdOf(selected);
  const tokens = useTokenStore.getState().tokens;
  steer(runner && tokens[runner] ? runner : null);
}
