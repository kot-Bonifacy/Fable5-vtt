import { create } from 'zustand';
import { REPAIR_SHOP_WINDOW_KEY, useWindowStackStore } from './windowStackStore.js';

/**
 * Okno płatnej naprawy (29.11): figura technika, od której je otwarto —
 * bliźniak `clinicStore`. `null` — zamknięte.
 */
interface RepairShopStoreState {
  techTokenId: string | null;
  open: (techTokenId: string) => void;
  close: () => void;
}

export const useRepairShopStore = create<RepairShopStoreState>((set) => ({
  techTokenId: null,
  open: (techTokenId) => {
    useWindowStackStore.getState().raise(REPAIR_SHOP_WINDOW_KEY);
    set({ techTokenId });
  },
  close: () => {
    useWindowStackStore.getState().drop(REPAIR_SHOP_WINDOW_KEY);
    set({ techTokenId: null });
  },
}));
