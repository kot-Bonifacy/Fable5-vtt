import type { VehicleWindowSide } from '../../../chase.js';
import type { RollBreakdownEntry, RollFormula } from '../../../dice.js';
import type { CpredAmmoProfile } from '../ammo.js';
import type { CpredAttachmentProfile } from '../attachments.js';
import { CPRED_EMP_ARM_REFUSAL, CPRED_EMP_OFF_REFUSAL } from '../chromeemp.js';
import type { RangeDvTable, ResolvedWeapon } from '../compendium.js';
import { CPRED_CHROME_HANDS_BUSY_REFUSAL } from '../cyberweapons.js';
import type { CpredAimPoint, CpredHitLocation } from '../locations.js';
import type { CpredSightUser } from '../nightsight.js';
import { CPRED_SITUATIONAL_MODIFIER_LIMIT, type CpredWoundState } from '../rolls.js';
import { CPRED_SHIELD_TWO_HANDED_REFUSAL, type CpredOutsideHands } from '../sheet/hands.js';
import type { CpredWeaponRow } from '../sheet/rows.js';
import type { CpredStatId } from '../stats.js';
import {
  CPRED_HOLSTERED_REFUSAL,
  CPRED_JAM_REFUSAL,
  CPRED_MELEE_REACH_M,
  CPRED_NOT_DRAWN_REFUSAL,
  type CpredAttackMode,
} from './modes.js';

/** What the client asks the server to resolve. Distance is never sent — it is measured. */
export interface CpredAttackRequest {
  /** Weapon row on the attacker's sheet. */
  weaponRowId: string;
  mode: CpredAttackMode;
  /** Skill to roll with, when the weapon row carries no compendium type. */
  skillId?: string;
  /**
   * Aimed Shot (s. 170): −8 to hit, one attack, the whole Action. Absent means
   * an ordinary attack, which „zawsze trafia w ciało".
   */
  aimedAt?: CpredAimPoint;
  modifier?: number;
  luckSpent?: number;
  /**
   * Fire anyway, with a cover standing in the way (stage 16c).
   *
   * The rules do not have this button — cover either stops the round or it is
   * not cover (s. 179) — so it is deliberately an explicit, per-shot decision
   * rather than a setting: the card names the car, and somebody at the table
   * says „he leaned out". Without the flag the planner refuses, which is what
   * keeps „I forgot the car was there" from ever happening silently.
   */
  ignoreCover?: boolean;
  /**
   * Fire the weapon bolted onto this row instead of the row itself (stage 31).
   *
   * A bayonet, an underbarrel launcher and an underbarrel shotgun are one
   * object with two ways to hurt somebody — „Trzymaną oburącz broń można
   * wykorzystać jako Granatnik z tylko jednym granatem w magazynku" (s. 343) —
   * so the choice is a field on the attack rather than a second weapon row. The
   * caller resolves which weapon that is; the planner is handed it, exactly as
   * it is handed the Grenade Launcher line for a throw.
   */
  attachmentId?: string;
  /**
   * Throw this row rather than use it normally (stage 16d) — „Rzut przedmiotem".
   *
   * Redundant for a grenade, whose weapon *type* is thrown by definition; it
   * exists for the knife, the brick and the chair, which are ordinary rows until
   * somebody decides to let go of one. The DV then comes off the Grenade
   * Launcher line whatever the object is (s. 177), which is why the caller has
   * to supply `throwProfile` — that line lives in the compendium.
   */
  thrown?: boolean;
  /**
   * Celowanie w słaby punkt pojazdu (s. 191, etap 65d1): pojedynczy strzał
   * albo cios bronią białą w auto, −8, obrażenia po OB ×2. Poza autem jako
   * celem pole przepada po cichu, jak Celowanie w osłonę.
   */
  weakSpot?: boolean;
  /**
   * Celowanie w koło auta (zasada domowa 24.11): jak słaby punkt — pojedynczy
   * strzał albo cios bronią białą, −8 — ale trafienie przestrzeliwuje koło
   * zamiast bić w kadłub. Przepada po cichu, gdy auto nie ma już kół do
   * przestrzelenia albo cel to nie auto; wygrywa ze słabym punktem.
   */
  wheel?: boolean;
}

