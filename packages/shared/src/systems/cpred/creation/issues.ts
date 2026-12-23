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
  const issues: CpredValidationIssue[] = [];
  const role = creationRole(data, draft.roleId);
  if (role === null) {
    issues.push(issue('roleId', 'Wybierz Rolę.'));
  }

  for (const id of CPRED_STAT_IDS) {
    const value = draft.stats[id];
    if (value === undefined) {
      issues.push(
        issue(`stats.${id}`, `Cecha ${CPRED_STAT_LABELS[id].name} nie została ustalona.`),
      );
      continue;
    }
    if (!isInteger(value) || value < data.limits.statMin || value > data.limits.statMax) {
      issues.push(
        issue(
          `stats.${id}`,
          `Cecha ${CPRED_STAT_LABELS[id].name} musi mieścić się w przedziale ${data.limits.statMin}–${data.limits.statMax}.`,
        ),
      );
    }
  }

  if (draft.method === 'complete') {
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
  }

  const allowed = new Set(creationAvailableSkills(draft, data, registry));
  const names = new Map(registry.skills.map((skill) => [skill.id, skill.name]));
  for (const [skillId, level] of Object.entries(draft.skills)) {
    const name = names.get(skillId) ?? skillId;
    if (!registry.skillIds.has(skillId)) {
      issues.push(issue(`skills.${skillId}`, `Nieznana umiejętność: ${skillId}.`));
      continue;
    }
    if (!allowed.has(skillId) && data.freeLanguage?.skillId !== skillId) {
      issues.push(issue(`skills.${skillId}`, `Umiejętność ${name} nie należy do listy tej Roli.`));
    }
    const limits = creationSkillLimits(draft, data, skillId);
    if (!isInteger(level) || (!limits.free && level < limits.min) || level > limits.max) {
      issues.push(
        issue(
          `skills.${skillId}`,
          `Umiejętność ${name} musi mieścić się w przedziale ${limits.min}–${limits.max}.`,
        ),
      );
    }
  }

  // „Zawsze, gdy podnosisz tę Umiejętność, musisz wybrać, którą specjalizację
  // rozwijasz" (s. 81). Do 22.08 kreator zapisywał „Nauka 4" i nie pytał w czym,
  // a karta nie miała gdzie tego trzymać — teraz ma i nie skończy bez odpowiedzi.
  //
  // Dwa wyjątki, oba świadome:
  //  - **Język** ma swoją nazwę przy kulturze pochodzenia od 25b;
  //  - **umiejętność podstawowa** (Wiedza lokalna jest na liście każdej Roli)
  //    nie blokuje. Podstawowej się nie kupuje — dostaje ją każda postać, więc
  //    wymóg wpisania obszaru byłby podatkiem od **każdego** NPC-a, a ten etap
  //    trzyma ścieżkę „pięciu NPC-ów w jeden wieczór" tak krótką, jak była
  //    w 25a. Pole i tak stoi w kreatorze i na karcie — tylko nie zatrzymuje.
  for (const skillId of CPRED_SPECIALTY_SKILL_IDS) {
    const level = draft.skills[skillId] ?? 0;
    if (level <= 0) continue;
    if (data.basicSkills.includes(skillId)) continue;
    if ((draft.skillSpecialties[skillId] ?? '').trim()) continue;
    const name = names.get(skillId) ?? skillId;
    issues.push(
      issue(
        `skillSpecialties.${skillId}`,
        `Umiejętność ${name} wymaga wyboru — wpisz, w czym postać się specjalizuje.`,
      ),
    );
  }

  for (const skillId of data.basicSkills) {
    const level = creationSkillLevel(draft, data, skillId);
    if (level < data.limits.skillMin) {
      const name = names.get(skillId) ?? skillId;
      issues.push(
        issue(
          `skills.${skillId}`,
          `Umiejętność podstawowa ${name} musi być co najmniej na poziomie ${data.limits.skillMin}.`,
        ),
      );
    }
  }

  const spent = creationSkillPointsSpent(draft, data, registry);
  const skillPool = creationSkillPool(data, draft);
  if (spent !== skillPool) {
    issues.push(
      issue(
        'skills',
        `Punkty umiejętności: wydane ${spent} z ${skillPool}. Pozostało: ${skillPool - spent}. Rozdziel całą pulę.`,
      ),
    );
  }
  if (data.freeLanguage && !draft.lifepath.language.trim()) {
    issues.push(
      issue('lifepath.language', 'Wybierz język ojczysty — darmowy język kultury pochodzenia.'),
    );
  }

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

  if (lookup) {
    for (const key of Object.keys(draft.purchases)) {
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
    const spentEddies = creationSpentEddies(creationPurchases(draft, lookup));
    if (
      options.requirePurchases &&
      !draft.skipPurchases &&
      Object.keys(draft.purchases).length === 0
    ) {
      issues.push(
        issue(
          'purchases',
          `Nic nie kupiono — cała gotówka (${formatEddies(budget)} ed) zostaje w kieszeni. Zrób zakupy albo zaznacz „Ruszam bez zakupów”.`,
        ),
      );
    }
    if (spentEddies > budget) {
      issues.push(
        issue(
          'purchases',
          `Zakupy startowe: wydane ${formatEddies(spentEddies)} z ${formatEddies(budget)} ed.`,
        ),
      );
    }
  }

  const name = draft.name.trim();
  if (name.length === 0) {
    issues.push(issue('name', 'Wpisz imię postaci.'));
  } else if (name.length > CREATION_NAME_MAX_LENGTH) {
    issues.push(
      issue('name', `Imię postaci może mieć najwyżej ${CREATION_NAME_MAX_LENGTH} znaków.`),
    );
  }

  return issues;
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
