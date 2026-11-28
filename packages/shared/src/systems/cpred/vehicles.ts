import { VEHICLE_WINDOW_SIDES, isVehicleWindowSide, type VehicleWindowSide } from '../../chase.js';
import {
  VEHICLE_BODY_SIZES,
  vehicleBodyFor,
  vehicleLayoutFor,
  type VehicleBody,
  type VehicleLayoutId,
} from '../../vehicles.js';
import type { VehicleEntry } from './compendium.js';
import type { CpredFleetRow } from './roleability.js';
import { cpredActionBlock } from './statuses.js';
import { hasRequiredCyberware } from './attachments.js';

/**
 * Pojazdy CP RED (etap 65a, s. 189–192 i ulepszenia Moto s. 163–165).
 *
 * Tu mieszkają liczby, które rdzeń trzyma w `Vehicle.system` jako JSON: PUK,
 * fotele, Ruch bitewny, rodzaj i lista ulepszeń. Katalog pojazdów z podręcznika
 * jest w kompendium (`VehicleEntry`, dane w `data/private`), a tu tylko schemat,
 * odczyt, walidacja i rachunek ulepszeń.
 *
 * **Rodzaje są drobniejsze niż w tabelach podręcznika** (lądowe / wodne /
 * powietrzne), bo tak dzielą je ulepszenia: „prócz motocykli, skuterów wodnych
 * i żyrokopterów”, „lądowe i wodne z wyjątkiem motocykli i skuterów wodnych”.
 */

export const CPRED_VEHICLE_KINDS = [
  'motorcycle',
  'car',
  'jetski',
  'boat',
  'gyro',
  'aircraft',
] as const;
export type CpredVehicleKind = (typeof CPRED_VEHICLE_KINDS)[number];

export const CPRED_VEHICLE_KIND_LABELS: Record<CpredVehicleKind, string> = {
  motorcycle: 'Motocykl',
  car: 'Samochód',
  jetski: 'Skuter wodny',
  boat: 'Łódź',
  gyro: 'Żyrokopter',
  aircraft: 'Statek powietrzny',
};

export function isCpredVehicleKind(value: unknown): value is CpredVehicleKind {
  return (CPRED_VEHICLE_KINDS as readonly unknown[]).includes(value);
}

const LAND: readonly CpredVehicleKind[] = ['motorcycle', 'car'];
const WATER: readonly CpredVehicleKind[] = ['jetski', 'boat'];
const AIR: readonly CpredVehicleKind[] = ['gyro', 'aircraft'];
/** „Motocykle, skutery wodne i żyrokoptery” — małe pojazdy z listy wyjątków s. 163–164. */
const SMALL: readonly CpredVehicleKind[] = ['motorcycle', 'jetski', 'gyro'];

export function cpredVehicleIsSmall(kind: CpredVehicleKind): boolean {
  return SMALL.includes(kind);
}

/** Umiejętność kierowcy: Prowadzenie, Żeglowanie albo Pilotaż (s. 192). */
export function cpredVehicleSkillId(kind: CpredVehicleKind): string {
  if (WATER.includes(kind)) return 'pilot-sea-vehicle';
  if (AIR.includes(kind)) return 'pilot-air-vehicle';
  return 'driving';
}

/**
 * Umiejętność, którą naprawia się i ulepsza pojazd (s. 147, etap 71c2): Naprawa
 * pojazdów lądowych, wodnych albo powietrznych — trzy z sześciu, do których
 * Nomada dodaje Moto, i trzy z listy Naprawy Technika.
 */
export function cpredVehicleTechSkillId(kind: CpredVehicleKind): string {
  if (WATER.includes(kind)) return 'sea-vehicle-tech';
  if (AIR.includes(kind)) return 'air-vehicle-tech';
  return 'land-vehicle-tech';
}

/** Bryła rdzenia dla rodzaju i liczby foteli; `van` — furgon z modelu (06.11). */
export function cpredVehicleBody(kind: CpredVehicleKind, seats: number, van = false): VehicleBody {
  return vehicleBodyFor(kind === 'motorcycle' || kind === 'jetski', seats, van);
}

// ───────────────────────── Ulepszenia (s. 163–165) ─────────────────────────

export const CPRED_VEHICLE_UPGRADE_IDS = [
  'armoredHull',
  'bulletproofGlass',
  'commCenter',
  'nitro',
  'flamethrower',
  'machineGun',
  'extraSeats',
  'security',
  'smuggling',
  'reinforced',
  'rocketPod',
  'heavyMount',
  'meleeMount',
  'hovercraft',
  'avEngines',
  'ram',
  'interfaceLink',
  'spikes',
  'quarters',
] as const;
export type CpredVehicleUpgradeId = (typeof CPRED_VEHICLE_UPGRADE_IDS)[number];

/**
 * Ile razy ulepszenie wolno zamontować. `small-once` — kilka razy, ale
 * w motocyklu, skuterze i żyrokopterze raz (Ulepszenie foteli, Skrytki).
 * `twice` — Szyby kuloodporne: drugie wybranie robi z cienkich grube.
 */
export type CpredVehicleUpgradeRepeat = 'once' | 'many' | 'small-once' | 'twice';

export interface CpredVehicleUpgradeDefinition {
  id: CpredVehicleUpgradeId;
  name: string;
  /** Własne streszczenie zasady — pełny tekst stoi w podręczniku na `page`. */
  text: string;
  page: number;
  /** „Wymagany Poziom Moto” — kategoria wpisu Taboru. */
  motoLevel: number;
  /** Czy walka pojazdów (65c–65e) liczy je sama; reszta to wiersz z opisem. */
  combat: boolean;
  repeat: CpredVehicleUpgradeRepeat;
  /** Rodzaje, w których wolno je zamontować. */
  kinds: readonly CpredVehicleKind[];
  /** „Wymaga wzmocnionej konstrukcji”. */
  requiresReinforced?: true;
}

const ALL = CPRED_VEHICLE_KINDS;
const NOT_SMALL = CPRED_VEHICLE_KINDS.filter((kind) => !SMALL.includes(kind));

