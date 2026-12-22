import { useCallback, useEffect } from 'react';
import {
  isNetDefenseEntry,
  netDefenseGlyph,
  ROLE_GM,
  type SceneView,
  type TokenGlyph,
} from '@vtt/shared';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useExplorationStore } from '../../stores/explorationStore.js';
import { useFogStore } from '../../stores/fogStore.js';
import { useNoteStore } from '../../stores/noteStore.js';
import { sortedDrawings, useDrawingStore } from '../../stores/drawingStore.js';
import { clickableOpenings, useWallStore } from '../../stores/wallStore.js';
import { useLightStore } from '../../stores/lightStore.js';
import { useNetRunStore } from '../../stores/netRunStore.js';
import { useCoverStore } from '../../stores/coverStore.js';
import { useZoneStore } from '../../stores/zoneStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { useSmokeStore } from '../../stores/smokeStore.js';
import { useTargetStore } from '../../stores/targetStore.js';
import type { MapRendererRef } from './map-ref.js';
import { useChaseLayer } from './useChaseLayer.js';
import { useDetectionLayers } from './useDetectionLayers.js';
import { useLightLayer } from './useLightLayer.js';

/**
 * Obiekty sceny do warstw renderera. Każda warstwa słucha swojego magazynu
 * z pominięciem Reacta, więc ruch na scenie nie renderuje drzewa komponentów.
 */
export function useSceneLayers(
  rendererRef: MapRendererRef,
  ready: boolean,
  scene: SceneView | null,
): void {
  useCovers(rendererRef, ready);
  useChaseLayer(rendererRef, ready);
  useZones(rendererRef, ready);
  useDetectionLayers(rendererRef, ready);
  useTargetMarks(rendererRef, ready);
  useSmoke(rendererRef, ready);
  useWalls(rendererRef, ready, scene);
  useLightLayer(rendererRef, ready, scene);
  useAccessPoints(rendererRef, ready, scene);
  useNotes(rendererRef, ready);
  useDrawings(rendererRef, ready, scene);
}

function useCovers(rendererRef: MapRendererRef, ready: boolean): void {
  // Cover goes to the renderer the same way and for the same reason (stage
  // 16c) — a car that has just been wrecked has to stop looking solid without
  // waiting for a React render.
  const pushCovers = useCallback(() => {
    rendererRef.current?.setCovers(useCoverStore.getState().covers);
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushCovers();
    return useCoverStore.subscribe(pushCovers);
  }, [ready, pushCovers]);
}

function useZones(rendererRef: MapRendererRef, ready: boolean): void {
  // Strefy bronione (26f) jadą tą samą drogą co osłony: rozbrojenie systemu ma
  // zgasić szrafirunek od razu, a nie po najbliższym renderze Reacta.
  // Ikona strefy (29.10) bierze się z wpisu kompendium, więc strefy jadą
  // ponownie także wtedy, gdy kompendium dojdzie po nich.
  const pushZones = useCallback(() => {
    const { zones } = useZoneStore.getState();
    const { entries } = useCompendiumStore.getState();
    const glyphs = new Map<number, TokenGlyph>();
    for (const zone of zones) {
      const entry = entries[zone.entryId];
      const glyph = entry && isNetDefenseEntry(entry) ? netDefenseGlyph(entry) : null;
      if (glyph) glyphs.set(zone.id, glyph);
    }
    rendererRef.current?.setZones(zones, glyphs);
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushZones();
    const offZones = useZoneStore.subscribe(pushZones);
    const offEntries = useCompendiumStore.subscribe((state, previous) => {
      if (state.entries !== previous.entries) pushZones();
    });
    return () => {
      offZones();
      offEntries();
    };
  }, [ready, pushZones]);
}

function useTargetMarks(rendererRef: MapRendererRef, ready: boolean): void {
  // Trwałe cele (etap 50c): grot strzelca na cel i narożniki na celu
  // prowadzonej figury.
  useEffect(() => {
    if (!ready) return;
    const pushTargets = () => rendererRef.current?.setTargets(useTargetStore.getState().targets);
    pushTargets();
    return useTargetStore.subscribe(pushTargets);
  }, [ready]);
}

