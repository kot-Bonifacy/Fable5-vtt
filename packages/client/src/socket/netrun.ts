import type {
  CpredNetPosition,
  NetAccessPointPlacePayload,
  NetAccessPointUpdatePayload,
  NetAccessPointView,
  NetArchitectureListPayload,
  NetArchitectureRollPayload,
  NetArchitectureRollResult,
  NetArchitectureSavePayload,
  NetArchitectureView,
  NetDefensePausePayload,
  NetDemonActPayload,
  NetDeviceSwitchPayload,
  NetForgetSceneResult,
  NetIceActPayload,
  NetRunAbilityPayload,
  NetRunAbilityResult,
  NetRunAttackPayload,
  NetRunDevicePayload,
  NetRunPayload,
  NetRunProgramPayload,
  NetRunSlidePayload,
  NetScanPayload,
  RollGesture,
  SocketAck,
} from '@vtt/shared';
import { useNetStore } from '../stores/netStore.js';
import { emitSceneAck, socket } from './connection.js';

/** Sieć: Architektury, punkty dostępu, run i urządzenia przejęte przez węzły. */

/**
 * Obsługa jednej rzeczy podłączonej do przejętego węzła — po Akcji Sieciowej
 * za każdą, a sam węzeł raz na Turę. Strzał z wieżyczki idzie tą samą drogą:
 * `operation: 'fire'` plus cel, a serwer odpala silnik ataku z etapu 16.
 */
export const operateNetDevice = (payload: NetRunDevicePayload) =>
  emitSceneAck<NetRunAbilityResult>('netrun:device', payload);

/**
 * Biblioteka Architektur Sieciowych (26a). Wołane przy wejściu w zakładkę,
 * nie w `state:sync` — u gracza ta lista nie istnieje w ogóle.
 */
export function fetchNetArchitectures(): Promise<NetArchitectureListPayload | null> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve(null);
      return;
    }
    socket.emit('net:list', (ack: SocketAck<NetArchitectureListPayload>) => {
      if (ack.ok && ack.data) useNetStore.getState().replaceAll(ack.data.architectures);
      resolve(ack.ok ? (ack.data ?? null) : null);
    });
  });
}

export const fetchNetArchitecture = (id: string) =>
  emitSceneAck<NetArchitectureView>('net:get', { id });

export const saveNetArchitecture = (payload: NetArchitectureSavePayload) =>
  emitSceneAck<NetArchitectureView>('net:save', payload);

export const deleteNetArchitecture = (id: string) => emitSceneAck('net:delete', { id });

export const rollNetArchitecture = (payload: NetArchitectureRollPayload) =>
  emitSceneAck<NetArchitectureRollResult>('net:roll', payload);

/**
 * Punkty dostępu i run (etap 26b).
 *
 * Bez własnego `fetch` na starcie: jedno i drugie jedzie w `state:sync`, bo
 * punkt dostępu jest częścią sceny, a run trwa w tle całej sesji — gracz ma go
 * zobaczyć od razu po wejściu, nie po otwarciu zakładki.
 */
export const placeNetAccessPoint = (payload: NetAccessPointPlacePayload) =>
  emitSceneAck<NetAccessPointView>('netpoint:place', payload);

export const updateNetAccessPoint = (payload: NetAccessPointUpdatePayload) =>
  emitSceneAck<NetAccessPointView>('netpoint:update', payload);

export const removeNetAccessPoint = (id: number) => emitSceneAck('netpoint:remove', { id });

/** Kosz warstwy gniazd (etap 27k). */
export const clearNetAccessPoints = (sceneId: string) =>
  emitSceneAck('netpoint:clear', { sceneId });

/** Sieciowa połowa „Zapomnij” sceny (14.11) — mapową niesie `forgetExploration`. */
export const forgetSceneNet = (sceneId: string) =>
  emitSceneAck<NetForgetSceneResult>('net:forget-scene', { sceneId });

export const startNetRun = (tokenId: string, accessPointId: number) =>
  emitSceneAck<NetRunPayload>('netrun:start', { tokenId, accessPointId });

export const leaveNetRun = (runId: string) => emitSceneAck('netrun:leave', { runId });

export const moveNetRun = (runId: string, to: CpredNetPosition) =>
  emitSceneAck<NetRunPayload>('netrun:move', { runId, to });

export const copyNetFile = (runId: string, floorId: string) =>
  emitSceneAck<NetRunPayload>('netrun:copy', { runId, floorId });

export const useNetAbility = (payload: NetRunAbilityPayload) =>
  emitSceneAck<NetRunAbilityResult>('netrun:ability', payload);

export const runNetScan = (tokenId: string, gesture?: RollGesture, luckSpent = 0) =>
  emitSceneAck<NetRunAbilityResult>('netrun:scan', {
    tokenId,
    ...(gesture ? { gesture } : {}),
    ...(luckSpent > 0 ? { luckSpent } : {}),
  } satisfies NetScanPayload);

/* ── walka w Sieci (etap 26c) ── */

/** Uruchomienie albo zatrzymanie Programu — po jednej Akcji Sieciowej. */
export const toggleNetProgram = (payload: NetRunProgramPayload) =>
  emitSceneAck<NetRunAbilityResult>('netrun:program', payload);

/** Atak Agresorem z deku albo Paf, gdy `rowId` nie ma. */
export const attackInNet = (payload: NetRunAttackPayload) =>
  emitSceneAck<NetRunAbilityResult>('netrun:attack', payload);

export const slideInNet = (payload: NetRunSlidePayload) =>
  emitSceneAck<NetRunAbilityResult>('netrun:slide', payload);

/** Dwa przyciski MG: wykrycie intruza i Tura Czarnego LOD-u. */
export const iceDetects = (payload: NetIceActPayload) =>
  emitSceneAck<NetRunAbilityResult>('netrun:ice:detect', payload);

export const iceTakesTurn = (payload: NetIceActPayload) =>
  emitSceneAck<NetRunAbilityResult>('netrun:ice:turn', payload);

export const clearNetGlue = (runId: string) => emitSceneAck('netrun:glue', { runId });
export const resetNetHacks = (runId: string) => emitSceneAck('netrun:hacks:reset', { runId });

/* ── węzły kontrolne (etap 26d) ── */

/* ── Demony (etap 26e) ── */

/**
 * Dwa przyciski MG przy Demonie. „Wykrycie" nie ma za sobą testu — Demon nie ma
 * PRĘDKOŚCI — a „Tura" rozgrywa całą jego Turę naraz, z celami wybranymi przez
 * silnik (decyzja MG z 16.08).
 */
export const demonDetects = (payload: NetDemonActPayload) =>
  emitSceneAck<NetRunAbilityResult>('netrun:demon:detect', payload);

export const demonTakesTurn = (payload: NetDemonActPayload) =>
  emitSceneAck<NetRunAbilityResult>('netrun:demon:turn', payload);

/**
 * Hamulec MG na automat obrony Sieci (etap 70e): wstrzymana obrona rusza się
 * tylko na przyciski MG. Przełącznik trzyma Architektura runu.
 */
export const setNetDefensePaused = (runId: string, paused: boolean) =>
  emitSceneAck('netrun:defense:pause', { runId, paused } satisfies NetDefensePausePayload);

/**
 * „Włącz / Wyłącz w Sieci” z menu MG figury urządzenia (etap 70f) — bez runu:
 * tak MG budzi uśpionego drona przy alarmie albo wyłącza wieżyczkę na start.
 */
export const switchNetDevice = (tokenId: string, on: boolean) =>
  emitSceneAck('net:device:switch', { tokenId, on } satisfies NetDeviceSwitchPayload);
