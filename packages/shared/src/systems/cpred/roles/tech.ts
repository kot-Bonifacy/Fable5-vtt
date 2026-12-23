import type { CostCategory } from '../costbands.js';
import type { CpredCharacterData } from '../sheet/data.js';
import type { CpredRegistry } from '../sheet/registry.js';
import { CPRED_ROLE_ABILITY_RANK_MAX, type CpredRoleSheet, cpredRoleAbilityRank } from './ranks.js';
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

// ─────────────────────── Twórca (Technik, s. 147–149) ───────────────────────

/** The Technik's ability is Twórca (s. 31, s. 147). */
export const CPRED_FABRICATION_ABILITY = 'Twórca';

export const CPRED_FABRICATION_IDS = ['repair', 'upgrade', 'fabricate', 'invent'] as const;
export type CpredFabricationId = (typeof CPRED_FABRICATION_IDS)[number];

/** Two points a level, split between two different Specialties (s. 147). */
export const CPRED_FABRICATION_RULES: CpredSpecialtyRules = { perRank: 2, across: 2 };

export const CPRED_FABRICATION: readonly CpredSpecialtyDefinition<CpredFabricationId>[] = [
  {
    id: 'repair',
    name: 'Naprawa',
    description:
      'Poziom tej Specjalizacji dochodzi do Testów technicznych — Podstawowe naprawy, ' +
      'Cyberinżynieria, Elektronika i zabezpieczenia, Naprawa broni, Naprawa pojazdów — o ile Test ' +
      'nie należy do innej Specjalizacji Twórcy. Od poziomu 1 daje też prowizorkę za Akcję.',
    max: CPRED_ROLE_ABILITY_RANK_MAX,
    page: 147,
  },
  {
    id: 'upgrade',
    name: 'Ulepszanie',
    description:
      'Jedna z dziesięciu przeróbek z s. 148; każdą rzecz ulepsza się tą Specjalizacją ' +
      'najwyżej raz.',
    max: CPRED_ROLE_ABILITY_RANK_MAX,
    page: 148,
  },
  {
    id: 'fabricate',
    name: 'Wytwarzanie',
    description:
      'Budujesz z surowców rzecz, którą znasz. Surowce kosztują tyle, co pasmo cenowe o stopień ' +
      'tańsze od gotowej rzeczy (Superluksusowe: połowa ceny).',
    max: CPRED_ROLE_ABILITY_RANK_MAX,
    page: 148,
  },
  {
    id: 'invent',
    name: 'Wynajdywanie',
    description:
      'Projektujesz przeróbkę istniejącej rzeczy albo całkiem nowy wynalazek; tańszy niż ' +
      'Kosztowny być nie może.',
    max: CPRED_ROLE_ABILITY_RANK_MAX,
    page: 148,
  },
];

export type CpredFabrication = CpredSpecialtyAllocation<CpredFabricationId>;

/**
 * Skills „Naprawa" adds its level to (s. 147).
 *
 * Ids of the rulebook's own skill list, not names: this list is read against
 * `registry.skills`, which is a data file the group may translate — but the ids
 * are minted by the importer and stable. The exception for Tests that belong to
 * another Twórca Specialty is why crafting and inventing are **not** here: those
 * Tests add their own Specialty instead, and adding both would pay twice.
 */
export const CPRED_REPAIR_SKILL_IDS: readonly string[] = [
  'basic-tech',
  'cybertech',
  'electronics-security',
  'weaponstech',
  'land-vehicle-tech',
  'sea-vehicle-tech',
  'air-vehicle-tech',
];

/**
 * PT and time of Ulepszanie / Wytwarzanie / Wynajdywanie, by the price band of
 * the thing being made (s. 148). Superluksusowe shares Luksusowe's PT and pays
 * in time instead — a month per slice of the price (the rulebook's slice is
 * 10 000 ed; the house price list of stage 47a multiplied prices by ten, so the
 * slice here is 100 000 ed).
 */
