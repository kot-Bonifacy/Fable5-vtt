import { sanitizeTokenImageUrl } from '../../../tokens.js';
import { validateLifepath } from '../lifepath.js';
import { SKILL_SPECIALTY_MAX_LENGTH } from '../sheet/limits.js';
import { isInteger } from '../sheet/readers.js';
import {
  CPRED_LANGUAGE_SKILL_ID,
  type CpredRegistry,
  cpredSkillNeedsSpecialty,
} from '../sheet/registry.js';
import { CPRED_STAT_IDS, type CpredStatId } from '../stats.js';
import { readPurchases } from './basket.js';
import { type CpredCreationData, creationRole } from './data.js';
import {
  CPRED_CREATION_METHODS,
  CPRED_CREATION_STEPS,
  CREATION_NAME_MAX_LENGTH,
  type CpredCreationDraft,
  type CpredCreationMethod,
  type CpredCreationStep,
  createDefaultCreationDraft,
  isCreationSkillPool,
} from './draft.js';
import { readKitPicks } from './role-kit.js';
import { creationAvailableSkills } from './skills.js';

/**
 * Nazwane dziedziny umiejętności, wspólne dla zapisu i odczytu szkicu.
 *
 * Musi to być **jedna** funkcja: dopóki czytał ją tylko patch, `parseCreationDraft`
 * nie przepisywał `skillSpecialties` ze składowanego szkicu i gubił je przy każdym
 * odczycie — pola „w czym?" nie dało się wypełnić, bo wracało puste.
 *
 * `null` znaczy „szkic jest popsuty, nie tykaj go"; puste `{}` to legalny wynik.
 */
export function readSkillSpecialties(
  raw: unknown,
  registry: CpredRegistry,
): Record<string, string> | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const specialties: Record<string, string> = {};
  for (const [skillId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!registry.skillIds.has(skillId)) continue;
    if (!cpredSkillNeedsSpecialty(skillId) || skillId === CPRED_LANGUAGE_SKILL_ID) continue;
    if (typeof value !== 'string') return null;
    const text = value.trim().slice(0, SKILL_SPECIALTY_MAX_LENGTH);
    if (text) specialties[skillId] = text;
  }
  return specialties;
}

/**
 * Reads a stored draft back. Unlike `mergeCreationDraft` this trusts the stats
 * — the server wrote them — but it still drops anything the data files have
 * stopped knowing about, so a re-imported `creation.json` cannot resurrect a
 * Role or a skill that no longer exists.
 */
export function parseCreationDraft(
  raw: unknown,
  data: CpredCreationData,
  registry: CpredRegistry,
): CpredCreationDraft {
  const base = createDefaultCreationDraft(data);
  if (typeof raw !== 'object' || raw === null) return base;
  const input = raw as Record<string, unknown>;

  const roleId =
    typeof input.roleId === 'string' && creationRole(data, input.roleId) !== null
      ? input.roleId
      : null;
  const draft: CpredCreationDraft = {
    ...base,
    step: isCreationStep(input.step) ? input.step : base.step,
    method: isCreationMethod(input.method) ? input.method : base.method,
    roleId,
    statRankId:
      typeof input.statRankId === 'string' &&
      data.statRanks.some((rank) => rank.id === input.statRankId)
        ? input.statRankId
        : base.statRankId,
    stats: readStoredStats(input.stats),
    statRolls: readStoredStats(input.statRolls),
    skills: readSkillPatch(input.skills, data, registry) ?? {},
    skillSpecialties: readSkillSpecialties(input.skillSpecialties, registry) ?? {},
    lifepath: validateLifepath(input.lifepath, []),
    name: typeof input.name === 'string' ? input.name.slice(0, CREATION_NAME_MAX_LENGTH) : '',
    purchases: readPurchases(input.purchases),
    kitChoice:
      typeof input.kitChoice === 'string' &&
      roleId !== null &&
      (data.roleKits[roleId]?.choose ?? []).includes(input.kitChoice)
        ? input.kitChoice
        : null,
    kitPicks: {},
    skipPurchases: input.skipPurchases === true,
    portraitUrl: sanitizeTokenImageUrl(input.portraitUrl ?? null) ?? null,
    placeToken: input.placeToken !== false,
    // Absent means a draft from before naprawa 2a: its levels stay as saved.
    skillMinimaAuto: input.skillMinimaAuto === true,
    skillPool: isCreationSkillPool(input.skillPool) ? input.skillPool : null,
    methodFixed: input.methodFixed === true,
  };
  const allowed = new Set(creationAvailableSkills(draft, data, registry));
  draft.skills = Object.fromEntries(
    Object.entries(draft.skills).filter(([skillId]) => allowed.has(skillId)),
  );
  // Pakiet zmieniony w danych od zapisu: wybór, którego slot już nie ma, wypada.
  draft.kitPicks = readKitPicks(input.kitPicks, draft, data, true) ?? {};
  return draft;
}

export function readStoredStats(raw: unknown): Partial<Record<CpredStatId, number>> {
  if (typeof raw !== 'object' || raw === null) return {};
  const input = raw as Record<string, unknown>;
  const stats: Partial<Record<CpredStatId, number>> = {};
  for (const id of CPRED_STAT_IDS) {
    const value = input[id];
    if (isInteger(value)) stats[id] = value;
  }
  return stats;
}

export function isCreationStep(value: unknown): value is CpredCreationStep {
  return typeof value === 'string' && (CPRED_CREATION_STEPS as readonly string[]).includes(value);
}

export function isCreationMethod(value: unknown): value is CpredCreationMethod {
  return typeof value === 'string' && (CPRED_CREATION_METHODS as readonly string[]).includes(value);
}

export function readStatPatch(
  raw: unknown,
  data: CpredCreationData,
): Partial<Record<CpredStatId, number>> | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const input = raw as Record<string, unknown>;
  const stats: Partial<Record<CpredStatId, number>> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!(CPRED_STAT_IDS as readonly string[]).includes(key)) return null;
    if (value === null || value === undefined) continue;
    if (!isInteger(value) || value < data.limits.statMin || value > data.limits.statMax)
      return null;
    stats[key as CpredStatId] = value;
  }
  return stats;
}

export function readSkillPatch(
  raw: unknown,
  data: CpredCreationData,
  registry: CpredRegistry,
): Record<string, number> | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const input = raw as Record<string, unknown>;
  const skills: Record<string, number> = {};
  for (const [skillId, value] of Object.entries(input)) {
    if (!registry.skillIds.has(skillId)) return null;
    if (value === null || value === undefined || value === 0) continue;
    const ceiling =
      data.freeLanguage?.skillId === skillId ? data.freeLanguage.level : data.limits.skillMax;
    if (!isInteger(value) || value < 1 || value > ceiling) return null;
    skills[skillId] = value;
  }
  return skills;
}
