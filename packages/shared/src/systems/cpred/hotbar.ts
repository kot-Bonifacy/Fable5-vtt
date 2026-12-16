/**
 * What one figure can do this turn, as a row of slots (stage 16f).
 *
 * The action bar of the combat HUD is generated, never configured: it lists
 * what the selected token *is able to do* right now — its weapons with the fire
 * modes they actually offer, a reload when there is a magazine, and the handful
 * of catalogue actions worth a button. Nothing here is new rules. Every slot points
 * at machinery that already exists (`planCpredAttack`, `spendCpredTurn`,
 * `weapon:reload`), and the refusals it carries are the ones the server would
 * give anyway — said *before* the click instead of after it.
 *
 * Pure on purpose, and in `shared` rather than in the component, because „which
 * fire modes does this weapon have" and „does Powalony stop me running" are
 * rules questions. The UI's job is to draw nine boxes.
 */

import { CPRED_EMP_ARM_REFUSAL, CPRED_EMP_OFF_REFUSAL } from './chromeemp.js';
import { cpredWeaponAmmoCounted, loadedAmmoFor, type CpredAmmoProfile } from './ammo.js';
import {
  CPRED_ORDINARY_AMMO_LABEL,
  cpredAmmoLoadable,
  cpredAmmoStockByKind,
  cpredAmmoStockCount,
  cpredGrenadesOutsideHands,
  cpredStockAmmoId,
  cpredThrowsFromStock,
} from './ammostock.js';
import type {
  CpredArmorRow,
  CpredCharacterData,
  CpredGearRow,
  CpredWeaponRow,
} from './character.js';
import {
  cpredDrawnWeapons,
  cpredChromeWeaponEmpOff,
  cpredHandsRefusal,
  cpredShieldInHand,
  cpredWeaponInHands,
  cpredWeaponOutsideHands,
  CPRED_SHIELD_TWO_HANDED_REFUSAL,
} from './character.js';
import {
  fittedAttachmentsFor,
  resolveAttachmentWeapon,
  type CompendiumRegistry,
  type RangeDvTable,
  type ResolvedWeapon,
} from './compendium.js';
import type { CpredWeaponIcon } from './weaponicons.js';
import {
  attachmentSights,
  type CpredAttachmentProfile,
  type CpredScopeSight,
} from './attachments.js';
import {
  CPRED_VISION_MODE_LABELS,
  cpredCurrentVisionMode,
  cpredVisionModesAvailable,
  type CpredSightUser,
  type CpredVisionMode,
} from './nightsight.js';
import type { CpredChromeSheet } from './chromestats.js';
import {
  CPRED_ATTACK_MODE_LABELS,
  CPRED_ATTACK_MODE_SHORT,
  CPRED_AUTOFIRE_DAMAGE,
  CPRED_BURST_AMMO_COST,
  CPRED_HOLSTERED_REFUSAL,
  CPRED_JAM_REFUSAL,
  CPRED_NOT_DRAWN_REFUSAL,
  cpredSpreadDvTable,
  cpredUnarmedWeaponType,
  type CpredAttackMode,
} from './attacks.js';
import { cpredBareHandsIcon, unarmedDamage } from './barehands.js';
import { CPRED_CHROME_HANDS_BUSY_REFUSAL, cpredIsChromeWeaponRow } from './cyberweapons.js';
import { cpredRowWeapon } from './itemupgrade.js';
import { cpredActionBlock, cpredMovementBlock } from './statuses.js';
import type { TurnBudgetView } from '../../combat.js';
import { JUMP_COST_M } from '../../jump.js';
import { DEVICE_SENSE_CONE_DEG, NIGHT_SIGHT_RANGE_M, SENSE_CONE_DEG } from '../../lights.js';
import { formatMetres } from '../../measure.js';
import {
  CPRED_ACTION_GRAPPLE,
  CPRED_ACTION_HOLD,
  CPRED_ACTION_JUMP,
  CPRED_ACTION_RUN,
  CPRED_ACTION_BACKUP,
  CPRED_ACTION_COMBAT_AWARENESS,
  CPRED_ACTION_SCANNER,
  CPRED_ACTION_SNEAK,
  CPRED_ACTION_STABILIZE,
  CPRED_ACTION_STAND_UP,
  CPRED_ACTION_FIELD_REPAIR,
  CPRED_ACTION_SANDEVISTAN,
  cpredAction,
  type CpredActionCost,
} from './turn.js';
import {
  CPRED_SANDEVISTAN_BONUS,
  CPRED_SANDEVISTAN_PROBLEM_MESSAGES,
  type CpredSandevistanStatus,
} from './sandevistan.js';
import {
  CPRED_REPAIR_SKILL_FALLBACK_NAMES,
  cpredArmorRepairSkillId,
  cpredFieldRepairProblem,
} from './repair.js';
import { cpredFieldRepairMinutes } from './roleability.js';

/** One thing a token can attack with, whatever the numbers come from. */
export interface CpredWeaponOption {
  /** Weapon row on the sheet, or the statist's single synthesised row. */
  rowId: string;
  /**
   * The attachment this option fires *instead of* the row (stage 31), or null
   * for the weapon itself. A bayonet and the rifle it is bolted to share one
   * row, so the row id alone stops being an identity here — everything that
   * used to key on `rowId` has to carry this too.
   */
  attachmentId: string | null;
  name: string;
  resolved: ResolvedWeapon | null;
  /**
   * Obrażenia z wiersza karty (albo z broni przykręconej) — to, co kafel paska
   * pokazuje obok nazwy (etap 69). Brak = wołający nie zna wiersza.
   */
  damage?: string;
  /** Rounds left / magazine size; null for a weapon that counts none. */
  ammo: { current: number; max: number } | null;
  /** The round loaded, when it is anything but ordinary (stage 16g). */
  ammoProfile?: CpredAmmoProfile | null;
  /**
   * „Broń niskiej jakości … nie nadaje się do użytku" until the fault is
   * cleared (s. 244). Only ever true of a sheet row's own weapon: a statist has
   * no catalogue entry to be poor quality, and an attachment's weapon is built
   * from a type, which carries no quality either.
   */
  jammed?: boolean;
  /**
   * Etap 41: ta broń nie jest w rękach, więc slot jest wyszarzony — i dlaczego:
   * `holstered`, gdy ręce są puste i wystarczy ją dobyć (bez Akcji), `swap`,
   * gdy w ręku jest inna broń, a zamiana kosztuje Akcję (limit jednej broni,
   * 29.10.2026). Od tego zależy zdanie odmowy. Bijatyka, Sztuki walki i granaty
   * są zawsze pod ręką i tego pola nie dostają.
   *
   * `shield` (10.10.2026): broń dwuręczna przy tarczy w ręce.
   *
   * `handsBusy` (etap 79e1): cyberbroń w ręce, a obie ręce zajęte (broń
   * dwuręczna albo tarcza z bronią) — `cpredChromeWeaponReady`.
   */
  notDrawn?: 'holstered' | 'swap' | 'shield' | 'handsBusy' | 'armEmp' | 'empOff';
  /**
   * Broń dwuręczna przy tarczy, która mimo to stoi w rękach karty (05.11.2026):
   * domyślne „pierwsza broń z karty” nie pyta o tarczę. Odmowa zostaje
   * (`notDrawn: 'shield'`), ale slot nie znika z paska — karta pokazuje ją
   * w „Rękach”, więc pasek ma pokazać ją z powodem, a nie zgubić.
   */
  heldBlocked?: true;
  /**
   * Etap 46c: naboje rodzaju z magazynka leżące w ekwipunku — `null`, gdy
   * karta nie liczy amunicji („bez dna”) albo broń nie ma kalibru.
   */
  stock?: number | null;
  /**
   * Rodzaj naboju, który przeładowanie weźmie zamiast bieżącego, gdy bieżącego
   * w ekwipunku nie ma, a inny pasujący leży (17.10). Strzelba ustawiona na
   * zwykłą, a w plecaku dziesięć śrutowych, odmawiała „Nie masz amunicji”.
   */
  stockSwap?: { ammoId: string | null; name: string; count: number };
  /** Granat ręczny bez magazynka: rzut bierze sztukę prosto z zapasu. */
  throwsFromStock?: boolean;
  /**
   * Tryby wzroku z celowników na broni (wbudowanych albo dołożonych, 29.11.2026;
   * od etapu 85 z nazwą trybu) — w rękach dokładają je do rządka „Wzrok”. Brak
   * pola — broń takiego celownika nie ma (albo wołający nie podał katalogu
   * dodatków). Tylko przy samej broni.
   */
  scopeSights?: readonly CpredScopeSight[];
}

/** Compendium lookup the caller supplies — the registry lives in its store. */
export type CpredWeaponResolver = (
  compendiumId: string | null | undefined,
) => ResolvedWeapon | null;

/** The same, for ammunition ids (stage 16g). */
export type CpredAmmoResolver = (ammoId: string) => CpredAmmoProfile | null;

/**
 * What the bar needs in order to see a bolted-on weapon (stage 31, 01.09).
 *
 * Two pieces, because that is what the rules question takes: the catalogue says
 * which attachments a row *could* be carrying, and the weapon types are what
 * `resolveAttachmentWeapon` builds the second gun out of. Optional on purpose —
 * a caller that does not supply it (the bot's turn) gets exactly the bar it got
 * before, weapons only.
 */
