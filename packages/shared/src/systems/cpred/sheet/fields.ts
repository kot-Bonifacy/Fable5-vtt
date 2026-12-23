/**
 * Czytniki pól karty (etap 92l): jeden na każde pole `CpredCharacterData`.
 *
 * Tabela na końcu pliku jest spisem całej karty — nowe pole bez czytnika nie
 * skompiluje się. Kolejność tabeli to kolejność zdań, które widzi klient, gdy
 * łata ma kilka błędów naraz.
 */

import { readCpredCreature } from '../animals.js';
import { readCpredBackupCalls } from '../backuplog.js';
import { readCpredEmpOff } from '../chromeemp.js';
import { readCpredContainer } from '../container.js';
import { readCpredCryo } from '../cryo.js';
import { HUMANITY_MIN } from '../cyberware.js';
import { readCpredChems } from '../drugs.js';
import { isHousingOption, isLifestyleLevel, type CpredLifestyle } from '../economy.js';
import { readCpredCounterHaggle, readCpredDebts, readCpredHaggleOpponent } from '../haggling.js';
import { validateLifepath } from '../lifepath.js';
import { cpredReadPharmaPicks } from '../pharma.js';
import {
  CPRED_COMBAT_AWARENESS_PROBLEMS,
  CPRED_SPECIALTY_PROBLEMS,
  cpredCombatAwarenessProblem,
  cpredFabricationProblem,
  cpredMedicineProblem,
  readCpredCombatAwareness,
  readCpredFabrication,
  readCpredFleet,
  readCpredFormerRoles,
  readCpredHaggle,
  readCpredMedicine,
  readCpredTeam,
} from '../roleability.js';
import { readCpredFans } from '../rolefans.js';
import { readCpredPublications, readCpredRumourWeek } from '../rolerumours.js';
import { readCpredSandevistan } from '../sandevistan.js';
import { sanitizeStatBlock } from '../statblock.js';
import {
  CPRED_STAT_EFFECTS_MAX,
  readCpredStatEffects,
  type CpredStatEffect,
} from '../stateffects.js';
import { readCpredWoundSuspension, type CpredWoundSuspension } from '../woundsuspension.js';
import { validateArmor } from './armor-rows.js';
import { validateCyberware } from './chrome-rows.js';
import type { CpredCharacterData, CpredRecovery } from './data.js';
import { validateCyberdeck } from './deck.js';
import { readCpredHarvestTried, readCpredKnownChips, validateGear } from './gear-rows.js';
import { CPRED_HANDS } from './hands.js';
import { validateCriticalInjuries } from './injury-rows.js';
import {
  CPRED_ANTIBIOTIC_DAYS,
  DEATH_SAVES_MAX,
  EDDIES_MAX,
  IMPROVEMENT_POINTS_MAX,
  NOTES_MAX_LENGTH,
  ROLE_RANK_MAX,
  ROLE_RANK_MIN,
  SHEET_LINE_MAX_LENGTH,
} from './limits.js';
import { isInteger, issue, validateText, type SheetReading } from './readers.js';
import { validateReputationSources } from './reputation-rows.js';
import { validateSkills, validateSkillSpecialties, validateStats } from './skill-fields.js';
import { validateWeapons } from './weapon-rows.js';

/**
 * Pole do **wyczyszczenia**: w łacie staje `undefined`, więc scalenie karty je
 * zdejmie. Zwykłe `undefined` z czytnika znaczy co innego — „nie ruszaj”.
 */
export const CLEARED = Symbol('cleared');

type SheetField = Exclude<keyof CpredCharacterData, 'schemaVersion'>;

/** Wartość do zapisania, `undefined` („nie ruszaj tego pola”) albo `CLEARED`. */
type FieldReader<K extends SheetField> = (
  raw: unknown,
  reading: SheetReading,
) => CpredCharacterData[K] | undefined | typeof CLEARED;

/** Liczba całkowita z przedziału albo zdanie przy polu. */
function whole(field: SheetField, min: number, max: number, message: string) {
  return (raw: unknown, { issues }: SheetReading): number | undefined => {
    if (isInteger(raw) && raw >= min && raw <= max) return raw;
    issues.push(issue(field, message));
    return undefined;
  };
}

/** Wiersz prozy: dowolny tekst do limitu. */
function prose(field: SheetField, label: string, maxLength = SHEET_LINE_MAX_LENGTH) {
  return (raw: unknown, { issues }: SheetReading) =>
    validateText(raw, field, label, maxLength, issues);
}

/** Tylko prawdziwa wartość logiczna; śmieć zostawia pole nietknięte. */
const flag = (raw: unknown) => (typeof raw === 'boolean' ? raw : undefined);

