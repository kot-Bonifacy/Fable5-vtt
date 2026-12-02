import { beforeEach, describe, expect, it } from 'vitest';
import { useCharacterStore } from './stores/characterStore.js';
import { useExchangeStore } from './stores/exchangeStore.js';
import {
  EXCHANGE_WINDOW_KEY,
  WINDOW_LAYER_BASE,
  sheetWindowKey,
  useWindowStackStore,
  windowLayer,
} from './stores/windowStackStore.js';

/** Karta postaci i „Wymiana” naraz (02.12.2026, zlecenie MG). */

function layerOf(key: string): number {
  return windowLayer(useWindowStackStore.getState().order, key);
}

describe('kolejka okien: karta postaci i „Wymiana”', () => {
  beforeEach(() => {
    useWindowStackStore.setState({ order: [] });
    useExchangeStore.setState({ window: null, trades: {} });
    useCharacterStore.setState({
      openSheets: [],
      characters: {
        a: { id: 'a' } as never,
        b: { id: 'b' } as never,
      },
    });
  });

  it('karta otwarta w trakcie zakupów staje nad sklepem, klik w sklep wyciąga go z powrotem', () => {
    useExchangeStore.getState().openWindow('a', { selected: 'merchant:m1' });
    useCharacterStore.getState().openSheet('a');
    expect(layerOf(sheetWindowKey('a'))).toBeGreaterThan(layerOf(EXCHANGE_WINDOW_KEY));

    useWindowStackStore.getState().raise(EXCHANGE_WINDOW_KEY);
    expect(layerOf(EXCHANGE_WINDOW_KEY)).toBeGreaterThan(layerOf(sheetWindowKey('a')));

    useCharacterStore.getState().focusSheet('a');
    expect(layerOf(sheetWindowKey('a'))).toBeGreaterThan(layerOf(EXCHANGE_WINDOW_KEY));
  });

  it('sklep otwarty nad kartą stoi na wierzchu, a zamknięta karta wypada z kolejki', () => {
    useCharacterStore.getState().openSheet('a');
    useCharacterStore.getState().openSheet('b');
    useExchangeStore.getState().openWindow('a');
    expect(layerOf(EXCHANGE_WINDOW_KEY)).toBeGreaterThan(layerOf(sheetWindowKey('b')));

    useCharacterStore.getState().closeSheet('b');
    expect(useWindowStackStore.getState().order).toEqual([
      sheetWindowKey('a'),
      EXCHANGE_WINDOW_KEY,
    ]);
  });

  it('warstwa zostaje pod handoutami (320) i dymkiem rzeczy (331)', () => {
    const order = Array.from({ length: 40 }, (_, index) => `sheet:${index}`);
    expect(windowLayer(order, 'sheet:0')).toBe(WINDOW_LAYER_BASE);
    expect(windowLayer(order, 'sheet:39')).toBeLessThan(320);
    expect(windowLayer(order, 'nieznane')).toBe(WINDOW_LAYER_BASE);
  });
});
