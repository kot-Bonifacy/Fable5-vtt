import { useCallback, useEffect } from 'react';
import {
  blockingSegments,
  computeVisionPolygon,
  metresToPixels,
  ROLE_GM,
  sceneBoundsSegments,
  type SceneView,
  tokenCentre,
} from '@vtt/shared';
import type { LightMarker, RenderGlow } from '../../map/MapRenderer.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { useWallStore } from '../../stores/wallStore.js';
import { useLightStore } from '../../stores/lightStore.js';
import type { MapRendererRef } from './map-ref.js';

/**
 * Lamp handles (GM) and the coloured glow (everyone).
 *
 * The GM's glow is derived locally from the lamp list and the tokens' own
 * lights, because the GM never gets a `vision:sync` — they see everything, so
 * the server never runs a raycast for them. A player's glow comes off the wire
 * already filtered to the lamps they can see.
 */
export function useLightLayer(
  rendererRef: MapRendererRef,
  ready: boolean,
  scene: SceneView | null,
): void {
  const pushLights = useCallback(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const current = useSceneStore.getState().effectiveScene;
    const state = useLightStore.getState();
    const isGmNow = useAuthStore.getState().user?.role === ROLE_GM;
    if (!current) {
      renderer.setLights([]);
      renderer.setGlows([]);
      return;
    }
    const reachPx = (light: { brightM: number; dimM: number }) =>
      metresToPixels(Math.max(light.brightM, light.dimM), current);

    const markers: LightMarker[] = isGmNow
      ? state.lights.map((light) => ({
          id: light.id,
          x: light.x,
          y: light.y,
          radiusPx: reachPx(light),
          color: light.color,
          enabled: light.enabled,
        }))
      : [];
    renderer.setLights(markers);

    if (!isGmNow) {
      renderer.setGlows(state.glows);
      return;
    }
    // The GM's own preview of the lighting: the lamps plus every torch that is
    // switched on. Only meaningful on a dark scene — on a lit one it would be a
    // wash of colour over a map that needs none.
    if (!current.dark || current.visibility !== 'dynamic') {
      renderer.setGlows([]);
      return;
    }
    // Walls clip the GM's glow the way the darkness cover clips a player's: a
    // lamp inside a sealed room must not pour light through its walls. The GM
    // holds the wall list, so the same raycast the server runs is available
    // here — and windows are not in the blocker set, so light goes through them
    // exactly as it does on the server.
    const segments = [
      ...blockingSegments(useWallStore.getState().walls),
      ...sceneBoundsSegments(current),
    ];
    const clipOf = (x: number, y: number, reach: number) =>
      reach > 0 ? computeVisionPolygon({ x, y }, segments, reach) : undefined;

    const glows: RenderGlow[] = [];
    for (const light of state.lights) {
      if (!light.enabled) continue;
      const reach = reachPx(light);
      glows.push({
        x: light.x,
        y: light.y,
        brightPx: metresToPixels(light.brightM, current),
        dimPx: metresToPixels(light.dimM, current),
        color: light.color,
        flicker: light.flicker,
        clip: clipOf(light.x, light.y, reach),
      });
    }
    for (const token of Object.values(useTokenStore.getState().tokens)) {
      const carried = token.light;
      if (!carried || !carried.on || token.sceneId !== current.id) continue;
      const centre = tokenCentre(token, current);
      glows.push({
        x: centre.x,
        y: centre.y,
        brightPx: metresToPixels(carried.brightM, current),
        dimPx: metresToPixels(carried.dimM, current),
        color: carried.color,
        flicker: carried.flicker,
        clip: clipOf(centre.x, centre.y, reachPx(carried)),
      });
    }
    renderer.setGlows(glows);
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushLights();
    const unsubLight = useLightStore.subscribe(pushLights);
    const unsubScene = useSceneStore.subscribe(pushLights);
    const unsubTokens = useTokenStore.subscribe(pushLights);
    return () => {
      unsubLight();
      unsubScene();
      unsubTokens();
    };
  }, [ready, scene, pushLights]);
}
