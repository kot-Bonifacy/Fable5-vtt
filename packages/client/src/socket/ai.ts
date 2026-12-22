import type {
  AiAskPayload,
  AiStatus,
  KnowledgeEntryView,
  KnowledgeIndexStatus,
  KnowledgeSyncPayload,
  KnowledgeUpsertPayload,
  RulesAskPayload,
  RulesIndexStatus,
  SocketAck,
} from '@vtt/shared';
import { aiUnavailableMessage } from '../ai-status.js';
import { useAiStore } from '../stores/aiStore.js';
import { useKnowledgeStore } from '../stores/knowledgeStore.js';
import { useRulesStore } from '../stores/rulesStore.js';
import { emitSceneAck, socket } from './connection.js';
import { CHARACTER_AWAITING_GM_TEXT } from './refusal-texts.js';

/** Model, asystent zasad i baza wiedzy kampanii. */

/** Polish messages for AI failures — the gateway is optional by design. */
export function aiErrorText(code: string, detail?: string): string {
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'AI_UNAVAILABLE':
      return aiUnavailableMessage(
        'Model jest niedostępny — sprawdź, czy AI Gateway i llama-server działają.',
        detail,
      );
    case 'AI_UNREACHABLE':
      return 'Brak połączenia z AI Gateway. Reszta VTT działa normalnie.';
    case 'AI_EMPTY_PROMPT':
      return 'Wpisz treść pytania.';
    case 'AI_PROMPT_TOO_LONG':
      return 'Pytanie jest za długie.';
    default:
      return detail ? `Błąd AI: ${detail}` : `Błąd AI: ${code}`;
  }
}

/** Polish messages for rules-assistant failures (stage 19a). */
export function rulesErrorText(code: string, detail?: string): string {
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'RULES_EMPTY_QUESTION':
      return 'Wpisz pytanie o zasady.';
    case 'RULES_QUESTION_TOO_LONG':
      return 'Pytanie jest za długie — zapytaj o jedną rzecz naraz.';
    case 'RAG_UNAVAILABLE':
      // Powód z gatewaya („podręcznik nie jest jeszcze zaindeksowany", „indeks
      // zbudowano innym modelem") mówi MG, co zrobić — kod sam w sobie nie mówi nic.
      return detail
        ? `Przeszukanie podręcznika nieudane: ${detail}`
        : 'Podręcznik nie jest zaindeksowany — kliknij „Zaindeksuj podręcznik".';
    default:
      return aiErrorText(code, detail);
  }
}

/**
 * Asks the model from the GM test screen. The ack only hands back a request id —
 * the answer arrives as `ai:chunk` events until `ai:done`.
 */
export function askAi(payload: AiAskPayload): void {
  const store = useAiStore.getState();
  const prompt = payload.prompt.trim();
  if (!prompt) return;
  if (!socket) {
    store.failLocally(prompt, 'Brak połączenia z serwerem.');
    return;
  }
  socket.emit('ai:ask', payload, (ack: SocketAck<{ requestId: string }>) => {
    const ai = useAiStore.getState();
    if (ack.ok && ack.data) ai.startExchange(ack.data.requestId, prompt);
    else if (!ack.ok) ai.failLocally(prompt, aiErrorText(ack.error));
  });
}

/** Forces an immediate gateway health check (GM). */
export function refreshAiStatus(): Promise<AiStatus | null> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve(null);
      return;
    }
    socket.emit('ai:refresh', (ack: SocketAck<AiStatus>) => {
      if (ack.ok && ack.data) useAiStore.getState().setStatus(ack.data);
      resolve(ack.ok ? (ack.data ?? null) : null);
    });
  });
}

/**
 * Pytanie o zasady (MG). Ack oddaje samo id — fragmenty i odpowiedź lecą
 * osobnymi zdarzeniami, jak przy `ai:ask`.
 */
export function askRules(payload: RulesAskPayload): void {
  const question = payload.question.trim();
  if (!question) return;
  if (!socket) {
    useRulesStore.getState().failLocally(question, 'Brak połączenia z serwerem.');
    return;
  }
  socket.emit('rules:ask', payload, (ack: SocketAck<{ requestId: string }>) => {
    const store = useRulesStore.getState();
    if (ack.ok && ack.data) store.start(ack.data.requestId, question);
    else if (!ack.ok) store.failLocally(question, rulesErrorText(ack.error));
  });
}

/** Stan indeksu podręcznika (MG). Odpytywane też w pętli podczas indeksowania. */
export function fetchRulesStatus(): Promise<RulesIndexStatus | null> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve(null);
      return;
    }
    socket.emit('rules:status', (ack: SocketAck<RulesIndexStatus>) => {
      if (ack.ok && ack.data) useRulesStore.getState().setStatus(ack.data);
      resolve(ack.ok ? (ack.data ?? null) : null);
    });
  });
}

/** Uruchamia indeksowanie podręcznika po stronie gatewaya (MG). */
export function indexRulebook(): Promise<RulesIndexStatus | null> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve(null);
      return;
    }
    socket.emit('rules:index', (ack: SocketAck<RulesIndexStatus>) => {
      if (ack.ok && ack.data) useRulesStore.getState().setStatus(ack.data);
      resolve(ack.ok ? (ack.data ?? null) : null);
    });
  });
}

/** Baza wiedzy kampanii (MG). Wołane przy wejściu w zakładkę, nie w `state:sync`. */
export function fetchKnowledge(): Promise<KnowledgeSyncPayload | null> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve(null);
      return;
    }
    socket.emit('knowledge:list', (ack: SocketAck<KnowledgeSyncPayload>) => {
      if (ack.ok && ack.data)
        useKnowledgeStore.getState().replaceAll(ack.data.entries, ack.data.index);
      resolve(ack.ok ? (ack.data ?? null) : null);
    });
  });
}

export const saveKnowledgeEntry = (payload: KnowledgeUpsertPayload) =>
  emitSceneAck<KnowledgeEntryView>('knowledge:upsert', payload);

export const deleteKnowledgeEntry = (id: string) => emitSceneAck('knowledge:delete', { id });

/** Pełny przebieg indeksowania bazy wiedzy — dogania to, co się rozjechało. */
export const reindexKnowledge = () =>
  emitSceneAck<KnowledgeIndexStatus>('knowledge:reindex', undefined);
