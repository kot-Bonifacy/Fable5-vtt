import { isValidCompendiumId } from './ids.js';
import { hpMax } from './derived.js';
// Type-only on purpose: `creation.ts` reads the registry, so a value import
// here would close a cycle around two module-level constants.
import type { CpredCreationData } from './creation.js';
import {
  CYBERWARE_SLOTS_MAX,
  HUMANITY_MAX_PENALTY_BORGWARE,
  HUMANITY_MIN,
  humanityMaxWith,
  isCyberwareBodySlot,
  isCyberwareInstall,
  isCyberwareLimb,
  isCyberwareType,
  type CyberwareBodySlot,
  type CyberwareInstall,
  type CyberwareInstallation,
} from './cyberware.js';
import { isHousingOption, isLifestyleLevel, type CpredLifestyle } from './economy.js';
import {
  cpredLegacyPharmaPicks,
  cpredReadPharmaPicks,
  isPharmaceuticalId,
  type CpredPharmaceuticalId,
} from './pharma.js';
import { CPRED_AMMO_PATTERNS, cpredAmmoPatternCounted, type CpredAmmoPattern } from './ammo.js';
import { readCpredWoundSuspension, type CpredWoundSuspension } from './woundsuspension.js';
import { readCpredCryo, readCpredCryoUsed, type CpredCryoState } from './cryo.js';
import { readCpredSandevistan, type CpredSandevistanState } from './sandevistan.js';
import {
  readCpredCounterHaggle,
  readCpredDebts,
  readCpredHaggleOpponent,
  type CpredCounterHaggle,
  type CpredDebt,
  type CpredHaggleOpponent,
} from './haggling.js';
import { readCpredFans, type CpredFanGroup } from './rolefans.js';
import {
  readCpredPublications,
  readCpredRumourWeek,
  type CpredPublication,
  type CpredRumourWeek,
} from './rolerumours.js';
import { readCpredBackupCalls } from './backuplog.js';
import { cpredEmptyChems, isCpredDrugId, readCpredChems, type CpredChems } from './drugs.js';
// Type-only the other way round: `roleability.ts` reads this file's sheet type,
// so only its values travel here — the same bargain `creation.ts` makes above.
import {
  cpredCombatAwarenessProblem,
  cpredFabricationProblem,
  cpredItemUpgrade,
  cpredMedicineProblem,
  readCpredCombatAwareness,
  readCpredFabrication,
  readCpredHaggle,
  readCpredFleet,
  readCpredFormerRoles,
  readCpredMedicine,
  readCpredTeam,
  CPRED_COMBAT_AWARENESS_PROBLEMS,
  CPRED_SPECIALTY_PROBLEMS,
  type CpredCombatAwareness,
  type CpredFabrication,
  type CpredFleetRow,
  type CpredHaggleStruck,
  type CpredMedicine,
  type CpredRoleRank,
  type CpredTeamMember,
} from './roleability.js';
import {
  createDefaultLifepath,
  validateLifepath,
  type CpredLifepath,
  type CpredLifepathData,
} from './lifepath.js';
import {
  ARMOR_LOCATIONS,
  ARMOR_PENALTY_MIN,
  ARMOR_SP_MAX,
  CPRED_HEAD_DAMAGE_MULTIPLIER,
  CPRED_HEAD_DAMAGE_MULTIPLIER_MAX,
  INJURY_ACTION_PENALTY_MIN,
  INJURY_CONDITION_MAX_LENGTH,
  INJURY_MOVE_PENALTY_MIN,
  type ArmorLocation,
  type CpredConditionalPenalty,
} from './locations.js';
import {
  NET_PROGRAM_CLASSES,
  NET_PROGRAM_STAT_MAX,
  NET_PROGRAM_TARGETS,
  netProgramSlots,
  readNetProgramEffects,
  type CpredNetProgramProfile,
  type CpredNetrunningData,
  type NetProgramClass,
  type NetProgramTarget,
} from './netrunning.js';
import { cpredSheetHpMax, sanitizeStatBlock, type CpredStatBlock } from './statblock.js';
import { cpredChromeModOf } from './chromestats.js';
import { isCpredScopeSight, type CpredScopeSight } from './attachments.js';
import { cpredGearLightProfile } from './lightgear.js';
import { readCpredContainer, type CpredContainer } from './container.js';
import { cpredAnimalBody, readCpredCreature, type CpredCreature } from './animals.js';
import { isCpredKeyId } from './lock.js';
import { cpredIsBareHandsRow, cpredWithBareHands } from './barehands.js';
import {
  cpredChromeWeaponNeedsHand,
  cpredChromeWeaponSourceId,
  cpredIsChromeWeaponKey,
  cpredIsChromeWeaponRow,
  cpredWithChromeWeapons,
} from './cyberweapons.js';
import { cpredWithChromeShields } from './chromeshield.js';
import { cpredWithChromePlating } from './chromeplating.js';
import { cpredChromeWithStamps } from './chromestamps.js';
import { cpredWithSettledStashes } from './chromestash.js';
import {
  cpredEmpDeadArms,
  cpredEmpRowOff,
  readCpredEmpOff,
  type CpredEmpOffState,
  type CpredEmpSheet,
} from './chromeemp.js';
import { cpredIsMountRowId } from './mountrows.js';
import {
  CPRED_STAT_IDS,
  CPRED_STAT_LABELS,
  CPRED_SHEET_STAT_MIN,
  CPRED_STAT_MAX,
  SKILL_LEVEL_MAX,
  SKILL_LEVEL_MIN,
  type CpredStatId,
  type CpredStats,
} from './stats.js';
import {
  CPRED_STAT_EFFECTS_MAX,
  readCpredStatEffects,
  type CpredStatEffect,
} from './stateffects.js';

/**
 * CP RED sheet data stored in the character's JSON column. `schemaVersion`
 * gates future migrations (stages 12/22 add fields). Validation lives here so
 * the server and the client reject the same inputs with the same Polish
 * messages.
 *
 * Version 2 (stage 15) added armor locations with ablated SP, the list of
 * Critical Injuries and the Death Save counter. Older rows simply lack those
 * keys — `parseCharacterData` fills them in, so no data migration is needed.
 */

export const CPRED_SCHEMA_VERSION = 2;

export { SKILL_LEVEL_MIN, SKILL_LEVEL_MAX } from './stats.js';
export const ROLE_RANK_MIN = 1;
export const ROLE_RANK_MAX = 10;
export const EDDIES_MAX = 10_000_000;
export const NOTES_MAX_LENGTH = 10_000;
/**
 * Three short prose fields the official sheet prints and the model did not know
 * until stage 27b: „Uzależnienia" beside the Critical Injuries, „Styl" and
 * „Amunicja" in the equipment column. All three are lines on paper, not
 * mechanics — nothing reads them but the sheet — so one modest cap serves them.
 */
export const SHEET_LINE_MAX_LENGTH = 400;
export const ITEM_ROWS_MAX = 40;
export const ITEM_NAME_MAX_LENGTH = 64;
export const ITEM_NOTES_MAX_LENGTH = 200;
export const ITEM_FIELD_MAX_LENGTH = 32;
export const ITEM_QTY_MAX = 999;
export const CRITICAL_INJURY_ROWS_MAX = 12;
export const CRITICAL_INJURY_EFFECT_MAX_LENGTH = 400;
/** Levels the rulebook's Reputation table prints (s. 193, stage 23c). */
export const REPUTATION_LEVEL_MIN = 1;
export const REPUTATION_LEVEL_MAX = 10;
/** Deeds one sheet may carry. Generous — it is a career, not an inventory. */
export const REPUTATION_SOURCE_ROWS_MAX = 30;
export const REPUTATION_NOTE_MAX_LENGTH = 160;
/** Death Saves already taken — the counter only grows while at 0 HP. */
export const DEATH_SAVES_MAX = 20;

/**
 * The nine skill categories of the rulebook, in the order the official sheet
 * prints them: alphabetical by the *Polish* label (Broń Dystansowa, Ciało,
 * Edukacja, Kontrola, Spostrzegawczość, Technika, Umiejętności Społeczne,
 * Walka Wręcz, Występy). Sorting by the English ids — which is what this list
 * used to do, despite the comment claiming otherwise — put Ciało before Broń
 * Dystansowa and made the sheet disagree with the printed one (stage 27a).
 */
export const CPRED_SKILL_GROUPS = [
  'ranged',
  'body',
  'education',
  'control',
  'awareness',
  'technique',
  'social',
  'melee',
  'performance',
] as const;
export type CpredSkillGroup = (typeof CPRED_SKILL_GROUPS)[number];

export const CPRED_SKILL_GROUP_LABELS: Record<CpredSkillGroup, string> = {
  awareness: 'Spostrzegawczość',
  body: 'Ciało',
  control: 'Kontrola',
  education: 'Edukacja',
  melee: 'Walka wręcz',
  performance: 'Występy',
  ranged: 'Broń dystansowa',
  social: 'Umiejętności społeczne',
  technique: 'Technika',
};

export function isCpredSkillGroup(value: unknown): value is CpredSkillGroup {
  return typeof value === 'string' && (CPRED_SKILL_GROUPS as readonly string[]).includes(value);
}

/**
 * „Język" — the skill whose name has lived in `lifepath.language` since 25b,
 * because it is picked next to the Culture of Origin that grants it.
 */
export const CPRED_LANGUAGE_SKILL_ID = 'language';

/**
 * The skills the rulebook makes you *name* when you buy a level (s. 81):
 * „Zawsze, gdy podnosisz tę Umiejętność, musisz wybrać, którą specjalizację
 * rozwijasz" (Nauka) — and the same sentence under Wiedza lokalna, Gra na
 * instrumencie and Sztuki walki.
 *
 * `language` is the fifth of them and is deliberately NOT here: it already had
 * a home. Everything that displays a name goes through `cpredSkillSpecialty`,
 * which knows about both.
 */
export const CPRED_SPECIALTY_SKILL_IDS = [
  'science',
  'local-expert',
  'play-instrument',
  'martial-arts',
] as const;

/** „Fizyka", „Karate", „Watson" — one line, not an essay. */
export const SKILL_SPECIALTY_MAX_LENGTH = 60;

/** Does this skill ask „w czym?" before a level on it means anything? */
export function cpredSkillNeedsSpecialty(skillId: string): boolean {
  return (
    skillId === CPRED_LANGUAGE_SKILL_ID ||
    (CPRED_SPECIALTY_SKILL_IDS as readonly string[]).includes(skillId)
  );
}

/**
 * The field a skill's level was bought in, or '' when nobody has named one.
 *
 * The only supported way to read it: `language` answers out of the Lifepath,
 * the other four out of `skillSpecialties`, and a caller that reaches for
 * either map by hand will get one of the two cases wrong.
 */
export function cpredSkillSpecialty(
  data: Pick<CpredCharacterData, 'skillSpecialties' | 'lifepath'>,
  skillId: string,
): string {
  if (skillId === CPRED_LANGUAGE_SKILL_ID) return data.lifepath?.language?.trim() ?? '';
  return data.skillSpecialties?.[skillId]?.trim() ?? '';
}

/**
 * „Nauka (Fizyka)" for the sheet, the roll card and the bot's menu — and plain
 * „Nauka" while the field is still blank, because a lie in brackets is worse
 * than a missing bracket.
 */
export function cpredSkillLabel(
  skill: Pick<CpredSkillDefinition, 'id' | 'name'>,
  data: Pick<CpredCharacterData, 'skillSpecialties' | 'lifepath'> | null | undefined,
): string {
  if (!data || !cpredSkillNeedsSpecialty(skill.id)) return skill.name;
  const specialty = cpredSkillSpecialty(data, skill.id);
  return specialty ? `${skill.name} (${specialty})` : skill.name;
}

/** One entry of `cpred/skills.json` (public samples or the private full set). */
export interface CpredSkillDefinition {
  id: string;
  name: string;
  stat: (typeof CPRED_STAT_IDS)[number];
  /** Advancement cost multiplier (×2 skills); unused until stage 24. */
  multiplier?: number;
  /** Rulebook category; absent skills fall into a trailing "Inne" group. */
  group?: CpredSkillGroup;
  /** What the skill covers — rulebook text, so only the private file has it. */
  description?: string;
}

/** One entry of `data/public/cpred/roles.json`. */
export interface CpredRoleDefinition {
  id: string;
  name: string;
  /** Polish name of the role's special ability (e.g. "Zmysł Walki"). */
  ability: string;
  /**
   * One sentence on who plays this Role, written for the VTT rather than
   * quoted (naprawa kreatora 2b) — the creator's Role cards show it.
   */
  summary?: string;
}

/** Parsed system data files, with id sets for O(1) validation. */
export interface CpredRegistry {
  skills: CpredSkillDefinition[];
  skillIds: ReadonlySet<string>;
  roles: CpredRoleDefinition[];
  roleIds: ReadonlySet<string>;
  /**
   * Character-creation tables (stage 25a). Null until `withCreationData` puts
   * them in — the creator is the only thing that reads them, and every other
   * caller of `buildCpredRegistry` predates them.
   */
  creation: CpredCreationData | null;
  /**
   * Lifepath tables (stage 25b). Null until `withLifepathData` puts them in;
   * the Lifepath step of the creator and the sheet's page two are the only
   * things that read them.
   */
  lifepath: CpredLifepathData | null;
  /**
   * Netrunning tables (stage 26a). Null until `withNetrunningData` puts them
   * in; the architecture generator and the Net Action budget are the only
   * things that read them.
   */
  netrunning: CpredNetrunningData | null;
}

export const EMPTY_CPRED_REGISTRY: CpredRegistry = {
  skills: [],
  skillIds: new Set(),
  roles: [],
  roleIds: new Set(),
  creation: null,
  lifepath: null,
  netrunning: null,
};

function isStatId(value: unknown): value is CpredSkillDefinition['stat'] {
  return typeof value === 'string' && (CPRED_STAT_IDS as readonly string[]).includes(value);
}

/** Builds the registry from the raw parsed JSON files, dropping malformed rows. */
export function buildCpredRegistry(rawSkills: unknown, rawRoles: unknown): CpredRegistry {
  const skillsInput = (rawSkills as { skills?: unknown })?.skills;
  const rolesInput = (rawRoles as { roles?: unknown })?.roles;
  const skills = (Array.isArray(skillsInput) ? skillsInput : [])
    .filter(
      (entry): entry is CpredSkillDefinition =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as CpredSkillDefinition).id === 'string' &&
        typeof (entry as CpredSkillDefinition).name === 'string' &&
        isStatId((entry as CpredSkillDefinition).stat),
    )
    // An unknown category must not create a phantom group on the sheet, so it
    // is dropped rather than trusted; the skill itself still shows up.
    .map((entry) =>
      entry.group !== undefined && !isCpredSkillGroup(entry.group)
        ? { ...entry, group: undefined }
        : entry,
    );
  const roles = (Array.isArray(rolesInput) ? rolesInput : [])
    .filter(
      (entry): entry is CpredRoleDefinition =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as CpredRoleDefinition).id === 'string' &&
        typeof (entry as CpredRoleDefinition).name === 'string' &&
        typeof (entry as CpredRoleDefinition).ability === 'string',
    )
    // A summary that is not text would print „[object Object]" on a Role card.
    .map((entry) =>
      entry.summary !== undefined && typeof entry.summary !== 'string'
        ? { ...entry, summary: undefined }
        : entry,
    );
  return {
    skills,
    skillIds: new Set(skills.map((s) => s.id)),
    roles,
    roleIds: new Set(roles.map((r) => r.id)),
    creation: null,
    lifepath: null,
    netrunning: null,
  };
}

/** A skill category with its skills, ready to render as one block. */
export interface CpredSkillGroupView {
  id: CpredSkillGroup | 'other';
  label: string;
  skills: CpredSkillDefinition[];
}

/**
 * Skills split into the rulebook's categories, in its order. Skills with no
 * category (the public sample file has none) end up in a trailing group, so a
 * fresh clone still shows every row.
 */
export function groupedSkills(registry: CpredRegistry): CpredSkillGroupView[] {
  const groups: CpredSkillGroupView[] = CPRED_SKILL_GROUPS.map((id) => ({
    id,
    label: CPRED_SKILL_GROUP_LABELS[id],
    skills: [],
  }));
  const other: CpredSkillGroupView = { id: 'other', label: 'Umiejętności', skills: [] };
  for (const skill of registry.skills) {
    const group = skill.group ? groups.find((entry) => entry.id === skill.group) : undefined;
    (group ?? other).skills.push(skill);
  }
  const filled: CpredSkillGroupView[] = groups.filter((group) => group.skills.length > 0);
  if (other.skills.length > 0) filled.push(other);
  return filled;
}

/** A plain equipment-ish row (cyberware, and the base of the other rows). */
export interface CpredItemRow {
  id: string;
  name: string;
  notes: string;
  /**
   * Compendium entry this row came from (stage 13), e.g. "weapon.zgrzyt-9".
   * The row keeps its own copy of the numbers so a sheet stays readable when
   * the catalogue changes; the reference is what links it back to the card.
   */
  compendiumId?: string;
  /**
   * „Za pomocą tej specjalizacji dany przedmiot można ulepszyć tylko raz"
   * (s. 148, stage 30b) — id of the one Ulepszanie effect this thing carries.
   *
   * On the base row rather than on each kind, because the rulebook's list
   * reaches weapons, armour, gear and chrome alike, and „only once" is a
   * property of the *object*, not of the column it happens to sit in.
   */
  upgrade?: string;
  /**
   * Przy `exoticAmmo` — rodzaj amunicji niestandardowej, na który Technik
   * przebudował broń egzotyczną (wpis Kompendium). Jedzie z `upgrade`, także
   * przez wyjęcie wszczepu z bronią (`upgradestamp.ts`).
   */
  upgradeAmmoId?: string;
}

