import { useEffect } from 'react';
import { tokenCentre } from '@vtt/shared';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { useCombatStore } from '../../stores/combatStore.js';
import { useThermalStore } from '../../stores/thermalStore.js';
import { useRadarStore } from '../../stores/radarStore.js';
import { liveThermalGhosts, rebaseThermalGhosts } from '../../map/thermal-ghosts.js';
import type { MapRendererRef } from './map-ref.js';

/** Termowizja i Radar/Sonar — to, co widać bez oczu. */
export function useDetectionLayers(rendererRef: MapRendererRef, ready: boolean): void {
  // Termowizja (etap 75b): sygnatury, „?” po zgubionych i obwódki ciepła.
  // „?” gaśnie samo (koniec następnej rundy, poza walką 10 s), więc obok
  // subskrypcji chodzi sekundowy zegar — tylko gdy jakieś „?” wisi.
  useEffect(() => {
    if (!ready) return;
    const push = () => {
      const renderer = rendererRef.current;
      const current = useSceneStore.getState().effectiveScene;
      if (!renderer) return;
      const thermal = useThermalStore.getState();
      if (!current) {
        renderer.setThermal({ blips: [], ghosts: [], heat: [] });
        return;
      }
      const clock = {
        round: useCombatStore.getState().combat?.round ?? null,
        now: Date.now(),
      };
      const seen = Object.values(useTokenStore.getState().tokens)
        .filter((token) => token.sceneId === current.id)
        .map((token) => tokenCentre(token, current));
      const ghosts = liveThermalGhosts(thermal.ghosts, clock, seen, current.grid.sizePx);
      if (ghosts.length !== thermal.ghosts.length) {
        // Zgaszone „?” wypadają ze store — `setGhosts` wróci tu z krótszą listą.
        useThermalStore.getState().setGhosts(ghosts);
        return;
      }
      renderer.setThermal({ blips: thermal.blips, ghosts, heat: thermal.heat });
    };
    push();
    let inCombat = useCombatStore.getState().combat !== null;
    const offThermal = useThermalStore.subscribe(push);
    const offTokens = useTokenStore.subscribe(push);
    const offScene = useSceneStore.subscribe(push);
    const offCombat = useCombatStore.subscribe((state) => {
      const now = state.combat !== null;
      if (now !== inCombat) {
        inCombat = now;
        const thermal = useThermalStore.getState();
        if (thermal.ghosts.length > 0) {
          thermal.setGhosts(
            rebaseThermalGhosts(thermal.ghosts, {
              round: state.combat?.round ?? null,
              now: Date.now(),
            }),
          );
          return;
        }
      }
      push();
    });
    const timer = window.setInterval(() => {
      if (useThermalStore.getState().ghosts.length > 0) push();
    }, 1000);
    return () => {
      offThermal();
      offTokens();
      offScene();
      offCombat();
      window.clearInterval(timer);
    };
  }, [ready]);

  // Radar/Sonar (etap 79h1, G10): każdy nowy pik staje strzałką przy figurze;
  // gaśnie sam w warstwie mapy, magazyn tylko podaje nowe.
  useEffect(() => {
    if (!ready) return;
    const push = () => {
      const renderer = rendererRef.current;
      const current = useSceneStore.getState().effectiveScene;
      if (!renderer || !current) return;
      renderer.addRadarPings(
        useRadarStore.getState().pings.filter((ping) => ping.sceneId === current.id),
      );
    };
    push();
    return useRadarStore.subscribe(push);
  }, [ready]);
}
