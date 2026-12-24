import { useEffect, useState } from 'react';
import { currentHudContext, hudSignature, type HudContext } from '../../hud.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useChaseStore } from '../../stores/chaseStore.js';
import { useCombatStore } from '../../stores/combatStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { useNetRunStore } from '../../stores/netRunStore.js';
import { useSelectionStore } from '../../stores/selectionStore.js';
import { useTargetStore } from '../../stores/targetStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';

/**
 * Keeps a fresh `HudContext` without re-rendering on every frame of a march.
 *
 * The stores it watches change at pointer rate; what the panel *shows* changes
 * a few times a turn. `hudSignature` is the difference between the two.
 */
export function useHudContext(): HudContext {
  const [context, setContext] = useState<HudContext>(() => currentHudContext());

  useEffect(() => {
    let last = hudSignature(context);
    const refresh = () => {
      const next = currentHudContext();
      const signature = hudSignature(next);
      if (signature === last) return;
      last = signature;
      setContext(next);
    };
    refresh();
    const unsubs = [
      useSelectionStore.subscribe(refresh),
      useTokenStore.subscribe(refresh),
      useCombatStore.subscribe(refresh),
      useCharacterStore.subscribe(refresh),
      useCompendiumStore.subscribe(refresh),
      useAuthStore.subscribe(refresh),
      // Etap 65d2: magazynek broni pokładowej jedzie z widokiem auta.
      useChaseStore.subscribe(refresh),
      // Etap 69: trwały cel figury stoi na kaflu broni w ręku.
      useTargetStore.subscribe(refresh),
      // Etap 70b: przejęte urządzenia jadą z runem.
      useNetRunStore.subscribe(refresh),
    ];
    return () => {
      for (const unsub of unsubs) unsub();
    };
    // Mount-only on purpose: the closure reads the stores directly, so nothing
    // it needs can go stale, and re-subscribing on every render would undo the
    // whole point of comparing signatures.
  }, []);

  return context;
}
