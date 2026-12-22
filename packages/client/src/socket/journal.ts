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
  SocketAck,
} from '@vtt/shared';
import { ROLE_GM, screamsheetErrorText } from '@vtt/shared';
import { aiUnavailableMessage } from '../ai-status.js';
import { useAuthStore } from '../stores/authStore.js';
import { useHandoutStore } from '../stores/handoutStore.js';
import { useJournalStore } from '../stores/journalStore.js';
import { useRelationStore } from '../stores/relationStore.js';
import { useScreamsheetStore } from '../stores/screamsheetStore.js';
import { emitSceneAck, socket } from './connection.js';
import { CHARACTER_AWAITING_GM_TEXT } from './refusal-texts.js';

/** Dziennik, handouty, screamsheety i relacje. */

/**
 * Dziennik kampanii. Wołane przy wejściu w zakładkę, nie w `state:sync`.
 *
 * Od 24b odpowiada też graczowi — samymi wpisami odsłoniętymi stołowi, bez
 * narzędzi MG. Kształt rozstrzyga rola konta, tak jak przy rozgłoszeniach.
 */
export function fetchJournal(): Promise<JournalSyncPayload | JournalPlayerSyncPayload | null> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve(null);
      return;
    }
    const isGm = useAuthStore.getState().user?.role === ROLE_GM;
    socket.emit('journal:list', (ack: SocketAck<JournalSyncPayload | JournalPlayerSyncPayload>) => {
      if (ack.ok && ack.data) {
        const store = useJournalStore.getState();
        if (isGm) {
          const data = ack.data as JournalSyncPayload;
          store.replaceAll(data.entries, data.index, data.pendingLines, data.handouts);
        } else {
          store.replaceShared((ack.data as JournalPlayerSyncPayload).entries);
        }
      }
      resolve(ack.ok ? (ack.data ?? null) : null);
    });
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
  return new Promise((resolve) => {
    if (!socket) {
      resolve(null);
      return;
    }
    socket.emit('handout:list', (ack: SocketAck<HandoutSyncPayload>) => {
      if (ack.ok && ack.data) {
        useHandoutStore.getState().replaceAll(ack.data.handouts, ack.data.recipients);
      }
      resolve(ack.ok ? (ack.data ?? null) : null);
    });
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

/** Po polsku, z następnym krokiem — kody odmowy widzi tylko MG. */
export function journalErrorText(code: string, detail?: string): string {
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  if (code.startsWith('INVALID_ENTRY:')) {
    return code.slice('INVALID_ENTRY:'.length) || 'Nieprawidłowe dane wpisu.';
  }
  switch (code) {
    case 'ENTRY_NOT_FOUND':
      return 'Tego wpisu już nie ma.';
    case 'UNKNOWN_HANDOUT':
      return 'Któryś z przypiętych materiałów nie należy do tej kampanii.';
    case 'JOURNAL_EMPTY_LOG':
      return 'Nie ma czego streścić — od ostatniego wpisu dziennika nikt nic nie powiedział na czacie.';
    case 'AI_UNAVAILABLE':
      return aiUnavailableMessage(
        'Brak połączenia z AI Gateway — streszczanie wymaga modelu.',
        detail,
      );
    default:
      return detail ? `Streszczanie nie poszło: ${detail}` : 'Streszczanie nie poszło.';
  }
}

/** Relacje NPC↔postacie (MG). */
export function fetchRelations(): Promise<RelationSyncPayload | null> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve(null);
      return;
    }
    socket.emit('relation:list', (ack: SocketAck<RelationSyncPayload>) => {
      if (ack.ok && ack.data) useRelationStore.getState().replaceAll(ack.data.relations);
      resolve(ack.ok ? (ack.data ?? null) : null);
    });
  });
}

export const setRelation = (payload: RelationSetPayload) =>
  emitSceneAck<BotRelationView>('relation:set', payload);

export const deleteRelation = (botId: string, characterId: string) =>
  emitSceneAck('relation:delete', { botId, characterId });
