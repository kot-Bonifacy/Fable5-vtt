import type {
  BotRelationView,
  HandoutSyncPayload,
  HandoutUpsertPayload,
  HandoutView,
  JournalEntryView,
  JournalIndexStatus,
  JournalPlayerSyncPayload,
  JournalSyncPayload,
  JournalUpsertPayload,
  RelationSetPayload,
  RelationSyncPayload,
} from '@vtt/shared';
import { ROLE_GM, screamsheetErrorText } from '@vtt/shared';
import { aiUnavailableMessage } from '../ai-status.js';
import { useAuthStore } from '../stores/authStore.js';
import { useHandoutStore } from '../stores/handoutStore.js';
import { useJournalStore } from '../stores/journalStore.js';
import { useRelationStore } from '../stores/relationStore.js';
import { useScreamsheetStore } from '../stores/screamsheetStore.js';
import { emitSceneAck, fetchInto, socket } from './connection.js';
import type { RefusalTable } from './refusal-texts.js';
import { common, refusalText } from './refusal-texts.js';

/** Dziennik, handouty, screamsheety i relacje. */

/**
 * Dziennik kampanii. Wołane przy wejściu w zakładkę, nie w `state:sync`.
 *
 * Od 24b odpowiada też graczowi — samymi wpisami odsłoniętymi stołowi, bez
 * narzędzi MG. Kształt rozstrzyga rola konta, tak jak przy rozgłoszeniach.
 */
export function fetchJournal(): Promise<JournalSyncPayload | JournalPlayerSyncPayload | null> {
  const isGm = useAuthStore.getState().user?.role === ROLE_GM;
  return fetchInto<JournalSyncPayload | JournalPlayerSyncPayload>('journal:list', (data) => {
    const store = useJournalStore.getState();
    if (isGm) {
      const full = data as JournalSyncPayload;
      store.replaceAll(full.entries, full.index, full.pendingLines, full.handouts);
    } else {
      store.replaceShared((data as JournalPlayerSyncPayload).entries);
    }
  });
}

export const saveJournalEntry = (payload: JournalUpsertPayload) =>
  emitSceneAck<JournalEntryView>('journal:upsert', payload);

export const deleteJournalEntry = (id: string) => emitSceneAck('journal:delete', { id });

export const reindexJournal = () => emitSceneAck<JournalIndexStatus>('journal:reindex', undefined);

/**
 * Handouty (etap 24a). Wołane przy wejściu w zakładkę, nie w `state:sync` —
 * u gracza lista bywa pusta przez całą sesję, a u MG rośnie między sesjami.
 */
export function fetchHandouts(): Promise<HandoutSyncPayload | null> {
  return fetchInto<HandoutSyncPayload>('handout:list', (data) => {
    useHandoutStore.getState().replaceAll(data.handouts, data.recipients);
  });
}

export const saveHandout = (payload: HandoutUpsertPayload) =>
  emitSceneAck<HandoutView>('handout:upsert', payload);

export const deleteHandout = (id: string) => emitSceneAck('handout:delete', { id });

/** Ustawia listę odbiorców na dokładnie tę — serwer wyliczy, kto doszedł. */
export const shareHandout = (id: string, userIds: string[]) =>
  emitSceneAck<HandoutView>('handout:share', { id, userIds });

/**
 * „Napisz screamsheet". Jak przy streszczaniu: ack niesie tylko id żądania,
 * a gotowy artykuł przychodzi osobnym `screamsheet:draft`. Odmowa z acka
 * (martwy gateway, puste hasło) ląduje w store od razu — po polsku.
 */
export async function generateScreamsheet(topic: string, outlet: string): Promise<void> {
  const store = useScreamsheetStore.getState();
  store.start('');
  const ack = await emitSceneAck<{ requestId: string }>('screamsheet:generate', { topic, outlet });
  if (!ack.ok || !ack.data) {
    store.fail(null, screamsheetErrorText(ack.ok ? 'AI_ERROR' : ack.error));
    return;
  }
  store.start(ack.data.requestId);
}

export const cancelScreamsheet = () => {
  socket?.emit('screamsheet:cancel');
  useScreamsheetStore.getState().reset();
};

/**
 * „Zakończ sesję i streść". Ack niesie samo id żądania — wynik przychodzi
 * osobnym `journal:draft`, bo streszczanie długiego logu to dziesiątki sekund.
 */
export const summarizeSession = (hint: string) =>
  emitSceneAck<{ requestId: string }>('journal:summarize', { hint });

export const cancelSummary = () => socket?.emit('journal:cancel');

const JOURNAL_REFUSALS: RefusalTable = {
  ...common('CHARACTER_AWAITING_GM'),
  ENTRY_NOT_FOUND: 'Tego wpisu już nie ma.',
  UNKNOWN_HANDOUT: 'Któryś z przypiętych materiałów nie należy do tej kampanii.',
  JOURNAL_EMPTY_LOG:
    'Nie ma czego streścić — od ostatniego wpisu dziennika nikt nic nie powiedział na czacie.',
};

/** Po polsku, z następnym krokiem — kody odmowy widzi tylko MG. */
export function journalErrorText(code: string, detail?: string): string {
  if (code.startsWith('INVALID_ENTRY:')) {
    return code.slice('INVALID_ENTRY:'.length) || 'Nieprawidłowe dane wpisu.';
  }
  if (code === 'AI_UNAVAILABLE') {
    return aiUnavailableMessage(
      'Brak połączenia z AI Gateway — streszczanie wymaga modelu.',
      detail,
    );
  }
  return (
    refusalText(code, JOURNAL_REFUSALS) ??
    (detail ? `Streszczanie nie poszło: ${detail}` : 'Streszczanie nie poszło.')
  );
}

/** Relacje NPC↔postacie (MG). */
export function fetchRelations(): Promise<RelationSyncPayload | null> {
  return fetchInto<RelationSyncPayload>('relation:list', (data) => {
    useRelationStore.getState().replaceAll(data.relations);
  });
}

export const setRelation = (payload: RelationSetPayload) =>
  emitSceneAck<BotRelationView>('relation:set', payload);

export const deleteRelation = (botId: string, characterId: string) =>
  emitSceneAck('relation:delete', { botId, characterId });
