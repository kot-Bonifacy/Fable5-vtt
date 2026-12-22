import type { MapRenderer } from '../../map/MapRenderer.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { useCombatStore } from '../../stores/combatStore.js';
import { moveChaseVehicle } from '../../socket.js';
import { useChaseStore } from '../../stores/chaseStore.js';
import { chaseErrorText } from '../ChaseVehicleMenu.js';
import { notifyChoice, notifyRefusal } from '../../notices.js';
import { chaseObstacleAhead, chaseRamUsedThisTurn } from '../../chase-ram.js';
import { driverDragLimit } from './chase-clicks.js';

/** Auta i pas jezdni na scenie pościgu: puszczone przeciągnięcie idzie na serwer. */
export function wireChase(renderer: MapRenderer): void {
  // Kreator pościgu (03.11): puszczona krawędź pasa trafia do szkicu sceny,
  // jak każde pole Edycji — „Zapisz” (albo krok kreatora) ją utrwala.
  renderer.onRoadBandChange = (road) => {
    useSceneStore.getState().patchDraft({ chase: { road } });
  };
  renderer.onVehicleMove = (sceneVehicleId, x, y) => {
    const send = (ram: boolean) =>
      void moveChaseVehicle(sceneVehicleId, x, y, ram).then((ack) => {
        if (ack.ok) return;
        notifyRefusal('chase', chaseErrorText(ack.error));
        // Odmowa (65c: budżet, kontrola): auto wraca tam, gdzie trzyma je serwer.
        useChaseStore.setState((state) => ({ vehicles: [...state.vehicles] }));
      });
    // Etap 65d2: w walce droga przez auto albo pieszego to pytanie o taranowanie.
    const vehicle = useChaseStore.getState().vehicles.find((row) => row.id === sceneVehicleId);
    const obstacle = vehicle ? chaseObstacleAhead(vehicle, { x, y }) : null;
    if (!obstacle) {
      send(false);
      return;
    }
    // Do odpowiedzi auto stoi tam, gdzie trzyma je serwer.
    useChaseStore.setState((state) => ({ vehicles: [...state.vehicles] }));
    // Jeden taran na turę (06.11.2026): po taranie zostaje tylko postój przed przeszkodą.
    if (vehicle && chaseRamUsedThisTurn(vehicle)) {
      notifyChoice(
        'chase',
        `Na drodze: ${obstacle.name}. Taranowanie było już w tej turze — jeden taran na turę.`,
        [{ label: 'Zatrzymaj się przed', run: () => send(false) }],
        { title: 'Zderzenie' },
      );
      return;
    }
    notifyChoice(
      'chase',
      `Na drodze: ${obstacle.name}. ${obstacle.text}`,
      [
        { label: 'Taranuj', run: () => send(true) },
        { label: 'Zatrzymaj się przed', run: () => send(false) },
      ],
      { title: 'Zderzenie' },
    );
  };
  renderer.vehicleDragRule = (vehicle) =>
    driverDragLimit(
      vehicle,
      useTokenStore.getState().tokens,
      useCombatStore.getState().combat,
      useAuthStore.getState().user?.id ?? null,
      useSceneStore.getState().scene,
    );
}
