import type { ScenePoint } from '@vtt/shared';
import { diceE2ECounts } from './dice3d.js';
import { useAiStore } from './stores/aiStore.js';
import { useAttackStore } from './stores/attackStore.js';
import { useOwnerAiStore } from './stores/ownerAiStore.js';
import { useAuthStore } from './stores/authStore.js';
import { useBotStore } from './stores/botStore.js';
import { useCharacterStore } from './stores/characterStore.js';
import { useChatStore } from './stores/chatStore.js';
import { useCheckStore } from './stores/checkStore.js';
import { useChromeClinicStore } from './stores/chromeClinicStore.js';
import { useNoticeStore } from './stores/noticeStore.js';
import { useCombatStore } from './stores/combatStore.js';
import { useCompendiumStore } from './stores/compendiumStore.js';
import { useCoverStore } from './stores/coverStore.js';
import { useCreationStore } from './stores/creationStore.js';
import { useDrawingStore } from './stores/drawingStore.js';
import { useExplorationStore } from './stores/explorationStore.js';
import { useFogStore } from './stores/fogStore.js';
import { useHandoutStore } from './stores/handoutStore.js';
import { useGameTimeStore } from './stores/gameTimeStore.js';
import { useHelpStore } from './stores/helpStore.js';
import { useHudStore } from './stores/hudStore.js';
import { useLightStore } from './stores/lightStore.js';
import { useThermalStore } from './stores/thermalStore.js';
import { useMusicStore } from './stores/musicStore.js';
import { useNetRunStore } from './stores/netRunStore.js';
import { usePaceStore } from './stores/paceStore.js';
import { usePortraitStore } from './stores/portraitStore.js';
import { useRollStore } from './stores/rollStore.js';
import { useSceneStore } from './stores/sceneStore.js';
import { useSelectionStore } from './stores/selectionStore.js';
import { useSettingsStore } from './stores/settingsStore.js';
import { useTargetStore } from './stores/targetStore.js';
import { useTableStore } from './stores/tableStore.js';
import { useTokenStore } from './stores/tokenStore.js';
import { useVehicleStore } from './stores/vehicleStore.js';
import { useChaseStore } from './stores/chaseStore.js';
import { useExchangeStore } from './stores/exchangeStore.js';
import { useWallStore } from './stores/wallStore.js';
import { useZoneStore } from './stores/zoneStore.js';

/**
 * Hak testów E2E: `window.__vttE2E` (plan testów bety, `testy.md` 4.3; zgoda MG z 26.09.2026).
 *
 * Istnieje **wyłącznie w buildzie `vite build --mode e2e`**. Oba wejścia niżej są
 * owinięte w `import.meta.env.MODE === 'e2e'`, które Vite podmienia na stałą, więc
 * w zwykłym buildzie cała treść wypada jako martwy kod — test `00-baseline`
 * pilnuje, że napisu `__vttE2E` nie ma w paczce produkcyjnej.
 *
 * Hak tylko **czyta**: kamerę (klik w płótno Pixi po współrzędnych sceny), magazyny
 * i liczniki obiektów (T7c, zgoda MG z 02.10). Stan zmienia się wyłącznie przez UI
 * albo gniazdo, jak u gracza.
 */
export interface VttE2EHook {
  /** Punkt sceny → `clientX`/`clientY`; `null`, gdy mapy nie ma na ekranie. */
  worldToClient(point: ScenePoint): ScenePoint | null;
  stores: Record<string, { getState(): unknown }>;
  /** Klik w podłoże wskazał cel, który czeka na drugi klik (etap 54). */
  walkTargetPending(): boolean;
  /**
   * Liczniki do szukania wycieku (T7c): drzewo i tekstury Pixi mapy, stół kości 3D
   * (three.js) i DOM. Działa w obu silnikach — sterty JS Firefox nie udostępnia.
   */
  counts(): {
    pixi: Record<string, number> | null;
    dice: Record<string, number> | null;
    dom: { nodes: number; canvases: number };
  };
}

declare global {
  interface Window {
    __vttE2E?: VttE2EHook;
  }
}

let mapToClient: ((point: ScenePoint) => ScenePoint | null) | null = null;
let mapCounts: (() => Record<string, number> | null) | null = null;
let mapWalkTarget: (() => boolean) | null = null;

/** Wołane raz ze startu aplikacji (`main.tsx`). */
export function installE2EHook(): void {
  if (import.meta.env.MODE === 'e2e') {
    window.__vttE2E = {
      worldToClient: (point) => mapToClient?.(point) ?? null,
      walkTargetPending: () => mapWalkTarget?.() ?? false,
      counts: () => ({
        pixi: mapCounts?.() ?? null,
        dice: diceE2ECounts(),
        dom: {
          nodes: document.getElementsByTagName('*').length,
          canvases: document.getElementsByTagName('canvas').length,
        },
      }),
      stores: {
        ai: useAiStore,
        // Etap 92h: co otwiera guzik karty — celownik, prośba o Test, Poradnik, kadr portretu.
        attack: useAttackStore,
        check: useCheckStore,
        help: useHelpStore,
        portrait: usePortraitStore,
        // Etap 92o: kreator, okno Medyka, lewa belka i jej cel.
        creation: useCreationStore,
        chromeClinic: useChromeClinicStore,
        hud: useHudStore,
        target: useTargetStore,
        gameTime: useGameTimeStore,
        auth: useAuthStore,
        bot: useBotStore,
        character: useCharacterStore,
        chat: useChatStore,
        combat: useCombatStore,
        // Etap 76d: opis wpisu porównuje się z panelem szczegółów wszczepu — treść
        // podręcznika nie trafia do repozytorium, więc test czyta ją z magazynu.
        compendium: useCompendiumStore,
        cover: useCoverStore,
        drawing: useDrawingStore,
        exchange: useExchangeStore,
        exploration: useExplorationStore,
        fog: useFogStore,
        handout: useHandoutStore,
        light: useLightStore,
        thermal: useThermalStore,
        notice: useNoticeStore,
        music: useMusicStore,
        netRun: useNetRunStore,
        ownerAi: useOwnerAiStore,
        pace: usePaceStore,
        roll: useRollStore,
        scene: useSceneStore,
        selection: useSelectionStore,
        settings: useSettingsStore,
        table: useTableStore,
        token: useTokenStore,
        vehicle: useVehicleStore,
        chase: useChaseStore,
        wall: useWallStore,
        zone: useZoneStore,
      },
    };
  }
}

/** Renderer mapy zgłasza się tu po starcie i wyrejestrowuje (`null`) przy sprzątaniu. */
export function exposeMapToE2E(
  renderer: {
    worldToClient(point: ScenePoint): ScenePoint | null;
    e2eCounts(): Record<string, number> | null;
    hasWalkTarget(): boolean;
  } | null,
): void {
  if (import.meta.env.MODE === 'e2e') {
    mapToClient = renderer ? (point) => renderer.worldToClient(point) : null;
    mapCounts = renderer ? () => renderer.e2eCounts() : null;
    mapWalkTarget = renderer ? () => renderer.hasWalkTarget() : null;
  }
}
