import type { CpredCharacterData } from '../sheet/data.js';
import type { CpredRegistry } from '../sheet/registry.js';
import { type CpredRoleSheet, cpredRoleAbilityRank } from './ranks.js';
import {
  type CpredSpecialtyAllocation,
  type CpredSpecialtyDefinition,
  type CpredSpecialtyProblem,
  type CpredSpecialtyRules,
  cpredSpecialtyPool,
  cpredSpecialtyProblem,
  cpredSpecialtySpent,
  readCpredSpecialties,
} from './specialties.js';

// ─────────────────────── Medycyna (Medyk, s. 149–151) ───────────────────────

/** The Medyk's ability is Medycyna (s. 31, s. 149). */
export const CPRED_MEDICINE_ABILITY = 'Medycyna';

export const CPRED_MEDICINE_IDS = ['surgery', 'pharma', 'cryo'] as const;
export type CpredMedicineId = (typeof CPRED_MEDICINE_IDS)[number];

/** One point a level, into one Specialty (s. 149) — half the Technik's purse. */
export const CPRED_MEDICINE_RULES: CpredSpecialtyRules = { perRank: 1, across: 1 };

/**
 * Ceiling the rulebook prints for Farmaceutyki and Obsługa kriosystemów: five
 * points each (s. 150).
 *
 * Chirurgia gets the same number for a different reason: each of its points is
 * worth two of the Skill, and the Skill stops at ten. A sixth point would buy
 * nothing at all, so it is refused rather than accepted and wasted — the same
 * bargain stage 30a struck with Precyzyjny atak 4.
 */
export const CPRED_MEDICINE_SPECIALTY_MAX = 5;

export const CPRED_MEDICINE: readonly CpredSpecialtyDefinition<CpredMedicineId>[] = [
  {
    id: 'surgery',
    name: 'Chirurgia',
    description:
      'Jeden punkt tu to dwa poziomy Umiejętności Chirurgia, najwyżej 10. Chirurgią zszywa się ' +
      'najcięższe Rany Krytyczne i wszczepia chrom; poza Medykiem nikt jej nie ma.',
    max: CPRED_MEDICINE_SPECIALTY_MAX,
    page: 149,
  },
  {
    id: 'pharma',
    name: 'Technologia Medyczna (Farmaceutyki)',
    description:
      'Jeden punkt tu to poziom Technologii Medycznej (najwyżej 10) i jeden nowy środek do ' +
      'wyboru: Antybiotyk, Dynadetoks, Turbo uzdrawiacz, Stym albo Zryw.',
    max: CPRED_MEDICINE_SPECIALTY_MAX,
    page: 149,
  },
  {
    id: 'cryo',
    name: 'Technologia Medyczna (Obsługa kriosystemów)',
    description:
      'Jeden punkt tu to poziom Technologii Medycznej (najwyżej 10); kolejne progi dają ' +
      'kriopompę i kriozbiorniki (tabela na s. 150).',
    max: CPRED_MEDICINE_SPECIALTY_MAX,
    page: 150,
  },
];

export type CpredMedicine = CpredSpecialtyAllocation<CpredMedicineId>;

/** Ceiling of a Skill bought through Medycyna — ten, like any Skill (s. 149). */
export const CPRED_MEDICINE_SKILL_MAX = 10;

/**
 * The two Skills Medycyna hands out.
 *
 * They are **not** in `skills.json` and must not be: the rulebook's skill list
 * does not print them, because only a Medyk gets them and only through this
 * Specialty (s. 149). Their level is a function of the
 * allocation, not a number anybody types — which is exactly why they are here
 * rather than in the registry, where a level could be edited free of charge.
 */
export const CPRED_MEDICINE_SKILLS = [
  { id: 'medicine.surgery', name: 'Chirurgia', stat: 'tech' as const },
  { id: 'medicine.medtech', name: 'Technologia Medyczna', stat: 'tech' as const },
] as const;

export type CpredMedicineSkillId = (typeof CPRED_MEDICINE_SKILLS)[number]['id'];

export function isCpredMedicineSkillId(value: unknown): value is CpredMedicineSkillId {
  return CPRED_MEDICINE_SKILLS.some((skill) => skill.id === value);
}