export const CPRED_FABRICATION_TASK: Record<CostCategory, { dv: number; time: string }> = {
  cheap: { dv: 9, time: '1 godzina' },
  everyday: { dv: 9, time: '1 godzina' },
  costly: { dv: 13, time: '6 godzin' },
  premium: { dv: 17, time: '1 dzień' },
  expensive: { dv: 21, time: '1 tydzień' },
  veryExpensive: { dv: 24, time: '2 tygodnie' },
  luxury: { dv: 29, time: '1 miesiąc' },
  superLuxury: { dv: 29, time: '1 miesiąc na każde 100 000 ed ceny' },
};

export interface CpredFabricationEffects {
  /** Rank of Twórca itself — the purse the points came out of. */
  rank: number;
  spent: number;
  /** Points still unspent — the panel's „do rozdzielenia". */
  left: number;
  repair: number;
  upgrade: number;
  fabricate: number;
  invent: number;
}

export const CPRED_NO_FABRICATION: CpredFabricationEffects = {
  rank: 0,
  spent: 0,
  left: 0,
  repair: 0,
  upgrade: 0,
  fabricate: 0,
  invent: 0,
};

export function cpredFabricationEffects(
  allocation: CpredFabrication,
  rank: number,
): CpredFabricationEffects {
  const pool = cpredSpecialtyPool(CPRED_FABRICATION_RULES, rank);
  const points = (id: CpredFabricationId): number => Math.max(0, Math.round(allocation[id] ?? 0));
  const spent = cpredSpecialtySpent(allocation);
  return {
    rank: Math.max(0, Math.round(rank)),
    spent,
    left: Math.max(0, pool - spent),
    repair: points('repair'),
    upgrade: points('upgrade'),
    fabricate: points('fabricate'),
    invent: points('invent'),
  };
}

/**
 * The Technik's own Specialties, read straight off a sheet — zeroes for
 * everybody else, so no caller has to branch on „is this a Technik".
 */
export function cpredSheetFabrication(
  data: CpredRoleSheet & Pick<CpredCharacterData, 'fabrication'>,
  registry: CpredRegistry,
): CpredFabricationEffects {
  const rank = cpredRoleAbilityRank(data, registry, CPRED_FABRICATION_ABILITY);
  if (rank === null) return CPRED_NO_FABRICATION;
  return cpredFabricationEffects(data.fabrication, rank);
}

export function cpredFabricationProblem(
  allocation: CpredFabrication,
  rank: number | null,
): CpredSpecialtyProblem | null {
  return cpredSpecialtyProblem(allocation, CPRED_FABRICATION, CPRED_FABRICATION_RULES, rank);
}

export function readCpredFabrication(raw: unknown): CpredFabrication {
  return readCpredSpecialties(raw, CPRED_FABRICATION_IDS);
}

// ────────────────── Ulepszanie: dziesięć skutków z s. 148 ──────────────────

/** What kind of sheet row an upgrade can be put on. */
export type CpredUpgradeTarget = 'weapon' | 'armor' | 'gear' | 'cyberware' | 'vehicle';

export interface CpredItemUpgradeDefinition {
  id: string;
  /** Short label for the row's chip. */
  name: string;
  /** What the upgrade does, paraphrased (G37) — what the table plays out. */
  text: string;
  /** Rows this may be put on; `vehicle` has nowhere to land yet (no vehicles). */
  targets: readonly CpredUpgradeTarget[];
  /**
   * Co VTT liczy samo, gdy wiersz niesie ten stempel — zdanie do panelu
   * Twórcy. Do etapu 71d1 liczyło się tylko +1 OB; od 71d1 (G14–G16) także
   * gniazdo, jakość Doskonała, broń do ukrycia i UC wszczepu
   * (`itemupgrade.ts`), od 71c2 szybsza naprawa. Bez pola — skutek prozą.
   */
  vtt?: string;
}

/**
 * The ten ways Ulepszanie changes an item, each usable once per item (s. 148).
 *
 * **Ten of them, not eleven** — the stage description said eleven and the page
 * prints ten bullets; counted at the source, like the six abilities of Zmysł
 * Walki in 30a.
 *
 * The list is printed in full — including the nine the engine cannot compute —
 * because a Technik choosing an upgrade is choosing from ten, and a menu
 * showing one would quietly rewrite the Role.
 */
