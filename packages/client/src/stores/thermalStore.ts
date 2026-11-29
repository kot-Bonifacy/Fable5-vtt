import { create } from 'zustand';
import type {
  StateSyncPayload,
  ThermalBlip,
  ThermalSyncBroadcast,
  ThermalTokenHeat,
} from '@vtt/shared';
import { nextThermalGhosts, type GhostClock, type ThermalGhost } from '../map/thermal-ghosts.js';

/**
 * Obraz termowizji widza (etap 75b): sygnatury ciepła, ciepło figur widzianych
 * wprost i „?” po sygnaturach, które zniknęły. Dostaje go tylko gracz, który
 * sam prowadzi figurę z termowizją — u każdego innego listy są puste.
 */
interface ThermalStoreState {
  blips: ThermalBlip[];
  heat: ThermalTokenHeat[];
  ghosts: ThermalGhost[];

  applySync: (payload: StateSyncPayload) => void;
  setThermal: (broadcast: ThermalSyncBroadcast, clock: GhostClock) => void;
  setGhosts: (ghosts: ThermalGhost[]) => void;
}

export const useThermalStore = create<ThermalStoreState>((set) => ({
  blips: [],
  heat: [],
  ghosts: [],

  // Zrzut stanu to nowy początek (scena, przeładowanie) — bez starych „?”.
  applySync: (payload) =>
    set({ blips: payload.thermal?.blips ?? [], heat: payload.thermal?.heat ?? [], ghosts: [] }),

  setThermal: (broadcast, clock) =>
    set((state) => ({
      blips: broadcast.blips,
      heat: broadcast.heat,
      ghosts: nextThermalGhosts(state.ghosts, state.blips, broadcast.blips, clock),
    })),

  setGhosts: (ghosts) => set({ ghosts }),
}));
