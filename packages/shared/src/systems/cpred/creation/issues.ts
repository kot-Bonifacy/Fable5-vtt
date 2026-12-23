import type { CompendiumEntry } from '../compendium.js';
import { entryPrice } from '../economy.js';
import { formatEddies } from '../pricing.js';
import { type CpredValidationIssue, isInteger, issue } from '../sheet/readers.js';
import { CPRED_SPECIALTY_SKILL_IDS, type CpredRegistry } from '../sheet/registry.js';
import { type CreationShopRules, creationShopRefusalText, creationShopVerdict } from '../shop.js';
import { CPRED_STAT_IDS, CPRED_STAT_LABELS } from '../stats.js';
import {
  creationBasketEntry,
  creationBudget,
  creationPurchases,
  creationSpentEddies,
} from './basket.js';
import { type CpredCreationData, creationRole } from './data.js';
import {
  CREATION_NAME_MAX_LENGTH,
  type CpredCreationDraft,
  type CpredCreationStep,
  creationSkillPool,
} from './draft.js';
import { creationRoleKitOf, unpickedKitSlots } from './role-kit.js';
import {
  creationAvailableSkills,
  creationSkillLevel,
  creationSkillLimits,
  creationSkillPointsSpent,
} from './skills.js';
import { creationStatPointsSpent, creationStatPool } from './stats.js';

// ─────────────────────────────── walidacja ───────────────────────────────

/** Z czym czyta się braki szkicu. */
interface IssueContext {
  draft: CpredCreationDraft;
  data: CpredCreationData;
  registry: CpredRegistry;
  nameOf: (skillId: string) => string;
}

function statIssues({ draft, data }: IssueContext): CpredValidationIssue[] {
  const issues: CpredValidationIssue[] = [];
  const { statMin, statMax } = data.limits;
  for (const id of CPRED_STAT_IDS) {
    const value = draft.stats[id];
    const { name } = CPRED_STAT_LABELS[id];
    if (value === undefined) {
      issues.push(issue(`stats.${id}`, `Cecha ${name} nie została ustalona.`));
    } else if (!isInteger(value) || value < statMin || value > statMax) {
      issues.push(
        issue(`stats.${id}`, `Cecha ${name} musi mieścić się w przedziale ${statMin}–${statMax}.`),
      );
    }
  }
  if (draft.method !== 'complete') return issues;
  const pool = creationStatPool(data, draft);
  const spent = creationStatPointsSpent(draft);
  if (spent !== pool) {
    issues.push(
      issue(
        'stats',
        `Punkty Cech: wydane ${spent} z ${pool}. Pozostało: ${pool - spent}. Rozdziel całą pulę.`,
      ),
    );
  }
  return issues;
}

/** Umiejętności, które szkic ma: znane, z listy tej Roli i w widełkach. */
function skillLevelIssues({ draft, data, registry, nameOf }: IssueContext): CpredValidationIssue[] {
  const issues: CpredValidationIssue[] = [];
  const allowed = new Set(creationAvailableSkills(draft, data, registry));
  for (const [skillId, level] of Object.entries(draft.skills)) {
    const field = `skills.${skillId}`;
    if (!registry.skillIds.has(skillId)) {
      issues.push(issue(field, `Nieznana umiejętność: ${skillId}.`));
      continue;
    }
    const limits = creationSkillLimits(draft, data, skillId);
    if (!allowed.has(skillId) && !limits.free) {
      issues.push(issue(field, `Umiejętność ${nameOf(skillId)} nie należy do listy tej Roli.`));
    }
    if (!isInteger(level) || (!limits.free && level < limits.min) || level > limits.max) {
      issues.push(
        issue(
          field,
          `Umiejętność ${nameOf(skillId)} musi mieścić się w przedziale ${limits.min}–${limits.max}.`,
        ),
      );
    }
  }
  return issues;
}

