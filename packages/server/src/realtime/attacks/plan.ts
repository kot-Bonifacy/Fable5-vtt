import type { RollBreakdownEntry } from '@vtt/shared';
import type { Token } from '../../generated/prisma/client.js';
import { sheetFacedownPenalty } from '../../sheets.js';
import { readTokenStatuses } from '../combat-rows.js';

/**
 * The −2 this shooter owes a Konfrontacja they lost to this particular target
 * (stage 23c), as zero or one breakdown row. Empty for a shot at a cover or at
 * bare ground: fear is of a person, and neither of those is one.
 */
export function facedownPenaltyRows(
  attacker: Token,
  targetTokenId: string | undefined,
): RollBreakdownEntry[] {
  const row = sheetFacedownPenalty(
    { statuses: readTokenStatuses(attacker.statuses), statusData: attacker.statusData },
    targetTokenId,
  );
  return row ? [row] : [];
}
