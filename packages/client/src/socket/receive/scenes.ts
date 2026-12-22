import type {
  SceneActivateBroadcast,
  SceneListBroadcast,
  SceneUpdateBroadcast,
  SceneViewBroadcast,
} from '@vtt/shared';
import { ROLE_GM } from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { socket } from '../connection.js';
import type { Wire } from './wire.js';
import { scenes } from './wire.js';

/** Sceny: zmiana, uruchomienie, lista i podgląd MG. */
export function registerSceneEvents({ onPresented, onSequenced }: Wire): void {
  onSequenced('scene:update', (broadcast: SceneUpdateBroadcast) => {
    scenes().applyScene(broadcast.scene);
  });
  onSequenced('scene:activate', (broadcast: SceneActivateBroadcast) => {
    // Who follows the activation is decided by the store (`followActivation`);
    // a scene switch means a new token set — refetch the filtered state.
    const isGm = useAuthStore.getState().user?.role === ROLE_GM;
    if (scenes().followActivation(broadcast.scene, isGm)) socket?.emit('state:request');
  });
  onPresented('scene:list', (broadcast: SceneListBroadcast) =>
    scenes().setScenes(broadcast.scenes),
  );
  onPresented('scene:view', (broadcast: SceneViewBroadcast) => {
    scenes().setScene(broadcast.scene);
    socket?.emit('state:request');
  });
}