export interface CpredAttachmentLookup {
  catalogue: readonly CpredAttachmentProfile[];
  weaponTypeById: CompendiumRegistry['weaponTypeById'];
}

/** Tyle karty, ile pasek akcji czyta — pancerz tylko po to, by wiedzieć o tarczy w ręce. */
export type CpredHotbarSheet = Pick<CpredCharacterData, 'weapons' | 'drawnWeaponRowIds'> & {
  armor?: readonly CpredArmorRow[];
  /** Chrom w oku, gogle i tryb wzroku — rządek „Wzrok” (29.11.2026, gogle od 85). */
  cyberware?: CpredChromeSheet['cyberware'];
  gear?: CpredChromeSheet['gear'];
  visionMode?: CpredCharacterData['visionMode'];
  /** Etap 79g2 (G2): chrom wyłączony EMP — ręka bez prądu, cyberbroń bez skutku. */
  empOff?: CpredCharacterData['empOff'];
};

/**
 * The weapons a token can fire: the rows of its sheet.
 *
 * Jedno ramię od etapu 38a. Do 38a było drugie — jedna broń „profilu
 * bojowego" figury bez karty — i to ono zniknęło razem z profilem: figura,
 * którą ktoś ostatystykował, ma odtąd prawdziwą kartę z prawdziwym wierszem
 * broni (`STATIST_WEAPON_ROW_ID`). Pusto = tej figury nikt nie ostatystykował.
 */
export function cpredWeaponOptions(
  sheet: CpredHotbarSheet | null,
  resolve: CpredWeaponResolver,
  resolveAmmo?: CpredAmmoResolver,
  attachments?: CpredAttachmentLookup,
  /**
   * Etap 46c: ekwipunek karty — wtedy opcja broni na granaty i rakiety niesie
   * `stock`. Kule, śrut i strzały są „bez dna” (23.10) i `stock` nie dostają
   * nigdy. Brak = figura bez karty, też „bez dna”.
   */
  stockGear?: readonly CpredGearRow[] | null,
): CpredWeaponOption[] {
  const options = weaponOptionsOf(sheet, resolve, resolveAmmo, attachments);
  if (!stockGear) return options;
  return options.map((option) => {
    const calibre = option.resolved?.ammoType;
    if (!calibre || option.resolved?.melee) return option;
    if (!cpredWeaponAmmoCounted(option.resolved)) return option;
    const throwsFromStock =
      option.attachmentId === null &&
      cpredThrowsFromStock({ ammoMax: option.ammo?.max ?? 0 }, option.resolved);
    if (!option.ammo && !throwsFromStock) return option;
    const loadedId = cpredStockAmmoId(option.ammoProfile);
    const stock = cpredAmmoStockCount(stockGear, { calibre, ammoId: loadedId });
    const stockSwap =
      stock === 0 && option.ammo ? stockSwapFor(stockGear, calibre, option, resolveAmmo) : null;
    return {
      ...option,
      stock,
      ...(stockSwap ? { stockSwap } : {}),
      ...(throwsFromStock ? { throwsFromStock: true } : {}),
    };
  });
}

/**
 * Inny rodzaj naboju tego kalibru, który leży w ekwipunku i pasuje do broni —
 * ten, którego jest najwięcej. Zmianę rodzaju i tak robi się przeładowaniem
 * (16g), więc pasek nie odmawia, tylko ładuje to, co jest.
 */
function stockSwapFor(
  gear: readonly CpredGearRow[],
  calibre: string,
  option: CpredWeaponOption,
  resolveAmmo: CpredAmmoResolver | undefined,
): CpredWeaponOption['stockSwap'] | null {
  let best: NonNullable<CpredWeaponOption['stockSwap']> | null = null;
  for (const [ammoId, count] of cpredAmmoStockByKind(gear, calibre)) {
    if (count <= 0 || (best && best.count >= count)) continue;
    if (ammoId === null) {
      best = { ammoId, name: CPRED_ORDINARY_AMMO_LABEL, count };
      continue;
    }
    const profile = resolveAmmo?.(ammoId) ?? null;
    if (!profile || !cpredAmmoLoadable(profile, option.resolved)) continue;
    best = { ammoId, name: profile.name, count };
  }
  return best;
}

function weaponOptionsOf(
  sheet: CpredHotbarSheet | null,
  resolve: CpredWeaponResolver,
  resolveAmmo?: CpredAmmoResolver,
  attachments?: CpredAttachmentLookup,
): CpredWeaponOption[] {
  const lookup: CpredAmmoResolver = resolveAmmo ?? (() => null);
  if (sheet) {
    // Etap 41: bagnet i granatnik dziedziczą odpowiedź nosiciela, bo trzymanie
    // karabinu jest trzymaniem obu. Granaty poza limitem rąk rozpoznaje ten sam
    // katalog, którym pasek rozwiązuje bronie (29.10.2026).
    const outside = cpredGrenadesOutsideHands((row) => resolve(row.compendiumId));
    const handsEmpty = cpredDrawnWeapons(sheet, outside).length === 0;
    const shieldInHand = cpredShieldInHand(sheet);
    return sheet.weapons.flatMap((row: CpredWeaponRow) => {
      // Etap 79e1: cyberbroń jest jednoręczna i w swojej jakości — jak w planerze.
      const catalogue = resolve(row.compendiumId);
      // Etap 83b i 16.12: Kły psa i Ulepszanie — ten sam wierzch, co na serwerze.
      const resolved = catalogue ? cpredRowWeapon(catalogue, row) : null;
      const inHands = cpredWeaponInHands(sheet, row.id, outside);
      // Etap 79g2 (G2): ta sama odmowa co w planerze — cyberręka wyłączona EMP
      // zajmuje dłoń jak tarcza, a cyberbroń z wyłączonego wszczepu nie działa.
      const chrome = cpredIsChromeWeaponRow(row);
      const handsProblem =
        !chrome && !cpredWeaponOutsideHands(row, outside)
          ? cpredHandsRefusal(sheet, resolved?.hands === 2 ? 2 : 1)
          : resolved?.hands === 2 && shieldInHand
            ? 'shield'
            : null;
      const empOff = chrome && cpredChromeWeaponEmpOff(sheet, row);
      const blocked = handsProblem !== null || empOff;
      const notDrawn: CpredWeaponOption['notDrawn'] = empOff
        ? 'empOff'
        : handsProblem
          ? handsProblem
          : inHands
            ? undefined
            : cpredIsChromeWeaponRow(row)
              ? 'handsBusy'
              : handsEmpty
                ? 'holstered'
                : 'swap';
      const scopeSights = attachments
        ? attachmentSights(fittedAttachmentsFor(row.attachmentIds, attachments.catalogue, resolved))
        : [];
      const primary: CpredWeaponOption = {
        rowId: row.id,
        attachmentId: null,
        name: row.name,
        resolved,
        damage: row.damage,
        ammo: row.ammoMax > 0 ? { current: row.ammoCurrent, max: row.ammoMax } : null,
        ammoProfile: loadedAmmoFor(row, resolved, lookup),
        ...(row.jammed === true ? { jammed: true } : {}),
        ...(notDrawn ? { notDrawn } : {}),
        ...(blocked && inHands ? { heldBlocked: true as const } : {}),
        ...(scopeSights.length > 0 ? { scopeSights } : {}),
      };
      const secondary = secondaryOptionsOf(row, resolved, lookup, attachments).map((option) =>
        notDrawn
          ? { ...option, notDrawn, ...(primary.heldBlocked ? { heldBlocked: true as const } : {}) }
          : option,
      );
      return [primary, ...secondary];
    });
  }
  return [];
}

/**
 * The weapons bolted onto one row, as options of their own (stage 31).
 *
 * Mounting is judged on the way *out*, by `fittedAttachmentsFor`, exactly as it
 * is on the sheet — so a smartgun link typed into `attachmentIds` of a bow
 * yields nothing here either, and there is one place to be right rather than
 * two. The magazine is the attachment's own (`attachmentAmmo`), because „można
 * wykorzystać jako Granatnik z tylko jednym granatem" is a second magazine and
 * not a share of the rifle's.
 */
function secondaryOptionsOf(
  row: CpredWeaponRow,
  resolved: ResolvedWeapon | null,
  lookup: CpredAmmoResolver,
  attachments: CpredAttachmentLookup | undefined,
): CpredWeaponOption[] {
  if (!attachments) return [];
  const options: CpredWeaponOption[] = [];
  for (const attachment of fittedAttachmentsFor(
    row.attachmentIds,
    attachments.catalogue,
    resolved,
  )) {
    const weapon = resolveAttachmentWeapon(attachment, attachments);
    if (!weapon) continue;
    const magazine = weapon.magazine ?? 0;
    options.push({
      rowId: row.id,
      attachmentId: attachment.id,
      name: attachment.name,
      resolved: weapon,
      damage: weapon.damage,
      ammo:
        magazine > 0
          ? { current: row.attachmentAmmo?.[attachment.id] ?? magazine, max: magazine }
          : null,
      // The round is the second weapon's own: a launcher slung under a rifle
      // loaded with smart rounds still fires grenades. Only the „this weapon
      // takes one kind of round" case can apply, as with a statist's gun.
      ammoProfile: loadedAmmoFor({}, weapon, lookup),
    });
  }
  return options;
}

