import { create } from 'zustand';
import { RADAR_PING_MS, type RadarPingBroadcast } from '@vtt/shared';

/**
 * Piki Radaru/Sonaru widza (etap 79h1, G10) — strzałka przy jego figurze na
 * kilka sekund. Dostaje je tylko gracz, który prowadzi figurę z radarem;
 * mapa rysuje każdy pik raz (`id`) i sama go gasi.
 */
export interface RadarPing {
  id: number;
  sceneId: string;
  tokenId: string;
  angleDeg: number;
  /** `Date.now()` przyjścia — od niego liczy się gaśnięcie. */
  at: number;
}

interface RadarStoreState {
  pings: RadarPing[];
  addPing: (broadcast: RadarPingBroadcast, now: number) => void;
  clear: () => void;
}

let nextId = 1;

export const useRadarStore = create<RadarStoreState>((set) => ({
  pings: [],
  addPing: (broadcast, now) =>
    set((state) => ({
      pings: [
        ...state.pings.filter((ping) => now - ping.at < RADAR_PING_MS),
        {
          id: nextId++,
          sceneId: broadcast.sceneId,
          tokenId: broadcast.tokenId,
          angleDeg: broadcast.angleDeg,
          at: now,
        },
      ],
    })),
  clear: () => set({ pings: [] }),
}));
