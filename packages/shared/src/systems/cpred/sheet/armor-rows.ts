import {
  ARMOR_LOCATIONS,
  ARMOR_PENALTY_MIN,
  ARMOR_SP_MAX,
  type ArmorLocation,
} from '../locations.js';
import { isInteger, issue, validateRows, type SheetReading } from './readers.js';
import type { CpredArmorRow } from './rows.js';

/** Łata „Prowizorki” na sztuce pancerza; zepsuta odpada po cichu. */
function readFieldRepair(raw: unknown): Pick<CpredArmorRow, 'fieldRepair'> | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { restoredFrom, minutes, expiresAtRound, expiresAtMinute } = raw as Record<string, unknown>;
  if (!isInteger(restoredFrom) || restoredFrom < 0 || restoredFrom > ARMOR_SP_MAX) return undefined;
  if (!isInteger(minutes) || minutes <= 0) return undefined;
  return {
    fieldRepair: {
      restoredFrom,
      minutes,
      ...(isInteger(expiresAtRound) && expiresAtRound >= 0 ? { expiresAtRound } : {}),
      ...(isInteger(expiresAtMinute) && expiresAtMinute >= 0 ? { expiresAtMinute } : {}),
    },
  };
}

/** Lista pancerza z łaty albo z bazy. */
export function validateArmor(raw: unknown, { issues }: SheetReading): CpredArmorRow[] | undefined {
  return validateRows<CpredArmorRow>(raw, 'armor', issues, (base, row) => {
    const sp = row.sp ?? 0;
    if (!isInteger(sp) || sp < 0 || sp > ARMOR_SP_MAX) {
      issues.push(issue('armor', `OB pancerza musi być liczbą od 0 do ${ARMOR_SP_MAX}.`));
      return undefined;
    }
    // Ablated SP defaults to undamaged armor — rows written before stage 15
    // simply had no current value.
    const spCurrent = row.spCurrent ?? sp;
    if (!isInteger(spCurrent) || spCurrent < 0 || spCurrent > ARMOR_SP_MAX) {
      issues.push(issue('armor', `Bieżące OB musi być liczbą od 0 do ${ARMOR_SP_MAX}.`));
      return undefined;
    }
    const location = (ARMOR_LOCATIONS as readonly unknown[]).includes(row.location)
      ? (row.location as ArmorLocation)
      : 'body';
    const penalty = row.penalty;
    if (penalty !== undefined && penalty !== null) {
      if (!isInteger(penalty) || penalty > 0 || penalty < ARMOR_PENALTY_MIN) {
        issues.push(issue('armor', `Kara pancerza musi być liczbą od ${ARMOR_PENALTY_MIN} do 0.`));
        return undefined;
      }
    }
    return {
      ...base,
      sp,
      spCurrent: Math.min(spCurrent, sp),
      ...(readFieldRepair(row.fieldRepair) ?? {}),
      ...(row.fieldRepairSpent === true ? { fieldRepairSpent: true as const } : {}),
      location,
      ...(row.coversHead === true && location === 'body' ? { coversHead: true as const } : {}),
      ...(row.equipped === false ? { equipped: false } : {}),
      ...(isInteger(penalty) && penalty < 0 ? { penalty } : {}),
    };
  });
}