/**
 * „Zawsze, gdy podnosisz tę Umiejętność, musisz wybrać, którą specjalizację
 * rozwijasz" (s. 81). Do 22.08 kreator zapisywał „Nauka 4" i nie pytał w czym,
 * a karta nie miała gdzie tego trzymać — teraz ma i nie skończy bez odpowiedzi.
 *
 * Dwa wyjątki, oba świadome:
 *  - **Język** ma swoją nazwę przy kulturze pochodzenia od 25b;
 *  - **umiejętność podstawowa** (Wiedza lokalna jest na liście każdej Roli)
 *    nie blokuje. Podstawowej się nie kupuje — dostaje ją każda postać, więc
 *    wymóg wpisania obszaru byłby podatkiem od **każdego** NPC-a, a ten etap
 *    trzyma ścieżkę „pięciu NPC-ów w jeden wieczór" tak krótką, jak była
 *    w 25a. Pole i tak stoi w kreatorze i na karcie — tylko nie zatrzymuje.
 */
function specialtyIssues({ draft, data, nameOf }: IssueContext): CpredValidationIssue[] {
  return CPRED_SPECIALTY_SKILL_IDS.filter(
    (skillId) =>
      (draft.skills[skillId] ?? 0) > 0 &&
      !data.basicSkills.includes(skillId) &&
      !(draft.skillSpecialties[skillId] ?? '').trim(),
  ).map((skillId) =>
    issue(
      `skillSpecialties.${skillId}`,
      `Umiejętność ${nameOf(skillId)} wymaga wyboru — wpisz, w czym postać się specjalizuje.`,
    ),
  );
}

function basicSkillIssues({ draft, data, nameOf }: IssueContext): CpredValidationIssue[] {
  return data.basicSkills
    .filter((skillId) => creationSkillLevel(draft, data, skillId) < data.limits.skillMin)
    .map((skillId) =>
      issue(
        `skills.${skillId}`,
        `Umiejętność podstawowa ${nameOf(skillId)} musi być co najmniej na poziomie ${data.limits.skillMin}.`,
      ),
    );
}

function skillPoolIssues({ draft, data, registry }: IssueContext): CpredValidationIssue[] {
  const spent = creationSkillPointsSpent(draft, data, registry);
  const pool = creationSkillPool(data, draft);
  if (spent === pool) return [];
  return [
    issue(
      'skills',
      `Punkty umiejętności: wydane ${spent} z ${pool}. Pozostało: ${pool - spent}. Rozdziel całą pulę.`,
    ),
  ];
}

function languageIssues({ draft, data }: IssueContext): CpredValidationIssue[] {
  if (!data.freeLanguage || draft.lifepath.language.trim()) return [];
  return [
    issue('lifepath.language', 'Wybierz język ojczysty — darmowy język kultury pochodzenia.'),
  ];
}

/** Wybory z wyposażenia Roli gratis: broń (47a) i sloty „lub” (71g1). */
function kitIssues({ draft, data }: IssueContext): CpredValidationIssue[] {
  const issues: CpredValidationIssue[] = [];
  const kit = creationRoleKitOf(draft, data);
  if (
    kit &&
    kit.choose.length > 0 &&
    (draft.kitChoice === null || !kit.choose.includes(draft.kitChoice))
  ) {
    issues.push(issue('kitChoice', 'Wybierz broń z wyposażenia Roli — dostajesz ją za darmo.'));
  }
  const unpicked = unpickedKitSlots(draft, data);
  if (unpicked > 0) {
    issues.push(
      issue(
        'kitPicks',
        unpicked === 1
          ? 'Pakiet Roli: rozstrzygnij jeszcze jeden wybór „lub” — dostajesz go za darmo.'
          : `Pakiet Roli: rozstrzygnij jeszcze ${unpicked} wybory „lub” — dostajesz je za darmo.`,
      ),
    );
  }
  return issues;
}