/**
 * The fire modes a weapon actually offers. A pistol shows one slot and no
 * choice to make; only a weapon with a burst grows the row.
 */
export function cpredFireModes(resolved: ResolvedWeapon | null): CpredAttackMode[] {
  const modes: CpredAttackMode[] = ['single'];
  if (resolved?.autofire) modes.push('autofire');
  if (resolved?.suppressive) modes.push('suppressive');
  return modes;
}

/** Pictures a slot may wear: a weapon, or one of the actions beside it. */
export type CpredSlotIcon =
  | CpredWeaponIcon
  | 'reload'
  | 'first-aid'
  | 'grab'
  | 'hourglass'
  | 'stand-up'
  | 'run'
  | 'jump'
  | 'scanner'
  | 'combat-awareness'
  | 'backup'
  | 'sneak'
  | 'night-vision'
  | 'plain-sight'
  | 'thermal-vision'
  // Etap 79f (G5): Sandevistan — plik ikony dopalaczy z sylwetki chromu.
  | 'cw-reflex'
  // Prowizorka Technika (12.12).
  | 'field-repair';

/**
 * Weapon type id (last segment) → picture.
 *
 * The key order is also the order a weapon list is sorted in
 * (`cpredWeaponTypeRank`): pistols from the smallest, automatics, long arms,
 * bows, the heavy weapons, then blades from the lightest and bare hands.
 */
const WEAPON_TYPE_ICONS: Readonly<Record<string, CpredWeaponIcon>> = {
  'medium-pistol': 'pistol',
  'heavy-pistol': 'pistol-heavy',
  'very-heavy-pistol': 'pistol-very-heavy',
  'submachine-gun': 'smg',
  'heavy-submachine-gun': 'smg-heavy',
  shotgun: 'shotgun',
  'assault-rifle': 'rifle',
  'sniper-rifle': 'sniper',
  bow: 'bow',
  crossbow: 'crossbow',
  'grenade-launcher': 'launcher',
  'rocket-launcher': 'rocket',
  flamethrower: 'flamethrower',
  grenade: 'grenade',
  'light-melee': 'knife',
  'medium-melee': 'sword',
  'heavy-melee': 'broadsword',
  'very-heavy-melee': 'two-handed-sword',
  brawling: 'fist',
  'martial-arts': 'martial-arts',
};

/** Picture of a weapon type by its id, or null for a type nobody mapped. */
export function cpredWeaponTypeIcon(typeId: string | null | undefined): CpredWeaponIcon | null {
  if (!typeId) return null;
  return WEAPON_TYPE_ICONS[typeId.slice(typeId.lastIndexOf('.') + 1)] ?? null;
}

/** Rank of a weapon type in the canonical list order; unknown types go last. */
const WEAPON_TYPE_RANK: ReadonlyMap<string, number> = new Map(
  Object.keys(WEAPON_TYPE_ICONS).map((tail, index) => [tail, index]),
);

/**
 * Where a weapon type sorts in a list (24.09.2026) — the order of
 * `WEAPON_TYPE_ICONS`, so a list reads pistols → rifles → heavy → blades.
 *
 * A type the table does not know (the public sample, a GM's homebrew type)
 * sorts after every known one rather than being dropped, and a weapon with no
 * type at all after that.
 */
export function cpredWeaponTypeRank(typeId: string | null | undefined): number {
  if (!typeId) return WEAPON_TYPE_RANK.size + 1;
  const tail = typeId.slice(typeId.lastIndexOf('.') + 1);
  return WEAPON_TYPE_RANK.get(tail) ?? WEAPON_TYPE_RANK.size;
}

/** Skill the weapon fires with → picture, for a type nobody has mapped. */
const SKILL_ICONS: Readonly<Record<string, CpredWeaponIcon>> = {
  handgun: 'pistol',
  'shoulder-arms': 'rifle',
  'heavy-weapons': 'launcher',
  archery: 'bow',
  'melee-weapon': 'sword',
  brawling: 'fist',
  'martial-arts': 'martial-arts',
  athletics: 'grenade',
};

/**
 * What to draw on a weapon slot.
 *
 * Three rungs, each one a step further from certainty: the weapon type the
 * compendium named, the skill it is fired with, and finally what the weapon
 * *does* — because a homebrew row with no type and no skill still explodes, is
 * still thrown, or is still swung, and any of those is a better picture than a
 * pistol nobody is holding.
 */
export function cpredWeaponIcon(resolved: ResolvedWeapon | null): CpredWeaponIcon {
  // A model's own picture beats its type's: a revolver is a medium or heavy
  // pistol by the rules and a revolver to anybody looking at it.
  if (resolved?.icon) return resolved.icon;
  const byType = cpredWeaponTypeIcon(resolved?.typeId);
  if (byType) return byType;
  const bySkill = resolved?.skillId ? SKILL_ICONS[resolved.skillId] : undefined;
  if (bySkill) return bySkill;
  if (resolved?.explosive) return 'grenade';
  if (resolved?.thrown) return 'knife';
  if (resolved?.melee) return 'sword';
  return 'pistol';
}

/** Picture of a catalogue action; every hotbar action has one. */
const ACTION_ICONS: Readonly<Record<string, CpredSlotIcon>> = {
  [CPRED_ACTION_STABILIZE]: 'first-aid',
  [CPRED_ACTION_GRAPPLE]: 'grab',
  [CPRED_ACTION_HOLD]: 'hourglass',
  [CPRED_ACTION_STAND_UP]: 'stand-up',
  [CPRED_ACTION_RUN]: 'run',
  [CPRED_ACTION_JUMP]: 'jump',
  [CPRED_ACTION_SCANNER]: 'scanner',
  [CPRED_ACTION_COMBAT_AWARENESS]: 'combat-awareness',
  [CPRED_ACTION_BACKUP]: 'backup',
  [CPRED_ACTION_SNEAK]: 'sneak',
};

/** Catalogue actions every figure gets, in the order they appear on the bar. */
export const CPRED_HOTBAR_ACTION_IDS: readonly string[] = [
  CPRED_ACTION_STABILIZE,
  CPRED_ACTION_GRAPPLE,
  CPRED_ACTION_HOLD,
  CPRED_ACTION_STAND_UP,
  CPRED_ACTION_RUN,
  CPRED_ACTION_JUMP,
];

/**
 * Actions only some figures have at all (stage 26b, fixed 22.08).
 *
 * The Scanner is an Akcja w Somie like any other — „w ramach Akcji w Somie
 * znajdujesz położenie punktów dostępu" (s. 199) — but it belongs to whoever
 * has an Interface and a deck to run it on, and to nobody else. It lived only
 * inside the access point's card until now, which made it unreachable by the
 * one thing it exists for: the first *hidden* socket, which is not on the map
 * until the Scanner finds it.
 */
export const CPRED_HOTBAR_NETRUNNER_ACTION_IDS: readonly string[] = [CPRED_ACTION_SCANNER];

/**
 * The same idea for the Solo (stage 30a): „Zmysł Walki" is on the bar of
 * whoever has the ability and of nobody else. It opens the allocation panel
 * rather than spending anything by itself — the Action is charged by the server
 * when the new allocation is actually saved, and only while a fight is running.
 */
export const CPRED_HOTBAR_SOLO_ACTION_IDS: readonly string[] = [CPRED_ACTION_COMBAT_AWARENESS];

/**
 * And for the Stróż Prawa (stage 30c). „Będąc w niebezpieczeństwie" is where
 * the radio gets used, so the box has to be where the danger is — a panel two
 * windows away is a panel nobody opens with a cybergang closing in.
 */
export const CPRED_HOTBAR_LAWMAN_ACTION_IDS: readonly string[] = [CPRED_ACTION_BACKUP];

/**
 * Skradanie (etap 61) — tylko na pasku figury gracza z kartą: NPC MG kryje
 * się przez „Ukryj” (58d), a figura bez karty nie ma czym rzucić Testu.
 */
export const CPRED_HOTBAR_SNEAK_ACTION_IDS: readonly string[] = [CPRED_ACTION_SNEAK];

/** Etykieta slotu w trybie — ten sam przycisk kończy skradanie. */
export const CPRED_SNEAK_STOP_LABEL = 'Przestań się skradać';

/** Podpowiedź slotu w trybie. */
export const CPRED_SNEAK_STOP_HINT =
  'Wychodzisz z trybu skradania — za darmo, także w walce. Ponowne wejście to nowa prośba do MG i nowy Test.';

/** MG nie prosi sam siebie — skradanie zaczyna gracz swoją figurą. */
export const CPRED_SNEAK_GM_REFUSAL =
  'Skradanie zaczyna gracz ze swojego paska — prośbą, na którą odpowiadasz modyfikatorem.';

/**
 * Czym płaci się za slot (etap 69, zlecenie MG z 10.11.2026: „koszt na
 * przycisku”). Pasek rysuje z tego znak przy przycisku — ten sam, który stoi
 * w budżecie tury — więc „co zgaśnie, gdy wydam Akcję” widać przed kliknięciem.
 * `free` to wyjście ze skradania: nie kosztuje nic, także w cudzej turze.
 * `net` (etap 70b) to Akcja Sieciowa netrunnera — pierwsza czynność przejętego
 * urządzenia w Turze, zanim aktywacja zamieni ją w zwykłą czynność.
 */
