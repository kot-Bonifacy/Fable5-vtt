import { CPRED_PRICE_SCALE_DURABLE } from '../pricing.js';
import type { CpredCharacterData } from '../sheet/data.js';
import type { CpredRegistry } from '../sheet/registry.js';
import { CPRED_ROLE_ABILITY_RANK_MAX, type CpredRoleSheet, cpredRoleAbilityRank } from './ranks.js';
import { type CpredAbilityTier, cpredAbilityTierAt } from './tiers.js';

// ───────────────────────── Moto (Nomada, s. 161–163) ─────────────────────────

export const CPRED_MOTO_ABILITY = 'Moto';

/**
 * Ranga Moto dochodzi do Testów prowadzenia wszystkiego, co jeździ, pływa
 * i lata, oraz do Testów naprawy tych samych trzech rodzajów maszyn (s. 161).
 *
 * Sześć Umiejętności i ani jednej więcej — trzy o prowadzeniu, trzy o naprawie.
 * Bliźniak `CPRED_REPAIR_SKILL_IDS` z 30b i liczony tak samo: **wprost z karty**
 * w planerze rzutu, żeby podgląd klienta i werdykt serwera nie mogły się
 * rozjechać.
 */
export const CPRED_MOTO_SKILL_IDS: readonly string[] = [
  'driving',
  'pilot-sea-vehicle',
  'pilot-air-vehicle',
  'land-vehicle-tech',
  'air-vehicle-tech',
  'sea-vehicle-tech',
];

/** Poziom Moto tej karty, albo 0 — dodatek do sześciu Testów wyżej. */
export function cpredSheetMoto(data: CpredRoleSheet, registry: CpredRegistry): number {
  return cpredRoleAbilityRank(data, registry, CPRED_MOTO_ABILITY) ?? 0;
}

/** Który pojazd Taboru stoi w zasięgu którego poziomu (tabela s. 162). */
export interface CpredFleetTier extends CpredAbilityTier {
  vehicles: string;
}

export const CPRED_MOTO_FLEET: readonly CpredFleetTier[] = [
  {
    id: 'fleet-1-4',
    min: 1,
    max: 4,
    page: 162,
    vehicles: 'Motocykl standardowy, samochód kompaktowy, skuter wodny, żyrokopter',
  },
  {
    id: 'fleet-5-6',
    min: 5,
    max: 6,
    page: 162,
    vehicles: 'Helikopter, samochód sportowy, motorówka',
  },
  { id: 'fleet-7-8', min: 7, max: 8, page: 162, vehicles: 'AV-4, łódź kabinowa, supermotocykl' },
  { id: 'fleet-9-10', min: 9, max: 10, page: 162, vehicles: 'Aerozep, AV-9, supersamochód, jacht' },
];

export function cpredFleetTierAt(rank: number): CpredFleetTier | null {
  return cpredAbilityTierAt(CPRED_MOTO_FLEET, rank);
}

/**
 * Każdy awans Moto daje do wyboru: nowy pojazd w Taborze Rodziny albo
 * ulepszenie jednego z tych, które już w nim są (s. 161) — więc wiersz jest
 * jednego z dwóch rodzajów, a wierszy jest tyle, ile awansów.
 */
export const CPRED_FLEET_KINDS = ['vehicle', 'upgrade'] as const;
export type CpredFleetKind = (typeof CPRED_FLEET_KINDS)[number];

export const CPRED_FLEET_KIND_LABELS: Record<CpredFleetKind, string> = {
  vehicle: 'Pojazd',
  upgrade: 'Ulepszenie',
};

export interface CpredFleetRow {
  id: string;
  kind: CpredFleetKind;
  name: string;
  /** Kategoria wpisu — nie wyższa niż ranga Moto (1…10). */
  level: number;
  notes: string;
  /**
   * Etap 65a: wiersz „Pojazd” wybiera pojazd z katalogu (`compendiumId`), a serwer
   * zakłada mu prawdziwy `Vehicle` i wpisuje jego id (`vehicleId`). Wiersz
   * „Ulepszenie” wskazuje pojazd Taboru (`vehicleId`) i ulepszenie z s. 163–165
   * (`upgradeId`). Bez tych pól wiersz jest tym, czym był w 30d — nazwą.
   */
  compendiumId?: string;
  vehicleId?: string;
  upgradeId?: string;
}

export const CPRED_FLEET_NAME_MAX = 80;
export const CPRED_FLEET_NOTES_MAX = 240;

export type CpredFleetProblem =
  | 'NO_ABILITY'
  | 'TOO_MANY'
  | 'LEVEL_ABOVE_RANK'
  // Etap 71c1 (G38): wybór spoza tabeli s. 162 — odmawia `character:update`.
  | 'NOT_FLEET_VEHICLE';