export const CPRED_VEHICLE_UPGRADES: readonly CpredVehicleUpgradeDefinition[] = [
  {
    id: 'armoredHull',
    name: 'Opancerzenie kadłuba',
    text: 'Kadłub dostaje OB 13. Szyby zostają bez ochrony.',
    page: 163,
    motoLevel: 5,
    combat: true,
    repeat: 'once',
    kinds: ALL,
  },
  {
    id: 'bulletproofGlass',
    name: 'Szyby kuloodporne',
    text: 'Szyby stają się osłoną: cienkie 15 PW, po drugim wybraniu grube 30 PW. Każde okno przyjmuje obrażenia osobno. W motocyklu — tylko szyby kosza.',
    page: 163,
    motoLevel: 1,
    combat: true,
    repeat: 'twice',
    kinds: ALL,
  },
  {
    id: 'commCenter',
    name: 'Centrum komunikacji',
    text: 'Panel z Agentem i miejscem na radiokomunikatory, kodery, odbiornik lokalizatora i rejestrator.',
    page: 163,
    motoLevel: 1,
    combat: false,
    repeat: 'once',
    kinds: ALL,
  },
  {
    id: 'nitro',
    name: 'Nitro',
    text: 'Kierowca za Akcję wykonuje dodatkowy Ruch. Zbiornik raz dziennie; kolejne wybranie to kolejny zbiornik.',
    page: 163,
    motoLevel: 1,
    combat: true,
    repeat: 'many',
    kinds: ALL,
  },
  {
    id: 'flamethrower',
    name: 'Pokładowy miotacz ognia',
    text: 'Miotacz na zewnątrz pojazdu; kierowca strzela za Akcję, nie przeładuje w jeździe.',
    page: 163,
    motoLevel: 1,
    combat: true,
    repeat: 'many',
    kinds: ALL,
  },
  {
    id: 'machineGun',
    name: 'Pokładowy karabin maszynowy',
    text: 'Karabin szturmowy z przodu, 30 pocisków, wyłącznie Ogień ciągły; kierowca strzela za Akcję.',
    page: 163,
    motoLevel: 1,
    combat: true,
    repeat: 'many',
    kinds: ALL,
  },
  {
    id: 'extraSeats',
    name: 'Ulepszenie foteli',
    text: 'Dwa fotele więcej (w motocyklu — kosz, jedyne miejsce na szyby). W motocyklu, skuterze i żyrokopterze tylko raz.',
    page: 163,
    motoLevel: 1,
    combat: true,
    repeat: 'small-once',
    kinds: ALL,
  },
  {
    id: 'security',
    name: 'Systemy bezpieczeństwa',
    text: 'Zamki biometryczne (PT 17) z wstrząsem dla intruza i maskowanie stojącego pojazdu (Percepcja PT 17).',
    page: 163,
    motoLevel: 5,
    combat: false,
    repeat: 'once',
    kinds: ALL,
  },
  {
    id: 'smuggling',
    name: 'Skrytki przemytnicze',
    text: 'Dwie ukryte kabury dla kierowcy i pasażera oraz duża skrytka (znalezienie PT 17).',
    page: 163,
    motoLevel: 1,
    combat: false,
    repeat: 'small-once',
    kinds: ALL,
  },
  {
    id: 'reinforced',
    name: 'Wzmocniona konstrukcja',
    text: '+20 PUK (bez szyb) i hol do 10 ton; podstawa pod ciężkie ulepszenia.',
    page: 164,
    motoLevel: 1,
    combat: true,
    repeat: 'once',
    kinds: NOT_SMALL,
  },
  {
    id: 'rocketPod',
    name: 'Pokładowa wyrzutnia rakiet',
    text: 'Zasobnik z trzema rakietami z przodu; kierowca strzela za Akcję, nie przeładuje w jeździe.',
    page: 164,
    motoLevel: 5,
    combat: true,
    repeat: 'many',
    kinds: NOT_SMALL,
    requiresReinforced: true,
  },
  {
    id: 'heavyMount',
    name: 'Stanowisko bardzo ciężkiej broni',
    text: 'Fotel z obrotowym stanowiskiem na dwuręczną broń dystansową — strzela pasażer, przeładowuje i w jeździe.',
    page: 164,
    motoLevel: 5,
    // Bez osobnej mechaniki (decyzje-i-uproszczenia, 65d2): pasażer i bez
    // stanowiska strzela z fotela bronią dwuręczną i przeładowuje w jeździe.
    combat: false,
    repeat: 'once',
    kinds: NOT_SMALL,
    requiresReinforced: true,
  },
  {
    id: 'meleeMount',
    name: 'Pokładowa broń biała',
    text: 'Bardzo duża broń biała na zewnątrz pojazdu; kierowca atakuje za Akcję.',
    page: 164,
    motoLevel: 1,
    combat: true,
    repeat: 'many',
    kinds: [...LAND, ...WATER],
  },
  {
    id: 'hovercraft',
    name: 'Poduszkowiec',
    text: 'Śmigła w podwoziu — pojazd ślizga się po wodzie z prędkością łodzi kabinowej.',
    page: 164,
    motoLevel: 5,
    combat: false,
    repeat: 'once',
    kinds: LAND,
  },
  {
    id: 'avEngines',
    name: 'Silniki AV-4',
    text: 'Pojazd lata jak AV-4; w powietrzu prowadzi się go Pilotażem.',
    page: 164,
    motoLevel: 7,
    combat: false,
    repeat: 'once',
    kinds: LAND,
  },
  {
    id: 'ram',
    name: 'Pług bojowy',
    text: 'Taranując przodem, pojazd nie odnosi obrażeń, a jadący — Rany Krytycznej; z Nitro uderzony dostaje +2k6.',
    page: 164,
    motoLevel: 1,
    combat: true,
    repeat: 'once',
    kinds: ['car', 'boat'],
  },
  {
    id: 'interfaceLink',
    name: 'Ulepszone zespolenie ze złączem interfejsu',
    text: 'Kierowca ze złączem i REF 8+ unika ataków za siebie, pasażera i motocykl.',
    page: 165,
    motoLevel: 5,
    combat: true,
    repeat: 'once',
    kinds: ['motorcycle'],
  },
  {
    id: 'spikes',
    name: 'Wyrzutnia kolczatki drogowej',
    text: 'Kierowca za Akcję zrzuca kolczatkę: jadący z tyłu rzuca Prowadzenie PT 17 albo 4k6 w słaby punkt.',
    page: 165,
    motoLevel: 1,
    combat: true,
    repeat: 'many',
    kinds: ['car'],
  },
  {
    id: 'quarters',
    name: 'Zakwaterowanie',
    text: 'Łóżko, toaleta, prysznic i kuchnia (kombiwóz); w łodzi i aerozepie dodatkowe pomieszczenie. Kompakt i sportowy — po wzmocnionej konstrukcji.',
    page: 165,
    motoLevel: 1,
    combat: false,
    repeat: 'many',
    kinds: ['car', 'boat', 'aircraft'],
  },
];

const UPGRADE_BY_ID = new Map(CPRED_VEHICLE_UPGRADES.map((entry) => [entry.id, entry] as const));

export function cpredVehicleUpgrade(id: string): CpredVehicleUpgradeDefinition | null {
  return UPGRADE_BY_ID.get(id as CpredVehicleUpgradeId) ?? null;
}

/** Ulepszenia, które w ogóle pasują do pojazdu tego rodzaju (lista do wyboru). */
export function cpredVehicleUpgradesFor(kind: CpredVehicleKind): CpredVehicleUpgradeDefinition[] {
  return CPRED_VEHICLE_UPGRADES.filter((entry) => entry.kinds.includes(kind));
}

// ───────────────────────── Stan pojazdu (`Vehicle.system`) ─────────────────────────

