import { ROLE_RANK_MIN } from '../sheet/limits.js';
import { isInteger } from '../sheet/readers.js';
import type { CpredRegistry } from '../sheet/registry.js';
import { CPRED_STAT_IDS, CPRED_STAT_MAX, CPRED_STAT_MIN, type CpredStatId } from '../stats.js';
import {
  CPRED_TEMPLATE_ROLLS,
  type CpredCreationBudgets,
  type CpredCreationData,
  type CpredCreationLimits,
  type CpredCreationRank,
  type CpredCreationRole,
  type CpredEdgerunnerKit,
  type CpredKitItem,
  type CpredRoleKit,
  type CpredStreetratKit,
  DEFAULT_CREATION_BUDGETS,
  DEFAULT_CREATION_LIMITS,
  EMPTY_CPRED_CREATION_DATA,
} from './data.js';

// ────────────────────────────── dane wejściowe ──────────────────────────────

function readLimits(raw: unknown): CpredCreationLimits {
  const input = (raw ?? {}) as Record<string, unknown>;
  const limits = { ...DEFAULT_CREATION_LIMITS };
  for (const key of ['statMin', 'statMax', 'skillMin', 'skillMax'] as const) {
    const value = input[key];
    if (isInteger(value) && value >= 0) limits[key] = value;
  }
  return limits;
}

function readStatOrder(raw: unknown): CpredStatId[] {
  const order = Array.isArray(raw)
    ? raw.filter((id): id is CpredStatId => (CPRED_STAT_IDS as readonly unknown[]).includes(id))
    : [];
  // A partial order would silently mis-read every template column, so anything
  // short of the full ten falls back to the canonical order.
  return order.length === CPRED_STAT_IDS.length ? order : [...CPRED_STAT_IDS];
}

function readTemplates(raw: unknown, width: number): number[][] {
  if (!Array.isArray(raw)) return [];
  const rows = raw.filter(
    (row): row is number[] =>
      Array.isArray(row) &&
      row.length === width &&
      row.every((value) => isInteger(value) && value >= CPRED_STAT_MIN && value <= CPRED_STAT_MAX),
  );
  // Ten rows or none: a half-read table would make „rzuć 1k10" refuse at random.
  return rows.length === CPRED_TEMPLATE_ROLLS ? rows : [];
}

/**
 * Builds the creation data from the raw parsed JSON, dropping malformed rows.
 * Unknown skill ids are dropped here rather than at spend time — a Role list
 * naming a skill the registry has never heard of would leave a row the wizard
 * can show but nobody can buy.
 */
export function buildCreationData(raw: unknown, registry: CpredRegistry): CpredCreationData {
  const input = (raw ?? {}) as Record<string, unknown>;
  const statOrder = readStatOrder(input.statOrder);
  const limits = readLimits(input.limits);
  const knownRoles = registry.roleIds;

  const roles: CpredCreationRole[] = (Array.isArray(input.roles) ? input.roles : [])
    .filter(
      (entry): entry is Record<string, unknown> =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as { id?: unknown }).id === 'string',
    )
    .map((entry) => ({
      id: entry.id as string,
      statTemplates: readTemplates(entry.statTemplates, statOrder.length),
      skills: (Array.isArray(entry.skills) ? entry.skills : []).filter(
        (id): id is string => typeof id === 'string' && registry.skillIds.has(id),
      ),
    }))
    .filter((role) => knownRoles.size === 0 || knownRoles.has(role.id));

  const statRanks: CpredCreationRank[] = (Array.isArray(input.statRanks) ? input.statRanks : [])
    .filter(
      (entry): entry is CpredCreationRank =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as CpredCreationRank).id === 'string' &&
        typeof (entry as CpredCreationRank).name === 'string' &&
        isInteger((entry as CpredCreationRank).points),
    )
    .map((entry) => ({ id: entry.id, name: entry.name, points: entry.points }));

  const rawLanguage = input.freeLanguage as { skillId?: unknown; level?: unknown } | null;
  const freeLanguage =
    rawLanguage &&
    typeof rawLanguage.skillId === 'string' &&
    registry.skillIds.has(rawLanguage.skillId) &&
    isInteger(rawLanguage.level)
      ? { skillId: rawLanguage.skillId, level: rawLanguage.level }
      : null;

  return {
    statOrder,
    limits,
    skillPoints: isInteger(input.skillPoints)
      ? input.skillPoints
      : EMPTY_CPRED_CREATION_DATA.skillPoints,
    statRanks,
    defaultStatRankId:
      typeof input.defaultStatRankId === 'string' &&
      statRanks.some((rank) => rank.id === input.defaultStatRankId)
        ? input.defaultStatRankId
        : (statRanks[0]?.id ?? ''),
    roleAbilityStart: isInteger(input.roleAbilityStart) ? input.roleAbilityStart : ROLE_RANK_MIN,
    basicSkills: (Array.isArray(input.basicSkills) ? input.basicSkills : []).filter(
      (id): id is string => typeof id === 'string' && registry.skillIds.has(id),
    ),
    freeLanguage,
    budgets: readBudgets(input.budgets),
    roles,
    roleKits: readRoleKits(input.roleKits, roles),
    streetrat: readStreetrat(input.streetrat, roles, registry, limits),
    edgerunnerKits: readEdgerunnerKits(input.edgerunnerKits, roles),
  };
}

/**
 * `streetrat` z pliku danych (etap 49b). Umiejętność, której rejestr nie zna,
 * wypada (jak z listy Roli), poziom spoza widełek kreatora też. Id wpisów
 * katalogu sprawdza dopiero serwer przy zakładaniu karty — jak w `roleKits`.
 */
