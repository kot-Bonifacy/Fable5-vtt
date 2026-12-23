/**
 * Stary adres ataku CP RED (etap 92l): treść stoi w `attacks/`. Nowy moduł
 * importuje wprost stamtąd.
 */
export {
  CPRED_ATTACK_MODES,
  type CpredAttackMode,
  CPRED_ATTACK_MODE_LABELS,
  CPRED_ATTACK_MODE_SHORT,
  CPRED_MELEE_REACH_M,
  CPRED_EXCELLENT_ATTACK_BONUS,
  CPRED_EXCELLENT_LABEL,
  CPRED_JAM_REFUSAL,
  CPRED_NOT_DRAWN_REFUSAL,
  CPRED_HOLSTERED_REFUSAL,
  CPRED_BURST_AMMO_COST,
  CPRED_SUPPRESSIVE_RANGE_M,
  CPRED_AUTOFIRE_DAMAGE,
  CPRED_AUTOFIRE_SKILL_ID,
  CPRED_EVASION_SKILL_ID,
  CPRED_CONCENTRATION_SKILL_ID,
  CPRED_THROW_SKILL_ID,
  CPRED_EVADE_AREA_MIN_REF,
  CPRED_EVERYDAY_DV,
  CPRED_PASSIVE_DIE,
  canAimInMode,
} from './attacks/modes.js';
export {
  type CpredAttackRequest,
  type CpredAttackTarget,
  type CpredPlannedTarget,
  type CpredAttackWeapon,
  type CpredAttackProblem,
  type CpredAttackMeta,
  type CpredAttackPlan,
  type CpredAttackContext,
  CPRED_ATTACK_PROBLEM_MESSAGES,
} from './attacks/types.js';
export {
  rangeBandFor,
  cpredSpreadDvTable,
  autofireDvForRange,
  autofireMultiplier,
  type CpredAttackOutcome,
  resolveCpredAttack,
  cpredAreaEvasionClears,
} from './attacks/dv.js';
export {
  passiveEvasionDv,
  evasionBase,
  type CpredSuppressionResult,
  concentrationBase,
  type CpredCheckBase,
  cpredCheckBase,
} from './attacks/defence.js';
export { cpredUnarmedWeaponType, attackDamageNotation, attackAmmoCost } from './attacks/weapon.js';
export {
  CPRED_DRIVING_ONE_HANDED_PENALTY,
  CPRED_DRIVING_TWO_HANDED_PENALTY,
  cpredDrivingAttackModifier,
} from './attacks/modifiers.js';
export { planCpredAttack } from './attacks/plan.js';