export interface CpredGearRow extends CpredItemRow {
  qty: number;
  /**
   * Co robi zużycie jednej sztuki — id środka z `CPRED_PHARMACEUTICALS`
   * (`pharma.antybiotyk` …). Nieobecne na zwykłym wierszu: łom nie zużywa się
   * przez to, że jest łomem.
   *
   * Na wierszu ekwipunku, a nie w osobnej tabeli karty, świadomie: dawka *jest*
   * przedmiotem — waży, kupuje się ją, ginie razem z plecakiem — i `qty` liczy
   * ją tak samo jak naboje. Osobna lista rozjechałaby się z ekwipunkiem przy
   * pierwszym „oddaję Rico dwie fiolki".
   */
  consumable?: string;
  /**
   * Pudełko amunicji (etap 46c) — wiersz wyposażenia, a nie osobna lista, żeby
   * przekazanie, łup, handel i półka handlarza działały bez nowej gałęzi.
   * `qty` liczy **naboje** (granaty, rakiety), nie paczki. Skleja się po
   * rodzaju i kalibrze, nie po nazwie ani wpisie (`cpredAmmoStockKeyOf`).
   */
  ammo?: CpredGearAmmo;
  /**
   * Klucz do pojemnika (etap 46b) — uchwyt `CpredContainer.keyId`, losowy, nie
   * id karty pojemnika (#40). Wydaje go MG („Wydaj klucz”); klucz na karcie
   * otwierającego otwiera zamek bez Testu.
   */
  key?: string;
  /**
   * Egzoszkielet podłączony do użytkownika (etap 59a) — „Podłączony do
   * ramownicy użytkownik ma BC 12” — albo gogle na głowie (etap 85). Liczy się wyłącznie na wierszu, który
   * `CPRED_CHROME_MODS` zna jako `needsConnected`; na każdym innym odpada przy
   * zapisie. Przełącza go właściciel jak założenie pancerza.
   */
  connected?: boolean;
  /**
   * Źródło światła wyjęte i zapalone (31.10.2026) — latarka, flara, światło
   * chemiczne. Liczy się wyłącznie na wierszu, który `cpredGearLightProfile`
   * zna; na każdym innym odpada przy zapisie. Przełącza go właściciel jak
   * podłączenie egzoszkieletu, a serwer niesie go na światło figur karty.
   */
  lit?: boolean;
  /**
   * Zużyte ładunki kriopompy (etap 71d2, G19) — liczy się wyłącznie na
   * wierszu, który `cpredIsCryopump` zna jako pompę; na każdym innym odpada
   * przy zapisie. Ładunków zostaje `cpredCryopumpCharges` (pojemność zależy
   * od Obsługi kriosystemów Medyka). Pisze go silnik (`character:cryo`).
   */
  cryoUsed?: number;
  /**
   * Etap 79d1 (B4): Umiejętność Czipu Umiejętności wyjętego do Wyposażenia —
   * czip pamięta, na co go nagrano, a ponowne włożenie znanego czipu nie
   * kosztuje UC. Pisze ją serwer przy wyjęciu; łata gracza jej nie zmieni
   * (`GEAR_FREE`). Bez Umiejętności (świeży czip z Kompendium) — brak pola.
   */
  skillId?: string;
  /**
   * Etap 79h2 (G13): id wiersza wszczepu ze schowkiem (Kieszeń podskórna,
   * schowek Wampirków), w którym ta sztuka siedzi — przeszukanie jej nie widzi.
   * Pisze wyłącznie `character:stash`; normalizacja zdejmuje schowek bez
   * wszczepu (`chromestash.ts`).
   */
  stash?: string;
  /**
   * Etap 80 (MG 09.12): chrom wycięty z ciała w terenie, jeszcze nieoczyszczony
   * przez Medyka — nie da się go wszczepić, handlarz daje za niego połowę.
   * Pisze go wyłącznie `chrome:cut`, zdejmuje usługa Medyka „Oczyszczenie”;
   * łata gracza go nie zmieni (`itemlocks.ts`). Tylko przy wierszu z wpisem.
   */
  dirty?: true;
  /**
   * Poprawka etapu 84 (MG 13.12): montaż tego wszczepu jest już opłacony —
   * nowy z Kompendium (operacja w cenie, s. 111) albo po „Oczyszczeniu”. Medyk
   * wszczepia go za 0 ed. Stawia `economy:buy` i `performClean`; znika razem
   * z wierszem przy montażu, więc wyjęty chrom wraca bez niego.
   */
  fittingPaid?: true;
}

/**
 * Co siedzi w pudełku (etap 46c).
 *
 * `calibre` to rodzina z pola „Amunicja” typu broni („C. Pistolet”,
 * „Granaty”), ta sama, którą wiersz broni drukuje w `ammoType` — decyzja MG
 * z 09.10: granat pasuje i do ręki, i do granatnika. `ammoId` to wpis
 * amunicji z efektami albo `null` dla zwykłej (wpis bez efektów też jest
 * „zwykłą”). `pattern` mówi, w jakiej paczce się go kupuje (s. 344).
 */
export interface CpredGearAmmo {
  ammoId: string | null;
  calibre: string;
  pattern: CpredAmmoPattern;
}

/** Najdłuższa nazwa kalibru, jaką przyjmuje walidacja wiersza. */
export const CPRED_CALIBRE_MAX_LENGTH = 40;

function readGearAmmo(raw: unknown): CpredGearAmmo | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const value = raw as Partial<Record<keyof CpredGearAmmo, unknown>>;
  const ammoId =
    value.ammoId === null || value.ammoId === undefined
      ? null
      : typeof value.ammoId === 'string' && isValidCompendiumId(value.ammoId)
        ? value.ammoId
        : undefined;
  if (ammoId === undefined) return undefined;
  if (typeof value.calibre !== 'string') return undefined;
  const calibre = value.calibre.trim();
  if (calibre.length === 0 || calibre.length > CPRED_CALIBRE_MAX_LENGTH) return undefined;
  if (!(CPRED_AMMO_PATTERNS as readonly unknown[]).includes(value.pattern)) return undefined;
  return { ammoId, calibre, pattern: value.pattern as CpredAmmoPattern };
}

/**
 * A piece of chrome that is already in the body (stage 23a).
 *
 * Everything the rules need is copied off the catalogue entry at install time —
 * the family, the ceiling penalty, the slots — so the row answers „co to ze mną
 * robi" without a second lookup, and stays truthful after the GM edits the
 * table. What is *not* copied is the price: buying is stage 23b.
 */
export interface CpredCyberwareRow extends CpredItemRow, CyberwareInstallation {
  /** Humanity this piece actually cost when it went in — provenance. */
  humanityLoss?: number;
  /** Where it was fitted, for the sheet's line („Klinika"). */
  install?: CyberwareInstall;
  /**
   * Which box of page three the piece sits in (stage 27c) — the answer to
   * „które oko?", which stage 23a left to the prose because no rule reads it.
   *
   * Optional, and written by the player rather than the install: an eye or a
   * limb with none simply waits beside the silhouette to be placed, and every
   * other family has exactly one place it can go.
   */
  bodySlot?: CyberwareBodySlot;
  /**
   * Czip Umiejętności (etap 59a): którą Umiejętność niesie — id z
   * `skills.json`. Brak znaczy „czip jeszcze bez nazwy” i nie daje nic.
   * Gracz wpisuje ją raz, zmienia już tylko MG (`cpredPlayerItemPatchProblem`):
   * czip kupuje się na konkretną Umiejętność, a nie na każdą po kolei.
   */
  skillId?: string;
}

export interface CpredWeaponRow extends CpredItemRow {
  /** Damage notation, e.g. "3k6" — free text until the compendium (stage 12). */
  damage: string;
  /**
   * Rounds left in the magazine (stage 16). A single shot spends one, a burst
   * ten; at zero the weapon has to be reloaded before it fires again.
   */
  ammoCurrent: number;
  /**
   * Magazine size. Zero means „this weapon does not count rounds" — melee
   * weapons, and bows, whose arrows the rules explicitly do not track.
   */
  ammoMax: number;
  /** Ammunition loaded, as printed on the sheet ("Karabinowa", "Śrutowa"). */
  ammoType: string;
  /**
   * Kind of round in the magazine (stage 16g): a compendium id of an ammunition
   * entry, e.g. „ammo.armour-piercing". Absent means ordinary ammunition, which
   * has no entry because it has no effects („Nie ma cech specjalnych", s. 345).
   *
   * A second field beside `ammoType` rather than a replacement, because the two
   * answer different questions: `ammoType` is the calibre the sheet prints
   * („Karabinowa"), this is what the round *does*.
   */
  ammoId?: string;
  /** Rate of fire ("LA" on the Polish sheet). */
  rof: string;
  /**
   * Attachments bolted to this weapon, by compendium id (stage 31, s. 342).
   *
   * A list on the row rather than an inventory of its own, and the reason is
   * the one `ammoId` gives: an attachment is not carried, it is *fitted*. What
   * it does to the gun is read out of the catalogue at the moment the shot is
   * planned, so a GM editing the table changes every rifle in the campaign at
   * once — and an id the catalogue forgot simply frees its slot again.
   */
  attachmentIds?: string[];
  /**
   * Etap 79h2 (G13): id wiersza Ukrytej kabury, w której ta broń siedzi, gdy
   * nie jest w rękach — przeszukanie jej wtedy nie widzi (`chromestash.ts`).
   */
  stash?: string;
  /**
   * Rounds left in each bolted-on weapon, by attachment id (stage 31).
   *
   * The underbarrels carry their own magazine — „jako Granatnik z tylko jednym
   * granatem w magazynku" — and it is not the host's: firing the launcher must
   * not empty the rifle. A map rather than one number because the row does not
   * get to assume there is only ever one such attachment, even though the slot
   * arithmetic currently makes it so.
   */
  attachmentAmmo?: Record<string, number>;
  /**
   * Kind of round loaded in each bolted-on weapon, by attachment id (02.09).
   *
   * The host's `ammoId` cannot answer this: the rifle is holding rifle rounds
   * and the launcher under it is holding a grenade, and until this field
   * existed the underbarrel was hard-wired to ordinary ammunition — which meant
   * **no smoke and no gas could ever be fired from it**, the one delivery the
   * rules give those rounds („Amunicja dymna", s. 345). A map for the reason
   * `attachmentAmmo` is one: the row does not get to assume there is only ever
   * one such attachment.
   */
  attachmentAmmoId?: Record<string, string>;
  /**
   * „Broń niskiej jakości zaczyna źle działać zawsze, gdy dojdzie do Krytycznej
   * Porażki … Dopóki w ramach Akcji nie usuniesz usterki, broń nie nadaje się
   * do użytku" (s. 244).
   *
   * On the row rather than derived, because a jam is a fact about *this* gun at
   * *this* moment — the catalogue says the Dai Lung is poor quality, the row
   * says today's one is currently a paperweight. Absent means working, which is
   * what every weapon that is not of poor quality always is.
   */
  jammed?: boolean;
  /**
   * Celownik tej broni patrzy w tym trybie (zlecenie MG z 29.11.2026, od
   * etapu 85 z nazwą trybu zamiast `nightSightOn: true`) — noktowizyjny albo
   * termowizyjny, wbudowany (Gunmart Midnight Defender) albo dołożony.
   *
   * Działa tylko w rękach i tylko w tym trybie: wtedy figura widzi na ciemnej
   * scenie jak z cyberokiem (`cpredSheetSenses`), a planer ataku zeruje kary
   * za ciemność i dym. Brak pola to wyłączony. Gracz nie zmienia go łatą karty (`WEAPON_FREE` go nie
   * ma) — ustawia go wyłącznie serwer razem z trybem wzroku (`vision:mode`,
   * `weapon:draw`), sprawdziwszy, że celownik tego trybu na broni jest.
   */
  sightOn?: CpredScopeSight;
  /**
   * Etap 79e1 (M9): wiersz cyberbroni — klucz z `CPRED_CHROME_WEAPONS`
   * (`cyberweapons.ts`). Pisze go wyłącznie normalizacja karty razem z id
   * `chrome:<id wszczepu>`; czytają go `cpredChromeWeaponResolved` (ręce,
   * jakość, ukrycie) i reguła wolnej dłoni (`cpredChromeWeaponReady`).
   */
  chromeWeapon?: string;
}

/** Rounds a magazine may hold on the sheet — the compendium's own cap. */
export const WEAPON_AMMO_MAX = 500;

/**
 * Attachments one weapon row may carry — the rulebook's three slots, plus the
 * one a Technik's Ulepszanie adds (etap 71d1, `CPRED_WEAPON_SLOTS_CEILING`).
 */
export const WEAPON_ATTACHMENTS_MAX = 4;

/**
 * Ile rąk ma postać (etap 41) — dwie, i to jest cały model.
 *
 * Liczba, a nie lista nazwanych rąk („lewa", „prawa"), bo żadna reguła CP RED
 * nie pyta, **która** ręka trzyma pistolet; pytają wyłącznie o to, czy jest
 * wolna. Cyberręka nie dokłada trzeciej: jest ręką na miejsce ręki.
 */
export const CPRED_HANDS = 2;

/**
 * Ile broni postać trzyma naraz — jedną (decyzja MG z 29.10.2026), choć rąk
 * jest dwie. Pozostałe leżą w ekwipunku i trzeba je dobyć, a dobycie przy
 * pełnej ręce jest zamianą za Akcję (`weapon:draw`). Poza limitem stoją
 * Bijatyka, Sztuki walki i granaty ręczne (`cpredWeaponOutsideHands`): są
 * zawsze pod ręką i nigdy nie trafiają do rąk.
 */
export const CPRED_DRAWN_WEAPONS_MAX = 1;

export interface CpredArmorRow extends CpredItemRow {
  /** Stopping Power the piece has when undamaged ("OB" on the Polish sheet). */
  sp: number;
  /** SP left after ablation; repairs put it back up to `sp`. */
  spCurrent: number;
  /**
   * „Prowizorka" holding this piece together (s. 147, stage 30b): what its
   * ablated SP was before the Technik patched it, so the button that ends the
   * bodge knows where to put it back. Absent on every piece nobody bodged.
   *
   * Od etapu 71d1 (G12) łata niesie terminy jak efekt czasowy — rundę
   * trwającej walki i minutę zegara świata — i puszcza sama
   * (`cpredFieldRepairExpired`). Łata sprzed 71d1 ich nie ma.
   */
  fieldRepair?: {
    restoredFrom: number;
    minutes: number;
    expiresAtRound?: number;
    expiresAtMinute?: number;
  };
  /**
   * Prowizorka już raz puściła (etap 71c0, TEC-06): „nie można go ponownie
   * tymczasowo naprawić, dopóki nie zostanie zupełnie naprawiony w zwykły
   * sposób” (s. 147). Znacznik znika sam, gdy bieżące OB wróci do pełnego —
   * to jest „zupełna naprawa” (↻ MG, a od 71c2 Test naprawy) — w czytniku
   * karty, więc żadna ścieżka zapisu nie musi o nim pamiętać.
   */
  fieldRepairSpent?: true;
  /** Where it is worn — decides which hit it stops (stage 15). */
  location: ArmorLocation;
  /**
   * Sztuka z kapturem (zasada domowa MG z 24.11.2026, `armorFitsHeadAndBody`):
   * stoi na korpusie i chroni też głowę jednym OB. Tylko przy `location: 'body'`.
   */
  coversHead?: true;
  /** Carried but not worn armor protects nothing; absent means worn. */
  equipped?: boolean;
  /**
   * Penalty this piece puts on REF/ZW/RUCH, as a negative number (stage 14c).
   * Copied from the catalogue when the armor is bought, like `sp` — so a
   * hand-edited one-off („ta kurtka ma podszewkę") stays hand-edited.
   */
  penalty?: number;
}

/**
 * Gdzie postać jest w procesie naturalnego leczenia (s. 222–223).
 *
 * Dwa pola, a nie dwa luźne wiersze karty, bo obu dotyczy ta sama reguła
 * kasowania: rana, która otwiera się na nowo, zabiera i ustabilizowanie,
 * i tydzień antybiotyku — proces zaczyna się od zera.
 */
export interface CpredRecovery {
  /**
   * „Aby rozpocząć proces naturalnego leczenia, musisz zostać ustabilizowany"
   * (s. 222). Ustawia je udane Ustabilizowanie — na **każdym** progu ran,
   * nie tylko przy Śmiertelnie Rannym, bo PT ustabilizowania podręcznik podaje
   * dla wszystkich trzech progów.
   */
  stabilized: boolean;
  /**
   * Ile dni działania Antybiotyku zostało (0–7, s. 150). Liczone w **dniach
   * odpoczynku**, nie w kalendarzu — projekt nie ma jeszcze zegara świata
   * (etap 37), a jedyny czytelnik tej liczby i tak odlicza je po jednym.
   * „Efekty kilku antybiotyków nie kumulują się": druga dawka ustawia licznik
   * z powrotem na siedem, a nie na czternaście.
   */
  antibioticDays: number;
}

/** Ile dni działa jedna dawka Antybiotyku (s. 150). */
export const CPRED_ANTIBIOTIC_DAYS = 7;

/** Etap 79d1 (B4): ile czipów karta pamięta — dużo więcej, niż mieści ciało. */
export const CPRED_KNOWN_CHIPS_MAX = 64;

/** Pamięć czipów z karty: napisy do 160 znaków, bez powtórzeń, z limitem. */
/** Etap 80: ile prób wycięcia pamięta ciało — z zapasem na drużynę i jej NPC-e. */
export const CPRED_HARVEST_TRIED_MAX = 32;

/** Etap 80: czytnik `harvestTried` ze starej albo zepsutej karty. */
export function readCpredHarvestTried(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const ids = new Set<string>();
  for (const value of input) {
    if (typeof value !== 'string' || value.length === 0 || value.length > 64) continue;
    ids.add(value);
  }
  return [...ids].slice(-CPRED_HARVEST_TRIED_MAX);
}

export function readCpredKnownChips(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const keys = new Set<string>();
  for (const value of input) {
    if (typeof value !== 'string' || value.length === 0 || value.length > 160) continue;
    keys.add(value);
    if (keys.size >= CPRED_KNOWN_CHIPS_MAX) break;
  }
  return [...keys];
}

/**
 * A Critical Injury the character currently suffers (stage 15). The row keeps
 * its own copy of the name and effect so the sheet stays readable even if the
 * GM later edits the injury table.
 */
