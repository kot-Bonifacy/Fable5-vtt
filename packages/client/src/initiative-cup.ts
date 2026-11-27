import type { CombatView } from '@vtt/shared';
import { useCombatStore } from './stores/combatStore.js';
import { useRollStore, type PendingInitiative } from './stores/rollStore.js';

/**
 * Kubek inicjatywy, który stracił przedmiot (zaległość z 27.11, E2E
 * „Reklamacji”).
 *
 * `CombatBar` ładuje graczowi rzut inicjatywy, gdy jego uczestnik jej nie ma.
 * Jeśli MG wpisze liczbę ręcznie (`combat:set-initiative`) albo walka zniknie,
 * kubek zostawał załadowany — a w drabince trybów kubka inicjatywa wygrywa
 * z wezwaniem, więc gracz nie widział wezwania do Wyścigu ani żadnego innego,
 * póki nie nacisnął `Esc`.
 */
export function initiativeCupStale(
  pending: PendingInitiative | null,
  combat: CombatView | null,
): boolean {
  if (!pending) return false;
  if (!combat) return true;
  const combatant = combat.combatants.find((row) => row.id === pending.combatantId);
  return !combatant || combatant.initiative !== null;
}

/** Zdejmuje z kubka sam rzut inicjatywy; inny ładunek kubka zostaje. */
function dropStaleInitiative(): void {
  const { initiative } = useRollStore.getState();
  if (initiativeCupStale(initiative, useCombatStore.getState().combat)) {
    useRollStore.setState({ initiative: null });
  }
}

/**
 * Pilnuje kubka przez całe życie klienta — nie w `CombatBar`, bo ten znika
 * razem z walką, a właśnie koniec walki też unieważnia rzut. Zwraca wyłącznik
 * (dla testów).
 */
export function installInitiativeCupWatch(): () => void {
  const stopCombat = useCombatStore.subscribe(dropStaleInitiative);
  const stopRoll = useRollStore.subscribe((state, previous) => {
    if (state.initiative !== previous.initiative) dropStaleInitiative();
  });
  return () => {
    stopCombat();
    stopRoll();
  };
}