export interface CpredVehicleUpgradeRow {
  id: string;
  upgradeId: CpredVehicleUpgradeId;
  /** Wiersz Taboru Rodziny, z którego to ulepszenie przyszło — zmienia go karta, nie MG. */
  fleetRowId?: string;
  /**
   * Etap 71c2 (TEC-18): ulepszenie zamontował Technik Specjalizacją Ulepszanie.
   * „Za pomocą tej specjalizacji dany przedmiot można ulepszyć tylko raz”
   * (s. 148) — drugi montaż Technikiem w tym aucie odmawia (`TECH_UPGRADE_USED`).
   */
  techUpgrade?: true;
  notes: string;
}

export const CPRED_VEHICLE_SCHEMA_VERSION = 1;
export const CPRED_VEHICLE_HP_MAX = 2000;
export const CPRED_VEHICLE_SEATS_MAX = 40;
export const CPRED_VEHICLE_MOVE_MAX = 100;
export const CPRED_VEHICLE_UPGRADES_MAX = 40;
export const CPRED_VEHICLE_NOTES_MAX = 400;

export interface CpredVehicleStats {
  schemaVersion: number;
  kind: CpredVehicleKind;
  /** Wpis katalogu, z którego powstał; `null` — pojazd spoza katalogu. */
  catalogId: string | null;
  /** PUK bazowe (bez Wzmocnionej konstrukcji) i bieżące. */
  hpMax: number;
  hp: number;
  /** Fotele bazowe (bez Ulepszenia foteli). */
  seats: number;
  /**
   * Furgon z wyglądu (model MG z `van`, 06.11): bryła 3×7 i rzędy furgonu
   * także przy sześciu fotelach. Bez tego bryła idzie za liczbą foteli.
   */
  van: boolean;
  /** Szybkość bitewna — Cecha Ruch pojazdu. */
  move: number;
  upgrades: CpredVehicleUpgradeRow[];
  /** Wiersz Taboru Rodziny, którym ten pojazd jest; `null` — pojazd spoza Taboru. */
  fleetRowId: string | null;
  /**
   * Etap 71c1 (NOM-11): auto dokupione do Taboru przez Głowę Rodziny (Moto 10)
   * — w Taborze bez wiersza awansu. Rodzina je naprawia i ulepsza jak resztę.
   */
  fleetJoined?: true;
  /**
   * Etap 71c1 (NOM-08): Nomada używa jednego auta Taboru naraz. Od tej minuty
   * zegara świata auto jest „w użyciu”; minuta w przyszłości znaczy „przyjedzie
   * rano” po wymianie. `inUseUntil` — do kiedy stare auto zostaje przy Nomadzie,
   * zanim przyjedzie wymiana.
   */
  inUseFrom?: number;
  inUseUntil?: number;
  /** Etap 71c1 (NOM-09): do tej minuty zegara auto stoi u Rodziny w naprawie. */
  familyRepairUntil?: number;
  notes: string;
  /**
   * Bieżące PW szyb kuloodpornych na każdej burcie (65d) — tylko te, które
   * oberwały; brak burty znaczy pełne PW (`cpredVehicleWindows`).
   */
  windows: Partial<Record<VehicleWindowSide, number>>;
  /**
   * Naboje w magazynkach broni pokładowych (65d2) — po id wiersza ulepszenia;
   * brak wpisu znaczy pełny magazynek (`cpredMountWeaponRows`).
   */
  mountAmmo: Record<string, number>;
  /**
   * Przestrzelone koła (zasada domowa 24.11, zlecenie MG) — każde zabiera
   * autu 50 mil/h z prędkości maksymalnej (`cpredVehicleTopSpeed`); 0…liczba
   * kół (`cpredVehicleWheels`). Zwykła naprawa wymienia opony.
   */
  wheelsShot: number;
  /**
   * Ile z przestrzelonych kół kierowca utrzymał Testem (zasada domowa 27.11):
   * takie koło zabiera tylko 25 mil/h z prędkości maksymalnej. 0…`wheelsShot`.
   */
  wheelsHeld: number;
}

/** Gdy katalogu nie ma (próbka, plik bez wpisu): kompakt z tabeli s. 190. */
export const CPRED_VEHICLE_FALLBACK = { kind: 'car', hpMax: 50, seats: 4, move: 20 } as const;

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, Math.round(raw)));
}

function readUpgradeRows(raw: unknown): CpredVehicleUpgradeRow[] {
  if (!Array.isArray(raw)) return [];
  const rows: CpredVehicleUpgradeRow[] = [];
  const seen = new Set<string>();
  for (const entry of raw.slice(0, CPRED_VEHICLE_UPGRADES_MAX)) {
    if (typeof entry !== 'object' || entry === null) continue;
    const row = entry as Record<string, unknown>;
    const id = typeof row.id === 'string' && row.id.length > 0 ? row.id.slice(0, 40) : null;
    const upgrade = typeof row.upgradeId === 'string' ? cpredVehicleUpgrade(row.upgradeId) : null;
    if (!id || !upgrade || seen.has(id)) continue;
    seen.add(id);
    rows.push({
      id,
      upgradeId: upgrade.id,
      ...(typeof row.fleetRowId === 'string' && row.fleetRowId.length > 0
        ? { fleetRowId: row.fleetRowId }
        : {}),
      ...(row.techUpgrade === true ? { techUpgrade: true as const } : {}),
      notes: typeof row.notes === 'string' ? row.notes.slice(0, CPRED_VEHICLE_NOTES_MAX) : '',
    });
  }
  return rows;
}

/** Odczyt `Vehicle.system` — wszystko, czego brak albo co jest zepsute, dostaje wartość domyślną. */
export function readCpredVehicle(raw: unknown): CpredVehicleStats {
  const input =
    typeof raw === 'string'
      ? safeParse(raw)
      : typeof raw === 'object' && raw !== null
        ? (raw as Record<string, unknown>)
        : {};
  const kind = isCpredVehicleKind(input.kind) ? input.kind : CPRED_VEHICLE_FALLBACK.kind;
  const hpMax = clampInt(input.hpMax, 1, CPRED_VEHICLE_HP_MAX, CPRED_VEHICLE_FALLBACK.hpMax);
  const stats: CpredVehicleStats = {
    schemaVersion: CPRED_VEHICLE_SCHEMA_VERSION,
    kind,
    catalogId: typeof input.catalogId === 'string' && input.catalogId ? input.catalogId : null,
    hpMax,
    hp: 0,
    seats: clampInt(input.seats, 1, CPRED_VEHICLE_SEATS_MAX, CPRED_VEHICLE_FALLBACK.seats),
    van: input.van === true,
    move: clampInt(input.move, 0, CPRED_VEHICLE_MOVE_MAX, CPRED_VEHICLE_FALLBACK.move),
    upgrades: readUpgradeRows(input.upgrades),
    fleetRowId: typeof input.fleetRowId === 'string' && input.fleetRowId ? input.fleetRowId : null,
    ...(input.fleetJoined === true ? { fleetJoined: true as const } : {}),
    ...gameMinute('inUseFrom', input.inUseFrom),
    ...gameMinute('inUseUntil', input.inUseUntil),
    ...gameMinute('familyRepairUntil', input.familyRepairUntil),
    notes: typeof input.notes === 'string' ? input.notes.slice(0, CPRED_VEHICLE_NOTES_MAX) : '',
    windows: {},
    mountAmmo: {},
    wheelsShot: clampInt(input.wheelsShot, 0, cpredVehicleWheels(kind), 0),
    wheelsHeld: 0,
  };
  stats.wheelsHeld = clampInt(input.wheelsHeld, 0, stats.wheelsShot, 0);
  // Bieżące PUK liczy się od sufitu z ulepszeniami — Wzmocniona konstrukcja to +20.
  const derived = cpredVehicleDerived(stats);
  stats.hp = clampInt(input.hp, 0, derived.hpMax, derived.hpMax);
  stats.windows = readWindows(input.windows, derived.windowHp);
  stats.mountAmmo = readMountAmmo(input.mountAmmo, stats.upgrades);
  return stats;
}

