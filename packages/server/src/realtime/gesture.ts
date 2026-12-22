import type { RollGesture, RollToss } from '@vtt/shared';
import { MAX_GESTURE_ENTROPY_LENGTH, MAX_GESTURE_STRENGTH } from '@vtt/shared';

/**
 * Sanitizes the optional throw vector: all four numbers must be finite, the
 * direction non-degenerate. The direction is re-normalized and the origin
 * clamped to the viewport, so clients can never inject wild values into other
 * viewers' animations.
 */
function sanitizeToss(raw: unknown): RollToss | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { dirX, dirY, originX, originY } = raw as Record<string, unknown>;
  const nums = [dirX, dirY, originX, originY];
  if (!nums.every((n): n is number => typeof n === 'number' && Number.isFinite(n))) {
    return undefined;
  }
  const length = Math.hypot(dirX as number, dirY as number);
  if (length < 1e-6) return undefined;
  const clamp01 = (n: number) => Math.min(Math.max(n, 0), 1);
  return {
    dirX: (dirX as number) / length,
    dirY: (dirY as number) / length,
    originX: clamp01(originX as number),
    originY: clamp01(originY as number),
  };
}

/**
 * Sanitizes the optional cup gesture: clamps the strength, drops malformed or
 * oversized payloads (the entropy is free-form client data — it only ever
 * feeds a hash, but we keep it bounded).
 */
export function sanitizeGesture(raw: unknown): RollGesture | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { entropy, strength, toss } = raw as {
    entropy?: unknown;
    strength?: unknown;
    toss?: unknown;
  };
  if (typeof entropy !== 'string' || entropy.length === 0) return undefined;
  if (entropy.length > MAX_GESTURE_ENTROPY_LENGTH) return undefined;
  const clamped =
    typeof strength === 'number' && Number.isFinite(strength)
      ? Math.min(Math.max(Math.round(strength), 0), MAX_GESTURE_STRENGTH)
      : 0;
  const gesture: RollGesture = { entropy, strength: clamped };
  const sanitizedToss = sanitizeToss(toss);
  if (sanitizedToss) gesture.toss = sanitizedToss;
  return gesture;
}