/** The target's side, as the server measured and read it. */
export interface CpredAttackTarget {
  name: string;
  /** Whole metres between the two tokens (see `metresForRules`). */
  metres: number;
  /**
   * Whole metres an arm has to cover (`reachMetresBetweenTokens`, #24) — the
   * diagonal neighbour is one square away, not 2,83 m. Only the melee reach reads
   * it; absent (a cover, a patch of ground) it is `metres`.
   */
  reachMetres?: number;
  /**
   * Stand-in DV from the defender's sheet. Absent for a statist token, which
   * falls back to the everyday DV.
   */
  evasionDv?: number;
  /**
   * This target is a cover, not a person (stage 16c).
   *
   * An object does not dodge, does not wear armour and cannot be shot in the
   * head, so the three things that follow from being a person are switched off
   * — but everything else (the range table, the ammunition, the turn budget)
   * is the ordinary attack, which is the reason cover is a *target* here rather
   * than a second event.
   */
  cover?: boolean;
  /**
   * This target is a patch of ground, not a person (stage 16d).
   *
   * „twój cel (pole 2x2 metry, nie osoba) jest środkiem tego obszaru" (s. 174):
   * a grenade is aimed at a square, and the square neither dodges nor has a head,
   * so it switches the same three things off as a cover does. What it keeps is
   * the range table — a badly thrown grenade is badly thrown at a distance.
   */
  point?: boolean;
  /**
   * Ten cel to pojazd albo jego szyba (etap 65d1, s. 191). Pojazd nie robi
   * uników i nie ma głowy — jak osłona — ale wolno w niego Celować w słaby
   * punkt, a cios bronią białą zależy od tego, czy auto jedzie: w jadące
   * PT 13, w stojące trafia zawsze.
   */
  vehicle?: { moving: boolean; window?: boolean; wheelsLeft?: number };
}

/** Cel w planerze: opis serwera i adres, pod który karta pośle obrażenia. */
export interface CpredPlannedTarget extends CpredAttackTarget {
  tokenId?: string;
  coverId?: number;
  vehicleId?: string;
  window?: VehicleWindowSide;
}

/** Broń w planerze — wszystko, co wołający odczytał już z katalogu. */
export interface CpredAttackWeapon {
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
}

export type CpredAttackProblem =
  | 'BAD_REQUEST'
  | 'BAD_MODIFIER'
  | 'NOT_ENOUGH_LUCK'
  | 'UNKNOWN_WEAPON'
  | 'UNKNOWN_SKILL'
  | 'BAD_DAMAGE'
  | 'NO_AUTOFIRE'
  | 'NO_SUPPRESSIVE'
  | 'OUT_OF_RANGE'
  | 'MELEE_OUT_OF_REACH'
  | 'MELEE_BLOCKED'
  | 'RANGED_WEAPON_IN_MELEE'
  | 'NOT_ENOUGH_AMMO'
  | 'GRAPPLE_TWO_HANDED'
  | 'SHIELD_TWO_HANDED'
  | 'NO_LINE_OF_FIRE'
  | 'TARGET_BEHIND_COVER'
  | 'COVER_NOT_SUPPRESSIBLE'
  | 'AMMO_MISMATCH'
  | 'AMMO_SINGLE_ONLY'
  | 'AMMO_NEEDS_CYBERWARE'
  | 'UNKNOWN_ATTACHMENT'
  | 'WEAPON_JAMMED'
  | 'WEAPON_NOT_DRAWN'
  | 'WEAPON_HOLSTERED'
  | 'CHROME_HANDS_BUSY'
  | 'CHROME_EMP_OFF'
  | 'ARM_EMP_OFF';