export type CpredSlotCost = CpredActionCost | 'net';

/** A weapon in one of its fire modes — clicking a target loads the cup. */
export interface CpredHotbarWeaponSlot {
  kind: 'weapon';
  /** What the slot draws (stage 27h) — a thing, not a file name. */
  icon: CpredSlotIcon;
  /** The weapon's own name, with nothing appended. */
  label: string;
  id: string;
  hint: string;
  weaponRowId: string;
  /**
   * Attachment fired instead of the row (stage 31), or null for the row's own
   * weapon. It travels all the way to `attack:plan`, so a slot that loses it
   * silently fires the rifle instead of the bayonet.
   */
  attachmentId: string | null;
  mode: CpredAttackMode;
  /**
   * „seria", „zapora" — null for a plain shot.
   *
   * Kept apart from the label rather than glued onto it, because the fire mode
   * is exactly the part that distinguishes three otherwise identical slots, and
   * a long weapon name would truncate it away („Ciężki pistolet maszynow…").
   */
  modeLabel: string | null;
  melee: boolean;
  /**
   * Aimed at a patch of ground rather than at a figure (stage 16d).
   *
   * True for anything that explodes, because the rules centre the blast on a
   * square: „twój cel (pole 2x2 metry, nie osoba)" (s. 174). A thrown knife is
   * *not* this — it is let go of at a person, and only the skill changes.
   */
  pointTarget: boolean;
  /** Thrown by hand — the roll is ZW + Atletyka, not REF + weapon (s. 177). */
  thrown: boolean;
  /** Rounds left / magazine size, for the badge; null when none are counted. */
  ammo: { current: number; max: number } | null;
  /** Etap 46c: zapas w ekwipunku („zapas 40”); null — karta „bez dna”. */
  stock: number | null;
  /**
   * Name of the round loaded, when it is not ordinary ammunition (stage 16g).
   * On the slot rather than in the tooltip: „Strzelba · Śrut" and „Strzelba ·
   * Zapalająca" are two different attacks, and the difference is the point.
   */
  ammoLabel: string | null;
  /**
   * Reach of the cone this shot sprays, in metres — present only for spread
   * ammunition (stage 16g). The map draws the wedge from it; the click still
   * lands on a figure, exactly as an ordinary shot's does.
   */
  coneRangeM: number | null;
  /**
   * Not in the figure's hands (stage 41): holstered, or the hands hold
   * something else. Unlike an empty magazine or a spent Action this is not a
   * pause — the weapon is gone from the hand, so the bar must stop holding it.
   */
  outOfHand: boolean;
  /** Why it cannot be used right now, or null. */
  disabled: string | null;
  /**
   * Ataki tej broni, które jeszcze mieszczą się w Akcji tej tury (etap 63a,
   * zlecenie MG z 28.10: „nie wiadomo, czy ma się jeszcze jakiś atak”). `max`
   * to SS w tym trybie — 2 dla pojedynczego strzału z broni SS 2, inaczej 1,
   * bo seria i ogień zaporowy zabierają całą Akcję. Null poza walką.
   */
  attacks: { left: number; max: number } | null;
  /**
   * Obrażenia jednego trafienia w tym trybie (etap 69): wiersz karty, przy
   * gołych rękach tabela BC, przy śrucie nabój, przy serii `2k6` (mnożone przez
   * przebicie). Null — ogień zaporowy (nie rani) albo nikt nie podał wiersza.
   */
  damage: string | null;
  /** SS broni — ile pojedynczych ataków mieści jedna Akcja. */
  rof: number;
  /**
   * Tabela PT od dystansu dla tego trybu (etap 69) — pasek liczy z niej PT do
   * trwałego celu. Null przy broni białej, śrucie (stałe PT) i ogniu zaporowym.
   */
  rangeDv: RangeDvTable | null;
  cost: CpredSlotCost;
}

/**
 * Clearing a jam (s. 244) — its own event, and it books its own Action.
 *
 * A box of its own rather than a second face on the reload slot, because the
 * two are different Actions doing different things: „Usunięcie problemu nie
 * wymaga Testu" and it does not put a magazine in. It also has to exist for a
 * weapon that counts no rounds at all — a poor-quality machete binds, and a
 * melee row has no reload box to borrow.
 */
export interface CpredHotbarClearJamSlot {
  kind: 'clear-jam';
  icon: CpredSlotIcon;
  id: string;
  label: string;
  hint: string;
  weaponRowId: string;
  disabled: string | null;
  cost: CpredSlotCost;
}

/** Refilling a magazine — its own event, and it books its own Action. */
export interface CpredHotbarReloadSlot {
  kind: 'reload';
  icon: CpredSlotIcon;
  id: string;
  label: string;
  hint: string;
  weaponRowId: string;
  /** Magazine of the bolted-on weapon, when that is what this refills. */
  attachmentId: string | null;
  ammo: { current: number; max: number };
  /** Etap 46c: zapas rodzaju z magazynka; null — karta „bez dna”. */
  stock: number | null;
  /**
   * Rodzaj do załadowania zamiast bieżącego (`null` — zwykła); brak pola —
   * przeładowanie tym, co już jest w magazynku.
   */
  ammoId?: string | null;
  disabled: string | null;
  cost: CpredSlotCost;
}

/** Jeden tryb na pasku „Wzrok”: ikona do kliknięcia i jej dymek. */
export interface CpredHotbarVisionOption {
  mode: CpredVisionMode;
  icon: CpredSlotIcon;
  label: string;
  hint: string;
}

/**
 * Wzrok (zlecenie MG z 29.11.2026) — tryb wzroku postaci, za darmo. Od 29.11
 * (druga decyzja MG) nie kafel w „Akcjach”, tylko własny rządek ikon pod
 * PANCERZ · RUCH · EMP: klik w ikonę wybiera jej tryb. W `options` są tryby,
 * na które postać ma czym patrzeć; slot jest tylko przy więcej niż jednym.
 */
export interface CpredHotbarVisionSlot {
  kind: 'vision';
  icon: CpredSlotIcon;
  id: string;
  label: string;
  hint: string;
  /** Tryb, w którym postać patrzy teraz. */
  mode: CpredVisionMode;
  /** Tryby do wyboru, w kolejności `CPRED_VISION_MODES`. */
  options: CpredHotbarVisionOption[];
  disabled: string | null;
  cost: CpredSlotCost;
}

/** A catalogue action (14b). Some spend, some open a form — the UI decides. */
export interface CpredHotbarActionSlot {
  kind: 'action';
  icon: CpredSlotIcon;
  id: string;
  label: string;
  hint: string;
  actionId: string;
  /** The action needs a target or a declaration before it can be booked. */
  needsForm: boolean;
  disabled: string | null;
  cost: CpredSlotCost;
  /** Metry ruchu, które zabiera slot z `cost: 'move'` (Skok); inaczej null. */
  moveCostM: number | null;
  /** Prowizorka: wiersz pancerza karty, który ten slot łata. */
  armorRowId?: string;
}

export type CpredHotbarSlot =
  | CpredHotbarWeaponSlot
  | CpredHotbarReloadSlot
  | CpredHotbarClearJamSlot
  | CpredHotbarVisionSlot
  | CpredHotbarActionSlot;

