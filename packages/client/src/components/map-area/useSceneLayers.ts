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
import { useTokenStore } from '../../stores/tokenStore.js';
import { useSmokeStore } from '../../stores/smokeStore.js';
import { useTargetStore } from '../../stores/targetStore.js';
import { only, useStorePush } from './useStorePush.js';
import { pushLights } from './push-lights.js';
import type { MapRenderer } from '../../map/MapRenderer.js';
import type { MapHandle } from './map-ref.js';
import { useChaseLayer } from './useChaseLayer.js';
import { useDetectionLayers } from './useDetectionLayers.js';

/**
 * Obiekty sceny do warstw renderera. Kolejność jest kolejnością efektów
 * (patrz `MapArea`), a scena na końcu wywołania — powodem, by warstwę zapisać
 * jeszcze raz po `setScene` (patrz `useStorePush`).
 */
export function useSceneLayers(map: MapHandle, scene: SceneView | null): void {
  // Cover goes to the renderer without waiting for a React render (stage 16c):
  // a car that has just been wrecked has to stop looking solid at once.
  useStorePush(map, (renderer) => renderer.setCovers(useCoverStore.getState().covers), [
    useCoverStore,
  ]);
  useChaseLayer(map);
  // Ikona strefy (29.10) bierze się z wpisu kompendium, więc strefy jadą
  // ponownie także wtedy, gdy kompendium dojdzie po nich.
  useStorePush(map, pushZones, [useZoneStore, only(useCompendiumStore, (state) => state.entries)]);
  useDetectionLayers(map);
  // Trwałe cele (etap 50c): grot strzelca na cel i narożniki na celu
  // prowadzonej figury.
  useStorePush(map, (renderer) => renderer.setTargets(useTargetStore.getState().targets), [
    useTargetStore,
  ]);
  // Smoke rides with the covers (stage 16h): a cloud the GM has just cleared
  // must stop shading the square before anybody rolls in it. The scene is a
  // source too — the square is measured in metres, so a grid change moves
  // its edges.
  useStorePush(map, (renderer) => renderer.setSmoke(useSmokeStore.getState().smoke), [
    useSmokeStore,
    useSceneStore,
  ]);
  useStorePush(
    map,
    pushWalls,
    [useWallStore, useSceneStore, useLightStore, useExplorationStore, useFogStore],
    scene,
  );
  // Ściany też: podgląd światła u MG przycina się o nie, więc nowa ściana
  // i otwarte drzwi zmieniają blask bez żadnej zmiany lampy (#100).
  useStorePush(map, pushLights, [useLightStore, useSceneStore, useTokenStore, useWallStore], scene);
  useStorePush(map, pushAccessPoints, [useNetRunStore, useSceneStore], scene);
  useStorePush(map, (renderer) => renderer.setNotes(Object.values(useNoteStore.getState().notes)), [
    useNoteStore,
  ]);
  useStorePush(map, pushDrawings, [useDrawingStore, useSceneStore], scene);
}

/**
 * Strefy bronione (26f) jadą tą samą drogą co osłony: rozbrojenie systemu ma
 * zgasić szrafirunek od razu, a nie po najbliższym renderze Reacta.
 */
function pushZones(renderer: MapRenderer): void {
  const { zones } = useZoneStore.getState();
  const { entries } = useCompendiumStore.getState();
  const glyphs = new Map<number, TokenGlyph>();
  for (const zone of zones) {
    const entry = entries[zone.entryId];
    const glyph = entry && isNetDefenseEntry(entry) ? netDefenseGlyph(entry) : null;
    if (glyph) glyphs.set(zone.id, glyph);
  }
  renderer.setZones(zones, glyphs);
}

/** Walls, doors, the field of view and what a player remembers of the map. */
function pushWalls(renderer: MapRenderer): void {
  const state = useWallStore.getState();
  const isGmNow = useAuthStore.getState().user?.role === ROLE_GM;
  renderer.setWalls(state.walls, clickableOpenings(state, isGmNow));
  const current = useSceneStore.getState().effectiveScene;
  // Only a player is covered: the GM sees the whole map and the walls on it.
  const active = !isGmNow && current?.visibility === 'dynamic';
  renderer.setVision(state.polygons, active === true, useLightStore.getState().mask);
  renderer.setFigureVision(isGmNow ? null : state.figurePolygons);
  // The memory of the map and the GM's overrides go into the same sheet, and
  // only a player has that sheet: for the GM the first is nothing to draw and
  // the second is drawn by the fog layer instead.
  renderer.setExploration(isGmNow ? null : useExplorationStore.getState().mask);
  renderer.setVisionOverrides(isGmNow ? [] : (useFogStore.getState().fog?.overrides ?? []));
}

/**
 * Gniazda dostępowe (26b). Rysowane każdemu — serwer przysłał tylko te, które
 * ten widz może zobaczyć — a filtr po scenie jest tu dlatego, że store trzyma
 * listę oglądanej sceny, a MG bywa na podglądzie innej.
 */
function pushAccessPoints(renderer: MapRenderer): void {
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
}

/** The renderer diffs the drawings by id. */
function pushDrawings(renderer: MapRenderer): void {
  const current = useSceneStore.getState().effectiveScene;
  const all = sortedDrawings(useDrawingStore.getState().drawings);
  renderer.setDrawings(current ? all.filter((drawing) => drawing.sceneId === current.id) : []);
}