export interface CpredCriticalInjuryRow {
  /** Compendium id of the injury (`criticalInjury.zapadniete-pluco`). */
  id: string;
  name: string;
  effect: string;
  /** The 2d6 value that drew it — shown on the sheet as provenance. */
  rolled?: number;
  /**
   * Ranę **nazwał** efekt, nikt jej nie wyrzucił (naprawa 31.08): ręka MG
   * („Nadaj ranę"), gaz łzawiący, granat hukowy, broniona strefa, Celowanie
   * w nogę. Karta pokazuje wtedy chip „nadana" zamiast „2k6 = N".
   *
   * Osobna flaga, a nie `rolled: 0` ani wynik z wpisu kompendium, bo obie te
   * drogi kłamią: pierwsza gubi prowieniencję, druga drukuje rzut, którego nie
   * było — a to jest dokładnie ta zasada, którą gałąź Celowania w nogę
   * egzekwowała od 08.08 kasując `rolled`.
   */
  assigned?: boolean;
  /** Some injuries make every later Death Save harder. */
  deathSavePenalty?: number;
  /**
   * RUCH this injury costs, as a negative number (stage 14c): a collapsed lung
   * is −2, a broken leg −4, a severed one −6. Copied from the compendium when
   * the injury is drawn, so editing the table never rewrites old wounds.
   */
  movePenalty?: number;
  /**
   * Machine effects the turn hooks enforce (stage 14e). All four are copied
   * from the compendium with the rest of the row, so the tracker never needs a
   * table of injury names — a GM's own row works exactly like a printed one.
   */
  /** „W swojej kolejnej Turze nie możesz wykonać Akcji" (Uraz kręgosłupa). */
  noActionNextTurn?: boolean;
  /** Walking more than 4 m costs the next turn's Move Action (the ears). */
  noMoveAfterRun?: boolean;
  /** Walking more than 4 m re-opens the wound at the end of the turn. */
  dotAfterRun?: boolean;
  /** „Nie możesz Unikać ataków" (Odcięta noga). */
  noDodge?: boolean;
  /** Flat penalty to every Check made from the sheet („−2 do wszystkich Akcji"). */
  actionPenalty?: number;
  /**
   * What a head hit multiplies by while this wound lasts — „Pęknięta czaszka"
   * makes it ×3 instead of ×2 (s. 188). Copied from the compendium with the
   * rest of the row, so retyping the table never un-cracks an old skull.
   */
  headDamageMultiplier?: number;
  /**
   * „−4, ale tylko wtedy, gdy…" — a penalty whose condition no VTT can check
   * (the hand that holds the gun, whether this Check involves speaking).
   * Carried as a number plus the rulebook's own wording, and applied by
   * whoever rolls: the dialog offers it as one click, nothing subtracts it.
   */
  conditionalPenalty?: CpredConditionalPenalty;
  /**
   * „Łatanie" and „Leczenie" as the table prints them (stage 30b) — the two
   * sentences that say what it takes to get this wound off, e.g. „Ratownictwo
   * medyczne PT 15 lub Chirurgia PT 13".
   *
   * Copied onto the row with every other effect, and for the same reason: the
   * wound has to stay treatable after the GM retypes the compendium entry it
   * came from. Kept as the printed sentence rather than a parsed pair of
   * numbers, because a GM's own row is written in exactly this shape and
   * `cpredParseCare` reads both the same way.
   */
  quickFix?: string;
  treatment?: string;
  /**
   * This wound heals by itself (stage 16h) — tear gas and a flashbang leave
   * „Uraz oka" and „Uraz ucha" for a minute, not for a surgeon.
   *
   * The row is otherwise an ordinary injury and is enforced by exactly the same
   * flags, which is the point: a temporary „Uraz ucha" stops a run for the same
   * reason a permanent one does. What differs is only who takes it off — the
   * round counter, or the GM's card when no fight is running.
   */
  timed?: CpredTimedInjury;
  /**
   * „Łatanie niweluje efekt rany do końca dnia" (s. 223) — the wound is still
   * there, its effects are not.
   *
   * A flag rather than a second list, because everything the row carries stays
   * true of it: the sentence on the card, the treatment that would take it off
   * for good, the provenance. What changes is only whether the engine reads its
   * effects, and that is one question asked in one place —
   * `cpredActiveInjuries`. Comes off when the day does, and since the VTT has
   * no clock past the round counter (16h), that means the GM's own click.
   */
  patched?: CpredPatchedInjury;
}

/**
 * Which of the two sentences on an injury row is being rolled (stage 30b).
 *
 * Lives here rather than in `treatment.ts` because `rolls.ts` needs it to title
 * the card, and `treatment.ts` already imports `rolls.ts` for the two skill ids
 * — the pair would close a cycle whose `CARE_SKILLS` is read at module
 * evaluation time. `treatment.ts` re-exports both for its own readers.
 */
export type CpredCareMode = 'quickFix' | 'treatment';

/**
 * „Każda próba Łatania zajmuje minutę”, „każda próba Leczenia zajmuje cztery
 * godziny” (s. 223) — od etapu 71d1 (G18) propozycja zegara na karcie rzutu.
 */
export const CPRED_QUICK_FIX_MINUTES = 1;
export const CPRED_TREATMENT_MINUTES = 4 * 60;

export const CPRED_CARE_MODE_LABELS: Record<CpredCareMode, string> = {
  quickFix: 'Łatanie',
  treatment: 'Leczenie',
};

/** Who patched the wound up, and when — provenance for the chip on the card. */
export interface CpredPatchedInjury {
  /** Skill it was patched with („Ratownictwo medyczne"), for the chip's title. */
  skill: string;
  /** Name of whoever rolled it — „Kai" or „MG". */
  by: string;
}

/**
 * The wounds whose effects are in force right now — the one filter every
 * reader of an injury's *effect* goes through (stage 15, quick fix).
 *
 * The list on the sheet is deliberately **not** filtered: a patched arm is
 * still severed and the card has to say so. This is only for the engine —
 * penalties, the turn hooks, the Death Save, the head multiplier — and it is a
 * function rather than a `filter` spelled out ten times, so a wound patched up
 * in the field cannot go on refusing a dodge in one forgotten branch.
 */
export function cpredActiveInjuries<T extends { patched?: CpredPatchedInjury }>(
  injuries: readonly T[],
): T[] {
  return injuries.filter((injury) => injury.patched === undefined);
}

/**
 * „Modyfikator pancerza" — what the worn pieces cost REF, ZW **and** RUCH.
 *
 * One function rather than three, because the rulebook prints one number: the
 * armour table's column reads „−2 REF, ZW i RUCH" (s. 185) and every reader of
 * it has to reach the same value. Until 02.09 only the RUCH half existed
 * (`cpredMoveBudget`), so a punk in Metalgear shot, dodged and rolled
 * Initiative as if they were in a T-shirt — the column said −4 and three of the
 * four things it named never heard about it.
 *
 * „Kary nie sumują się — liczy się najwyższa" (s. 185): a heavy jacket *and* a
 * helmet slow you by the worse of the two, not by both. Carried but unworn
 * armour weighs nothing here — it protects nothing either (stage 15).
 *
 * Returns a negative number, or 0 when nothing worn costs anything.
 */
export function cpredArmorPenalty(armor: readonly CpredArmorRow[] | undefined): number {
  if (!armor || armor.length === 0) return 0;
  let worst = 0;
  for (const row of armor) {
    if (row.equipped === false) continue;
    const penalty = row.penalty ?? 0;
    if (penalty < worst) worst = penalty;
  }
  return worst;
}

/**
 * Broń spoza limitu rąk (decyzja MG z 29.10.2026): Bijatyka, Sztuki walki
 * i granat ręczny. Nigdy nie jest w rękach i nigdy nie trzeba jej dobywać.
 *
 * Gołe ręce rozpoznaje sam wiersz; granat — tylko katalog, a katalog należy do
 * wołającego, stąd `outside` (zwykle `cpredGrenadesOutsideHands` z rozwiązywacza
 * broni). Bez niego granat liczy się jak każda inna broń.
 */
export type CpredOutsideHands = ((row: CpredWeaponRow) => boolean) & {
  /**
   * Ile rąk zajmuje ta broń (etap 79e1) — z tego samego katalogu, którym
   * wołający rozpoznaje granaty (`cpredGrenadesOutsideHands` dokłada je sam).
   * Bez niego broń w rękach liczy się jako jednoręczna.
   */
  handsOf?: (row: CpredWeaponRow) => number;
};

export function cpredWeaponOutsideHands(row: CpredWeaponRow, outside?: CpredOutsideHands): boolean {
  // Broń pokładowa (65d2) siedzi na aucie, nie w rękach kierowcy.
  // Cyberbroń (79e1) wysuwa się bez Akcji, więc też nigdy nie jest „dobyta”.
  return (
    cpredIsBareHandsRow(row) ||
    cpredIsMountRowId(row.id) ||
    cpredIsChromeWeaponRow(row) ||
    outside?.(row) === true
  );
}

/**
 * Ile rąk postaci jest zajętych (etap 79e1): broń w rękach (jedna albo dwie
 * ręce, z katalogu wołającego — `outside.handsOf`) plus trzymana tarcza.
 */
export function cpredHandsBusy(
  data: Pick<CpredCharacterData, 'weapons' | 'drawnWeaponRowIds'> &
    Partial<Pick<CpredCharacterData, 'container'>> &
    CpredEmpSheet & {
      armor?: readonly CpredArmorRow[];
    },
  outside?: CpredOutsideHands,
): number {
  const held = cpredDrawnWeapons(data, outside)[0];
  const weaponHands = held ? Math.max(1, outside?.handsOf?.(held) ?? 1) : 0;
  // Etap 79g2: cyberręka wyłączona EMP zajmuje dłoń jak tarcza.
  return Math.min(CPRED_HANDS, weaponHands + cpredBlockedHands(data));
}

/**
 * Czy cyberbroń z tego wiersza jest pod ręką (decyzja MG z 05.12, „druga ręka
 * wolna”): cyberbroń w ręce potrzebuje jednej wolnej dłoni — jednoręczny
 * pistolet trzyma druga, więc blokuje dopiero broń dwuręczna albo tarcza
 * razem z bronią. Usta, gardło, stopa i oko rąk nie potrzebują.
 */
export function cpredChromeWeaponReady(
  data: Pick<CpredCharacterData, 'weapons' | 'drawnWeaponRowIds'> &
    Partial<Pick<CpredCharacterData, 'container'>> &
    CpredEmpSheet & {
      armor?: readonly CpredArmorRow[];
    },
  row: CpredWeaponRow,
  outside?: CpredOutsideHands,
): boolean {
  if (data.container) return false;
  // Etap 79g2 (G2): cyberbroń z wszczepu wyłączonego EMP (albo w wyłączonej ręce) nie działa.
  if (cpredChromeWeaponEmpOff(data, row)) return false;
  if (!cpredChromeWeaponNeedsHand(row)) return true;
  return cpredHandsBusy(data, outside) < CPRED_HANDS;
}

/**
 * Czy ta konkretna broń jest pod ręką: w rękach albo spoza limitu.
 *
 * Id wiersza, którego na karcie nie ma, w rękach nie jest — chyba że to stały
 * wiersz gołych rąk.
 */
export function cpredWeaponInHands(
  data: Pick<CpredCharacterData, 'weapons' | 'drawnWeaponRowIds'> &
    Partial<Pick<CpredCharacterData, 'container'>> &
    CpredEmpSheet & {
      armor?: readonly CpredArmorRow[];
    },
  rowId: string,
  outside?: CpredOutsideHands,
): boolean {
  if (data.container) return false;
  if (cpredIsBareHandsRow(rowId) || cpredIsMountRowId(rowId)) return true;
  const row = data.weapons.find((weapon) => weapon.id === rowId);
  // Etap 79e1: cyberbroń jest pod ręką, gdy ma wolną dłoń (jeśli w ogóle jej trzeba).
  if (row && cpredIsChromeWeaponRow(row)) return cpredChromeWeaponReady(data, row, outside);
  if (row && cpredWeaponOutsideHands(row, outside)) return true;
  return cpredDrawnWeapons(data, outside).some((weapon) => weapon.id === rowId);
}

/** Czy serwer rzuca za tę kartę Unik i Odskok sam (etap 63b) — brak pola to tak. */
export function cpredAutoDodge(data: Pick<CpredCharacterData, 'autoDodge'>): boolean {
  return data.autoDodge !== false;
}

/**
 * Broń, którą ta karta trzyma w rękach — najwyżej jedna (29.10.2026).
 *
 * Tu mieszka reguła domyślna („karta, której nikt nie pytał, trzyma swoją
 * pierwszą broń"), bo pytających jest wielu (planer ataku, pasek akcji,
 * oględziny, `weapon:draw`) i rozjechaliby się na niej co do jednego.
 *
 * Id wskazujące wiersz, którego już nie ma (broń oddana, sprzedana, zabrana
 * z ciała), **wypada** z listy: broń, która zeszła z karty, nie jest w niczyich
 * rękach. Broń spoza limitu też wypada — nawet zapisana przed 29.10.
 */
export function cpredDrawnWeapons(
  data: Pick<CpredCharacterData, 'weapons' | 'drawnWeaponRowIds'> &
    Partial<Pick<CpredCharacterData, 'container'>>,
  outside?: CpredOutsideHands,
): CpredWeaponRow[] {
  // Pojemnik nie ma rąk (27.11, zlecenie MG): pistolet maszynowy w szafce leży
  // w środku, a szafka nie jest „uzbrojona” w oględzinach ani w pasku akcji.
  if (data.container) return [];
  const hands = data.drawnWeaponRowIds;
  if (hands === undefined) {
    const first = data.weapons.find((row) => !cpredWeaponOutsideHands(row, outside));
    return first ? [first] : [];
  }
  return hands
    .map((rowId) => data.weapons.find((row) => row.id === rowId))
    .filter(
      (row): row is CpredWeaponRow => row !== undefined && !cpredWeaponOutsideHands(row, outside),
    )
    .slice(0, CPRED_DRAWN_WEAPONS_MAX);
}

/**
 * Czy postać trzyma tarczę (10.10.2026): założony wiersz pancerza w miejscu
 * „Tarcza”. „Gdy wykorzystujesz rękę do niesienia tarczy, nie możesz tej ręki
 * używać do innych celów” (s. 183) — także zniszczona tarcza zajmuje rękę,
 * „dopóki nie upuścisz jej w ramach swojej Akcji”, więc PW tu nie pytamy.
 *
 * Ruchu tarcza nie spowalnia — podręcznik o tym milczy, a MG nie chce kary
 * domowej (decyzja z 10.10.2026).
 */
export function cpredShieldInHand(data: { armor?: readonly CpredArmorRow[] }): boolean {
  return (data.armor ?? []).some((row) => row.location === 'shield' && row.equipped !== false);
}

/** Ile rąk zajmuje tarcza — jedna albo żadna. */
export function cpredShieldHands(data: { armor?: readonly CpredArmorRow[] }): number {
  return cpredShieldInHand(data) ? 1 : 0;
}

/**
 * Ile rąk nie może trzymać broni (etap 79g2, G2): trzymana tarcza i każda
 * cyberręka wyłączona impulsem EMP (decyzja MG z 05.12 — „część ciała
 * bezwładna”, jak Złamana ręka).
 */
export function cpredBlockedHands(
  data: { armor?: readonly CpredArmorRow[] } & CpredEmpSheet,
): number {
  return Math.min(CPRED_HANDS, cpredShieldHands(data) + cpredEmpDeadArms(data).length);
}

/**
 * Dlaczego broń na tyle rąk nie zmieści się teraz w dłoniach — albo `null`
 * (etap 79g2). Tarcza ma pierwszeństwo, gdy sama wystarcza do odmowy: jej
 * zdanie mówi, co zrobić (odłożyć), a ręki bez prądu odłożyć się nie da.
 */
export function cpredHandsRefusal(
  data: { armor?: readonly CpredArmorRow[] } & CpredEmpSheet,
  hands: number,
): 'shield' | 'armEmp' | null {
  if (hands + cpredBlockedHands(data) <= CPRED_HANDS) return null;
  return cpredEmpDeadArms(data).length > 0 ? 'armEmp' : 'shield';
}

/** Czy wszczep, z którego jest ten wiersz cyberbroni, nie działa przez EMP (etap 79g2). */
export function cpredChromeWeaponEmpOff(data: CpredEmpSheet, row: { id: string }): boolean {
  if (!data.empOff) return false;
  const source = cpredChromeWeaponSourceId(row.id);
  return source !== null && cpredEmpRowOff(data, source);
}

/** Odmowa broni dwuręcznej przy tarczy — jedno zdanie dla planera i paska akcji. */
export const CPRED_SHIELD_TWO_HANDED_REFUSAL =
  'Tarcza zajmuje ci rękę — broni dwuręcznej nie użyjesz, dopóki jej nie odłożysz (Akcja).';

/** Label the armour penalty carries wherever it is shown — one spelling. */
export const CPRED_ARMOR_PENALTY_LABEL = 'Pancerz';

/** The Stats the armour modifier reaches. RUCH is spent, not rolled, so it is not here. */
const ARMOR_PENALTY_STATS: readonly CpredStatId[] = ['ref', 'dex'];

/**
 * What the armour takes off a Check made on this Stat, floored the way the
 * table is („Minimum 0", s. 185): a REF 2 punk in Metalgear rolls at −2, not
 * at −4, because the modifier may not push the Stat below zero.
 *
 * Zero for every Stat the column does not name — INT is INT in Metalgear.
 */
export function cpredArmorStatPenalty(
  armor: readonly CpredArmorRow[] | undefined,
  statId: CpredStatId,
  statValue: number,
): number {
  if (!ARMOR_PENALTY_STATS.includes(statId)) return 0;
  const penalty = cpredArmorPenalty(armor);
  if (penalty === 0) return 0;
  // `-0` is a number every caller would add without noticing and every test
  // would compare wrong, so the floor returns the other zero.
  const taken = Math.min(-penalty, Math.max(0, statValue));
  return taken === 0 ? 0 : -taken;
}

/** When a self-healing wound comes off, and what put it there (stage 16h). */
export interface CpredTimedInjury {
  /** Round of the running combat it expires at; absent outside a fight. */
  expiresAtRound?: number;
  /** „Amunicja hukbłyskowa" — provenance, shown on the sheet and the card. */
  source: string;
  /** Seconds of fiction it lasts, for the label. */
  durationS: number;
}

