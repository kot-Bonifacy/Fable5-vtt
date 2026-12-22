import { useCallback, useEffect } from 'react';
import {
  CPRED_RANGE_BANDS,
  metresPerPixel,
  ROLE_GM,
  type SceneView,
  tokenCentre,
} from '@vtt/shared';
import type { RangeRing, RulerLine } from '../../map/MapRenderer.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { useAttackStore } from '../../stores/attackStore.js';
import { useRulerStore } from '../../stores/rulerStore.js';
import { useFogStore } from '../../stores/fogStore.js';
import type { MapRendererRef } from './map-ref.js';

/** Linijki, pierścienie zasięgu i mgła. */
export function useMapOverlays(
  rendererRef: MapRendererRef,
  ready: boolean,
  scene: SceneView | null,
): void {
  // Redraws every measurement: the local line plus the other viewers'. The
  // sweep drops lines from clients that navigated away without a `ruler:clear`.
  const pushRulers = useCallback(() => {
    const state = useRulerStore.getState();
    const myId = useAuthStore.getState().user?.id ?? '';
    const lines: RulerLine[] = [];
    if (state.local) lines.push({ points: state.local, color: 0xfacc15 });
    for (const ruler of Object.values(state.remote)) {
      if (ruler.userId === myId) continue;
      lines.push({ points: ruler.points, userName: ruler.userName, color: 0x60a5fa });
    }
    rendererRef.current?.setRulers(lines);
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushRulers();
    const unsub = useRulerStore.subscribe(pushRulers);
    const timer = window.setInterval(() => useRulerStore.getState().sweep(), 2000);
    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, [ready, pushRulers]);

  // Range rings follow the overlay toggle and the token it was armed on.
  const pushRangeRings = useCallback(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const overlay = useAttackStore.getState().overlay;
    const current = useSceneStore.getState().effectiveScene;
    const token = overlay ? useTokenStore.getState().tokens[overlay.tokenId] : undefined;
    if (!overlay || !current || !token) {
      renderer.setRangeRings(null, []);
      return;
    }
    const perPixel = metresPerPixel(current);
    if (perPixel <= 0) {
      renderer.setRangeRings(null, []);
      return;
    }
    const rings: RangeRing[] = [];
    CPRED_RANGE_BANDS.forEach((band, index) => {
      const dv = overlay.rangeDv[index];
      if (dv === null || dv === undefined) return;
      rings.push({ radiusPx: band.max / perPixel, label: `PT ${dv}` });
    });
    renderer.setRangeRings(tokenCentre(token, current), rings);
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushRangeRings();
    const unsubAttack = useAttackStore.subscribe(pushRangeRings);
    const unsubTokens = useTokenStore.subscribe(pushRangeRings);
    const unsubScene = useSceneStore.subscribe(pushRangeRings);
    return () => {
      unsubAttack();
      unsubTokens();
      unsubScene();
    };
  }, [ready, pushRangeRings]);

  // The fog mask is pushed straight to the renderer like the token layer —
  // recompositing a texture must not wait for a React render.
  const pushFog = useCallback(() => {
    const { fog, pending } = useFogStore.getState();
    rendererRef.current?.setFog(fog, pending, useAuthStore.getState().user?.role === ROLE_GM);
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushFog();
    const unsubFog = useFogStore.subscribe(pushFog);
    const unsubScene = useSceneStore.subscribe(pushFog);
    return () => {
      unsubFog();
      unsubScene();
    };
  }, [ready, scene, pushFog]);
}
