import type { MapRenderer } from '../../map/MapRenderer.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { clearRuler, sendRuler } from '../../socket.js';
import { useRulerStore } from '../../stores/rulerStore.js';
import { useSceneSelectionStore } from '../../stores/sceneSelectionStore.js';
import { useSceneCardStore } from '../../stores/sceneCardStore.js';
import { moveSceneObject } from './scene-objects.js';

/** Obiekty sceny już stojące (zaznaczenie, karta, uchwyty) i linijka. */
export function wireSceneObjects(renderer: MapRenderer): void {
  // ── sceneria: zaznaczenie i karta pod dwuklikiem (etap 27k) ──────────────
  renderer.onSceneSelect = (ref) => useSceneSelectionStore.getState().select(ref);
  renderer.onSceneHover = (ref) => useSceneSelectionStore.getState().setHovered(ref);
  // Dwuklik otwiera kartę — **tę samą** dla wszystkich siedmiu rodzajów
  // (etap 27l). Do 27l dwuklik w ścianę, osłonę i rysunek nie robił nic,
  // a w lampę przestrajał ją do ustawień z paska; jedno i drugie zniknęło
  // razem z powodem, dla którego istniało.
  renderer.onSceneActivate = (ref) => useSceneCardStore.getState().openCard(ref);
  // Uchwyt puszczony (27l): jedno zdarzenie na rodzaj, ta sama droga, którą
  // idą pozostałe zmiany obiektu. Renderer podaje **kształt**, nie payload —
  // to tutaj wie się, którym zdarzeniem obiekt tego rodzaju się zapisuje.
  renderer.onSceneTransform = (ref, shape) => void moveSceneObject(ref, shape);
  renderer.onRulerChange = (points) => {
    const current = useSceneStore.getState().effectiveScene;
    useRulerStore.getState().setLocal(points);
    if (!current) return;
    if (points) sendRuler(current.id, points, useRulerStore.getState().privateMode);
    else clearRuler(current.id);
  };
}
