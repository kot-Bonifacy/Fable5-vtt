import { isValidCompendiumId } from '../ids.js';
import { ITEM_FIELD_MAX_LENGTH, WEAPON_AMMO_MAX, WEAPON_ATTACHMENTS_MAX } from './limits.js';
import { isInteger, issue, validateText, type CpredValidationIssue } from './readers.js';
import type { CpredWeaponRow } from './rows.js';

/**
 * The attachment ids on one weapon row (stage 31).
 *
 * Returns `undefined` for a malformed list — the caller then drops the whole
 * row, exactly as it does for a bad magazine. Duplicates are squeezed out here
 * rather than refused: „Efekty dwóch jednakowych dodatków nie kumulują się"
 * (s. 342) is enforced when mounting, and a sheet read back from the database
 * should not be rejected over a repeat somebody's old client wrote.
 */
export function readAttachmentIds(
  raw: unknown,
  issues: CpredValidationIssue[],
): string[] | undefined {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > WEAPON_ATTACHMENTS_MAX) {
    issues.push(issue('weapons', `Dodatki do broni: lista do ${WEAPON_ATTACHMENTS_MAX} pozycji.`));
    return undefined;
  }
  const ids: string[] = [];
  for (const value of raw) {
    if (typeof value !== 'string' || !isValidCompendiumId(value)) {
      issues.push(issue('weapons', 'Nieprawidłowy identyfikator dodatku do broni.'));
      return undefined;
    }
    if (!ids.includes(value)) ids.push(value);
  }
  return ids;
}

/** Rounds left in each bolted-on weapon, by attachment id (stage 31). */
export function readAttachmentAmmo(
  raw: unknown,
  issues: CpredValidationIssue[],
): Record<string, number> | undefined {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    issues.push(issue('weapons', 'Magazynki dodatków muszą być obiektem.'));
    return undefined;
  }
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > WEAPON_ATTACHMENTS_MAX) {
    issues.push(issue('weapons', `Magazynki dodatków: do ${WEAPON_ATTACHMENTS_MAX} pozycji.`));
    return undefined;
  }
  const ammo: Record<string, number> = {};
  for (const [id, value] of entries) {
    if (!isValidCompendiumId(id)) {
      issues.push(issue('weapons', 'Nieprawidłowy identyfikator dodatku do broni.'));
      return undefined;
    }
    if (!isInteger(value) || value < 0 || value > WEAPON_AMMO_MAX) {
      issues.push(issue('weapons', `Magazynek dodatku: liczba od 0 do ${WEAPON_AMMO_MAX}.`));
      return undefined;
    }
    ammo[id] = value;
  }
  return ammo;
}

/** Round loaded in each bolted-on weapon, by attachment id (02.09). */
export function readAttachmentAmmoId(
  raw: unknown,
  issues: CpredValidationIssue[],
): Record<string, string> | undefined {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    issues.push(issue('weapons', 'Naboje dodatków muszą być obiektem.'));
    return undefined;
  }
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > WEAPON_ATTACHMENTS_MAX) {
    issues.push(issue('weapons', `Naboje dodatków: do ${WEAPON_ATTACHMENTS_MAX} pozycji.`));
    return undefined;
  }
  const ammo: Record<string, string> = {};
  for (const [id, value] of entries) {
    if (!isValidCompendiumId(id)) {
      issues.push(issue('weapons', 'Nieprawidłowy identyfikator dodatku do broni.'));
      return undefined;
    }
    if (typeof value !== 'string' || !isValidCompendiumId(value)) {
      issues.push(issue('weapons', 'Nieprawidłowy identyfikator naboju dodatku.'));
      return undefined;
    }
    ammo[id] = value;
  }
  return ammo;
}

/** The ammunition fields of a weapon row, or undefined when the input is bad. */
type WeaponAmmo = Pick<CpredWeaponRow, 'ammoCurrent' | 'ammoMax' | 'ammoType'>;

/**
 * Reads a weapon's ammunition (stage 16), migrating rows written before it.
 *
 * Until stage 16 a weapon had one free-text `ammo` field, which players used
 * for either the magazine size ("30") or the cartridge ("Karabinowa"). Both
 * readings are honoured: a number becomes a full magazine, anything else
 * becomes the ammunition type. Nobody has to retype their sheet.
 */
export function readWeaponAmmo(
  row: Record<string, unknown>,
  issues: CpredValidationIssue[],
): WeaponAmmo | undefined {
  const legacy = typeof row.ammo === 'string' ? row.ammo.trim() : '';
  const legacyMagazine = /^\d{1,3}$/.test(legacy) ? Number(legacy) : null;

  const rawMax = row.ammoMax ?? legacyMagazine ?? 0;
  if (!isInteger(rawMax) || rawMax < 0 || rawMax > WEAPON_AMMO_MAX) {
    issues.push(issue('weapons', `Magazynek musi być liczbą od 0 do ${WEAPON_AMMO_MAX}.`));
    return undefined;
  }
  const rawCurrent = row.ammoCurrent ?? legacyMagazine ?? 0;
  if (!isInteger(rawCurrent) || rawCurrent < 0 || rawCurrent > WEAPON_AMMO_MAX) {
    issues.push(issue('weapons', `Stan magazynka musi być liczbą od 0 do ${WEAPON_AMMO_MAX}.`));
    return undefined;
  }
  const ammoType = validateText(
    row.ammoType ?? (legacyMagazine === null ? legacy : ''),
    'weapons',
    'Rodzaj amunicji',
    ITEM_FIELD_MAX_LENGTH,
    issues,
  );
  if (ammoType === undefined) return undefined;
  // A magazine can never hold more than it fits; an untracked weapon (max 0)
  // keeps its counter at zero instead of showing "3/0".
  return { ammoCurrent: Math.min(rawCurrent, rawMax), ammoMax: rawMax, ammoType };
}