function useSmoke(rendererRef: MapRendererRef, ready: boolean): void {
  // Smoke rides with the covers (stage 16h): a cloud the GM has just cleared
  // must stop shading the square before anybody rolls in it. The scene is a
  // dependency too — the square is measured in metres, so a grid change moves
  // its edges.
  const pushSmoke = useCallback(() => {
    rendererRef.current?.setSmoke(useSmokeStore.getState().smoke);
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushSmoke();
    const unsubSmoke = useSmokeStore.subscribe(pushSmoke);
    const unsubScene = useSceneStore.subscribe(pushSmoke);
    return () => {
      unsubSmoke();
      unsubScene();
    };
  }, [ready, pushSmoke]);
}

function useWalls(rendererRef: MapRendererRef, ready: boolean, scene: SceneView | null): void {
  // Walls, doors and the field of view bypass React like the tokens do — a
  // recomposited cover must not wait for a render.
  const pushWalls = useCallback(() => {
    const state = useWallStore.getState();
    const isGmNow = useAuthStore.getState().user?.role === ROLE_GM;
    rendererRef.current?.setWalls(state.walls, clickableOpenings(state, isGmNow));
    const current = useSceneStore.getState().effectiveScene;
    // Only a player is covered: the GM sees the whole map and the walls on it.
    const active = !isGmNow && current?.visibility === 'dynamic';
    rendererRef.current?.setVision(state.polygons, active === true, useLightStore.getState().mask);
    rendererRef.current?.setFigureVision(isGmNow ? null : state.figurePolygons);
    // The memory of the map and the GM's overrides go into the same sheet, and
    // only a player has that sheet: for the GM the first is nothing to draw and
    // the second is drawn by the fog layer instead.
    rendererRef.current?.setExploration(isGmNow ? null : useExplorationStore.getState().mask);
    rendererRef.current?.setVisionOverrides(
      isGmNow ? [] : (useFogStore.getState().fog?.overrides ?? []),
    );
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushWalls();
    const unsubWalls = useWallStore.subscribe(pushWalls);
    const unsubScene = useSceneStore.subscribe(pushWalls);
    const unsubLight = useLightStore.subscribe(pushWalls);
    const unsubExploration = useExplorationStore.subscribe(pushWalls);
    const unsubFog = useFogStore.subscribe(pushWalls);
    return () => {
      unsubWalls();
      unsubScene();
      unsubLight();
      unsubExploration();
      unsubFog();
    };
  }, [ready, scene, pushWalls]);
}

function useAccessPoints(
  rendererRef: MapRendererRef,
  ready: boolean,
  scene: SceneView | null,
): void {
  /**
   * Gniazda dostępowe (26b). Rysowane każdemu — serwer przysłał tylko te, które
   * ten widz może zobaczyć — a filtr po scenie jest tu dlatego, że store trzyma
   * listę oglądanej sceny, a MG bywa na podglądzie innej.
   */
  const pushAccessPoints = useCallback(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const current = useSceneStore.getState().effectiveScene;
    const points = useNetRunStore.getState().accessPoints;
    renderer.setAccessPoints(
      current
        ? points
            .filter((point) => point.sceneId === current.id)
            .map((point) => ({
              id: point.id,
              x: point.x,
              y: point.y,
              name: point.name,
              hidden: point.hidden,
              scanned: point.scanned === true,
            }))
        : [],
    );
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushAccessPoints();
    const unsubPoints = useNetRunStore.subscribe(pushAccessPoints);
    const unsubScene = useSceneStore.subscribe(pushAccessPoints);
    return () => {
      unsubPoints();
      unsubScene();
    };
  }, [ready, scene, pushAccessPoints]);
}

function useNotes(rendererRef: MapRendererRef, ready: boolean): void {
  const pushNotes = useCallback(() => {
    rendererRef.current?.setNotes(Object.values(useNoteStore.getState().notes));
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushNotes();
    return useNoteStore.subscribe(pushNotes);
  }, [ready, pushNotes]);
}

function useDrawings(rendererRef: MapRendererRef, ready: boolean, scene: SceneView | null): void {
  // Drawings bypass React like the tokens do: the renderer diffs the store by
  // id, so a busy scene never re-renders the component tree.
  const pushDrawings = useCallback(() => {
    const current = useSceneStore.getState().effectiveScene;
    const all = sortedDrawings(useDrawingStore.getState().drawings);
    rendererRef.current?.setDrawings(
      current ? all.filter((drawing) => drawing.sceneId === current.id) : [],
    );
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushDrawings();
    const unsubDrawings = useDrawingStore.subscribe(pushDrawings);
    const unsubScene = useSceneStore.subscribe(pushDrawings);
    return () => {
      unsubDrawings();
      unsubScene();
    };
  }, [ready, scene, pushDrawings]);
}
