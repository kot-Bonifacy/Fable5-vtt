import { useCallback, useEffect } from 'react';
import {
  type CombatView,
  coverMovementSegments,
  cpredMovementBlock,
  fogFloorPassable,
  isPointVisible,
  isSegmentClear,
  movementSegments,
  ROLE_GM,
  sceneBoundsSegments,
  type ScenePoint,
  type SceneView,
  type TokenView,
} from '@vtt/shared';
import { sightStepTest, walkFloorFor } from '../../map/walk-sight.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { useCombatStore } from '../../stores/combatStore.js';
import { hudTurnRefusal } from '../../hud.js';
import { useRollStore } from '../../stores/rollStore.js';
import { operatedFigureOf, operatedWalkRefusal } from '../../net-operated.js';
import { useFogStore } from '../../stores/fogStore.js';
import { useWallStore } from '../../stores/wallStore.js';
import { useSelectionStore } from '../../stores/selectionStore.js';
import { useNetRunStore } from '../../stores/netRunStore.js';
import { useCoverStore } from '../../stores/coverStore.js';
import { PLAYER_MOVE_STOP_NOTE } from '../../map/player-move.js';
import type { MapRendererRef } from './map-ref.js';

/**
 * Why the steered token may not walk at all right now (stage 16e), as a
 * sentence, or null when it may.
 *
 * The client asks the same two questions the server asks in this order, and
 * asking them here is not a second rulebook: it is the difference between a
 * cursor that says „no" before the click and a figure that walks two metres and
 * snaps back with a card. The server still decides.
 */
function walkRefusalFor(
  tokenId: string | null,
  combat: CombatView | null,
  token: TokenView | undefined,
  isGm: boolean,
  scene: SceneView | null,
): string | null {
  if (!tokenId || isGm) return null;
  // „Ruch graczy: Stop" (etap 45; mapa zamknięta od 12.09) wyprzedza wszystko
  // inne: dopóki MG nie puści drużyny, ani Tura, ani stan figury nie mają nic
  // do rzeczy.
  if (scene?.playerMove === 'stop') return PLAYER_MOVE_STOP_NOTE;
  // Przejęte urządzenie (etap 70b): wieżyczka i kamera stoją, dron jedzie
  // w turze netrunnera z metrów aktywacji (70c) — nie z budżetu własnej tury.
  const operated = operatedFigureOf(tokenId);
  if (operated) return operatedWalkRefusal(operated, combat);
  const blocked = token ? cpredMovementBlock(token.statuses) : null;
  if (blocked) return blocked;
  // Pusta pula Eksploracji marszu już nie zatrzymuje (24.10) — płaci z niej
  // tylko Skok, który pyta o nią sam.
  // „Not your turn" is asked in exactly one place (stage 16f): the action bar
  // greys itself out with the same sentence, and two answers to „may this
  // figure act" would eventually disagree.
  return hudTurnRefusal(combat, tokenId, isGm);
}

