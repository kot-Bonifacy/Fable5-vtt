import {
  CPRED_ACTION_JUMP,
  CPRED_ACTION_RUN,
  CPRED_ACTION_SNEAK,
  type CpredHotbarSlot,
} from '@vtt/shared';

/**
 * Akcje, po które sięga się co turę (etap 69, decyzja MG z 10.11): dostają
 * średni kafel z nazwą. Reszta katalogu to małe przyciski z samą ikoną —
 * nazwa i koszt wychodzą po najechaniu. Podział jest sprawą wyglądu, więc
 * mieszka tu, nie w `shared`.
 */
const MEDIUM_ACTION_IDS: ReadonlySet<string> = new Set([
  CPRED_ACTION_RUN,
  CPRED_ACTION_JUMP,
  CPRED_ACTION_SNEAK,
]);

export function isMediumAction(slot: CpredHotbarSlot): boolean {
  return slot.kind === 'action' && MEDIUM_ACTION_IDS.has(slot.actionId);
}
