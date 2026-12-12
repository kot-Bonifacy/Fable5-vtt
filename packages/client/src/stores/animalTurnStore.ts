import { create } from 'zustand';
import type { AnimalTurnState, StateSyncPayload } from '@vtt/shared';

/**
 * Tury psów w trybie „Samodzielnie” i celowanie rozkazem „Bierz go” (etap 83d).
 *
 * Serwer mówi, ile zostało z odliczania, a nie o której pies ruszy — zegary
 * maszyn się różnią, więc klient liczy koniec od chwili odbioru.
 */
export interface ClientAnimalTurn extends AnimalTurnState {
  /** `Date.now()` końca odliczania; tylko faza `waiting`. */
  endsAt?: number;
}

interface AnimalTurnStore {
  /** Po id karty psa. */
  turns: Readonly<Record<string, ClientAnimalTurn>>;
  /** Rozkaz „Bierz go” czeka na klik w figurę. */
  picking: { characterId: string; name: string } | null;

  applySync: (payload: StateSyncPayload) => void;
  apply: (state: AnimalTurnState) => void;
  startPicking: (characterId: string, name: string) => void;
  stopPicking: () => void;
}

function timed(state: AnimalTurnState): ClientAnimalTurn {
  return state.remainingMs === undefined
    ? state
    : { ...state, endsAt: Date.now() + state.remainingMs };
}

export const useAnimalTurnStore = create<AnimalTurnStore>((set) => ({
  turns: {},
  picking: null,

  applySync: (payload) =>
    set({
      turns: Object.fromEntries(
        (payload.animalTurns ?? []).map((state) => [state.characterId, timed(state)]),
      ),
    }),
  apply: (state) =>
    set((current) => {
      const turns = { ...current.turns };
      if (state.phase === 'done') delete turns[state.characterId];
      else turns[state.characterId] = timed(state);
      return { turns };
    }),
  startPicking: (characterId, name) => set({ picking: { characterId, name } }),
  stopPicking: () => set({ picking: null }),
}));
