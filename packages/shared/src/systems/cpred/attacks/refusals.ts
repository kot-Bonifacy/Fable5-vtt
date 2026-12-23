/**
 * Bramki ataku (etap 92l): każda oddaje pierwszą odmowę albo `null`.
 *
 * Kolejność wywołań w `plan.ts` i kolejność wierszy tutaj to kolejność, w której
 * stół słyszy powody — zmiana jednej i drugiej zmienia zdanie na karcie.
 */

import { ammoFitsWeapon } from '../ammo.js';
import { cpredThrowsFromStock } from '../ammostock.js';
import { hasRequiredCyberware } from '../attachments.js';
import { cpredIsChromeWeaponRow } from '../cyberweapons.js';
import type { CpredCharacterData } from '../sheet/data.js';
import {
  cpredChromeWeaponEmpOff,
  cpredChromeWeaponReady,
  cpredDrawnWeapons,
  cpredHandsRefusal,
  cpredShieldInHand,
  cpredWeaponInHands,
  cpredWeaponOutsideHands,
} from '../sheet/hands.js';
import { CPRED_MELEE_REACH_M } from './modes.js';
import type { AskedAttack } from './request.js';
import type {
  CpredAttackContext,
  CpredAttackProblem,
  CpredAttackWeapon,
  CpredPlannedTarget,
} from './types.js';
import type { FiredWeapon } from './weapon.js';

/** Czy tą bronią da się teraz strzelić: usterka, ręce, dobycie, Trzymanie. */
export function heldWeaponProblem(
  data: CpredCharacterData,
  weapon: CpredAttackWeapon,
  { hostRow, firedWith, resolved }: FiredWeapon,
  context: CpredAttackContext,
): CpredAttackProblem | null {
  // „Dopóki w ramach Akcji nie usuniesz usterki, broń nie nadaje się do użytku"
  // (s. 244). Checked on the host row and only for a shot with the host weapon:
  // a jammed rifle is a jammed rifle, but the grenade launcher bolted under it
  // has its own mechanism and no quality of its own to fail — nothing in the
  // rules ties the two, and refusing the launcher would take away the one thing
  // still worth doing with the gun.
  if (hostRow.jammed === true && !firedWith) return 'WEAPON_JAMMED';

  /*
   * Etap 41: strzelać można tym, co się ma w rękach.
   *
   * Sprawdzane na wierszu **nosiciela**, tak samo jak zacięcie: bagnet
   * i granatnik podwieszany są częścią broni, którą figura trzyma, więc trzymanie
   * karabinu jest trzymaniem obu.
   *
   * Od 29.10.2026 (decyzja MG) w rękach jest najwyżej jedna broń, a karta, przy
   * której nikt niczego nie dobywał, trzyma pierwszą z listy — reszta czeka
   * w ekwipunku. Bijatyka, Sztuki walki i granat ręczny są zawsze pod ręką.
   * Odmowa mówi, co zrobić: dobyć (za darmo przy pustych rękach) albo zamienić
   * (Akcja).
   */
  // Tarcza zajmuje rękę (s. 183), więc broń dwuręczna odpada — niezależnie od
  // tego, czy ręce są zadeklarowane: tarczę ktoś świadomie założył na karcie.
  // Przed odmową „dobądź / schowaj tamto”, bo mówi, co naprawdę blokuje.
  // Pytamy nosiciela, jak przy zacięciu: granatnik podwieszany pod karabinem
  // trzyma się razem z karabinem.
  // Etap 79g2 (G2): cyberręka wyłączona EMP zajmuje dłoń jak tarcza — broń
  // trzymana w rękach pyta o wolne dłonie (`cpredHandsRefusal`), a broń spoza
  // limitu rąk (pięść, granat, cyberbroń) tylko o tarczę przy dwuręcznej.
  const heldInHands =
    !cpredIsChromeWeaponRow(hostRow) && !cpredWeaponOutsideHands(hostRow, weapon.outsideHands);
  const handsProblem = heldInHands
    ? cpredHandsRefusal(data, weapon.resolved?.hands === 2 ? 2 : 1)
    : weapon.resolved?.hands === 2 && cpredShieldInHand(data)
      ? 'shield'
      : null;
  if (handsProblem === 'shield') return 'SHIELD_TWO_HANDED';
  if (handsProblem === 'armEmp') return 'ARM_EMP_OFF';

  const grenade = !firedWith && cpredThrowsFromStock(hostRow, weapon.resolved);
  // Etap 79e1: cyberbroni się nie dobywa — w ręce potrzebuje tylko wolnej dłoni.
  if (cpredIsChromeWeaponRow(hostRow)) {
    // Etap 79g2 (G2): wszczep wyłączony EMP (sam albo z podstawą) nie strzela.
    if (cpredChromeWeaponEmpOff(data, hostRow)) return 'CHROME_EMP_OFF';
    if (!cpredChromeWeaponReady(data, hostRow, weapon.outsideHands)) {
      return 'CHROME_HANDS_BUSY';
    }
  } else if (!grenade && !cpredWeaponInHands(data, hostRow.id, weapon.outsideHands)) {
    return cpredDrawnWeapons(data, weapon.outsideHands).length === 0
      ? 'WEAPON_HOLSTERED'
      : 'WEAPON_NOT_DRAWN';
  }

  // A hand is busy holding somebody: two-handed weapons are out for both sides
  // of a Hold, whatever the sheet says about extra arms (s. 176).
  if (context.grappled === true && resolved?.hands === 2) {
    return 'GRAPPLE_TWO_HANDED';
  }
  return null;
}