/** Everything the bar reads. All of it is state somebody else already owns. */
export interface CpredHotbarInput {
  /** Karta zaznaczonej figury; null = figura, której nikt nie ostatystykował. */
  sheet: CpredHotbarSheet | null;
  resolve: CpredWeaponResolver;
  /** Etap 86: urządzenie albo NPC, który na ciemnej scenie patrzy optyką sam. */
  sight?: CpredSightUser;
  /**
   * Etap 46c: ekwipunek, z którego karta przeładowuje granaty i rakiety —
   * podaje go wołający dla każdej karty (od 23.10 liczą wszystkie).
   */
  stockGear?: readonly CpredGearRow[] | null;
  /** Ammunition lookup (stage 16g); without it every gun reads as ordinary. */
  resolveAmmo?: CpredAmmoResolver;
  /**
   * BC „jak teraz” i cyberręka (etap 69) — obrażenia gołych rąk idą z tabeli
   * BC (s. 176), nie z wiersza. Brak = kafel pokazuje wiersz karty.
   */
  unarmed?: { body: number; cyberarm: boolean } | null;
  /**
   * Attachment catalogue and weapon types (stage 31). Without it the bar shows
   * weapons only — which is what the underbarrel launcher and the bayonet were
   * reachable-from-the-sheet-only for, until 01.09.
   */
  attachments?: CpredAttachmentLookup;
  /** Status ids on the token — Powalony, Trzymany, Nieprzytomny… */
  statuses: readonly string[];
  /**
   * Is this participant in a fight, and has their Action already gone? Absent
   * outside combat, where weapons still work and no budget is charged.
   *
   * `blockedAction` / `blockedMove` are the sentences a wound or a status left
   * on the turn itself (stage 14e) — „Uraz kręgosłupa: …". They are a different
   * thing from a resource that was *spent*, and the slot has to say which:
   * a greyed button reading „Akcja w tej turze już wykorzystana" sends a player
   * looking for the Action they never got to use.
   */
  turn: {
    actionSpent: boolean;
    moveSpent: boolean;
    blockedAction?: string | null;
    blockedMove?: string | null;
    /**
     * Akcja Ataku jest otwarta i ma wolne miejsce na drugi atak (#62, T8b):
     * pierwszy strzał z broni o SS 2 wydał Akcję, ale nie zamknął jej. Broń
     * o SS ≥ 2 zostaje wtedy żywa na pasku — serwer (`spendAttack`) i tak ją
     * przyjmie, a szary slot kazał graczowi kończyć turę z niewykorzystanym
     * atakiem.
     */
    attackOpen?: boolean;
  } | null;
  /**
   * The GM is never blocked by a budget (stage 14b logs the overspend and lets
   * it through), so their slots stay live. A status still greys them out —
   * that is a fact about the figure, not about whose turn it is.
   */
  isGm: boolean;
  /** Side of a Hold this participant is on, if any (stage 14d). */
  grapple?: 'attacker' | 'defender' | null;
  /**
   * Metry ruchu, które figura ma teraz do wydania (Skok, 19.10.2026): w walce
   * reszta dystansu tury, poza nią pełna pula Eksploracji. `null` albo brak —
   * nikt ich nie liczy (MG, figura bez RUCHU, scena bez puli).
   */
  moveMetresLeft?: number | null;
  /**
   * This sheet can run the Net (stage 26b): an Interface rank *and* a cyberdeck,
   * which is exactly what the server demands before it will scan. Adds the
   * Scanner slot; everything else on the bar is unaffected.
   */
  netrunner?: boolean;
  /**
   * This sheet has Zmysł Walki (stage 30a) — a Solo, and only a Solo. Adds the
   * box that opens the allocation panel; everything else on the bar is
   * unaffected.
   */
  combatAwareness?: boolean;
  /**
   * This sheet has Wsparcie (stage 30c) — a Stróż Prawa, and only one. Adds the
   * box that opens the call panel; everything else on the bar is unaffected.
   */
  backup?: boolean;
  /**
   * Figura gracza może się skradać (etap 61) — dokłada slot „Skradanie”.
   * `active` — tryb trwa, slot go kończy. Brak — figura MG albo bez karty.
   */
  sneak?: { active: boolean } | null;
  /**
   * Etap 79f (G5): Sandevistan karty — stan, zegar świata i czy figura ma już
   * Inicjatywę w trwającej walce (wtedy włączenie kosztuje Akcję). Brak —
   * karta nie ma Sandevistana.
   */
  sandevistan?: {
    status: Exclude<CpredSandevistanStatus, { kind: 'none' }>;
    minutes: number | null;
    rolled: boolean;
  } | null;
  /** Etap 79f (G6): metry Skoku tej karty (Dopalacz skoku w parze). Brak = `JUMP_COST_M`. */
  jumpCostM?: number;
  /**
   * Prowizorka na pasku (12.12.2026, decyzja MG: „gdy jest co łatać”) — pancerz
   * karty i poziom Naprawy Technika. Slot dostaje każda **noszona** sztuka,
   * którą wolno teraz załatać; bez takiej paska nie zmienia nic.
   */
  fieldRepair?: { armor: readonly CpredArmorRow[]; repair: number } | null;
}

/** Etap 46c: granat ręczny bez sztuk w ekwipunku. */
export const CPRED_NO_THROWABLE_REFUSAL = 'Nie masz już czym rzucić — zapas jest pusty.';

/** Etap 46c: przeładowanie bez naboi w ekwipunku. */
export const CPRED_NO_AMMO_REFUSAL = 'Nie masz amunicji do tej broni.';

/** Reason a weapon cannot fire right now, or null. */
function weaponRefusal(
  option: CpredWeaponOption,
  mode: CpredAttackMode,
  actionBlock: string | null,
): string | null {
  if (actionBlock) return actionBlock;
  // A jam outranks an empty magazine: „broń nie nadaje się do użytku" until it
  // is cleared, and telling the player to reload would send them spending an
  // Action on the wrong thing.
  if (option.jammed === true) return CPRED_JAM_REFUSAL;
  // Etap 41. Nad pustym magazynkiem, bo przeładowanie broni leżącej w kaburze
  // byłoby Akcją wydaną nie na to, co blokuje strzał.
  if (option.notDrawn === 'holstered') return CPRED_HOLSTERED_REFUSAL;
  if (option.notDrawn === 'swap') return CPRED_NOT_DRAWN_REFUSAL;
  if (option.notDrawn === 'shield') return CPRED_SHIELD_TWO_HANDED_REFUSAL;
  if (option.notDrawn === 'handsBusy') return CPRED_CHROME_HANDS_BUSY_REFUSAL;
  if (option.notDrawn === 'armEmp') return CPRED_EMP_ARM_REFUSAL;
  if (option.notDrawn === 'empOff') return CPRED_EMP_OFF_REFUSAL;
  if (option.throwsFromStock && (option.stock ?? 0) < 1) return CPRED_NO_THROWABLE_REFUSAL;
  const ammo = option.ammo;
  if (!ammo) return null;
  const cost = mode === 'single' ? 1 : CPRED_BURST_AMMO_COST;
  if (ammo.current < cost) {
    return mode === 'single'
      ? 'Pusty magazynek — przeładuj.'
      : `Za mało amunicji na serię (${CPRED_BURST_AMMO_COST} naboi).`;
  }
  return null;
}

/**
 * Identity of one thing to shoot with — a row, or a row *plus* what is bolted
 * onto it (stage 31).
 *
 * Spelled once, because four places key on it: the slot id, the reload id, the
 * panel's grouping and the client's remembered fire mode. A bayonet and its
 * rifle share `rowId`, so any of the four still keying on the row alone would
 * quietly fold the two weapons into one box.
 */
export function weaponOptionKey(rowId: string, attachmentId: string | null | undefined): string {
  return attachmentId ? `${rowId}@${attachmentId}` : rowId;
}

/** The `weapon:` prefix of a slot id, shared by all of its fire modes. */
function weaponSlotBase(option: CpredWeaponOption): string {
  return `weapon:${weaponOptionKey(option.rowId, option.attachmentId)}`;
}

/**
 * Ile ataków tej broni zostało w Akcji (etap 63a). Liczone z budżetu tury
 * także u MG — pipsy mówią, co zostało, nawet gdy MG wolno przekroczyć budżet.
 * Status i rana, które zabrały Akcję, dają 0; pusty magazynek nie (to odmowa
 * slotu, nie budżetu — Przeładowanie go oddaje).
 */
function weaponAttacksLeft(
  input: CpredHotbarInput,
  max: number,
  statusActionBlock: string | null,
): { left: number; max: number } | null {
  const turn = input.turn;
  if (!turn) return null;
  if (statusActionBlock || turn.blockedAction) return { left: 0, max };
  if (!turn.actionSpent) return { left: max, max };
  return { left: turn.attackOpen === true && max >= 2 ? 1 : 0, max };
}

/**
 * Obrażenia na kaflu broni (etap 69) — to samo, co policzy `planAttack`:
 * seria zawsze `2k6`, śrut bierze obrażenia naboju, gołe ręce tabelę BC,
 * reszta wiersz karty. Ogień zaporowy nie rani, więc nie ma czego pokazać.
 */
function slotDamage(
  option: CpredWeaponOption,
  mode: CpredAttackMode,
  unarmed: { body: number; cyberarm: boolean } | null,
): string | null {
  if (mode === 'suppressive') return null;
  if (mode === 'autofire') return CPRED_AUTOFIRE_DAMAGE;
  const spread = option.ammoProfile?.spread;
  if (spread) return spread.damage;
  if (unarmed && cpredUnarmedWeaponType(option.resolved?.typeId)) {
    return unarmedDamage(unarmed.body, unarmed.cyberarm);
  }
  const damage = option.damage?.trim();
  return damage ? damage : null;
}

/**
 * The sentence a spent budget leaves on a slot — the only one of the three that
 * is about *spending*, which is why it comes last in the order of truth.
 */
const ACTION_SPENT_REFUSAL = 'Akcja w tej turze już wykorzystana.';

/**
 * Builds the bar for one token.
 *
 * The order is the order of a turn as it is actually played: what I shoot with,
 * how I reload it, then the handful of things I might do instead of shooting.
 * Weapons first is not a preference — the first slot is the one a freshly
 * selected figure takes in hand. (Klawisze `1`–`9` zniknęły 11.11.2026, decyzja
 * MG: nikt ich nie używał.)
 */
const visionModeHints = (coneDeg: number): Readonly<Record<CpredVisionMode, string>> => ({
  normal: 'w ciemności widzisz tylko to, co oświetlone, a ciemność i dym przy celu dają kary',
  night: `w ciemności widzisz w stożku ${coneDeg}° przed figurą teren i figury do ${NIGHT_SIGHT_RANGE_M} m, a ciemność i dym przy celu nie dają kary`,
  thermal: `widzisz w stożku ${coneDeg}° przed figurą ciepło figur jako plamy, bez terenu, a ciemność i dym przy celu nie dają kary`,
});

const VISION_MODE_ICONS: Readonly<Record<CpredVisionMode, CpredSlotIcon>> = {
  normal: 'plain-sight',
  night: 'night-vision',
  thermal: 'thermal-vision',
};

