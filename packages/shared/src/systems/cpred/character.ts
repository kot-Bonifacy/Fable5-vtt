/**
 * Stary adres karty CP RED (etap 92l): treść stoi w `sheet/`. Nowy moduł
 * importuje wprost stamtąd.
 */
export { SKILL_LEVEL_MIN, SKILL_LEVEL_MAX } from './stats.js';
export {
  CPRED_SCHEMA_VERSION,
  ROLE_RANK_MIN,
  ROLE_RANK_MAX,
  EDDIES_MAX,
  NOTES_MAX_LENGTH,
  SHEET_LINE_MAX_LENGTH,
  ITEM_ROWS_MAX,
  ITEM_NAME_MAX_LENGTH,
  ITEM_NOTES_MAX_LENGTH,
  ITEM_FIELD_MAX_LENGTH,
  ITEM_QTY_MAX,
  CRITICAL_INJURY_ROWS_MAX,
  CRITICAL_INJURY_EFFECT_MAX_LENGTH,
  REPUTATION_LEVEL_MIN,
  REPUTATION_LEVEL_MAX,
  REPUTATION_SOURCE_ROWS_MAX,
  REPUTATION_NOTE_MAX_LENGTH,
  DEATH_SAVES_MAX,
  SKILL_SPECIALTY_MAX_LENGTH,
  CPRED_CALIBRE_MAX_LENGTH,
  WEAPON_AMMO_MAX,
  WEAPON_ATTACHMENTS_MAX,
  CPRED_ANTIBIOTIC_DAYS,
  CPRED_KNOWN_CHIPS_MAX,
  CPRED_HARVEST_TRIED_MAX,
  CYBERDECK_SLOTS_MAX,
  IMPROVEMENT_POINTS_MAX,
} from './sheet/limits.js';
export {
  CPRED_SKILL_GROUPS,
  type CpredSkillGroup,
  CPRED_SKILL_GROUP_LABELS,
  isCpredSkillGroup,
  CPRED_LANGUAGE_SKILL_ID,
  CPRED_SPECIALTY_SKILL_IDS,
  cpredSkillNeedsSpecialty,
  cpredSkillSpecialty,
  cpredSkillLabel,
  type CpredSkillDefinition,
  type CpredRoleDefinition,
  type CpredRegistry,
  EMPTY_CPRED_REGISTRY,
  buildCpredRegistry,
  type CpredSkillGroupView,
  groupedSkills,
} from './sheet/registry.js';
export {
  type CpredItemRow,
  type CpredGearRow,
  type CpredGearAmmo,
  type CpredCyberwareRow,
  type CpredWeaponRow,
  type CpredArmorRow,
  type CpredCriticalInjuryRow,
  type CpredPatchedInjury,
  type CpredTimedInjury,
  type CpredReputationSource,
  type CpredCyberdeck,
  NET_INSTALL_KINDS,
  type NetInstallKind,
  type CpredNetInstallRow,
} from './sheet/rows.js';
export {
  type CpredRecovery,
  cpredAutoDodge,
  type CpredCharacterData,
  createDefaultCharacterData,
} from './sheet/data.js';
export {
  CPRED_HANDS,
  CPRED_DRAWN_WEAPONS_MAX,
  type CpredOutsideHands,
  cpredWeaponOutsideHands,
  cpredHandsBusy,
  cpredChromeWeaponReady,
  cpredWeaponInHands,
  cpredDrawnWeapons,
  cpredShieldInHand,
  cpredShieldHands,
  cpredBlockedHands,
  cpredHandsRefusal,
  cpredChromeWeaponEmpOff,
  CPRED_SHIELD_TWO_HANDED_REFUSAL,
} from './sheet/hands.js';
export {
  cpredArmorPenalty,
  CPRED_ARMOR_PENALTY_LABEL,
  cpredArmorStatPenalty,
} from './sheet/armor-penalty.js';
export {
  type CpredCareMode,
  CPRED_QUICK_FIX_MINUTES,
  CPRED_TREATMENT_MINUTES,
  CPRED_CARE_MODE_LABELS,
  cpredActiveInjuries,
  injuryDeathSavePenalty,
  cpredDeathSaveModifier,
} from './sheet/injuries.js';
export { type CpredValidationIssue } from './sheet/readers.js';
export { readCpredHarvestTried, readCpredKnownChips } from './sheet/gear-rows.js';
export { sanitizeCriticalInjuryRows } from './sheet/injury-rows.js';
export { cyberdeckSlotsUsed, cyberdeckSlotsFree } from './sheet/deck.js';
export { validateCharacterDataPatch } from './sheet/patch.js';
export {
  cpredSettledArmorRow,
  normalizeCharacterData,
  mergeCharacterData,
  parseCharacterData,
} from './sheet/normalize.js';
