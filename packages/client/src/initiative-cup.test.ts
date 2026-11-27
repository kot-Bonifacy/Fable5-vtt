import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CombatView } from '@vtt/shared';
import { initiativeCupStale, installInitiativeCupWatch } from './initiative-cup.js';
import { useCombatStore } from './stores/combatStore.js';
import { useRollStore } from './stores/rollStore.js';

/**
 * Zaległość 27.11 (E2E „Reklamacji”): kubek inicjatywy załadowany po starcie
 * walki zostawał po ręcznym wpisie MG i zasłaniał wezwanie do Wyścigu.
 */
const combat = (initiative: number | null): CombatView =>
  ({
    id: 'c',
    sceneId: 's',
    round: 1,
    activeCombatantId: null,
    combatants: [{ id: 'koleina', tokenId: 'k', initiative }],
  }) as unknown as CombatView;
const pending = { combatantId: 'koleina', name: 'Koleina', tokenId: 'k' };

describe('initiativeCupStale', () => {
  it('pusty kubek nigdy nie jest nieaktualny', () => {
    expect(initiativeCupStale(null, combat(7))).toBe(false);
  });

  it('rzut czeka, póki uczestnik nie ma liczby', () => {
    expect(initiativeCupStale(pending, combat(null))).toBe(false);
  });

  it('liczba od MG, zdjęty uczestnik albo koniec walki unieważniają rzut', () => {
    expect(initiativeCupStale(pending, combat(18))).toBe(true);
    expect(initiativeCupStale({ ...pending, combatantId: 'inny' }, combat(null))).toBe(true);
    expect(initiativeCupStale(pending, null)).toBe(true);
  });
});

describe('installInitiativeCupWatch', () => {
  let stop: () => void;
  beforeEach(() => {
    useCombatStore.setState({ combat: null });
    useRollStore.getState().clearCup();
    stop = installInitiativeCupWatch();
  });
  afterEach(() => stop());

  it('wpis MG zdejmuje rzut z kubka', () => {
    useCombatStore.getState().setCombat(combat(null));
    useRollStore.getState().loadInitiativeCup(pending);
    expect(useRollStore.getState().initiative).toEqual(pending);
    useCombatStore.getState().setCombat(combat(18));
    expect(useRollStore.getState().initiative).toBeNull();
  });

  it('koniec walki zdejmuje rzut z kubka', () => {
    useCombatStore.getState().setCombat(combat(null));
    useRollStore.getState().loadInitiativeCup(pending);
    useCombatStore.getState().setCombat(null);
    expect(useRollStore.getState().initiative).toBeNull();
  });

  it('rzut załadowany po wpisie MG nie zostaje ani chwili', () => {
    useCombatStore.getState().setCombat(combat(18));
    useRollStore.getState().loadInitiativeCup(pending);
    expect(useRollStore.getState().initiative).toBeNull();
  });

  it('inny ładunek kubka zostaje nietknięty', () => {
    useCombatStore.getState().setCombat(combat(18));
    useRollStore.getState().loadAttackCup({
      characterName: 'Brzytwa',
      targetName: 'Wektor',
      title: 'Ciężki pistolet → Wektor',
    } as never);
    useCombatStore.getState().setCombat(null);
    expect(useRollStore.getState().attack).not.toBeNull();
  });
});
