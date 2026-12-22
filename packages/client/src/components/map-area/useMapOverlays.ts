import { useEffect } from 'react';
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
import { useStorePush } from './useStorePush.js';
import type { MapRenderer } from '../../map/MapRenderer.js';
import type { MapHandle } from './map-ref.js';

/** Linijki, pierścienie zasięgu i mgła. */
export function useMapOverlays(map: MapHandle, scene: SceneView | null): void {
  useStorePush(map, pushRulers, [useRulerStore]);
  // The sweep drops lines from clients that navigated away without a `ruler:clear`.
  useEffect(() => {
    if (!map.ready) return;
    const timer = window.setInterval(() => useRulerStore.getState().sweep(), 2000);
    return () => window.clearInterval(timer);
  }, [map.ready]);
  useStorePush(map, pushRangeRings, [useAttackStore, useTokenStore, useSceneStore]);
  // The fog mask is pushed straight to the renderer like the token layer —
  // recompositing a texture must not wait for a React render.
  useStorePush(map, pushFog, [useFogStore, useSceneStore], scene);
}

/** Redraws every measurement: the local line plus the other viewers'. */
function pushRulers(renderer: MapRenderer): void {
  const state = useRulerStore.getState();
  const myId = useAuthStore.getState().user?.id ?? '';
  const lines: RulerLine[] = [];
  if (state.local) lines.push({ points: state.local, color: 0xfacc15 });
  for (const ruler of Object.values(state.remote)) {
    if (ruler.userId === myId) continue;
    lines.push({ points: ruler.points, userName: ruler.userName, color: 0x60a5fa });
  }
  renderer.setRulers(lines);
}

/** Range rings follow the overlay toggle and the token it was armed on. */
function pushRangeRings(renderer: MapRenderer): void {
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
}

function pushFog(renderer: MapRenderer): void {
  const { fog, pending } = useFogStore.getState();
  renderer.setFog(fog, pending, useAuthStore.getState().user?.role === ROLE_GM);
}
