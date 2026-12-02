import { create } from 'zustand';
import { CLINIC_WINDOW_KEY, useWindowStackStore } from './windowStackStore.js';

/**
 * Okno płatnego leczenia (etap 66h2): figura lekarza, od której je otwarto.
 * W składzie, jak oględziny (`sightingStore`), bo wejściem jest menu figury,
 * a okno żyje obok mapy. `null` — zamknięte.
 */
interface ClinicStoreState {
  doctorTokenId: string | null;
  open: (doctorTokenId: string) => void;
  close: () => void;
}

export const useClinicStore = create<ClinicStoreState>((set) => ({
  doctorTokenId: null,
  open: (doctorTokenId) => {
    useWindowStackStore.getState().raise(CLINIC_WINDOW_KEY);
    set({ doctorTokenId });
  },
  close: () => {
    useWindowStackStore.getState().drop(CLINIC_WINDOW_KEY);
    set({ doctorTokenId: null });
  },
}));
