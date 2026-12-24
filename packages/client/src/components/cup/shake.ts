import type { RollToss } from '@vtt/shared';
import { useSettingsStore } from '../../stores/settingsStore.js';

export interface ShakeSample {
  x: number;
  y: number;
  t: number;
}

const RATTLE_SOUNDS = [3, 5, 7, 9, 11].map((n) => `/dice/sounds/dicehit/dicehit_metal${n}.mp3`);

/** How far back into the shake the release direction looks. */
export const TOSS_WINDOW_MS = 120;

/** Below this travel the release has no readable direction — random throw. */
const TOSS_MIN_TRAVEL_PX = 8;

/** Shake speed (px/ms) → toss strength 0–3. */
export function strengthFromSpeed(speed: number): number {
  if (speed >= 1.5) return 3;
  if (speed >= 0.8) return 2;
  if (speed >= 0.3) return 1;
  return 0;
}

/** SHA-256 digest of the shake samples (hex). Falls back to FNV-1a. */
export async function digestSamples(samples: ShakeSample[]): Promise<string> {
  const data = new Float64Array(samples.length * 3);
  samples.forEach((s, i) => {
    data[i * 3] = s.x;
    data[i * 3 + 1] = s.y;
    data[i * 3 + 2] = s.t;
  });
  try {
    const hash = await crypto.subtle.digest('SHA-256', data.buffer);
    return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    let h = 0x811c9dc5;
    for (const byte of new Uint8Array(data.buffer)) {
      h = Math.imul(h ^ byte, 0x01000193) >>> 0;
    }
    return h.toString(16);
  }
}

/**
 * Release direction + point from the tail of the shake: the throw continues
 * the hand's last motion. A hand that is (nearly) still at release tips the
 * cup over in a random direction — the dice still pour out at the cursor.
 */
export function tossFromRecent(recent: ShakeSample[], now: number): RollToss | undefined {
  const last = recent[recent.length - 1];
  if (!last) return undefined;
  const windowStart = now - TOSS_WINDOW_MS;
  let start = last;
  for (let i = recent.length - 2; i >= 0; i--) {
    if (recent[i]!.t < windowStart) break;
    start = recent[i]!;
  }
  const dx = last.x - start.x;
  const dy = last.y - start.y;
  const travel = Math.hypot(dx, dy);
  const clamp01 = (n: number) => Math.min(Math.max(n, 0), 1);
  const originX = clamp01(last.x / window.innerWidth);
  const originY = clamp01(last.y / window.innerHeight);
  if (travel < TOSS_MIN_TRAVEL_PX || last.t < windowStart) {
    const angle = Math.random() * 2 * Math.PI;
    return { dirX: Math.cos(angle), dirY: Math.sin(angle), originX, originY };
  }
  return { dirX: dx / travel, dirY: dy / travel, originX, originY };
}

/**
 * Shake speed (px/ms) over the tail of the gesture — what the hand was doing
 * AT the moment of release, not averaged over the whole shake. Idle time
 * counts as slowdown, so shaking hard, stopping and letting go throws gently.
 */
export function tailSpeed(recent: ShakeSample[], now: number): number {
  const tail = recent.filter((s) => s.t >= now - TOSS_WINDOW_MS);
  if (tail.length < 2) return 0;
  let path = 0;
  for (let i = 1; i < tail.length; i++) {
    path += Math.hypot(tail[i]!.x - tail[i - 1]!.x, tail[i]!.y - tail[i - 1]!.y);
  }
  return path / (now - tail[0]!.t);
}

/**
 * `energy` (0–1) is how hard the hand is shaking; the user's one sound slider
 * (0–100 — the cup had its own until 24.09) scales the whole thing, and zero
 * silences it outright.
 */
export function playRattle(energy: number): void {
  const setting = useSettingsStore.getState().soundVolume / 100;
  if (setting <= 0) return;
  const src = RATTLE_SOUNDS[Math.floor(Math.random() * RATTLE_SOUNDS.length)]!;
  const audio = new Audio(src);
  // Doubled 25.09 (MG: too quiet at the default slider of 50) — a hard shake now
  // sits level with the „kubek gotowy" chime (0.36 at 50).
  audio.volume = Math.min(0.25 + energy * 0.5, 1) * setting;
  void audio.play().catch(() => undefined);
}
