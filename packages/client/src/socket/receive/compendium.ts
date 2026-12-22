import type {
  CatalogShoppingBroadcast,
  CompendiumDeleteBroadcast,
  CompendiumUpsertBroadcast,
  GameTimeBroadcast,
  PortraitCropBroadcast,
  ShopEntryTierBroadcast,
  ShopTierBroadcast,
} from '@vtt/shared';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { useGameTimeStore } from '../../stores/gameTimeStore.js';
import { applyPortraitBroadcast } from '../characters.js';
import { socket } from '../connection.js';
import type { Wire } from './wire.js';
import { chat } from './wire.js';

/** Kompendium i ustawienia kampanii, które przestawia MG, oraz zegar świata. */
export function registerCompendiumEvents({ onPresented, onDial }: Wire): void {
  // The compendium is shared data: room broadcasts with a seq, like chat.
  //
  // Rozgłoszenie, które **rysuje** `seq` na serwerze, musi go u klienta
  // **skonsumować** — inaczej następna wiadomość czatu wygląda jak luka i cały
  // stół idzie w zbędny `state:request` (znalezione 05.09 przy etapie 37,
  // dotyczyło czterech zdarzeń naraz: obu kompendium, sklepu i zegara).
  onDial('compendium:upsert', (broadcast: CompendiumUpsertBroadcast) =>
    useCompendiumStore.getState().applyUpsert(broadcast.entry),
  );
  onDial('compendium:delete', (broadcast: CompendiumDeleteBroadcast) =>
    useCompendiumStore.getState().applyDelete(broadcast.id),
  );
  // The GM's shop dial (stage 25c): a room broadcast, because a catalogue that
  // opened up only after a reload is a catalogue the table argues about.
  onDial('shop:tier', (broadcast: ShopTierBroadcast) =>
    useCompendiumStore.getState().applyShopTier(broadcast.tier),
  );
  // „Zakupy z katalogu” (etap 46a) — ta sama droga co próg sklepu: „Kup”
  // znika graczowi w chwili, gdy MG przestawi dźwignię.
  onDial('campaign:catalog-shopping', (broadcast: CatalogShoppingBroadcast) =>
    useCompendiumStore.getState().applyCatalogShopping(broadcast.mode),
  );
  // One entry moved by the GM for this campaign (naprawa 3b) — same reasoning.
  onDial('shop:entry-tier', (broadcast: ShopEntryTierBroadcast) =>
    useCompendiumStore.getState().applyShopEntryTier(broadcast.entryId, broadcast.tier),
  );
  // Kadr portretu na mapie (12.09). Rozgłoszenie do całego stołu, bo kadr jest
  // cechą obrazka: poprawione ujęcie ma trafić na każdą figurę, która ten plik
  // nosi, u wszystkich naraz.
  onDial('portrait:crop', (broadcast: PortraitCropBroadcast) => applyPortraitBroadcast(broadcast));
  // MG przeniósł portret między pulą graczy a portretami NPC (23.09).
  onDial('portrait:visibility', (broadcast: PortraitCropBroadcast) =>
    applyPortraitBroadcast(broadcast),
  );
  // Zegar świata (etap 37): rozgłoszenie, nie resynchronizacja — data w pasku
  // ma zmienić się u wszystkich w chwili, w której MG kliknął „+1 dzień".
  onPresented('time:set', (broadcast: GameTimeBroadcast) => {
    if (chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    useGameTimeStore.getState().applyTime(broadcast.time);
  });
}