/** Lista, której wiersze naprawia własny czytnik; nie-lista to zdanie przy polu. */
function list<T>(field: SheetField, message: string, read: (raw: unknown) => T[]) {
  return (raw: unknown, { issues }: SheetReading): T[] | undefined => {
    if (Array.isArray(raw)) return read(raw);
    issues.push(issue(field, message));
    return undefined;
  };
}

/**
 * Przydział punktów Zdolności Roli: kształt i drabinki, bez puli.
 *
 * Shape and ladders only. Whether the Solo can *afford* the allocation
 * depends on a rank this function cannot see — the patch may not carry it —
 * so the pool is judged where the change is made, against the stored sheet
 * (`cpredCombatAwarenessProblem` with a real rank). Here a spend that is
 * simply not a legal number is refused, and everything else is let through
 * so an old sheet still opens after the GM lowers a rank underneath it.
 */
function allotment<T, P extends string>(
  field: SheetField,
  message: string,
  read: (raw: unknown) => T,
  problemOf: (spent: T, rank: number) => P | null,
  problems: Record<P, string>,
) {
  return (raw: unknown, { issues }: SheetReading): T | undefined => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      issues.push(issue(field, message));
      return undefined;
    }
    const spent = read(raw);
    const problem = problemOf(spent, ROLE_RANK_MAX);
    if (problem === null) return spent;
    issues.push(issue(field, problems[problem]));
    return undefined;
  };
}

function readRoleId(raw: unknown, { registry, issues }: SheetReading): string | null | undefined {
  if (raw === null) return null;
  if (typeof raw === 'string' && registry.roleIds.has(raw)) return raw;
  issues.push(issue('roleId', 'Nieznana rola.'));
  return undefined;
}

function readFleetGift(raw: unknown): string | null {
  return typeof raw === 'string' && raw.length > 0 && raw.length <= 120 ? raw : null;
}

// Etap 41. Pole trójstanowe, więc czyta się je trójstanowo: tablica przechodzi
// (pusta znaczy „puste ręce"), a brak klucza albo śmieć zostawia je nietknięte,
// czyli przy „nikt nie pytał". Id nie są tu sprawdzane wobec listy broni —
// wiersz może zniknąć później, a odpowiedź na „czy on to nadal trzyma" należy
// do `cpredDrawnWeapons`, nie do parsera, który widzi jedną kartę w jednej chwili.
function readDrawnWeapons(raw: unknown): string[] | undefined {
  return Array.isArray(raw) && raw.every((row) => typeof row === 'string' && row.length > 0)
    ? raw.slice(0, CPRED_HANDS)
    : undefined;
}

/** Tryb wzroku (29.11.2026): tylko znany tryb; śmieć znaczy brak pola. */
function readVisionMode(raw: unknown): CpredCharacterData['visionMode'] {
  return raw === 'normal' || raw === 'night' || raw === 'thermal' ? raw : undefined;
}

// Etap 39. Lista przechodzi przez czytnik z `stateffects.ts`, ten sam, którym
// czyta się ją z bazy: wiersze pisze silnik, więc zepsuty odpada po cichu.
// Odmowa **kto** ma prawo je pisać nie stoi tutaj, tylko w `character:update`
// — walidator nie zna roli, a `applyCharacterPatch` służy też serwerowi.
function readStatEffects(raw: unknown, { issues }: SheetReading): CpredStatEffect[] | undefined {
  if (!Array.isArray(raw)) {
    issues.push(issue('statEffects', 'Nieprawidłowy format listy efektów.'));
    return undefined;
  }
  if (raw.length > CPRED_STAT_EFFECTS_MAX) {
    issues.push(
      issue('statEffects', `Za dużo efektów czasowych (limit ${CPRED_STAT_EFFECTS_MAX}).`),
    );
    return undefined;
  }
  return readCpredStatEffects(raw);
}

// Stym (12.09.2026). Ten sam czytnik co przy odczycie z bazy; prawo do zapisu
// rozstrzyga `character:update` (odmowa dla wszystkich), nie walidator.
function readWoundSuspension(
  raw: unknown,
  { issues }: SheetReading,
): CpredWoundSuspension | null | undefined {
  if (raw === null) return null;
  const suspension = readCpredWoundSuspension(raw);
  if (suspension) return suspension;
  issues.push(issue('woundSuspension', 'Nieprawidłowy zapis zawieszenia kar.'));
  return undefined;
}

function readRecovery(raw: unknown, { issues }: SheetReading): CpredRecovery | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    issues.push(issue('recovery', 'Stan leczenia musi być obiektem.'));
    return undefined;
  }
  const row = raw as Partial<CpredRecovery>;
  const days = row.antibioticDays ?? 0;
  if (!isInteger(days) || days < 0 || days > CPRED_ANTIBIOTIC_DAYS) {
    issues.push(
      issue('recovery', `Dni antybiotyku muszą być liczbą od 0 do ${CPRED_ANTIBIOTIC_DAYS}.`),
    );
    return undefined;
  }
  return { stabilized: row.stabilized === true, antibioticDays: days };
}

