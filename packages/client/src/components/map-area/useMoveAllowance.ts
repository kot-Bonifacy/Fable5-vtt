import { useCallback, useEffect } from 'react';
import { type CombatView, ROLE_GM } from '@vtt/shared';
import type { MoveAllowance } from '../../map/MapRenderer.js';
import { useAuthStore } from '../../stores/authStore.js';
import { activeCombatantOf, useCombatStore } from '../../stores/combatStore.js';
import {
  operatedFigureOf,
  operatedMoveMetresLeft,
  operatedWalkRefusal,
} from '../../net-operated.js';
import { useSelectionStore } from '../../stores/selectionStore.js';
import { useNetRunStore } from '../../stores/netRunStore.js';
import type { MapRendererRef } from './map-ref.js';

/**
 * What is left of the acting participant's movement, as the reach circle needs
 * it. Only drawn for a token this user may actually drag: the GM sees it for
 * whoever is acting, a player only for their own.
 */
function moveAllowanceOf(
  combat: CombatView | null,
  userId: string | null,
  isGm: boolean,
  selectedTokenId: string | null = null,
): MoveAllowance | null {
  // Etap 70c: zaznaczony przejęty dron jedzie z metrów aktywacji urządzenia,
  // a nie z budżetu tury aktywnego uczestnika (to tura netrunnera).
  const operated = isGm ? null : operatedFigureOf(selectedTokenId);
  if (operated && combat && combat.round >= 1) {
    const metresLeft = operatedMoveMetresLeft(operated);
    if (metresLeft === null || operatedWalkRefusal(operated, combat)) return null;
    return { tokenId: operated.figure.tokenId, metresLeft, costFactor: 1, enforced: true };
  }
  const active = activeCombatantOf(combat);
  const distance = active?.turn?.distance;
  // Uczestnik bez figury (Czarny LOD z 26c) nie chodzi po mapie.
  if (!active || !distance || !active.tokenId) return null;
  if (!isGm && active.ownerId !== userId) return null;
  return {
    tokenId: active.tokenId,
    metresLeft: Math.max(0, distance.max - distance.used),
    costFactor: distance.hard ? 2 : 1,
    // The GM is never refused a move — going past the budget is logged as
    // „poza budżetem" and happens (stage 14b) — so their route is drawn against
    // the budget but never cut by it. Since 19.10.2026 the server asks before
    // an NPC's drop goes past it (`combat:overspend-ask`).
    enforced: !isGm,
    // The second reach band: how much further this turn goes if the trade the
    // system offers is taken (CP RED: the Action spent on „Bieg"). The name
    // comes with the number, because the core has no business knowing it.
    ...(distance.extra && distance.extra.max > 0
      ? {
          extraMetres: distance.extra.max,
          extraLabel: distance.extra.label,
          ...(distance.extra.hint ? { extraHint: distance.extra.hint } : {}),
        }
      : {}),
  };
}

/** Ile metrów zostało figurze w tej turze — krąg zasięgu na mapie. */
export function useMoveAllowance(rendererRef: MapRendererRef, ready: boolean): void {
  // The reach circle follows the tracker: every spent metre comes back as a
  // fresh budget, so the ring shrinks as the token walks (stage 14c).
  const pushMoveAllowance = useCallback(() => {
    const state = useCombatStore.getState();
    const user = useAuthStore.getState().user;
    const isGm = user?.role === ROLE_GM;
    const allowance = moveAllowanceOf(
      state.combat,
      user?.id ?? null,
      isGm,
      useSelectionStore.getState().tokenId,
    );
    rendererRef.current?.setMoveAllowance(allowance && { ...allowance, showReach: isGm });
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushMoveAllowance();
    const unsubCombat = useCombatStore.subscribe(pushMoveAllowance);
    // Etap 70c: zasięg przejętego drona zależy od zaznaczenia i od księgi runu.
    const unsubSelection = useSelectionStore.subscribe((state, previous) => {
      if (state.tokenId !== previous.tokenId) pushMoveAllowance();
    });
    const unsubRuns = useNetRunStore.subscribe((state, previous) => {
      if (state.runs !== previous.runs) pushMoveAllowance();
    });
    return () => {
      unsubCombat();
      unsubSelection();
      unsubRuns();
    };
  }, [ready, pushMoveAllowance]);
}
