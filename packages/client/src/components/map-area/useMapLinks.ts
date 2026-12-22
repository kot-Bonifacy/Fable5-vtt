import { useCallback, useEffect } from 'react';
import type { SceneView } from '@vtt/shared';
import { useTokenStore } from '../../stores/tokenStore.js';
import { bindMapFx } from '../../map-fx.js';
import { bindMapPing } from '../../map-ping.js';
import { bindMapFrame } from '../../map-frame.js';
import { bindWalkHalt } from '../../walk-halt.js';
import { bindMapAim } from '../../map-aim.js';
import { preloadFxSounds } from '../../sfx.js';
import { bindCreatureBubbles } from '../../creature-voice.js';
import type { MapRendererRef } from './map-ref.js';

/**
 * Zdarzenia, które nie są stanem — strzał, ping, dymek psa, cudzy grot, zatrzymanie
 * marszu, kadr z okna Sieci: każde rysuje się raz, na tej jednej mapie.
 */
export function useMapLinks(
  rendererRef: MapRendererRef,
  ready: boolean,
  scene: SceneView | null,
): void {
  // Where a shot arriving over the socket ends up (stage 27i). Bound to the
  // scene id as well as to the renderer, so a batch that overtakes a scene
  // switch is dropped rather than drawn on the wrong map.
  useEffect(() => {
    if (!ready || !scene) {
      bindMapFx(null, null);
      return;
    }
    preloadFxSounds();
    bindMapFx(scene.id, (effects) => rendererRef.current?.playFx(effects));
    return () => bindMapFx(null, null);
  }, [ready, scene]);

  // Dymek psa (etap 83c2) — świeży wiersz `animal` nad figurą, jeśli ją widać.
  useEffect(() => {
    if (!ready) return;
    bindCreatureBubbles(
      (tokenId, line) => rendererRef.current?.showCreatureBubble(tokenId, line) ?? false,
    );
    return () => bindCreatureBubbles(null);
  }, [ready]);

  // Pingi (etap 35) tą samą drogą co efekty walki i z tego samego powodu:
  // ping nie jest stanem, tylko czymś, co się stało na tej jednej mapie.
  useEffect(() => {
    if (!ready || !scene) {
      bindMapPing(null, null, null);
      return;
    }
    bindMapPing(
      scene.id,
      (ping) => rendererRef.current?.addPing(ping.x, ping.y, ping.userName),
      (x, y) => rendererRef.current?.pullViewTo(x, y),
    );
    return () => bindMapPing(null, null, null);
  }, [ready, scene]);

  // Kadr na urządzeniu przejętym w Sieci (20.10) — okno Sieci mówi, gdzie.
  useEffect(() => {
    if (!ready || !scene) {
      bindMapFrame(null, null);
      return;
    }
    bindMapFrame(scene.id, {
      framePoint: (x, y, offset, insets) => rendererRef.current?.framePoint(x, y, offset, insets),
      releaseInsets: () => rendererRef.current?.setSideInsets({ left: 0, right: 0 }),
      tokenCentre: (tokenId) => rendererRef.current?.tokenCentre(tokenId) ?? null,
      viewCentre: () => rendererRef.current?.viewCentre() ?? null,
      mark: (x, y, label) => rendererRef.current?.addPing(x, y, label),
    });
    return () => bindMapFrame(null, null);
  }, [ready, scene]);

  // Etap 56: serwer zatrzymał marsz — drużyna zobaczyła wroga. Pole zatrzymania
  // jest już w magazynie (upsert przyszedł przed zatrzymaniem).
  useEffect(() => {
    if (!ready || !scene) {
      bindWalkHalt(null, null);
      return;
    }
    bindWalkHalt(scene.id, (tokenIds) => {
      const renderer = rendererRef.current;
      if (!renderer) return;
      renderer.haltWalk(tokenIds);
      for (const tokenId of tokenIds) {
        const settled = useTokenStore.getState().tokens[tokenId];
        if (settled) renderer.snapTokenBack(tokenId, settled.x, settled.y);
      }
    });
    return () => bindWalkHalt(null, null);
  }, [ready, scene]);

  // Cudze groty celowania (03.10) — tą samą drogą co pingi.
  useEffect(() => {
    if (!ready || !scene) {
      bindMapAim(null, null);
      return;
    }
    bindMapAim(scene.id, (tokenId, facing) => rendererRef.current?.showRemoteAim(tokenId, facing));
    return () => bindMapAim(null, null);
  }, [ready, scene]);
}

/** Pasek wykrytych: dwa polecenia dla mapy. */
export function useDetectedTargets(rendererRef: MapRendererRef) {
  // Pasek wykrytych (etap 75c): klik — kadr na celu, najechanie — narożniki.
  const frameDetected = useCallback(
    (x: number, y: number) => rendererRef.current?.framePoint(x, y),
    [],
  );
  const markDetected = useCallback(
    (target: { x: number; y: number; extent: number } | null) =>
      rendererRef.current?.setDetectedMark(target),
    [],
  );

  return { frameDetected, markDetected };
}
