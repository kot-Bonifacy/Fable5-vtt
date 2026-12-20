import type { CreatureBrainError, CreatureDecision } from '@vtt/shared';
import {
  CREATURE_BRAIN_ERROR_LABELS,
  CREATURE_BRAIN_MAX_TOKENS,
  CREATURE_BRAIN_TEMPERATURE,
  CREATURE_BRAIN_TIMEOUT_MS,
} from '@vtt/shared';
import type { AiChatRequest } from '../ai/gateway.js';
import { campaignAi } from './ai.js';
import { botFailureText } from './bot-runtime.js';
import type { RealtimeDeps } from './registry.js';

/** Co oddał model — albo dlaczego nic (`decision: null` i zdanie dla MG). */
export interface AnimalAnswer<D = CreatureDecision> {
  decision: D | null;
  detail?: string;
  error: CreatureBrainError | null;
  raw: string;
  retried: boolean;
  tookMs: number;
}

/** Odpowiedź po sprawdzeniu: decyzja albo kod błędu do poprawki. */
type AnimalParse<D> = { ok: true; decision: D } | { ok: false; error: CreatureBrainError };

/**
 * Pytanie mózgu psa do modelu z jedną poprawką — wspólne dla tury w walce (83d),
 * spotkania poza nią (83e), huku (88a) i inicjatywy w spokoju (88c, własny
 * kształt decyzji). Nigdy nie rzuca: brama zamknięta, gateway padł, limit czasu
 * i druga zła odpowiedź oddają `decision: null`, a wołający gra odruchem.
 */
export async function askAnimal<D = CreatureDecision>(
  deps: RealtimeDeps,
  input: {
    campaignId: string;
    botId: string;
    prompt: { system: string; user: string };
    schema: Record<string, unknown>;
    parse: (raw: string) => AnimalParse<D>;
    signal: AbortSignal;
  },
): Promise<AnimalAnswer<D>> {
  const { campaignId, botId, prompt, parse } = input;
  const started = Date.now();
  const ask = async (extra: string): Promise<{ raw: string; failure?: string }> => {
    const request: AiChatRequest = {
      messages: [
        { role: 'system', content: prompt.system },
        { role: 'user', content: extra ? `${prompt.user}\n\n${extra}` : prompt.user },
      ],
      purpose: 'npc',
      botId,
      reasoning: false,
      maxTokens: CREATURE_BRAIN_MAX_TOKENS,
      temperature: CREATURE_BRAIN_TEMPERATURE,
      jsonSchema: input.schema,
    };
    const limit = AbortSignal.timeout(CREATURE_BRAIN_TIMEOUT_MS);
    const signal = AbortSignal.any([input.signal, limit]);
    let raw = '';
    try {
      for await (const event of campaignAi(deps, campaignId).streamChat(request, signal)) {
        if (event.type === 'delta') raw += event.text;
        if (event.type === 'error') {
          return { raw, failure: botFailureText(event.code, event.detail) };
        }
      }
    } catch (error) {
      if (input.signal.aborted) return { raw, failure: 'Psa wstrzymano.' };
      if (limit.aborted) {
        return { raw, failure: `Model nie odpowiedział w ${CREATURE_BRAIN_TIMEOUT_MS / 1000} s.` };
      }
      deps.log.warn({ err: error, botId }, 'animal decision failed');
      return { raw, failure: 'Model nie odpowiedział.' };
    }
    return { raw };
  };
  const answer = (
    rest: Pick<AnimalAnswer<D>, 'decision' | 'error' | 'raw' | 'retried'> & { detail?: string },
  ): AnimalAnswer<D> => ({ ...rest, tookMs: Date.now() - started });

  if (!campaignAi(deps, campaignId).getStatus().available) {
    return answer({
      decision: null,
      detail: 'Model jest niedostępny.',
      error: null,
      raw: '',
      retried: false,
    });
  }
  const first = await ask('');
  if (first.failure) {
    return answer({
      decision: null,
      detail: first.failure,
      error: null,
      raw: first.raw,
      retried: false,
    });
  }
  const parsed = parse(first.raw);
  if (parsed.ok) {
    return answer({ decision: parsed.decision, error: null, raw: first.raw, retried: false });
  }
  const second = await ask(
    `Poprzednia odpowiedź została odrzucona: ${CREATURE_BRAIN_ERROR_LABELS[parsed.error]}` +
      ' Odpowiedz jeszcze raz, wyłącznie obiektem JSON zgodnym ze schematem.',
  );
  const raw = `${first.raw}\n---\n${second.raw}`;
  if (second.failure) {
    return answer({
      decision: null,
      detail: second.failure,
      error: parsed.error,
      raw,
      retried: true,
    });
  }
  const again = parse(second.raw);
  return again.ok
    ? answer({ decision: again.decision, error: parsed.error, raw, retried: true })
    : answer({
        decision: null,
        detail: CREATURE_BRAIN_ERROR_LABELS[again.error],
        error: again.error,
        raw,
        retried: true,
      });
}