/** Minuta zegara świata z zapisu albo nic (etap 71c1). */
function gameMinute<K extends string>(key: K, raw: unknown): Partial<Record<K, number>> {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0
    ? ({ [key]: raw } as Partial<Record<K, number>>)
    : {};
}

function readMountAmmo(
  raw: unknown,
  upgrades: readonly CpredVehicleUpgradeRow[],
): Record<string, number> {
  if (typeof raw !== 'object' || raw === null) return {};
  const rows = new Set(upgrades.map((row) => row.id));
  const ammo: Record<string, number> = {};
  for (const [rowId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!rows.has(rowId) || typeof value !== 'number' || !Number.isFinite(value)) continue;
    ammo[rowId] = Math.max(0, Math.min(1000, Math.round(value)));
  }
  return ammo;
}

function readWindows(raw: unknown, max: number): Partial<Record<VehicleWindowSide, number>> {
  if (max <= 0 || typeof raw !== 'object' || raw === null) return {};
  const windows: Partial<Record<VehicleWindowSide, number>> = {};
  for (const [side, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!isVehicleWindowSide(side)) continue;
    const hp = clampInt(value, 0, max, max);
    if (hp < max) windows[side] = hp;
  }
  return windows;
}

function safeParse(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Liczby, z którymi pojazd wjeżdża do walki — baza plus ulepszenia. */
export interface CpredVehicleDerived {
  hpMax: number;
  seats: number;
  /** OB kadłuba: 13 z Opancerzenia, inaczej 0 (s. 163). */
  hullSp: number;
  /** PW każdego okna: 0 (szyby nie są osłoną), 15 cienkie, 30 grube. */
  windowHp: number;
  nitroTanks: number;
  /** Ile sztuk każdego ulepszenia stoi w pojeździe. */
  counts: Partial<Record<CpredVehicleUpgradeId, number>>;
}

export const CPRED_VEHICLE_REINFORCED_HP = 20;
export const CPRED_VEHICLE_EXTRA_SEATS = 2;
export const CPRED_VEHICLE_ARMORED_HULL_SP = 13;
export const CPRED_VEHICLE_WINDOW_HP = [0, 15, 30] as const;

export function cpredVehicleUpgradeCounts(
  upgrades: readonly Pick<CpredVehicleUpgradeRow, 'upgradeId'>[],
): Partial<Record<CpredVehicleUpgradeId, number>> {
  const counts: Partial<Record<CpredVehicleUpgradeId, number>> = {};
  for (const row of upgrades) counts[row.upgradeId] = (counts[row.upgradeId] ?? 0) + 1;
  return counts;
}

export function cpredVehicleDerived(
  stats: Pick<CpredVehicleStats, 'hpMax' | 'seats' | 'upgrades'>,
): CpredVehicleDerived {
  const counts = cpredVehicleUpgradeCounts(stats.upgrades);
  const glass = Math.min(2, counts.bulletproofGlass ?? 0);
  return {
    hpMax: stats.hpMax + (counts.reinforced ? CPRED_VEHICLE_REINFORCED_HP : 0),
    seats: stats.seats + CPRED_VEHICLE_EXTRA_SEATS * (counts.extraSeats ?? 0),
    hullSp: counts.armoredHull ? CPRED_VEHICLE_ARMORED_HULL_SP : 0,
    windowHp: CPRED_VEHICLE_WINDOW_HP[glass] ?? 0,
    nitroTanks: counts.nitro ?? 0,
    counts,
  };
}

/** Układ foteli na mapie dla tego pojazdu — z foteli po ulepszeniach. */
export function cpredVehicleLayout(stats: CpredVehicleStats): VehicleLayoutId {
  const seats = cpredVehicleDerived(stats).seats;
  return vehicleLayoutFor(cpredVehicleBody(stats.kind, seats, stats.van), seats);
}

/** Rozmiar bryły w kratkach dla tego pojazdu. */
export function cpredVehicleSize(stats: CpredVehicleStats): { widthSq: number; lengthSq: number } {
  const seats = cpredVehicleDerived(stats).seats;
  return { ...VEHICLE_BODY_SIZES[cpredVehicleBody(stats.kind, seats, stats.van)] };
}

export type CpredVehicleUpgradeProblem =
  'UPGRADE_NOT_FOR_KIND' | 'UPGRADE_ONCE' | 'UPGRADE_NEEDS_REINFORCED' | 'UPGRADE_NEEDS_SIDECAR';

export const CPRED_VEHICLE_UPGRADE_PROBLEMS: Record<CpredVehicleUpgradeProblem, string> = {
  UPGRADE_NOT_FOR_KIND: 'Tego ulepszenia nie montuje się w pojeździe tego rodzaju.',
  UPGRADE_ONCE: 'To ulepszenie stoi już w tym pojeździe tyle razy, ile wolno.',
  UPGRADE_NEEDS_REINFORCED: 'To ulepszenie wymaga Wzmocnionej konstrukcji.',
  UPGRADE_NEEDS_SIDECAR:
    'Motocykl nie ma szyb — szyby kuloodporne zakłada się dopiero na kosz (Ulepszenie foteli).',
};

/**
 * Szyby w motocyklu (decyzja MG z 28.11.2026): motocykl nie ma kabiny, więc
 * Szyby kuloodporne wolno w nim zamontować dopiero z koszem (Ulepszenie foteli,
 * s. 163: „kosz motocyklowy, który może być w pełni zabezpieczony tym samym
 * rodzajem szyb co reszta pojazdu”), i osłaniają tylko siedzących w koszu.
 */
function needsSidecar(kind: CpredVehicleKind, upgradeId: CpredVehicleUpgradeId): boolean {
  return kind === 'motorcycle' && upgradeId === 'bulletproofGlass';
}

/**
 * Ulepszenia, od których zależą inne — idą na początek listy, bo kolejność
 * wierszy przy stole nic nie znaczy: Wzmocniona konstrukcja (ciężkie
 * ulepszenia) i Ulepszenie foteli (szyby w motocyklu).
 */
function basesFirst<T extends Pick<CpredVehicleUpgradeRow, 'upgradeId'>>(
  upgrades: readonly T[],
): T[] {
  const base = (row: T) => row.upgradeId === 'reinforced' || row.upgradeId === 'extraSeats';
  return [...upgrades.filter(base), ...upgrades.filter((row) => !base(row))];
}

/**
 * Czy fotel `seat` motocykla to fotel kosza: kosz dokłada fotele za fotelami
 * z modelu (`stats.seats` — kierowca i tandem), więc numery od `stats.seats`
 * w górę siedzą w koszu. Poza motocyklem — `false`.
 */
export function cpredVehicleSeatInSidecar(
  stats: Pick<CpredVehicleStats, 'kind' | 'seats'>,
  seat: number,
): boolean {
  return stats.kind === 'motorcycle' && seat >= stats.seats;
}

/**
 * Czy szyby pojazdu osłaniają fotel `seat` (s. 191 i 163): w aucie każdy,
 * w motocyklu tylko kosz — kierowca i pasażer na tandemie jadą bez osłony
 * (decyzja MG z 28.11.2026).
 */
export function cpredVehicleSeatBehindGlass(
  stats: Pick<CpredVehicleStats, 'kind' | 'seats'>,
  seat: number,
): boolean {
  return stats.kind !== 'motorcycle' || cpredVehicleSeatInSidecar(stats, seat);
}

/**
 * Dopisek o osłonie jadących przy ulepszeniu w pojeździe tego rodzaju —
 * warsztat, okno pojazdu MG (decyzja MG z 28.11.2026). `null` — nic do dodania.
 */
export function cpredVehicleUpgradeKindNote(
  kind: CpredVehicleKind,
  upgradeId: string,
): string | null {
  if (kind !== 'motorcycle') return null;
  if (upgradeId === 'armoredHull') {
    return 'W motocyklu OB 13 chroni tylko maszynę — jadący zostają bez osłony.';
  }
  if (upgradeId === 'bulletproofGlass') {
    return 'Kierowca i pasażer na tandemie jadą bez osłony.';
  }
  return null;
}

function repeatLimit(definition: CpredVehicleUpgradeDefinition, kind: CpredVehicleKind): number {
  switch (definition.repeat) {
    case 'once':
      return 1;
    case 'twice':
      return 2;
    case 'small-once':
      return cpredVehicleIsSmall(kind) ? 1 : Infinity;
    default:
      return Infinity;
  }
}

/**
 * Czy da się dołożyć to ulepszenie do pojazdu, który już ma `upgrades`.
 * „O ile nie napisano inaczej, dane ulepszenie można zamontować w pojeździe
 * tylko raz” (s. 163) — dlatego `once` jest domyślne, a wyjątki są nazwane.
 */
export function cpredVehicleUpgradeProblem(
  kind: CpredVehicleKind,
  upgrades: readonly Pick<CpredVehicleUpgradeRow, 'upgradeId'>[],
  upgradeId: CpredVehicleUpgradeId,
): CpredVehicleUpgradeProblem | null {
  const definition = UPGRADE_BY_ID.get(upgradeId);
  if (!definition || !definition.kinds.includes(kind)) return 'UPGRADE_NOT_FOR_KIND';
  const counts = cpredVehicleUpgradeCounts(upgrades);
  if ((counts[upgradeId] ?? 0) >= repeatLimit(definition, kind)) return 'UPGRADE_ONCE';
  if (definition.requiresReinforced && !counts.reinforced) return 'UPGRADE_NEEDS_REINFORCED';
  if (needsSidecar(kind, upgradeId) && !counts.extraSeats) return 'UPGRADE_NEEDS_SIDECAR';
  return null;
}

/** Cała lista po kolei: każdy wiersz sprawdzany względem wierszy przed nim. */
export function cpredVehicleUpgradesProblem(
  kind: CpredVehicleKind,
  upgrades: readonly Pick<CpredVehicleUpgradeRow, 'upgradeId'>[],
): CpredVehicleUpgradeProblem | null {
  // Wzmocniona konstrukcja i kosz liczą się dla całej listy — kolejność
  // wierszy nie ma znaczenia przy stole, więc nie może go mieć tutaj.
  const placed: Pick<CpredVehicleUpgradeRow, 'upgradeId'>[] = [];
  for (const row of basesFirst(upgrades)) {
    const problem = cpredVehicleUpgradeProblem(kind, placed, row.upgradeId);
    if (problem) return problem;
    placed.push(row);
  }
  return null;
}

/**
 * Bieżące PUK po zmianie listy ulepszeń: Wzmocniona konstrukcja dokłada 20
 * także do bieżących PUK, a zdjęta je zabiera (decyzja MG z 03.11) — inaczej
 * auto na pełnych PUK po montażu wyglądało na rozbite. Wrak zostaje wrakiem,
 * a demontaż nie robi z całego auta wraku (najniżej 1). Sufit przycina
 * `readCpredVehicle`.
 */
export function cpredVehicleHpAfterUpgrades(
  hp: number,
  before: readonly Pick<CpredVehicleUpgradeRow, 'upgradeId'>[],
  after: readonly Pick<CpredVehicleUpgradeRow, 'upgradeId'>[],
): number {
  const reinforced = (rows: readonly Pick<CpredVehicleUpgradeRow, 'upgradeId'>[]) =>
    rows.some((row) => row.upgradeId === 'reinforced') ? CPRED_VEHICLE_REINFORCED_HP : 0;
  const shift = reinforced(after) - reinforced(before);
  if (shift === 0 || hp <= 0) return hp;
  return Math.max(1, hp + shift);
}

/** Nowy pojazd z wpisu katalogu: pełne PUK, bez ulepszeń. */
export function cpredVehicleFromCatalog(
  entry: Pick<VehicleEntry, 'id' | 'vehicleKind' | 'hp' | 'seats' | 'move' | 'van'> | null,
): CpredVehicleStats {
  const base = entry
    ? {
        kind: entry.vehicleKind,
        hpMax: entry.hp,
        seats: entry.seats,
        move: entry.move,
        van: entry.van === true,
      }
    : CPRED_VEHICLE_FALLBACK;
  return readCpredVehicle({ ...base, catalogId: entry?.id ?? null, hp: base.hpMax });
}

/**
 * Pojazd przestawiony na inny wpis katalogu (zlecenie MG z 10.11: „grafika =
 * model” — MG wybiera na karcie grafikę modelu i auto staje się tym modelem).
 * Rodzaj, PUK, fotele, Ruch i furgon idą z wpisu; ulepszenia zostają, o ile
 * nowy rodzaj je przyjmuje (`dropped` — te, które wypadły, np. Wzmocniona
 * konstrukcja w motocyklu). **Odniesione uszkodzenia zostają**: auto bez 10 PUK
 * jest bez 10 PUK także po zmianie, a wrak zostaje wrakiem. Szyby
 * i magazynki broni pokładowych przycina `readCpredVehicle`.
 */
export function cpredVehicleToModel(
  current: CpredVehicleStats,
  entry: Pick<VehicleEntry, 'id' | 'vehicleKind' | 'hp' | 'seats' | 'move' | 'van'>,
): { stats: CpredVehicleStats; dropped: CpredVehicleUpgradeId[] } {
  const kind = entry.vehicleKind;
  // Wzmocniona konstrukcja i kosz najpierw — od nich zależą ciężkie ulepszenia
  // i szyby motocykla, a kolejność wierszy przy stole nic nie znaczy.
  const ordered = basesFirst(current.upgrades);
  const kept: CpredVehicleUpgradeRow[] = [];
  const dropped: CpredVehicleUpgradeId[] = [];
  for (const row of ordered) {
    if (cpredVehicleUpgradeProblem(kind, kept, row.upgradeId)) dropped.push(row.upgradeId);
    else kept.push(row);
  }
  const upgrades = current.upgrades.filter((row) => kept.includes(row));
  const damage = Math.max(0, cpredVehicleDerived(current).hpMax - current.hp);
  const hpMax = cpredVehicleDerived({ hpMax: entry.hp, seats: entry.seats, upgrades }).hpMax;
  const stats = readCpredVehicle({
    ...current,
    kind,
    catalogId: entry.id,
    hpMax: entry.hp,
    seats: entry.seats,
    move: entry.move,
    van: entry.van === true,
    upgrades,
    hp: current.hp <= 0 ? 0 : Math.max(1, hpMax - damage),
  });
  return { stats, dropped };
}

/** Model z wyglądem o tej grafice (`VehicleEntry.art`); brak — grafika nie jest modelem. */
export function cpredVehicleModelByArt<T extends { category: string; art?: string }>(
  entries: Iterable<T>,
  url: string | null,
): (T & VehicleEntry) | null {
  if (!url) return null;
  for (const entry of entries) {
    if (entry.category === 'vehicle' && entry.art === url) return entry as T & VehicleEntry;
  }
  return null;
}

/**
 * Łata MG na liczby pojazdu (`vehicle:update`). Zwraca pełny nowy stan albo
 * kod odmowy — ulepszenia sprawdza ta sama funkcja, co Tabor Rodziny.
 * Wiersze ulepszeń z Taboru (`fleetRowId`) zostają takie, jakie są: zmienia je
 * karta Nomady, nie okno pojazdu.
 */
export function cpredVehiclePatch(
  current: CpredVehicleStats,
  raw: unknown,
): { ok: true; stats: CpredVehicleStats } | { ok: false; code: string } {
  if (typeof raw !== 'object' || raw === null) return { ok: false, code: 'BAD_REQUEST' };
  const patch = raw as Record<string, unknown>;
  if ('kind' in patch && !isCpredVehicleKind(patch.kind)) return { ok: false, code: 'BAD_REQUEST' };
  for (const field of ['hp', 'hpMax', 'seats', 'move'] as const) {
    if (field in patch && (typeof patch[field] !== 'number' || !Number.isFinite(patch[field]))) {
      return { ok: false, code: 'BAD_REQUEST' };
    }
  }
  if ('upgrades' in patch && !Array.isArray(patch.upgrades)) {
    return { ok: false, code: 'BAD_REQUEST' };
  }
  const fromFleet = current.upgrades.filter((row) => row.fleetRowId);
  const own =
    'upgrades' in patch
      ? readUpgradeRows(patch.upgrades).filter((row) => !row.fleetRowId)
      : current.upgrades.filter((row) => !row.fleetRowId);
  const upgrades = [...fromFleet, ...own];
  // PUK podane w łacie to decyzja MG (okno pojazdu przesuwa je samo przy
  // montażu); bez nich bieżące PUK idą za Wzmocnioną konstrukcją.
  const hp =
    'hp' in patch ? patch.hp : cpredVehicleHpAfterUpgrades(current.hp, current.upgrades, upgrades);
  const next = readCpredVehicle({
    ...current,
    ...('kind' in patch ? { kind: patch.kind } : {}),
    ...('hpMax' in patch ? { hpMax: patch.hpMax } : {}),
    hp,
    ...('seats' in patch ? { seats: patch.seats } : {}),
    ...('move' in patch ? { move: patch.move } : {}),
    ...('notes' in patch && typeof patch.notes === 'string' ? { notes: patch.notes } : {}),
    // Szyby (65d): MG wstawia nowe łatą `windows: {}` albo ustawia PW burty.
    ...('windows' in patch && typeof patch.windows === 'object' && patch.windows !== null
      ? { windows: patch.windows }
      : {}),
    // Koła (24.11): MG wymienia opony łatą `wheelsShot: 0` (utrzymane koła idą
    // za nimi — `wheelsHeld` nie przekracza `wheelsShot`).
    ...('wheelsShot' in patch && typeof patch.wheelsShot === 'number'
      ? { wheelsShot: patch.wheelsShot }
      : {}),
    upgrades,
  });
  const problem = cpredVehicleUpgradesProblem(next.kind, next.upgrades);
  if (problem) return { ok: false, code: problem };
  return { ok: true, stats: next };
}

// ───────────────────────── Tabor Rodziny ↔ pojazdy ─────────────────────────

/** Tylko to, czego potrzebuje dopasowanie — wpis katalogu albo jego zastępstwo w teście. */
type CatalogVehicle = Pick<VehicleEntry, 'id' | 'name' | 'vehicleKind' | 'motoLevel'>;

function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/ł/g, 'l')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Słowa, po których da się zgadnąć rodzaj, gdy nazwa wiersza nie jest nazwą z katalogu. */
const KIND_HINTS: readonly [RegExp, CpredVehicleKind][] = [
  [/skuter/, 'jetski'],
  [/zyrokopter/, 'gyro'],
  [/(motocykl|motor\b|scigacz)/, 'motorcycle'],
  [/(lodz|jacht|motorowk)/, 'boat'],
  [/(helikopter|aerozep|av-?\d|aerodyn|samolot)/, 'aircraft'],
];

