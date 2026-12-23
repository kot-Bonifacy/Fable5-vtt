import type { CpredAmmoProfile, CpredAmmoSpread } from '../ammo.js';
import { CPRED_THROW_RANGE_M } from '../areas.js';
import type { CpredAttachmentProfile } from '../attachments.js';
import { unarmedDamage } from '../barehands.js';
import type { RangeDvTable, ResolvedWeapon } from '../compendium.js';
import type { CpredCharacterData } from '../sheet/data.js';
import type { CpredWeaponRow } from '../sheet/rows.js';
import {
  CPRED_AUTOFIRE_SKILL_ID,
  CPRED_BURST_AMMO_COST,
  CPRED_THROW_SKILL_ID,
  type CpredAttackMode,
} from './modes.js';
import type { CpredAttackContext, CpredAttackRequest, CpredAttackWeapon } from './types.js';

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

/** Broń, która w tym ataku naprawdę strzela, i to, co z niej wynika. */
export interface FiredWeapon {
  /** Wiersz karty, który postać trzyma — także wtedy, gdy strzela dodatek. */
  hostRow: CpredWeaponRow;
  /** Wiersz, z którego schodzą obrażenia i naboje: nosiciel albo dodatek. */
  row: CpredWeaponRow;
  resolved: ResolvedWeapon | null;
  weaponTypeId: string | null | undefined;
  attachments: readonly CpredAttachmentProfile[];
  /** Dodatek, z którego pada strzał (bagnet, granatnik podwieszany). */
  firedWith: CpredAttachmentProfile | undefined;
  thrown: boolean;
  melee: boolean;
  explosive: boolean;
  halvesArmor: boolean;
  ignoresArmor: boolean;
  /** Trucizna z ostrza przebrana za nabój — nie pyta o dopasowanie do broni. */
  coated: boolean;
  ammo: CpredAmmoProfile | null;
  spread: CpredAmmoSpread | undefined;
  rangeDv: RangeDvTable | undefined;
  maxRangeM: number | undefined;
}

/** Która broń strzela i jaki to rodzaj ataku. */
export function pickFiredWeapon(
  request: CpredAttackRequest,
  weapon: CpredAttackWeapon,
  context: CpredAttackContext,
): FiredWeapon | 'UNKNOWN_ATTACHMENT' {
  // Stage 31: the gun, or what somebody bolted onto it. Three of the eight
  // printed attachments turn one object into two — „Trzymaną oburącz broń można
  // wykorzystać jako Granatnik" (s. 343) — and from this line down the planner
  // simply works on whichever weapon is being fired. Every rule below (range
  // table, reach, fire modes, half armour, magazine) then applies to the
  // underbarrel because it applies to weapons, not because anybody wrote a
  // branch for underbarrels.
  const hostRow = weapon.row;
  const attachments = weapon.attachments ?? [];
  const firedWith =
    typeof request.attachmentId === 'string'
      ? attachments.find(
          (entry) => entry.id === request.attachmentId && entry.secondary !== undefined,
        )
      : undefined;
  if (request.attachmentId !== undefined && (!firedWith || !weapon.secondary)) {
    return 'UNKNOWN_ATTACHMENT';
  }
  const secondary = firedWith ? (weapon.secondary as ResolvedWeapon) : null;
  const resolved = secondary ?? weapon.resolved;
  const row = firedWith && secondary ? secondaryWeaponRow(hostRow, firedWith, secondary) : hostRow;
  const weaponTypeId = firedWith ? firedWith.secondary!.weaponTypeId : weapon.typeId;

  // Letting go of something turns it into a ranged attack whatever it is
  // (s. 177), so a thrown knife stops being a melee weapon for this one roll.
  const thrown = resolved?.thrown === true || request.thrown === true;
  const melee = thrown ? false : (resolved?.melee ?? false);
  const explosive = resolved?.explosive === true;
  // „Rzucone bronie białe … rozpatruje się pełną OB pancerza, a nie połowę"
  // (s. 177): letting go of a machete costs it the half it would have ignored.
  const halvesArmor = !thrown && resolved?.halvesArmor === true;
  const ignoresArmor = !thrown && resolved?.ignoresArmor === true;
  // The round in the magazine (stage 16g) and the one thing it can change about
  // the shape of the attack: a shell sprays a cone instead of hitting one person.
  //
  // A bolted-on weapon fires its own round: the armour-piercing one in the rifle
  // is not in the launcher under it, and pretending it were would hand the
  // grenade the rifle's flags. Its own magazine therefore has its own load
  // (02.09) — without which a launcher could only ever fire ordinary rounds, and
  // „Amunicja dymna" had nothing to come out of.
  const coating = firedWith ? null : (weapon.coating ?? null);
  const ammo = firedWith ? (weapon.secondaryAmmo ?? null) : (coating ?? weapon.ammo ?? null);
  const spread = ammo?.spread;
  // What the range table is read from, and how far the arm reaches at all. A
  // spread of shot stops at the cone's reach — „do 6 m przed tobą" (s. 174),
  // 25 m at this table (house rule 28.11.2026) — which is its range limit whole.
  const rangeDv = thrown ? (resolved?.rangeDv ?? context.throwProfile?.rangeDv) : resolved?.rangeDv;
  const maxRangeM = spread
    ? spread.coneRangeM
    : thrown
      ? (resolved?.maxRangeM ?? CPRED_THROW_RANGE_M)
      : resolved?.maxRangeM;

  return {
    hostRow,
    row,
    resolved,
    weaponTypeId,
    attachments,
    firedWith,
    thrown,
    melee,
    explosive,
    halvesArmor,
    ignoresArmor,
    coated: coating !== null,
    ammo,
    spread,
    rangeDv,
    maxRangeM,
  };
}
