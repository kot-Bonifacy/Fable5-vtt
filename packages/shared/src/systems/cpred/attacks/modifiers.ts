import type { RollBreakdownEntry } from '../../../dice.js';
import type { CpredCharacterData } from '../character.js';
import { cpredSkillChipLevel, cpredSkillLevel } from '../chromestats.js';

/**
 * Wiersz Umiejętności ataku — z poziomem z czipu, gdy wyższy od wyuczonego
 * (etap 59a). Bez premii z chromu: żaden wiersz `CPRED_CHROME_MODS` nie dodaje
 * do Umiejętności broni, a celownik w oku idzie osobnym wierszem ataku.
 */
export function attackSkillRow(
  data: CpredCharacterData,
  skill: { id: string; name: string },
): RollBreakdownEntry {
  const learned = data.skills[skill.id] ?? 0;
  const level = cpredSkillLevel(data, skill.id);
  const label =
    level > learned && cpredSkillChipLevel(data, skill.id) > 0
      ? `${skill.name} (czip)`
      : level > 0
        ? skill.name
        : `${skill.name} (nietrenowana)`;
  return { label, value: level, kind: 'skill' };
}

/** Kierowca jadącego auta strzela bronią jednoręczną (zasada domowa, 21.11.2026). */
export const CPRED_DRIVING_ONE_HANDED_PENALTY = -1;
/** Kierowca jadącego auta strzela bronią dwuręczną (zasada domowa, 21.11.2026). */
export const CPRED_DRIVING_TWO_HANDED_PENALTY = -4;

/**
 * The named row a driver's ranged or thrown attack pays while the car moves
 * (`CpredAttackContext.drivingMoving`).
 */
export function cpredDrivingAttackModifier(hands: 1 | 2): RollBreakdownEntry {
  return hands === 2
    ? {
        label: 'Za kierownicą, broń dwuręczna',
        value: CPRED_DRIVING_TWO_HANDED_PENALTY,
        kind: 'situational',
      }
    : { label: 'Za kierownicą', value: CPRED_DRIVING_ONE_HANDED_PENALTY, kind: 'situational' };
}
