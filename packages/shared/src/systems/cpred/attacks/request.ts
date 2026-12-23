import { CPRED_SITUATIONAL_MODIFIER_LIMIT } from '../rolls.js';
import type { CpredCharacterData } from '../sheet/data.js';
import { isInteger } from '../sheet/readers.js';
import { CPRED_ATTACK_MODES, type CpredAttackMode } from './modes.js';
import type { CpredAttackProblem, CpredAttackRequest, CpredPlannedTarget } from './types.js';

/** Prośba o atak po sprawdzeniu liczb, które przysłał klient. */
export interface AskedAttack {
  request: CpredAttackRequest;
  mode: CpredAttackMode;
  modifier: number;
  luckSpent: number;
  reachMetres: number;
}

/** Liczby z prośby: tryb, modyfikator, Szczęście i odległości. */
export function readAttackRequest(
  data: CpredCharacterData,
  request: CpredAttackRequest,
  target: CpredPlannedTarget,
): AskedAttack | CpredAttackProblem {
  if (typeof request !== 'object' || request === null) return 'BAD_REQUEST';
  const mode: CpredAttackMode = (CPRED_ATTACK_MODES as readonly string[]).includes(request.mode)
    ? request.mode
    : 'single';

  const modifier = request.modifier ?? 0;
  if (!isInteger(modifier) || Math.abs(modifier) > CPRED_SITUATIONAL_MODIFIER_LIMIT) {
    return 'BAD_MODIFIER';
  }
  const luckSpent = request.luckSpent ?? 0;
  if (!isInteger(luckSpent) || luckSpent < 0) return 'BAD_REQUEST';
  if (luckSpent > data.luckCurrent) return 'NOT_ENOUGH_LUCK';
  if (!isInteger(target.metres) || target.metres < 0) return 'BAD_REQUEST';
  const reachMetres = target.reachMetres ?? target.metres;
  if (!isInteger(reachMetres) || reachMetres < 0) return 'BAD_REQUEST';

  return { request, mode, modifier, luckSpent, reachMetres };
}