/** Po czym wolno iść, czy ręka nie trzyma kubka i czemu figura teraz nie pójdzie. */
export function useWalkGround(rendererRef: MapRendererRef, ready: boolean): void {
  /**
   * Hands the renderer what counts as walkable ground (stage 16e) — the whole of
   * the difference between what the GM knows and what a player knows, in one
   * place.
   *
   * **GM:** real geometry. Walls are lines, so the answer is an edge test:
   * anywhere is standable, and a step is legal when nothing blocks the straight
   * line between the two cells. That routes through rooms nobody has entered,
   * which is what planning a scene needs.
   *
   * **Player:** the field of view their own tokens describe, and nothing else.
   * The polygon ends exactly where a wall stands, so a route confined to it goes
   * round walls the client was never sent — the identity the whole stage rests
   * on. The party's *memory* (18c) is deliberately **not** in here: a remembered
   * corridor remembers the floor and not the walls (both sides of a wall were
   * seen, so both sides are remembered), and planning through it would send
   * figures straight through masonry. „Nie dalej, niż widzisz" — a click into a
   * remembered but unlit room walks to the edge of sight and waits for the next
   * one.
   *
   * A fogged map confines a route to its revealed floor instead (GM decision of
   * 13.09.2026), plus the cells the selected figure stands on, so one put down
   * in the black can still step out. The server refuses a step into the black on
   * the drop as well, which is why the same predicate also guards the landings
   * the renderer snaps off a route (`enforcedFloor`).
   *
   * An open map, and a dynamic one before its first field of view, confine
   * nothing: every point is walkable, and what stands in the way — walls on
   * revealed floor included, since 13.09.2026 — arrives as bare segments
   * (`blocker:sync`).
   */
  const pushWalkPassable = useCallback(() => {
    const renderer = rendererRef.current;
    const current = useSceneStore.getState().effectiveScene;
    if (!renderer) return;
    if (!current) {
      renderer.setWalkPassable(null);
      return;
    }
    // Cover blocks legs whatever else does (stage 16c, GM decision): the car is
    // in the way of a body even where it is not in the way of an eye, and it is
    // in everybody's list because everybody can see it. A **wreck** stops
    // blocking, exactly as it stops stopping bullets.
    const coverEdges = coverMovementSegments(useCoverStore.getState().covers);
    if (useAuthStore.getState().user?.role === ROLE_GM) {
      const segments = [
        ...movementSegments(useWallStore.getState().walls),
        ...coverEdges,
        ...sceneBoundsSegments(current),
      ];
      renderer.setWalkPassable(
        () => true,
        (from, to) => isSegmentClear(from, to, segments),
      );
      return;
    }
    const wallState = useWallStore.getState();
    // A barrier is looked through and not walked through (stage 42a). The field
    // of view says nothing about it, so the server hands a player the ones in
    // sight as bare segments, and they stop a step exactly as a car does. A map
    // without dynamic vision has no field of view at all, so there the same list
    // carries the walls on revealed floor too (13.09.2026).
    const stepEdges = [...coverEdges, ...wallState.blockers];
    const canStep =
      stepEdges.length > 0
        ? (from: ScenePoint, to: ScenePoint) => isSegmentClear(from, to, stepEdges)
        : undefined;
    const floor = walkFloorFor(current.visibility, wallState.hasVision);
    if (floor === 'sight') {
      const polygons = wallState.polygons;
      // Kilka oczu naraz (przejęta kamera, wspólny widok drużyny): krok musi
      // zmieścić się w jednym z nich, inaczej trasa szła przez ścianę (66e, pkt 16).
      const inOneEye = sightStepTest(polygons, current.grid.sizePx / 2);
      const sightStep =
        inOneEye && canStep
          ? (from: ScenePoint, to: ScenePoint) => canStep(from, to) && inOneEye(from, to)
          : (inOneEye ?? canStep);
      renderer.setWalkPassable((point) => isPointVisible(point, polygons), sightStep);
      return;
    }
    // A mask that has not arrived yet, or still describes the previous map,
    // confines nothing: the server judges the drop either way.
    const fog = useFogStore.getState().fog;
    if (floor === 'revealed' && fog?.sceneId === current.id) {
      const cell = current.grid.sizePx;
      // Read on every call: the closure outlives any one selection or step.
      const standing = () => {
        const id = useSelectionStore.getState().tokenId;
        const token = id ? useTokenStore.getState().tokens[id] : undefined;
        return token ? { x: token.x, y: token.y, extent: token.size * cell } : null;
      };
      const onFloor = fogFloorPassable(fog, standing);
      renderer.setWalkPassable(onFloor, canStep, onFloor);
      return;
    }
    renderer.setWalkPassable(() => true, canStep);
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushWalkPassable();
    const unsubWalls = useWallStore.subscribe(pushWalkPassable);
    const unsubScene = useSceneStore.subscribe(pushWalkPassable);
    const unsubCovers = useCoverStore.subscribe(pushWalkPassable);
    // A reveal widens the floor a player may plan on (13.09.2026). Only the
    // stored mask counts: the GM's brush preview changes the store on every
    // pointer move and would flood the reach shading for nothing.
    const unsubFog = useFogStore.subscribe((state, previous) => {
      if (state.fog !== previous.fog) pushWalkPassable();
    });
    return () => {
      unsubWalls();
      unsubScene();
      unsubCovers();
      unsubFog();
    };
  }, [ready, pushWalkPassable]);

  /** „Powalony", „nie twoja tura" — the cursor says no before the click does. */
  const pushWalkRefusal = useCallback(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const selected = useSelectionStore.getState().tokenId;
    renderer.setWalkRefusal(
      walkRefusalFor(
        selected,
        useCombatStore.getState().combat,
        selected ? useTokenStore.getState().tokens[selected] : undefined,
        useAuthStore.getState().user?.role === ROLE_GM,
        useSceneStore.getState().scene,
      ),
    );
  }, []);

  useEffect(() => {
    if (!ready) return;
    const pushCupHeld = () => rendererRef.current?.setCupHeld(useRollStore.getState().cupHeld);
    pushCupHeld();
    return useRollStore.subscribe(pushCupHeld);
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    pushWalkRefusal();
    const unsubSelection = useSelectionStore.subscribe(pushWalkRefusal);
    const unsubCombat = useCombatStore.subscribe(pushWalkRefusal);
    const unsubTokens = useTokenStore.subscribe(pushWalkRefusal);
    // Blokada ruchu jest cechą sceny (12.09), więc przekręcenie jej przez MG
    // musi dojść tą samą drogą, co powalenie figury — inaczej gracz miałby
    // kursor „nie wolno" jeszcze długo po otwarciu mapy.
    const unsubScene = useSceneStore.subscribe(pushWalkRefusal);
    const unsubNetRuns = useNetRunStore.subscribe(pushWalkRefusal);
    return () => {
      unsubSelection();
      unsubCombat();
      unsubTokens();
      unsubScene();
      unsubNetRuns();
    };
  }, [ready, pushWalkRefusal]);
}
