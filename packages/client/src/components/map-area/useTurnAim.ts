import { useCallback, useEffect } from 'react';
import { type CombatView, CPRED_BLAST_SIDE_M, ROLE_GM } from '@vtt/shared';
import type { MapRenderer } from '../../map/MapRenderer.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { useCombatStore } from '../../stores/combatStore.js';
import { activeWeaponOf, type HudJump, useHudStore } from '../../stores/hudStore.js';
import { disarmJump } from '../../jump.js';
import { useSelectionStore } from '../../stores/selectionStore.js';
import {
  gmSteerLocked,
  gmTurnSteer,
  isTurnChangeInFight,
  playerTurnSteer,
} from '../../combat-steer.js';
import { notifyRefusal } from '../../notices.js';
import type { MapRendererRef } from './map-ref.js';

/** Runda i czyja tura — zmiana któregokolwiek to nowa tura przy stole. */
function turnKeyOf(combat: CombatView | null): string {
  return combat ? `${combat.round}:${combat.activeCombatantId ?? ''}` : '';
}

/**
 * Zmiana tury u MG (etap 50b): w turze NPC-a MG dostaje jego figurę —
 * zaznaczenie, pasek akcji i kadr kamery (zawsze środek, decyzja MG z 10.10);
 * w turze gracza nie prowadzi nic, a pasek pokazuje figurę gracza
 * w podglądzie. Regułę rozstrzyga `gmTurnSteer`.
 */
function steerTurnForGm(combat: CombatView | null, renderer: MapRenderer): void {
  const steer = gmTurnSteer(combat, useTokenStore.getState().tokens);
  if (!steer) return;
  if (steer.kind === 'steer') {
    renderer.setSelection(steer.tokenId);
    renderer.frameToken(steer.tokenId);
    return;
  }
  const selection = useSelectionStore.getState();
  selection.clearGroup();
  renderer.setSelection(null);
  if (steer.tokenId) selection.focus(steer.tokenId);
}

/** Celownik, nowa tura, skok w ręku i blokada prowadzenia u MG. */
export function useTurnAim(rendererRef: MapRendererRef, ready: boolean, isGm: boolean): void {
  /**
   * Does the steered figure have a weapon in hand (stage 16f)? That single flag
   * is the whole of what turns the pointer into a crosshair over an enemy —
   * which weapon it is stays in the action bar, where the rules are.
   */
  const pushAimReady = useCallback(() => {
    const selected = useSelectionStore.getState().tokenId;
    const weapon = activeWeaponOf(useHudStore.getState().activeWeapon, selected);
    rendererRef.current?.setAimReady(weapon !== null);
    // A charge in hand asks for a square instead of a figure (stage 16d), so
    // the renderer draws the blast under the cursor rather than a crosshair.
    // A shell is an ordinary shot at a figure — no wedge under the cursor (17.10).
    rendererRef.current?.setAreaPreview(
      weapon?.pointTarget ? { kind: 'blast', sideM: CPRED_BLAST_SIDE_M } : null,
    );
  }, []);

  // Nowa tura zdejmuje celownik (#64): stary dymek nad celem mówiłby o turze,
  // która już minęła. U MG (etap 50b) zmienia też prowadzoną figurę, a gracz
  // w turze swojej postaci dostaje ją zaznaczoną i w kadrze.
  useEffect(() => {
    if (!ready) return;
    let previous = useCombatStore.getState().combat;
    return useCombatStore.subscribe((state) => {
      if (turnKeyOf(state.combat) === turnKeyOf(previous)) return;
      const turnPassed = isTurnChangeInFight(previous, state.combat);
      previous = state.combat;
      const renderer = rendererRef.current;
      if (!renderer) return;
      renderer.dropAim();
      // Pola skoku liczono z budżetu tamtej tury.
      disarmJump();
      if (!turnPassed) return;
      const user = useAuthStore.getState().user;
      if (user?.role === ROLE_GM) {
        steerTurnForGm(state.combat, renderer);
        return;
      }
      // Tura postaci gracza: jej figura w zaznaczeniu i w kadrze (17.10).
      const own = playerTurnSteer(state.combat, useTokenStore.getState().tokens, user?.id ?? null);
      if (own) {
        useSelectionStore.getState().clearGroup();
        renderer.setSelection(own);
        renderer.frameToken(own);
      }
    });
  }, [ready]);

  /**
   * Skok w ręku (19.10.2026): pola lądowania na mapie, póki prowadzi się tę
   * figurę i póki stoi tam, skąd o nie pytała — serwer liczył je z tamtego
   * miejsca. Inna figura, jej ruch, zmiana sceny i marsz odkładają skok.
   */
  useEffect(() => {
    if (!ready) return;
    let armed: { jump: HudJump; x: number; y: number } | null = null;
    const push = () => {
      const renderer = rendererRef.current;
      const jump = useHudStore.getState().jump;
      if (!jump) {
        armed = null;
        renderer?.setJumpTargets(null);
        return;
      }
      const token = useTokenStore.getState().tokens[jump.tokenId];
      if (!token || useSelectionStore.getState().tokenId !== jump.tokenId) {
        disarmJump();
        return;
      }
      if (renderer?.isMarching()) {
        disarmJump();
        notifyRefusal('action', 'Najpierw dokończ marsz — skacze się z miejsca.');
        return;
      }
      if (armed?.jump !== jump) armed = { jump, x: token.x, y: token.y };
      else if (armed.x !== token.x || armed.y !== token.y) {
        disarmJump();
        return;
      }
      renderer?.setJumpTargets({ tokenId: jump.tokenId, cells: jump.options });
    };
    push();
    const stops = [
      useHudStore.subscribe(push),
      useSelectionStore.subscribe(push),
      useTokenStore.subscribe(push),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, [ready]);

  // MG w trwającej walce prowadzi jedną figurę (etap 50b) — od rundy 1, bo
  // w „Przed walką” MG układa starcie i zaznacza klikiem jak zawsze.
  useEffect(() => {
    if (!ready) return;
    const push = () =>
      rendererRef.current?.setSteerLock(gmSteerLocked(isGm, useCombatStore.getState().combat));
    push();
    return useCombatStore.subscribe(push);
  }, [ready, isGm]);

  useEffect(() => {
    if (!ready) return;
    pushAimReady();
    const unsubHud = useHudStore.subscribe(pushAimReady);
    const unsubSelection = useSelectionStore.subscribe(pushAimReady);
    return () => {
      unsubHud();
      unsubSelection();
    };
  }, [ready, pushAimReady]);
}
