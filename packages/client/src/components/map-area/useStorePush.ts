import { useEffect } from 'react';
import type { MapRenderer } from '../../map/MapRenderer.js';
import type { MapHandle } from './map-ref.js';

/** Magazyn (albo jego wycinek — `only`), którego zmiana budzi renderer. */
interface StoreSource {
  subscribe(listener: () => void): () => void;
}

/** Tylko zmiana wskazanego pola: reszta magazynu rusza się częściej, niż mapa potrzebuje. */
export function only<T>(
  store: { subscribe(listener: (state: T, previous: T) => void): () => void },
  pick: (state: T) => unknown,
): StoreSource {
  return {
    subscribe: (listener) =>
      store.subscribe((state, previous) => {
        if (pick(state) !== pick(previous)) listener();
      }),
  };
}

/**
 * Stan z magazynów do renderera **z pominięciem Reacta**: raz, gdy mapa wstanie,
 * i po każdej zmianie źródła. Figury jadą 20 razy na sekundę, a drzewo
 * komponentów się przy tym nie renderuje.
 *
 * `redo` powtarza zapis i podpięcie po zmianie wartości z Reacta. Warstwom, które
 * podają tu scenę, chodzi o kolejność: `setScene` (`useSceneView`) biegnie w
 * efekcie, więc **po** subskrypcjach, i to po nim warstwa ma zapisać swoje.
 *
 * Co daje `push`, liczy się w chwili wywołania — `push` i `sources` nie są
 * zależnościami efektu.
 */
export function useStorePush(
  map: MapHandle,
  push: (renderer: MapRenderer) => void,
  sources: readonly StoreSource[],
  redo?: unknown,
): void {
  useEffect(() => {
    if (!map.ready) return;
    const run = () => {
      if (map.ref.current) push(map.ref.current);
    };
    run();
    const stops = sources.map((source) => source.subscribe(run));
    return () => {
      for (const stop of stops) stop();
    };
  }, [map.ready, redo]);
}
