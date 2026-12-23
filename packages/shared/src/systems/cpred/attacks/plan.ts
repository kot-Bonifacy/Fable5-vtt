/**
 * CP RED attacks (stage 16) — pure logic, no IO.
 *
 * The rulebook resolves an attack as one roll against a Difficulty Value:
 *
 *  - ranged: REF + weapon skill + 1d10 against a DV read off the range table
 *    for that weapon type and the measured distance (s. 173);
 *  - autofire: REF + „Ogień ciągły" + 1d10 against the *autofire* table, and
 *    the damage is 2d6 multiplied by how far the roll beat the DV, capped per
 *    weapon type (s. 173–174);
 *  - suppressive fire: the attacker's REF + „Ogień ciągły" + 1d10 becomes the
 *    DV every target has to beat with WILL + „Koncentracja" + 1d10 (s. 174);
 *  - melee: DEX + melee skill + 1d10 against the defender's DEX + „Unik" +
 *    1d10 (s. 176).
 *
 * Ties always go to the defender, so a hit needs a total strictly above the DV
 * („W przypadku remisu Broniący zawsze wygrywa", s. 169).
 *
 * Melee — and a ranged attack the defender chooses to dodge — is an opposed
 * roll in the rules, which would mean waiting for a second player before the
 * attack can resolve. Instead the plan carries a *stand-in* DV built from the
 * defender's sheet (DEX + Evasion + `CPRED_PASSIVE_DIE`), and the defender may
 * replace it with a real roll from the chat card afterwards. The maths of the
 * stand-in matches the opposed roll closely: swapping a d10 for its average
 * shifts the odds by a couple of percent, not by a category.
 */

import type { VehicleWindowSide } from '../../../chase.js';
import { parseRollNotation, type RollBreakdownEntry, type RollTerm } from '../../../dice.js';
import { ammoFitsWeapon, type CpredAmmoProfile } from '../ammo.js';
import { cpredThrowsFromStock } from '../ammostock.js';
import { CPRED_BLAST_SIDE_M, CPRED_THROW_RANGE_M } from '../areas.js';
import {
  attachmentAttackModifiers,
  attachmentRangedBonusApplies,
  hasRequiredCyberware,
  type CpredAttachmentProfile,
} from '../attachments.js';
import {
  CPRED_ARMOR_PENALTY_LABEL,
  cpredArmorStatPenalty,
  cpredChromeWeaponEmpOff,
  cpredChromeWeaponReady,
  cpredDrawnWeapons,
  cpredHandsRefusal,
  cpredShieldInHand,
  cpredWeaponInHands,
  cpredWeaponOutsideHands,
  type CpredCharacterData,
  type CpredOutsideHands,
  type CpredRegistry,
  type CpredWeaponRow,
} from '../character.js';
import { cpredWorkingCyberware } from '../chromeemp.js';
import { cpredChromeAttackModifiers } from '../chromestats.js';
import { rangeBandLabel, type ResolvedWeapon } from '../compendium.js';
import { hasCyberarm } from '../cyberware.js';
import { cpredIsChromeWeaponRow } from '../cyberweapons.js';
import { CPRED_AIMED_SHOT_PENALTY } from '../damage.js';
import { CPRED_OBSCUREMENT_KIND } from '../environment.js';
import {
  CPRED_AIM_POINT_LABELS,
  hitLocationForAim,
  type CpredAimPoint,
  type CpredHitLocation,
} from '../locations.js';
import { cpredSeesThroughObscurement } from '../nightsight.js';
import { cpredSheetCombatAwareness } from '../roleability.js';
import {
  CPRED_SITUATIONAL_MODIFIER_LIMIT,
  cpredSheetWoundCondition,
  cpredWoundPenaltyRows,
} from '../rolls.js';
import { cpredEffectiveStats, cpredStatModifierRows } from '../stateffects.js';
import { CPRED_STAT_LABELS } from '../stats.js';
import {
  CPRED_VEHICLE_WEAK_SPOT_LABEL,
  CPRED_VEHICLE_WEAK_SPOT_PENALTY,
  CPRED_VEHICLE_WHEEL_LABEL,
  CPRED_VEHICLE_WHEEL_PENALTY,
} from '../vehicles.js';
import { attackDv, cpredSpreadDvTable, rangeBandFor } from './dv.js';
import {
  canAimInMode,
  CPRED_ATTACK_MODE_LABELS,
  CPRED_ATTACK_MODES,
  CPRED_AUTOFIRE_DAMAGE,
  CPRED_EXCELLENT_ATTACK_BONUS,
  CPRED_EXCELLENT_LABEL,
  CPRED_MELEE_REACH_M,
  type CpredAttackMode,
} from './modes.js';
import { attackSkillRow, cpredDrivingAttackModifier } from './modifiers.js';
import type {
  CpredAttackContext,
  CpredAttackPlan,
  CpredAttackProblem,
  CpredAttackRequest,
  CpredAttackTarget,
} from './types.js';
import {
  attackAmmoCost,
  attackDamageNotation,
  attackSkillId,
  secondaryWeaponRow,
} from './weapon.js';

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

