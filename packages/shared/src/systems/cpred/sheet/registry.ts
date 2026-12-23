import type { CpredCreationData } from '../creation.js';
import type { CpredLifepathData } from '../lifepath.js';
import type { CpredNetrunningData } from '../netrunning.js';
import { CPRED_STAT_IDS } from '../stats.js';
import type { CpredCharacterData } from './data.js';

/**
 * The nine skill categories of the rulebook, in the order the official sheet
 * prints them: alphabetical by the *Polish* label (Broń Dystansowa, Ciało,
 * Edukacja, Kontrola, Spostrzegawczość, Technika, Umiejętności Społeczne,
 * Walka Wręcz, Występy). Sorting by the English ids — which is what this list
 * used to do, despite the comment claiming otherwise — put Ciało before Broń
 * Dystansowa and made the sheet disagree with the printed one (stage 27a).
 */
export const CPRED_SKILL_GROUPS = [
  'ranged',
  'body',
  'education',
  'control',
  'awareness',
  'technique',
  'social',
  'melee',
  'performance',
] as const;
export type CpredSkillGroup = (typeof CPRED_SKILL_GROUPS)[number];

export const CPRED_SKILL_GROUP_LABELS: Record<CpredSkillGroup, string> = {
  awareness: 'Spostrzegawczość',
  body: 'Ciało',
  control: 'Kontrola',
  education: 'Edukacja',
  melee: 'Walka wręcz',
  performance: 'Występy',
  ranged: 'Broń dystansowa',
  social: 'Umiejętności społeczne',
  technique: 'Technika',
};

export function isCpredSkillGroup(value: unknown): value is CpredSkillGroup {
  return typeof value === 'string' && (CPRED_SKILL_GROUPS as readonly string[]).includes(value);
}

/**
 * „Język" — the skill whose name has lived in `lifepath.language` since 25b,
 * because it is picked next to the Culture of Origin that grants it.
 */
export const CPRED_LANGUAGE_SKILL_ID = 'language';

/**
 * The skills the rulebook makes you *name* when you buy a level (s. 81):
 * „Zawsze, gdy podnosisz tę Umiejętność, musisz wybrać, którą specjalizację
 * rozwijasz" (Nauka) — and the same sentence under Wiedza lokalna, Gra na
 * instrumencie and Sztuki walki.
 *
 * `language` is the fifth of them and is deliberately NOT here: it already had
 * a home. Everything that displays a name goes through `cpredSkillSpecialty`,
 * which knows about both.
 */
export const CPRED_SPECIALTY_SKILL_IDS = [
  'science',
  'local-expert',
  'play-instrument',
  'martial-arts',
] as const;

/** Does this skill ask „w czym?" before a level on it means anything? */
export function cpredSkillNeedsSpecialty(skillId: string): boolean {
  return (
    skillId === CPRED_LANGUAGE_SKILL_ID ||
    (CPRED_SPECIALTY_SKILL_IDS as readonly string[]).includes(skillId)
  );
}

/**
 * The field a skill's level was bought in, or '' when nobody has named one.
 *
 * The only supported way to read it: `language` answers out of the Lifepath,
 * the other four out of `skillSpecialties`, and a caller that reaches for
 * either map by hand will get one of the two cases wrong.
 */
export function cpredSkillSpecialty(
  data: Pick<CpredCharacterData, 'skillSpecialties' | 'lifepath'>,
  skillId: string,
): string {
  if (skillId === CPRED_LANGUAGE_SKILL_ID) return data.lifepath?.language?.trim() ?? '';
  return data.skillSpecialties?.[skillId]?.trim() ?? '';
}

/**
 * „Nauka (Fizyka)" for the sheet, the roll card and the bot's menu — and plain
 * „Nauka" while the field is still blank, because a lie in brackets is worse
 * than a missing bracket.
 */
export function cpredSkillLabel(
  skill: Pick<CpredSkillDefinition, 'id' | 'name'>,
  data: Pick<CpredCharacterData, 'skillSpecialties' | 'lifepath'> | null | undefined,
): string {
  if (!data || !cpredSkillNeedsSpecialty(skill.id)) return skill.name;
  const specialty = cpredSkillSpecialty(data, skill.id);
  return specialty ? `${skill.name} (${specialty})` : skill.name;
}

/** One entry of `cpred/skills.json` (public samples or the private full set). */
export interface CpredSkillDefinition {
  id: string;
  name: string;
  stat: (typeof CPRED_STAT_IDS)[number];
  /** Advancement cost multiplier (×2 skills); unused until stage 24. */
  multiplier?: number;
  /** Rulebook category; absent skills fall into a trailing "Inne" group. */
  group?: CpredSkillGroup;
  /** What the skill covers — rulebook text, so only the private file has it. */
  description?: string;
}

