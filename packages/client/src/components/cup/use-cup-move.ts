import { useEffect, useRef, useState } from 'react';
import {
  clampCupPosition,
  defaultCupPosition,
  readCupViewport,
  useCupPlacement,
  type CupPoint,
} from '../../cup-placement.js';

/** Krótszy ruch odblokowanego kubka to drgnięcie ręki, nie przestawienie. */
const CUP_MOVE_MIN_TRAVEL_PX = 4;

/** Przestawianie odblokowanego kubka; `placed` to miejsce teraz, null — róg ekranu. */
export function useCupMove() {
  const placement = useCupPlacement();
  const { place } = placement;
  const [unlocked, setUnlocked] = useState(false);
  const [moving, setMoving] = useState(false);
  const [dragPoint, setDragPoint] = useState<CupPoint | null>(null);
  /** Chwyt odblokowanego kubka: odsunięcie ręki od rogu kubka i punkt startu. */
  const gripRef = useRef({ dx: 0, dy: 0, startX: 0, startY: 0, moved: false });
  const placed = dragPoint ?? placement.position;

  useEffect(() => {
    if (!moving) return;
    const stop = () => {
      setMoving(false);
      setDragPoint(null);
    };
    const pointAt = (e: PointerEvent): CupPoint =>
      clampCupPosition(
        { x: e.clientX - gripRef.current.dx, y: e.clientY - gripRef.current.dy },
        readCupViewport(),
      );
    const onMove = (e: PointerEvent) => {
      const grip = gripRef.current;
      if (Math.hypot(e.clientX - grip.startX, e.clientY - grip.startY) >= CUP_MOVE_MIN_TRAVEL_PX) {
        grip.moved = true;
      }
      if (grip.moved) setDragPoint(pointAt(e));
    };
    const onUp = (e: PointerEvent) => {
      if (gripRef.current.moved) place(pointAt(e));
      stop();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Odłożyć ma się przestawianie, nie załadowany rzut ani narzędzie mapy.
      e.stopPropagation();
      stop();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [moving, place]);

  const startMove = (e: React.PointerEvent) => {
    const from = placed ?? defaultCupPosition(placement.viewport);
    gripRef.current = {
      dx: e.clientX - from.x,
      dy: e.clientY - from.y,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    setMoving(true);
  };

  return {
    placed,
    viewport: placement.viewport,
    /** Kubek stoi gdzie indziej niż w swoim rogu. */
    away: placement.position !== null,
    unlocked,
    moving,
    startMove,
    toggleLock: () => setUnlocked((value) => !value),
    resetPlace: () => place(null),
  };
}