/**
 * Validates an attack against the attacker's sheet, the weapon's catalogue
 * entry and the measured distance, then builds the roll and its breakdown.
 * Runs unchanged on the client (preview) and the server (authoritative).
 */
export function planCpredAttack(
  data: CpredCharacterData,
  registry: CpredRegistry,
  request: CpredAttackRequest,
  weapon: {
    row: CpredWeaponRow;
    resolved: ResolvedWeapon | null;
    /** Type id of the row's compendium entry, when it has one. */
    typeId?: string | null;
    /**
     * The round in the magazine (stage 16g), already looked up in the catalogue
     * by the caller — the planner is not allowed to go shopping, for the same
     * reason it is handed the Grenade Launcher line rather than finding it.
     */
    ammo?: CpredAmmoProfile | null;
    /**
     * Trucizna rozsmarowana na ostrzu (etap 59b), już przebrana za nabój
     * (`cpredCoatingAmmoProfile`) i już sprawdzona z zegarem przez wołającego.
     * Wygrywa z `ammo` przy ciosie samą bronią i nie pyta o dopasowanie do
     * magazynka — fiolka do żadnego nie pasuje i pasować nie musi.
     */
    coating?: CpredAmmoProfile | null;
    /**
     * Attachments bolted to this row, resolved from the catalogue (stage 31).
     * The planner reads what they change; it never goes looking for them.
     */
    attachments?: readonly CpredAttachmentProfile[];
    /**
     * The weapon `request.attachmentId` names, resolved by the caller — the
     * launcher's own range table, the bayonet's own damage. Required whenever
     * the request names an attachment, and refused when it is missing: a shot
     * with a weapon nobody resolved is a shot with no rules.
     */
    secondary?: ResolvedWeapon | null;
    /**
     * The round loaded in that bolted-on weapon (02.09), looked up by the caller
     * for the same reason `ammo` is. Absent means the launcher is holding
     * ordinary ammunition — which is what *every* underbarrel held until this
     * field existed, and the reason smoke and gas could not be fired from one.
     */
    secondaryAmmo?: CpredAmmoProfile | null;
    /**
     * Granaty na karcie strzelca (29.10.2026) — z katalogu wołającego, jak
     * `resolved`. Stoją poza limitem rąk, więc bez tego pola pierwszy na liście
     * granat „trzymałby” w rękach miejsce broni domyślnej.
     */
    outsideHands?: CpredOutsideHands;
  },
  target: CpredAttackTarget & {
    tokenId?: string;
    coverId?: number;
    vehicleId?: string;
    window?: VehicleWindowSide;
  },
  /**
   * Modifiers the world imposes — being Held is −2 (stage 14d). Server-filled:
   * a client must not be able to declare its own (`CpredRollContext`).
   */
  context: CpredAttackContext = {},
): { ok: true; plan: CpredAttackPlan } | { ok: false; error: CpredAttackProblem } {
  if (typeof request !== 'object' || request === null) return { ok: false, error: 'BAD_REQUEST' };
  const mode: CpredAttackMode = (CPRED_ATTACK_MODES as readonly string[]).includes(request.mode)
    ? request.mode
    : 'single';

  const modifier = request.modifier ?? 0;
  if (!isInteger(modifier) || Math.abs(modifier) > CPRED_SITUATIONAL_MODIFIER_LIMIT) {
    return { ok: false, error: 'BAD_MODIFIER' };
  }
  const luckSpent = request.luckSpent ?? 0;
  if (!isInteger(luckSpent) || luckSpent < 0) return { ok: false, error: 'BAD_REQUEST' };
  if (luckSpent > data.luckCurrent) return { ok: false, error: 'NOT_ENOUGH_LUCK' };
  if (!isInteger(target.metres) || target.metres < 0) return { ok: false, error: 'BAD_REQUEST' };
  const reachMetres = target.reachMetres ?? target.metres;
  if (!isInteger(reachMetres) || reachMetres < 0) return { ok: false, error: 'BAD_REQUEST' };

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
    return { ok: false, error: 'UNKNOWN_ATTACHMENT' };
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

  // „Dopóki w ramach Akcji nie usuniesz usterki, broń nie nadaje się do użytku"
  // (s. 244). Checked on the host row and only for a shot with the host weapon:
  // a jammed rifle is a jammed rifle, but the grenade launcher bolted under it
  // has its own mechanism and no quality of its own to fail — nothing in the
  // rules ties the two, and refusing the launcher would take away the one thing
  // still worth doing with the gun.
  if (hostRow.jammed === true && !firedWith) return { ok: false, error: 'WEAPON_JAMMED' };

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
  if (handsProblem === 'shield') return { ok: false, error: 'SHIELD_TWO_HANDED' };
  if (handsProblem === 'armEmp') return { ok: false, error: 'ARM_EMP_OFF' };

  const grenade = !firedWith && cpredThrowsFromStock(hostRow, weapon.resolved);
  // Etap 79e1: cyberbroni się nie dobywa — w ręce potrzebuje tylko wolnej dłoni.
  if (cpredIsChromeWeaponRow(hostRow)) {
    // Etap 79g2 (G2): wszczep wyłączony EMP (sam albo z podstawą) nie strzela.
    if (cpredChromeWeaponEmpOff(data, hostRow)) return { ok: false, error: 'CHROME_EMP_OFF' };
    if (!cpredChromeWeaponReady(data, hostRow, weapon.outsideHands)) {
      return { ok: false, error: 'CHROME_HANDS_BUSY' };
    }
  } else if (!grenade && !cpredWeaponInHands(data, hostRow.id, weapon.outsideHands)) {
    return {
      ok: false,
      error:
        cpredDrawnWeapons(data, weapon.outsideHands).length === 0
          ? 'WEAPON_HOLSTERED'
          : 'WEAPON_NOT_DRAWN',
    };
  }

  // A hand is busy holding somebody: two-handed weapons are out for both sides
  // of a Hold, whatever the sheet says about extra arms (s. 176).
  if (context.grappled === true && resolved?.hands === 2) {
    return { ok: false, error: 'GRAPPLE_TWO_HANDED' };
  }

  // What is *in* the gun outranks what is in front of it: „naboje … należy
  // dopasować do rodzaju używanej broni" (s. 344), and a round that does not fit
  // never leaves the barrel, wall or no wall.
  if (ammo && !coating && !ammoFitsWeapon(ammo, resolved)) {
    return { ok: false, error: 'AMMO_MISMATCH' };
  }

  // „Jeśli próbuje jej użyć osoba bez tej cyborgizacji, z powodów bezpieczeństwa
  // amunicja inteligentna nie wystrzeli po pociągnięciu za spust" (s. 347).
  //
  // A refusal from stage 31 and prose before it — not because the rule changed,
  // but because until 23a the sheet had no chrome to check and refusing would
  // have been guessing. `smart.requires` is the round's own sentence about what
  // it needs, so a GM's own round with the same field is enforced the same way.
  // Etap 79g2 (G2): Złącze smartguna wyłączone EMP nie prowadzi pocisku ani dodatku.
  const installedCyberware = cpredWorkingCyberware(data).map((piece) => piece.name);
  if (ammo?.smart?.requires && !hasRequiredCyberware([ammo.smart.requires], installedCyberware)) {
    return { ok: false, error: 'AMMO_NEEDS_CYBERWARE' };
  }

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
    return { ok: false, error: 'NO_LINE_OF_FIRE' };
  }
  // A fence is not a wall (stage 42a): the eye and the round go through it, an
  // arm does not. After the line of fire, so masonry keeps its own refusal, and
  // before the reach, for the reason the wall comes first. `melee` is already
  // false for a thrown blade — letting go of it makes it ranged (s. 177).
  if (melee && context.reachBlocked === true) {
    return { ok: false, error: 'MELEE_BLOCKED' };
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
    return { ok: false, error: 'TARGET_BEHIND_COVER' };
  }
  // Suppressive fire sprays an area rather than an object, and an object cannot
  // be made to keep its head down.
  if ((target.cover === true || target.vehicle !== undefined) && mode === 'suppressive') {
    return { ok: false, error: 'COVER_NOT_SUPPRESSIBLE' };
  }

  // Reach and range: the map decides whether this attack is possible at all.
  if (melee && reachMetres > CPRED_MELEE_REACH_M) {
    return { ok: false, error: 'MELEE_OUT_OF_REACH' };
  }
  if (!melee && mode !== 'suppressive' && !rangeDv) {
    // A ranged weapon with no range table is a hand-typed row; without the
    // table there is no DV to shoot against. For a throw it means the caller
    // did not hand over the Grenade Launcher line.
    return { ok: false, error: 'UNKNOWN_WEAPON' };
  }
  // „Maksymalny zasięg rzutu to 25 m" (s. 177) — a ceiling the DV table does not
  // express, because the table is the launcher's and a launcher outreaches an arm.
  if (maxRangeM !== undefined && mode !== 'suppressive' && target.metres > maxRangeM) {
    return { ok: false, error: 'OUT_OF_RANGE' };
  }
  if (melee && mode !== 'single') return { ok: false, error: 'BAD_REQUEST' };

  // Fire modes are a property of the weapon type, and both cost ten rounds.
  if (mode === 'autofire' && !resolved?.autofire) return { ok: false, error: 'NO_AUTOFIRE' };
  if (mode === 'suppressive' && resolved?.suppressive !== true) {
    return { ok: false, error: 'NO_SUPPRESSIVE' };
  }
  // Nothing let go of has a fire mode. Checked *after* the two above so that a
  // grenade asked for a burst hears „ta broń nie ma ognia ciągłego" rather than
  // a bare „nieprawidłowe żądanie" — the weapon is the reason, not the request.
  if (thrown && mode !== 'single') return { ok: false, error: 'BAD_REQUEST' };
  // „Gdy strzelasz amunicją śrutową, wykonujesz 1 atak dystansowy" (s. 174) —
  // one attack, one cone. A burst of shot has no rule and no DV table.
  if (spread && mode !== 'single') return { ok: false, error: 'AMMO_SINGLE_ONLY' };

  const ammoCost = attackAmmoCost(mode, row);
  if (ammoCost > 0 && row.ammoCurrent < ammoCost) return { ok: false, error: 'NOT_ENOUGH_AMMO' };

  // Which skill fires this attack: bursts always use „Ogień ciągły", anything
  // else uses the weapon type's skill (the sheet's row may name its own).
  const skillId = attackSkillId(mode, thrown, resolved, request, context);
  const skill = skillId ? registry.skills.find((entry) => entry.id === skillId) : undefined;
  if (!skill) return { ok: false, error: 'UNKNOWN_SKILL' };

  // An object has neither a head nor hands, so the −8 and the effects of an
  // aimed shot are simply off for cover and for a patch of ground — silently,
  // because the bar keeps the shooter's last choice armed and refusing the shot
  // over it would be noise.
  //
  // The same silence covers shot: „Bronią załadowaną amunicją śrutową nie można
  // Celować" (s. 174) is a fact about the load, not a mistake in the request.
  //
  // Melee is *not* excluded: „Wykonujesz pojedynczy … atak Dystansowy lub
  // Wręcz, z modyfikatorem -8" (s. 170) — a machete may be aimed at a head.
  const aimedAt: CpredAimPoint | undefined =
    request.aimedAt !== undefined &&
    canAimInMode(mode) &&
    ammo?.noAim !== true &&
    target.cover !== true &&
    target.point !== true &&
    target.vehicle === undefined
      ? request.aimedAt
      : undefined;
  // Słaby punkt pojazdu (s. 191): „pojedynczy strzał lub atak bronią białą”,
  // nie szyba i nie śrut (`noAim`). Poza tym pole przepada po cichu, jak wyżej.
  const aimsAtCar =
    target.vehicle !== undefined &&
    target.vehicle.window !== true &&
    canAimInMode(mode) &&
    ammo?.noAim !== true;
  // Koło (24.11) — ta sama brama co słaby punkt, plus koło do przestrzelenia.
  const wheel = request.wheel === true && aimsAtCar && (target.vehicle?.wheelsLeft ?? 0) > 0;
  const weakSpot = request.weakSpot === true && aimsAtCar && !wheel;
  const aimed = aimedAt !== undefined || weakSpot || wheel;
  const location: CpredHitLocation = aimedAt ? hitLocationForAim(aimedAt) : 'body';

  // „każdy … otrzymuje 3k6 obrażeń" — a shell's damage is the shell's, not the
  // gun's, and it does not care what the sheet's row says the shotgun does.
  const damage =
    mode === 'autofire'
      ? CPRED_AUTOFIRE_DAMAGE
      : spread
        ? spread.damage
        : attackDamageNotation(
            row,
            // Etap 39: BC **jak teraz** — obrażenia wręcz idą z tabeli BC
            // (s. 176), więc obniżona Budowa Ciała bije słabiej.
            cpredEffectiveStats(data),
            weaponTypeId,
            // Etap 79g2: cyberręka wyłączona EMP nie podnosi szczebla pięści.
            hasCyberarm(cpredWorkingCyberware(data)),
          );
  if (mode !== 'suppressive') {
    const parsed = parseRollNotation(damage);
    if (!parsed.ok || !parsed.formula.terms.some((term) => term.kind === 'dice')) {
      return { ok: false, error: 'BAD_DAMAGE' };
    }
  }

  const spreadDvTable = spread ? cpredSpreadDvTable(spread, rangeDv) : undefined;
  const dvResult = attackDv(
    mode,
    melee,
    {
      rangeDv,
      autofire: resolved?.autofire,
      ...(spreadDvTable ? { spreadDvTable } : {}),
    },
    target,
  );
  if (dvResult === 'OUT_OF_RANGE') return { ok: false, error: 'OUT_OF_RANGE' };

  // Modifier breakdown, in the order the rules apply it.
  const wound = cpredSheetWoundCondition(data);
  const state = wound.state;
  const statId = skill.stat;
  const breakdown: RollBreakdownEntry[] = [
    {
      label: `${CPRED_STAT_LABELS[statId].name} (${CPRED_STAT_LABELS[statId].abbr})`,
      value: data.stats[statId],
      kind: 'stat',
    },
    // Etap 39: efekty czasowe własnymi wierszami, jak w planerze Testów —
    // „REF 8 · Lisz −3" zamiast cichej ósemki, która strzela za piątkę.
    // Etap 59a: ta sama funkcja niesie wszczepy i podłączony egzoszkielet.
    ...cpredStatModifierRows(data, statId).map((row) => ({
      label: row.label,
      value: row.value,
      kind: 'situational' as const,
    })),
    attackSkillRow(data, skill),
  ];
  // „Gdy atakujesz za pomocą broni doskonałej jakości, dodajesz +1 do Testów
  // ataku" (s. 244). Read off the weapon actually being fired, so a shot from
  // the launcher under an excellent rifle does not borrow the rifle's +1: the
  // quality belongs to the gun somebody bought, not to what is bolted under it.
  if (resolved?.quality === 'excellent') {
    breakdown.push({
      label: CPRED_EXCELLENT_LABEL,
      value: CPRED_EXCELLENT_ATTACK_BONUS,
      kind: 'situational',
    });
  }
  // „Modyfikator pancerza: −2 REF, ZW i RUCH" (s. 185). An attack is a Check on
  // one of exactly the two Stats the column names, so the jacket is felt here
  // before anything else the shot picks up.
  const armorPenalty = cpredArmorStatPenalty(data.armor, statId, cpredEffectiveStats(data)[statId]);
  if (armorPenalty !== 0) {
    breakdown.push({
      label: CPRED_ARMOR_PENALTY_LABEL,
      value: armorPenalty,
      kind: 'situational',
    });
  }
  // Kara za rany razem z tym, co ją zawiesza (Stym, Edytor bólu) — ta sama
  // funkcja co w planerze Testów, żeby atak i Test nie liczyły jej dwojako.
  breakdown.push(...cpredWoundPenaltyRows(wound));
  // „Za 3 punkty dodajesz +1 do każdego wykonywanego Ataku" (s. 146). Read off
  // the sheet rather than passed in, so the client's preview and the server's
  // verdict reach the same number without a context object between them.
  const awareness = cpredSheetCombatAwareness(data, registry);
  if (awareness.attack > 0) {
    breakdown.push({
      label: `Precyzyjny atak ${awareness.attack}`,
      value: awareness.attack,
      kind: 'situational',
    });
  }
  // Stage 31: „Celownik noktowizyjny … zmniejsza do zera modyfikatory ujemne za
  // strzelanie do celu ukrytego w ciemności, dymie, mgle itp." (s. 343).
  //
  // Dropped rather than cancelled with a matching plus: the rulebook says the
  // penalty stops existing, and „Dym −4 · Noktowizor +4" on a card would be
  // arithmetic theatre. Only the *negative* ones go — a cloud somebody made
  // helpful stays helpful.
  //
  // Od 29.11.2026 to samo robi chrom w oku (Widzenie w ciemności/podczerwieni/UV,
  // s. 360), a ciemność i półmrok przy celu (`cpredDarknessModifiers`) dokłada
  // serwer z oświetlenia sceny — wcześniej rodzaj `obscurement` dawał tylko dym.
  //
  // Od 29.11.2026 (MG) liczy się tryb wzroku postaci: zeruje noktowizja
  // i termowizja, zwykłe widzenie nie — nawet z chromem w oku. Od etapu 85
  // postać musi mieć czym patrzeć w **tym** trybie: celownik na tej broni
  // (flaga `sightOn` na wierszu), chrom w oku albo gogle.
  const seesThroughObscurement = cpredSeesThroughObscurement(
    data,
    hostRow,
    attachments,
    context.sight,
  );
  for (const entry of context.modifiers ?? []) {
    const obscures = entry.kind === CPRED_OBSCUREMENT_KIND && entry.value < 0;
    if (seesThroughObscurement && obscures) continue;
    breakdown.push({ ...entry });
  }
  // Zasada domowa MG z 21.11.2026: strzał i rzut zza kierownicy jadącego auta.
  // Ręka zdjęta z kierownicy do broni dwuręcznej kosztuje dużo, jedna ręka na
  // pistolecie — mało. Wręcz bez kary (MG wyłączył ją wprost).
  if (context.drivingMoving === true && !melee) {
    breakdown.push(cpredDrivingAttackModifier(resolved?.hands ?? 1));
  }
  // What is bolted to the gun, when this shot earns it: the smartgun's flat +1
  // (chrome permitting) and the scope's conditional one. Both are decided here
  // rather than baked into the resolved weapon, because both conditions are
  // facts about *this shot* — see `attachmentAttackModifiers`.
  const attachmentRows = attachmentAttackModifiers(attachments, {
    metres: target.metres,
    single: mode === 'single',
    aimed,
    melee,
    cyberware: installedCyberware,
  });
  for (const entry of attachmentRows) breakdown.push(entry);
  // Etap 59a: chrom w oku — Celownik optyczny przy Celowaniu, Teleskop na
  // dystansie. Luneta, która w tym strzale dała swoje +1, wyłącza chrom z jej
  // `conflictsWith` („Nie kumuluje się z cyborgizacją Teleskop”, s. 344).
  const blockedChrome = melee
    ? []
    : attachments.flatMap((attachment) =>
        attachment.rangedBonus &&
        attachment.rangedBonus.bonus !== 0 &&
        attachmentRangedBonusApplies(attachment.rangedBonus, {
          metres: target.metres,
          single: mode === 'single',
          aimed,
        })
          ? (attachment.rangedBonus.conflictsWith ?? [])
          : [],
      );
  for (const row of cpredChromeAttackModifiers(data, {
    metres: target.metres,
    single: mode === 'single',
    aimed,
    melee,
    blockedBy: blockedChrome,
  })) {
    breakdown.push({ label: row.label, value: row.value, kind: 'situational' });
  }
  if (aimedAt) {
    breakdown.push({
      label: `Celowanie (${CPRED_AIM_POINT_LABELS[aimedAt].toLowerCase()})`,
      value: CPRED_AIMED_SHOT_PENALTY,
      kind: 'situational',
    });
  }
  if (weakSpot) {
    breakdown.push({
      label: CPRED_VEHICLE_WEAK_SPOT_LABEL,
      value: CPRED_VEHICLE_WEAK_SPOT_PENALTY,
      kind: 'situational',
    });
  }
  if (wheel) {
    breakdown.push({
      label: CPRED_VEHICLE_WHEEL_LABEL,
      value: CPRED_VEHICLE_WHEEL_PENALTY,
      kind: 'situational',
    });
  }
  if (modifier !== 0) {
    breakdown.push({ label: 'Modyfikator sytuacyjny', value: modifier, kind: 'situational' });
  }
  if (luckSpent > 0) {
    breakdown.push({ label: `Szczęście (${luckSpent} pkt)`, value: luckSpent, kind: 'luck' });
  }

  const modifierTotal = breakdown.reduce((sum, entry) => sum + entry.value, 0);
  const terms: RollTerm[] = [{ kind: 'dice', sign: 1, count: 1, sides: 10 }];
  if (modifierTotal !== 0) {
    terms.push({
      kind: 'modifier',
      sign: modifierTotal < 0 ? -1 : 1,
      value: Math.abs(modifierTotal),
    });
  }

  const band = melee || mode === 'suppressive' ? null : rangeBandFor(target.metres);
  // A fence's toll belongs to a shot with one line (stage 42b). A swing never gets
  // through the mesh, suppressive fire deals no damage, and a blast or a cone
  // measures a line per figure it reaches.
  const barrierSp =
    !melee &&
    !explosive &&
    !spread &&
    mode !== 'suppressive' &&
    (target.tokenId !== undefined || target.coverId !== undefined || target.vehicleId !== undefined)
      ? Math.max(0, Math.round(context.barrierSp ?? 0))
      : 0;
  // „Militech »Ronin« · granatnik podwieszany → Bandyta": the host still names
  // the object being held, because that is the row on the sheet and the thing
  // somebody has to reload.
  const weaponLabel = firedWith ? `${hostRow.name} · ${firedWith.name}` : row.name;
  const title =
    mode === 'single'
      ? `${weaponLabel} → ${target.name}`
      : `${weaponLabel} → ${CPRED_ATTACK_MODE_LABELS[mode].toLowerCase()}`;

  return {
    ok: true,
    plan: {
      title,
      formula: { terms },
      breakdown,
      modifierTotal,
      woundState: state,
      luckSpent,
      attack: {
        mode,
        modeLabel: CPRED_ATTACK_MODE_LABELS[mode],
        weaponRowId: row.id,
        weaponName: row.name,
        melee,
        damage,
        location,
        aimed,
        ...(aimedAt ? { aimedAt } : {}),
        targetName: target.name,
        ...(target.tokenId ? { targetTokenId: target.tokenId } : {}),
        ...(target.coverId !== undefined ? { targetCoverId: target.coverId } : {}),
        ...(target.vehicleId !== undefined ? { targetVehicleId: target.vehicleId } : {}),
        ...(target.vehicleId !== undefined && target.window ? { targetWindow: target.window } : {}),
        ...(weakSpot ? { vehicleWeakSpot: true as const } : {}),
        ...(wheel ? { vehicleWheel: true as const } : {}),
        metres: target.metres,
        rangeLabel: band ? rangeBandLabel(band) : null,
        dv: dvResult.dv,
        dvSource: dvResult.source,
        ...(mode === 'autofire' && resolved?.autofire
          ? { autofireMax: resolved.autofire.max }
          : {}),
        ...(thrown ? { thrown: true as const } : {}),
        ...(halvesArmor ? { halvesArmor: true as const } : {}),
        ...(ignoresArmor ? { ignoresArmor: true as const } : {}),
        ...(barrierSp > 0 ? { barrierSp } : {}),
        ...(awareness.ignoresFumble ? { ignoresFumble: true as const } : {}),
        ...(awareness.weakSpot > 0 ? { weakSpot: awareness.weakSpot } : {}),
        ...(explosive ? { blastSideM: CPRED_BLAST_SIDE_M } : {}),
        ...(ammo ? { ammo } : {}),
        ...(spread ? { coneRangeM: spread.coneRangeM } : {}),
        ...(spreadDvTable ? { coneDvTable: spreadDvTable } : {}),
        statId,
        ...(firedWith ? { attachmentId: firedWith.id, attachmentName: firedWith.name } : {}),
        ammoCost,
        ammoBefore: row.ammoCurrent,
        ammoAfter: row.ammoCurrent - ammoCost,
        ...(row.ammoMax > 0 ? { ammoMax: row.ammoMax } : {}),
      },
    },
  };
}
