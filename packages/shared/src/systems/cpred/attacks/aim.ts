import type { CpredAmmoProfile } from '../ammo.js';
import { hitLocationForAim, type CpredAimPoint, type CpredHitLocation } from '../locations.js';
import { canAimInMode } from './modes.js';
import type { AskedAttack } from './request.js';
import type { CpredPlannedTarget } from './types.js';

/** W co strzelec celuje i ile z tego zostaje przy tym celu, trybie i naboju. */
export interface AttackAim {
  aimedAt: CpredAimPoint | undefined;
  /** Słaby punkt auta (s. 191). */
  weakSpot: boolean;
  /** Koło auta (24.11). */
  wheel: boolean;
  /** Cokolwiek z trzech powyżej — Celowanie zapłacone. */
  aimed: boolean;
  location: CpredHitLocation;
}

export function settleAim(
  { request, mode }: AskedAttack,
  ammo: CpredAmmoProfile | null,
  target: CpredPlannedTarget,
): AttackAim {
  // An object has neither a head nor hands, so the −8 and the effects of an
  // aimed shot are simply off for cover and for a patch of ground — silently,
  // because the bar keeps the shooter's last choice armed and refusing the shot
  // over it would be noise.
  //
  // The same silence covers shot: „Bronią załadowaną amunicją śrutową nie można
  // Celować" (s. 174) is a fact about the load, not a mistake in the request.
  //
  // Melee is *not* excluded: „Wykonujesz pojedynczy … atak Dystansowy lub
  // Wręcz, z modyfikatorem -8" (s. 170) — a machete may be aimed at a head.
  const aimedAt: CpredAimPoint | undefined =
    request.aimedAt !== undefined &&
    canAimInMode(mode) &&
    ammo?.noAim !== true &&
    target.cover !== true &&
    target.point !== true &&
    target.vehicle === undefined
      ? request.aimedAt
      : undefined;
  // Słaby punkt pojazdu (s. 191): „pojedynczy strzał lub atak bronią białą”,
  // nie szyba i nie śrut (`noAim`). Poza tym pole przepada po cichu, jak wyżej.
  const aimsAtCar =
    target.vehicle !== undefined &&
    target.vehicle.window !== true &&
    canAimInMode(mode) &&
    ammo?.noAim !== true;
  // Koło (24.11) — ta sama brama co słaby punkt, plus koło do przestrzelenia.
  const wheel = request.wheel === true && aimsAtCar && (target.vehicle?.wheelsLeft ?? 0) > 0;
  const weakSpot = request.weakSpot === true && aimsAtCar && !wheel;
  const aimed = aimedAt !== undefined || weakSpot || wheel;
  const location: CpredHitLocation = aimedAt ? hitLocationForAim(aimedAt) : 'body';
  return { aimedAt, weakSpot, wheel, aimed, location };
}