/**
 * One thing the character is known for on the Street (stage 23c).
 *
 * Lives here rather than in `reputation.ts` for the same reason
 * `CpredCriticalInjuryRow` does: it is a row of the sheet, and the sheet's own
 * module must stay importable without dragging the rules in behind it. What the
 * rows *mean* — which one is current, what sign it takes in a Konfrontacja — is
 * `reputation.ts`, which reads this type and never the other way round.
 *
 * The date is stored, not derived: „kiedy" is half the answer to „za co", and a
 * list a GM can read back as a career needs it.
 */
export interface CpredReputationSource {
  id: string;
  /** 1–10 off the rulebook's table. */
  level: number;
  /** „Koncert w Afterlife, o którym mówiło całe Watson." */
  note: string;
  /**
   * This is what they are *infamous* for — cowardice, betrayal, walking out on
   * an ally. RAW: such a deed still gets a level, people still recognise them
   * for it, and the number turns negative in a Konfrontacja.
   */
  notorious?: boolean;
  /** ISO date of the deed (`2026-08-09`), as the GM entered it. */
  at?: string;
}

/**
 * Extra Death Save difficulty carried by the injuries suffered right now.
 * Lives next to the row type (not in `damage.ts`) so the roll planner can use
 * it without the two modules importing each other.
 */
export function injuryDeathSavePenalty(injuries: readonly CpredCriticalInjuryRow[]): number {
  return cpredActiveInjuries(injuries).reduce(
    (sum, injury) => sum + (injury.deathSavePenalty ?? 0),
    0,
  );
}

/**
 * The whole modifier the next Death Save carries (17.10.2026): the saves
 * already taken, the hits taken while Mortally Wounded, and the Critical
 * Injuries that make dying easier. One function, because the planner, the
 * sheet's button and the tracker's banner all print it — and the banner once
 * promised „+1" while the card rolled „+2".
 */
export function cpredDeathSaveModifier(
  data: Pick<CpredCharacterData, 'deathSaves' | 'deathSaveHits' | 'criticalInjuries'>,
): number {
  return (
    Math.max(0, Math.round(data.deathSaves)) +
    Math.max(0, Math.round(data.deathSaveHits)) +
    injuryDeathSavePenalty(data.criticalInjuries)
  );
}

export interface CpredCharacterData {
  schemaVersion: typeof CPRED_SCHEMA_VERSION;
  stats: CpredStats;
  /** Clamped to [0, hpMax(stats)] on every merge. */
  hpCurrent: number;
  /** Clamped to [0, stats.luck]. */
  luckCurrent: number;
  /**
   * Clamped to [HUMANITY_MIN, humanityMaxWith(stats, cyberware)]. Unlike every
   * other pool this one may go **below zero** — „Ostra cyberpsychoza" is a state
   * the rules name (s. 232), not an impossible number.
   */
  humanityCurrent: number;
  /**
   * The **current** Role — the one the Street sees. One of the registry's role
   * ids; null = no role picked yet.
   */
  roleId: string | null;
  roleAbilityRank: number;
  /**
   * Roles this character used to be, with the ranks their Special Abilities
   * reached (stage 29b, s. 143). `[]` on almost every sheet: multiclassing
   * starts at rank 4 of the first Role, which is a campaign or two of play.
   *
   * A former Role is not a memory — „cały czas możesz podnosić poziom
   * Zdolności Specjalnej poprzedniej Roli i korzystać z oferowanych przez nią
   * korzyści" — so `cpredRoleAbilityRank` reads this list beside `roleId`, and
   * every one of the ten stage-30 abilities goes through that one function.
   */
  formerRoles: CpredRoleRank[];
  /**
   * How a Solo has divided their Zmysł Walki points between the six combat
   * abilities of s. 146 (stage 30a). `{}` on every sheet whose Role has a
   * different Special Ability — which is nine Roles out of ten.
   *
   * Written **only** through `character:combat-awareness`, never by an
   * ordinary sheet patch: „w trakcie walki (w ramach Akcji)" is a price, and a
   * price with a back door beside it is decoration — the same reason `eddies`
   * left the patch path in 23b.
   */
  combatAwareness: CpredCombatAwareness;
  /**
   * How a Medyk has divided their Medycyna points between Chirurgia and the two
   * Technologia Medyczna Specialties (s. 149, stage 30b), and how a Technik has
   * divided Twórca between Naprawa, Ulepszanie, Wytwarzanie and Wynajdywanie
   * (s. 147). `{}` on every sheet whose Role has a different Special Ability.
   *
   * Unlike `combatAwareness` these two stay on the ordinary patch path: they
   * are chosen at level-up, and a level-up has no Action to charge. What the
   * patch cannot judge is whether the allocation fits the rank — that is
   * decided against the merged sheet, where the rank is known.
   */
  medicine: CpredMedicine;
  /**
   * Etap 71g1 (D2, bramka 15.11): środki, które Medyk wybrał za kolejne punkty
   * Farmaceutyków, w kolejności wyboru (`cpredPharmaAccess`). Karta sprzed
   * wyboru dostaje przy odczycie środki z kolejności tabeli — tyle, ile ma
   * punktów (`parseCharacterData`) — i dopiero następne wybiera. Pisze
   * wyłącznie `character:pharma-pick`.
   */
  pharmaPicks: CpredPharmaceuticalId[];
  fabrication: CpredFabrication;
  /**
   * The Korpo's team (s. 154, stage 30c): who HR has assigned and how loyal
   * they are. `[]` on every sheet whose Role has a different Special Ability.
   *
   * The employees themselves are ordinary `Character` rows — „Członkowie
   * zespołu zbudowani są tak samo jak Postacie Graczy" — so only an id lives
   * here. What does live here is Loyalty, because it is a property of the
   * *relationship*, not of the person: the same employee working for somebody
   * else would start again at 1k6+1.
   *
   * Written only through the `character:team-*` events, never by a sheet patch:
   * hiring rolls dice, replacing costs 200 ed, and a Loyalty test is the GM's
   * roll — three prices, and a patch has no way to pay any of them.
   */
  team: CpredTeamMember[];
  /**
   * The Nomada's Tabor Rodziny (s. 161, stage 30d): one row per level of Moto,
   * each either a vehicle the Family lends or an upgrade fitted to one of them.
   * `[]` on every sheet whose Role has a different Special Ability.
   *
   * Rows, not prose, because the rulebook counts them — „Zawsze, gdy Nomada
   * podnosi poziom […] może zrobić jedną z dwóch rzeczy" — and a count is
   * exactly what a paragraph cannot be checked against. What they are *not* is
   * a vehicle simulation: this project has no vehicles, so a row is a name, a
   * band and a line of notes.
   *
   * Ordinary patch path, like the Specialties of 30b: a level-up has no Action
   * to charge, so a separate event would be decoration.
   */
  fleet: CpredFleetRow[];
  /**
   * The Fixer's struck bargain waiting to be spent (s. 159, stage 30d), or null
   * — „w czasie jednej transakcji można dobić tylko jednego targu", so one.
   *
   * Written **only** by `character:haggle` after a won opposed roll and cleared
   * by the purchase that spends it: a discount with an unrolled door beside it
   * is not a discount. Same bargain `eddies` made in 23b.
   */
  haggle: CpredHaggleStruck | null;
  /**
   * Etap 71e (G20): suma drugiej strony targu podana przez MG (poza sklepem).
   * Pisze ją MG przez `character:haggle` (`opponent`), zużywa jeden rzut.
   */
  haggleOpponent: CpredHaggleOpponent | null;
  /**
   * Etap 71e (G20, FIX-14): wynik rzutu spornego przy ladzie handlarza —
   * blokuje drugi rzut u niego do transakcji, wygrana zdejmuje cięcie skupu
   * handlarza-Fixera. Pisze `character:haggle`, zdejmuje `merchant:deal`.
   */
  counterHaggle: CpredCounterHaggle | null;
  /**
   * Etap 71e (G23, FIX-06): raty „pół teraz, pół za miesiąc”. Pisze je
   * wyłącznie silnik (`merchant:deal`, `character:debt`, przemiatanie zegara).
   */
  debts: CpredDebt[];
  /** Etap 71e (G23): niespłacona rata zamknęła targ „pół teraz, pół za miesiąc” na zawsze. */
  halfLaterClosed: boolean;
  /**
   * Etap 71c1 (NOM-14): broń, którą Rodzina podarowała przy pierwszym
   * Stanowisku bardzo ciężkiej broni (id wpisu Kompendium). Pisze ją wyłącznie
   * `character:fleet-gift`; raz wzięta — „kolejne bronie Nomada musi zdobyć
   * samodzielnie” (s. 164).
   */
  fleetGift: string | null;
  /**
   * Etap 71d2 (G19, MED-17): kriopompa z pierwszego punktu Obsługi
   * kriosystemów już odebrana. Pisze ją wyłącznie `character:cryo` (`grant`).
   */
  cryoPumpGranted: boolean;
  /**
   * Etap 79d1 (B4, #92): czipy, za które ta postać już zapłaciła
   * Człowieczeństwem — klucze `cpredChipKey` (wpis, a Czip Umiejętności także
   * Umiejętność). Ponowne włożenie znanego czipu nie rzuca UC (s. 359, FAQ).
   * Pisze serwer przy montażu i wyjęciu; łata gracza tego pola nie zmienia.
   */
  knownChips: string[];
  /**
   * Etap 80 (MG 09.12): postacie, które nie dały rady wyciąć chromu z tego
   * ciała w terenie (Test WOLA + Koncentracja) — drugi raz nie próbują.
   * Pisze wyłącznie serwer (`fieldharvest.ts`); pole ciała NPC-a.
   */
  harvestTried?: string[];
  /**
   * Etap 71d2 (G19): ta postać leży w kriośnie — nie rzuca przeciw śmierci,
   * dopóki stan trwa (s. 353). Pisany wyłącznie przez silnik, jak
   * `woundSuspension`: `character:cryo` i przemiatanie zegara świata.
   */
  cryo: CpredCryoState | null;
  /**
   * Etap 79f (G5): Sandevistan — włączony z terminami albo zgaszony z minutą
   * gotowości (`sandevistan.ts`). Pisze wyłącznie silnik (`character:sandevistan`
   * i przemiatania zegarów); łata karty — `FORBIDDEN`.
   */
  sandevistan: CpredSandevistanState | null;
  /**
   * Etap 79g2 (G2): chrom wyłączony impulsem EMP — wylosowane wiersze
   * (`chromeemp.ts`), dopóki figura karty nosi status EMP. Pisze wyłącznie
   * serwer (trafienie Impulsem i zejście statusu); łata karty — `FORBIDDEN`.
   */
  empOff: CpredEmpOffState | null;
  /**
   * Etap 71f (G27, ROC-08, ROC-09): grupy fanów Rockera z blokadami próśb.
   * Pisze je wyłącznie silnik: udany Test „nowi fani”, nieudana prośba
   * (`character:roll`) i `character:fans` (MG dodaje, usuwa, zdejmuje blokadę).
   */
  fans: CpredFanGroup[];
  /**
   * Etap 71f (G28, MDA-04): rzuty Pogłosek MG w tygodniu kalendarza świata.
   * Pisze rzut `rumour` i przemiatanie zegara.
   */
  rumourWeek: CpredRumourWeek | null;
  /**
   * Etap 71f (G30, MDA-10): rejestr publikacji Media. Dopisuje Test
   * Rzetelności, wpis usuwa MG (`character:publication`).
   */
  publications: CpredPublication[];
  /**
   * Etap 71f (G32, STR-14): minuty zegara świata, w których ktoś odpowiedział
   * na wezwanie Wsparcia. Pisze `backup:call`.
   */
  backupCalls: number[];
  /** skillId → level 1–10; untrained skills are simply absent. */
  skills: Record<string, number>;
  /**
   * skillId → the field that level was bought in, for the skills the rulebook
   * makes you name: „Zawsze, gdy podnosisz tę Umiejętność, musisz wybrać, którą
   * specjalizację rozwijasz" (Nauka, s. 81) and the same sentence under Wiedza
   * lokalna, Gra na instrumencie and Sztuki walki.
   *
   * Free text, because the rulebook's lists („Geologia, Matematyka, Fizyka…")
   * are examples, not an enum — and a closed list is exactly what stage 25b
   * refused for the whole Lifepath chapter.
   *
   * **One field per skill, not many.** A character who knows both Karate and
   * Judo has one row here; RAW would give them two separate skills, and that is
   * a different data model (`skills` keyed by more than an id). What this map
   * fixes is the sheet that said „Nauka 4" and would not say of what.
   *
   * `language` is deliberately absent: its name has lived in `lifepath.language`
   * since 25b, next to the Culture of Origin it comes from. Read both through
   * `cpredSkillSpecialty`, never straight off this map.
   */
  skillSpecialties: Record<string, string>;
  weapons: CpredWeaponRow[];
  /**
   * Broń, którą ta postać ma **w rękach** (etap 41) — id wierszy z `weapons`.
   *
   * Trzy stany, nie dwa, i to jest cała subtelność tego pola:
   *
   *  - **brak pola** — nikt tej figury nigdy nie pytał. W rękach jest wtedy
   *    **pierwsza broń z karty** (poza Bijatyką, Sztukami walki i granatami),
   *    a pozostałe trzeba dobyć — od 29.10.2026 to reguła, nie domysł oględzin
   *    (decyzja MG; do tej pory brak pola niczego nie zabraniał),
   *  - **`[]`** — **puste ręce**, i to świadomie: ktoś schował broń albo ją upuścił,
   *  - **lista id** — ta konkretna broń. Najwyżej jedna
   *    (`CPRED_DRAWN_WEAPONS_MAX`, 29.10.2026); starsze karty z dwiema trzymają
   *    pierwszą z nich.
   *
   * Czyta się je wyłącznie przez `cpredDrawnWeapons` i `cpredWeaponInHands`,
   * nigdy wprost.
   *
   * Pisane **tylko** przez `weapon:draw`, nigdy łatą karty: schowanie broni kosztuje
   * Akcję (s. 168), a cena z furtką obok jest ozdobą — ta sama umowa, którą
   * `combatAwareness` zawarło w 30a, a `eddies` w 23b.
   */
  drawnWeaponRowIds?: string[];
  /**
   * Tryb wzroku postaci (zlecenie MG z 29.11.2026): noktowizja albo
   * termowizja; brak pola to zwykłe widzenie. Działa tylko, gdy postać ma
   * czym tak patrzeć (`cpredSheetSenses`, `nightsight.ts`). Pisane **tylko**
   * przez `vision:mode`, które sprawdza chrom i noktowizor broni w rękach —
   * łata karty z tym polem to `FORBIDDEN`. `normal` zapisuje się tylko NPC-owi
   * (etap 86): MG wyłączył mu optykę, którą na ciemnej scenie włącza sam.
   */
  visionMode?: 'normal' | 'night' | 'thermal';
  /**
   * „Unik i Odskok automatycznie” (etap 63b, decyzja MG z 28.10) — checkbox
   * w menu kubka. **Brak pola znaczy tak**: domyślnie zaznaczony, więc
   * karty sprzed etapu unikają same bez migracji. `false` — gracz rzuca Unik
   * kubkiem sam (np. żeby dorzucić Szczęście). Czytaj przez `cpredAutoDodge`.
   * Liczy się tylko na karcie gracza; bot-towarzysz unika zawsze, NPC MG nigdy.
   */
  autoDodge?: boolean;
  /**
   * Płatne leczenie u tego NPC-a (etap 66h2, s. 225) — lekarz kliniki przyjmuje
   * pacjentów: gracz przy jego figurze płaci i dostaje Ustabilizowanie
   * i Leczenie Ran Testem z tej karty (`clinic.ts`, `clinic:treat`). Brak pola
   * znaczy nie. Liczy się tylko na karcie bez właściciela; przełącza MG.
   */
  medicalService?: boolean;
  /**
   * Płatna naprawa u tego NPC-a (29.11.2026) — technik przyjmuje zlecenia:
   * gracz przy jego figurze płaci i dostaje zwykłą naprawę pancerza i aut
   * Testem z tej karty (`repairshop.ts`, `repairshop:repair`). Brak pola
   * znaczy nie. Liczy się tylko na karcie bez właściciela; przełącza MG.
   */
  repairService?: boolean;
  armor: CpredArmorRow[];
  gear: CpredGearRow[];
  cyberware: CpredCyberwareRow[];
  /** Critical Injuries suffered right now (stage 15). */
  criticalInjuries: CpredCriticalInjuryRow[];
  /**
   * Efekty czasowe siedzące na Cechach (etap 39) — Nerwosol, Lisz, Skorpion,
   * ręka MG. `[]` na każdej karcie, której nikt niczym nie potraktował.
   *
   * Pisane **wyłącznie przez silnik**: `character:stat-effect` u MG i Czarny
   * LOD po trafieniu. Wypadają z `character:update` u wszystkich — gracz, który
   * może wpisać sobie listę, zdejmuje z siebie narkotyk bez rzutu, a MG, który
   * może ją wpisać, omija losowanie 1k6 i zapis terminu. Ta sama furtka, którą
   * `eddies` zamknęło w 23b.
   */
  statEffects: CpredStatEffect[];
  /**
   * Stym na karcie (12.09.2026): godzina bez kar Poważnie Rannego, z tymi samymi
   * dwoma terminami co `statEffects`. `null` na każdej karcie bez zastrzyku.
   *
   * Pisane **wyłącznie przez silnik** — `character:use-dose` nakłada,
   * `character:stat-effect` u MG zdejmuje, przemiatania zegarów wygaszają —
   * i z tego samego powodu co `statEffects` wypada z `character:update`
   * u wszystkich: zawieszenie wpisane łatą nie miałoby terminu i nie zeszłoby
   * nigdy. Edytor bólu **nie** mieszka tutaj — działa z wiersza cyborgizacji.
   */
  woundSuspension: CpredWoundSuspension | null;
  /**
   * Chemia na karcie (etap 59b/59c): działające dawki narkotyków, alkoholu
   * i Zrywu, uzależnienia, ostatnie skuteczne dawki farmaceutyków z limitem
   * i trucizna na ostrzach. Pisane **wyłącznie przez silnik** — `character:use-dose`,
   * `character:coat-weapon`, przemiatania zegarów i `character:chems` u MG —
   * i z tego samego powodu co `statEffects` wypada z `character:update`
   * u wszystkich: narkotyk wpisany łatą nie miałby terminu ani rzutu na
   * uzależnienie. Moduł: `drugs.ts`.
   */
  chems: CpredChems;
  /**
   * Death Saves already taken since going Mortally Wounded. Each one makes the
   * next harder (+1); regaining a single HP resets the counter (RAW:
   * modifiers accumulate „dopóki nie zostaniesz ustabilizowany").
   */
  deathSaves: number;
  /**
   * Trafienia atakiem przyjęte jako Śmiertelnie Ranny — każde to +1 do Testu
   * Przeżywalności („Gdy śmiertelnie ranna postać otrzyma obrażenia z ataku …
   * otrzymuje także Ranę Krytyczną oraz modyfikator +1", s. 187). Kasuje się
   * razem z `deathSaves`, gdy postać odzyska PW (decyzja MG z 17.10.2026:
   * „do Ustabilizowania").
   */
  deathSaveHits: number;
  /** Gdzie postać jest w procesie naturalnego leczenia (s. 222–223). */
  recovery: CpredRecovery;
  /**
   * Eurodollars. From stage 23b this number is written **only by the server**:
   * a purchase, a transfer, the monthly settlement or a GM correction, each of
   * them leaving a ledger row. A player's sheet patch carrying `eddies` is
   * refused — the audit is worth nothing with a back door next to it.
   */
  eddies: number;
  /**
   * Lifestyle and Accommodation (s. 376). Null means „ta postać nie prowadzi
   * rachunków" and the monthly settlement skips it — most NPCs and every
   * mannequin on a test scene never want a rent line.
   */
  lifestyle: CpredLifestyle | null;
  /**
   * What the Street knows this character for (stage 23c). The *list* is stored
   * and the number is derived from it (`cpredReputation`), because RAW replaces
   * a Reputation only with a higher one — a separately typed value would be a
   * second home for one fact.
   *
   * Written by the GM alone: „Reputacja zawsze zależy od czynów i działań
   * Postaci, i przydziela ją MG" (s. 193). A player's sheet patch carrying it is
   * refused, the same way `eddies` is.
   */
  reputationSources: CpredReputationSource[];
  notes: string;
  /**
   * Addictions the character carries (stage 27b) — the sheet prints them right
   * under the Critical Injuries, and for the same reason: both are things done
   * to the body that the table has to keep in view.
   *
   * Prose, not a row list. „Uzależnienie od dorpha, dwa razy dziennie" has no
   * machine meaning in CP RED — no roll reads it — and a table of empty columns
   * would be a worse home for it than one line.
   */
  addictions: string;
  /**
   * How the character dresses and carries themselves („Styl" on page two).
   * Fiction the Konfrontacja and Wygląd lean on at the table, never a modifier.
   */
  style: string;
  /**
   * Spare ammunition carried outside the magazines („Amunicja" on page two),
   * e.g. „9 mm × 60, śrut × 12".
   *
   * Deliberately free text and deliberately *not* wired to `ammoCurrent`: the
   * rules track rounds in the gun (s. 344) and leave the backpack to the table,
   * so a counter here would be a second, disagreeing truth about reloading.
   */
  ammoStock: string;
  /**
   * The Lifepath (stage 25b) — page two of the printed sheet: Culture of
   * Origin and its language, style, family, friends, enemies, tragic loves,
   * life goal and the Role's own questions.
   *
   * All prose, on purpose. „Jeśli wylosujesz coś, co nie pasuje do twojej wizji
   * Postaci, odpowiednio zmień wynik" (s. 44) is the rule the whole chapter is
   * written under, so nothing here may be a closed enum the GM cannot overrule.
   * The one exception is the language, which stage 25a grants as a skill level
   * and had nowhere to name — that name lives here.
   */
  lifepath: CpredLifepath;
  /**
   * „Pseudonimy" — the header of page two (stage 27c): the other names this
   * character answers to, beside the one on page one.
   *
   * One line rather than a list, because that is what the sheet prints and
   * because nothing reads it: a ksywa on the street is fiction the table uses,
   * never a key anything is looked up by.
   */
  aliases: string;
  /**
   * „Gdy zdobywasz jakieś PD, zapisz ich liczbę na karcie postaci, w okienku
   * Punkty Doświadczenia" (s. 408) — the box, and only the box.
   *
   * The sheet keeps the running total and nothing else: what a point may be
   * spent on is a conversation between player and GM (s. 411), so an automatic
   * ledger here would be a rule the book does not have. Plain and editable, as
   * on paper; the GM awards, the player spends and writes the difference.
   */
  improvementPoints: number;
  /**
   * The cyberdeck this character is jacked into, with what sits in its slots
   * (stage 26a). Null for everyone who is not a Netrunner — which is most of
   * the table, and the reason this is one nullable field rather than three
   * empty lists on every sheet.
   *
   * „Netrunner może być podłączony tylko do jednego cyberdeku naraz" (s. 196),
   * so one deck, not a list of them. A second deck in the backpack is an
   * ordinary `gear` row until it is the one being used.
   */
  /**
   * Wydrukowany blok statystyk (etap 38a) — Wartość bojowa, zakaz uniku przed
   * pociskami i wydrukowane PW. `null` na karcie postaci, czyli prawie zawsze.
   *
   * Nosi go figura, której podręcznik podaje gotowe liczby zamiast Cech
   * i Umiejętności: funkcjonariusz Wsparcia (s. 158), Demon (s. 212),
   * wieżyczka (s. 214), ganger ostatystykowany szybkim edytorem w menu żetonu.
   * **Nie jest kategorią karty** — MG odrzucił 05.09 znacznik statysty
   * w rosterze, a nazwanemu NPC-owi wolno mieć Wartość bojową tak samo.
   *
   * Trzy pola zamiast trzech osobnych kolumn na karcie, bo to jeden fakt:
   * „tej figury nie liczy się, tylko czyta". Szczegóły w `statblock.ts`.
   */
  statBlock: CpredStatBlock | null;
  cyberdeck: CpredCyberdeck | null;
  /**
   * Pojemnik (etap 46b) — `null` na każdej karcie postaci. Karta z tym polem
   * jest skrzynią, bagażnikiem, schowkiem albo stosem: jej ekwipunek to
   * zawartość, a Cechy, PW i inicjatywa nie istnieją dla stołu
   * (`isContainerCard`). Pisze je wyłącznie serwer (`container:*`), nigdy łata
   * karty — inaczej autozapis MG zamknąłby zamek, który gracz właśnie otworzył.
   */
  container: CpredContainer | null;
  /**
   * Zwierzę (etap 83b) — `null` na każdej karcie postaci. Karta z tym polem
   * jest psem: gatunek, charakter, stały rozkaz i pamięć Testu rozkazu
   * (`animals.ts`). Normalizacja daje jej same Kły i zdejmuje pancerz, chrom,
   * Wyposażenie i dek. Pisze je wyłącznie serwer (zakup, rozkaz, przełącznik
   * charakteru MG), nigdy łata karty — jak `container`.
   */
  creature: CpredCreature | null;
}

