import { describe, expect, it } from 'vitest';
import { useLightStore } from './lightStore.js';

describe('lightStore — „Stoisz w świetle” (etap 75d)', () => {
  it('trzyma poziom światła pod własnymi figurami i nie podmienia mapy bez zmiany', () => {
    const store = useLightStore.getState();
    store.setVisionLight(null, [], [{ tokenId: 'a', level: 2 }]);
    const first = useLightStore.getState().standing;
    expect(first.get('a')).toBe(2);
    // Ta sama treść (klatka marszu) — ten sam obiekt, żetony się nie przerysują.
    store.setVisionLight(null, [], [{ tokenId: 'a', level: 2 }]);
    expect(useLightStore.getState().standing).toBe(first);
    store.setVisionLight(null, [], [{ tokenId: 'a', level: 1 }]);
    expect(useLightStore.getState().standing.get('a')).toBe(1);
    // Stary serwer bez pola i jasna scena — pusto.
    store.setVisionLight(null, []);
    expect(useLightStore.getState().standing.size).toBe(0);
  });
});