/** Kafel „Wzrok” albo `null`, gdy postać ma tylko zwykłe widzenie. */
function visionSlotOf(
  sheet: CpredHotbarSheet,
  options: readonly CpredWeaponOption[],
  user: CpredSightUser,
): CpredHotbarVisionSlot | null {
  const scoped = options.flatMap((option) =>
    option.attachmentId === null && !option.notDrawn ? (option.scopeSights ?? []) : [],
  );
  const available = cpredVisionModesAvailable(sheet, scoped, user);
  if (available.length < 2) return null;
  const mode = cpredCurrentVisionMode(sheet, available, user);
  const label = CPRED_VISION_MODE_LABELS[mode];
  const hints = visionModeHints(user.device ? DEVICE_SENSE_CONE_DEG : SENSE_CONE_DEG);
  return {
    kind: 'vision',
    icon: VISION_MODE_ICONS[mode],
    id: 'vision',
    label: `Wzrok: ${label}`,
    hint: `${label}: ${hints[mode]}.`,
    mode,
    options: available.map((option) => ({
      mode: option,
      icon: VISION_MODE_ICONS[option],
      label: CPRED_VISION_MODE_LABELS[option],
      hint: `${hints[option].charAt(0).toUpperCase()}${hints[option].slice(1)}.`,
    })),
    disabled: null,
    cost: 'free',
  };
}

export function hotbarSlotsFor(input: CpredHotbarInput): CpredHotbarSlot[] {
  const options = cpredWeaponOptions(
    input.sheet,
    input.resolve,
    input.resolveAmmo,
    input.attachments,
    input.stockGear,
  );
  const statusActionBlock = cpredActionBlock(input.statuses);
  const statusMoveBlock = cpredMovementBlock(input.statuses);
  // Outside a fight there is no budget to run out of, and the GM is never
  // refused one (14b). Both cases leave only the statuses to say no.
  const budgetSpent = !input.isGm && input.turn?.actionSpent === true;
  // Order is the order of truth: a status refuses first, then the wound that
  // took the Action away before the turn began, and only then the budget. The
  // last one is the only sentence that is about *spending*, and putting it
  // first is how a blocked figure ended up being told it had already acted.
  const actionRefusal =
    statusActionBlock ?? input.turn?.blockedAction ?? (budgetSpent ? ACTION_SPENT_REFUSAL : null);
  const moveRefusal = statusMoveBlock ?? input.turn?.blockedMove ?? null;
  // Wydana Akcja to jeszcze nie koniec ataków (#62): przy otwartej Akcji Ataku
  // broń o SS ≥ 2 strzela drugi raz. Tylko gdy jedyną odmową jest wydany budżet —
  // status i rana dalej mówią „nie”.
  const secondAttackFits =
    actionRefusal === ACTION_SPENT_REFUSAL && input.turn?.attackOpen === true;

  const slots: CpredHotbarSlot[] = [];

  for (const option of options) {
    const pointTarget = option.resolved?.explosive === true;
    const thrown = option.resolved?.thrown === true;
    const spread = option.ammoProfile?.spread;
    for (const mode of cpredFireModes(option.resolved)) {
      const attacksMax = mode === 'single' && (option.resolved?.rof ?? 1) >= 2 ? 2 : 1;
      const melee = option.resolved?.melee ?? false;
      slots.push({
        kind: 'weapon',
        // Gołe ręce bez wpisu w kompendium — pięść, nie pistol z ostatniego szczebla.
        icon: option.resolved
          ? cpredWeaponIcon(option.resolved)
          : (cpredBareHandsIcon(option.rowId) ?? cpredWeaponIcon(null)),
        id: `${weaponSlotBase(option)}:${mode}`,
        label: option.name,
        modeLabel: CPRED_ATTACK_MODE_SHORT[mode],
        hint: pointTarget
          ? `${option.name} — kliknij pole na mapie, żeby wyznaczyć środek wybuchu`
          : spread && mode === 'single'
            ? `${option.name}: ${option.ammoProfile!.name} — stożek ${spread.coneRangeM} m przed tobą, PT ${spread.dv} do 6 m, dalej z tabeli zasięgów`
            : mode === 'single'
              ? `${option.name} — kliknij cel na mapie, żeby załadować kubek`
              : `${option.name}: ${CPRED_ATTACK_MODE_LABELS[mode]} — kliknij cel na mapie`,
        weaponRowId: option.rowId,
        attachmentId: option.attachmentId,
        mode,
        melee: option.resolved?.melee ?? false,
        pointTarget,
        thrown,
        ammo: option.ammo,
        stock: option.stock ?? null,
        ammoLabel: option.ammoProfile?.name ?? null,
        coneRangeM: spread && mode === 'single' ? spread.coneRangeM : null,
        outOfHand: option.notDrawn !== undefined && option.heldBlocked !== true,
        disabled: weaponRefusal(
          option,
          mode,
          secondAttackFits && (option.resolved?.rof ?? 1) >= 2 ? null : actionRefusal,
        ),
        attacks: weaponAttacksLeft(input, attacksMax, statusActionBlock),
        damage: slotDamage(option, mode, input.unarmed ?? null),
        rof: option.resolved?.rof ?? 1,
        // Śrut (zasada domowa 28.11): PT stożka pasmo po paśmie, więc kafel
        // podaje PT celu tak samo jak przy kuli.
        rangeDv:
          spread && mode === 'single'
            ? cpredSpreadDvTable(spread, option.resolved?.rangeDv)
            : mode === 'suppressive' || melee || spread
              ? null
              : mode === 'autofire'
                ? (option.resolved?.autofire?.rangeDv ?? null)
                : (option.resolved?.rangeDv ?? null),
        cost: 'action',
      });
    }
  }

  // „Dopóki w ramach Akcji nie usuniesz usterki, broń nie nadaje się do
  // użytku" (s. 244). Before the reloads, because it is what has to happen
  // first — and for a weapon that counts no rounds it is the only box there is.
  for (const option of options) {
    if (option.jammed !== true) continue;
    slots.push({
      kind: 'clear-jam',
      icon: 'reload',
      id: `clear-jam:${weaponOptionKey(option.rowId, option.attachmentId)}`,
      label: `Usuń usterkę: ${option.name}`,
      hint: 'Broń niskiej jakości zacięła się. Usunięcie usterki kosztuje Akcję i nie wymaga Testu.',
      weaponRowId: option.rowId,
      disabled: actionRefusal,
      cost: 'action',
    });
  }

  // Reloading is no longer a sheet's privilege (29.08), a od 38a nie ma nawet
  // czego rozróżniać: magazynek gangera jest wierszem karty jak każdy inny,
  // więc statysta z pustym pistoletem maszynowym dostaje to samo pole co gracz
  // — i płaci tę samą Akcję.
  for (const option of options) {
    if (!option.ammo) continue;
    const swap = option.stockSwap;
    slots.push({
      kind: 'reload',
      icon: 'reload',
      id: `reload:${weaponOptionKey(option.rowId, option.attachmentId)}`,
      label: `Przeładuj: ${option.name}`,
      hint: swap
        ? `Ładuje ${swap.name} (zapas ${swap.count}) — tego, co jest w magazynku, ` +
          `w ekwipunku nie ma. Kosztuje Akcję.`
        : `Ładuje magazynek do pełna (${option.ammo.current}/${option.ammo.max}` +
          `${typeof option.stock === 'number' ? ` · zapas ${option.stock}` : ''}). Kosztuje Akcję.`,
      weaponRowId: option.rowId,
      attachmentId: option.attachmentId,
      ammo: option.ammo,
      stock: swap ? swap.count : (option.stock ?? null),
      ...(swap ? { ammoId: swap.ammoId } : {}),
      // Pełny magazynek przy zmianie rodzaju wychodzi z broni (16g), więc
      // odmawia tylko wtedy, gdy nie ma czego zmieniać.
      disabled:
        option.ammo.current >= option.ammo.max && !swap
          ? 'Magazynek jest pełny.'
          : option.stock === 0 && !swap
            ? CPRED_NO_AMMO_REFUSAL
            : actionRefusal,
      cost: 'action',
    });
  }

  // Wzrok (29.11.2026): jeden slot na tryb wzroku, bez kosztu i bez odmów —
  // przełączenie niczego nie zużywa, więc ani status, ani wydana Akcja go nie
  // blokują. Noktowizor liczy się tylko na broni w rękach.
  const vision = input.sheet ? visionSlotOf(input.sheet, options, input.sight ?? {}) : null;
  if (vision) slots.push(vision);

  const actionIds = [
    ...CPRED_HOTBAR_ACTION_IDS,
    ...(input.netrunner ? CPRED_HOTBAR_NETRUNNER_ACTION_IDS : []),
    ...(input.combatAwareness ? CPRED_HOTBAR_SOLO_ACTION_IDS : []),
    ...(input.backup ? CPRED_HOTBAR_LAWMAN_ACTION_IDS : []),
    ...(input.sneak ? CPRED_HOTBAR_SNEAK_ACTION_IDS : []),
  ];
  for (const actionId of actionIds) {
    const definition = cpredAction(actionId);
    if (!definition) continue;
    // Skradanie w trybie to ten sam slot z drugą twarzą: wyjście jest darmowe
    // i nic go nie blokuje — ani wydana Akcja, ani stan figury.
    if (actionId === CPRED_ACTION_SNEAK && input.sneak) {
      slots.push({
        kind: 'action',
        icon: 'sneak',
        id: `action:${actionId}`,
        label: input.sneak.active ? CPRED_SNEAK_STOP_LABEL : definition.name,
        hint: input.sneak.active ? CPRED_SNEAK_STOP_HINT : definition.hint,
        actionId,
        needsForm: false,
        disabled: input.sneak.active
          ? null
          : input.isGm
            ? CPRED_SNEAK_GM_REFUSAL
            : actionSlotRefusal(actionId, input, actionRefusal, moveRefusal),
        cost: input.sneak.active ? 'free' : definition.cost,
        moveCostM: null,
      });
      continue;
    }
    slots.push({
      kind: 'action',
      icon: ACTION_ICONS[actionId] ?? 'hourglass',
      id: `action:${actionId}`,
      // One slot, three faces (stage 14d): whoever is Held wrestles, whoever
      // is holding chokes or throws, everybody else grabs. The catalogue keeps
      // those apart as separate actions; the bar shows the one that applies,
      // and the form behind it offers exactly that side's buttons.
      label:
        actionId === CPRED_ACTION_GRAPPLE
          ? input.grapple === 'defender'
            ? 'Wyrwij się'
            : input.grapple === 'attacker'
              ? 'Zwarcie'
              : definition.name
          : definition.name,
      hint: definition.hint,
      actionId,
      needsForm:
        actionId !== CPRED_ACTION_STAND_UP &&
        actionId !== CPRED_ACTION_RUN &&
        actionId !== CPRED_ACTION_SCANNER,
      disabled:
        actionId === CPRED_ACTION_JUMP
          ? jumpRefusal(input, moveRefusal)
          : actionSlotRefusal(actionId, input, actionRefusal, moveRefusal),
      cost: definition.cost,
      moveCostM: actionId === CPRED_ACTION_JUMP ? (input.jumpCostM ?? JUMP_COST_M) : null,
    });
  }

  if (input.sandevistan) slots.push(sandevistanSlot(input.sandevistan, actionRefusal, input.isGm));
  if (input.fieldRepair) slots.push(...fieldRepairSlots(input.fieldRepair, actionRefusal));

  return slots;
}

