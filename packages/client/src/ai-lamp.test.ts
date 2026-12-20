import { describe, expect, it } from 'vitest';
import { offlineAiStatus, type AiStatus } from '@vtt/shared';
import { aiLampState, aiLampTip } from './ai-status.js';

const ready: AiStatus = { ...offlineAiStatus(), available: true, llama: 'ready' };

describe('lampka „Model” w górnej belce MG', () => {
  it('zielona przy gotowym modelu, pierścień przy wczytywaniu, szara bez modelu', () => {
    expect(aiLampState(ready, true)).toBe('on');
    expect(aiLampState({ ...offlineAiStatus(), llama: 'starting' }, true)).toBe('loading');
    expect(aiLampState(offlineAiStatus(), true)).toBe('off');
  });

  it('bez połączenia z serwerem stan modelu jest nieznany, nie zielony', () => {
    expect(aiLampState(ready, false)).toBe('off');
    expect(aiLampTip(ready, false)).toContain('stan nieznany');
  });

  it('podpowiedź mówi, dlaczego modelu nie ma i co wtedy robią zwierzęta', () => {
    expect(aiLampTip(offlineAiStatus(), true)).toBe(
      'Model językowy niedostępny: brak połączenia z gatewayem. Boty milczą, zwierzęta działają odruchowo.',
    );
    expect(aiLampTip({ ...offlineAiStatus(), reason: 'busy' }, true)).toContain(
      'AI zajęte przez inną sesję.',
    );
  });
});
