import { create } from 'zustand';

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
  open: (techTokenId) => set({ techTokenId }),
  close: () => set({ techTokenId: null }),
}));