/**
 * Prowizorka (s. 147) jako slot w Akcjach — jeden na uszkodzoną sztukę, bo
 * w walce nie ma czasu na wybór z listy. Czy wolno łatać, mówi ta sama funkcja
 * co guzikowi na karcie; sztuki z plecaka zostają tam.
 */
function fieldRepairSlots(
  state: NonNullable<CpredHotbarInput['fieldRepair']>,
  actionRefusal: string | null,
): CpredHotbarActionSlot[] {
  const { armor, repair } = state;
  return armor
    .filter((row) => row.equipped !== false && cpredFieldRepairProblem(row, repair) === null)
    .map((row) => ({
      kind: 'action' as const,
      icon: 'field-repair' as const,
      id: `action:${CPRED_ACTION_FIELD_REPAIR}:${row.id}`,
      label: `Prowizorka: ${row.name || 'pancerz'}`,
      hint: `Test TECH + ${CPRED_REPAIR_SKILL_FALLBACK_NAMES[cpredArmorRepairSkillId(row)]} + Naprawa. Udany: OB ${row.spCurrent} → ${row.sp} na ${cpredFieldRepairMinutes(repair)} min.`,
      actionId: CPRED_ACTION_FIELD_REPAIR,
      armorRowId: row.id,
      needsForm: false,
      disabled: actionRefusal,
      cost: 'action' as const,
      moveCostM: null,
    }));
}

/**
 * Kafel „Sandevistan” w Akcjach (etap 79f, G5; decyzja MG z 05.12: kafel
 * w „Akcjach” i guzik na karcie). Kosztuje Akcję tylko w walce po własnym
 * rzucie Inicjatywy — wcześniej jest darmowy, a +3 wchodzi do tego rzutu.
 */
function sandevistanSlot(
  state: NonNullable<CpredHotbarInput['sandevistan']>,
  actionRefusal: string | null,
  isGm: boolean,
): CpredHotbarActionSlot {
  const { status, minutes, rolled } = state;
  const base = {
    kind: 'action' as const,
    icon: 'cw-reflex' as const,
    id: `action:${CPRED_ACTION_SANDEVISTAN}`,
    actionId: CPRED_ACTION_SANDEVISTAN,
    needsForm: false,
    moveCostM: null,
  };
  if (status.kind === 'on') {
    const until =
      status.expiresAtRound !== undefined
        ? `do rundy ${status.expiresAtRound}`
        : status.expiresAtMinute !== undefined && minutes !== null
          ? `jeszcze ${Math.max(1, status.expiresAtMinute - minutes)} min`
          : 'przez minutę';
    return {
      ...base,
      label: 'Sandevistan działa',
      hint: `+${CPRED_SANDEVISTAN_BONUS} do rzutów na Inicjatywę ${until}. Potem godzina przerwy.`,
      disabled: `Sandevistan już działa — ${until}.`,
      cost: 'free',
    };
  }
  if (status.kind === 'emp') {
    return {
      ...base,
      label: 'Sandevistan',
      hint: 'Wyłączony impulsem EMP.',
      disabled: CPRED_SANDEVISTAN_PROBLEM_MESSAGES.SANDEVISTAN_EMP,
      cost: 'free',
    };
  }
  if (status.kind === 'cooldown') {
    const left = minutes === null ? null : Math.max(1, status.readyAtMinute - minutes);
    return {
      ...base,
      label: 'Sandevistan',
      hint: 'Odpoczywa po minucie działania (s. 359).',
      disabled:
        left === null
          ? 'Sandevistan odpoczywa — godzina przerwy po minucie działania.'
          : `Sandevistan odpoczywa — znów gotowy za ${left} min zegara świata.`,
      cost: 'free',
    };
  }
  return {
    ...base,
    label: 'Sandevistan',
    hint: rolled
      ? `Włączenie za Akcję: +${CPRED_SANDEVISTAN_BONUS} do rzutów na Inicjatywę przez minutę — od następnego rzutu. Potem godzina przerwy.`
      : `Włącz przed rzutem Inicjatywy — bez Akcji, +${CPRED_SANDEVISTAN_BONUS} do rzutu. Działa minutę, potem godzina przerwy.`,
    disabled: rolled && !isGm ? actionRefusal : null,
    cost: rolled ? 'action' : 'free',
  };
}

/**
 * The four facts a refusal needs, read off the tracker's budget view.
 *
 * The mapping used to live inline in the HUD, which was fine while the HUD was
 * the only reader. It is not: the tab „Walka" asks the same question about the
 * same participant, and two hand-rolled readings of `resources.find('action')`
 * is exactly how the two doors drifted apart in the first place.
 */
export function cpredTurnRefusalInput(
  turn: TurnBudgetView | null | undefined,
): CpredActionRefusalInput['turn'] {
  if (!turn) return null;
  const action = turn.resources.find((row) => row.id === 'action');
  const move = turn.resources.find((row) => row.id === 'move');
  const attacks = turn.resources.find((row) => row.id === 'attacks');
  return {
    actionSpent: action?.used === 1,
    moveSpent: (move?.used ?? 0) > 0,
    attackOpen: attacks !== undefined && attacks.used > 0 && attacks.used < attacks.max,
    // Why the resource is gone, when it was never there to spend: a wound that
    // took the Action away carries its own sentence (stage 14e).
    blockedAction: action?.blocked ?? null,
    blockedMove: move?.blocked ?? null,
  };
}

/**
 * Z tury nie zostało nic poza ruchem (etap 63a, zlecenie MG z 28.10) — wtedy
 * „Kończę turę” pulsuje. Akcja wydana albo zabrana, Akcja Ataku bez miejsca
 * na drugi strzał, Akcje Sieci wyczerpane i żaden rzut (Test Przeżywalności)
 * nie czeka. Metry się nie liczą: dochodzenie do osłony to wybór, nie zaległość.
 */
export function cpredTurnExhausted(turn: TurnBudgetView | null | undefined): boolean {
  if (!turn || turn.pendingRoll) return false;
  const input = cpredTurnRefusalInput(turn)!;
  if (!(input.actionSpent || input.blockedAction) || input.attackOpen) return false;
  const net = turn.resources.find((row) => row.id === 'net');
  return !net || net.used >= net.max;
}

/**
 * What a catalogue action needs to know about a figure before it can say no.
 *
 * A slice of `CpredHotbarInput` rather than the whole of it, because the tab
 * „Walka" asks this question too and has no weapons resolver to offer.
 */
export interface CpredActionRefusalInput {
  /** Status ids on the token — Powalony, Trzymany, Nieprzytomny… */
  statuses: readonly string[];
  turn: CpredHotbarInput['turn'];
  isGm: boolean;
  /** Metry ruchu do wydania — tylko Skok o nie pyta (`CpredHotbarInput`). */
  moveMetresLeft?: number | null;
  /** Etap 79f (G6): metry Skoku tej karty; brak = `JUMP_COST_M`. */
  jumpCostM?: number;
}

