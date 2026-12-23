import {
  CYBERWARE_SLOTS_MAX,
  HUMANITY_MAX_PENALTY_BORGWARE,
  isCyberwareBodySlot,
  isCyberwareInstall,
  isCyberwareLimb,
  isCyberwareType,
} from '../cyberware.js';
import { isInteger, validateRows, type SheetReading } from './readers.js';
import type { CpredCyberwareRow } from './rows.js';

/** Lista cyborgizacji z łaty albo z bazy. */
export function validateCyberware(
  raw: unknown,
  { registry, issues }: SheetReading,
): CpredCyberwareRow[] | undefined {
  return validateRows<CpredCyberwareRow>(raw, 'cyberware', issues, (base, row) => {
    // Every field here is optional and dropped when malformed rather than
    // refused: rows written before stage 23a have none of them, and a row
    // that lost its slot count is still a piece of chrome on the sheet.
    const slots = row.slots;
    const slotCost = row.slotCost;
    const penalty = row.humanityMaxPenalty;
    const loss = row.humanityLoss;
    return {
      ...base,
      ...(isCyberwareType(row.type) ? { type: row.type } : {}),
      ...(isCyberwareInstall(row.install) ? { install: row.install } : {}),
      ...(isCyberwareBodySlot(row.bodySlot) ? { bodySlot: row.bodySlot } : {}),
      ...(row.foundation === true ? { foundation: true as const } : {}),
      ...(isInteger(slots) && slots >= 0 && slots <= CYBERWARE_SLOTS_MAX ? { slots } : {}),
      ...(isInteger(slotCost) && slotCost >= 0 && slotCost <= CYBERWARE_SLOTS_MAX
        ? { slotCost }
        : {}),
      ...(isInteger(penalty) && penalty > 0 && penalty <= HUMANITY_MAX_PENALTY_BORGWARE
        ? { humanityMaxPenalty: penalty }
        : {}),
      ...(isInteger(loss) && loss >= 0 && loss <= 999 ? { humanityLoss: loss } : {}),
      // Etap 76a: miejsce na ciele i czipy — kopiowane z wpisu przy montażu.
      ...(isCyberwareLimb(row.limb) && row.limb !== 'any' ? { limb: row.limb } : {}),
      ...(row.chip === true ? { chip: true as const } : {}),
      ...(isInteger(row.chipSockets) &&
      row.chipSockets > 0 &&
      row.chipSockets <= CYBERWARE_SLOTS_MAX
        ? { chipSockets: row.chipSockets }
        : {}),
      ...(isCyberwareType(row.slotFamily) && row.slotFamily !== row.type
        ? { slotFamily: row.slotFamily }
        : {}),
      ...(row.paired === true ? { paired: true as const } : {}),
      // Etap 79d1: kończyna biologiczna (B3) i gniazda z System nasłuchowego (B5).
      ...(row.bioLimb === true ? { bioLimb: true as const } : {}),
      ...(isInteger(row.extraSlots) &&
      row.extraSlots > 0 &&
      row.extraSlots <= CYBERWARE_SLOTS_MAX &&
      isCyberwareType(row.extraSlotsFamily)
        ? { extraSlots: row.extraSlots, extraSlotsFamily: row.extraSlotsFamily }
        : {}),
      // Etap 59a: nieznana Umiejętność odpada, jak każde pole wyżej.
      ...(typeof row.skillId === 'string' && registry.skillIds.has(row.skillId)
        ? { skillId: row.skillId }
        : {}),
    };
  });
}