/** Everything the chat card needs to explain a hit — and to offer the damage roll. */
export interface CpredAttackMeta {
  mode: CpredAttackMode;
  modeLabel: string;
  weaponRowId: string;
  weaponName: string;
  melee: boolean;
  /** Damage notation rolled on a hit; a burst always rolls 2k6. */
  damage: string;
  /** Which armor the hit has to get through, and whether the ×2 applies. */
  location: CpredHitLocation;
  /**
   * True when this was an Aimed Shot — the −8 was paid and the Action is spent.
   * Kept beside `aimedAt` because the turn budget only asks the yes/no half.
   */
  aimed: boolean;
  /**
   * What was aimed at, when it was an Aimed Shot. A leg and a held item both
   * resolve against `location: 'body'`, and their consequences land when the
   * damage is applied — so the card has to carry which one it was.
   */
  aimedAt?: CpredAimPoint;
  targetName: string;
  /**
   * Target token, so „Obrażenia" can pre-select it in stage 15's controls.
   * Absent when the shot is aimed at a cover (stage 16c).
   */
  targetTokenId?: string;
  /**
   * The figure that fired, so the damage roll can find a shooter who has no
   * sheet (stage 16b). A character is found by its weapon row; a statist has
   * nothing to be found by, and „Obrażenia" was missing from its card for as
   * long as this field was.
   *
   * Server-filled, like every other address on this card: the token is read off
   * the attack that actually happened, never off the client's word for it.
   */
  attackerTokenId?: string;
  /**
   * Konto netrunnera, który strzelił z urządzenia przejętego węzła (#38, 29.09).
   *
   * Żeton wieżyczki nie ma właściciela i mieć go nie będzie (26d: uprawnieniem
   * jest węzeł), więc bez tego pola „Obrażenia" za strzał netrunnera rzucał
   * wyłącznie MG. Wypełnia serwer; strzały Demona i strefy go nie mają.
   */
  operatorUserId?: string;
  /** Cover being shot at instead of a token (stage 16c). */
  targetCoverId?: number;
  /** Auto na scenie pościgu (`SceneVehicle.id`) zamiast figury (etap 65d1). */
  targetVehicleId?: string;
  /** Szyba kuloodporna tej burty auta — cel zamiast pasażera za nią (65d1). */
  targetWindow?: VehicleWindowSide;
  /** Celowanie w słaby punkt pojazdu (s. 191): −8 w rzucie, obrażenia po OB ×2. */
  vehicleWeakSpot?: true;
  /** Celowanie w koło (24.11): −8 w rzucie, trafienie przestrzeliwuje koło. */
  vehicleWheel?: true;
  metres: number;
  /** „13–25 m", or null for melee and suppressive fire. */
  rangeLabel: string | null;
  /**
   * DV the roll is measured against; null for suppressive fire, whose DV is
   * the attacker's own total.
   */
  dv: number | null;
  dvSource:
    | 'range'
    | 'autofire'
    | 'evasion'
    | 'everyday'
    | 'suppressive'
    | 'spread'
    /** Cios w jadący pojazd — PT 13 (s. 191). */
    | 'vehicle-moving'
    /** Cios w stojący pojazd trafia zawsze (s. 191) — PT 0. */
    | 'vehicle-still';
  /** Cap of the burst multiplier, present for `mode: 'autofire'`. */
  autofireMax?: number;
  /** Thrown by hand rather than fired (stage 16d). */
  thrown?: boolean;
  /**
   * Only half the defender's armour stops this hit, rounded up (s. 176, 178).
   *
   * Decided here rather than where the damage lands, for the reason `ammo` is:
   * the card is applied long after the swing, and „was this a blade?" has to be
   * the answer for the attack that happened. A thrown blade is not one — „przy
   * takim ataku rozpatruje się pełną OB pancerza" (s. 177).
   */
  halvesArmor?: boolean;
  /** The target's own armour does not count (Kły psa) — same rail as `halvesArmor`. */
  ignoresArmor?: boolean;
  /**
   * SP of the barriers this shot passed through on its way to the target (stage
   * 42b) — taken off the damage before the target's armour.
   *
   * Measured by the server at the moment of the shot and carried by the card, for
   * the reason `halvesArmor` is: „Zastosuj" comes long after, and by then the
   * target may have walked round the fence. Absent for a swing (it cannot reach
   * through a barrier at all) and for an area, whose every target has its own
   * line and its own number (`RollAreaTarget.barrierArmor`).
   */
  barrierSp?: number;
  /**
   * A natural 1 on this Test costs nothing (stage 30a) — the Solo has 4 points
   * in „Wyjście z opresji" (s. 146). Read straight off the sheet by the
   * planner, and read again by whoever rolls: the flag has to be decided before
   * the die falls, unlike everything else on this card.
   */
  ignoresFumble?: true;
  /**
   * Damage „Wykrycie słabości" adds before armour, when this hit earned it
   * (stage 30a, s. 146).
   *
   * The planner puts the Solo's whole allocation here; the **server** clears it
   * unless this is the first successful Attack of the Round, because „pierwszym
   * udanym Atakiem w Rundzie" is state of the fight and the sheet cannot know
   * it. A client's word for it is never taken — same rail as `halvesArmor`.
   */
  weakSpot?: number;
  /**
   * The round in the magazine (stage 16g), carried whole rather than by id.
   *
   * The chat card is read long after the shot, „Zastosuj" runs on a different
   * event, and the catalogue may have been edited in between — so the effects
   * that decide the hit travel *with* the hit, exactly as the Critical Injury's
   * machine flags travel with the wound (14e).
   */
  ammo?: CpredAmmoProfile;
  /**
   * Reach of the shotgun's cone in metres, when this shot spreads (s. 174).
   * Present only for spread ammunition; the server measures who stands in it.
   */
  coneRangeM?: number;
  /**
   * DV per range band for everybody in that cone (`cpredSpreadDvTable`, house
   * rule 28.11.2026): the one roll is held against the band of each figure's own
   * distance. `dv` above is this table read at the figure that was aimed at.
   */
  coneDvTable?: RangeDvTable;
  /**
   * Stat the roll was made with. Carried because the scatter of a missed charge
   * is measured against it (stage 16d) and reading it back off the breakdown's
   * label would mean parsing „Zręczność (ZW)" at the other end.
   */
  statId: CpredStatId;
  /**
   * This attack goes off over an area (stage 16d). The side is carried rather
   * than assumed so a card written today still reads right if the catalogue
   * ever grows a bigger charge.
   */
  blastSideM?: number;
  /**
   * The attachment this shot was fired *with* (stage 31) — the bayonet, the
   * underbarrel launcher, the underbarrel shotgun.
   *
   * Carried whole rather than by id for the reason `ammo` is: the card is read
   * long after the swing, and „which weapon was this" has to keep answering
   * after somebody edits the catalogue.
   */
  attachmentId?: string;
  attachmentName?: string;
  /** Rounds this attack spends. */
  ammoCost: number;
  ammoBefore: number;
  ammoAfter: number;
  /**
   * How much the magazine holds. Carried because the card's „magazynek 29/40"
   * promises capacity, and capacity cannot be reconstructed from the rounds
   * spent: `ammoCost + ammoAfter` is only the same number while the weapon
   * started full. Optional, so cards written before this field still render.
   */
  ammoMax?: number;
}