export const CPRED_FLEET_COMPACT_ID = 'vehicle.samochod-kompaktowy';

/**
 * Pojazd dla starego wiersza „Pojazd” Taboru (sprzed 65a: sama nazwa i kategoria).
 * Najpierw nazwa z katalogu zawarta w nazwie wiersza (najdłuższa wygrywa —
 * „Supermotocykl” to nie „Motocykl”), potem rodzaj zgadnięty po słowie i pierwszy
 * pojazd tego rodzaju z kategorii wiersza, na końcu kompakt. `guessed` mówi, czy
 * MG powinien rzucić okiem.
 */
export function cpredGuessFleetVehicle<T extends CatalogVehicle>(
  rowName: string,
  rowLevel: number,
  catalog: readonly T[],
): { entry: T | null; kind: CpredVehicleKind; guessed: boolean } {
  const name = fold(rowName);
  const byName = catalog
    .filter((entry) => name.includes(fold(entry.name)))
    .sort((a, b) => b.name.length - a.name.length)[0];
  if (byName) return { entry: byName, kind: byName.vehicleKind, guessed: false };
  const hinted = KIND_HINTS.find(([pattern]) => pattern.test(name))?.[1];
  if (hinted) {
    const sameKind = catalog
      .filter((entry) => entry.vehicleKind === hinted && (entry.motoLevel ?? 1) <= rowLevel)
      .sort((a, b) => (b.motoLevel ?? 1) - (a.motoLevel ?? 1))[0];
    return { entry: sameKind ?? null, kind: hinted, guessed: true };
  }
  const compact = catalog.find((entry) => entry.id === CPRED_FLEET_COMPACT_ID) ?? null;
  return { entry: compact, kind: compact?.vehicleKind ?? 'car', guessed: true };
}

