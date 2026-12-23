import type { CpredAmmoSpread } from '../ammo.js';
import {
  CPRED_RANGE_BANDS,
  dvForRange,
  type AutofireProfile,
  type RangeDvTable,
} from '../compendium.js';
import { CPRED_VEHICLE_MOVING_MELEE_DV } from '../vehicles.js';
import { CPRED_EVERYDAY_DV, type CpredAttackMode } from './modes.js';
import type { CpredAttackMeta, CpredAttackTarget } from './types.js';

/** The range band a distance falls into, or null when it is off the table. */
export function rangeBandFor(metres: number): (typeof CPRED_RANGE_BANDS)[number] | null {
  return CPRED_RANGE_BANDS.find((band) => metres >= band.min && metres <= band.max) ?? null;
}

/**
 * DV a spread of shot faces, band by band — a **house rule** (MG, 28.11.2026).
 *
 * RAW is one attack against DV 13 that hits everybody „do 6 m przed tobą"
 * (s. 174). At this table the shot carries further: the cone reaches
 * `spread.coneRangeM`, the **one** attack roll is compared with the DV of each
 * figure's own distance, and that DV comes off the gun's range table. The first
 * band keeps the shell's DV, so 0–6 m against DV 13 is the rulebook untouched;
 * a gun without a table (a hand-typed row) faces the shell's DV all the way out.
 * Bands that start past the cone's reach are `null` — nothing there to hit.
 */
export function cpredSpreadDvTable(
  spread: Pick<CpredAmmoSpread, 'dv' | 'coneRangeM'>,
  rangeDv: RangeDvTable | undefined,
): RangeDvTable {
  return CPRED_RANGE_BANDS.map((band, index) =>
    band.min > spread.coneRangeM ? null : index === 0 ? spread.dv : (rangeDv?.[index] ?? spread.dv),
  );
}

/** DV of a burst at this distance; null when the autofire table does not reach. */
export function autofireDvForRange(
  profile: AutofireProfile | undefined,
  metres: number,
): number | null {
  if (!profile) return null;
  return dvForRange(profile.rangeDv, metres);
}

/**
 * The burst's damage multiplier: how far the roll beat the DV, never more than
 * the weapon's cap and never less than one (a hit always does its 2d6).
 */
export function autofireMultiplier(margin: number, max: number): number {
  return Math.max(1, Math.min(Math.round(margin), Math.round(max)));
}

export type DvResult = { dv: number | null; source: CpredAttackMeta['dvSource'] };

export function attackDv(
  mode: CpredAttackMode,
  melee: boolean,
  resolved: { rangeDv?: RangeDvTable; autofire?: AutofireProfile; spreadDvTable?: RangeDvTable },
  target: CpredAttackTarget,
): DvResult | 'OUT_OF_RANGE' {
  // The suppressing player's own total becomes the DV their targets face.
  if (mode === 'suppressive') return { dv: null, source: 'suppressive' };
  // A spread of shot: „wykonujesz 1 atak dystansowy … przeciwko PT 13" up to
  // 6 m (s. 174), and past that the gun's own table (house rule 28.11.2026).
  if (resolved.spreadDvTable !== undefined) {
    const dv = dvForRange(resolved.spreadDvTable, target.metres);
    return dv === null ? 'OUT_OF_RANGE' : { dv, source: 'spread' };
  }
  if (melee && target.vehicle) {
    // „Nieruchomy pojazd nie może robić uników i ataki wręcz … trafiają
    // automatycznie … jeśli pojazd porusza się, trafienie atakiem bronią białą
    // w słaby punkt ma PT 13” (s. 191) — i każdy inny cios w jadące auto też
    // (rozstrzygnięcie 65d1: podręcznik nie daje ciosowi bez Celowania łatwiej).
    return target.vehicle.moving
      ? { dv: CPRED_VEHICLE_MOVING_MELEE_DV, source: 'vehicle-moving' }
      : { dv: 0, source: 'vehicle-still' };
  }
  if (melee) {
    return target.evasionDv !== undefined
      ? { dv: target.evasionDv, source: 'evasion' }
      : { dv: CPRED_EVERYDAY_DV, source: 'everyday' };
  }
  const dv =
    mode === 'autofire'
      ? autofireDvForRange(resolved?.autofire, target.metres)
      : dvForRange(resolved?.rangeDv, target.metres);
  if (dv === null) return 'OUT_OF_RANGE';
  return { dv, source: mode === 'autofire' ? 'autofire' : 'range' };
}

/** Outcome of one attack roll against its DV. */
export interface CpredAttackOutcome {
  hit: boolean;
  /** How far the roll beat the DV; 0 or less on a miss. */
  margin: number;
  /** Burst damage multiplier, present only for autofire hits. */
  multiplier?: number;
}

/**
 * Judges a roll against a DV. Ties go to the defender, so the total has to be
 * strictly higher — the single place that rule is encoded.
 */
export function resolveCpredAttack(
  total: number,
  dv: number,
  autofireMax?: number,
): CpredAttackOutcome {
  const margin = total - dv;
  const hit = margin > 0;
  if (!hit) return { hit, margin };
  return {
    hit,
    margin,
    ...(autofireMax ? { multiplier: autofireMultiplier(margin, autofireMax) } : {}),
  };
}

/**
 * Whether one figure gets out of an area attack it chose to evade.
 *
 * A blast asks the jumper to roll *more* than the attack — „musi rzucić więcej
 * niż twój rzut" (s. 174) — so a tie stays in the crater. A spread of shot only
 * says the target „może … Unikać" (s. 174): an ordinary Dodge, and there
 * „Broniący wygrywa remisy" (s. 172).
 */
export function cpredAreaEvasionClears(
  shape: 'blast' | 'cone',
  evasionTotal: number,
  attackTotal: number,
): boolean {
  return shape === 'cone' ? evasionTotal >= attackTotal : evasionTotal > attackTotal;
}
