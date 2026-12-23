import type { CpredCharacterData } from '../sheet/data.js';
import type { CpredRegistry } from '../sheet/registry.js';

/**
 * Zdolności Specjalne Ról (stage 30) — the thing that makes a Role more than a
 * word on the sheet.
 *
 * The Netrunner's Interfejs has had its own machinery since stage 26a
 * (`netrun.ts`), and it set the shape this file follows: an ability is matched
 * by its **printed name**, never by a role id, because the ids come from
 * `roles.json`, a data file the group may rename or translate differently.
 *
 * Stage 30a fills in the second of the ten: **Zmysł Walki** (s. 146), the only
 * Special Ability that is spent rather than merely owned. A Solo has as many
 * points as their rank and divides them between six combat abilities — out of
 * combat, as a fight starts, or mid-fight for the price of an Action.
 *
 * Stage 71g2 (G37): every rule this file states — comments and UI strings alike
 * — is a paraphrase with a page number, never the printed sentence. The repo is
 * public and the rulebook is not; names of abilities, items and Skills stay,
 * because they are what the table calls things.
 *
 * Two of those six say „first in the Round", which is state of the *Round*, not
 * of the sheet — it lives in `CpredTurnLedger` (`turn.ts`) next to the round
 * stamps stage 14e already keeps. Everything else here is a pure function of
 * the allocation, so the client's preview and the server's verdict agree
 * without a context object travelling between them.
 */

// ─────────────────────── Role i ich rangi (etap 29b) ───────────────────────

/**
 * One Role this character carries, and how far its Special Ability has come.
 *
 * Stage 29b — a character may take up a new Role once the old one's Special
 * Ability has reached rank 4 (s. 143). What the rulebook does *not* say is that
 * the old Role stops working: its rank can still be raised and its benefits
 * still used. So a Role, once had, is had for good, and
 * the sheet needs somewhere to keep the ones that are no longer current.
 */
export interface CpredRoleRank {
  roleId: string;
  rank: number;
}

/**
 * What any Special Ability lookup needs off a sheet.
 *
 * `roleId`/`roleAbilityRank` stay the **current** Role — the one the Street
 * sees (Reputacja, the token's card, the title of the sheet) — and everything
 * earned before it lives in `formerRoles`. Written as one alias because a
 * dozen call sites take this shape, and a dozen `Pick<…>` literals is how one
 * of them gets forgotten when the shape grows again.
 */
export type CpredRoleSheet = Pick<CpredCharacterData, 'roleId' | 'roleAbilityRank' | 'formerRoles'>;

/** Lowest rank of the current Role's Ability that lets a character change Role. */
export const CPRED_MULTICLASS_MIN_RANK = 4;

/**
 * Every Role on this sheet, current one first.
 *
 * Current-first matters: it is the order the sheet lists the ability panels in,
 * and „bieżąca" is the answer to „którą Rolą jesteś" even on a sheet carrying
 * three.
 */
export function cpredRoleRanks(data: CpredRoleSheet): CpredRoleRank[] {
  const rows: CpredRoleRank[] = [];
  if (data.roleId)
    rows.push({ roleId: data.roleId, rank: Math.max(0, Math.round(data.roleAbilityRank)) });
  const former: readonly CpredRoleRank[] = data.formerRoles ?? [];
  for (const entry of former) {
    if (rows.some((row) => row.roleId === entry.roleId)) continue;
    rows.push({ roleId: entry.roleId, rank: Math.max(0, Math.round(entry.rank)) });
  }
  return rows;
}

/** Does this sheet carry the named Role at all — current or former? */
export function cpredHasRole(data: CpredRoleSheet, roleId: string): boolean {
  return cpredRoleRanks(data).some((row) => row.roleId === roleId);
}