/**
 * Kategoria wiersza Taboru z tego, co wybrano: pojazd z katalogu stoi
 * w kategorii swojego progu (s. 162), ulepszenie — w swoim „Wymaganym Poziomie
 * Moto”. Wiersz dostaje wyższą z dwóch, więc istniejąca kontrola
 * `LEVEL_ABOVE_RANK` odmawia supersamochodu Nomadzie z Moto 4.
 */
export function cpredFleetRowLevel(
  row: CpredFleetRow,
  lookup: (compendiumId: string) => Pick<VehicleEntry, 'motoLevel'> | null,
): number {
  if (row.kind === 'vehicle' && row.compendiumId) {
    return Math.max(row.level, lookup(row.compendiumId)?.motoLevel ?? 1);
  }
  if (row.kind === 'upgrade' && row.upgradeId) {
    return Math.max(row.level, cpredVehicleUpgrade(row.upgradeId)?.motoLevel ?? 1);
  }
  return row.level;
}

// ───────────────────────── Pościg (etap 65c, s. 191–192) ─────────────────────────

/** PT Testu zwykłej jazdy (s. 192). */
export const CPRED_DRIVING_TEST_DV = 10;
/** „…jeśli suma REF i odpowiedniej Umiejętności prowadzenia jest większa od 9” (s. 192). */
export const CPRED_DRIVING_TEST_THRESHOLD = 9;
/** Wszczep, który zwalnia rękę z kierownicy (s. 191). */
export const CPRED_INTERFACE_PLUGS_NAME = 'Złącza interfejsu';

