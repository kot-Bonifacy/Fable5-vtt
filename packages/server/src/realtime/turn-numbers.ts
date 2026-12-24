import type { CombatRow, CombatantRow } from './combat-rows.js';
import { toCombatantView } from './combat-view.js';

/**
 * Tura i siatka w liczbach, tak jak czyta je bot i pies (etap 92j).
 */

export interface TurnBudgetNumbers {
  actionSpent: boolean;
  moveSpent: boolean;
  /** Metry zostałe w turze; null = system nie mierzy ruchu w metrach. */
  metresLeft: number | null;
  costFactor: number;
}

/** Budżet tury w liczbach, wyjęty z widoku trackera (14b/14c). */
export function budgetOf(combatant: CombatantRow, combat: CombatRow): TurnBudgetNumbers {
  const turn = toCombatantView(combatant, combat).turn;
  if (!turn) return { actionSpent: false, moveSpent: false, metresLeft: null, costFactor: 1 };
  const action = turn.resources.find((row) => row.id === 'action');
  const move = turn.resources.find((row) => row.id === 'move');
  const distance = turn.distance;
  return {
    actionSpent: action?.used === 1,
    moveSpent: (move?.used ?? 0) > 0,
    metresLeft: distance ? Math.max(0, distance.max - distance.used) : null,
    costFactor: distance?.hard === true ? 2 : 1,
  };
}

/** Przesunięcie siatki sprowadzone do jednej komórki, jak u klienta. */
export function normalizeOffset(offset: number, cell: number): number {
  if (!Number.isFinite(cell) || cell <= 0) return 0;
  const value = offset % cell;
  return value < 0 ? value + cell : value;
}