/**
 * Why a catalogue action is greyed out — the single answer both doors ask.
 *
 * Two doors, because stage 16f gave the map its own action bar while the tab
 * „Walka" kept its list: the bar went through this function and the tab asked
 * one question of its own („czy Akcja wydana"), so Bieg was live in the tab and
 * dead on the bar, and Wstrzymanie Akcji the other way round. The server
 * refused in both cases, so the rules were never in danger — what broke was the
 * interface's promise. Exported (10.09) so that promise has one author.
 *
 * Two exceptions carry the whole of the function. **Wstanie** must survive the
 * movement block: being Powalony is exactly the reason to press it, and a
 * button disabled by the condition it cures is a dead end. **Bieg** takes both
 * blocks plus the rule the catalogue itself states — RAW grants the second Move
 * Action only after the first has been used.
 */
export function cpredActionRefusal(
  actionId: string,
  input: CpredActionRefusalInput,
): string | null {
  const statusActionBlock = cpredActionBlock(input.statuses);
  const statusMoveBlock = cpredMovementBlock(input.statuses);
  const budgetSpent = !input.isGm && input.turn?.actionSpent === true;
  const actionRefusal =
    statusActionBlock ?? input.turn?.blockedAction ?? (budgetSpent ? ACTION_SPENT_REFUSAL : null);
  const moveRefusal = statusMoveBlock ?? input.turn?.blockedMove ?? null;
  // Akcja Ruchu płaci z drugiego zasobu, więc odmawia jej co innego. Pasek na
  // mapie nie ma tego przycisku (ruch robi się ciągnięciem figury), zakładka
  // „Walka" ma — i bez tej gałęzi wspólna odmowa wyszarzałaby ruch zdaniem
  // o wykorzystanej Akcji, czyli o zasobie, którego ten przycisk nie dotyka.
  if (actionId === CPRED_ACTION_JUMP) return jumpRefusal(input, moveRefusal);
  if (cpredAction(actionId)?.cost === 'move') return moveRefusal;
  return actionSlotRefusal(actionId, input, actionRefusal, moveRefusal);
}

/** Luz na zaokrąglenia metrów: „8 m z 8 m” nie może wrócić odmową. */
const JUMP_METRE_SLACK = 0.05;

/**
 * Czemu Skok jest szary (19.10.2026). Płaci metrami ruchu, nie Akcją, więc
 * odmawia mu to samo co marszowi — stan i rana na Ruchu — a do tego brak
 * `JUMP_COST_M` metrów: kto tyle nie ma w zasobie, nie skacze wcale. MG nie
 * odmawia budżet (14b), stan — tak.
 */
function jumpRefusal(
  input: Pick<CpredActionRefusalInput, 'isGm' | 'moveMetresLeft' | 'jumpCostM'>,
  moveRefusal: string | null,
): string | null {
  if (moveRefusal) return moveRefusal;
  const left = input.moveMetresLeft;
  if (input.isGm || left === null || left === undefined) return null;
  const cost = input.jumpCostM ?? JUMP_COST_M;
  if (left + JUMP_METRE_SLACK >= cost) return null;
  return `Skok kosztuje ${cost} m ruchu — zostało ci ${formatMetres(Math.max(0, left))}.`;
}

function actionSlotRefusal(
  actionId: string,
  input: Pick<CpredActionRefusalInput, 'turn' | 'isGm'>,
  actionRefusal: string | null,
  moveBlock: string | null,
): string | null {
  // The box only *opens* the panel; „w ramach Akcji" is charged when the new
  // allocation is saved. Greying it out on a spent Action would stop a Solo
  // reading what they allocated in a turn they had already used up.
  if (actionId === CPRED_ACTION_COMBAT_AWARENESS) return null;
  // Same bargain for the radio: the box opens the tier list, and the Action is
  // charged when the 1k10 is actually rolled. A Lawman who has already acted
  // must still be able to read which group would answer.
  if (actionId === CPRED_ACTION_BACKUP) return null;
  if (actionId === CPRED_ACTION_STAND_UP) return actionRefusal;
  if (actionId === CPRED_ACTION_RUN) {
    if (actionRefusal) return actionRefusal;
    if (moveBlock) return moveBlock;
    if (input.turn && !input.turn.moveSpent && !input.isGm) {
      return 'Bieg wymaga wcześniejszego wykonania Akcji Ruchu w tej turze.';
    }
    return null;
  }
  return actionRefusal;
}

/**
 * One weapon on the panel, with the fire modes it offers folded inside it
 * (stage 27h decision, 20.08).
 *
 * The flat list above stays exactly as it was, because it has a second reader:
 * a bot's turn (`bot-combat.ts`) hands the model „Arasaka Minami 10 · seria" as
 * one choice, and splitting weapon from mode there would mean asking a language
 * model two questions where one will do. What changed is the *panel*: three
 * boxes for one gun made a character with a single weapon look like a character
 * with three.
 */
export interface CpredHotbarWeaponGroup {
  kind: 'weapon';
  /** Stable across mode changes — the weapon is what this row *is*. */
  id: string;
  label: string;
  icon: CpredSlotIcon;
  weaponRowId: string;
  /** Attachment this row fires (stage 31), or null for the weapon itself. */
  attachmentId: string | null;
  /** The weapon's modes, in the order `cpredFireModes` gives them. Never empty. */
  modes: CpredHotbarWeaponSlot[];
}

/** A reload, a jam or a catalogue action — one thing, one box, nothing to fold. */
export interface CpredHotbarSingleGroup {
  kind: 'reload' | 'clear-jam' | 'vision' | 'action';
  id: string;
  label: string;
  icon: CpredSlotIcon;
  slot: CpredHotbarSlot;
}

export type CpredHotbarGroup = CpredHotbarWeaponGroup | CpredHotbarSingleGroup;

/**
 * Folds the flat bar into what the panel draws.
 *
 * Order is preserved — weapons in sheet order, then the reloads, then the
 * catalogue — because that is the order a turn is played in.
 */
export function cpredHotbarGroups(slots: readonly CpredHotbarSlot[]): CpredHotbarGroup[] {
  const groups: CpredHotbarGroup[] = [];
  const weaponIndex = new Map<string, CpredHotbarWeaponGroup>();

  for (const slot of slots) {
    if (slot.kind === 'weapon') {
      const key = weaponOptionKey(slot.weaponRowId, slot.attachmentId);
      const existing = weaponIndex.get(key);
      if (existing) {
        existing.modes.push(slot);
        continue;
      }
      const group: CpredHotbarWeaponGroup = {
        kind: 'weapon',
        id: `weapon:${key}`,
        label: slot.label,
        icon: slot.icon,
        weaponRowId: slot.weaponRowId,
        attachmentId: slot.attachmentId,
        modes: [slot],
      };
      weaponIndex.set(key, group);
      groups.push(group);
      continue;
    }
    groups.push({
      kind: slot.kind,
      id: slot.id,
      label: slot.label,
      icon: slot.icon,
      slot,
    });
  }

  return groups;
}

/**
 * Pasek HUD pokazuje tylko broń w rękach (02.11.2026, MG: „wszystkie bronie
 * na lewej belce to bałagan”).
 *
 * Broń schowana albo wypchnięta z rąk znika z paska razem ze swoim
 * przeładowaniem i usuwaniem usterki — dobywa się ją na karcie postaci.
 * Granat i broń statysty nie mają pojęcia „w ręku” (`outOfHand` zawsze false),
 * więc zostają. Filtr działa na płaskiej liście *przed* `cpredHotbarGroups`,
 * żeby grupy powstawały z tego, co widać. `hotbarSlotsFor` zostaje pełne:
 * bot i serwer czytają z niego odmowy po id.
 */
export function cpredHotbarInHand(slots: readonly CpredHotbarSlot[]): {
  slots: CpredHotbarSlot[];
  /** Nazwy broni zdjętych z paska, w kolejności karty, bez powtórzeń. */
  holstered: string[];
} {
  const away = new Set<string>();
  const kept = new Set<string>();
  const names = new Map<string, string>();
  for (const slot of slots) {
    if (slot.kind !== 'weapon') continue;
    const key = weaponOptionKey(slot.weaponRowId, slot.attachmentId);
    if (slot.outOfHand) {
      away.add(key);
      if (!names.has(key)) names.set(key, slot.label);
    } else kept.add(key);
  }
  for (const key of kept) away.delete(key);
  if (away.size === 0) return { slots: [...slots], holstered: [] };
  const hidden = (slot: CpredHotbarSlot): boolean => {
    if (slot.kind === 'weapon')
      return away.has(weaponOptionKey(slot.weaponRowId, slot.attachmentId));
    if (slot.kind === 'reload' || slot.kind === 'clear-jam') {
      const key = slot.id.slice(slot.id.indexOf(':') + 1);
      return away.has(key);
    }
    return false;
  };
  return {
    slots: slots.filter((slot) => !hidden(slot)),
    holstered: [...new Set([...away].map((key) => names.get(key)!))],
  };
}

/**
 * The mode a weapon group should fire in, given what the user last picked.
 *
 * Falls back to the first mode rather than to `'single'`: the list comes from
 * the weapon itself, and a homebrew row that somehow offers no single shot must
 * still end up with something in hand. A remembered mode the weapon no longer
 * has — the round in the magazine changed, the row was edited — is dropped
 * rather than honoured.
 */
export function cpredWeaponModeSlot(
  group: CpredHotbarWeaponGroup,
  remembered: CpredAttackMode | undefined,
): CpredHotbarWeaponSlot {
  const wanted = remembered ? group.modes.find((slot) => slot.mode === remembered) : undefined;
  return wanted ?? group.modes[0]!;
}
