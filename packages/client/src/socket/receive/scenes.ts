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
import { chat, scenes } from './wire.js';

/** Sceny: zmiana, uruchomienie, lista i podgląd MG. */
export function registerSceneEvents({ onPresented }: Wire): void {
  onPresented('scene:update', (broadcast: SceneUpdateBroadcast) => {
    if (chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    scenes().applyScene(broadcast.scene);
  });
  onPresented('scene:activate', (broadcast: SceneActivateBroadcast) => {
    if (chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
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
