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
import type { MapHandle } from './map-ref.js';

/**
 * Zdarzenia, które nie są stanem — strzał, ping, dymek psa, cudzy grot, zatrzymanie
 * marszu, kadr z okna Sieci: każde rysuje się raz, na tej jednej mapie.
 */
export function useMapLinks(map: MapHandle, scene: SceneView | null): void {
  // Where a shot arriving over the socket ends up (stage 27i). Bound to the
  // scene id as well as to the renderer, so a batch that overtakes a scene
  // switch is dropped rather than drawn on the wrong map.
  useEffect(() => {
    if (!map.ready || !scene) {
      bindMapFx(null, null);
      return;
    }
    preloadFxSounds();
    bindMapFx(scene.id, (effects) => map.ref.current?.playFx(effects));
    return () => bindMapFx(null, null);
  }, [map.ready, scene]);

  // Dymek psa (etap 83c2) — świeży wiersz `animal` nad figurą, jeśli ją widać.
  useEffect(() => {
    if (!map.ready) return;
    bindCreatureBubbles(
      (tokenId, line) => map.ref.current?.showCreatureBubble(tokenId, line) ?? false,
    );
    return () => bindCreatureBubbles(null);
  }, [map.ready]);

  // Pingi (etap 35) tą samą drogą co efekty walki i z tego samego powodu:
  // ping nie jest stanem, tylko czymś, co się stało na tej jednej mapie.
  useEffect(() => {
    if (!map.ready || !scene) {
      bindMapPing(null, null, null);
      return;
    }
    bindMapPing(
      scene.id,
      (ping) => map.ref.current?.addPing(ping.x, ping.y, ping.userName),
      (x, y) => map.ref.current?.pullViewTo(x, y),
    );
    return () => bindMapPing(null, null, null);
  }, [map.ready, scene]);

  // Kadr na urządzeniu przejętym w Sieci (20.10) — okno Sieci mówi, gdzie.
  useEffect(() => {
    if (!map.ready || !scene) {
      bindMapFrame(null, null);
      return;
    }
    bindMapFrame(scene.id, {
      framePoint: (x, y, offset, insets) => map.ref.current?.framePoint(x, y, offset, insets),
      releaseInsets: () => map.ref.current?.setSideInsets({ left: 0, right: 0 }),
      tokenCentre: (tokenId) => map.ref.current?.tokenCentre(tokenId) ?? null,
      viewCentre: () => map.ref.current?.viewCentre() ?? null,
      mark: (x, y, label) => map.ref.current?.addPing(x, y, label),
    });
    return () => bindMapFrame(null, null);
  }, [map.ready, scene]);

  // Etap 56: serwer zatrzymał marsz — drużyna zobaczyła wroga. Pole zatrzymania
  // jest już w magazynie (upsert przyszedł przed zatrzymaniem).
  useEffect(() => {
    if (!map.ready || !scene) {
      bindWalkHalt(null, null);
      return;
    }
    bindWalkHalt(scene.id, (tokenIds) => {
      const renderer = map.ref.current;
      if (!renderer) return;
      renderer.haltWalk(tokenIds);
      for (const tokenId of tokenIds) {
        const settled = useTokenStore.getState().tokens[tokenId];
        if (settled) renderer.snapTokenBack(tokenId, settled.x, settled.y);
      }
    });
    return () => bindWalkHalt(null, null);
  }, [map.ready, scene]);

  // Cudze groty celowania (03.10) — tą samą drogą co pingi.
  useEffect(() => {
    if (!map.ready || !scene) {
      bindMapAim(null, null);
      return;
    }
    bindMapAim(scene.id, (tokenId, facing) => map.ref.current?.showRemoteAim(tokenId, facing));
    return () => bindMapAim(null, null);
  }, [map.ready, scene]);
}

/** Pasek wykrytych: dwa polecenia dla mapy. */
export function useDetectedTargets(map: MapHandle) {
  // Pasek wykrytych (etap 75c): klik — kadr na celu, najechanie — narożniki.
  const frameDetected = useCallback(
    (x: number, y: number) => map.ref.current?.framePoint(x, y),
    [],
  );
  const markDetected = useCallback(
    (target: { x: number; y: number; extent: number } | null) =>
      map.ref.current?.setDetectedMark(target),
    [],
  );

  return { frameDetected, markDetected };
}
