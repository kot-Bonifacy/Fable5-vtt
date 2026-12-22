import { useEffect } from 'react';
import {
  blockingSegments,
  computeVisionPolygon,
  figureBarriers,
  isPointInPolygon,
  metresToPixels,
  ROLE_GM,
  sceneBoundsSegments,
  type ScenePoint,
  tokenCentre,
  type TokenView,
} from '@vtt/shared';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { activeTokenIdOf, useCombatStore } from '../../stores/combatStore.js';
import { useWallStore } from '../../stores/wallStore.js';
import { dispositionOf } from '../../disposition.js';
import type { MapRendererRef } from './map-ref.js';

/**
 * Whether sighting `spotted` should stop `marcher`'s march (MG 25.11.2026):
 * only the other side — a Hostile figure for a Friendly marcher and the other
 * way round. Neutral figures never stop anybody. GM only: a player's march is
 * stopped by the server (`foe-sighting.ts` → `token:halt`).
 */
function opposedSides(
  marcher: Pick<TokenView, 'disposition' | 'ownerId'>,
  spotted: Pick<TokenView, 'disposition' | 'ownerId'>,
): boolean {
  const a = dispositionOf(marcher);
  const b = dispositionOf(spotted);
  return (a === 'friendly' && b === 'hostile') || (a === 'hostile' && b === 'friendly');
}

/**
 * Which other tokens the marching figure can see from a given spot — the GM's
 * half of „ktoś nowy w polu widzenia".
 *
 * A player never needs this: a token they could not see is not in their store
 * at all, so „somebody appeared" is literally a new key. The GM holds every
 * token from the start, so for them the question has to be asked of the
 * geometry — with the same raycast the server runs, off the walls they already
 * have for the light layer.
 */
function tokensSeenFrom(
  marcher: TokenView,
  origin: ScenePoint,
  tokens: readonly TokenView[],
  scene: Parameters<typeof tokenCentre>[1] & Parameters<typeof metresToPixels>[1],
  segments: ReturnType<typeof blockingSegments>,
): Set<string> {
  const radiusPx =
    marcher.visionRange === null || marcher.visionRange === undefined
      ? null
      : metresToPixels(marcher.visionRange, scene);
  const figurePolygon = computeVisionPolygon(
    origin,
    [...segments, ...figureBarriers(useWallStore.getState().walls)],
    radiusPx,
  );
  const seen = new Set<string>();
  for (const token of tokens) {
    if (token.id === marcher.id) continue;
    if (isPointInPolygon(tokenCentre(token, scene), figurePolygon)) seen.add(token.id);
  }
  return seen;
}

/**
 * The three automatic reasons a march stops (stage 16e). The fourth — a hand
 * on Escape or the mouse — lives in the renderer, where the pointer is.
 *
 * All of them are watched only *while* somebody is walking: outside a march
 * this effect does not exist, so the subscriptions cost nothing at rest.
 */
export function useMarchStops(
  rendererRef: MapRendererRef,
  ready: boolean,
  marchingTokenId: string | null,
): void {
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!ready || !renderer || !marchingTokenId) return;
    const isGm = useAuthStore.getState().user?.role === ROLE_GM;
    const startTokens = useTokenStore.getState().tokens;
    const known = new Set(Object.keys(startTokens));
    const startHp = startTokens[marchingTokenId]?.hp?.current ?? null;
    const startActive = activeTokenIdOf(useCombatStore.getState().combat);

    const sceneOf = () => useSceneStore.getState().effectiveScene;
    /** Who the walking figure could see when it set off (GM only). */
    const seenAtStart = (() => {
      const current = sceneOf();
      const marcher = startTokens[marchingTokenId];
      if (!isGm || !current || !marcher) return null;
      const segments = [
        ...blockingSegments(useWallStore.getState().walls),
        ...sceneBoundsSegments(current),
      ];
      return tokensSeenFrom(
        marcher,
        tokenCentre(marcher, current),
        Object.values(startTokens),
        current,
        segments,
      );
    })();

    const unsubTokens = useTokenStore.subscribe(() => {
      const state = useTokenStore.getState();
      for (const id of Object.keys(state.tokens)) {
        if (known.has(id)) continue;
        known.add(id);
        // Only a foe stops a march (MG 25.11, found on the 66g run: the shop's
        // neutral cameras and merchant cut the walk to the counter into four).
        // A player's march is stopped by the server instead
        // (`foe-sighting.ts` → `token:halt`), so a new key alone says nothing.
        // The GM knows it: a newly created figure of the other side stops the
        // march. „ahead": a figure that spots somebody mid-step lands on the
        // square it was stepping into (13.09.2026, 42c inspection).
        const marcher = state.tokens[marchingTokenId];
        const spotted = state.tokens[id];
        if (isGm && marcher && spotted && opposedSides(marcher, spotted)) {
          renderer.interruptWalk('Ktoś pojawił się w polu widzenia — marsz przerwany.', 'ahead');
          return;
        }
      }
      const hp = state.tokens[marchingTokenId]?.hp?.current ?? null;
      if (startHp !== null && hp !== null && hp < startHp) {
        renderer.interruptWalk('Obrażenia — marsz przerwany.');
      }
    });

    const unsubCombat = useCombatStore.subscribe(() => {
      if (activeTokenIdOf(useCombatStore.getState().combat) !== startActive) {
        renderer.interruptWalk('Zmiana tury — marsz przerwany.');
      }
    });

    // The GM's own check runs on a timer rather than on a store event: nothing
    // in any store changes when a figure walks round a corner and finds
    // somebody standing there. Four times a second is well under the pace a
    // token moves at three metres a second, and the raycast is the one the
    // light layer already runs on every lamp.
    const timer = seenAtStart
      ? window.setInterval(() => {
          const current = sceneOf();
          const state = useTokenStore.getState();
          const marcher = state.tokens[marchingTokenId];
          const position = renderer.marchPosition();
          if (!current || !marcher || !position) return;
          const segments = [
            ...blockingSegments(useWallStore.getState().walls),
            ...sceneBoundsSegments(current),
          ];
          const half = (marcher.size * current.grid.sizePx) / 2;
          const seen = tokensSeenFrom(
            marcher,
            { x: position.x + half, y: position.y + half },
            Object.values(state.tokens),
            current,
            segments,
          );
          for (const id of seen) {
            if (seenAtStart.has(id)) continue;
            const spotted = state.tokens[id];
            // Neutral figures (a merchant, a camera) never stop a march (MG 25.11).
            if (!spotted || !opposedSides(marcher, spotted)) continue;
            renderer.interruptWalk(
              `${spotted ? `„${spotted.name}"` : 'Ktoś'} w polu widzenia — marsz przerwany.`,
              'ahead',
            );
            return;
          }
        }, 250)
      : null;

    return () => {
      unsubTokens();
      unsubCombat();
      if (timer !== null) window.clearInterval(timer);
    };
  }, [ready, marchingTokenId]);
}