export const CPRED_FLEET_PROBLEMS: Record<CpredFleetProblem, string> = {
  NO_ABILITY: 'Ta postać nie ma Zdolności Specjalnej Moto.',
  TOO_MANY: 'Tabor ma tyle wpisów, ile masz poziomów Moto — każdy awans to jeden.',
  LEVEL_ABOVE_RANK: 'Ten wpis jest z kategorii wyższej niż twój poziom Moto.',
  NOT_FLEET_VEHICLE: 'Tabor Rodziny to tylko pojazdy z tabeli s. 162 (z progiem Moto).',
};

export function readCpredFleet(raw: unknown): CpredFleetRow[] {
  if (!Array.isArray(raw)) return [];
  const rows: CpredFleetRow[] = [];
  for (const entry of raw.slice(0, CPRED_ROLE_ABILITY_RANK_MAX)) {
    if (typeof entry !== 'object' || entry === null) continue;
    const row = entry as Record<string, unknown>;
    const id = typeof row.id === 'string' && row.id.length > 0 ? row.id : null;
    const name = typeof row.name === 'string' ? row.name.trim().slice(0, CPRED_FLEET_NAME_MAX) : '';
    if (!id || name.length === 0) continue;
    const kind = (CPRED_FLEET_KINDS as readonly unknown[]).includes(row.kind)
      ? (row.kind as CpredFleetKind)
      : 'vehicle';
    const level =
      typeof row.level === 'number' && Number.isFinite(row.level)
        ? Math.max(1, Math.min(CPRED_ROLE_ABILITY_RANK_MAX, Math.round(row.level)))
        : 1;
    const ref = (value: unknown): string | undefined =>
      typeof value === 'string' && value.length > 0 && value.length <= 120 ? value : undefined;
    const compendiumId = kind === 'vehicle' ? ref(row.compendiumId) : undefined;
    const vehicleId = ref(row.vehicleId);
    const upgradeId = kind === 'upgrade' ? ref(row.upgradeId) : undefined;
    rows.push({
      id,
      kind,
      name,
      level,
      notes: typeof row.notes === 'string' ? row.notes.slice(0, CPRED_FLEET_NOTES_MAX) : '',
      ...(compendiumId ? { compendiumId } : {}),
      ...(vehicleId ? { vehicleId } : {}),
      ...(upgradeId ? { upgradeId } : {}),
    });
  }
  return rows;
}

/**
 * Czy taki Tabor da się kupić awansami. Dwa warunki, oba wprost z jednego
 * zdania podręcznika: wpisów najwyżej tyle, ile poziomów, i żaden wpis nie
 * z kategorii wyższej niż poziom. Ta sama umowa, co przy Specjalizacjach z 30b —
 * niezmiennik zamiast historii awansów.
 */
export function cpredFleetProblem(
  rows: readonly CpredFleetRow[],
  rank: number | null,
): CpredFleetProblem | null {
  if (rank === null) return rows.length === 0 ? null : 'NO_ABILITY';
  if (rows.length > rank) return 'TOO_MANY';
  if (rows.some((row) => row.level > rank)) return 'LEVEL_ABOVE_RANK';
  return null;
}

/** Naprawa u Rodziny kosztuje Nomadę 500 ed (s. 162). */
export const CPRED_MOTO_REPAIR_FEE = 500;

/**
 * Na poziomie 10 każde ulepszenie Taboru kosztuje 1000 ed (s. 162).
 * Cennik domowy (etap 47a): ulepszenie to sprzęt, więc ×10; naprawa wyżej to
 * usługa i zostaje jak w podręczniku.
 */
export const CPRED_MOTO_UPGRADE_FEE = 1000 * CPRED_PRICE_SCALE_DURABLE;

/** Poziom, na którym Nomada wchodzi do władz Rodziny i bierze cały Tabor. */
export const CPRED_MOTO_ELDER_LEVEL = 10;

/**
 * Czy Tabor Rodziny mieści się w poziomie Moto na tej karcie (etap 30d).
 *
 * Bliźniak `cpredSpecialtiesProblem` i z tego samego powodu: liczba wpisów
 * zależy od rangi, a `applyCharacterPatch` rangi nie widzi — łata może ją
 * podnieść, obniżyć albo nie wspomnieć o niej wcale. Liczy się więc na
 * scalonej karcie, gdzie odpowiedź jest znana.
 */
export function cpredFleetSheetProblem(
  data: CpredRoleSheet & Pick<CpredCharacterData, 'fleet'>,
  registry: CpredRegistry,
): CpredFleetProblem | null {
  return cpredFleetProblem(data.fleet, cpredRoleAbilityRank(data, registry, CPRED_MOTO_ABILITY));
}