/** Slots a deck may offer — the rulebook's best is 9, plus room for upgrades. */
export const CYBERDECK_SLOTS_MAX = 16;

/**
 * What a deck holds, and how much room is left (stage 26a).
 *
 * The slot count is stored rather than looked up, for the same reason a weapon
 * row stores its damage: „Kombinezon Bodyweight" and a deck built into a
 * cyberarm each add a slot (s. 208), and the GM has to be able to say so
 * without the catalogue growing a rule for every combination.
 */
export interface CpredCyberdeck {
  /** Catalogue row the deck came from, e.g. „gear.cyberdek-zwyklej-jakosci". */
  compendiumId?: string;
  name: string;
  slots: number;
  installed: CpredNetInstallRow[];
  /**
   * Ulepszanie Technika, które dek niesie z wiersza Wyposażenia (etap 71d1) —
   * jedzie z nim przez podpięcie i odpięcie; „Dodatkowe gniazdo” jest już
   * policzone w `slots`.
   */
  upgrade?: string;
  /**
   * Etap 79e2 (REK-03): dek wbudowany w cyberrękę wszczepem Cyberdek — id
   * wiersza tego wszczepu. Wbudowanego deku nie odpina się ani nie podpina
   * innego w jego miejsce; wyjęcie wszczepu dek niszczy, a zawartość gniazd
   * wraca do Wyposażenia (`cpredDestroyBuiltInDeck`). Gniazdo z wszczepu jest
   * już policzone w `slots`.
   */
  builtIn?: string;
}

/** What kind of thing occupies a deck slot. */
export const NET_INSTALL_KINDS = ['program', 'hardware'] as const;
export type NetInstallKind = (typeof NET_INSTALL_KINDS)[number];

/**
 * One thing loaded into a deck slot: a Program, or a Hardware Upgrade.
 *
 * The Program's numbers are copied in at load time — same rule as every other
 * row on this sheet — so a deck stays readable after the GM edits the
 * catalogue, and stage 26b never has to reach back into the compendium mid-run.
 */
export interface CpredNetInstallRow extends CpredItemRow {
  kind: NetInstallKind;
  /** Slots taken: one normally, two for Black ICE and some upgrades. */
  slotCost: number;
  /** Copied off the catalogue row; absent for hardware upgrades. */
  program?: CpredNetProgramProfile;
}

/** Slots in use right now — the number the sheet prints beside the capacity. */
export function cyberdeckSlotsUsed(deck: CpredCyberdeck): number {
  return deck.installed.reduce((total, row) => total + Math.max(1, row.slotCost), 0);
}

export function cyberdeckSlotsFree(deck: CpredCyberdeck): number {
  return Math.max(0, deck.slots - cyberdeckSlotsUsed(deck));
}

/** Cap on the „Punkty Doświadczenia" box — a campaign never gets near it. */
export const IMPROVEMENT_POINTS_MAX = 99_999;

export function createDefaultCharacterData(): CpredCharacterData {
  const stats = Object.fromEntries(CPRED_STAT_IDS.map((id) => [id, 5])) as CpredStats;
  return {
    schemaVersion: CPRED_SCHEMA_VERSION,
    stats,
    hpCurrent: hpMax(stats),
    luckCurrent: stats.luck,
    // A fresh sheet has no chrome, so the ceiling is the bare EMP × 10.
    humanityCurrent: humanityMaxWith(stats, []),
    roleId: null,
    roleAbilityRank: ROLE_RANK_MIN,
    formerRoles: [],
    combatAwareness: {},
    medicine: {},
    pharmaPicks: [],
    fabrication: {},
    team: [],
    fleet: [],
    haggle: null,
    haggleOpponent: null,
    counterHaggle: null,
    debts: [],
    halfLaterClosed: false,
    fleetGift: null,
    cryoPumpGranted: false,
    knownChips: [],
    cryo: null,
    sandevistan: null,
    empOff: null,
    fans: [],
    rumourWeek: null,
    publications: [],
    backupCalls: [],
    skills: {},
    skillSpecialties: {},
    weapons: [],
    armor: [],
    gear: [],
    cyberware: [],
    criticalInjuries: [],
    statEffects: [],
    woundSuspension: null,
    chems: cpredEmptyChems(),
    deathSaves: 0,
    deathSaveHits: 0,
    recovery: { stabilized: false, antibioticDays: 0 },
    eddies: 0,
    lifestyle: null,
    reputationSources: [],
    notes: '',
    addictions: '',
    style: '',
    ammoStock: '',
    lifepath: createDefaultLifepath(),
    aliases: '',
    improvementPoints: 0,
    statBlock: null,
    cyberdeck: null,
    container: null,
    creature: null,
  };
}

/** One human-readable (Polish) validation problem, keyed for inline display. */
export interface CpredValidationIssue {
  /** Dot path of the offending field, e.g. "stats.int" or "weapons". */
  field: string;
  message: string;
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

function issue(field: string, message: string): CpredValidationIssue {
  return { field, message };
}

function validateStats(raw: unknown, issues: CpredValidationIssue[]): CpredStats | undefined {
  if (typeof raw !== 'object' || raw === null) {
    issues.push(issue('stats', 'Nieprawidłowy format statystyk.'));
    return undefined;
  }
  const input = raw as Record<string, unknown>;
  const stats = {} as CpredStats;
  for (const id of CPRED_STAT_IDS) {
    const value = input[id];
    if (!isInteger(value) || value < CPRED_SHEET_STAT_MIN || value > CPRED_STAT_MAX) {
      issues.push(
        issue(
          `stats.${id}`,
          `Cecha ${CPRED_STAT_LABELS[id].name} musi być liczbą całkowitą od ${CPRED_SHEET_STAT_MIN} do ${CPRED_STAT_MAX}.`,
        ),
      );
      return undefined;
    }
    stats[id] = value;
  }
  return stats;
}

/**
 * „Nauka (Fizyka)" — the name half of a specialised skill.
 *
 * Kept apart from `validateSkills` rather than folded into it, because the two
 * answer different questions and a level is written far more often than a name:
 * a client that only bumps a level must not have to resend the names.
 *
 * A name on a skill that needs none is dropped, not refused — the same bargain
 * unknown skill ids get one function down.
 */
function validateSkillSpecialties(
  raw: unknown,
  registry: CpredRegistry,
  issues: CpredValidationIssue[],
): Record<string, string> | undefined {
  if (typeof raw !== 'object' || raw === null) {
    issues.push(issue('skillSpecialties', 'Nieprawidłowy format specjalizacji.'));
    return undefined;
  }
  const specialties: Record<string, string> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!registry.skillIds.has(id)) continue;
    if (!cpredSkillNeedsSpecialty(id) || id === CPRED_LANGUAGE_SKILL_ID) continue;
    if (typeof value !== 'string') {
      issues.push(issue(`skillSpecialties.${id}`, 'Specjalizacja musi być tekstem.'));
      return undefined;
    }
    const text = value.trim().slice(0, SKILL_SPECIALTY_MAX_LENGTH);
    if (text) specialties[id] = text;
  }
  return specialties;
}

function validateSkills(
  raw: unknown,
  registry: CpredRegistry,
  issues: CpredValidationIssue[],
): Record<string, number> | undefined {
  if (typeof raw !== 'object' || raw === null) {
    issues.push(issue('skills', 'Nieprawidłowy format umiejętności.'));
    return undefined;
  }
  const skills: Record<string, number> = {};
  for (const [id, level] of Object.entries(raw as Record<string, unknown>)) {
    // Unknown ids are dropped, not rejected — data files may shrink (stage 12).
    if (!registry.skillIds.has(id)) continue;
    if (!isInteger(level) || level < SKILL_LEVEL_MIN || level > SKILL_LEVEL_MAX) {
      issues.push(
        issue(
          `skills.${id}`,
          `Poziom umiejętności musi być liczbą całkowitą od ${SKILL_LEVEL_MIN} do ${SKILL_LEVEL_MAX}.`,
        ),
      );
      return undefined;
    }
    if (level > 0) skills[id] = level;
  }
  return skills;
}

function validateText(
  raw: unknown,
  field: string,
  label: string,
  maxLength: number,
  issues: CpredValidationIssue[],
): string | undefined {
  if (typeof raw !== 'string') {
    issues.push(issue(field, `${label} musi być tekstem.`));
    return undefined;
  }
  if (raw.length > maxLength) {
    issues.push(issue(field, `${label} jest za długi (limit ${maxLength} znaków).`));
    return undefined;
  }
  return raw;
}

/**
 * The attachment ids on one weapon row (stage 31).
 *
 * Returns `undefined` for a malformed list — the caller then drops the whole
 * row, exactly as it does for a bad magazine. Duplicates are squeezed out here
 * rather than refused: „Efekty dwóch jednakowych dodatków nie kumulują się"
 * (s. 342) is enforced when mounting, and a sheet read back from the database
 * should not be rejected over a repeat somebody's old client wrote.
 */