/**
 * Najmniejsza prędkość toczącego się auta bez kierowcy — poniżej staje
 * (decyzja MG z 05.11.2026): mniej niż kratka na rundę to już postój.
 */
export const CPRED_COAST_MIN_SPEED = 4;

/**
 * Prędkość auta bez kierowcy w następnej rundzie (decyzja MG z 05.11.2026:
 * „gdy z jadącego auta kierowca znika, staje się nieprzytomny albo martwy,
 * auto powoli zwalnia”): co rundę połowa, a poniżej `CPRED_COAST_MIN_SPEED`
 * — postój. Ruch 20 toczy się 10 → 5 → 0, Ruch 40 — 20 → 10 → 5 → 0.
 */
export function cpredCoastSpeed(speed: number): number {
  const next = Math.floor(Math.max(0, speed) / 2);
  return next < CPRED_COAST_MIN_SPEED ? 0 : next;
}

/**
 * Czy kierowca z tymi stanami panuje nad autem: Nieprzytomny, Martwy
 * i Śmiertelnie Ranny nie prowadzą (65c) — auto jedzie bez kontroli, dopóki
 * ktoś się nie przesiądzie.
 */
export function cpredDriverIncapable(statuses: readonly string[]): boolean {
  return statuses.includes('mortally-wounded') || cpredActionBlock(statuses) !== null;
}

// ───────────────────────── Walka pojazdów (etap 65d1, s. 191) ─────────────────────────

/** „Atak … wykonuje się go z modyfikatorem −8” — Celowanie w słaby punkt (s. 191). */
export const CPRED_VEHICLE_WEAK_SPOT_PENALTY = -8;
/** „…obrażenia, które przejdą przez OB pancerza, mnoży się ×2” (s. 191). */
export const CPRED_VEHICLE_WEAK_SPOT_MULTIPLIER = 2;
/** „…jeśli pojazd porusza się, trafienie atakiem bronią białą w słaby punkt ma PT 13” (s. 191). */
export const CPRED_VEHICLE_MOVING_MELEE_DV = 13;
export const CPRED_VEHICLE_WEAK_SPOT_LABEL = 'Słaby punkt pojazdu';
/** Ulepszone zespolenie: kierowca z REF 8+ unika za siebie, pasażera i motocykl (s. 165). */
export const CPRED_INTERFACE_LINK_MIN_REF = 8;

// ───────────────────────── Koła (zasada domowa 24.11) ─────────────────────────

/**
 * Celowanie w koło — zasada domowa (zlecenie MG 24.11): pojedynczy strzał albo
 * cios bronią białą w auto z karą jak każde Celowanie (s. 170). Trafienie
 * przestrzeliwuje jedno koło bez względu na OB kadłuba, a kierowca rzuca
 * Prowadzenie PT 15 (27.11, po przeglądzie balansu): porażka — auto od razu
 * zwalnia o 50 mil/h i na stałe traci 50 mil/h z prędkości maksymalnej;
 * sukces — tylko 25 mil/h z prędkości maksymalnej. Kadłub nie traci PUK.
 */
export const CPRED_VEHICLE_WHEEL_PENALTY = -8;
export const CPRED_VEHICLE_WHEEL_LABEL = 'Celowanie w koło';
/** Ile punktów Ruchu (×5 mil/h) zabiera przestrzelone koło: 10 = 50 mil/h. */
export const CPRED_VEHICLE_WHEEL_SPEED_LOSS = 10;
/** Test kierowcy po trafieniu w koło (27.11): Prowadzenie / Pilotaż przeciw PT 15. */
export const CPRED_VEHICLE_WHEEL_HOLD_DV = 15;
/** Koło utrzymane Testem zabiera 5 punktów Ruchu (25 mil/h) z maksimum, nie z prędkości. */
export const CPRED_VEHICLE_WHEEL_HELD_SPEED_LOSS = 5;

/** Ile kół ma pojazd danego rodzaju; 0 — nie ma w co celować (łódź, żyrokopter…). */
export function cpredVehicleWheels(kind: CpredVehicleKind): number {
  if (kind === 'car') return 4;
  if (kind === 'motorcycle') return 2;
  return 0;
}

/** Koła, które jeszcze można przestrzelić. */
export function cpredVehicleWheelsLeft(
  stats: Pick<CpredVehicleStats, 'kind' | 'wheelsShot'>,
): number {
  return Math.max(0, cpredVehicleWheels(stats.kind) - stats.wheelsShot);
}

/**
 * Prędkość maksymalna auta w punktach Ruchu: Ruch pojazdu minus 10 za każde
 * przestrzelone koło i 5 za każde utrzymane Testem kierowcy, najniżej 0. Każdy
 * sufit prędkości w pościgu (gaz, autopilot, Nitro, poprawka MG, prędkość
 * startowa) czyta tę funkcję, nie `move`.
 */
export function cpredVehicleTopSpeed(
  stats: Pick<CpredVehicleStats, 'move' | 'wheelsShot'> & { wheelsHeld?: number },
): number {
  const held = Math.min(stats.wheelsShot, Math.max(0, stats.wheelsHeld ?? 0));
  return Math.max(
    0,
    stats.move -
      CPRED_VEHICLE_WHEEL_SPEED_LOSS * (stats.wheelsShot - held) -
      CPRED_VEHICLE_WHEEL_HELD_SPEED_LOSS * held,
  );
}