function readStreetrat(
  raw: unknown,
  roles: readonly CpredCreationRole[],
  registry: CpredRegistry,
  limits: CpredCreationLimits,
): Record<string, CpredStreetratKit> {
  if (typeof raw !== 'object' || raw === null) return {};
  const id = (value: unknown): string | null =>
    typeof value === 'string' && value.length > 0 ? value : null;
  const kits: Record<string, CpredStreetratKit> = {};
  for (const [roleId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!roles.some((role) => role.id === roleId)) continue;
    if (typeof value !== 'object' || value === null) continue;
    const input = value as Record<string, unknown>;
    const skills: Record<string, number> = {};
    if (typeof input.skills === 'object' && input.skills !== null) {
      for (const [skillId, level] of Object.entries(input.skills as Record<string, unknown>)) {
        if (!registry.skillIds.has(skillId)) continue;
        if (!isInteger(level) || level < limits.skillMin || level > limits.skillMax) continue;
        skills[skillId] = level;
      }
    }
    if (Object.keys(skills).length === 0) continue;
    const items = (Array.isArray(input.items) ? input.items : [])
      .filter((slot): slot is unknown[] => Array.isArray(slot) && slot.length > 0)
      .map((slot) => slot.map(id));
    const armor = (input.armor ?? {}) as Record<string, unknown>;
    kits[roleId] = { skills, items, armor: { head: id(armor.head), body: id(armor.body) } };
  }
  return kits;
}

/**
 * `roleKits` z pliku danych. Id wpisów nie sprawdza się tu z katalogiem — ten
 * jest osobnym rejestrem; `creationRoleKit` pomija to, czego katalog nie zna.
 */
function readRoleKits(
  raw: unknown,
  roles: readonly CpredCreationRole[],
): Record<string, CpredRoleKit> {
  if (typeof raw !== 'object' || raw === null) return {};
  const ids = (value: unknown): string[] =>
    Array.isArray(value)
      ? [...new Set(value.filter((id): id is string => typeof id === 'string' && id.length > 0))]
      : [];
  const kits: Record<string, CpredRoleKit> = {};
  for (const [roleId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!roles.some((role) => role.id === roleId)) continue;
    if (typeof value !== 'object' || value === null) continue;
    const input = value as Record<string, unknown>;
    const kit = { entries: ids(input.entries), choose: ids(input.choose) };
    if (kit.entries.length > 0 || kit.choose.length > 0) kits[roleId] = kit;
  }
  return kits;
}

/** Najwięcej sztuk jednej rzeczy pakietu — sufit odczytu danych, nie zasada. */
const KIT_ITEM_QTY_MAX = 20;

function readKitItem(raw: unknown): CpredKitItem | null {
  if (typeof raw === 'string') return raw.length > 0 ? { id: raw, qty: 1, weaponType: null } : null;
  if (typeof raw !== 'object' || raw === null) return null;
  const input = raw as Record<string, unknown>;
  if (typeof input.id !== 'string' || input.id.length === 0) return null;
  const qty = input.qty === undefined ? 1 : input.qty;
  if (!isInteger(qty) || qty < 1 || qty > KIT_ITEM_QTY_MAX) return null;
  const weaponType =
    typeof input.weaponType === 'string' && input.weaponType.length > 0 ? input.weaponType : null;
  return { id: input.id, qty, weaponType };
}

/**
 * `edgerunnerKits` z pliku danych (etap 71g1). Rzecz bez id albo z liczbą spoza
 * widełek wypada, alternatywa bez rzeczy też, a slot bez alternatyw znika —
 * pusty wybór „lub” zablokowałby „Utwórz postać” na zawsze. Id z katalogiem
 * sprawdza dopiero `creationRoleKit`, jak w `roleKits`.
 */
function readEdgerunnerKits(
  raw: unknown,
  roles: readonly CpredCreationRole[],
): Record<string, CpredEdgerunnerKit> {
  if (typeof raw !== 'object' || raw === null) return {};
  const kits: Record<string, CpredEdgerunnerKit> = {};
  for (const [roleId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!roles.some((role) => role.id === roleId)) continue;
    if (typeof value !== 'object' || value === null) continue;
    const input = value as Record<string, unknown>;
    const slots = (Array.isArray(input.slots) ? input.slots : [])
      .map((slot) =>
        (Array.isArray(slot) ? slot : [])
          .map((option) =>
            (Array.isArray(option) ? option : [])
              .map(readKitItem)
              .filter((item): item is CpredKitItem => item !== null),
          )
          .filter((option) => option.length > 0),
      )
      .filter((slot) => slot.length > 0);
    const clothing = typeof input.clothing === 'string' ? input.clothing.trim() : '';
    if (slots.length > 0 || clothing) kits[roleId] = { slots, clothing };
  }
  return kits;
}

function readBudgets(raw: unknown): CpredCreationBudgets {
  const input = (raw ?? {}) as Record<string, unknown>;
  const budgets = { ...DEFAULT_CREATION_BUDGETS };
  for (const key of ['edgerunner', 'complete', 'fashion'] as const) {
    const value = input[key];
    if (isInteger(value) && value >= 0) budgets[key] = value;
  }
  return budgets;
}

/** Attaches parsed creation data to a registry built by `buildCpredRegistry`. */
export function withCreationData(registry: CpredRegistry, raw: unknown): CpredRegistry {
  return { ...registry, creation: buildCreationData(raw, registry) };
}