/** A planned attack: the roll to make, plus everything needed to judge it. */
export interface CpredAttackPlan {
  title: string;
  formula: RollFormula;
  breakdown: RollBreakdownEntry[];
  modifierTotal: number;
  woundState: CpredWoundState;
  luckSpent: number;
  attack: CpredAttackMeta;
}

/**
 * What the attacker's situation adds to the roll, and what it forbids
 * (stage 14d). Both halves come from combat state the server owns.
 */
export interface CpredAttackContext {
  /** Named entries spliced into the breakdown, e.g. „Trzymanie −2". */
  modifiers?: readonly RollBreakdownEntry[];
  /**
   * The attacker is in a Hold: „Żadna z Trzymających się Postaci nie może
   * wykorzystywać broni dwuręcznych, nawet jeśli te Postacie mają więcej niż
   * dwie ręce" (s. 176).
   */
  grappled?: boolean;
  /**
   * The attacker sits behind the wheel of a moving vehicle (speed above 0) and
   * has no interface plugs (zasada domowa MG z 21.11.2026, zastępuje odmowę
   * broni dwuręcznej z etapu 65c): a ranged or thrown attack pays
   * `CPRED_DRIVING_ONE_HANDED_PENALTY` with a one-handed weapon and
   * `CPRED_DRIVING_TWO_HANDED_PENALTY` with a two-handed one. Melee pays
   * nothing. The server leaves it out for a mounted weapon.
   */
  drivingMoving?: boolean;
  /**
   * Is the straight line to the target free of walls, shut doors and — from
   * stage 16c — cover (stage 16b)?
   *
   * Measured by the server, which is the only side that holds the geometry: the
   * walls never reach a client (18a), so a preview on the sheet cannot know and
   * deliberately leaves this `undefined`, which means „do not judge it here".
   * Only an explicit `false` refuses the attack.
   */
  lineOfFire?: boolean;
  /**
   * Something that stops a body stands between the two figures (stage 42a) — a
   * barrier, a shut gate, a closed window. Filled in by the server alone, like
   * `lineOfFire`, and read only for a swing: a fence stops an arm, not a bullet.
   */
  reachBlocked?: boolean;
  /**
   * SP of the barriers on the line to the target (stage 42b). Filled in by the
   * server alone, like `lineOfFire` — the walls never reach a client. The planner
   * refuses nothing because of it; it only puts the number on the card of a shot
   * that has one target.
   */
  barrierSp?: number;
  /**
   * Who is looking down this barrel (etap 86): a device or an NPC on a dark
   * scene switches its optics on by itself. Filled in by the server, which
   * alone knows the figure and the scene; absent means a player's character.
   */
  sight?: CpredSightUser;
  /**
   * A cover standing between the shooter and the target (stage 16c).
   *
   * Unlike `lineOfFire` this one is filled in on **both** sides, and that is
   * the difference between a wall and a car: covers travel to the client, so a
   * preview can see the obstacle coming and offer the choice before the dice
   * are picked up rather than after the refusal.
   *
   * `request.ignoreCover` is the one thing that gets past it.
   */
  cover?: { name: string; hpCurrent: number; hpMax: number };
  /**
   * The Grenade Launcher line of the range table, for anything thrown that is
   * not itself a grenade (stage 16d).
   *
   * Passed in rather than looked up because the rules put it in the catalogue —
   * „PT określasz, używając wiersza Granatnika w tabeli PT zasięgów" (s. 177) —
   * and the planner is not allowed to know the catalogue. Both sides fill it
   * from the same compendium, so the preview and the verdict agree.
   */
  throwProfile?: { rangeDv: RangeDvTable; skillId?: string };
}

