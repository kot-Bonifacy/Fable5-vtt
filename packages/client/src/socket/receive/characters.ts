import type {
  AnimalBubblePush,
  CharacterDeleteBroadcast,
  CharacterUpsertBroadcast,
  VehicleDeleteBroadcast,
  VehicleUpsertBroadcast,
} from '@vtt/shared';
import { ROLE_GM } from '@vtt/shared';
import { receiveCreatureBubble } from '../../creature-voice.js';
import { notifyGame } from '../../game-notifications.js';
import { notifyChoice } from '../../notices.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useVehicleStore } from '../../stores/vehicleStore.js';
import type { Wire } from './wire.js';
import { watchGmAttention } from './wire.js';

/** Karty postaci, pojazdy i dymek psa. */
export function registerCharacterEvents({ live, onPresented }: Wire): void {
  // Character emissions are always targeted (owner + GM) and carry no seq.
  onPresented('character:upsert', (broadcast: CharacterUpsertBroadcast) => {
    const known = useCharacterStore.getState().characters[broadcast.character.id];
    watchGmAttention(() => useCharacterStore.getState().applyUpsert(broadcast.character));
    // #57: „Przyjmij do gry” też szło po cichu — zmianę widać było tylko po
    // figurze na mapie. Notka idzie do właściciela karty, nie do MG.
    const me = useAuthStore.getState().user;
    if (
      known &&
      !known.playReady &&
      broadcast.character.playReady &&
      me &&
      me.role !== ROLE_GM &&
      broadcast.character.ownerId === me.id
    ) {
      const id = broadcast.character.id;
      notifyChoice(
        'character',
        `Postać „${broadcast.character.name}” przyjęta do gry — karta jest odblokowana, a figura stoi na mapie.`,
        [{ label: 'Otwórz kartę', run: () => useCharacterStore.getState().openSheet(id) }],
        { tone: 'info', title: 'Postać', silent: true },
      );
      notifyGame('handout');
    }
    // Etap 79d2 (B6): „Przejmij” i „Oddaj” przy cyberpsychozie — gracz musi
    // wiedzieć od razu, czemu jego figura przestała słuchać i kiedy wraca.
    if (known && me && me.role !== ROLE_GM) {
      const name = broadcast.character.name;
      const wasHeld = known.heldOwnerId === me.id;
      const isHeld = broadcast.character.heldOwnerId === me.id;
      if (!wasHeld && isHeld) {
        notifyChoice(
          'character',
          `MG przejmuje „${name}” — ostra cyberpsychoza (s. 232). Kartę dalej oglądasz, ale postacią steruje MG, dopóki Ci jej nie odda.`,
          [],
          { tone: 'warn', title: 'Cyberpsychoza' },
        );
      } else if (wasHeld && !isHeld && broadcast.character.ownerId === me.id) {
        notifyChoice('character', `MG oddaje Ci „${name}” — znów sterujesz postacią.`, [], {
          tone: 'info',
          title: 'Cyberpsychoza',
        });
      }
    }
  });
  onPresented('character:delete', (broadcast: CharacterDeleteBroadcast) => {
    useCharacterStore.getState().applyDelete(broadcast.characterId);
  });
  // Etap 65a: pojazdy — celowane jak karty (MG i gracz karty-właściciela).
  live.on('vehicle:upsert', (broadcast: VehicleUpsertBroadcast) =>
    useVehicleStore.getState().upsert(broadcast.vehicle),
  );
  live.on('vehicle:delete', (broadcast: VehicleDeleteBroadcast) =>
    useVehicleStore.getState().remove(broadcast.vehicleId),
  );
  // Etap 88c: pies w spokoju — sam dymek, bez wiersza czatu.
  live.on('animal:bubble', (push: AnimalBubblePush) => receiveCreatureBubble(push));
}
