import type {
  HandoutDeleteBroadcast,
  HandoutOpenBroadcast,
  HandoutUpsertBroadcast,
  JournalDeleteBroadcast,
  JournalDraftBroadcast,
  JournalErrorBroadcast,
  JournalPendingPush,
  JournalPlayerUpsertBroadcast,
  JournalProgressBroadcast,
  JournalUpsertBroadcast,
  RelationDeleteBroadcast,
  RelationUpsertBroadcast,
  ScreamsheetDraftBroadcast,
  ScreamsheetErrorBroadcast,
} from '@vtt/shared';
import { ROLE_GM, screamsheetErrorText } from '@vtt/shared';
import { notifyGame } from '../../game-notifications.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useHandoutStore } from '../../stores/handoutStore.js';
import { useJournalStore } from '../../stores/journalStore.js';
import { useRelationStore } from '../../stores/relationStore.js';
import { useScreamsheetStore } from '../../stores/screamsheetStore.js';
import { journalErrorText } from '../journal.js';
import type { Wire } from './wire.js';
import { chat } from './wire.js';

/** Dziennik, handouty, screamsheety i relacje botów. */
export function registerJournalEvents({ onPresented }: Wire): void {
  // Dziennik kampanii (19c) i jego wyjście do stołu (24b). Serwer wysyła MG
  // i graczowi **dwa różne kształty** pod tą samą nazwą zdarzenia — gniazdo
  // należy do jednego konta, więc rozstrzyga o tym rola, a nie zgadywanie po
  // polach payloadu.
  onPresented(
    'journal:upsert',
    (broadcast: JournalUpsertBroadcast | JournalPlayerUpsertBroadcast) => {
      const store = useJournalStore.getState();
      if (useAuthStore.getState().user?.role === ROLE_GM) {
        const gm = broadcast as JournalUpsertBroadcast;
        store.upsert(gm.entry, gm.index);
      } else {
        store.upsertShared(broadcast.entry);
      }
    },
  );
  onPresented('journal:delete', (broadcast: JournalDeleteBroadcast) => {
    const store = useJournalStore.getState();
    if (useAuthStore.getState().user?.role === ROLE_GM) store.remove(broadcast.id, broadcast.index);
    else store.removeShared(broadcast.id);
  });
  onPresented('journal:pending', (push: JournalPendingPush) =>
    useJournalStore.getState().setPending(push.pendingLines),
  );
  onPresented('journal:progress', (broadcast: JournalProgressBroadcast) =>
    useJournalStore.getState().setProgress(broadcast),
  );
  onPresented('journal:draft', (broadcast: JournalDraftBroadcast) =>
    useJournalStore.getState().setDraft(broadcast.draft, broadcast.proposals, broadcast.batches),
  );
  onPresented('journal:error', (broadcast: JournalErrorBroadcast) =>
    useJournalStore
      .getState()
      .fail(journalErrorText(broadcast.code, broadcast.detail), broadcast.code),
  );
  // Handouty (etap 24a) — jedyna lista MG z wyjściem do gracza. Serwer wysyła
  // je celowanym emitem do kont z udostępnieniem, więc klient nic nie odsiewa.
  onPresented('handout:upsert', (broadcast: HandoutUpsertBroadcast) =>
    useHandoutStore.getState().upsert(broadcast.handout),
  );
  onPresented('handout:delete', (broadcast: HandoutDeleteBroadcast) =>
    useHandoutStore.getState().remove(broadcast.id),
  );
  // „Masz to w ręku" — okno wyskakuje samo, ale tylko świeżo dopisanym odbiorcom.
  onPresented('handout:open', (broadcast: HandoutOpenBroadcast) => {
    const store = useHandoutStore.getState();
    store.upsert(broadcast.handout);
    store.openHandout(broadcast.handout.id);
    if (chat().synced && useAuthStore.getState().user?.role !== ROLE_GM) notifyGame('handout');
  });

  // Generator screamsheetów (24c) — artykuł przychodzi osobnym zdarzeniem,
  // bo model pisze go kilkanaście sekund. Nic tu nie ląduje w bazie: szkic
  // czeka w formularzu MG.
  onPresented('screamsheet:draft', (broadcast: ScreamsheetDraftBroadcast) =>
    useScreamsheetStore
      .getState()
      .complete(broadcast.requestId, broadcast.draft, broadcast.totalMs),
  );
  onPresented('screamsheet:error', (broadcast: ScreamsheetErrorBroadcast) =>
    useScreamsheetStore
      .getState()
      .fail(broadcast.requestId, screamsheetErrorText(broadcast.code, broadcast.detail)),
  );

  onPresented('relation:upsert', (broadcast: RelationUpsertBroadcast) =>
    useRelationStore.getState().upsert(broadcast.relation),
  );
  onPresented('relation:delete', (broadcast: RelationDeleteBroadcast) =>
    useRelationStore.getState().remove(broadcast.botId, broadcast.characterId),
  );
}
