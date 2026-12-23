import type {
  CharacterUpdatePayload,
  CpredCharacterData,
  SessionUser,
  VehicleEntry,
} from '@vtt/shared';
import {
  cpredDropOrphanedRolePurses,
  cpredFleetRowLevel,
  cpredFleetVehicleEntry,
  mergeCharacterData,
  parseCharacterData,
  readCpredFleet,
  validateCharacterDataPatch,
} from '@vtt/shared';
import type { Character } from '../../generated/prisma/client.js';
import { prepareFleet, vehicleCatalog } from '../../vehicles.js';
import type { RealtimeDeps } from '../registry.js';
import { RealtimeError } from '../registry.js';
import type { SheetPatch } from './patch-guard.js';
import {
  refuseAgainstCard,
  refuseFreeHousing,
  refuseLockedFields,
  refuseMergedCard,
  refusePlayerGains,
} from './patch-guard.js';

/** Prośba o zmianę karty, już po sprawdzeniu, czyja ona jest. */
export interface CardUpdate {
  deps: RealtimeDeps;
  campaignId: string;
  user: SessionUser;
  isGm: boolean;
  character: Character;
  patch: CharacterUpdatePayload['patch'];
}

export type PreparedFleet = Awaited<ReturnType<typeof prepareFleet>>;

/** Arkusz do zapisania i to, co po zapisie idzie osobnymi drogami. */
export interface SheetUpdate {
  merged: CpredCharacterData;
  /** Nowe saldo wpisane przez MG — wchodzi jako korekta z wierszem księgi. */
  balance: number | undefined;
  /** Nowy licznik PD wpisany przez MG — tak samo. */
  points: number | undefined;
  /** Tabor z pojazdami założonymi przy tej łacie. */
  fleet: PreparedFleet | null;
}

/**
 * Łata arkusza: walidacja → odmowy → karta po zmianie → odmowy wobec niej →
 * pojazdy Taboru, dopiero gdy nic już nie odmówi.
 */
export async function sheetUpdate(ask: CardUpdate): Promise<SheetUpdate> {
  const { deps, isGm, character } = ask;
  const registry = deps.ctx.cpred;
  const result = validateCharacterDataPatch(ask.patch.data, registry);
  if (!result.ok) throw new RealtimeError('INVALID_DATA');
  const { eddies, improvementPoints, ...sheet } = result.patch;
  const catalog = sheet.fleet === undefined ? null : await levelFleetRows(ask, sheet, sheet.fleet);
  if (!isGm && (eddies !== undefined || improvementPoints !== undefined)) {
    throw new RealtimeError('FORBIDDEN');
  }
  refuseLockedFields(sheet, isGm);
  const current = parseCharacterData(character.data, registry);
  refuseAgainstCard(current, sheet);
  if (!isGm) refusePlayerGains(current, sheet);
  // A patch that changes `roleId` — the GM's plain field since 29a — can
  // take an Ability off the sheet and leave its purse behind. Emptied here,
  // before the checks below, because otherwise the first of them
  // refuses the very patch that changed the Role (and every patch after
  // it) with a sentence about a Specialty nobody was editing.
  const merged = cpredDropOrphanedRolePurses(mergeCharacterData(current, sheet), registry);
  await refuseMergedCard(ask, current, merged);
  if (!isGm) refuseFreeHousing(registry, sheet, current, merged);
  let fleet: PreparedFleet | null = null;
  // Także wtedy, gdy Tabor wyczyściła zmiana Roli.
  if (sheet.fleet !== undefined || JSON.stringify(merged.fleet) !== JSON.stringify(current.fleet)) {
    fleet = await fleetVehicles(ask, current, merged, catalog);
    merged.fleet = fleet.rows;
  }
  return { merged, balance: eddies, points: improvementPoints, fleet };
}

/**
 * Etap 65a: wiersz Taboru dostaje kategorię tego, co wybrano (próg pojazdu
 * z s. 162, poziom ulepszenia z s. 163–165), zanim policzy się
 * `LEVEL_ABOVE_RANK` — supersamochód z Moto 4 ma odpaść tam.
 */
async function levelFleetRows(
  { deps, campaignId }: CardUpdate,
  sheet: SheetPatch,
  fleet: CpredCharacterData['fleet'],
): Promise<VehicleEntry[]> {
  const catalog = await vehicleCatalog(deps.ctx.prisma, deps.ctx.compendium, campaignId);
  const byId = new Map(catalog.map((entry) => [entry.id, entry] as const));
  sheet.fleet = fleet.map((row) => ({
    ...row,
    level: cpredFleetRowLevel(row, (id) => byId.get(id) ?? null),
  }));
  return catalog;
}

/**
 * Etap 65a: każdy wiersz „Pojazd” z prawdziwym pojazdem, ulepszenia
 * sprawdzone na pojazdach — po wszystkich odmowach, bo tu powstają
 * wiersze `Vehicle`.
 */
async function fleetVehicles(
  { deps, campaignId, character }: CardUpdate,
  current: CpredCharacterData,
  merged: CpredCharacterData,
  loaded: VehicleEntry[] | null,
): Promise<PreparedFleet> {
  const catalog =
    loaded ?? (await vehicleCatalog(deps.ctx.prisma, deps.ctx.compendium, campaignId));
  // Etap 71c1 (G38, NOM-06): nowy wybór wiersza „Pojazd” tylko z tabeli
  // s. 162 — wpisy z progiem Moto. Stary wpis zostaje, dopóki nikt go nie rusza.
  const before = new Map(current.fleet.map((row) => [row.id, row.compendiumId] as const));
  const catalogById = new Map(catalog.map((entry) => [entry.id, entry] as const));
  for (const row of readCpredFleet(merged.fleet)) {
    if (row.kind !== 'vehicle' || !row.compendiumId) continue;
    if (before.get(row.id) === row.compendiumId) continue;
    const entry = catalogById.get(row.compendiumId);
    if (entry && !cpredFleetVehicleEntry(entry)) {
      throw new RealtimeError('NOT_FLEET_VEHICLE');
    }
  }
  return prepareFleet(
    deps.ctx.prisma,
    catalog,
    campaignId,
    character.id,
    readCpredFleet(merged.fleet),
  );
}
