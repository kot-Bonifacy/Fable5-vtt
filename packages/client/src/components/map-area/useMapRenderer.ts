import { type RefObject, useEffect, useRef, useState } from 'react';
import { MapRenderer } from '../../map/MapRenderer.js';
import { exposeMapToE2E } from '../../e2e-hook.js';
import { setMapDropTarget } from '../../map/map-drop.js';
import { setMapApproacher } from '../../map/map-approach.js';
import { setSteerHandler, setTokenLocator, shootCoverAt, throwAtPoint } from '../../hud.js';
import { jumpAtPoint } from '../../jump.js';
import { useAnimalTurnStore } from '../../stores/animalTurnStore.js';
import { useMapToolStore } from '../../stores/mapToolStore.js';
import { obstacleClickAt, vehicleClickAt } from './chase-clicks.js';
import type { MapAreaSetters, MapHandle } from './map-ref.js';
import { createPlacedToken } from './token-clicks.js';
import { wireChase } from './wire-chase.js';
import { wireFigures } from './wire-figures.js';
import { wireSceneObjects } from './wire-scene-objects.js';
import { wireSceneTools } from './wire-scene-tools.js';
import { wireWalk } from './wire-walk.js';

/**
 * What a bare click on the map means, in the order the answers outrank each
 * other: putting a token down, shooting the car under the pointer, and —
 * handled by the renderer once this returns false — walking.
 *
 * Cover sits in the middle for a reason (stage 16c). A car is scenery to
 * anybody with empty hands, so it must not swallow the click that would have
 * started a walk; with a weapon in hand it is a target, and „ostrzelaj
 * samochód" has to be reachable without a menu.
 */
function clickOnMap(renderer: MapRenderer, worldX: number, worldY: number): boolean {
  const pending = useMapToolStore.getState().tokenPlacement;
  if (pending && createPlacedToken(pending, worldX, worldY)) return true;
  // „Bierz go!” czeka na figurę (`fireAtToken`): klik obok niej — w mebel,
  // w podłogę — nie gryzie kanapy i nie rusza psa marszem (12.12.2026).
  if (useAnimalTurnStore.getState().picking) return true;
  if (obstacleClickAt(renderer, worldX, worldY)) return true;
  // Auto na scenie pościgu (65b): klik w wolny fotel sadza w nim figurę,
  // w resztę auta nic nie robi (menu auta — prawy przycisk, 21.11). Przed
  // granatem i skokiem nie — to one rozbrajają się klikiem obok, a auto jest
  // dużym celem.
  if (vehicleClickAt(renderer, worldX, worldY)) return true;
  // Skok w ręku (19.10.2026) bierze klik przed granatem: to on był ostatnim
  // wyborem z paska, a klik obok pól go odkłada, zamiast rzucać.
  if (jumpAtPoint(worldX, worldY)) return true;
  // A grenade in hand outranks the car: the charge is aimed at the square,
  // and that square may well be the one the car is standing on (stage 16d).
  if (throwAtPoint(worldX, worldY)) return true;
  return shootCoverAt(worldX, worldY);
}

/**
 * Renderer mapy na czas życia `MapArea`: powstaje raz, dostaje wszystkie
 * wywołania zwrotne i zgłasza się tym, którzy pytają mapę spoza niej.
 * `ready` mówi, że Pixi stoi i można mu podawać stan.
 */
export function useMapRenderer(
  hostRef: RefObject<HTMLDivElement | null>,
  setters: MapAreaSetters,
): MapHandle {
  const ref = useRef<MapRenderer | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const renderer = new MapRenderer();
    renderer.onBackgroundLoad = setters.setBackgroundLoad;
    renderer.onMapClick = (x, y) => clickOnMap(renderer, x, y);
    wireChase(renderer);
    wireFigures(renderer, setters);
    wireWalk(renderer, setters);
    wireSceneTools(renderer);
    wireSceneObjects(renderer);
    ref.current = renderer;
    exposeMapToE2E(renderer);
    // Etap 46b2: wiersz ekwipunku upuszczony na płótno pyta tędy o punkt sceny.
    setMapDropTarget(renderer);
    // „Podejdź sam” (20.12.2026): menu, okna i karta proszą tędy o marsz.
    setMapApproacher(renderer);
    let cancelled = false;
    void renderer.init(host).then(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
      setReady(false);
      setSteerHandler(null);
      setTokenLocator(null);
      exposeMapToE2E(null);
      setMapDropTarget(null);
      setMapApproacher(null);
      renderer.destroy();
      ref.current = null;
    };
  }, []);

  return { ref, ready };
}
