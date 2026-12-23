import type { CpredAmmoCheck } from '../ammo.js';
import { cpredChromeSkillBonus, cpredSkillLevel } from '../chromestats.js';
import { cpredChemSkillBonus } from '../drugs.js';
import { cpredArmorStatPenalty } from '../sheet/armor-penalty.js';
import type { CpredCharacterData } from '../sheet/data.js';
import type { CpredRegistry } from '../sheet/registry.js';
import { cpredEffectiveStats } from '../stateffects.js';
import type { CpredStatId } from '../stats.js';
import {
  CPRED_CONCENTRATION_SKILL_ID,
  CPRED_EVASION_SKILL_ID,
  CPRED_PASSIVE_DIE,
} from './modes.js';

/** Stand-in DV of a defender who has a sheet: DEX + Evasion + half a die. */
export function passiveEvasionDv(data: CpredCharacterData, registry: CpredRegistry): number {
  return evasionBase(data, registry) + CPRED_PASSIVE_DIE;
}

/**
 * DEX + Evasion — the defender's side of the opposed roll, without the die.
 *
 * Minus what the armour costs (s. 185): the modifier reaches ZW, and dodging is
 * the Check ZW is most often asked for. Folded into the number rather than
 * shown as a row, because this side of the roll has no breakdown to show it in
 * — the attacker's card prints a DV, not the defender's arithmetic.
 */
export function evasionBase(data: CpredCharacterData, registry: CpredRegistry): number {
  const skill = registry.skills.find((entry) => entry.id === CPRED_EVASION_SKILL_ID);
  const statId = skill ? skill.stat : 'dex';
  // Etap 39: ZW **jak teraz**. Ta strona rzutu nie ma rozbicia, w którym dałoby
  // się pokazać Lisz osobnym wierszem — atakujący widzi PT, nie arytmetykę
  // obrońcy — więc efekt wchodzi w liczbę, tak samo jak kara z pancerza wyżej.
  const stat = cpredEffectiveStats(data)[statId];
  return (
    stat +
    cpredArmorStatPenalty(data.armor, statId, stat) +
    cpredSkillLevel(data, CPRED_EVASION_SKILL_ID)
  );
}

/** One target's forced WILL check against suppressive fire. */
export interface CpredSuppressionResult {
  tokenId: string;
  name: string;
  metres: number;
  /** The 1d10 rolled for the check. */
  die: number;
  /** WILL + Concentration, without the die. */
  modifier: number;
  total: number;
  /** True when the target held its ground. */
  resisted: boolean;
}

/** WILL + „Koncentracja" of a sheet — the target's side of suppressive fire. */
export function concentrationBase(data: CpredCharacterData, registry: CpredRegistry): number {
  const skill = registry.skills.find((entry) => entry.id === CPRED_CONCENTRATION_SKILL_ID);
  const stats = cpredEffectiveStats(data);
  const stat = skill ? stats[skill.stat] : stats.will;
  return stat + cpredSkillLevel(data, CPRED_CONCENTRATION_SKILL_ID);
}

/** What one forced check is rolled on: the attribute, the skill, and its name. */
export interface CpredCheckBase {
  total: number;
  statId: CpredStatId;
  /** Name to print — the registry's when it has the skill, the row's otherwise. */
  label: string;
  /** Levels of the skill; 0 for untrained and for a skill this campaign lacks. */
  skillLevel: number;
}

/**
 * The target's side of a check some *round* forces on them (stage 16h).
 *
 * The generalisation of `concentrationBase`, and it degrades where that one
 * could not afford to: a campaign whose registry never heard of
 * „Cyberinżynieria" must still be able to roll against an EMP round. The
 * fallback is the attribute named on the catalogue row — a character who never
 * trained the skill rolls their TECH, which is exactly what RAW says an
 * untrained check is.
 */
export function cpredCheckBase(
  data: CpredCharacterData,
  registry: CpredRegistry,
  check: Pick<CpredAmmoCheck, 'skillId' | 'skillLabel' | 'statId'>,
): CpredCheckBase {
  const skill = registry.skills.find((entry) => entry.id === check.skillId);
  const statId = skill?.stat ?? check.statId ?? 'will';
  const skillLevel = skill ? cpredSkillLevel(data, check.skillId) : 0;
  // Etap 59a: Detoksykator +2 do Odporności na tortury/narkotyki działa też
  // przeciw biotoksynie w magazynku — ta liczba nie ma rozbicia, więc wchodzi w sumę.
  const chrome = skill ? (cpredChromeSkillBonus(data, check.skillId)?.value ?? 0) : 0;
  // Etap 59b: Grzmot i uzależnienie od niego też — ta sama suma bez rozbicia.
  const chems = skill ? cpredChemSkillBonus(data, check.skillId) : 0;
  return {
    total: cpredEffectiveStats(data)[statId] + skillLevel + chrome + chems,
    statId,
    label: skill?.name ?? check.skillLabel ?? check.skillId,
    skillLevel,
  };
}
