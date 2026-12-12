import { describe, expect, it } from 'vitest';
import type { RollAttackMeta } from '@vtt/shared';
import { animalRefusalText } from './animal-errors.js';
import { attackAwaitsDamage } from './attack-damage-call.js';
import { orderSentence } from './components/HudAnimalOrders.js';
import { useAnimalTurnStore } from './stores/animalTurnStore.js';

/** Etap 83d: belka psa — zdanie o rozkazie, odliczanie tury i obrażenia serwera. */

describe('zdanie o rozkazie', () => {
  it('mówi o celu, posłuszeństwie i ciszy', () => {
    expect(orderSentence(null, false, undefined)).toBe('bez rozkazu');
    expect(orderSentence(null, true, undefined)).toBe('bez rozkazu · cicho');
    expect(orderSentence({ kind: 'attack', targetId: 't1', obeys: true }, false, 'Ganger')).toBe(
      'Bierz go → Ganger',
    );
    expect(orderSentence({ kind: 'attack', targetId: 't1', obeys: false }, false, undefined)).toBe(
      'Bierz go → poza wzrokiem — nie słucha',
    );
  });
});

describe('tura psa', () => {
  const turn = { characterId: 'c1', tokenId: 't1', name: 'Reks' };
  it('liczy koniec odliczania od odbioru i znika po turze', () => {
    const before = Date.now();
    useAnimalTurnStore.getState().apply({ ...turn, phase: 'waiting', remainingMs: 5_000 });
    const waiting = useAnimalTurnStore.getState().turns.c1!;
    expect(waiting.endsAt).toBeGreaterThanOrEqual(before + 5_000);
    useAnimalTurnStore.getState().apply({ ...turn, phase: 'held' });
    expect(useAnimalTurnStore.getState().turns.c1).toEqual({ ...turn, phase: 'held' });
    useAnimalTurnStore.getState().apply({ ...turn, phase: 'done' });
    expect(useAnimalTurnStore.getState().turns.c1).toBeUndefined();
  });
});

describe('kubek i odmowy', () => {
  it('o obrażenia samodzielnego psa nie woła niczyj kubek', () => {
    const attack = { system: {}, label: '', detail: '', hit: true, damageNotation: '2k6' };
    expect(attackAwaitsDamage(attack as RollAttackMeta)).toBe(true);
    expect(attackAwaitsDamage({ ...attack, autoDamage: true } as RollAttackMeta)).toBe(false);
  });

  it('odmowy rozkazu nie mówią graczowi o „AI”', () => {
    for (const code of ['ANIMAL_MANUAL', 'ANIMAL_NO_OWNER', 'ANIMAL_BAD_TARGET', 'ANIMAL_DOWN']) {
      const text = animalRefusalText(code);
      expect(text).toBeTruthy();
      expect(text).not.toMatch(/\bAI\b/);
    }
  });
});
