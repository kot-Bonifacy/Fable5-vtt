import { type CpredLifepath, createDefaultLifepath } from '../lifepath.js';
import type { CpredStatId } from '../stats.js';
import type { CpredCreationData } from './data.js';

export const CPRED_CREATION_SCHEMA_VERSION = 1;

export const CPRED_CREATION_METHODS = ['edgerunner', 'complete'] as const;
export type CpredCreationMethod = (typeof CPRED_CREATION_METHODS)[number];

/** Polish names of the methods, as the rulebook prints them. */
export const CPRED_CREATION_METHOD_LABELS: Record<CpredCreationMethod, string> = {
  edgerunner: 'Krawędziarz (Na skróty)',
  complete: 'Kompletny Pakiet (Wyliczanie)',
};

export const CPRED_CREATION_STEPS = [
  'role',
  'stats',
  'skills',
  'lifepath',
  'gear',
  'details',
  'summary',
] as const;
export type CpredCreationStep = (typeof CPRED_CREATION_STEPS)[number];

export const CPRED_CREATION_STEP_LABELS: Record<CpredCreationStep, string> = {
  role: 'Rola',
  stats: 'Cechy',
  skills: 'Umiejętności',
  lifepath: 'Ścieżka Życia',
  gear: 'Wyposażenie',
  details: 'Opis',
  summary: 'Podsumowanie',
};

export interface CpredCreationDraft {
  schemaVersion: typeof CPRED_CREATION_SCHEMA_VERSION;
  step: CpredCreationStep;
  method: CpredCreationMethod;
  roleId: string | null;
  /** Which „Ranga Postaci" pool pays for the stats (Kompletny Pakiet only). */
  statRankId: string;
  /** Stats chosen or rolled so far; an untouched stat is simply absent. */
  stats: Partial<Record<CpredStatId, number>>;
  /**
   * The 1d10 that produced each stat (Krawędziarz). Kept next to the value so
   * the summary can show what the server rolled, not what the client says.
   */
  statRolls: Partial<Record<CpredStatId, number>>;
  /** skillId → level; a skill left at zero is absent. */
  skills: Record<string, number>;
  /**
   * skillId → the field it was bought in, for the four skills the rulebook
   * makes you name (s. 81). Collected here rather than left to the sheet,
   * because „Nauka 4" without a specialisation is not a finished character —
   * `creationIssues` refuses to finish one.
   */
  skillSpecialties: Record<string, string>;
  /**
   * The Lifepath as it is being filled in (stage 25b) — the same shape the
   * sheet stores, so finishing is a copy rather than a translation.
   */
  lifepath: CpredLifepath;
  name: string;
  /**
   * The basket (stage 25c): catalogue id → how many copies. It is filled by
   * `creation:buy` on the server and **never by a patch** — the prices, the
   * budget and the shop's unlocked tier are all the server's to read, and a
   * client that could write this list would be shopping for free.
   */
  purchases: Record<string, number>;
  /**
   * Wybrany wpis z `CpredRoleKit.choose` (etap 47a, Solo: broń); null — jeszcze
   * nie wybrano albo Rola nie ma wyboru. Znika ze zmianą Roli i metody.
   */
  kitChoice: string | null;
  /**
   * Wybory „lub” z pakietu Roli Krawędziarza (etap 71g1): numer slotu → numer
   * alternatywy. Tylko sloty z więcej niż jedną alternatywą; znika ze zmianą
   * Roli i metody, jak `kitChoice`.
   */
  kitPicks: Record<string, number>;
  /**
   * „Ruszam bez zakupów” (etap 48a, decyzja MG z 10.10): gracz świadomie nie
   * kupuje nic. Bez tego pusty koszyk szkicu gracza jest brakiem — żeby nikt
   * nie wyszedł z kreatora z całą gotówką i gołymi rękami, bo zapomniał.
   */
  skipPurchases: boolean;
  /** Uploaded portrait (`/uploads/portraits/…`); copied onto the sheet. */
  portraitUrl: string | null;
  /** Whether finishing also puts a token on the scene. */
  placeToken: boolean;
  /**
   * The basic skills' minimums are granted by the wizard and kept there
   * (naprawa 2a, the GM's decision): every draft that holds `true` has each
   * basic skill its method can buy raised to `limits.skillMin`, with the cost
   * on the bill like any other level. Drafts saved before that repair read
   * back `false` and are left alone until the player accepts the balance —
   * nobody's pool changes on its own when a window opens.
   */
  skillMinimaAuto: boolean;
  /**
   * The GM's terms from the consent (decyzja MG z 24.09). `skillPool` is the
   * skill budget the GM wrote down — a house rule over the book's fixed 86;
   * null means the book's number. `methodFixed` means the GM chose the method
   * and a player's patch cannot change it. Neither ever comes off a patch:
   * only the server writes them, at `creation:start` and `creation:terms`.
   */
  skillPool: number | null;
  methodFixed: boolean;
}

export const CREATION_NAME_MAX_LENGTH = 64;

/** The skill budget the GM may write into a consent (24.09). */
export const CREATION_SKILL_POOL_MIN = 1;
export const CREATION_SKILL_POOL_MAX = 300;

/** Skill points this draft spends: the GM's number, or the book's 86. */
export function creationSkillPool(data: CpredCreationData, draft: CpredCreationDraft): number {
  return draft.skillPool ?? data.skillPoints;
}

export function isCreationSkillPool(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= CREATION_SKILL_POOL_MIN &&
    value <= CREATION_SKILL_POOL_MAX
  );
}

/** How many copies of one catalogue entry the basket may hold. */
export const CREATION_PURCHASE_QTY_MAX = 20;

export function createDefaultCreationDraft(data: CpredCreationData): CpredCreationDraft {
  return {
    schemaVersion: CPRED_CREATION_SCHEMA_VERSION,
    step: 'role',
    method: 'edgerunner',
    roleId: null,
    statRankId: data.defaultStatRankId || (data.statRanks[0]?.id ?? ''),
    stats: {},
    statRolls: {},
    skills: {},
    skillSpecialties: {},
    lifepath: createDefaultLifepath(),
    name: '',
    purchases: {},
    kitChoice: null,
    kitPicks: {},
    skipPurchases: false,
    portraitUrl: null,
    // Session zero ends with a figure on the map, so the box starts ticked; a
    // GM building five gangers in an evening unticks it once.
    placeToken: true,
    skillMinimaAuto: true,
    skillPool: null,
    methodFixed: false,
  };
}