/** Polish problem messages, shown next to the weapon that could not fire. */
export const CPRED_ATTACK_PROBLEM_MESSAGES: Record<CpredAttackProblem, string> = {
  BAD_REQUEST: 'Nieprawidłowe żądanie ataku.',
  BAD_MODIFIER: `Modyfikator musi mieścić się w zakresie ±${CPRED_SITUATIONAL_MODIFIER_LIMIT}.`,
  NOT_ENOUGH_LUCK: 'Nie masz tylu punktów Szczęścia.',
  UNKNOWN_WEAPON: 'Ta broń nie ma tabeli zasięgów — uzupełnij typ broni w kompendium.',
  UNKNOWN_SKILL: 'Nie wiem, jaką umiejętnością strzelać z tej broni.',
  BAD_DAMAGE: 'Obrażenia broni nie są poprawną notacją kości.',
  NO_AUTOFIRE: 'Ta broń nie ma ognia ciągłego.',
  NO_SUPPRESSIVE: 'Tą bronią nie poprowadzisz ognia zaporowego.',
  OUT_OF_RANGE: 'Cel jest poza zasięgiem tej broni.',
  MELEE_OUT_OF_REACH: `Do ataku wręcz cel musi być nie dalej niż ${CPRED_MELEE_REACH_M} m.`,
  MELEE_BLOCKED: 'Między wami stoi przeszkoda — wręcz przez nią nie sięgniesz.',
  RANGED_WEAPON_IN_MELEE: 'Tej broni nie użyjesz w zwarciu.',
  NOT_ENOUGH_AMMO: 'Za mało amunicji — przeładuj broń.',
  GRAPPLE_TWO_HANDED: 'W Trzymaniu nie można używać broni dwuręcznych.',
  SHIELD_TWO_HANDED: CPRED_SHIELD_TWO_HANDED_REFUSAL,
  NO_LINE_OF_FIRE: 'Cel za przeszkodą — nie masz linii strzału.',
  TARGET_BEHIND_COVER: 'Cel jest za osłoną — ostrzelaj osłonę albo strzelaj mimo niej.',
  COVER_NOT_SUPPRESSIBLE: 'Ogniem zaporowym nie zmusisz przedmiotu, żeby się schował.',
  AMMO_MISMATCH: 'Ten nabój nie pasuje do tej broni — zmień amunicję.',
  AMMO_SINGLE_ONLY: 'Tą amunicją strzelasz tylko pojedynczo.',
  AMMO_NEEDS_CYBERWARE: 'Ta amunicja nie wystrzeli bez wymaganej cyborgizacji.',
  UNKNOWN_ATTACHMENT: 'Nie ma takiego dodatku na tej broni.',
  WEAPON_JAMMED: CPRED_JAM_REFUSAL,
  WEAPON_NOT_DRAWN: CPRED_NOT_DRAWN_REFUSAL,
  WEAPON_HOLSTERED: CPRED_HOLSTERED_REFUSAL,
  CHROME_HANDS_BUSY: CPRED_CHROME_HANDS_BUSY_REFUSAL,
  CHROME_EMP_OFF: CPRED_EMP_OFF_REFUSAL,
  ARM_EMP_OFF: CPRED_EMP_ARM_REFUSAL,
};