/** One entry of `data/public/cpred/roles.json`. */
export interface CpredRoleDefinition {
  id: string;
  name: string;
  /** Polish name of the role's special ability (e.g. "Zmysł Walki"). */
  ability: string;
  /**
   * One sentence on who plays this Role, written for the VTT rather than
   * quoted (naprawa kreatora 2b) — the creator's Role cards show it.
   */
  summary?: string;
}

/** Parsed system data files, with id sets for O(1) validation. */
export interface CpredRegistry {
  skills: CpredSkillDefinition[];
  skillIds: ReadonlySet<string>;
  roles: CpredRoleDefinition[];
  roleIds: ReadonlySet<string>;
  /**
   * Character-creation tables (stage 25a). Null until `withCreationData` puts
   * them in — the creator is the only thing that reads them, and every other
   * caller of `buildCpredRegistry` predates them.
   */
  creation: CpredCreationData | null;
  /**
   * Lifepath tables (stage 25b). Null until `withLifepathData` puts them in;
   * the Lifepath step of the creator and the sheet's page two are the only
   * things that read them.
   */
  lifepath: CpredLifepathData | null;
  /**
   * Netrunning tables (stage 26a). Null until `withNetrunningData` puts them
   * in; the architecture generator and the Net Action budget are the only
   * things that read them.
   */
  netrunning: CpredNetrunningData | null;
}

export const EMPTY_CPRED_REGISTRY: CpredRegistry = {
  skills: [],
  skillIds: new Set(),
  roles: [],
  roleIds: new Set(),
  creation: null,
  lifepath: null,
  netrunning: null,
};

function isStatId(value: unknown): value is CpredSkillDefinition['stat'] {
  return typeof value === 'string' && (CPRED_STAT_IDS as readonly string[]).includes(value);
}

/** Builds the registry from the raw parsed JSON files, dropping malformed rows. */
export function buildCpredRegistry(rawSkills: unknown, rawRoles: unknown): CpredRegistry {
  const skillsInput = (rawSkills as { skills?: unknown })?.skills;
  const rolesInput = (rawRoles as { roles?: unknown })?.roles;
  const skills = (Array.isArray(skillsInput) ? skillsInput : [])
    .filter(
      (entry): entry is CpredSkillDefinition =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as CpredSkillDefinition).id === 'string' &&
        typeof (entry as CpredSkillDefinition).name === 'string' &&
        isStatId((entry as CpredSkillDefinition).stat),
    )
    // An unknown category must not create a phantom group on the sheet, so it
    // is dropped rather than trusted; the skill itself still shows up.
    .map((entry) =>
      entry.group !== undefined && !isCpredSkillGroup(entry.group)
        ? { ...entry, group: undefined }
        : entry,
    );
  const roles = (Array.isArray(rolesInput) ? rolesInput : [])
    .filter(
      (entry): entry is CpredRoleDefinition =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as CpredRoleDefinition).id === 'string' &&
        typeof (entry as CpredRoleDefinition).name === 'string' &&
        typeof (entry as CpredRoleDefinition).ability === 'string',
    )
    // A summary that is not text would print „[object Object]" on a Role card.
    .map((entry) =>
      entry.summary !== undefined && typeof entry.summary !== 'string'
        ? { ...entry, summary: undefined }
        : entry,
    );
  return {
    skills,
    skillIds: new Set(skills.map((s) => s.id)),
    roles,
    roleIds: new Set(roles.map((r) => r.id)),
    creation: null,
    lifepath: null,
    netrunning: null,
  };
}

/** A skill category with its skills, ready to render as one block. */
export interface CpredSkillGroupView {
  id: CpredSkillGroup | 'other';
  label: string;
  skills: CpredSkillDefinition[];
}

/**
 * Skills split into the rulebook's categories, in its order. Skills with no
 * category (the public sample file has none) end up in a trailing group, so a
 * fresh clone still shows every row.
 */
export function groupedSkills(registry: CpredRegistry): CpredSkillGroupView[] {
  const groups: CpredSkillGroupView[] = CPRED_SKILL_GROUPS.map((id) => ({
    id,
    label: CPRED_SKILL_GROUP_LABELS[id],
    skills: [],
  }));
  const other: CpredSkillGroupView = { id: 'other', label: 'Umiejętności', skills: [] };
  for (const skill of registry.skills) {
    const group = skill.group ? groups.find((entry) => entry.id === skill.group) : undefined;
    (group ?? other).skills.push(skill);
  }
  const filled: CpredSkillGroupView[] = groups.filter((group) => group.skills.length > 0);
  if (other.skills.length > 0) filled.push(other);
  return filled;
}