function readAttachmentIds(raw: unknown, issues: CpredValidationIssue[]): string[] | undefined {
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
function readAttachmentAmmo(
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
function readAttachmentAmmoId(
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
function readWeaponAmmo(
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

function validateRowBase(
  raw: unknown,
  field: string,
  issues: CpredValidationIssue[],
): CpredItemRow | undefined {
  if (typeof raw !== 'object' || raw === null) {
    issues.push(issue(field, 'Nieprawidłowy wiersz listy.'));
    return undefined;
  }
  const input = raw as Record<string, unknown>;
  if (typeof input.id !== 'string' || input.id.length === 0 || input.id.length > 32) {
    issues.push(issue(field, 'Nieprawidłowy wiersz listy.'));
    return undefined;
  }
  const name = validateText(input.name, field, 'Nazwa', ITEM_NAME_MAX_LENGTH, issues);
  const notes = validateText(input.notes ?? '', field, 'Uwagi', ITEM_NOTES_MAX_LENGTH, issues);
  if (name === undefined || notes === undefined) return undefined;
  const compendiumId =
    typeof input.compendiumId === 'string' && isValidCompendiumId(input.compendiumId)
      ? input.compendiumId
      : undefined;
  return {
    id: input.id,
    // Nie przycinamy nazwy. Karta zapisuje się po każdym znaku, więc `trim()`
    // zjadał spację na końcu, zanim zdążyła wejść następna litera — żadnej
    // wielowyrazowej nazwy („Ciężki pancerz bojowy") nie dało się wpisać
    // ręcznie. Uwagi i pozostała proza idą przez `validateText` bez przycinania
    // i zachowują się poprawnie; nazwa była tu jedynym wyjątkiem.
    name,
    notes,
    ...(compendiumId ? { compendiumId } : {}),
    // Stage 30b: an unknown id is dropped rather than refused — the row is
    // stamped by the engine from a closed list, so a bad one is stale data.
    ...(typeof input.upgrade === 'string' && cpredItemUpgrade(input.upgrade)
      ? { upgrade: input.upgrade }
      : {}),
    ...(input.upgrade === 'exoticAmmo' &&
    typeof input.upgradeAmmoId === 'string' &&
    isValidCompendiumId(input.upgradeAmmoId)
      ? { upgradeAmmoId: input.upgradeAmmoId }
      : {}),
  };
}

function validateRows<T extends CpredItemRow>(
  raw: unknown,
  field: string,
  issues: CpredValidationIssue[],
  extend: (base: CpredItemRow, input: Record<string, unknown>) => T | undefined,
): T[] | undefined {
  if (!Array.isArray(raw)) {
    issues.push(issue(field, 'Nieprawidłowy format listy.'));
    return undefined;
  }
  if (raw.length > ITEM_ROWS_MAX) {
    issues.push(issue(field, `Za dużo pozycji na liście (limit ${ITEM_ROWS_MAX}).`));
    return undefined;
  }
  const rows: T[] = [];
  for (const entry of raw) {
    const base = validateRowBase(entry, field, issues);
    if (!base) return undefined;
    const row = extend(base, entry as Record<string, unknown>);
    if (!row) return undefined;
    rows.push(row);
  }
  return rows;
}

/**
 * Critical Injuries carried by the sheet. Malformed rows are rejected rather
 * than dropped: they are written by the server after a damage roll, so a bad
 * one means a bug, not stale user input.
 */
/**
 * The self-healing half of an injury row (stage 16h), or undefined when the
 * wound is an ordinary one.
 *
 * Dropped rather than refused when malformed: a broken timer would otherwise
 * throw the whole sheet away, and the safe failure here is a wound that stays
 * until somebody takes it off — which is what every wound did before 16h.
 */
function validateTimedInjury(raw: unknown): { timed: CpredTimedInjury } | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const value = raw as Record<string, unknown>;
  if (typeof value.source !== 'string' || value.source.length === 0) return undefined;
  const durationS = value.durationS;
  if (!isInteger(durationS) || durationS <= 0) return undefined;
  const expires = value.expiresAtRound;
  return {
    timed: {
      source: value.source.slice(0, ITEM_NAME_MAX_LENGTH),
      durationS,
      ...(isInteger(expires) && expires > 0 ? { expiresAtRound: expires } : {}),
    },
  };
}

/**
 * The same rows, repaired rather than rejected — for a statist's profile.
 *
 * A sheet's injuries come from a validated JSON column and a bad one is a bug
 * worth surfacing; a statist's come from the same engine but live in a token's
 * `combatProfile`, which the whole of `statist.ts` treats as „never throws,
 * always returns something playable". Same validator, discarded issues.
 */
export function sanitizeCriticalInjuryRows(raw: unknown): CpredCriticalInjuryRow[] {
  if (!Array.isArray(raw)) return [];
  const discarded: CpredValidationIssue[] = [];
  const rows: CpredCriticalInjuryRow[] = [];
  for (const entry of raw) {
    const parsed = validateCriticalInjuries([entry], discarded);
    if (parsed && parsed[0]) rows.push(parsed[0]);
  }
  return rows;
}

function validateCriticalInjuries(
  raw: unknown,
  issues: CpredValidationIssue[],
): CpredCriticalInjuryRow[] | undefined {
  if (!Array.isArray(raw)) {
    issues.push(issue('criticalInjuries', 'Nieprawidłowy format listy ran krytycznych.'));
    return undefined;
  }
  if (raw.length > CRITICAL_INJURY_ROWS_MAX) {
    issues.push(
      issue('criticalInjuries', `Za dużo ran krytycznych (limit ${CRITICAL_INJURY_ROWS_MAX}).`),
    );
    return undefined;
  }
  const rows: CpredCriticalInjuryRow[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) {
      issues.push(issue('criticalInjuries', 'Nieprawidłowy wiersz rany krytycznej.'));
      return undefined;
    }
    const row = entry as Record<string, unknown>;
    if (typeof row.id !== 'string' || !isValidCompendiumId(row.id)) {
      issues.push(issue('criticalInjuries', 'Nieprawidłowy identyfikator rany krytycznej.'));
      return undefined;
    }
    const name = validateText(
      row.name,
      'criticalInjuries',
      'Nazwa rany',
      ITEM_NAME_MAX_LENGTH,
      issues,
    );
    const effect = validateText(
      row.effect ?? '',
      'criticalInjuries',
      'Efekt rany',
      CRITICAL_INJURY_EFFECT_MAX_LENGTH,
      issues,
    );
    if (name === undefined || effect === undefined) return undefined;
    const rolled = row.rolled;
    const penalty = row.deathSavePenalty;
    const movePenalty = row.movePenalty;
    const actionPenalty = row.actionPenalty;
    const headMultiplier = row.headDamageMultiplier;
    const conditional = readConditionalPenalty(row.conditionalPenalty);
    rows.push({
      id: row.id,
      name,
      effect,
      ...(isInteger(rolled) && rolled >= 2 && rolled <= 12 ? { rolled } : {}),
      ...(isInteger(penalty) && penalty > 0 && penalty <= 5 ? { deathSavePenalty: penalty } : {}),
      ...(isInteger(movePenalty) && movePenalty < 0 && movePenalty >= INJURY_MOVE_PENALTY_MIN
        ? { movePenalty }
        : {}),
      // Prowieniencja rany nazwanej (31.08) — kopiowana jak każda inna flaga,
      // bo bez niej pierwszy zapis karty zamieniłby ranę nadaną w bezimienną.
      ...(row.assigned === true ? { assigned: true as const } : {}),
      // The machine effects of stage 14e. Booleans are copied only when true,
      // so a row that never had them stays byte-identical after a round trip.
      ...(row.noActionNextTurn === true ? { noActionNextTurn: true as const } : {}),
      ...(row.noMoveAfterRun === true ? { noMoveAfterRun: true as const } : {}),
      ...(row.dotAfterRun === true ? { dotAfterRun: true as const } : {}),
      ...(row.noDodge === true ? { noDodge: true as const } : {}),
      ...(isInteger(actionPenalty) &&
      actionPenalty < 0 &&
      actionPenalty >= INJURY_ACTION_PENALTY_MIN
        ? { actionPenalty }
        : {}),
      // The skull and the conditional penalty travel exactly like the flags
      // above: dropped rather than rejected when malformed, because a wound is
      // written by the engine and a bad field is stale data, not a typo
      // somebody is waiting to fix.
      ...(isInteger(headMultiplier) &&
      headMultiplier > CPRED_HEAD_DAMAGE_MULTIPLIER &&
      headMultiplier <= CPRED_HEAD_DAMAGE_MULTIPLIER_MAX
        ? { headDamageMultiplier: headMultiplier }
        : {}),
      ...(conditional ? { conditionalPenalty: conditional } : {}),
      // Stage 30b: the two treatment sentences, dropped rather than rejected
      // like the fields above — they are copied from the compendium, not typed.
      ...(typeof row.quickFix === 'string' && row.quickFix.trim().length > 0
        ? { quickFix: row.quickFix.slice(0, CRITICAL_INJURY_EFFECT_MAX_LENGTH) }
        : {}),
      ...(typeof row.treatment === 'string' && row.treatment.trim().length > 0
        ? { treatment: row.treatment.slice(0, CRITICAL_INJURY_EFFECT_MAX_LENGTH) }
        : {}),
      // Stage 16h: a wound that heals by itself keeps its timer through every
      // round trip, or it would become permanent the first time the sheet is
      // saved for any other reason.
      ...(validateTimedInjury(row.timed) ?? {}),
      // Stage 15 (quick fix): the patch survives a round trip for the same
      // reason the timer does — a sheet saved for any other reason would
      // otherwise wake every effect the medic just talked down.
      ...(readPatchedInjury(row.patched) ?? {}),
    });
  }
  return rows;
}

/** A stored patch, or undefined when the row carries none (or a broken one). */
function readPatchedInjury(raw: unknown): { patched: CpredPatchedInjury } | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const input = raw as Record<string, unknown>;
  const skill = typeof input.skill === 'string' ? input.skill.trim() : '';
  const by = typeof input.by === 'string' ? input.by.trim() : '';
  if (!skill || !by) return undefined;
  return {
    patched: {
      skill: skill.slice(0, ITEM_NAME_MAX_LENGTH),
      by: by.slice(0, ITEM_NAME_MAX_LENGTH),
    },
  };
}

/**
 * A stored conditional penalty, or undefined when the row has none (or a
 * broken one). Dropped rather than rejected, like the flags beside it: this
 * field is written by the engine from the compendium, never typed on the sheet.
 */
function readConditionalPenalty(raw: unknown): CpredConditionalPenalty | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const input = raw as Record<string, unknown>;
  const value = input.value;
  const condition = typeof input.condition === 'string' ? input.condition.trim() : '';
  if (!isInteger(value) || value >= 0 || value < INJURY_ACTION_PENALTY_MIN) return undefined;
  if (!condition || condition.length > INJURY_CONDITION_MAX_LENGTH) return undefined;
  return { value, condition };
}

/**
 * The deeds a character is known for (stage 23c). Rejected rather than dropped
 * when malformed: they come from a GM's form, so a bad row is a typo somebody
 * should see, not stale data to be quietly swallowed.
 */
function validateReputationSources(
  raw: unknown,
  issues: CpredValidationIssue[],
): CpredReputationSource[] | undefined {
  if (!Array.isArray(raw)) {
    issues.push(issue('reputationSources', 'Nieprawidłowy format listy Reputacji.'));
    return undefined;
  }
  if (raw.length > REPUTATION_SOURCE_ROWS_MAX) {
    issues.push(
      issue('reputationSources', `Za dużo wpisów Reputacji (limit ${REPUTATION_SOURCE_ROWS_MAX}).`),
    );
    return undefined;
  }
  const rows: CpredReputationSource[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) {
      issues.push(issue('reputationSources', 'Nieprawidłowy wiersz Reputacji.'));
      return undefined;
    }
    const row = entry as Record<string, unknown>;
    if (typeof row.id !== 'string' || row.id.length === 0 || row.id.length > 32) {
      issues.push(issue('reputationSources', 'Nieprawidłowy wiersz Reputacji.'));
      return undefined;
    }
    const level = row.level;
    if (!isInteger(level) || level < REPUTATION_LEVEL_MIN || level > REPUTATION_LEVEL_MAX) {
      issues.push(
        issue(
          'reputationSources',
          `Poziom Reputacji musi być liczbą od ${REPUTATION_LEVEL_MIN} do ${REPUTATION_LEVEL_MAX}.`,
        ),
      );
      return undefined;
    }
    const note = validateText(
      row.note ?? '',
      'reputationSources',
      'Opis wyczynu',
      REPUTATION_NOTE_MAX_LENGTH,
      issues,
    );
    if (note === undefined) return undefined;
    // The date is a label, not a timestamp — anything that is not a plain
    // `YYYY-MM-DD` is dropped rather than refused, so a half-typed field never
    // blocks the save the GM is in the middle of.
    const at =
      typeof row.at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.at) ? row.at : undefined;
    rows.push({
      id: row.id,
      level,
      note,
      ...(row.notorious === true ? { notorious: true as const } : {}),
      ...(at ? { at } : {}),
    });
  }
  return rows;
}

