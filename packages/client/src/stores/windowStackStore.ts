import { create } from 'zustand';

/**
 * Kto stoi na wierzchu: karty postaci i okno „Wymiana” (02.12.2026, zlecenie
 * MG: „karta postaci otwarta w trakcie zakupów u Piotrówny”).
 *
 * Do tej pory karty brały `300 + miejsce w openSheets`, a „Wymiana”, klinika
 * i warsztat stałe 330, więc sklep zawsze przykrywał kartę i klik w kartę nic
 * nie zmieniał. Teraz wszystkie te okna dzielą jedną kolejkę: ostatnio
 * otwarte albo kliknięte okno jest na wierzchu, jak w Foundry.
 *
 * Klucze: `sheet:<id karty>`, `exchange`, `clinic`, `repairshop` i `chromeclinic`. Warstwa
 * trzyma się przedziału 300–319, czyli tam, gdzie karty stały dotąd: pod
 * handoutami (320+), dymkiem rzeczy ze sklepu (331) i oknami rzutu (400).
 */

export const WINDOW_LAYER_BASE = 300;
const WINDOW_LAYER_SPAN = 20;

export const EXCHANGE_WINDOW_KEY = 'exchange';
/** Płatne leczenie (66h2) i płatna naprawa (29.11) — bliźniacze okna u NPC-a. */
export const CLINIC_WINDOW_KEY = 'clinic';
export const REPAIR_SHOP_WINDOW_KEY = 'repairshop';
/** Etap 77c: „🦾 Cyborgizacje…” przy figurze Medyka z Chirurgią. */
export const CHROME_CLINIC_WINDOW_KEY = 'chromeclinic';

export function sheetWindowKey(characterId: string): string {
  return `sheet:${characterId}`;
}

interface WindowStackState {
  /** Od spodu do wierzchu. */
  order: string[];
  raise: (key: string) => void;
  drop: (key: string) => void;
}

export const useWindowStackStore = create<WindowStackState>((set, get) => ({
  order: [],
  raise: (key) => {
    const { order } = get();
    if (order.at(-1) === key) return;
    set({ order: [...order.filter((other) => other !== key), key] });
  },
  drop: (key) => {
    const { order } = get();
    if (!order.includes(key)) return;
    set({ order: order.filter((other) => other !== key) });
  },
}));

/** `z-index` okna o tym kluczu; okno spoza kolejki ląduje na spodzie warstwy. */
export function windowLayer(order: readonly string[], key: string): number {
  const rank = Math.max(0, order.indexOf(key));
  return WINDOW_LAYER_BASE + Math.min(rank, WINDOW_LAYER_SPAN - 1);
}

export function useWindowLayer(key: string): number {
  return useWindowStackStore((state) => windowLayer(state.order, key));
}