/** Koszyk: czy każdy wiersz stoi jeszcze na półce i czy starcza na niego gotówki. */
function basketIssues(
  { draft, data }: IssueContext,
  lookup: (entryId: string) => CompendiumEntry | undefined,
  shopRules: CreationShopRules | undefined,
  requirePurchases: boolean,
): CpredValidationIssue[] {
  const issues: CpredValidationIssue[] = [];
  const keys = Object.keys(draft.purchases);
  for (const key of keys) {
    const entry = lookup(creationBasketEntry(key).entryId);
    if (!entry || entryPrice(entry) === null) {
      issues.push(
        issue(
          'purchases',
          'Przedmiot z koszyka nie jest już dostępny lub nie ma ceny. Usuń go z koszyka.',
        ),
      );
      continue;
    }
    if (!shopRules) continue;
    const shelf = creationShopVerdict(entry, draft.roleId, shopRules);
    if (!shelf.allowed) {
      issues.push(
        issue(
          'purchases',
          `${entry.name}: ${creationShopRefusalText(shelf.tier, shelf.roleTool)} Usuń z koszyka.`,
        ),
      );
    }
  }
  const budget = creationBudget(data, draft);
  if (requirePurchases && !draft.skipPurchases && keys.length === 0) {
    issues.push(
      issue(
        'purchases',
        `Nic nie kupiono — cała gotówka (${formatEddies(budget)} ed) zostaje w kieszeni. Zrób zakupy albo zaznacz „Ruszam bez zakupów”.`,
      ),
    );
  }
  const spent = creationSpentEddies(creationPurchases(draft, lookup));
  if (spent > budget) {
    issues.push(
      issue(
        'purchases',
        `Zakupy startowe: wydane ${formatEddies(spent)} z ${formatEddies(budget)} ed.`,
      ),
    );
  }
  return issues;
}

function nameIssues({ draft }: IssueContext): CpredValidationIssue[] {
  const { length } = draft.name.trim();
  if (length === 0) return [issue('name', 'Wpisz imię postaci.')];
  if (length <= CREATION_NAME_MAX_LENGTH) return [];
  return [issue('name', `Imię postaci może mieć najwyżej ${CREATION_NAME_MAX_LENGTH} znaków.`)];
}

/**
 * Everything standing between the draft and a finished sheet, in Polish and in
 * the order the wizard walks. An empty list means „Utwórz postać" may fire.
 */
export function creationIssues(
  draft: CpredCreationDraft,
  data: CpredCreationData,
  registry: CpredRegistry,
  /**
   * Catalogue lookup for the basket (stage 25c). Optional because the wizard's
   * first four steps have nothing to do with shopping — and because a caller
   * without a catalogue must not be told the basket is empty when it is not.
   */
  lookup?: (entryId: string) => CompendiumEntry | undefined,
  /**
   * Availability rules (naprawa 3b). With them a basket row the creator's shelf
   * no longer carries — the GM moved it up, or it was bought under the old
   * price ladder — is an issue; without them only a missing entry is.
   */
  shopRules?: CreationShopRules,
  /**
   * Etap 48a: przypomnienie o zakupach dotyczy szkicu **gracza** — MG robiący
   * pięciu NPC-ów w jeden wieczór nie odhacza „Ruszam bez zakupów” pięć razy.
   */
  options: { requirePurchases?: boolean } = {},
): CpredValidationIssue[] {
  const names = new Map(registry.skills.map((skill) => [skill.id, skill.name]));
  const context: IssueContext = {
    draft,
    data,
    registry,
    nameOf: (skillId) => names.get(skillId) ?? skillId,
  };
  return [
    ...(creationRole(data, draft.roleId) === null ? [issue('roleId', 'Wybierz Rolę.')] : []),
    ...statIssues(context),
    ...skillLevelIssues(context),
    ...specialtyIssues(context),
    ...basicSkillIssues(context),
    ...skillPoolIssues(context),
    ...languageIssues(context),
    ...kitIssues(context),
    ...(lookup ? basketIssues(context, lookup, shopRules, options.requirePurchases ?? false) : []),
    ...nameIssues(context),
  ];
}

/**
 * The wizard step where an issue from `creationIssues` is fixed — the summary
 * sends the player there, and the step tabs count what is still open.
 */
export function creationIssueStep(field: string): CpredCreationStep {
  const head = field.split('.')[0];
  switch (head) {
    case 'roleId':
      return 'role';
    case 'statRankId':
    case 'stats':
      return 'stats';
    case 'skills':
    case 'skillSpecialties':
      return 'skills';
    case 'lifepath':
      return 'lifepath';
    case 'purchases':
    case 'kitChoice':
    case 'kitPicks':
      return 'gear';
    case 'name':
      return 'details';
    default:
      return 'summary';
  }
}