/** Czy nabój pasuje do broni i do ciała strzelca. */
export function loadedAmmoProblem(
  { ammo, coated, resolved }: FiredWeapon,
  installedCyberware: readonly string[],
): CpredAttackProblem | null {
  // What is *in* the gun outranks what is in front of it: „naboje … należy
  // dopasować do rodzaju używanej broni" (s. 344), and a round that does not fit
  // never leaves the barrel, wall or no wall.
  if (ammo && !coated && !ammoFitsWeapon(ammo, resolved)) {
    return 'AMMO_MISMATCH';
  }

  // „Jeśli próbuje jej użyć osoba bez tej cyborgizacji, z powodów bezpieczeństwa
  // amunicja inteligentna nie wystrzeli po pociągnięciu za spust" (s. 347).
  //
  // A refusal from stage 31 and prose before it — not because the rule changed,
  // but because until 23a the sheet had no chrome to check and refusing would
  // have been guessing. `smart.requires` is the round's own sentence about what
  // it needs, so a GM's own round with the same field is enforced the same way.
  if (ammo?.smart?.requires && !hasRequiredCyberware([ammo.smart.requires], installedCyberware)) {
    return 'AMMO_NEEDS_CYBERWARE';
  }
  return null;
}

/** Co stoi między strzelcem a celem. */
export function lineProblem(
  { mode, request }: AskedAttack,
  { melee, explosive }: FiredWeapon,
  target: CpredPlannedTarget,
  context: CpredAttackContext,
): CpredAttackProblem | null {
  // What stands in the way outranks how far away it is (stage 16b): a target
  // behind a wall is not „out of range", and telling the player it is would send
  // them stepping back rather than round the corner. Melee is included on
  // purpose — a fist does not pass through a door either.
  //
  // Suppressive fire is exempt: it sprays an area rather than a token, and each
  // of its targets is tested on its own by the caller. Refusing the whole volley
  // because the token that set its direction happens to be behind a wall would
  // be the wrong answer to the wrong question.
  if (context.lineOfFire === false && mode !== 'suppressive') {
    return 'NO_LINE_OF_FIRE';
  }
  // A fence is not a wall (stage 42a): the eye and the round go through it, an
  // arm does not. After the line of fire, so masonry keeps its own refusal, and
  // before the reach, for the reason the wall comes first. `melee` is already
  // false for a thrown blade — letting go of it makes it ranged (s. 177).
  if (melee && context.reachBlocked === true) {
    return 'MELEE_BLOCKED';
  }

  // A cover in the way (stage 16c). Refused rather than penalised, because RAW
  // has no middle setting: „Nie ma czegoś takiego jak »częściowa« osłona"
  // (s. 179). The refusal is the card that offers the car as a target instead —
  // and `ignoreCover` is the table overruling it in one click.
  //
  // An explosive is exempt, and that exemption is the whole tactical point of a
  // grenade: it goes *over* the bonnet. The car still matters — it takes whoever
  // is behind it out of the blast (s. 174) — but that is decided where the charge
  // goes off, not on the way there.
  if (context.cover && request.ignoreCover !== true && mode !== 'suppressive' && !explosive) {
    return 'TARGET_BEHIND_COVER';
  }
  // Suppressive fire sprays an area rather than an object, and an object cannot
  // be made to keep its head down.
  if ((target.cover === true || target.vehicle !== undefined) && mode === 'suppressive') {
    return 'COVER_NOT_SUPPRESSIBLE';
  }
  return null;
}

/** Czy cel jest w zasięgu ręki albo broni. */
export function rangeProblem(
  { mode, reachMetres }: AskedAttack,
  { melee, rangeDv, maxRangeM }: FiredWeapon,
  target: CpredPlannedTarget,
): CpredAttackProblem | null {
  // Reach and range: the map decides whether this attack is possible at all.
  if (melee && reachMetres > CPRED_MELEE_REACH_M) {
    return 'MELEE_OUT_OF_REACH';
  }
  if (!melee && mode !== 'suppressive' && !rangeDv) {
    // A ranged weapon with no range table is a hand-typed row; without the
    // table there is no DV to shoot against. For a throw it means the caller
    // did not hand over the Grenade Launcher line.
    return 'UNKNOWN_WEAPON';
  }
  // „Maksymalny zasięg rzutu to 25 m" (s. 177) — a ceiling the DV table does not
  // express, because the table is the launcher's and a launcher outreaches an arm.
  if (maxRangeM !== undefined && mode !== 'suppressive' && target.metres > maxRangeM) {
    return 'OUT_OF_RANGE';
  }
  return null;
}

/** Czy ta broń umie strzelać w tym trybie. */
export function fireModeProblem(
  { mode }: AskedAttack,
  { melee, thrown, resolved, spread }: FiredWeapon,
): CpredAttackProblem | null {
  if (melee && mode !== 'single') return 'BAD_REQUEST';

  // Fire modes are a property of the weapon type, and both cost ten rounds.
  if (mode === 'autofire' && !resolved?.autofire) return 'NO_AUTOFIRE';
  if (mode === 'suppressive' && resolved?.suppressive !== true) {
    return 'NO_SUPPRESSIVE';
  }
  // Nothing let go of has a fire mode. Checked *after* the two above so that a
  // grenade asked for a burst hears „ta broń nie ma ognia ciągłego" rather than
  // a bare „nieprawidłowe żądanie" — the weapon is the reason, not the request.
  if (thrown && mode !== 'single') return 'BAD_REQUEST';
  // „Gdy strzelasz amunicją śrutową, wykonujesz 1 atak dystansowy" (s. 174) —
  // one attack, one cone. A burst of shot has no rule and no DV table.
  if (spread && mode !== 'single') return 'AMMO_SINGLE_ONLY';
  return null;
}
