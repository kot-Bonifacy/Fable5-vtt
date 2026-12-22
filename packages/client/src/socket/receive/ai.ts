import type {
  AiAccessView,
  AiChunkBroadcast,
  AiDoneBroadcast,
  AiErrorBroadcast,
  AiQueueBroadcast,
  AiStatusBroadcast,
  RulesChunkBroadcast,
  RulesDoneBroadcast,
  RulesErrorBroadcast,
  RulesSourcesBroadcast,
} from '@vtt/shared';
import { useAiStore } from '../../stores/aiStore.js';
import { useJournalStore } from '../../stores/journalStore.js';
import { useOwnerAiStore } from '../../stores/ownerAiStore.js';
import { useRulesStore } from '../../stores/rulesStore.js';
import { aiErrorText, rulesErrorText } from '../ai.js';
import type { Wire } from './wire.js';

/** Stan AI, rozmowa z modelem i asystent zasad. */
export function registerAiEvents({ live, onPresented }: Wire): void {
  // AI status/streams are targeted, carry no seq and are never persisted —
  // the gateway is an external service, not game state.
  const ai = () => useAiStore.getState();
  onPresented('ai:status', (broadcast: AiStatusBroadcast) => {
    ai().setStatus(broadcast.status);
    // Gateway wrócił — zdejmij zdanie, które właśnie przestało być prawdą.
    // Dziennik trzyma swój błąd u siebie (nie w statusie z serwera), więc bez
    // tego „Brak połączenia z AI Gateway" wisiał w panelu do następnej akcji MG.
    if (broadcast.status.available) useJournalStore.getState().clearAiError();
  });
  // Prośba MG o AI właściciela (44d) — poza `seq`, jak status AI. Panel AI
  // (`ai-access:owner`) od etapu 53 słyszy tylko gniazdo administratora.
  live.on('ai-access:mine', (mine: AiAccessView) => useOwnerAiStore.getState().setMine(mine));
  onPresented('ai:queue', (broadcast: AiQueueBroadcast) =>
    ai().setQueuePosition(broadcast.requestId, broadcast.position),
  );
  onPresented('ai:chunk', (broadcast: AiChunkBroadcast) =>
    ai().appendChunk(broadcast.requestId, broadcast.kind, broadcast.text),
  );
  onPresented('ai:done', (broadcast: AiDoneBroadcast) =>
    ai().finishExchange(broadcast.requestId, broadcast.usage),
  );
  onPresented('ai:error', (broadcast: AiErrorBroadcast) =>
    ai().failExchange(broadcast.requestId, aiErrorText(broadcast.code, broadcast.detail)),
  );

  // Asystent zasad (etap 19a): fragmenty przychodzą PRZED odpowiedzią, więc MG
  // widzi źródła nawet wtedy, gdy generacja się urwie.
  const rules = () => useRulesStore.getState();
  onPresented('rules:sources', (broadcast: RulesSourcesBroadcast) =>
    rules().setSources(broadcast.requestId, broadcast.passages, broadcast.searchMs),
  );
  onPresented('rules:chunk', (broadcast: RulesChunkBroadcast) =>
    rules().appendChunk(broadcast.requestId, broadcast.kind, broadcast.text),
  );
  onPresented('rules:done', (broadcast: RulesDoneBroadcast) =>
    rules().finish(
      broadcast.requestId,
      broadcast.totalMs,
      broadcast.completionTokens,
      broadcast.retriedWithoutReasoning ?? false,
    ),
  );
  onPresented('rules:error', (broadcast: RulesErrorBroadcast) =>
    rules().fail(broadcast.requestId, rulesErrorText(broadcast.code, broadcast.detail)),
  );
}
