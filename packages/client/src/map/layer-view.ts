import type { Container, RenderTexture } from 'pixi.js';
import type { SceneView } from '@vtt/shared';

/**
 * Co warstwa mapy wie o widoku (etap 92e). Funkcje, a nie wartości: scena, rola
 * i zbliżenie zmieniają się w `MapRenderer`, a warstwa ma czytać stan bieżący.
 */
export interface LayerView {
  scene(): SceneView | null;
  isGm(): boolean;
  viewerId(): string | null;
  /** Ile pikseli sceny ma piksel ekranu — podpisy i uchwyty nie rosną z mapą. */
  scale(): number;
  /** Składa kontener spoza sceny w teksturę (mgła, pole widzenia). */
  render(container: Container, target: RenderTexture): void;
}

/** Uchwyt stojący na mapie (klamka, lampa, gniazdo, pinezka) i kto bierze klik. */
export interface HandleClicks<Id> {
  /** Narzędzie tej warstwy jest w ręku — klik należy do niego, nie do uchwytu. */
  armed(): boolean;
  click(id: Id): void;
}
