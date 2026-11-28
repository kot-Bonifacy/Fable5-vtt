import { create } from 'zustand';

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
  open: (doctorTokenId) => set({ doctorTokenId }),
  close: () => set({ doctorTokenId: null }),
}));
