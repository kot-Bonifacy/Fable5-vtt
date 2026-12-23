import type { CpredAttachmentProfile } from '../attachments.js';
import { unarmedDamage } from '../barehands.js';
import type { CpredCharacterData, CpredWeaponRow } from '../character.js';
import type { ResolvedWeapon } from '../compendium.js';
import {
  CPRED_AUTOFIRE_SKILL_ID,
  CPRED_BURST_AMMO_COST,
  CPRED_THROW_SKILL_ID,
  type CpredAttackMode,
} from './modes.js';
import type { CpredAttackContext, CpredAttackRequest } from './types.js';

/** Weapon types whose damage comes from the attacker's body, not the weapon. */
const UNARMED_TYPE_IDS = new Set(['weapon-type.brawling', 'weapon-type.martial-arts']);

/** Gołe ręce i Sztuki walki — obrażenia czyta się z BC, nie z wiersza broni. */
export function cpredUnarmedWeaponType(weaponTypeId: string | null | undefined): boolean {
  return typeof weaponTypeId === 'string' && UNARMED_TYPE_IDS.has(weaponTypeId);
}

/**
 * Damage notation for one hit: the row's own damage, except for bare hands,
 * whose damage the rules read off the attacker's BODY — and, for the weakest
 * rung, off their chrome („BC 4 lub mniej z cyberręką — 2k6", s. 176).
 */
export function attackDamageNotation(
  row: Pick<CpredWeaponRow, 'damage'>,
  stats: Pick<CpredCharacterData['stats'], 'body'>,
  weaponTypeId?: string | null,
  cyberarm = false,
): string {
  if (weaponTypeId && UNARMED_TYPE_IDS.has(weaponTypeId)) {
    return unarmedDamage(stats.body, cyberarm);
  }
  return row.damage;
}

/**
 * The sheet row a bolted-on weapon fires from (stage 31).
 *
 * Synthetic rather than stored, because there is nothing on paper to store: the
 * bayonet is not a second line of the equipment list, it is the rifle with a
 * knife on the end. What it borrows from the host is the row id — every address
 * downstream (the turn budget, the damage card, the reload) points at the row
 * somebody actually owns — and what it replaces is everything the rules read:
 * the name that goes on the card, the damage, and the magazine that must not be
 * the rifle's, or firing one grenade would cost twenty-five rifle rounds.
 */
export function secondaryWeaponRow(
  host: CpredWeaponRow,
  attachment: CpredAttachmentProfile,
  resolved: ResolvedWeapon,
): CpredWeaponRow {
  const magazine = resolved.magazine ?? 0;
  const loaded = host.attachmentAmmo?.[attachment.id];
  return {
    ...host,
    name: attachment.name,
    damage: resolved.damage,
    // A weapon that counts no rounds (the bayonet) keeps a zero magazine, which
    // `attackAmmoCost` already reads as „this one does not track ammunition".
    ammoMax: magazine,
    ammoCurrent: magazine > 0 ? Math.min(loaded ?? magazine, magazine) : 0,
    ammoType: resolved.ammoType ?? '',
    // The round in the host's magazine belongs to the host; this weapon has one
    // of its own (02.09), and until it did, a launcher under the barrel could
    // only ever fire ordinary rounds — no smoke, no gas, no matter what the
    // catalogue offered.
    ammoId: host.attachmentAmmoId?.[attachment.id],
  };
}

/** Rounds an attack spends: one per shot, ten per burst, none if untracked. */
export function attackAmmoCost(
  mode: CpredAttackMode,
  row: Pick<CpredWeaponRow, 'ammoMax'>,
): number {
  if (row.ammoMax <= 0) return 0;
  return mode === 'single' ? 1 : CPRED_BURST_AMMO_COST;
}

/**
 * Which skill this attack rolls.
 *
 * Bursts always use „Ogień ciągły"; anything let go of uses Athletics, because
 * the rules describe the throw itself rather than the object („testując ZW +
 * Atletyka", s. 177) — a grenade type may still name its own, which is how the
 * catalogue stays the place skills are decided.
 */
export function attackSkillId(
  mode: CpredAttackMode,
  thrown: boolean,
  resolved: ResolvedWeapon | null,
  request: CpredAttackRequest,
  context: CpredAttackContext,
): string | null {
  if (mode !== 'single') return CPRED_AUTOFIRE_SKILL_ID;
  if (thrown) {
    if (resolved?.thrown === true && resolved.skillId) return resolved.skillId;
    return context.throwProfile?.skillId ?? CPRED_THROW_SKILL_ID;
  }
  return resolved?.skillId ?? request.skillId ?? null;
}