/** Validates every recognized top-level key, collecting problems as it goes. */
function collectCharacterDataPatch(
  raw: unknown,
  registry: CpredRegistry,
): { patch: Partial<CpredCharacterData>; issues: CpredValidationIssue[] } {
  const issues: CpredValidationIssue[] = [];
  if (typeof raw !== 'object' || raw === null) {
    return { patch: {}, issues: [issue('data', 'Nieprawidłowe dane karty.')] };
  }
  const input = raw as Record<string, unknown>;
  const patch: Partial<CpredCharacterData> = {};

  if ('stats' in input) {
    const stats = validateStats(input.stats, issues);
    if (stats) patch.stats = stats;
  }
  for (const key of ['hpCurrent', 'luckCurrent'] as const) {
    if (key in input) {
      const value = input[key];
      // Upper bounds depend on stats and are clamped in normalizeCharacterData.
      if (!isInteger(value) || value < 0 || value > 999) {
        issues.push(issue(key, 'Wartość musi być liczbą całkowitą od 0 w górę.'));
      } else {
        patch[key] = value;
      }
    }
  }
  if ('humanityCurrent' in input) {
    const value = input.humanityCurrent;
    // The one pool with a negative floor (s. 232) — see the field's comment.
    if (!isInteger(value) || value < HUMANITY_MIN || value > 999) {
      issues.push(
        issue('humanityCurrent', `Człowieczeństwo musi być liczbą całkowitą od ${HUMANITY_MIN}.`),
      );
    } else {
      patch.humanityCurrent = value;
    }
  }
  if ('roleId' in input) {
    if (input.roleId === null) {
      patch.roleId = null;
    } else if (typeof input.roleId !== 'string' || !registry.roleIds.has(input.roleId)) {
      issues.push(issue('roleId', 'Nieznana rola.'));
    } else {
      patch.roleId = input.roleId;
    }
  }
  if ('roleAbilityRank' in input) {
    const value = input.roleAbilityRank;
    if (!isInteger(value) || value < ROLE_RANK_MIN || value > ROLE_RANK_MAX) {
      issues.push(
        issue(
          'roleAbilityRank',
          `Ranga zdolności roli musi być liczbą od ${ROLE_RANK_MIN} do ${ROLE_RANK_MAX}.`,
        ),
      );
    } else {
      patch.roleAbilityRank = value;
    }
  }
  // Stage 29b: shape only. Whether a Role appears twice, or is one the registry
  // does not know, is judged against the **merged** sheet (`cpredRolesProblem`)
  // — a patch may move `roleId` and this list in one write, and neither half
  // answers the question alone.
  if ('formerRoles' in input) {
    if (!Array.isArray(input.formerRoles)) {
      issues.push(issue('formerRoles', 'Poprzednie Role muszą być listą.'));
    } else {
      patch.formerRoles = readCpredFormerRoles(input.formerRoles);
    }
  }
  if ('combatAwareness' in input) {
    // Shape and ladders only. Whether the Solo can *afford* the allocation
    // depends on a rank this function cannot see — the patch may not carry it —
    // so the pool is judged where the change is made, against the stored sheet
    // (`cpredCombatAwarenessProblem` with a real rank). Here a spend that is
    // simply not a legal number is refused, and everything else is let through
    // so an old sheet still opens after the GM lowers a rank underneath it.
    const raw = input.combatAwareness;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      issues.push(issue('combatAwareness', 'Przydział Zmysłu Walki musi być obiektem.'));
    } else {
      const problem = cpredCombatAwarenessProblem(readCpredCombatAwareness(raw), ROLE_RANK_MAX);
      if (problem !== null) {
        issues.push(issue('combatAwareness', CPRED_COMBAT_AWARENESS_PROBLEMS[problem]));
      } else {
        patch.combatAwareness = readCpredCombatAwareness(raw);
      }
    }
  }
  // Stage 30b: shape and per-Specialty ceilings only, for the same reason the
  // block above stops short of the pool — the rank may not be in this patch.
  // `cpredSpecialtiesProblem` finishes the job against the merged sheet.
  if ('medicine' in input) {
    const raw = input.medicine;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      issues.push(issue('medicine', 'Przydział Medycyny musi być obiektem.'));
    } else {
      const problem = cpredMedicineProblem(readCpredMedicine(raw), ROLE_RANK_MAX);
      if (problem !== null) issues.push(issue('medicine', CPRED_SPECIALTY_PROBLEMS[problem]));
      else patch.medicine = readCpredMedicine(raw);
    }
  }
  if ('fabrication' in input) {
    const raw = input.fabrication;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      issues.push(issue('fabrication', 'Przydział Twórcy musi być obiektem.'));
    } else {
      const problem = cpredFabricationProblem(readCpredFabrication(raw), ROLE_RANK_MAX);
      if (problem !== null) issues.push(issue('fabrication', CPRED_SPECIALTY_PROBLEMS[problem]));
      else patch.fabrication = readCpredFabrication(raw);
    }
  }
  // Stage 30c: the roster's shape only. Whether the rank pays for this many
  // employees is decided against the merged sheet (`cpredTeamProblem`), for the
  // same reason the two purses above stop short — and in practice this path is
  // closed anyway: `character:update` refuses a patch that carries `team`.
  if ('team' in input) {
    if (!Array.isArray(input.team)) {
      issues.push(issue('team', 'Zespół musi być listą.'));
    } else {
      patch.team = readCpredTeam(input.team);
    }
  }
  // Stage 30d: the Tabor's shape only. Whether the rank pays for this many
  // rows is decided against the merged sheet (`cpredFleetProblem`), for the
  // same reason the three purses above stop short — the rank may not be here.
  if ('fleet' in input) {
    if (!Array.isArray(input.fleet)) {
      issues.push(issue('fleet', 'Tabor Rodziny musi być listą.'));
    } else {
      patch.fleet = readCpredFleet(input.fleet);
    }
  }
  // A struck bargain never arrives by patch — `character:update` refuses one
  // that carries it — but an old sheet read back from the database does.
  if ('haggle' in input) patch.haggle = readCpredHaggle(input.haggle);
  // Etap 71e: cztery pola handlu pisze wyłącznie silnik — `character:update`
  // odmawia łaty z nimi; tu tylko czytniki, które przyjmą starą kartę.
  if ('haggleOpponent' in input)
    patch.haggleOpponent = readCpredHaggleOpponent(input.haggleOpponent);
  if ('counterHaggle' in input) patch.counterHaggle = readCpredCounterHaggle(input.counterHaggle);
  if ('debts' in input) patch.debts = readCpredDebts(input.debts);
  if ('halfLaterClosed' in input) patch.halfLaterClosed = input.halfLaterClosed === true;
  if ('fleetGift' in input) {
    patch.fleetGift =
      typeof input.fleetGift === 'string' &&
      input.fleetGift.length > 0 &&
      input.fleetGift.length <= 120
        ? input.fleetGift
        : null;
  }
  // Etap 71d2: oba pola pisze wyłącznie `character:cryo` — `character:update`
  // odmawia łaty z nimi; tu tylko czytnik, który przyjmie starą kartę.
  if ('cryoPumpGranted' in input) patch.cryoPumpGranted = input.cryoPumpGranted === true;
  // Etap 79d1 (B4): pamięć czipów pisze serwer (montaż, wyjęcie) i MG.
  if ('knownChips' in input) patch.knownChips = readCpredKnownChips(input.knownChips);
  // Etap 80: pamięć nieudanych wycięć pisze serwer (`chrome:cut`).
  if ('harvestTried' in input) {
    const tried = readCpredHarvestTried(input.harvestTried);
    patch.harvestTried = tried.length > 0 ? tried : undefined;
  }
  if ('cryo' in input) patch.cryo = readCpredCryo(input.cryo);
  // Etap 79f (G5): stan Sandevistana pisze `character:sandevistan` i zegar.
  if ('sandevistan' in input) patch.sandevistan = readCpredSandevistan(input.sandevistan);
  // Etap 79g2 (G2): stan „wyłączone EMP” pisze serwer razem ze statusem figury.
  if ('empOff' in input) patch.empOff = readCpredEmpOff(input.empOff);
  // Etap 71f: cztery pola Ról pisze wyłącznie silnik — `character:update`
  // odmawia łaty z nimi; tu tylko czytniki, które przyjmą starą kartę.
  if ('fans' in input) patch.fans = readCpredFans(input.fans);
  // Etap 71g1 (D2): wybory Farmaceutyków pisze wyłącznie `character:pharma-pick`.
  if ('pharmaPicks' in input) {
    patch.pharmaPicks = cpredReadPharmaPicks(input.pharmaPicks);
  }
  if ('rumourWeek' in input) patch.rumourWeek = readCpredRumourWeek(input.rumourWeek);
  if ('publications' in input) patch.publications = readCpredPublications(input.publications);
  if ('backupCalls' in input) patch.backupCalls = readCpredBackupCalls(input.backupCalls);
  if ('skills' in input) {
    const skills = validateSkills(input.skills, registry, issues);
    if (skills) patch.skills = skills;
  }
  if ('skillSpecialties' in input) {
    const specialties = validateSkillSpecialties(input.skillSpecialties, registry, issues);
    if (specialties) patch.skillSpecialties = specialties;
  }
  if ('weapons' in input) {
    // Etap 47b: stałe wiersze gołych rąk nie jadą łatą — dokłada je
    // `normalizeCharacterData`, więc klient nie przemianuje ich ani nie usunie.
    const weaponsInput = Array.isArray(input.weapons)
      ? (input.weapons as unknown[]).filter(
          (row) =>
            !(
              typeof row === 'object' &&
              row !== null &&
              typeof (row as { id?: unknown }).id === 'string' &&
              cpredIsBareHandsRow((row as { id: string }).id)
            ),
        )
      : input.weapons;
    const weapons = validateRows<CpredWeaponRow>(weaponsInput, 'weapons', issues, (base, row) => {
      const damage = validateText(
        row.damage ?? '',
        'weapons',
        'Obrażenia',
        ITEM_FIELD_MAX_LENGTH,
        issues,
      );
      const ammo = readWeaponAmmo(row, issues);
      const rof = validateText(row.rof ?? '', 'weapons', 'LA', ITEM_FIELD_MAX_LENGTH, issues);
      if (damage === undefined || ammo === undefined || rof === undefined) return undefined;
      // Stage 16g: which *kind* of round is in the magazine, as a reference to
      // the catalogue. Kept apart from `ammoType` on purpose — that one is the
      // calibre printed on the sheet („Karabinowa"), and „Amunicja zapalająca do
      // karabinu" is both at once.
      const ammoId =
        typeof row.ammoId === 'string' && isValidCompendiumId(row.ammoId) ? row.ammoId : undefined;
      // Stage 31: what is bolted to the gun, and what the bolted-on weapon has
      // left in it. Both are dropped whole when malformed rather than repaired
      // — a half-read attachment list would silently free a slot somebody paid
      // 500 ed for.
      const attachmentIds = readAttachmentIds(row.attachmentIds, issues);
      if (attachmentIds === undefined) return undefined;
      const attachmentAmmo = readAttachmentAmmo(row.attachmentAmmo, issues);
      if (attachmentAmmo === undefined) return undefined;
      const attachmentAmmoId = readAttachmentAmmoId(row.attachmentAmmoId, issues);
      if (attachmentAmmoId === undefined) return undefined;
      return {
        ...base,
        damage,
        ...ammo,
        rof,
        ...(ammoId ? { ammoId } : {}),
        ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
        ...(Object.keys(attachmentAmmo).length > 0 ? { attachmentAmmo } : {}),
        ...(Object.keys(attachmentAmmoId).length > 0 ? { attachmentAmmoId } : {}),
        ...(row.jammed === true ? { jammed: true } : {}),
        ...(isCpredScopeSight(row.sightOn) ? { sightOn: row.sightOn } : {}),
        ...(cpredIsChromeWeaponKey(row.chromeWeapon) ? { chromeWeapon: row.chromeWeapon } : {}),
        ...(readStash(row.stash) ? { stash: row.stash as string } : {}),
      };
    });
    if (weapons) patch.weapons = weapons;
  }
  // Etap 41. Trójstanowe pole, więc czyta się je trójstanowo: `null` przechodzi
  // jako „puste ręce", napis jako id wiersza, a **cokolwiek innego** (w tym
  // brak klucza) zostawia pole nietknięte, czyli przy regule domyślnej. Id nie
  // jest tu sprawdzane wobec listy broni — wiersz może zniknąć później, a
  // odpowiedź na „czy on to nadal ma" należy do `cpredDrawnWeapon`, nie do
  // parsera, który widzi jedną kartę w jednej chwili.
  // Etap 41. Pole trójstanowe, więc czyta się je trójstanowo: tablica przechodzi
  // (pusta znaczy „puste ręce"), a brak klucza albo śmieć zostawia je nietknięte,
  // czyli przy „nikt nie pytał". Id nie są tu sprawdzane wobec listy broni —
  // wiersz może zniknąć później, a odpowiedź na „czy on to nadal trzyma" należy
  // do `cpredDrawnWeapons`, nie do parsera, który widzi jedną kartę w jednej chwili.
  if ('drawnWeaponRowIds' in input) {
    const value = input.drawnWeaponRowIds;
    if (Array.isArray(value) && value.every((row) => typeof row === 'string' && row.length > 0)) {
      patch.drawnWeaponRowIds = value.slice(0, CPRED_HANDS) as string[];
    }
  }
  // Tryb wzroku (29.11.2026): tylko znany tryb; śmieć znaczy brak pola.
  if (
    'visionMode' in input &&
    (input.visionMode === 'normal' ||
      input.visionMode === 'night' ||
      input.visionMode === 'thermal')
  ) {
    patch.visionMode = input.visionMode;
  }
  // Etap 63b: tylko prawdziwa wartość logiczna; śmieć zostawia domyślne „tak”.
  if ('autoDodge' in input && typeof input.autoDodge === 'boolean') {
    patch.autoDodge = input.autoDodge;
  }
  // Etap 66h2: tylko prawdziwa wartość logiczna; śmieć zostawia pole nietknięte.
  if ('medicalService' in input && typeof input.medicalService === 'boolean') {
    patch.medicalService = input.medicalService;
  }
  if ('repairService' in input && typeof input.repairService === 'boolean') {
    patch.repairService = input.repairService;
  }
  if ('armor' in input) {
    const armor = validateRows<CpredArmorRow>(input.armor, 'armor', issues, (base, row) => {
      const sp = row.sp ?? 0;
      if (!isInteger(sp) || sp < 0 || sp > ARMOR_SP_MAX) {
        issues.push(issue('armor', `OB pancerza musi być liczbą od 0 do ${ARMOR_SP_MAX}.`));
        return undefined;
      }
      // Ablated SP defaults to undamaged armor — rows written before stage 15
      // simply had no current value.
      const spCurrent = row.spCurrent ?? sp;
      if (!isInteger(spCurrent) || spCurrent < 0 || spCurrent > ARMOR_SP_MAX) {
        issues.push(issue('armor', `Bieżące OB musi być liczbą od 0 do ${ARMOR_SP_MAX}.`));
        return undefined;
      }
      const location = (ARMOR_LOCATIONS as readonly unknown[]).includes(row.location)
        ? (row.location as ArmorLocation)
        : 'body';
      const penalty = row.penalty;
      if (penalty !== undefined && penalty !== null) {
        if (!isInteger(penalty) || penalty > 0 || penalty < ARMOR_PENALTY_MIN) {
          issues.push(
            issue('armor', `Kara pancerza musi być liczbą od ${ARMOR_PENALTY_MIN} do 0.`),
          );
          return undefined;
        }
      }
      const bodge = row.fieldRepair as
        | {
            restoredFrom?: unknown;
            minutes?: unknown;
            expiresAtRound?: unknown;
            expiresAtMinute?: unknown;
          }
        | undefined;
      return {
        ...base,
        sp,
        spCurrent: Math.min(spCurrent, sp),
        ...(bodge &&
        isInteger(bodge.restoredFrom) &&
        bodge.restoredFrom >= 0 &&
        bodge.restoredFrom <= ARMOR_SP_MAX &&
        isInteger(bodge.minutes) &&
        bodge.minutes > 0
          ? {
              fieldRepair: {
                restoredFrom: bodge.restoredFrom,
                minutes: bodge.minutes,
                ...(isInteger(bodge.expiresAtRound) && bodge.expiresAtRound >= 0
                  ? { expiresAtRound: bodge.expiresAtRound }
                  : {}),
                ...(isInteger(bodge.expiresAtMinute) && bodge.expiresAtMinute >= 0
                  ? { expiresAtMinute: bodge.expiresAtMinute }
                  : {}),
              },
            }
          : {}),
        ...(row.fieldRepairSpent === true ? { fieldRepairSpent: true as const } : {}),
        location,
        ...(row.coversHead === true && location === 'body' ? { coversHead: true as const } : {}),
        ...(row.equipped === false ? { equipped: false } : {}),
        ...(isInteger(penalty) && penalty < 0 ? { penalty } : {}),
      };
    });
    if (armor) patch.armor = armor;
  }
  if ('criticalInjuries' in input) {
    const injuries = validateCriticalInjuries(input.criticalInjuries, issues);
    if (injuries) patch.criticalInjuries = injuries;
  }
  // Etap 39. Lista przechodzi przez czytnik z `stateffects.ts`, ten sam, którym
  // czyta się ją z bazy: wiersze pisze silnik, więc zepsuty odpada po cichu.
  // Odmowa **kto** ma prawo je pisać nie stoi tutaj, tylko w `character:update`
  // — walidator nie zna roli, a `applyCharacterPatch` służy też serwerowi.
  if ('statEffects' in input) {
    if (!Array.isArray(input.statEffects)) {
      issues.push(issue('statEffects', 'Nieprawidłowy format listy efektów.'));
    } else if (input.statEffects.length > CPRED_STAT_EFFECTS_MAX) {
      issues.push(
        issue('statEffects', `Za dużo efektów czasowych (limit ${CPRED_STAT_EFFECTS_MAX}).`),
      );
    } else {
      patch.statEffects = readCpredStatEffects(input.statEffects);
    }
  }
  // Stym (12.09.2026). Ten sam czytnik co przy odczycie z bazy; prawo do zapisu
  // rozstrzyga `character:update` (odmowa dla wszystkich), nie walidator.
  if ('woundSuspension' in input) {
    if (input.woundSuspension === null) {
      patch.woundSuspension = null;
    } else {
      const suspension = readCpredWoundSuspension(input.woundSuspension);
      if (suspension) patch.woundSuspension = suspension;
      else issues.push(issue('woundSuspension', 'Nieprawidłowy zapis zawieszenia kar.'));
    }
  }
  // Etap 59b. Ten sam czytnik co przy odczycie z bazy; prawo do zapisu
  // rozstrzyga `character:update` (odmowa dla wszystkich), nie walidator.
  if ('chems' in input) patch.chems = readCpredChems(input.chems);
  if ('deathSaves' in input) {
    const value = input.deathSaves;
    if (!isInteger(value) || value < 0 || value > DEATH_SAVES_MAX) {
      issues.push(
        issue('deathSaves', `Liczba Testów Przeżywalności musi być od 0 do ${DEATH_SAVES_MAX}.`),
      );
    } else {
      patch.deathSaves = value;
    }
  }
  if ('deathSaveHits' in input) {
    const value = input.deathSaveHits;
    if (!isInteger(value) || value < 0 || value > DEATH_SAVES_MAX) {
      issues.push(
        issue(
          'deathSaveHits',
          `Liczba trafień Śmiertelnie Rannego musi być od 0 do ${DEATH_SAVES_MAX}.`,
        ),
      );
    } else {
      patch.deathSaveHits = value;
    }
  }
  if ('gear' in input) {
    const gear = validateRows<CpredGearRow>(input.gear, 'gear', issues, (base, row) => {
      const qty = row.qty ?? 1;
      if (!isInteger(qty) || qty < 0 || qty > ITEM_QTY_MAX) {
        issues.push(issue('gear', `Ilość musi być liczbą od 0 do ${ITEM_QTY_MAX}.`));
        return undefined;
      }
      // Nieznane id środka jest **upuszczane**, a nie odrzucane: wiersz zostaje
      // zwykłym ekwipunkiem i karta nadal się zapisuje. Ten sam kompromis co
      // przy polach cyborgizacji niżej — kartę psuje się raz, a czyta stale.
      const consumable =
        typeof row.consumable === 'string' &&
        (isPharmaceuticalId(row.consumable) || isCpredDrugId(row.consumable))
          ? row.consumable
          : undefined;
      // Pudełko z zepsutym opisem zostaje zwykłym wierszem — jak `consumable`.
      const ammo = readGearAmmo(row.ammo);
      // Klucz z zepsutym uchwytem też: wiersz zostaje, tylko niczego nie otwiera.
      const key = isCpredKeyId(row.key) ? row.key : undefined;
      // Etap 59a: „podłączona” ma sens tylko przy egzoszkielecie.
      const connected =
        row.connected === true && cpredChromeModOf(base, 'gear')?.needsConnected === true;
      // „Zapalona” ma sens tylko przy czymś, co świeci.
      const lit = row.lit === true && cpredGearLightProfile(base) !== null;
      // Etap 71d2: zużyte ładunki — tylko przy kriopompie.
      const cryoUsed = readCpredCryoUsed(base, row.cryoUsed);
      // Etap 79d1 (B4): Umiejętność czipu — tylko przy Czipie Umiejętności.
      const skillId =
        typeof row.skillId === 'string' &&
        registry.skillIds.has(row.skillId) &&
        cpredChromeModOf(base, 'cyberware')?.skillChip
          ? row.skillId
          : undefined;
      return {
        ...base,
        qty,
        ...(readStash(row.stash) ? { stash: row.stash as string } : {}),
        ...(row.dirty === true && base.compendiumId ? { dirty: true as const } : {}),
        ...(row.fittingPaid === true && row.dirty !== true && base.compendiumId
          ? { fittingPaid: true as const }
          : {}),
        ...(cryoUsed !== undefined ? { cryoUsed } : {}),
        ...(skillId ? { skillId } : {}),
        ...(consumable ? { consumable } : {}),
        ...(ammo ? { ammo } : {}),
        ...(key ? { key } : {}),
        ...(connected ? { connected: true as const } : {}),
        ...(lit ? { lit: true as const } : {}),
      };
    });
    if (gear) patch.gear = gear;
  }
  if ('recovery' in input) {
    const raw = input.recovery;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      issues.push(issue('recovery', 'Stan leczenia musi być obiektem.'));
    } else {
      const row = raw as Partial<CpredRecovery>;
      const days = row.antibioticDays ?? 0;
      if (!isInteger(days) || days < 0 || days > CPRED_ANTIBIOTIC_DAYS) {
        issues.push(
          issue('recovery', `Dni antybiotyku muszą być liczbą od 0 do ${CPRED_ANTIBIOTIC_DAYS}.`),
        );
      } else {
        patch.recovery = { stabilized: row.stabilized === true, antibioticDays: days };
      }
    }
  }
  if ('cyberware' in input) {
    const cyberware = validateRows<CpredCyberwareRow>(
      input.cyberware,
      'cyberware',
      issues,
      (base, row) => {
        // Every field here is optional and dropped when malformed rather than
        // refused: rows written before stage 23a have none of them, and a row
        // that lost its slot count is still a piece of chrome on the sheet.
        const slots = row.slots;
        const slotCost = row.slotCost;
        const penalty = row.humanityMaxPenalty;
        const loss = row.humanityLoss;
        return {
          ...base,
          ...(isCyberwareType(row.type) ? { type: row.type } : {}),
          ...(isCyberwareInstall(row.install) ? { install: row.install } : {}),
          ...(isCyberwareBodySlot(row.bodySlot) ? { bodySlot: row.bodySlot } : {}),
          ...(row.foundation === true ? { foundation: true as const } : {}),
          ...(isInteger(slots) && slots >= 0 && slots <= CYBERWARE_SLOTS_MAX ? { slots } : {}),
          ...(isInteger(slotCost) && slotCost >= 0 && slotCost <= CYBERWARE_SLOTS_MAX
            ? { slotCost }
            : {}),
          ...(isInteger(penalty) && penalty > 0 && penalty <= HUMANITY_MAX_PENALTY_BORGWARE
            ? { humanityMaxPenalty: penalty }
            : {}),
          ...(isInteger(loss) && loss >= 0 && loss <= 999 ? { humanityLoss: loss } : {}),
          // Etap 76a: miejsce na ciele i czipy — kopiowane z wpisu przy montażu.
          ...(isCyberwareLimb(row.limb) && row.limb !== 'any' ? { limb: row.limb } : {}),
          ...(row.chip === true ? { chip: true as const } : {}),
          ...(isInteger(row.chipSockets) &&
          row.chipSockets > 0 &&
          row.chipSockets <= CYBERWARE_SLOTS_MAX
            ? { chipSockets: row.chipSockets }
            : {}),
          ...(isCyberwareType(row.slotFamily) && row.slotFamily !== row.type
            ? { slotFamily: row.slotFamily }
            : {}),
          ...(row.paired === true ? { paired: true as const } : {}),
          // Etap 79d1: kończyna biologiczna (B3) i gniazda z System nasłuchowego (B5).
          ...(row.bioLimb === true ? { bioLimb: true as const } : {}),
          ...(isInteger(row.extraSlots) &&
          row.extraSlots > 0 &&
          row.extraSlots <= CYBERWARE_SLOTS_MAX &&
          isCyberwareType(row.extraSlotsFamily)
            ? { extraSlots: row.extraSlots, extraSlotsFamily: row.extraSlotsFamily }
            : {}),
          // Etap 59a: nieznana Umiejętność odpada, jak każde pole wyżej.
          ...(typeof row.skillId === 'string' && registry.skillIds.has(row.skillId)
            ? { skillId: row.skillId }
            : {}),
        };
      },
    );
    if (cyberware) patch.cyberware = cyberware;
  }
  if ('eddies' in input) {
    const value = input.eddies;
    if (!isInteger(value) || value < 0 || value > EDDIES_MAX) {
      issues.push(issue('eddies', `Eurodolce muszą być liczbą od 0 do ${EDDIES_MAX}.`));
    } else {
      patch.eddies = value;
    }
  }
  if ('lifestyle' in input) {
    const raw = input.lifestyle;
    if (raw === null) {
      patch.lifestyle = null;
    } else if (typeof raw === 'object') {
      const row = raw as Record<string, unknown>;
      if (isLifestyleLevel(row.level) && isHousingOption(row.housing)) {
        patch.lifestyle = { level: row.level, housing: row.housing };
      } else {
        issues.push(issue('lifestyle', 'Nieznany Poziom życia albo Zakwaterowanie.'));
      }
    } else {
      issues.push(issue('lifestyle', 'Nieprawidłowy format Poziomu życia.'));
    }
  }
  if ('reputationSources' in input) {
    const sources = validateReputationSources(input.reputationSources, issues);
    if (sources) patch.reputationSources = sources;
  }
  if ('notes' in input) {
    const notes = validateText(input.notes, 'notes', 'Notatki', NOTES_MAX_LENGTH, issues);
    if (notes !== undefined) patch.notes = notes;
  }
  // Stage 27b — the three prose lines the printed sheet has and the model did
  // not. Missing from an older row simply means „empty", which is what
  // `createDefaultCharacterData` already says.
  if ('addictions' in input) {
    const value = validateText(
      input.addictions,
      'addictions',
      'Uzależnienia',
      SHEET_LINE_MAX_LENGTH,
      issues,
    );
    if (value !== undefined) patch.addictions = value;
  }
  if ('style' in input) {
    const value = validateText(input.style, 'style', 'Styl', SHEET_LINE_MAX_LENGTH, issues);
    if (value !== undefined) patch.style = value;
  }
  if ('ammoStock' in input) {
    const value = validateText(
      input.ammoStock,
      'ammoStock',
      'Amunicja',
      SHEET_LINE_MAX_LENGTH,
      issues,
    );
    if (value !== undefined) patch.ammoStock = value;
  }
  // Stage 25b. Tolerant rather than refusing — see `validateLifepath`: every
  // field is prose the GM is invited to rewrite, so there is no wrong value
  // here, only a too-long one.
  if ('lifepath' in input) {
    patch.lifepath = validateLifepath(input.lifepath, issues);
  }
  // Stage 27c — the two boxes at the head of page two.
  if ('aliases' in input) {
    const value = validateText(
      input.aliases,
      'aliases',
      'Pseudonimy',
      SHEET_LINE_MAX_LENGTH,
      issues,
    );
    if (value !== undefined) patch.aliases = value;
  }
  if ('improvementPoints' in input) {
    const value = input.improvementPoints;
    if (!isInteger(value) || value < 0 || value > IMPROVEMENT_POINTS_MAX) {
      issues.push(
        issue(
          'improvementPoints',
          `Punkty Doświadczenia muszą być liczbą od 0 do ${IMPROVEMENT_POINTS_MAX}.`,
        ),
      );
    } else {
      patch.improvementPoints = value;
    }
  }
  // Etap 38a — wydrukowany blok statystyk.
  if ('statBlock' in input) {
    patch.statBlock = sanitizeStatBlock(input.statBlock);
  }
  // Stage 26a — the deck and its slots.
  if ('cyberdeck' in input) {
    const deck = validateCyberdeck(input.cyberdeck, issues);
    if (deck !== undefined) patch.cyberdeck = deck;
  }
  // Etap 46b — pojemnik. Łata karty z tym polem i tak pada w `character:update`
  // (pisze je serwer), ale zapis z bazy musi się dać przeczytać.
  if ('container' in input) {
    const container = readCpredContainer(input.container);
    if (container === undefined) issues.push(issue('container', 'Nieprawidłowy zapis pojemnika.'));
    else patch.container = container;
  }
  // Etap 83b — zwierzę. Tak samo jak pojemnik: łatę z tym polem odrzuca serwer,
  // ale zapis z bazy musi się dać przeczytać.
  if ('creature' in input) {
    const creature = readCpredCreature(input.creature);
    if (creature === undefined) issues.push(issue('creature', 'Nieprawidłowy zapis zwierzęcia.'));
    else patch.creature = creature;
  }

  return { patch, issues };
}

