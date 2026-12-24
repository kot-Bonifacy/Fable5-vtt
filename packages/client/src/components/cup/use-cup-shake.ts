import { useEffect, useRef, useState } from 'react';
import { MAX_GESTURE_STRENGTH } from '@vtt/shared';
import { sweepDice } from '../../dice3d.js';
import type { CupMode } from './cup-mode.js';
import { throwCup } from './cup-throw.js';
import {
  TOSS_WINDOW_MS,
  playRattle,
  strengthFromSpeed,
  tailSpeed,
  tossFromRecent,
  type ShakeSample,
} from './shake.js';

const RATTLE_MIN_GAP_MS = 90;
const RATTLE_MIN_TRAVEL_PX = 45;
const MAX_SAMPLES = 512;

/** Potrząsanie: od chwytu do puszczenia (rzut) albo `Esc` (kubek wraca). */
export function useCupShake(mode: CupMode) {
  const [shaking, setShaking] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const cupRef = useRef<HTMLDivElement | null>(null);
  const samplesRef = useRef<ShakeSample[]>([]);
  /** Tail of the shake (uncapped, trimmed to the toss window) — throw direction. */
  const recentRef = useRef<ShakeSample[]>([]);
  const rattleRef = useRef({ lastAt: 0, travel: 0, lastX: 0, lastY: 0 });
  /** 0–1 wobble amplitude fed by motion, decaying when the cursor stops. */
  const energyRef = useRef(0);
  const modeRef = useRef<CupMode>(mode);
  modeRef.current = mode;

  useEffect(() => {
    if (!shaking) return;

    const onMove = (e: PointerEvent) => {
      const now = performance.now();
      const samples = samplesRef.current;
      if (samples.length < MAX_SAMPLES) {
        samples.push({ x: e.clientX, y: e.clientY, t: now });
      }
      const recent = recentRef.current;
      const prev = recent[recent.length - 1];
      recent.push({ x: e.clientX, y: e.clientY, t: now });
      while (recent.length > 2 && now - recent[1]!.t >= TOSS_WINDOW_MS) recent.shift();
      if (prev && now > prev.t) {
        const v = Math.hypot(e.clientX - prev.x, e.clientY - prev.y) / (now - prev.t);
        energyRef.current = Math.max(energyRef.current, Math.min(v / 1.5, 1));
      }
      setPos({ x: e.clientX, y: e.clientY });

      const r = rattleRef.current;
      r.travel += Math.hypot(e.clientX - r.lastX, e.clientY - r.lastY);
      r.lastX = e.clientX;
      r.lastY = e.clientY;
      if (r.travel >= RATTLE_MIN_TRAVEL_PX && now - r.lastAt >= RATTLE_MIN_GAP_MS) {
        playRattle(Math.min(r.travel / 200, 1));
        r.lastAt = now;
        r.travel = 0;
      }
    };

    const putDown = () => {
      setShaking(false);
      setPos(null);
      samplesRef.current = [];
      recentRef.current = [];
    };
    const onUp = () => {
      const samples = samplesRef.current;
      const recent = recentRef.current;
      putDown();
      const now = performance.now();
      const strength = Math.min(strengthFromSpeed(tailSpeed(recent, now)), MAX_GESTURE_STRENGTH);
      throwCup(modeRef.current, samples, { strength, toss: tossFromRecent(recent, now) });
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') putDown();
    };

    // Wobble amplitude follows the hand: impulses from pointer moves decay
    // exponentially, so a stopped cursor means a still cup within ~0.5 s.
    let raf = 0;
    let lastFrame = performance.now();
    const animateRattle = (t: number) => {
      energyRef.current *= Math.exp(-(t - lastFrame) / 180);
      lastFrame = t;
      if (energyRef.current < 0.02) energyRef.current = 0;
      cupRef.current?.style.setProperty('--rattle', (energyRef.current * 9).toFixed(2));
      raf = requestAnimationFrame(animateRattle);
    };
    raf = requestAnimationFrame(animateRattle);

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', putDown);
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      cupRef.current?.style.removeProperty('--rattle');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', putDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [shaking]);

  const startShake = (e: React.PointerEvent) => {
    // Grabbing the cup scoops any dice still tumbling back into it.
    sweepDice();
    samplesRef.current = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
    recentRef.current = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
    rattleRef.current = { lastAt: 0, travel: 0, lastX: e.clientX, lastY: e.clientY };
    energyRef.current = 0;
    setPos({ x: e.clientX, y: e.clientY });
    setShaking(true);
  };

  return { shaking, pos, cupRef, startShake };
}
