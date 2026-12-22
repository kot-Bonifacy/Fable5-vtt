import { type DragEvent as ReactDragEvent, useCallback } from 'react';
import { isTokenDrag, readTokenDrag } from '../../map/token-drag.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { placeChaseVehicle } from '../../socket.js';
import { chaseErrorText } from '../ChaseVehicleMenu.js';
import { isVehicleDrag, readVehicleDrag } from '../../map/vehicle-drag.js';
import { notifyRefusal } from '../../notices.js';
import type { MapRendererRef } from './map-ref.js';
import { createPlacedToken } from './token-clicks.js';

export function useTokenDrop(rendererRef: MapRendererRef, isGm: boolean) {
  /**
   * Żeton przeciągnięty z panelu (26.09): nad mapą obrys pola lądowania,
   * po upuszczeniu ten sam `token:create` co z kliknięcia. Tylko MG — panele,
   * z których da się żeton wyciągnąć, i tak widzi tylko on.
   */
  const onTokenDragOver = useCallback(
    (event: ReactDragEvent<HTMLElement>) => {
      // Etap 65b: auto z okna „Pojazdy” — na scenę pościgu, bez obrysu kratki.
      if (isGm && isVehicleDrag(event) && useSceneStore.getState().scene?.kind === 'chase') {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        return;
      }
      if (!isGm || !isTokenDrag(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      const renderer = rendererRef.current;
      renderer?.showDropGhost(renderer.clientToWorld(event.clientX, event.clientY));
    },
    [isGm],
  );

  const onTokenDragLeave = useCallback((event: ReactDragEvent<HTMLElement>) => {
    // `dragleave` przychodzi także przy przejściu nad dziecko sekcji (podpowiedź,
    // spinner) — obrys gaśnie dopiero, gdy kursor naprawdę opuścił mapę.
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    rendererRef.current?.showDropGhost(null);
  }, []);

  const onTokenDrop = useCallback(
    (event: ReactDragEvent<HTMLElement>) => {
      if (isGm && isVehicleDrag(event)) {
        event.preventDefault();
        const scene = useSceneStore.getState().scene;
        const vehicleId = readVehicleDrag(event);
        const world = rendererRef.current?.clientToWorld(event.clientX, event.clientY);
        if (!scene || scene.kind !== 'chase' || !vehicleId || !world) return;
        void placeChaseVehicle({ sceneId: scene.id, vehicleId, x: world.x, y: world.y }).then(
          (ack) => {
            if (!ack.ok) notifyRefusal('chase', chaseErrorText(ack.error));
          },
        );
        return;
      }
      if (!isGm || !isTokenDrag(event)) return;
      event.preventDefault();
      const renderer = rendererRef.current;
      renderer?.showDropGhost(null);
      const pending = readTokenDrag(event);
      const world = renderer?.clientToWorld(event.clientX, event.clientY);
      if (!pending || !world) return;
      // Odkłada też żeton wzięty wcześniej kliknięciem — po upuszczeniu ręka
      // ma być pusta, a nie czekać na drugi klik w mapę.
      createPlacedToken(pending, world.x, world.y);
    },
    [isGm],
  );

  return { onTokenDragOver, onTokenDragLeave, onTokenDrop };
}
