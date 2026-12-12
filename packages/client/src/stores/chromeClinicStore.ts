import { create } from 'zustand';
import type { CpredChromeService, CyberwareInstallSpot } from '@vtt/shared';
import { CHROME_CLINIC_WINDOW_KEY, useWindowStackStore } from './windowStackStore.js';

/**
 * Okno „🦾 Cyborgizacje…” (etap 77c): figura Medyka z Chirurgią, od której je
 * otwarto, i — gdy wejściem nie było menu figury — na czym się otwiera.
 * Bliźniak `clinicStore`. `null` — zamknięte.
 */
export interface ChromeClinicFocus {
  /** Pacjent — karta, z której przyszło „+”, „Wyjmij u Medyka…” albo wiersz z plecaka. */
  characterId?: string;
  tab?: CpredChromeService;
  /** „+” z sylwetki: półka i plecak zawężone do tego miejsca. */
  spot?: CyberwareInstallSpot;
  /** „Wyjmij u Medyka…”: wiersz cyborgizacji zaznaczony na zakładce Wyjęcie. */
  rowId?: string;
  /**
   * Etap 84d: dokładne `CpredChromeItem.id` do zaznaczenia po otwarciu z karty
   * postaci (`gear:<entryId>` na `backpack` albo `clean:<rowId>` na `clean`).
   */
  itemId?: string;
}

interface ChromeClinicStoreState {
  surgeonTokenId: string | null;
  focus: ChromeClinicFocus;
  /** Rośnie z każdym otwarciem — okno ustawia się na nowo nawet przy tej samej figurze. */
  nonce: number;
  open: (surgeonTokenId: string, focus?: ChromeClinicFocus) => void;
  setSpot: (spot: CyberwareInstallSpot) => void;
  clearSpot: () => void;
  close: () => void;
}

export const useChromeClinicStore = create<ChromeClinicStoreState>((set) => ({
  surgeonTokenId: null,
  focus: {},
  nonce: 0,
  open: (surgeonTokenId, focus = {}) => {
    useWindowStackStore.getState().raise(CHROME_CLINIC_WINDOW_KEY);
    set((state) => ({ surgeonTokenId, focus, nonce: state.nonce + 1 }));
  },
  setSpot: (spot) =>
    set((state) => ({
      focus: { ...state.focus, spot },
    })),
  clearSpot: () =>
    set((state) => {
      const { spot: _spot, ...rest } = state.focus;
      return { focus: rest };
    }),
  close: () => {
    useWindowStackStore.getState().drop(CHROME_CLINIC_WINDOW_KEY);
    set({ surgeonTokenId: null, focus: {} });
  },
}));