/**
 * The rank of a named Special Ability on this sheet, or null when this
 * character does not have it at all.
 *
 * Null rather than zero, for the same reason `cpredInterfaceRank` returns null:
 * zero would read as „a Solo who is bad at it", and every caller here has to
 * tell „no ability" from „rank 0" to decide whether to render anything.
 *
 * Stage 29b: this asks **every** Role, not just the current one, and that is
 * the whole of what multiclassing had to change in ten stage-30 abilities —
 * they all come through here. Two Roles printing the same ability name is not
 * a thing `roles.json` can do with the rulebook's own data; if a group renames
 * one into a collision, the higher rank wins rather than whichever came first.
 */
export function cpredRoleAbilityRank(
  data: CpredRoleSheet,
  registry: CpredRegistry,
  ability: string,
): number | null {
  const wanted = ability.trim().toLowerCase();
  let best: number | null = null;
  for (const row of cpredRoleRanks(data)) {
    const role = registry.roles.find((entry) => entry.id === row.roleId);
    if (!role || role.ability.trim().toLowerCase() !== wanted) continue;
    best = best === null ? row.rank : Math.max(best, row.rank);
  }
  return best;
}

/** The name of the **current** Role's Special Ability; null when no Role. */
export function cpredRoleAbilityName(
  data: Pick<CpredCharacterData, 'roleId'>,
  registry: CpredRegistry,
): string | null {
  if (!data.roleId) return null;
  return registry.roles.find((entry) => entry.id === data.roleId)?.ability ?? null;
}

/**
 * Reads the stored list of former Roles. Unknown ids survive parsing on
 * purpose — a compendium regenerated with a renamed Role must not silently
 * eat a rank somebody paid 600 PD for — and are refused at the door instead,
 * by `cpredRolesProblem`.
 */
export function readCpredFormerRoles(raw: unknown): CpredRoleRank[] {
  if (!Array.isArray(raw)) return [];
  const rows: CpredRoleRank[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.roleId !== 'string' || row.roleId.length === 0) continue;
    if (rows.some((kept) => kept.roleId === row.roleId)) continue;
    const rank =
      typeof row.rank === 'number' && Number.isFinite(row.rank)
        ? Math.max(1, Math.min(CPRED_ROLE_ABILITY_RANK_MAX, Math.round(row.rank)))
        : 1;
    rows.push({ roleId: row.roleId, rank });
  }
  return rows;
}

/** What is wrong with the Roles on a merged sheet, or null when nothing is. */
export type CpredRolesProblem = 'UNKNOWN_ROLE' | 'ROLE_TWICE';

/**
 * Why the sheet was refused, in words the GM can act on.
 *
 * Here rather than on the client for the reason every other problem table is
 * (`CPRED_FLEET_PROBLEMS`, `CPRED_SPECIALTY_PROBLEMS`): the code is the engine's
 * and so is the sentence, so the panel that greys a button out and the header
 * that reports a refusal read the same one.
 */
export const CPRED_ROLES_PROBLEMS: Record<CpredRolesProblem, string> = {
  UNKNOWN_ROLE: 'Nie znam takiej Roli — odśwież stronę albo popraw dane kampanii.',
  ROLE_TWICE: 'Ta Rola już jest na karcie — jedna Rola stoi na niej tylko raz.',
};

/**
 * Judged against the **merged** sheet for the reason Specialties and the
 * Nomada's Tabor are (stages 30b, 30d): the patch may set `roleId` and
 * `formerRoles` in one write, and „is this Role already here" cannot be
 * answered by looking at either half alone.
 */
export function cpredRolesProblem(
  data: CpredRoleSheet,
  registry: CpredRegistry,
): CpredRolesProblem | null {
  const seen = new Set<string>();
  const former: readonly CpredRoleRank[] = data.formerRoles ?? [];
  for (const row of [...(data.roleId ? [{ roleId: data.roleId }] : []), ...former]) {
    if (!registry.roles.some((entry) => entry.id === row.roleId)) return 'UNKNOWN_ROLE';
    if (seen.has(row.roleId)) return 'ROLE_TWICE';
    seen.add(row.roleId);
  }
  return null;
}

/** Highest number of points any one ability may hold — the Solo's own cap. */
export const CPRED_ROLE_ABILITY_RANK_MAX = 10;