export interface CpredVehicleWheelHitResult {
  wheelsBefore: number;
  wheelsAfter: number;
  /** Utrzymane koła po trafieniu (`wheelsHeld`). */
  heldAfter: number;
  /** Kierowca zdał Test — koło zabrało tylko 25 mil/h z maksimum. */
  held: boolean;
  /** Wszystkie koła pojazdu. */
  wheels: number;
  speedBefore: number;
  /** Prędkość po trafieniu: −10 Ruchu (po zdanym Teście bez zmian), najwyżej nowa maksymalna. */
  speedAfter: number;
  /** Prędkość maksymalna po trafieniu. */
  topSpeed: number;
}

/**
 * Trafienie w koło: jedno koło więcej przestrzelone. Porażka Testu kierowcy
 * (`held` = false; także auto bez kierowcy) — prędkość −50 mil/h i maksimum
 * −50 mil/h; sukces — tylko maksimum −25 mil/h. Prędkość nigdy nie wyżej niż
 * nowa maksymalna. `null` — nie ma już kół do przestrzelenia.
 */
export function cpredVehicleWheelHit(
  stats: Pick<CpredVehicleStats, 'kind' | 'move' | 'wheelsShot' | 'wheelsHeld'>,
  speed: number,
  held = false,
): CpredVehicleWheelHitResult | null {
  if (cpredVehicleWheelsLeft(stats) <= 0) return null;
  const wheelsAfter = stats.wheelsShot + 1;
  const heldAfter = Math.min(stats.wheelsShot, stats.wheelsHeld) + (held ? 1 : 0);
  const topSpeed = cpredVehicleTopSpeed({
    move: stats.move,
    wheelsShot: wheelsAfter,
    wheelsHeld: heldAfter,
  });
  const before = Math.max(0, speed);
  const slowed = held ? before : before - CPRED_VEHICLE_WHEEL_SPEED_LOSS;
  return {
    wheelsBefore: stats.wheelsShot,
    wheelsAfter,
    heldAfter,
    held,
    wheels: cpredVehicleWheels(stats.kind),
    speedBefore: before,
    speedAfter: Math.min(topSpeed, Math.max(0, slowed)),
    topSpeed,
  };
}

/** Szyby każdej burty z bieżącymi PW; `null`, gdy szyby nie są osłoną (bez kuloodpornych). */
export function cpredVehicleWindows(
  stats: CpredVehicleStats,
): Record<VehicleWindowSide, { hp: number; max: number }> | null {
  const max = cpredVehicleDerived(stats).windowHp;
  if (max <= 0) return null;
  const windows = {} as Record<VehicleWindowSide, { hp: number; max: number }>;
  for (const side of VEHICLE_WINDOW_SIDES) {
    windows[side] = { hp: Math.min(max, stats.windows[side] ?? max), max };
  }
  return windows;
}

/** Czy pojazd jest wrakiem: „Gdy PUK spadną do zera, pojazd uznaje się za Zniszczony” (s. 191). */
export function cpredVehicleWrecked(stats: Pick<CpredVehicleStats, 'hp'>): boolean {
  return stats.hp <= 0;
}

export interface CpredVehicleHit {
  /** Co pokazały kości (z mnożnikiem ognia ciągłego). */
  damage: number;
  /** Trafienie w słaby punkt: obrażenia po OB ×2. */
  weakSpot?: boolean;
  /** Broń biała „ignoruje połowę OB” (s. 176) — także kadłuba. */
  halvesArmor?: boolean;
  /** OB barier na linii strzału (42b), odejmowane przed kadłubem. */
  barrierSp?: number;
}

export interface CpredVehicleHitResult {
  hpBefore: number;
  hpAfter: number;
  /** OB kadłuba, które zadziałało w tym trafieniu (po połowie dla broni białej). */
  armorSp: number;
  /** Ile przeszło przez OB — przed mnożnikiem słabego punktu. */
  through: number;
  /** Ile zeszło z PUK. */
  lost: number;
  wrecked: boolean;
}

/**
 * Trafienie w kadłub (s. 191): obrażenia minus OB barier i kadłuba, ×2 przy
 * słabym punkcie, z PUK do zera — nadwyżka przepada jak przy osłonie (s. 179).
 * OB kadłuba się nie zdziera: podręcznik mówi o ablacji pancerza postaci,
 * pojazdu — nie (rozstrzygnięcie 65d1).
 */
export function cpredVehicleHit(
  stats: Pick<CpredVehicleStats, 'hp' | 'hpMax' | 'seats' | 'upgrades'>,
  hit: CpredVehicleHit,
): CpredVehicleHitResult {
  const hull = cpredVehicleDerived(stats).hullSp;
  const armorSp = hit.halvesArmor ? Math.ceil(hull / 2) : hull;
  const afterBarrier = Math.max(0, Math.round(hit.damage) - Math.max(0, hit.barrierSp ?? 0));
  const through = Math.max(0, afterBarrier - armorSp);
  const dealt = hit.weakSpot ? through * CPRED_VEHICLE_WEAK_SPOT_MULTIPLIER : through;
  const hpAfter = Math.max(0, stats.hp - dealt);
  return {
    hpBefore: stats.hp,
    hpAfter,
    armorSp,
    through,
    lost: stats.hp - hpAfter,
    wrecked: hpAfter <= 0,
  };
}

/**
 * Trafienie w szybę kuloodporną burty: jak w osłonę — PW w dół, nadwyżka
 * przepada (s. 179). Zwraca nowe PW tej burty.
 */
export function cpredVehicleWindowHit(
  current: number,
  damage: number,
  barrierSp = 0,
): { hpBefore: number; hpAfter: number } {
  const dealt = Math.max(0, Math.round(damage) - Math.max(0, barrierSp));
  return { hpBefore: current, hpAfter: Math.max(0, current - dealt) };
}

/**
 * Ulepszone zespolenie ze złączem interfejsu (s. 165): motocykl z tym
 * ulepszeniem i kierowca ze Złączami interfejsu oraz REF 8+ — wtedy kierowca
 * unika ataków wymierzonych w motocykl i w pasażera.
 */
export function cpredInterfaceLinkDodges(
  stats: Pick<CpredVehicleStats, 'kind' | 'upgrades'>,
  driver: { ref: number; cyberware: readonly string[] },
): boolean {
  if (stats.kind !== 'motorcycle') return false;
  if (!(
    cpredVehicleDerived({ hpMax: 1, seats: 1, upgrades: stats.upgrades }).counts.interfaceLink ?? 0
  )) {
    return false;
  }
  return (
    driver.ref >= CPRED_INTERFACE_LINK_MIN_REF &&
    hasRequiredCyberware([CPRED_INTERFACE_PLUGS_NAME], driver.cyberware)
  );
}

/** Nazwy ulepszeń pojazdu po kolei — panel auta. */
export function cpredVehicleUpgradeNames(stats: Pick<CpredVehicleStats, 'upgrades'>): string[] {
  return stats.upgrades.map((row) => cpredVehicleUpgrade(row.upgradeId)?.name ?? row.upgradeId);
}
