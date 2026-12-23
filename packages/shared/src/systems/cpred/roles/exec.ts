import { HOUSING_DEFINITIONS, HOUSING_OPTIONS, type HousingOption } from '../economy.js';
import type { CpredRegistry } from '../sheet/registry.js';
import { type CpredRoleSheet, cpredRoleAbilityRank } from './ranks.js';

// ─────────────── Praca Zespołowa (Korpo, s. 153–157) ───────────────

/** The Korpo's ability is Praca Zespołowa (s. 36, s. 153). */
export const CPRED_TEAMWORK_ABILITY = 'Praca Zespołowa';

/**
 * Team size by rank: the first member joins at 3, one more at 5 and at 9, never
 * more than three (s. 154).
 */
export const CPRED_TEAM_SLOT_LEVELS: readonly number[] = [3, 5, 9];
export const CPRED_TEAM_MAX = CPRED_TEAM_SLOT_LEVELS.length;

/** How many employees this rank is entitled to — 0 below level 3. */
export function cpredTeamSlots(rank: number): number {
  const value = Math.max(0, Math.round(rank));
  return CPRED_TEAM_SLOT_LEVELS.filter((level) => value >= level).length;
}

/**
 * Everything else the ability pays for, level by level (s. 153).
 *
 * Prose rather than mechanics on purpose: a conapt, a Trauma Team subscription
 * and a McPosiadłość are the GM's world, not the engine's arithmetic — the one
 * thing here the VTT could compute (rent) is already the Lifestyle of 23b, and
 * a rent-free flat is something the table applies, not a discount the
 * settlement can guess at.
 */
export interface CpredTeamworkPerk {
  level: number;
  name: string;
  text: string;
}

export const CPRED_TEAMWORK_PERKS: readonly CpredTeamworkPerk[] = [
  {
    level: 1,
    name: 'Premia motywacyjna',
    text:
      'Firmowy garnitur (kurtka, tułów, nogi, stopy) — każdy pozna, dla kogo pracujesz. ' +
      'Kto próbuje go sprzedać, ściąga na siebie podejrzenia.',
  },
  {
    level: 2,
    name: 'Korporacyjny kwaterunek',
    text:
      'Mieszkasz w konapcie firmy i nie płacisz za niego ani czynszu, ani rachunków; ' +
      'za Styl życia płacisz dalej sam.',
  },
  { level: 3, name: 'Pierwszy członek zespołu', text: 'HR przydziela ci pierwszego pracownika.' },
  { level: 5, name: 'Drugi członek zespołu', text: 'Do zespołu dochodzi druga osoba.' },
  {
    level: 6,
    name: 'Korporacyjne Ubezpieczenie Zdrowotne',
    text: 'Trauma Team w wersji srebrnej, a rachunek co miesiąc reguluje firma.',
  },
  {
    level: 7,
    name: 'Dom w Bobrowisku',
    text: 'Firma przenosi cię do domu w Bobrowisku, osiedlu korporacji w jej Strefie.',
  },
  {
    level: 8,
    name: 'Platynowy Trauma Team',
    text: 'Trauma Team awansuje do wersji platynowej.',
  },
  { level: 9, name: 'Trzeci członek zespołu', text: 'Zespół osiąga maksymalny rozmiar.' },
  {
    level: 10,
    name: 'Luksus',
    text:
      'Do wyboru: McPosiadłość w Bobrowisku albo penthouse w wieżowcu Strefy ' + 'Korporacyjnej.',
  },
];

/**
 * Czy ta karta może mieszkać w `option` (etap 48a, decyzja MG z 10.10).
 * Zwykłe Zakwaterowanie — zawsze (czynsz zapłaci rozliczenie miesiąca);
 * korporacyjne — od rangi Pracy Zespołowej z `HousingDefinition.teamworkRank`,
 * liczonej z każdej Roli na karcie, jak każda Zdolność.
 */
export function cpredHousingAllowed(
  option: HousingOption,
  data: CpredRoleSheet,
  registry: CpredRegistry,
): boolean {
  const need = HOUSING_DEFINITIONS[option].teamworkRank;
  if (need === undefined) return true;
  return (cpredRoleAbilityRank(data, registry, CPRED_TEAMWORK_ABILITY) ?? 0) >= need;
}

/**
 * Kwatery, które firma daje tej karcie, a w których postać jeszcze nie mieszka
 * (decyzja MG z 16.12): tylko najwyższy próg, do którego sięga ranga — na
 * randze 10 są dwie do wyboru. Pusta lista = nie ma czego podpowiadać. Sama
 * przeprowadzka to dalej decyzja gracza, zwykłą łatą karty.
 */
export function cpredHousingOffers(
  current: HousingOption,
  data: CpredRoleSheet,
  registry: CpredRegistry,
): HousingOption[] {
  const given = HOUSING_OPTIONS.filter(
    (option) =>
      HOUSING_DEFINITIONS[option].teamworkRank !== undefined &&
      cpredHousingAllowed(option, data, registry),
  );
  const top = Math.max(...given.map((option) => HOUSING_DEFINITIONS[option].teamworkRank!));
  const offers = given.filter((option) => HOUSING_DEFINITIONS[option].teamworkRank === top);
  return offers.includes(current) ? [] : offers;
}

/** Perks this rank has already unlocked, lowest first. */
export function cpredTeamworkPerks(rank: number): CpredTeamworkPerk[] {
  const value = Math.max(0, Math.round(rank));
  return CPRED_TEAMWORK_PERKS.filter((perk) => perk.level <= value);
}