export interface CpredMedicineEffects {
  rank: number;
  spent: number;
  left: number;
  surgery: number;
  pharma: number;
  cryo: number;
  /** Two Skill levels per Chirurgia point, ceiling 10 (s. 149). */
  surgerySkill: number;
  /** Farmaceutyki and Obsługa kriosystemów points added together (s. 149). */
  medtechSkill: number;
}

export const CPRED_NO_MEDICINE: CpredMedicineEffects = {
  rank: 0,
  spent: 0,
  left: 0,
  surgery: 0,
  pharma: 0,
  cryo: 0,
  surgerySkill: 0,
  medtechSkill: 0,
};

export function cpredMedicineEffects(
  allocation: CpredMedicine,
  rank: number,
): CpredMedicineEffects {
  const pool = cpredSpecialtyPool(CPRED_MEDICINE_RULES, rank);
  const points = (id: CpredMedicineId): number => Math.max(0, Math.round(allocation[id] ?? 0));
  const spent = cpredSpecialtySpent(allocation);
  const surgery = points('surgery');
  const pharma = points('pharma');
  const cryo = points('cryo');
  return {
    rank: Math.max(0, Math.round(rank)),
    spent,
    left: Math.max(0, pool - spent),
    surgery,
    pharma,
    cryo,
    surgerySkill: Math.min(CPRED_MEDICINE_SKILL_MAX, surgery * 2),
    medtechSkill: Math.min(CPRED_MEDICINE_SKILL_MAX, pharma + cryo),
  };
}

export function cpredSheetMedicine(
  data: CpredRoleSheet & Pick<CpredCharacterData, 'medicine'>,
  registry: CpredRegistry,
): CpredMedicineEffects {
  const rank = cpredRoleAbilityRank(data, registry, CPRED_MEDICINE_ABILITY);
  if (rank === null) return CPRED_NO_MEDICINE;
  return cpredMedicineEffects(data.medicine, rank);
}

export function cpredMedicineProblem(
  allocation: CpredMedicine,
  rank: number | null,
): CpredSpecialtyProblem | null {
  return cpredSpecialtyProblem(allocation, CPRED_MEDICINE, CPRED_MEDICINE_RULES, rank);
}

export function readCpredMedicine(raw: unknown): CpredMedicine {
  return readCpredSpecialties(raw, CPRED_MEDICINE_IDS);
}

/**
 * Level of one Medyk-only Skill on this sheet — 0 for everybody who is not a
 * Medyk, which is what „nie ma tej Umiejętności" means for a Check.
 */
export function cpredMedicineSkillLevel(
  data: CpredRoleSheet & Pick<CpredCharacterData, 'medicine'>,
  registry: CpredRegistry,
  skillId: CpredMedicineSkillId,
): number {
  const effects = cpredSheetMedicine(data, registry);
  return skillId === 'medicine.surgery' ? effects.surgerySkill : effects.medtechSkill;
}

/**
 * Farmaceutyki (s. 150) mieszkają od tej sesji w `pharma.ts`, a nie tu.
 *
 * Odkąd dawka jest przedmiotem, katalog czyta **walidacja karty**
 * (`CpredGearRow.consumable`), a `character.ts` bierze z tego pliku wartości —
 * odwrotny kierunek niż dziś. `pharma.ts` nie importuje niczego, więc leży
 * pod obydwoma i żadna strona nie musi się zastanawiać nad kolejnością.
 */

/** What each point of Obsługa kriosystemów brings (s. 150) — the panel's table. */
export const CPRED_CRYO_LEVELS: readonly string[] = [
  'Jedna kriopompa.',
  'Zarejestrowany Technik kriozbiorników: stały dostęp do 1 kriozbiornika w krioośrodku.',
  '1 własny kriozbiornik, zamontowany w wybranym pomieszczeniu.',
  '2 dodatkowe kriozbiorniki; kriopompa ma 2 ładunki i przewozi dwie osoby.',
  '3 dodatkowe kriozbiorniki; kriopompa ma 3 ładunki i przewozi trzy osoby.',
];
