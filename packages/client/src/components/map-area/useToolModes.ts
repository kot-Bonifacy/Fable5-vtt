import { useEffect } from 'react';
import { useAttackStore } from '../../stores/attackStore.js';
import { useAnimalTurnStore } from '../../stores/animalTurnStore.js';
import { useSceneSelectionStore } from '../../stores/sceneSelectionStore.js';
import { useMapToolStore } from '../../stores/mapToolStore.js';
import { useStorePush } from './useStorePush.js';
import type { MapHandle } from './map-ref.js';

/** Uzbrojone narzędzie i zaznaczony obiekt sceny: tryby renderera z magazynów. */
export function useToolModes(map: MapHandle, isGm: boolean): void {
  const placement = useMapToolStore((s) => s.tokenPlacement);
  const tool = useMapToolStore((s) => s.tool);
  const fogMode = useMapToolStore((s) => s.fogMode);
  const fogShape = useMapToolStore((s) => s.fogShape);
  const fogRadius = useMapToolStore((s) => s.fogRadius);
  const drawTool = useMapToolStore((s) => s.drawTool);
  const drawColor = useMapToolStore((s) => s.drawColor);
  const drawWidth = useMapToolStore((s) => s.drawWidth);
  const drawFilled = useMapToolStore((s) => s.drawFilled);
  const drawFontSize = useMapToolStore((s) => s.drawFontSize);
  const drawGmOnly = useMapToolStore((s) => s.drawGmOnly);
  const wallKind = useMapToolStore((s) => s.wallKind);
  const wallSnapGrid = useMapToolStore((s) => s.wallSnapGrid);
  const targeting = useAttackStore((s) => s.targeting);
  const animalOrder = useAnimalTurnStore((s) => s.picking);

  useEffect(() => {
    if (!placement) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') useMapToolStore.getState().setTokenPlacement(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [placement]);

  // Tools are renderer modes, not React state — push the flags.
  useEffect(() => {
    if (!map.ready) return;
    map.ref.current?.setRulerMode(tool === 'ruler');
    map.ref.current?.setNotePlacing(tool === 'note' && isGm);
    map.ref.current?.setSpawnPlacing(tool === 'spawn' && isGm);
    map.ref.current?.setFogBrush({
      armed: tool === 'fog' && isGm,
      mode: fogMode,
      shape: fogShape,
      radius: fogRadius,
    });
    map.ref.current?.setDrawMode({
      armed: tool === 'draw',
      tool: drawTool,
      style: { color: drawColor, width: drawWidth, filled: drawFilled },
      gmOnly: isGm && drawGmOnly,
      fontSize: drawFontSize,
    });
    map.ref.current?.setWallTool({
      armed: tool === 'wall' && isGm,
      kind: wallKind,
      snapGrid: wallSnapGrid,
    });
    map.ref.current?.setCoverTool({ armed: tool === 'cover' && isGm });
    map.ref.current?.setZoneTool({ armed: tool === 'zone' && isGm });
    map.ref.current?.setLightTool({ armed: tool === 'light' && isGm });
    map.ref.current?.setAccessPointTool({ armed: tool === 'netpoint' && isGm });
  }, [
    map.ready,
    tool,
    isGm,
    fogMode,
    fogShape,
    fogRadius,
    drawTool,
    drawColor,
    drawWidth,
    drawFilled,
    drawFontSize,
    drawGmOnly,
    wallKind,
    wallSnapGrid,
  ]);

  useEffect(() => {
    if (!map.ready) return;
    map.ref.current?.setTargeting(targeting !== null || animalOrder !== null);
  }, [map.ready, targeting, animalOrder]);

  /**
   * Zaznaczenie obiektu należy do warstwy (27k): odłożenie narzędzia albo
   * przejście na inne zdejmuje obrys. Inaczej po przejściu ze ścian na światła
   * `Delete` skasowałby ścianę, której nikt już nie widzi jako wybranej.
   */
  useEffect(() => {
    useSceneSelectionStore.getState().clear();
  }, [tool]);

  // Store jest źródłem prawdy, renderer maluje. Esc i klik w figurę zmieniają
  // zaznaczenie z pominięciem renderera, więc obrys musi iść za store'em.
  useStorePush(
    map,
    (renderer) => renderer.setSceneSelection(useSceneSelectionStore.getState().selected),
    [useSceneSelectionStore],
  );
}