function readLifestyle(raw: unknown, { issues }: SheetReading): CpredLifestyle | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== 'object') {
    issues.push(issue('lifestyle', 'Nieprawidłowy format Poziomu życia.'));
    return undefined;
  }
  const row = raw as Record<string, unknown>;
  if (isLifestyleLevel(row.level) && isHousingOption(row.housing)) {
    return { level: row.level, housing: row.housing };
  }
  issues.push(issue('lifestyle', 'Nieznany Poziom życia albo Zakwaterowanie.'));
  return undefined;
}

/**
 * Pojemnik (46b) i zwierzę (83b): łatę z tym polem odrzuca serwer, bo pisze je
 * sam, ale zapis z bazy musi się dać przeczytać.
 */
function stored<T>(field: SheetField, message: string, read: (raw: unknown) => T | undefined) {
  return (raw: unknown, { issues }: SheetReading): T | undefined => {
    const value = read(raw);
    if (value === undefined) issues.push(issue(field, message));
    return value;
  };
}

const POOL_MESSAGE = 'Wartość musi być liczbą całkowitą od 0 w górę.';

export const SHEET_FIELDS: { [K in SheetField]-?: FieldReader<K> } = {
  stats: (raw, { issues }) => validateStats(raw, issues),
  // Upper bounds depend on stats and are clamped in normalizeCharacterData.
  hpCurrent: whole('hpCurrent', 0, 999, POOL_MESSAGE),
  luckCurrent: whole('luckCurrent', 0, 999, POOL_MESSAGE),
  // The one pool with a negative floor (s. 232) — see the field's comment.
  humanityCurrent: whole(
    'humanityCurrent',
    HUMANITY_MIN,
    999,
    `Człowieczeństwo musi być liczbą całkowitą od ${HUMANITY_MIN}.`,
  ),
  roleId: readRoleId,
  roleAbilityRank: whole(
    'roleAbilityRank',
    ROLE_RANK_MIN,
    ROLE_RANK_MAX,
    `Ranga zdolności roli musi być liczbą od ${ROLE_RANK_MIN} do ${ROLE_RANK_MAX}.`,
  ),
  // Stage 29b: shape only. Whether a Role appears twice, or is one the registry
  // does not know, is judged against the **merged** sheet (`cpredRolesProblem`)
  // — a patch may move `roleId` and this list in one write, and neither half
  // answers the question alone.
  formerRoles: list('formerRoles', 'Poprzednie Role muszą być listą.', readCpredFormerRoles),
  combatAwareness: allotment(
    'combatAwareness',
    'Przydział Zmysłu Walki musi być obiektem.',
    readCpredCombatAwareness,
    cpredCombatAwarenessProblem,
    CPRED_COMBAT_AWARENESS_PROBLEMS,
  ),
  // Stage 30b: shape and per-Specialty ceilings only, for the same reason the
  // block above stops short of the pool — the rank may not be in this patch.
  // `cpredSpecialtiesProblem` finishes the job against the merged sheet.
  medicine: allotment(
    'medicine',
    'Przydział Medycyny musi być obiektem.',
    readCpredMedicine,
    cpredMedicineProblem,
    CPRED_SPECIALTY_PROBLEMS,
  ),
  fabrication: allotment(
    'fabrication',
    'Przydział Twórcy musi być obiektem.',
    readCpredFabrication,
    cpredFabricationProblem,
    CPRED_SPECIALTY_PROBLEMS,
  ),
  // Stage 30c: the roster's shape only. Whether the rank pays for this many
  // employees is decided against the merged sheet (`cpredTeamProblem`), for the
  // same reason the two purses above stop short — and in practice this path is
  // closed anyway: `character:update` refuses a patch that carries `team`.
  team: list('team', 'Zespół musi być listą.', readCpredTeam),
  // Stage 30d: the Tabor's shape only. Whether the rank pays for this many
  // rows is decided against the merged sheet (`cpredFleetProblem`), for the
  // same reason the three purses above stop short — the rank may not be here.
  fleet: list('fleet', 'Tabor Rodziny musi być listą.', readCpredFleet),
  // A struck bargain never arrives by patch — `character:update` refuses one
  // that carries it — but an old sheet read back from the database does.
  haggle: readCpredHaggle,
  // Etap 71e: cztery pola handlu pisze wyłącznie silnik — `character:update`
  // odmawia łaty z nimi; tu tylko czytniki, które przyjmą starą kartę.
  haggleOpponent: readCpredHaggleOpponent,
  counterHaggle: readCpredCounterHaggle,
  debts: readCpredDebts,
  halfLaterClosed: (raw) => raw === true,
  fleetGift: readFleetGift,
  // Etap 71d2: oba pola pisze wyłącznie `character:cryo` — `character:update`
  // odmawia łaty z nimi; tu tylko czytnik, który przyjmie starą kartę.
  cryoPumpGranted: (raw) => raw === true,
  // Etap 79d1 (B4): pamięć czipów pisze serwer (montaż, wyjęcie) i MG.
  knownChips: readCpredKnownChips,
  // Etap 80: pamięć nieudanych wycięć pisze serwer (`chrome:cut`).
  harvestTried: (raw) => {
    const tried = readCpredHarvestTried(raw);
    return tried.length > 0 ? tried : CLEARED;
  },
  cryo: readCpredCryo,
  // Etap 79f (G5): stan Sandevistana pisze `character:sandevistan` i zegar.
  sandevistan: readCpredSandevistan,
  // Etap 79g2 (G2): stan „wyłączone EMP” pisze serwer razem ze statusem figury.
  empOff: readCpredEmpOff,
  // Etap 71f: cztery pola Ról pisze wyłącznie silnik — `character:update`
  // odmawia łaty z nimi; tu tylko czytniki, które przyjmą starą kartę.
  fans: readCpredFans,
  // Etap 71g1 (D2): wybory Farmaceutyków pisze wyłącznie `character:pharma-pick`.
  pharmaPicks: cpredReadPharmaPicks,
  rumourWeek: readCpredRumourWeek,
  publications: readCpredPublications,
  backupCalls: readCpredBackupCalls,
  skills: (raw, { registry, issues }) => validateSkills(raw, registry, issues),
  skillSpecialties: (raw, { registry, issues }) => validateSkillSpecialties(raw, registry, issues),
  weapons: validateWeapons,
  drawnWeaponRowIds: readDrawnWeapons,
  visionMode: readVisionMode,
  // Etap 63b: śmieć zostawia domyślne „tak”.
  autoDodge: flag,
  medicalService: flag,
  repairService: flag,
  armor: validateArmor,
  criticalInjuries: (raw, { issues }) => validateCriticalInjuries(raw, issues),
  statEffects: readStatEffects,
  woundSuspension: readWoundSuspension,
  // Etap 59b. Ten sam czytnik co przy odczycie z bazy; prawo do zapisu
  // rozstrzyga `character:update` (odmowa dla wszystkich), nie walidator.
  chems: readCpredChems,
  deathSaves: whole(
    'deathSaves',
    0,
    DEATH_SAVES_MAX,
    `Liczba Testów Przeżywalności musi być od 0 do ${DEATH_SAVES_MAX}.`,
  ),
  deathSaveHits: whole(
    'deathSaveHits',
    0,
    DEATH_SAVES_MAX,
    `Liczba trafień Śmiertelnie Rannego musi być od 0 do ${DEATH_SAVES_MAX}.`,
  ),
  gear: validateGear,
  recovery: readRecovery,
  cyberware: validateCyberware,
  eddies: whole('eddies', 0, EDDIES_MAX, `Eurodolce muszą być liczbą od 0 do ${EDDIES_MAX}.`),
  lifestyle: readLifestyle,
  reputationSources: (raw, { issues }) => validateReputationSources(raw, issues),
  notes: prose('notes', 'Notatki', NOTES_MAX_LENGTH),
  // Stage 27b — the three prose lines the printed sheet has and the model did
  // not. Missing from an older row simply means „empty", which is what
  // `createDefaultCharacterData` already says.
  addictions: prose('addictions', 'Uzależnienia'),
  style: prose('style', 'Styl'),
  ammoStock: prose('ammoStock', 'Amunicja'),
  // Stage 25b. Tolerant rather than refusing — see `validateLifepath`: every
  // field is prose the GM is invited to rewrite, so there is no wrong value
  // here, only a too-long one.
  lifepath: (raw, { issues }) => validateLifepath(raw, issues),
  // Stage 27c — the two boxes at the head of page two.
  aliases: prose('aliases', 'Pseudonimy'),
  improvementPoints: whole(
    'improvementPoints',
    0,
    IMPROVEMENT_POINTS_MAX,
    `Punkty Doświadczenia muszą być liczbą od 0 do ${IMPROVEMENT_POINTS_MAX}.`,
  ),
  // Etap 38a — wydrukowany blok statystyk.
  statBlock: sanitizeStatBlock,
  // Stage 26a — the deck and its slots.
  cyberdeck: (raw, { issues }) => validateCyberdeck(raw, issues),
  container: stored('container', 'Nieprawidłowy zapis pojemnika.', readCpredContainer),
  creature: stored('creature', 'Nieprawidłowy zapis zwierzęcia.', readCpredCreature),
};
