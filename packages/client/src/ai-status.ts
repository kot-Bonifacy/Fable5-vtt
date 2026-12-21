import type { AiStatus } from '@vtt/shared';
import { aiAccessReasonOfText, aiAccessReasonText } from '@vtt/shared';
import { useAiStore } from './stores/aiStore.js';

/**
 * Dlaczego AI nie odpowiada tej kampanii (etap 44d) — zdanie bramy AI
 * właściciela albo null, gdy to zwykły stan gatewaya.
 *
 * Odmowa gniazda niesie sam kod `AI_UNAVAILABLE`, więc powód czyta się ze
 * statusu (`reason`, tylko u MG); błąd strumienia niesie gotowe zdanie
 * w `detail`. Gracz powodu nie dostaje — dla niego to po prostu „niedostępne”.
 */
export function aiAccessSentence(detail?: string): string | null {
  if (detail && aiAccessReasonOfText(detail)) return detail;
  const reason = useAiStore.getState().status.reason;
  return reason && reason !== 'offline' ? aiAccessReasonText(reason) : null;
}

/** `AI_UNAVAILABLE` po polsku: powód bramy albo zdanie wołającego o gatewayu. */
export function aiUnavailableMessage(fallback: string, detail?: string): string {
  return aiAccessSentence(detail) ?? fallback;
}

/** Plakietka stanu botów w panelach MG: „boty dostępne”, „AI zajęte”, „boty offline”. */
export function aiBadgeText(status: AiStatus): string {
  if (status.available) return 'boty dostępne';
  switch (status.reason) {
    case 'busy':
      return 'AI zajęte';
    case 'no-consent':
    case 'sharing-off':
    case 'session-off':
      return 'AI niedostępne';
    default:
      return 'boty offline';
  }
}

/** Zdanie pod plakietką — tylko gdy powodem jest AI właściciela, nie gateway. */
export function aiReasonLine(status: AiStatus): string | null {
  if (status.available || !status.reason || status.reason === 'offline') return null;
  return aiAccessReasonText(status.reason);
}

/** Stan silnika LLM po ludzku — linia diagnostyki w Panelu AI i podpowiedź lampki „Model”. */
export function llamaLabel(status: AiStatus): string {
  switch (status.llama) {
    case 'ready':
      return 'model gotowy';
    case 'external':
      return 'model gotowy (proces zewnętrzny)';
    case 'starting':
      return 'model się wczytuje…';
    case 'unhealthy':
      return 'model nie odpowiada';
    case 'stopped':
      return 'model zatrzymany';
    case 'unreachable':
      return 'brak połączenia z gatewayem';
  }
}

/**
 * Lampka „Model” w górnej belce MG: zielona, gdy boty i mózg psa mają model,
 * pusty pierścień, gdy model się wczytuje, szara, gdy go nie ma (pies gra wtedy
 * odruchem — to zwykły stan, nie awaria, więc bez czerwieni).
 */
export function aiLampState(status: AiStatus, connected: boolean): 'on' | 'loading' | 'off' {
  if (!connected) return 'off';
  if (status.available) return 'on';
  return status.llama === 'starting' ? 'loading' : 'off';
}

/** Podpowiedź lampki — co z modelem i dlaczego, jednym zdaniem. */
export function aiLampTip(status: AiStatus, connected: boolean): string {
  if (!connected) return 'Model językowy: stan nieznany — brak połączenia z serwerem.';
  if (status.available) return `Model językowy podłączony: ${llamaLabel(status)}.`;
  const why = aiReasonLine(status) ?? `${llamaLabel(status)}.`;
  return `Model językowy niedostępny: ${why} Boty milczą, zwierzęta działają odruchowo.`;
}
