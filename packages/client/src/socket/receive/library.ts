import type {
  KnowledgeDeleteBroadcast,
  KnowledgeUpsertBroadcast,
  NetAccessPointSyncBroadcast,
  NetArchitectureDeleteBroadcast,
  NetArchitectureListPayload,
  NetRunSyncBroadcast,
  RandomTableDeleteBroadcast,
  RandomTableUpsertBroadcast,
} from '@vtt/shared';
import { useKnowledgeStore } from '../../stores/knowledgeStore.js';
import { useNetRunStore } from '../../stores/netRunStore.js';
import { useNetStore } from '../../stores/netStore.js';
import { useTableStore } from '../../stores/tableStore.js';
import type { Wire } from './wire.js';

/** Zaplecze MG: baza wiedzy, tabele losowe, Architektury — i runy w Sieci. */
export function registerLibraryEvents({ live, onPresented }: Wire): void {
  // Baza wiedzy kampanii (etap 19b) — emisje celowane w pokój MG, bez seq:
  // wpisy niosą sekrety fabuły i nie mają prawa dotrzeć do gracza.
  onPresented('knowledge:upsert', (broadcast: KnowledgeUpsertBroadcast) =>
    useKnowledgeStore.getState().upsert(broadcast.entry, broadcast.index),
  );
  onPresented('knowledge:delete', (broadcast: KnowledgeDeleteBroadcast) =>
    useKnowledgeStore.getState().remove(broadcast.id, broadcast.index),
  );

  // Tabele losowe (34) — jak wyżej, wyłącznie do pokoju MG: tabela jest
  // narzędziem MG, a jej wiersze zdradzają, co jeszcze może się wydarzyć.
  // Bez kolejki kości (#72, 10.10): lista tabel nie zdradza żadnego wyniku,
  // więc nie ma po co czekać, aż stół dokręci jawne losowanie.
  live.on('table:upsert', (broadcast: RandomTableUpsertBroadcast) =>
    useTableStore.getState().upsert(broadcast.table),
  );
  live.on('table:delete', (broadcast: RandomTableDeleteBroadcast) =>
    useTableStore.getState().remove(broadcast.id),
  );

  // Biblioteka Architektur Sieciowych (26a) — ta sama zasada co wyżej: PT,
  // Czarne LOD-y i notatki MG lecą wyłącznie do pokoju MG.
  onPresented('net:architectures', (payload: NetArchitectureListPayload) =>
    useNetStore.getState().replaceAll(payload.architectures),
  );
  onPresented('netpoint:sync', (broadcast: NetAccessPointSyncBroadcast) =>
    useNetRunStore.getState().replacePoints(broadcast.points),
  );
  onPresented('netrun:sync', (broadcast: NetRunSyncBroadcast) =>
    useNetRunStore.getState().replaceRuns(broadcast.runs),
  );
  onPresented('net:deleted', (broadcast: NetArchitectureDeleteBroadcast) =>
    useNetStore.getState().remove(broadcast.id),
  );
}
