import { useEffect } from 'react';
import { evasionCallKey } from '../../attack-evasion-call.js';
import { useRollStore } from '../../stores/rollStore.js';
import type { CupMode } from './cup-mode.js';

/**
 * `Esc` puts a loaded check back on the shelf (as long as we are not mid-shake).
 * Unik i obrażenia przed Inicjatywą (etap 82) odkłada same, bez niej.
 */
export function useCupEscape(mode: CupMode, shaking: boolean): void {
  const damageCallId = mode.kind === 'damage' ? mode.messageId : null;
  const dodgeCallKey = mode.kind === 'dodge' ? evasionCallKey(mode.call) : null;
  const loaded = 'pending' in mode && mode.kind !== 'damage' ? mode.pending : null;

  // Wezwanie do Uniku nie jest ładunkiem kubka, więc nie zeruje licznika samo:
  // punkty nastawione pod jeden atak nie mają przejść na następny.
  useEffect(() => {
    useRollStore.getState().setCupLuck(0);
  }, [dodgeCallKey]);

  useEffect(() => {
    if (shaking || (damageCallId === null && dodgeCallKey === null && !loaded)) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const rolls = useRollStore.getState();
      if (damageCallId !== null) rolls.skipDamageCall(damageCallId);
      else if (dodgeCallKey !== null) rolls.skipEvasionCall(dodgeCallKey);
      else rolls.clearCup();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [damageCallId, dodgeCallKey, loaded, shaking]);
}
