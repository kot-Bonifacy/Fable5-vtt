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
import { emitSceneAck, fetchInto, socket } from './connection.js';
import type { RefusalTable } from './refusal-texts.js';
import { common, refusalText } from './refusal-texts.js';

/** Model, asystent zasad i baza wiedzy kampanii. */

const AI_REFUSALS: RefusalTable = {
  ...common('CHARACTER_AWAITING_GM'),
  AI_UNREACHABLE: 'Brak połączenia z AI Gateway. Reszta VTT działa normalnie.',
  AI_EMPTY_PROMPT: 'Wpisz treść pytania.',
  AI_PROMPT_TOO_LONG: 'Pytanie jest za długie.',
};

/** Polish messages for AI failures — the gateway is optional by design. */
export function aiErrorText(code: string, detail?: string): string {
  if (code === 'AI_UNAVAILABLE') {
    return aiUnavailableMessage(
      'Model jest niedostępny — sprawdź, czy AI Gateway i llama-server działają.',
      detail,
    );
  }
  return refusalText(code, AI_REFUSALS) ?? `Błąd AI: ${detail || code}`;
}

const RULES_REFUSALS: RefusalTable = {
  ...common('CHARACTER_AWAITING_GM'),
  RULES_EMPTY_QUESTION: 'Wpisz pytanie o zasady.',
  RULES_QUESTION_TOO_LONG: 'Pytanie jest za długie — zapytaj o jedną rzecz naraz.',
};

/** Polish messages for rules-assistant failures (stage 19a). */
export function rulesErrorText(code: string, detail?: string): string {
  if (code === 'RAG_UNAVAILABLE') {
    // Powód z gatewaya („podręcznik nie jest jeszcze zaindeksowany", „indeks
    // zbudowano innym modelem") mówi MG, co zrobić — kod sam w sobie nie mówi nic.
    return detail
      ? `Przeszukanie podręcznika nieudane: ${detail}`
      : 'Podręcznik nie jest zaindeksowany — kliknij „Zaindeksuj podręcznik".';
  }
  return refusalText(code, RULES_REFUSALS) ?? aiErrorText(code, detail);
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
  return fetchInto<AiStatus>('ai:refresh', (data) => {
    useAiStore.getState().setStatus(data);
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
  return fetchInto<RulesIndexStatus>('rules:status', (data) => {
    useRulesStore.getState().setStatus(data);
  });
}

/** Uruchamia indeksowanie podręcznika po stronie gatewaya (MG). */
export function indexRulebook(): Promise<RulesIndexStatus | null> {
  return fetchInto<RulesIndexStatus>('rules:index', (data) => {
    useRulesStore.getState().setStatus(data);
  });
}

/** Baza wiedzy kampanii (MG). Wołane przy wejściu w zakładkę, nie w `state:sync`. */
export function fetchKnowledge(): Promise<KnowledgeSyncPayload | null> {
  return fetchInto<KnowledgeSyncPayload>('knowledge:list', (data) => {
    useKnowledgeStore.getState().replaceAll(data.entries, data.index);
  });
}

export const saveKnowledgeEntry = (payload: KnowledgeUpsertPayload) =>
  emitSceneAck<KnowledgeEntryView>('knowledge:upsert', payload);

export const deleteKnowledgeEntry = (id: string) => emitSceneAck('knowledge:delete', { id });

/** Pełny przebieg indeksowania bazy wiedzy — dogania to, co się rozjechało. */
export const reindexKnowledge = () =>
  emitSceneAck<KnowledgeIndexStatus>('knowledge:reindex', undefined);