function isProgramClass(value: unknown): value is NetProgramClass {
  return typeof value === 'string' && (NET_PROGRAM_CLASSES as readonly string[]).includes(value);
}

function isProgramTarget(value: unknown): value is NetProgramTarget {
  return typeof value === 'string' && (NET_PROGRAM_TARGETS as readonly string[]).includes(value);
}

function programStat(raw: unknown): number | undefined {
  return isInteger(raw) && raw >= 0 && raw <= NET_PROGRAM_STAT_MAX ? raw : undefined;
}

/**
 * The Program numbers copied onto a deck row. Every field is dropped rather
 * than refused when malformed — the same rule as the cyberware row above: a
 * Program whose ATK went missing is still software in a slot, and refusing the
 * whole sheet over it would be a worse answer than a zero the GM can retype.
 */
function validateInstalledProgram(raw: unknown): CpredNetProgramProfile | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const row = raw as Record<string, unknown>;
  if (!isProgramClass(row.programClass)) return undefined;
  const per = programStat(row.per);
  const speed = programStat(row.speed);
  const effects = readNetProgramEffects(row.effects);
  return {
    programClass: row.programClass,
    ...(isProgramTarget(row.target) ? { target: row.target } : {}),
    ...(row.blackIce === true ? { blackIce: true as const } : {}),
    atk: programStat(row.atk) ?? 0,
    def: programStat(row.def) ?? 0,
    rez: programStat(row.rez) ?? 0,
    ...(per !== undefined ? { per } : {}),
    ...(speed !== undefined ? { speed } : {}),
    // The mechanical half of the „Efekt" column (stage 26c). Copied onto the
    // row like every other number here: a deck has to stay readable after the
    // GM edits the catalogue, and stage 26c must never reach back into the
    // compendium in the middle of a run to find out what a Program does.
    ...(effects ? { effects } : {}),
    ...(typeof row.icon === 'string' && row.icon ? { icon: row.icon.slice(0, 200) } : {}),
  };
}

/**
 * The deck itself. `undefined` means „the patch said nothing usable" and leaves
 * the sheet alone; `null` is the deliberate „this character has no deck".
 */
function validateCyberdeck(
  raw: unknown,
  issues: CpredValidationIssue[],
): CpredCyberdeck | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== 'object') {
    issues.push(issue('cyberdeck', 'Nieprawidłowy format cyberdeku.'));
    return undefined;
  }
  const input = raw as Record<string, unknown>;
  const name = validateText(
    input.name,
    'cyberdeck',
    'Nazwa cyberdeku',
    SHEET_LINE_MAX_LENGTH,
    issues,
  );
  if (name === undefined) return undefined;

  const slots = input.slots;
  if (!isInteger(slots) || slots < 1 || slots > CYBERDECK_SLOTS_MAX) {
    issues.push(
      issue('cyberdeck', `Liczba gniazd musi być liczbą od 1 do ${CYBERDECK_SLOTS_MAX}.`),
    );
    return undefined;
  }

  const installed = validateRows<CpredNetInstallRow>(
    input.installed ?? [],
    'cyberdeck',
    issues,
    (base, row) => {
      const program = validateInstalledProgram(row.program);
      const kind: NetInstallKind = row.kind === 'hardware' ? 'hardware' : 'program';
      const declared = row.slotCost;
      const slotCost =
        isInteger(declared) && declared >= 1 && declared <= CYBERDECK_SLOTS_MAX
          ? declared
          : program
            ? netProgramSlots(program)
            : 1;
      return { ...base, kind, slotCost, ...(program ? { program } : {}) };
    },
  );
  if (!installed) return undefined;

  const deck: CpredCyberdeck = {
    ...(typeof input.compendiumId === 'string' && isValidCompendiumId(input.compendiumId)
      ? { compendiumId: input.compendiumId }
      : {}),
    name,
    slots,
    installed,
    ...(typeof input.upgrade === 'string' && cpredItemUpgrade(input.upgrade)
      ? { upgrade: input.upgrade }
      : {}),
    ...(typeof input.builtIn === 'string' && input.builtIn.length > 0
      ? { builtIn: input.builtIn }
      : {}),
  };
  // The one hard rule of the deck: „dek nie pomieści wszystkiego" (s. 208).
  if (cyberdeckSlotsUsed(deck) > slots) {
    issues.push(
      issue(
        'cyberdeck',
        `Cyberdek ma ${slots} gniazd, a zawartość zajmuje ${cyberdeckSlotsUsed(deck)}.`,
      ),
    );
    return undefined;
  }
  return deck;
}

/**
 * Validates a partial sheet patch (any subset of top-level keys). Returns the
 * cleaned patch, or the list of Polish problems when anything is invalid —
 * the client renders them inline, the server refuses to save.
 */
export function validateCharacterDataPatch(
  raw: unknown,
  registry: CpredRegistry,
):
  { ok: true; patch: Partial<CpredCharacterData> } | { ok: false; issues: CpredValidationIssue[] } {
  const { patch, issues } = collectCharacterDataPatch(raw, registry);
  // 31.10.2026: dwa wiersze o tym samym id przechodziły blokadę przedmiotów
  // gracza — łata `[B, B]` zamiast `[A, B]` wyjmowała A i dublowała B bez
  // montażu, zapłaty i Utraty Człowieczeństwa. Sprawdzane tylko tu, a nie
  // w `validateRows`: odczyt karty jest tolerancyjny i nie może zgubić całej
  // listy przez jedną starą kopię.
  for (const field of ['weapons', 'armor', 'gear', 'cyberware'] as const) {
    const rows = patch[field];
    if (rows && new Set(rows.map((row) => row.id)).size !== rows.length) {
      issues.push(issue(field, 'Dwa wiersze listy mają to samo id.'));
    }
  }
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, patch };
}

/**
 * Wiersz pancerza po zapisie: OB bieżące nie ponad pełne, a ślad zużytej
 * Prowizorki (`fieldRepairSpent`) schodzi, gdy sztuka znów ma pełne OB i nie
 * trzyma jej łata — to jest pełna naprawa z s. 147 (etap 71c0).
 */
export function cpredSettledArmorRow(row: CpredArmorRow): CpredArmorRow {
  const spCurrent = Math.min(row.spCurrent, row.sp);
  const repaired = row.fieldRepairSpent === true && !row.fieldRepair && spCurrent >= row.sp;
  if (spCurrent === row.spCurrent && !repaired) return row;
  const { fieldRepairSpent: _spent, ...rest } = row;
  return { ...(repaired ? rest : row), spCurrent };
}

/**
 * Clamps stat-dependent pools after a merge: changing BC/SW/SZ/EMP must never
 * leave current HP, luck or humanity above their recomputed maximums.
 */
export function normalizeCharacterData(input: CpredCharacterData): CpredCharacterData {
  // Etap 83b: zwierzę ma tylko Kły — pancerz, chrom, Wyposażenie i dek znikają
  // przed resztą normalizacji, a Kły dokłada `cpredWithBareHands` niżej.
  const body = input.creature ? { ...input, ...cpredAnimalBody() } : input;
  // Stempel Ulepszania cyberbroni i pancerza z chromu mieszka na wszczepie (16.12).
  const data = { ...body, cyberware: cpredChromeWithStamps(body) };
  // Etap 38a: sufitem jest maksimum **tej karty**, a nie liczba z BC i SW.
  // Funkcjonariusz Wsparcia z wydrukowanymi PW 35 przy BC 4 tracił tu
  // piętnaście punktów przy pierwszym zapisie.
  // Etap 59a: i z wszczepami, które podnoszą BC — wyjęty przeszczep splotu
  // ścina tu PW do nowego maksimum, jak BC zmieniona ręką MG.
  const hpCurrent = Math.min(data.hpCurrent, cpredSheetHpMax(data));
  // Etap 47b: Bijatyka (i Sztuki walki z Umiejętnością) z urzędu, na końcu listy.
  // Etap 79e1: przed nimi wiersze cyberbroni zgodne z ciałem (`cyberweapons.ts`).
  const armed = cpredWithBareHands({ ...data, ...cpredWithChromeWeapons(data) });
  // Etap 79h2 (G13): schowki zgodne z ciałem — wyjęta Kieszeń wysypuje zawartość.
  const stashed = cpredWithSettledStashes({
    cyberware: data.cyberware,
    weapons: armed.weapons,
    // Zasada domowa MG z 23.10.2026: kule, śrut i strzały się nie kończą, więc
    // ich pudełek nie ma w ekwipunku — te sprzed zmiany znikają przy odczycie
    // (także z kopii i półek handlarzy, bo półka to ekwipunek karty).
    gear: data.gear.filter((row) => !row.ammo || cpredAmmoPatternCounted(row.ammo.pattern)),
  });
  return {
    ...data,
    hpCurrent,
    luckCurrent: Math.min(data.luckCurrent, data.stats.luck),
    // The ceiling moves with the chrome (s. 230), so pulling a piece out raises
    // it and installing one lowers it — the current value follows either way.
    humanityCurrent: Math.max(
      HUMANITY_MIN,
      Math.min(data.humanityCurrent, humanityMaxWith(data.stats, data.cyberware)),
    ),
    ...armed,
    weapons: stashed.weapons,
    // Etap 79e2: dek „wbudowany” we wszczep, którego w ciele już nie ma, to
    // zwykły podpięty dek — zawartość gniazd zostaje (niszczy go tylko
    // wyjęcie u Medyka, `cpredDestroyBuiltInDeck`).
    cyberdeck:
      data.cyberdeck?.builtIn && !data.cyberware.some((row) => row.id === data.cyberdeck?.builtIn)
        ? (({ builtIn: _gone, ...deck }) => deck)(data.cyberdeck)
        : data.cyberdeck,
    // Ablation can never leave a piece of armor above its undamaged SP.
    // Etap 71c0: pełne OB bez trwającej łaty to „zupełna naprawa” (s. 147) —
    // ślad zużytej Prowizorki schodzi tu, przy każdym zapisie i odczycie.
    // Etap 79e2: tarcze z ręki (Wysuwana tarcza) zgodne z ciałem — `chromeshield.ts`.
    // Etap 79g1: pancerz z chromu (głowa i korpus) — `chromeplating.ts`.
    armor: cpredWithChromePlating({
      cyberware: data.cyberware,
      armor: cpredWithChromeShields(data),
    }).map((row) => cpredSettledArmorRow(row)),
    gear: stashed.gear,
    // RAW: the Death Save modifiers accumulate „dopóki nie zostaniesz
    // ustabilizowany" — a single regained HP wipes the counter.
    deathSaves: hpCurrent >= 1 ? 0 : Math.min(data.deathSaves, DEATH_SAVES_MAX),
    deathSaveHits: hpCurrent >= 1 ? 0 : Math.min(data.deathSaveHits, DEATH_SAVES_MAX),
    // Komplet PW kończy proces naturalnego leczenia — niezależnie od drogi
    // (dzień odpoczynku, leczenie w klinice, wpis ręką MG). Bez tego karta
    // zdrowej postaci dalej pokazywała panel „Rekonwalescencja".
    recovery:
      data.recovery.stabilized && hpCurrent >= cpredSheetHpMax(data)
        ? { ...data.recovery, stabilized: false }
        : data.recovery,
    // Etap 59b: trucizna schodzi z ostrza, którego już nie ma (oddane, sprzedane).
    // Etap 79e1: także z cyberbroni po wyjętym wszczepie — stąd lista po normalizacji.
    chems: data.chems.coatings.every((row) => armed.weapons.some((w) => w.id === row.weaponRowId))
      ? data.chems
      : {
          ...data.chems,
          coatings: data.chems.coatings.filter((row) =>
            armed.weapons.some((w) => w.id === row.weaponRowId),
          ),
        },
  };
}

/**
 * Applies a validated patch onto the stored data (top-level keys replace) and
 * re-clamps the dependent pools.
 */
export function mergeCharacterData(
  current: CpredCharacterData,
  patch: Partial<CpredCharacterData>,
): CpredCharacterData {
  return normalizeCharacterData({ ...current, ...patch, schemaVersion: CPRED_SCHEMA_VERSION });
}

/**
 * Parses the JSON column tolerantly: valid fields are kept, anything missing
 * or malformed falls back to defaults. Old rows (or a future schema bump)
 * never take the sheet down.
 */
/** Etap 79h2: id wiersza schowka — krótki napis; zły odpada po cichu, wiersz zostaje. */
function readStash(raw: unknown): boolean {
  return typeof raw === 'string' && raw.length > 0 && raw.length <= 64;
}

export function parseCharacterData(raw: unknown, registry: CpredRegistry): CpredCharacterData {
  const defaults = createDefaultCharacterData();
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return defaults;
    }
  }
  // Tolerant: keep whatever validated, default the rest (issues are dropped).
  const { patch } = collectCharacterDataPatch(parsed, registry);
  const merged = mergeCharacterData(defaults, patch);
  // Etap 71g1 (D2): karta zapisana przed wyborem środka nie ma pola — jej
  // punkty dostają środki z kolejności tabeli (jak do dziś), a nie pustą listę
  // z wartości domyślnych, która zabrałaby Medykowi dostęp.
  if (typeof parsed === 'object' && parsed !== null && !('pharmaPicks' in parsed)) {
    return { ...merged, pharmaPicks: cpredLegacyPharmaPicks(merged.medicine.pharma ?? 0) };
  }
  return merged;
}