export const CPRED_ITEM_UPGRADES: readonly CpredItemUpgradeDefinition[] = [
  {
    id: 'humanity',
    name: 'Łagodniejsza cyborgizacja',
    text:
      'Wszczep (nie borgizacja) o UC 2k6 albo większej kosztuje przy montażu o 1k6 mniej ' +
      'Człowieczeństwa.',
    targets: ['cyberware'],
    vtt: 'UC przy montażu znalezionego wszczepu niższa o 1k6',
  },
  {
    id: 'slot',
    name: 'Dodatkowe gniazdo',
    text:
      'Rzecz zyskuje jedno gniazdo więcej (na Dodatki, Programy, Ulepszenia sprzętowe i ' +
      'podobne) — takie samo jak te, które już ma.',
    targets: ['weapon', 'gear', 'cyberware'],
    vtt: 'czwarte gniazdo broni, gniazdo deku, opcja wszczepu bazowego',
  },
  {
    id: 'fastRepair',
    name: 'Szybsza naprawa',
    text: 'Po przeróbce każda kolejna naprawa tej rzeczy trwa o połowę krócej.',
    targets: ['weapon', 'armor', 'gear'],
    vtt: 'połowa czasu zwykłej naprawy pancerza — broń i sprzęt się w VTT nie psują',
  },
  {
    id: 'concealable',
    name: 'Broń do ukrycia',
    text: 'Jednoręczna broń, która dotąd nie mieściła się pod ubraniem, daje się schować.',
    targets: ['weapon'],
    vtt: 'broń „do ukrycia” na karcie',
  },
  {
    id: 'excellent',
    name: 'Jakość Doskonała',
    text: 'Broń Zwykłej jakości staje się Doskonała.',
    targets: ['weapon'],
    vtt: '+1 do Testów ataku',
  },
  {
    id: 'exoticSlot',
    name: 'Gniazdo w broni egzotycznej',
    text: 'Broń egzotyczna dostaje jedno gniazdo na Dodatek.',
    targets: ['weapon'],
    vtt: 'jedno gniazdo dodatku',
  },
  {
    id: 'exoticAmmo',
    name: 'Amunicja niestandardowa',
    text:
      'Broń egzotyczna przyjmuje jeden wybrany rodzaj amunicji niestandardowej — w typie, ' +
      'którego i tak używa.',
    targets: ['weapon'],
    vtt: 'broń egzotyczna ładuje poza zwykłą także wybraną amunicję',
  },
  {
    id: 'armorSp',
    name: '+1 OB',
    text: 'OB rzeczy, która w ogóle ma OB, rośnie o 1.',
    targets: ['armor'],
    vtt: '+1 OB pancerza (tarcza ma PW, nie OB)',
  },
  {
    id: 'vehicleMod',
    name: 'Ulepszenie pojazdu',
    text: 'Montujesz w aucie ulepszenie z progu Moto 1 (tego, które Nomada ma od poziomu 1).',
    targets: ['vehicle'],
  },
  {
    id: 'invention',
    name: 'Montaż wynalazku',
    text:
      'Wbudowujesz ulepszenie z Wynajdywania; surowce kosztują tyle, ile MG wycenił przy ' +
      'wynalazku.',
    targets: ['weapon', 'armor', 'gear', 'cyberware'],
  },
];

/** Upgrades that may be put on a row of this kind. */
export function cpredUpgradesFor(target: CpredUpgradeTarget): CpredItemUpgradeDefinition[] {
  return CPRED_ITEM_UPGRADES.filter((entry) => entry.targets.includes(target));
}

export function cpredItemUpgrade(id: string): CpredItemUpgradeDefinition | null {
  return CPRED_ITEM_UPGRADES.find((entry) => entry.id === id) ?? null;
}

/**
 * Prowizorka (s. 147): how long a field repair holds.
 *
 * Ten minutes per level of Naprawa — sixty rounds a level, which is longer than any fight this VTT has ever run. That is why it
 * carries no round timer: a countdown that can never reach zero is a countdown
 * nobody reads. The row keeps what the piece was worth before, and a button
 * puts it back — the same bargain stage 16h struck for effects outside combat.
 */
export const CPRED_FIELD_REPAIR_MINUTES_PER_LEVEL = 10;

export function cpredFieldRepairMinutes(repairLevel: number): number {
  return Math.max(0, Math.round(repairLevel)) * CPRED_FIELD_REPAIR_MINUTES_PER_LEVEL;
}
