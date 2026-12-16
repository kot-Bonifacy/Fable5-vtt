/**
 * CP RED check rolls made from the character sheet (stage 08).
 *
 * Pure logic shared by the client (preview of the modifier), the server (the
 * authoritative roll) and, from stage 19, the bots: given a sheet and a roll
 * request it produces the formula plus a named breakdown of every modifier
 * that went into it.
 */

import {
  parseRollNotation,
  type RollAreaTarget,
  type RollBreakdownEntry,
  type RollFormula,
  type RollTerm,
} from '../../dice.js';
import {
  cpredArmorStatPenalty,
  cpredSkillLabel,
  cpredDeathSaveModifier,
  injuryDeathSavePenalty,
  CPRED_ARMOR_PENALTY_LABEL,
  CPRED_CARE_MODE_LABELS,
  type CpredCareMode,
  type CpredCharacterData,
  type CpredRegistry,
} from './character.js';
import type { CpredAmmoProfile } from './ammo.js';
import { effectiveCpredStats } from './cyberware.js';
import {
  cpredEffectiveStats,
  cpredSheetDeathSaveTarget,
  cpredStatModifierRows,
} from './stateffects.js';
import { cpredChromeSkillBonus, cpredSkillChipLevel, cpredSkillLevel } from './chromestats.js';
import { cpredChemSkillRows } from './drugs.js';
import { hpMax } from './derived.js';
import { cpredSheetHpMax, type CpredStatBlockCarrier } from './statblock.js';
import { cpredWoundSuspensionSource, type CpredWoundSuspensionSheet } from './woundsuspension.js';
import {
  cpredArmorRepairSkillId,
  cpredFieldRepairProblem,
  cpredRepairSkill,
  isCpredRepairTarget,
  CPRED_ARMOR_REPAIR_SKILL_ID,
  type CpredFieldRepairProblem,
  type CpredRepairTarget,
} from './repair.js';
import {
  CPRED_HIT_LOCATION_LABELS,
  type CpredAimPoint,
  type CpredHitLocation,
} from './locations.js';
import { CPRED_STAT_LABELS, isCpredStatId, type CpredStatId, type CpredStats } from './stats.js';
import {
  CPRED_HAGGLE_SKILL_ID,
  CPRED_OPERATOR_ABILITY,
  cpredCharismaEffect,
  cpredCharismaProblem,
  cpredMedicineSkillLevel,
  cpredReliabilityChance,
  cpredRoleAbilityRank,
  cpredSheetCombatAwareness,
  cpredSheetFabrication,
  cpredSheetMedicine,
  cpredSheetMoto,
  isCpredMedicineSkillId,
  CPRED_CHARISMA_ABILITY,
  CPRED_CHARISMA_AUDIENCE_LABELS,
  CPRED_CHARISMA_DV,
  CPRED_CREDIBILITY_ABILITY,
  CPRED_MEDICINE_SKILLS,
  CPRED_MOTO_SKILL_IDS,
  CPRED_PROOF_LEVELS,
  CPRED_REPAIR_SKILL_IDS,
  type CpredCharismaAudience,
  type CpredCharismaPurpose,
  type CpredProofLevel,
} from './roleability.js';
import { CPRED_FAN_NOTE_MAX, cpredFavourProblem } from './rolefans.js';
import { cpredPublicationProblem, cpredTopicPublished } from './rolerumours.js';

/**
 * „Za każdy punkt dodaj +1 do Testów Percepcji" (Wyczucie zagrożenia, s. 146).
 * The one skill a Combat Awareness point reaches outside a fight — matched by
 * id, which is the slug the importer writes and stage 13 verified against the
 * rulebook's own list.
 */
export const CPRED_PERCEPTION_SKILL_ID = 'perception';

/** Wound state, driven purely by current HP („Progi Ran", s. 186). */
export type CpredWoundState = 'healthy' | 'light' | 'serious' | 'mortal';

export const CPRED_WOUND_LABELS: Record<CpredWoundState, string> = {
  healthy: 'Bez ran',
  light: 'Lekko ranny',
  serious: 'Poważnie ranny',
  mortal: 'Śmiertelnie ranny',
};

/**
 * Wound state from a bare HP pair: full HP = unharmed, below max = lightly
 * wounded, at or below half of max = seriously wounded, below 1 = mortally
 * wounded. States replace each other — they never stack.
 *
 * Takes the numbers rather than a sheet so statist tokens (stage 05: their own
 * HP, no character) get the same thresholds as player characters.
 */
export function woundStateFromHp(hpCurrent: number, hpMaxValue: number): CpredWoundState {
  if (hpCurrent < 1) return 'mortal';
  if (hpCurrent <= Math.ceil(hpMaxValue / 2)) return 'serious';
  if (hpCurrent < hpMaxValue) return 'light';
  return 'healthy';
}

/** Wound state of a character sheet — the threshold follows from BC and SW. */
export function woundState(
  hpCurrent: number,
  stats: Pick<CpredStats, 'body' | 'will'>,
): CpredWoundState {
  return woundStateFromHp(hpCurrent, hpMax(stats));
}

/**
 * Stan ran **tej karty** (etap 38a): próg liczy się z jej maksimum PW, a to
 * może być wydrukowane. `woundState` wyżej bierze same Cechy i zostaje dla
 * kreatora — funkcjonariusz Wsparcia z PW 35 przy BC 4 policzyłby tam próg 10
 * i byłby ciężko ranny, mając na liczniku trzydzieści punktów.
 */
export function cpredSheetWoundState(
  sheet: CpredStatBlockCarrier & { hpCurrent: number },
): CpredWoundState {
  return woundStateFromHp(sheet.hpCurrent, cpredSheetHpMax(sheet));
}

/** Penalty applied to every check: −2 seriously wounded, −4 mortally wounded. */
export function woundCheckPenalty(state: CpredWoundState): number {
  switch (state) {
    case 'serious':
      return -2;
    case 'mortal':
      return -4;
    default:
      return 0;
  }
}

/**
 * Stan ran karty razem z tym, co zawiesza jego karę (12.09.2026).
 *
 * Dwie rzeczy, które każdy Test czyta naraz, więc podróżują razem: planer,
 * który dostałby sam stan, doliczyłby −2 Poważnie Rannemu pod Stymem, a planer
 * z samym „zawieszone" nie wiedziałby, czy w ogóle jest co zawieszać.
 */
export interface CpredWoundCondition {
  state: CpredWoundState;
  /** „Stym", „Edytor bólu" — albo `null`, gdy nic kary nie zawiesza. */
  suspendedBy: string | null;
}

/** Cokolwiek niesie PW, blok statysty i to, co zawiesza kary — karta albo jej widok. */
export type CpredWoundSheet = CpredStatBlockCarrier &
  CpredWoundSuspensionSheet & { hpCurrent: number };

export function cpredSheetWoundCondition(sheet: CpredWoundSheet): CpredWoundCondition {
  return { state: cpredSheetWoundState(sheet), suspendedBy: cpredWoundSuspensionSource(sheet) };
}

/**
 * Wiersze rozbicia rzutu za rany — jedyne miejsce, które je składa.
 *
 * Zawieszenie jest **własnym wierszem obok kary**, a nie brakiem kary: gracz,
 * który czyta „Poważnie ranny −2 · Stym +2", wie, że za godzinę będzie rzucał
 * o dwa gorzej — ta sama umowa, którą ma kara z pancerza i efekt na Cesze.
 * Zawieszana jest wyłącznie kara Poważnie Rannego; −4 Śmiertelnie Rannego
 * zostaje, choćby Stym był na karcie.
 */
export function cpredWoundPenaltyRows(condition: CpredWoundCondition): RollBreakdownEntry[] {
  const penalty = woundCheckPenalty(condition.state);
  if (penalty === 0) return [];
  const rows: RollBreakdownEntry[] = [
    { label: CPRED_WOUND_LABELS[condition.state], value: penalty, kind: 'wound' },
  ];
  if (condition.state === 'serious' && condition.suspendedBy !== null) {
    rows.push({ label: condition.suspendedBy, value: -penalty, kind: 'situational' });
  }
  return rows;
}

/**
 * Kara za rany tej karty jedną liczbą — dla miejsc, które planują rzut ręką
 * (podgląd kubka Ustabilizowania, targowanie) albo tylko ją drukują.
 */
export function cpredSheetWoundCheckPenalty(sheet: CpredWoundSheet): number {
  return cpredWoundPenaltyRows(cpredSheetWoundCondition(sheet)).reduce(
    (sum, row) => sum + row.value,
    0,
  );
}

/** Rachunek rzutu z własnym zdarzeniem: suma na kubek i wiersze na kartę. */
export interface CpredOwnCheck {
  bonus: number;
  rows: RollBreakdownEntry[];
}

const ownCheck = (rows: RollBreakdownEntry[]): CpredOwnCheck => ({
  bonus: rows.reduce((sum, row) => sum + row.value, 0),
  rows,
});

/**
 * Targowanie się (s. 159): CHA + Handel + Znajomości + kary za rany. CHA jest
 * efektywna (etap 23a), a kto nie jest Fixerem, rzuca bez wiersza Znajomości (FAQ).
 * Jeden rachunek dla serwera i etykiety kubka.
 */
export function cpredHaggleCheck(data: CpredCharacterData, registry: CpredRegistry): CpredOwnCheck {
  const rank = cpredRoleAbilityRank(data, registry, CPRED_OPERATOR_ABILITY);
  const trading = cpredSkillLevel(data, CPRED_HAGGLE_SKILL_ID);
  return ownCheck([
    { label: 'CHA', value: cpredEffectiveStats(data).cool, kind: 'stat' },
    { label: trading > 0 ? 'Handel' : 'Handel (nietrenowany)', value: trading, kind: 'skill' },
    ...(rank !== null
      ? [{ label: `${CPRED_OPERATOR_ABILITY} ${rank}`, value: rank, kind: 'skill' as const }]
      : []),
    ...cpredWoundPenaltyRows(cpredSheetWoundCondition(data)),
  ]);
}

/**
 * Partia farmaceutyków (s. 150): TECHNIKA + Technologia Medyczna. Kar za rany
 * tu nie ma świadomie — partię robi się przez godzinę w pracowni, a nie
 * w ramach Akcji. TECHNIKA **jak teraz** (etap 39), jak w każdym innym Teście.
 */
export function cpredPharmaCraftCheck(
  data: CpredCharacterData,
  registry: CpredRegistry,
): CpredOwnCheck {
  return ownCheck([
    { label: 'TECHNIKA', value: cpredEffectiveStats(data).tech, kind: 'stat' },
    {
      label: 'Technologia Medyczna',
      value: cpredSheetMedicine(data, registry).medtechSkill,
      kind: 'skill',
    },
  ]);
}

/** MOVE penalty of the wound state (−6 when mortally wounded). */
export function woundMovePenalty(state: CpredWoundState): number {
  return state === 'mortal' ? -6 : 0;
}

/** MOVE after wound penalties — never drops below 1 (RAW minimum). */
export function effectiveMove(stats: Pick<CpredStats, 'move'>, state: CpredWoundState): number {
  return Math.max(1, stats.move + woundMovePenalty(state));
}

/** Bounds of the ad-hoc situational modifier offered by the roll dialog. */
export const CPRED_SITUATIONAL_MODIFIER_LIMIT = 20;

/**
 * What can be rolled from a sheet: a Skill or Stat Check (stage 08), a weapon's
 * damage or a Death Save (stage 15), or Stabilizing somebody (stage 14b).
 * Only Checks obey the exploding-10 rule — and Stabilizing is one.
 */
export type CpredRollKind =
  | 'skill'
  | 'stat'
  | 'damage'
  | 'deathSave'
  | 'stabilize'
  | 'treatInjury'
  /** Test Efektu Charyzmy — ranga + 1k10 przeciw PT 8/10/12 (stage 30d). */
  | 'charisma'
  /** Test Rzetelności — sama 1k10 pod szansę „N na 10" (stage 30d). */
  | 'reliability'
  /** Potajemny Test Pogłosek MG — Wiarygodność + 1k10 (stage 30d). */
  | 'rumour'
  /** Prowizorka Technika — Test naprawy z poziomem Naprawy (etap 71c0, s. 147). */
  | 'fieldRepair'
  /** Zwykła naprawa pancerza albo auta — Test z PT i czasem (etap 71c2, s. 140, s. 147). */
  | 'repair'
  /** Technik montuje ulepszenie auta z progu Moto 1 (etap 71c2, s. 148). */
  | 'vehicleUpgrade'
  /** Technik ulepsza przedmiot z karty drużyny — Praca Twórcy (etap 71d2, s. 148). */
  | 'itemUpgrade'
  /** Technik wytwarza przedmiot z wpisu Kompendium — Praca Twórcy (etap 71d2, s. 148). */
  | 'fabricate';

/** Rodzaje rzutu, które są pracą Technika z czasem i surowcami (71c2, 71d2). */
export const CPRED_WORK_ROLL_KINDS = [
  'repair',
  'vehicleUpgrade',
  'itemUpgrade',
  'fabricate',
] as const;
export type CpredWorkRollKind = (typeof CPRED_WORK_ROLL_KINDS)[number];

export function isCpredWorkRollKind(kind: unknown): kind is CpredWorkRollKind {
  return (CPRED_WORK_ROLL_KINDS as readonly unknown[]).includes(kind);
}

/** Skills the rules name for Stabilizing (s. 222). Either one may be rolled. */
export const CPRED_FIRST_AID_SKILL_ID = 'first-aid';
export const CPRED_PARAMEDIC_SKILL_ID = 'paramedic';

/**
 * „PT ustabilizowania celu (w tym siebie) zależy od aktualnego progu ran"
 * (s. 222). An unhurt target has nothing to stabilize, so it shares the easiest
 * rung rather than getting a rule of its own.
 */
export const CPRED_STABILIZE_DV: Record<CpredWoundState, number> = {
  healthy: 10,
  light: 10,
  serious: 13,
  mortal: 15,
};

/**
 * „POZIOMY TRUDNOŚCI (PT)" (s. 130) — siedem szczebli, którymi podręcznik każe
 * MG wyceniać czynność, gdy trudność wynika z sytuacji, a nie z przeciwnika.
 *
 * Tabela, nie obliczenie: MG wybiera szczebel albo wpisuje własną liczbę,
 * a drabinka istnieje po to, żeby „to jest trudne" i „to jest bohaterskie"
 * znaczyły przy tym stole to samo w piątek i w sobotę. `CPRED_EVERYDAY_DV`
 * w `attacks.ts` to ten sam szczebel „Codzienny" — cios w statystę bez karty
 * jest czynnością codzienną i bierze 13 z tego samego wiersza.
 */
export interface CpredDifficultyRung {
  id: string;
  /** „Profesjonalny" — nazwa szczebla, tak jak stoi w tabeli. */
  label: string;
  dv: number;
  /** Zdanie z podręcznika, skrócone do podpowiedzi przy wyborze. */
  note: string;
}

export const CPRED_DIFFICULTY_LADDER: readonly CpredDifficultyRung[] = [
  { id: 'easy', label: 'Łatwy', dv: 9, note: 'Wykona to każdy dorosły; trudne dla dziecka.' },
  {
    id: 'everyday',
    label: 'Codzienny',
    dv: 13,
    note: 'Wykona to większość ludzi bez specjalnego przeszkolenia.',
  },
  {
    id: 'difficult',
    label: 'Trudny',
    dv: 15,
    note: 'Trudne bez wyszkolenia albo naturalnych predyspozycji.',
  },
  {
    id: 'professional',
    label: 'Profesjonalny',
    dv: 17,
    note: 'Wymaga wyszkolenia — poziom zawodowca w danej dziedzinie.',
  },
  {
    id: 'heroic',
    label: 'Heroiczny',
    dv: 21,
    note: 'Niezwykle trudny wyczyn, pułap najlepszych z najlepszych.',
  },
  {
    id: 'incredible',
    label: 'Niewiarygodny',
    dv: 24,
    note: 'Nadzwyczajne osiągnięcie — materiał olimpijski.',
  },
  {
    id: 'legendary',
    label: 'Legendarny',
    dv: 29,
    note: 'Czyn, o którym będzie się mówić latami.',
  },
] as const;

/** Szczebel drabinki o tym PT — `null`, gdy MG wpisał liczbę spoza tabeli. */
export function cpredDifficultyRungAt(dv: number): CpredDifficultyRung | null {
  return CPRED_DIFFICULTY_LADDER.find((rung) => rung.dv === dv) ?? null;
}

/**
 * Werdykt Testu na wezwanie MG (etap 32).
 *
 * Jedna funkcja na obie drogi z s. 130, bo obie kończą się tą samą
 * nierównością: „wynik […] musi być **wyższy** od PT", a w rzucie
 * przeciwstawnym „w przypadku remisu Broniący zawsze wygrywa". Remis nie zdaje
 * — `>=` w tym miejscu jest błędem, nie wariantem (decyzja MG z 30.08,
 * `decyzje-i-uproszczenia.md`).
 */
export function cpredCheckOutcome(
  total: number,
  against: { dv?: number; opponentTotal?: number; opponentBonus?: number },
): { success: boolean; label: string; detail: string } {
  if (against.opponentTotal !== undefined) {
    const success = total > against.opponentTotal;
    return {
      success,
      label: success ? 'Zdane' : 'Niezdane',
      detail: `${total} vs ${against.opponentTotal} (druga strona: ${
        against.opponentBonus ?? 0
      } + 1k10)`,
    };
  }
  const dv = against.dv ?? 0;
  const success = total > dv;
  const rung = cpredDifficultyRungAt(dv);
  return {
    success,
    label: success ? 'Zdane' : 'Niezdane',
    detail: `${total} ${success ? '>' : '≤'} PT ${dv}${rung ? ` (${rung.label})` : ''}`,
  };
}

/** What the client asks the server to roll from a sheet. */
export interface CpredRollRequest {
  kind: CpredRollKind;
  /** Required for `kind: 'skill'` — an id from the skill registry. */
  skillId?: string;
  /** Required for `kind: 'stat'` — one of the ten CP RED stats. */
  statId?: CpredStatId;
  /** Required for `kind: 'damage'` — id of the weapon row on the sheet. */
  weaponRowId?: string;
  /** `kind: 'damage'`: where the shot is aimed. Defaults to the body (RAW). */
  location?: CpredHitLocation;
  /** Ad-hoc situational modifier (GM's call), −20…+20. */
  modifier?: number;
  /** Luck points spent from the pool; each adds +1 (declared before the roll). */
  luckSpent?: number;
  /**
   * Chat message id of the attack this damage follows (stage 16). The client
   * sends only the id; the server reads the notation, the multiplier and the
   * target off the stored attack and rewrites the three fields below, so a
   * client can neither pick its own burst multiplier nor its own target.
   */
  attackMessageId?: number;
  /** Server-filled: damage notation overriding the weapon row (burst = 2k6). */
  damageNotation?: string;
  /** Server-filled: autofire multiplier applied to the rolled total. */
  damageMultiplier?: number;
  /** Server-filled: token the damage is aimed at. */
  targetTokenId?: string;
  /** Server-filled: cover the damage is aimed at instead (stage 16c). */
  targetCoverId?: number;
  /** Server-filled: auto (i szyba burty) zamiast figury (etap 65d1). */
  targetVehicleId?: string;
  targetWindow?: string;
  /**
   * Server-filled: everyone an area attack reached (stage 16d), so one roll can
   * be applied to all of them. Read off the stored attack like everything else
   * here — a client naming its own victims would be a client rolling damage on
   * whoever it liked.
   */
  areaTargets?: RollAreaTarget[];
  /**
   * Server-filled: the round that was fired (stage 16g), read off the stored
   * attack. It decides how much armour wears down, whether a Critical Injury is
   * drawn at all and whether the target catches fire — all of which a client
   * naming its own ammunition would be deciding for the GM.
   */
  ammo?: CpredAmmoProfile;
  /**
   * Server-filled: the Aimed Shot this damage follows (s. 170), read off the
   * stored attack for the same reason `ammo` is. `location` already carries the
   * head; this says whether the aim was at a leg or at a held item, neither of
   * which changes the armour but both of which cost the target something once
   * the damage lands.
   */
  aimedAt?: CpredAimPoint;
  /**
   * Server-filled: this damage came from a blade or a martial art, so only half
   * the defender's armour counts (s. 176, 178). Read off the stored attack for
   * exactly the reason `ammo` is — a client claiming its own armour penetration
   * would be a client deciding how much its target's vest is worth.
   */
  halvesArmor?: boolean;
  /** Server-filled: the bite went past the armour (Kły psa), read like `halvesArmor`. */
  ignoresArmor?: boolean;
  /**
   * Server-filled: damage „Wykrycie słabości" adds before armour (stage 30a),
   * read off the stored attack the same way `halvesArmor` is. The server has
   * already decided this was the Round's first successful Attack; by the time
   * the number gets here it is simply owed.
   */
  weakSpot?: number;
  /**
   * Server-filled: SP of the barriers the shot passed on its way to the target it
   * named (stage 42b), read off the stored attack like `halvesArmor`.
   */
  barrierSp?: number;
  /**
   * Server-filled: where that line started (stage 42b), read off the stored
   * attack — so „Zastosuj" pointed at somebody the attack never named can measure
   * the barriers on the line to *them* instead.
   */
  barrierFrom?: CpredBarrierOrigin;
  /**
   * Required for `kind: 'stabilize'` — the token being stabilized, which RAW
   * allows to be your own. Unlike the damage fields above this one *is* the
   * client's choice; the server only checks it may be reached and seen.
   */
  stabilizeTokenId?: string;
  /**
   * `kind: 'fieldRepair'` (etap 71c0) — wiersz pancerza **tej karty**, który
   * Technik łata. Wybór klienta; czy wolno, mówi `cpredFieldRepairProblem`.
   */
  fieldRepairArmorRowId?: string;
  /**
   * Server-filled: PT „typowej naprawy takiej rzeczy” (s. 147) z pasma ceny
   * wpisu Kompendium (s. 140). Klient go nie zna — podgląd kubka pokazuje
   * tylko, co Technik wnosi, jak przy Ustabilizowaniu.
   */
  fieldRepairDv?: number;
  /**
   * `kind: 'repair'` i `'vehicleUpgrade'` (etap 71c2) — co jest naprawiane albo
   * ulepszane: wiersz pancerza karty drużyny albo pojazd. Wybór klienta; prawo
   * do celu sprawdza serwer (`resolveWorkRequest`).
   */
  repairTarget?: CpredRepairTarget;
  /**
   * Umiejętność, którą naprawia się cel (Podstawowe naprawy, Naprawa pojazdów
   * wg rodzaju). Klient podaje ją do podglądu kubka; serwer i tak wpisuje
   * własną, wyliczoną z celu.
   */
  repairSkillId?: string;
  /** `kind: 'vehicleUpgrade'` — które ulepszenie z s. 163–165 Technik montuje. */
  vehicleUpgradeId?: string;
  /** `kind: 'itemUpgrade'` (etap 71d2) — który z dziesięciu sposobów Ulepszania (s. 148). */
  itemUpgradeId?: string;
  /** Przy `itemUpgradeId: 'exoticAmmo'` — wybrany rodzaj amunicji niestandardowej (s. 148). */
  itemUpgradeAmmoId?: string;
  /**
   * Server-filled (etap 71c2): PT i czas pracy z celu (pasmo ceny, stopień
   * uszkodzeń, s. 148 dla ulepszenia), nazwa celu na karcie i — przy
   * ulepszeniu — cena surowców. Wycinane z żądania klienta.
   */
  work?: CpredWorkTerms;
  /**
   * Etap 41 — figura, którą ten Test ma **obejrzeć**, jeśli zostanie zdany.
   *
   * Nie jest to nowy rodzaj rzutu i nie ma być: oględziny to zwykły Test
   * Percepcji, a to pole mówi jedynie, **co jego zdanie odsłania**. Dlatego nie
   * ma tu ani progu, ani nazwy celu — próg ustala MG przy zgodzie na prośbę
   * (etap 40), a nazwę serwer czyta z żetonu w chwili odsłonięcia.
   *
   * Wybór klienta, jak `stabilizeTokenId`, i sprawdzany tak samo: serwer pyta,
   * czy tę figurę w ogóle widać, zanim cokolwiek pokaże.
   */
  sightingTokenId?: string;
  /**
   * Etap 46b — pojemnik, którego zamek ten Test otwiera. Wpisuje je wyłącznie
   * serwer, wystawiając wezwanie w `container:open`; rzut czyta je z zapisanego
   * wezwania, nigdy z żądania klienta. Zdany otwiera zamek, niezdany zapisuje
   * postać na liście prób (jedna próba na postać, decyzja MG z 09.10).
   */
  containerTokenId?: string;
  /**
   * Etap 58a — ukryta strefa i figura, która przy niej przystanęła, w wezwaniach
   * do Percepcji z 22–23.10. Od 24.10 Percepcję w drodze rzuca serwer w ukryciu
   * i nikt tych pól nie wpisuje; zostają dla starych kart w historii czatu,
   * z których `redactChatMessage` dalej je graczowi zdejmuje.
   */
  hiddenZoneId?: number;
  noticeTokenId?: string;
  /**
   * Etap 58d — ukryta figura w takim samym starym wezwaniu (wtedy
   * `noticeTokenId` to figura, która przy niej przystanęła).
   */
  hiddenTokenId?: string;
  /**
   * Etap 58b — strefa, którą ten Test Elektroniki i zabezpieczeń rozbraja,
   * i figura rozbrajającego (w nią bije system przy porażce o 5+). Wpisuje je
   * wyłącznie serwer w `zone:disarm`; rzut czyta je z zapisanego wezwania.
   */
  disarmZoneId?: number;
  disarmTokenId?: string;
  /**
   * Etap 58c — otwór (drzwi, okno, brama), którego zamek ten Test otwiera.
   * Wpisuje je wyłącznie serwer w `opening:pick`; rzut czyta je z zapisanego
   * wezwania, nigdy z żądania klienta — jak `containerTokenId` pojemnika.
   */
  lockWallId?: number;
  /**
   * Etap 61 — figura gracza, która tym Testem Skradania wchodzi w tryb
   * skradania. Wpisuje je wyłącznie serwer w `sneak:request`, a rzut czyta je
   * z zapisanego wezwania — zgoda MG na zwykłą prośbę o Test Skradania niczego
   * nie ukrywa.
   */
  sneakTokenId?: string;
  /**
   * Etap 72c — Wyścig rundy pościgu, na który ten Test odpowiada: scena, runda
   * i auto. Wpisuje je wyłącznie serwer przy wezwaniu na kubek kierowcy
   * (`startChaseRace`); rzut czyta je z zapisanego wezwania, nigdy z żądania.
   */
  chaseRace?: { sceneId: string; round: number; vehicleId: string };
  /**
   * Etap 80 — ciało i wszczep, które ten Test WOLA + Koncentracja wycina
   * w terenie. Wpisuje je wyłącznie serwer w `chrome:cut`; rzut czyta je
   * z zapisanego wezwania, nigdy z żądania klienta.
   */
  fieldCut?: { tokenId: string; rowId: string; name: string };
  /**
   * Rozkaz dla psa w walce (etap 83d) — wyłącznie z zapisanego wezwania, które
   * wystawia serwer; wynik Testu właściciela mówi, czy pies posłucha.
   */
  animalOrder?: { characterId: string; command: string; targetId?: string };
  /** Server-filled: DV read off the target's wound threshold (10/13/15). */
  stabilizeDv?: number;
  /** Server-filled: whose name the card names. */
  stabilizeTargetName?: string;
  /**
   * `kind: 'treatInjury'` (stage 30b) — who is being treated and for what. The
   * two ids are the client's choice, like `stabilizeTokenId`; everything the
   * roll is judged against is read off the *target's* wound by the server.
   */
  treatTokenId?: string;
  treatInjuryId?: string;
  /**
   * Which of the two sentences is being rolled (stage 15, quick fix). Absent
   * means „Leczenie", which is what the whole path meant before Łatanie had a
   * button — an older client keeps working and keeps removing wounds.
   */
  treatMode?: CpredCareMode;
  /** Which branch of the printed sentence is being rolled („Chirurgia PT 13"). */
  treatSkillId?: string;
  /** Server-filled: DV of that branch, read off the wound the target carries. */
  treatDv?: number;
  /**
   * Server-filled: does a success here take the wound off for good? Always for
   * „Leczenie"; for „Łatanie" only on the rows that print „Łatanie trwale usuwa
   * Efekt tej Rany" (`cpredCarePermanent`). Read off the wound like the DV, so
   * a client cannot promise itself a permanent cure from a one-minute patch.
   */
  treatPermanent?: boolean;
  /** Server-filled: what the card names — the wound, and whose it is. */
  treatInjuryName?: string;
  treatTargetName?: string;
  /**
   * `kind: 'charisma'` (stage 30d) — how big the audience is and what the
   * Rocker wants from it. Both are the player's choice; what the table decides
   * is whether the rank allows the request at all, and that is read off the
   * sheet on both sides (`cpredCharismaProblem`).
   */
  charismaAudience?: CpredCharismaAudience;
  charismaPurpose?: CpredCharismaPurpose;
  /** Etap 71f (G27): grupa fanów z karty, do której pada prośba (`favour`). */
  charismaFanGroupId?: string;
  /** Etap 71f: kogo zdobywa (`fans`) albo o co prosi (`favour`) — do wiersza na karcie. */
  charismaNote?: string;
  /**
   * `kind: 'reliability'` (stage 30d) — how well the published material is
   * evidenced. „Ostateczne PT ustala MG", and so does this: nothing on the
   * sheet can tell whether a story carries four irrefutable proofs.
   */
  reliabilityProof?: CpredProofLevel;
  /** Etap 71f (G30): temat materiału — trafia do rejestru publikacji. */
  reliabilityTopic?: string;
  /** Etap 71f (G30): powtórka tematu „z nowymi informacjami” (s. 152). */
  reliabilityNewInfo?: boolean;
}

/** Highest damage multiplier any weapon can reach — guards the stored value. */
export const CPRED_DAMAGE_MULTIPLIER_MAX = 10;

export type CpredRollProblem =
  | 'BAD_REQUEST'
  | 'UNKNOWN_SKILL'
  | 'UNKNOWN_STAT'
  | 'BAD_MODIFIER'
  | 'NOT_ENOUGH_LUCK'
  | 'UNKNOWN_WEAPON'
  | 'BAD_DAMAGE'
  /** Chirurgia asked for by somebody who has no points in the Specialty. */
  | 'NO_SURGERY'
  /** A Role's own roll asked for by a sheet whose Role is a different one. */
  | 'NO_ABILITY'
  /** „To żart, prawda? Jeszcze nie masz dużych grup fanów" (s. 144). */
  | 'NO_CROWD'
  /** Prośba bez grupy fanów tej wielkości na karcie (etap 71f). */
  | 'NO_FAN_GROUP'
  /** Publikacja bez tematu albo powtórka bez nowych informacji (etap 71f). */
  | 'NO_TOPIC'
  | 'ALREADY_PUBLISHED'
  /** Prowizorka, której ta sztuka pancerza teraz nie przyjmie (etap 71c0). */
  | CpredFieldRepairProblem
  /** Montaż ulepszenia auta bez punktu w Ulepszaniu (etap 71c2). */
  | 'NO_UPGRADE_SPECIALTY'
  /** Wytwarzanie bez punktu w tej Specjalizacji (etap 71d2). */
  | 'NO_FABRICATE_SPECIALTY';

/**
 * Where the line through a barrier starts (stage 42b), for measuring it again.
 *
 * A shot and a cone start at the shooter, and the shooter is named by **token**:
 * decision of the GM (13.09.2026) — when „Zastosuj" is moved onto somebody the
 * attack never named, the line is drawn from where the shooter stands *now*. A
 * blast starts at the crater, which does not move, so it is a point on the scene
 * the attack went off on.
 */
export type CpredBarrierOrigin = { tokenId: string } | { sceneId: string; x: number; y: number };

/** Damage metadata the chat card needs to offer „Zastosuj na celu". */
export interface CpredDamagePlan {
  location: CpredHitLocation;
  /** Weapon the damage came from, for the card's title. */
  weaponName: string;
  /** Damage armor cannot stop (injury effects, falls, Kły psa). */
  ignoreArmor?: boolean;
  /** Autofire's factor on the rolled total; absent means ×1 (stage 16). */
  multiplier?: number;
  /**
   * Premia doliczana po mnożniku serii (etap 71c0, #83): Wykrycie słabości
   * „po pomnożeniu kości, przed pancerzem” (FAQ). Tylko przy `multiplier`.
   */
  afterMultiplier?: number;
  /** Token the damage is aimed at, preselected by „Zastosuj" (stage 16). */
  targetTokenId?: string;
  /** Cover the damage is aimed at instead (stage 16c) — a car, not a person. */
  targetCoverId?: number;
  /** Auto na scenie pościgu (i szyba burty) zamiast figury (etap 65d1). */
  targetVehicleId?: string;
  targetWindow?: string;
  /** Attack card the damage is rolled for (#56) — copied from the request. */
  attackMessageId?: number;
  /** Everyone an area attack reached (stage 16d) — each applied separately. */
  areaTargets?: RollAreaTarget[];
  /** The round that was fired (stage 16g) — „Zastosuj" reads its effects. */
  ammo?: CpredAmmoProfile;
  /**
   * The Aimed Shot this damage follows (s. 170). Only a leg and a held item
   * ever land here — the head is already `location: 'head'` — and both are
   * consequences „Zastosuj" applies, not arithmetic this plan does.
   */
  aimedAt?: CpredAimPoint;
  /** Half the armour stops this one (s. 176) — a blade or a martial art. */
  halvesArmor?: boolean;
  /** SP of the barriers on the line to the named target (stage 42b). */
  barrierSp?: number;
  /** Where that line starts, for a target the attack never named (stage 42b). */
  barrierFrom?: CpredBarrierOrigin;
}

/** What „Leczenie" needs to judge itself and explain the verdict (stage 30b). */
export interface CpredTreatInjuryPlan {
  /** Beat this to take the wound off (RAW: strictly higher, as everywhere). */
  dv: number;
  /**
   * „Łatanie niweluje efekt rany do końca dnia … Leczenie trwale usuwa efekt
   * rany" (s. 223) — one roll, two things a success does.
   */
  mode: CpredCareMode;
  /** Whether a success removes the wound (`true`) or only silences it. */
  permanent: boolean;
  targetName: string;
  /** Token whose sheet loses the wound on a success. */
  targetTokenId: string;
  /** Compendium id of the wound being treated. */
  injuryId: string;
  injuryName: string;
  /** Which branch of the printed sentence was rolled. */
  skillName: string;
}

/** What a Test Efektu Charyzmy is judged against (stage 30d). */
export interface CpredCharismaPlan {
  /** PT 8 / 10 / 12, by the size of the audience — never by the rank. */
  dv: number;
  audience: CpredCharismaAudience;
  purpose: CpredCharismaPurpose;
  /**
   * What the tier lets the Rocker ask of an audience this size, for the card's
   * detail line. Empty when the purpose is making new fans — the table has no
   * say there.
   */
  effect: string;
  /** Etap 71f: grupa, do której pada prośba, i jej nazwa do karty rzutu. */
  fanGroupId?: string;
  fanGroupName?: string;
  /** Etap 71f: kogo zdobywa albo o co prosi. */
  note?: string;
}

/**
 * A Test Rzetelności (stage 30d): one d10 against a chance out of ten, so the
 * number to beat travels rather than being derived from the die.
 */
export interface CpredReliabilityPlan {
  /** „Szansa N na 10, że odbiorcy uwierzą" — rank plus the proofs bonus. */
  chance: number;
  proof: CpredProofLevel;
  /** The tier's own chance, before the proofs — the card shows the arithmetic. */
  base: number;
  /** Etap 71f (G30): temat do rejestru; `again` — powtórka z nowymi informacjami. */
  topic: string;
  again: boolean;
}

/** The GM's secret Pogłoski roll (stage 30d) — a rank against four thresholds. */
export interface CpredRumourPlan {
  rank: number;
}

/** Co Prowizorka (etap 71c0) wie o sobie, zanim padną kości. */
export interface CpredFieldRepairPlan {
  /** PT do przebicia; `null` w podglądzie klienta, zanim serwer go wpisze. */
  dv: number | null;
  armorRowId: string;
  armorName: string;
  /** Poziom Naprawy — czas łaty to 10 minut na poziom. */
  repairLevel: number;
}

/** Co serwer wpisuje do żądania zwykłej naprawy i montażu (etap 71c2). */
export interface CpredWorkTerms {
  dv: number;
  /** Czas udanej pracy w minutach zegara świata. */
  minutes: number;
  /** „Lekka kurtka kuloodporna (Śrubka)”, „Osa”. */
  targetName: string;
  /** Surowce w ed (ulepszenie, Wytwarzanie) — płatne przy sukcesie (s. 148). */
  cost?: number;
}

/**
 * Co praca Technika wie o sobie przed kośćmi: zwykła naprawa i montaż w aucie
 * (etap 71c2), Ulepszanie przedmiotu i Wytwarzanie (etap 71d2).
 */
export interface CpredWorkPlan {
  task: CpredWorkRollKind;
  target: CpredRepairTarget;
  /** `null` w podglądzie klienta, zanim serwer wpisze warunki pracy. */
  terms: CpredWorkTerms | null;
  vehicleUpgradeId?: string;
  itemUpgradeId?: string;
  itemUpgradeAmmoId?: string;
}

/** What „Ustabilizowanie" needs to judge itself and explain the verdict. */
export interface CpredStabilizePlan {
  /** Beat this to stabilize (RAW: the roll has to be strictly higher). */
  dv: number;
  targetName: string;
  /** Token whose sheet the success is applied to. */
  targetTokenId: string;
  /** Which of the two medical skills was rolled. */
  skillName: string;
}

/**
 * Death Save inputs read off the sheet: roll 1d10 under BODY, with +1 per save
 * already taken, +1 per hit taken while Mortally Wounded and +1 per injury that
 * raises the base difficulty. The modifier
 * deliberately stays out of the formula — the die stands alone on the chat card
 * and the verdict explains the arithmetic.
 */
export interface CpredDeathSavePlan {
  /** Roll under this to survive (BODY). */
  target: number;
  /** Added to the die before the comparison. */
  modifier: number;
  savesTaken: number;
  /** Hits taken while Mortally Wounded (s. 187) — reset with `savesTaken`. */
  hitPenalty: number;
  injuryPenalty: number;
}

/** Everything needed to execute and explain one sheet roll. */
export interface CpredRollPlan {
  /** Chat-card title, e.g. `Percepcja (INT)`. */
  title: string;
  /** `1d10 + <total>` — the flat term is omitted when the total is zero. */
  formula: RollFormula;
  breakdown: RollBreakdownEntry[];
  /** Sum of every breakdown entry — the formula's flat modifier. */
  modifierTotal: number;
  woundState: CpredWoundState;
  /** Luck actually spent (0 when the request omitted it). */
  luckSpent: number;
  /** Whether the exploding-10 Check rule applies (Checks only). */
  checkRule: boolean;
  /** Present for `kind: 'damage'`. */
  damage?: CpredDamagePlan;
  /** Present for `kind: 'deathSave'`. */
  deathSave?: CpredDeathSavePlan;
  /** Present for `kind: 'stabilize'`. */
  stabilize?: CpredStabilizePlan;
  /** Present for `kind: 'treatInjury'`. */
  treatInjury?: CpredTreatInjuryPlan;
  /** Present for `kind: 'charisma'` (stage 30d). */
  charisma?: CpredCharismaPlan;
  /** Present for `kind: 'reliability'` (stage 30d). */
  reliability?: CpredReliabilityPlan;
  /** Present for `kind: 'rumour'` (stage 30d). */
  rumour?: CpredRumourPlan;
  /** Present for `kind: 'fieldRepair'` (etap 71c0). */
  fieldRepair?: CpredFieldRepairPlan;
  /** Present for the work kinds — `CPRED_WORK_ROLL_KINDS` (etap 71c2, 71d2). */
  work?: CpredWorkPlan;
}

/**
 * Modifiers that come from the *world* rather than the sheet or the request —
 * being Held is −2 to every Action (stage 14d), and stage 14e adds the Critical
 * Injuries that bite in combat.
 *
 * A separate argument on purpose: these are filled in by the server from state
 * a client cannot see or forge, so they must not travel inside the request.
 */
export interface CpredRollContext {
  modifiers?: readonly RollBreakdownEntry[];
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

/**
 * Whether Luck may ride on this kind of roll. „Punkty te dodajesz do wyniku
 * Testu" (s. 74) — so not damage and not a Death Save, which are not Tests,
 * and not a Test Rzetelności either: „W Testach Rzetelności nie można
 * wykorzystywać Szczęścia" (s. 152). The planner refuses the rest, and the cup
 * asks this before it offers its Luck counter.
 */
export function cpredRollTakesLuck(kind: CpredRollKind): boolean {
  return kind !== 'damage' && kind !== 'deathSave' && kind !== 'reliability';
}

/**
 * Validates a roll request against the sheet and builds its plan. Rejects
 * unknown skills/stats/weapons, out-of-range modifiers and spending more Luck
 * than the character has left — the server calls this before touching the dice.
 */
export function planCpredRoll(
  data: CpredCharacterData,
  registry: CpredRegistry,
  request: CpredRollRequest,
  context: CpredRollContext = {},
): { ok: true; plan: CpredRollPlan } | { ok: false; error: CpredRollProblem } {
  if (typeof request !== 'object' || request === null) return { ok: false, error: 'BAD_REQUEST' };

  const modifier = request.modifier ?? 0;
  if (!isInteger(modifier) || Math.abs(modifier) > CPRED_SITUATIONAL_MODIFIER_LIMIT) {
    return { ok: false, error: 'BAD_MODIFIER' };
  }
  const luckSpent = request.luckSpent ?? 0;
  if (!isInteger(luckSpent) || luckSpent < 0) return { ok: false, error: 'BAD_REQUEST' };
  if (luckSpent > data.luckCurrent) return { ok: false, error: 'NOT_ENOUGH_LUCK' };
  if (luckSpent > 0 && !cpredRollTakesLuck(request.kind))
    return { ok: false, error: 'BAD_REQUEST' };

  // Stan ran **tej karty** (etap 38a) — do 12.09.2026 liczony tu z BC i SW, więc
  // statysta z wydrukowanymi PW dostawał w Teście inną karę niż w ataku.
  const wound = cpredSheetWoundCondition(data);
  const state = wound.state;

  // Damage and Death Saves are not Checks: no stat, no skill, no wound penalty
  // and no exploding 10. They share only the validation above.
  if (request.kind === 'damage') {
    return planDamageRoll(data, request, modifier, state);
  }
  if (request.kind === 'deathSave') {
    return planDeathSaveRoll(data, state);
  }
  if (request.kind === 'stabilize') {
    return planStabilizeRoll(data, registry, request, modifier, luckSpent, wound, context);
  }
  if (request.kind === 'treatInjury') {
    return planTreatInjuryRoll(data, registry, request, modifier, luckSpent, wound, context);
  }
  // Stage 30d. Three rolls a Role owns outright: two of them are Checks (rank
  // instead of a stat+skill pair, everything else the same), and the third is
  // not a Check at all — the audience either believes or does not.
  if (request.kind === 'charisma') {
    return planCharismaRoll(data, registry, request, modifier, luckSpent, wound, context);
  }
  if (request.kind === 'rumour') {
    return planRumourRoll(data, registry, modifier, luckSpent, wound, context);
  }
  if (request.kind === 'reliability') {
    return planReliabilityRoll(data, registry, request);
  }
  if (request.kind === 'fieldRepair') {
    return planFieldRepairRoll(data, registry, request, modifier, luckSpent, wound, context);
  }
  if (isCpredWorkRollKind(request.kind)) {
    return planWorkRoll(data, registry, request, modifier, luckSpent, wound, context);
  }

  const breakdown: RollBreakdownEntry[] = [];
  let title: string;
  let statId: CpredStatId;

  if (request.kind === 'skill') {
    const skill = registry.skills.find((entry) => entry.id === request.skillId);
    if (!skill) return { ok: false, error: 'UNKNOWN_SKILL' };
    statId = skill.stat;
    // „Nauka (Fizyka) (INT)" — the specialised skills say what they were bought
    // in, or nothing extra while nobody has named a field (stage 25a debt).
    title = `${cpredSkillLabel(skill, data)} (${CPRED_STAT_LABELS[statId].abbr})`;
    breakdown.push(...skillBreakdown(data, skill));
    // „Dodaj poziom tej Specjalizacji do Testów Podstawowych napraw,
    // Cyberinżynierii, Elektroniki i zabezpieczeń, Naprawy broni albo Naprawy
    // pojazdów" (s. 147). Read straight off the sheet, like Precyzyjny atak in
    // 30a, so the client's preview and the server's verdict cannot disagree.
    if (CPRED_REPAIR_SKILL_IDS.includes(skill.id)) {
      const repair = cpredSheetFabrication(data, registry).repair;
      if (repair > 0) {
        breakdown.push({ label: `Naprawa ${repair}`, value: repair, kind: 'situational' });
      }
    }
    // „Nomada dodaje poziom Moto do każdego wykonywanego Testu Prowadzenia
    // pojazdów lądowych, Żeglowania, Pilotowania […] i Naprawy" (s. 161) —
    // read off the sheet like Naprawa above, six skills and no context.
    if (CPRED_MOTO_SKILL_IDS.includes(skill.id)) {
      const moto = cpredSheetMoto(data, registry);
      if (moto > 0) {
        breakdown.push({ label: `Moto ${moto}`, value: moto, kind: 'situational' });
      }
    }
    if (skill.id === CPRED_PERCEPTION_SKILL_ID) {
      const threatSense = cpredSheetCombatAwareness(data, registry).perception;
      if (threatSense > 0) {
        breakdown.push({
          label: `Wyczucie zagrożenia ${threatSense}`,
          value: threatSense,
          kind: 'situational',
        });
      }
    }
  } else if (request.kind === 'stat') {
    if (!isCpredStatId(request.statId)) return { ok: false, error: 'UNKNOWN_STAT' };
    statId = request.statId;
    title = `${CPRED_STAT_LABELS[statId].name} (${CPRED_STAT_LABELS[statId].abbr})`;
    breakdown.push(...statRows(data, statId));
  } else {
    return { ok: false, error: 'BAD_REQUEST' };
  }

  return finishCheck(title, breakdown, wound, modifier, luckSpent, {}, context);
}

/**
 * One stat, as the card shows it.
 *
 * The value is the *effective* one (stage 23a): EMP follows the Humanity left
 * after the chrome, so a character who sold six points of Empathy to a
 * ripperdoc rolls with what is left. When it differs from the sheet the label
 * says so — a player who reads „EMP 6" on their own sheet must not be quietly
 * handed a 4 with no explanation.
 */
function statBreakdown(data: CpredCharacterData, statId: CpredStatId): RollBreakdownEntry {
  const label = `${CPRED_STAT_LABELS[statId].name} (${CPRED_STAT_LABELS[statId].abbr})`;
  const value = effectiveCpredStats(data.stats, data.humanityCurrent)[statId];
  return {
    label:
      value === data.stats[statId]
        ? label
        : `${label} — obniżona Człowieczeństwem (baza ${data.stats[statId]})`,
    value,
    kind: 'stat',
  };
}

/**
 * The Stat a Check opens with, plus what the worn armour takes off it.
 *
 * A row of its own rather than a smaller number on the Stat line, because that
 * is what the modifier is: „Modyfikator pancerza" (s. 185) is temporary and
 * removable, and a player who reads „REF 8 · Pancerz −2" can take the jacket
 * off. Humanity is the opposite — it lowers EMP on the sheet itself — which is
 * why that one is spelled into the Stat's own label instead.
 */
function statRows(data: CpredCharacterData, statId: CpredStatId): RollBreakdownEntry[] {
  const stat = statBreakdown(data, statId);
  // Etap 39: efekty czasowe stoją **między** Cechą a pancerzem, bo tak działają
  // — zmieniają Cechę, a dopiero potem kurtka zabiera swoje. Własnymi wierszami
  // z tego samego powodu, dla którego własny wiersz ma kara z pancerza: obie są
  // czasowe i zdejmowalne, a gracz, który czyta „REF 8 · Lisz −3", wie, że za
  // godzinę będzie rzucał inaczej. Etap 59a: przed nimi wszczepy, po nich
  // podłączony egzoszkielet — jedna funkcja zna kolejność.
  const effects: RollBreakdownEntry[] = cpredStatModifierRows(data, statId).map((row) => ({
    label: row.label,
    value: row.value,
    kind: 'situational' as const,
  }));
  // Pancerz liczy się od Cechy **po** efektach: kara nie ma prawa zepchnąć
  // sumy poniżej zera, a granica jest tam, gdzie stoi Cecha teraz.
  const statNow = cpredEffectiveStats(data)[statId];
  const armor = cpredArmorStatPenalty(data.armor, statId, statNow);
  return armor === 0
    ? [stat, ...effects]
    : [stat, ...effects, { label: CPRED_ARMOR_PENALTY_LABEL, value: armor, kind: 'situational' }];
}

/** The stat + skill pair every Check opens with, named the way the card shows it. */
function skillBreakdown(
  data: CpredCharacterData,
  skill: { id: string; name: string; stat: CpredStatId },
): RollBreakdownEntry[] {
  // Etap 59a: poziom z czipu, gdy wyższy od wyuczonego — i wtedy rozbicie
  // mówi „(czip)”, żeby gracz wiedział, czemu Broń krótka 0 strzela za 3.
  const learned = data.skills[skill.id] ?? 0;
  const level = cpredSkillLevel(data, skill.id);
  const name = cpredSkillLabel(skill, data);
  const chrome = cpredChromeSkillBonus(data, skill.id);
  return [
    ...statRows(data, skill.stat),
    // RAW: an untrained skill simply contributes nothing — the check still
    // happens on the bare stat, and the card says so.
    {
      label:
        level > learned && cpredSkillChipLevel(data, skill.id) > 0
          ? `${name} (czip)`
          : level > 0
            ? name
            : `${name} (nietrenowana)`,
      value: level,
      kind: 'skill',
    },
    // Etap 59a: stała premia z chromu albo sprzętu („Techskaner +2”) —
    // osobnym wierszem, bo to nie poziom, który postać kupiła.
    ...(chrome ? [{ label: chrome.label, value: chrome.value, kind: 'situational' as const }] : []),
    // Etap 59b/59c: Grzmot +2 i uzależnienie −2 — czasowe, więc też osobno.
    ...cpredChemSkillRows(data, skill.id).map((row) => ({ ...row, kind: 'situational' as const })),
  ];
}

/**
 * The tail every Check shares: the automatic wound penalty, the GM's ad-hoc
 * modifier and declared Luck, folded into one flat term next to the d10.
 */
function finishCheck(
  title: string,
  breakdown: RollBreakdownEntry[],
  wound: CpredWoundCondition,
  modifier: number,
  luckSpent: number,
  extra: Pick<
    CpredRollPlan,
    'stabilize' | 'treatInjury' | 'charisma' | 'rumour' | 'fieldRepair' | 'work'
  > = {},
  context: CpredRollContext = {},
): { ok: true; plan: CpredRollPlan } {
  breakdown.push(...cpredWoundPenaltyRows(wound));
  // Next to the wound penalty, and for the same reason: the player has to see
  // where a −2 they did not ask for came from (stage 14d).
  for (const entry of context.modifiers ?? []) breakdown.push({ ...entry });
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

  return {
    ok: true,
    plan: {
      title,
      formula: { terms },
      breakdown,
      modifierTotal,
      woundState: wound.state,
      luckSpent,
      checkRule: true,
      ...extra,
    },
  };
}

/**
 * Prowizorka Technika (s. 147, etap 71c0): Akcja i Test — TECH + Podstawowe
 * naprawy (pancerz naprawia się nimi, FAQ; pancerz z chromu — Cyberinżynierią,
 * `cpredArmorRepairSkillId`) + poziom Naprawy — przeciw PT
 * „typowej naprawy takiej rzeczy”. Do 71c0 łata zawsze się udawała (#85).
 *
 * Naprawa wchodzi tym samym wierszem co w każdym Teście naprawczym
 * (`CPRED_REPAIR_SKILL_IDS` niżej), bo obie te Umiejętności są na tej liście —
 * podręcznik mówi „do tego Testu dodajesz poziom Specjalizacji Naprawy”, nie
 * „dodajesz drugi raz”.
 */
function planFieldRepairRoll(
  data: CpredCharacterData,
  registry: CpredRegistry,
  request: CpredRollRequest,
  modifier: number,
  luckSpent: number,
  wound: CpredWoundCondition,
  context: CpredRollContext,
): { ok: true; plan: CpredRollPlan } | { ok: false; error: CpredRollProblem } {
  const repairLevel = cpredSheetFabrication(data, registry).repair;
  const row = data.armor.find((entry) => entry.id === request.fieldRepairArmorRowId);
  const problem = cpredFieldRepairProblem(row, repairLevel);
  if (problem !== null) return { ok: false, error: problem };
  if (!row) return { ok: false, error: 'UNKNOWN_ARMOR' };
  const skill = cpredRepairSkill(registry, cpredArmorRepairSkillId(row));
  if (!skill) return { ok: false, error: 'UNKNOWN_SKILL' };
  const dv = request.fieldRepairDv;
  if (dv !== undefined && !isInteger(dv)) return { ok: false, error: 'BAD_REQUEST' };
  return finishCheck(
    `Prowizorka: ${row.name}`,
    [
      ...skillBreakdown(data, skill),
      { label: `Naprawa ${repairLevel}`, value: repairLevel, kind: 'situational' },
    ],
    wound,
    modifier,
    luckSpent,
    {
      fieldRepair: {
        dv: dv ?? null,
        armorRowId: row.id,
        armorName: row.name,
        repairLevel,
      },
    },
    context,
  );
}

/** Który rodzaj celu pasuje do której pracy — inny to podrobione żądanie. */
const WORK_TARGET_KINDS: Record<CpredWorkRollKind, readonly CpredRepairTarget['kind'][]> = {
  repair: ['armor', 'vehicle'],
  vehicleUpgrade: ['vehicle'],
  itemUpgrade: ['item'],
  fabricate: ['entry'],
};

/** Nazwa pracy na karcie rzutu i Specjalizacja, którą się ją robi. */
const WORK_TITLES: Record<CpredWorkRollKind, string> = {
  repair: 'Naprawa',
  vehicleUpgrade: 'Ulepszanie',
  itemUpgrade: 'Ulepszanie',
  fabricate: 'Wytwarzanie',
};

/**
 * Praca Technika z czasem i surowcami — Test TECH + Umiejętność, którą zwykle
 * naprawia się cel, + poziom Specjalizacji + 1k10 przeciw PT z celu (wpisuje
 * serwer). Zwykła naprawa (s. 140, s. 147) i montaż ulepszenia auta (s. 148)
 * od etapu 71c2, Ulepszanie przedmiotu i Wytwarzanie (s. 148) od 71d2.
 *
 * Naprawa dodaje poziom Specjalizacji Naprawa (s. 147); Ulepszanie
 * i Wytwarzanie — własną, a Naprawy **nie** („chyba że dany Test wiąże się
 * z inną Specjalizacją Twórcy”, TEC-03). Moto dokłada się przy Naprawie
 * pojazdów (s. 161).
 */
function planWorkRoll(
  data: CpredCharacterData,
  registry: CpredRegistry,
  request: CpredRollRequest,
  modifier: number,
  luckSpent: number,
  wound: CpredWoundCondition,
  context: CpredRollContext,
): { ok: true; plan: CpredRollPlan } | { ok: false; error: CpredRollProblem } {
  const task = request.kind as CpredWorkRollKind;
  const target = request.repairTarget;
  if (!isCpredRepairTarget(target) || !WORK_TARGET_KINDS[task].includes(target.kind)) {
    return { ok: false, error: 'BAD_REQUEST' };
  }
  const skillId = request.repairSkillId ?? CPRED_ARMOR_REPAIR_SKILL_ID;
  if (!CPRED_REPAIR_SKILL_IDS.includes(skillId)) return { ok: false, error: 'UNKNOWN_SKILL' };
  const skill = cpredRepairSkill(registry, skillId);
  if (!skill) return { ok: false, error: 'UNKNOWN_SKILL' };
  const fabrication = cpredSheetFabrication(data, registry);
  const upgrade = task === 'vehicleUpgrade' || task === 'itemUpgrade';
  if (upgrade && fabrication.upgrade < 1) return { ok: false, error: 'NO_UPGRADE_SPECIALTY' };
  if (task === 'fabricate' && fabrication.fabricate < 1) {
    return { ok: false, error: 'NO_FABRICATE_SPECIALTY' };
  }
  if (task === 'vehicleUpgrade' && typeof request.vehicleUpgradeId !== 'string') {
    return { ok: false, error: 'BAD_REQUEST' };
  }
  if (task === 'itemUpgrade' && typeof request.itemUpgradeId !== 'string') {
    return { ok: false, error: 'BAD_REQUEST' };
  }
  const terms = request.work;
  if (
    terms !== undefined &&
    (!isInteger(terms.dv) || !isInteger(terms.minutes) || typeof terms.targetName !== 'string')
  ) {
    return { ok: false, error: 'BAD_REQUEST' };
  }
  const specialty = upgrade
    ? fabrication.upgrade
    : task === 'fabricate'
      ? fabrication.fabricate
      : fabrication.repair;
  const moto = CPRED_MOTO_SKILL_IDS.includes(skill.id) ? cpredSheetMoto(data, registry) : 0;
  const name = terms?.targetName;
  const label = WORK_TITLES[task];
  return finishCheck(
    `${label}${name ? `: ${name}` : ''}`,
    [
      ...skillBreakdown(data, skill),
      ...(specialty > 0
        ? [{ label: `${label} ${specialty}`, value: specialty, kind: 'situational' as const }]
        : []),
      ...(moto > 0 ? [{ label: `Moto ${moto}`, value: moto, kind: 'situational' as const }] : []),
    ],
    wound,
    modifier,
    luckSpent,
    {
      work: {
        task,
        target,
        terms: terms ?? null,
        ...(task === 'vehicleUpgrade' ? { vehicleUpgradeId: request.vehicleUpgradeId } : {}),
        ...(task === 'itemUpgrade' ? { itemUpgradeId: request.itemUpgradeId } : {}),
        ...(task === 'itemUpgrade' && typeof request.itemUpgradeAmmoId === 'string'
          ? { itemUpgradeAmmoId: request.itemUpgradeAmmoId }
          : {}),
      },
    },
    context,
  );
}

/**
 * „Ustabilizowanie" (s. 222): TECH + Pierwsza pomoc *or* Ratownictwo medyczne
 * against a DV read off the target's wound threshold. An ordinary Check in
 * every other respect — the wound penalty of the *medic* still applies, which
 * is why a mortally wounded character stabilizing themselves is so hard.
 *
 * When the caller names no skill, the better of the two is rolled: at the table
 * nobody picks the worse way to save a friend.
 */
function planStabilizeRoll(
  data: CpredCharacterData,
  registry: CpredRegistry,
  request: CpredRollRequest,
  modifier: number,
  luckSpent: number,
  wound: CpredWoundCondition,
  context: CpredRollContext = {},
): { ok: true; plan: CpredRollPlan } | { ok: false; error: CpredRollProblem } {
  const allowed = [CPRED_FIRST_AID_SKILL_ID, CPRED_PARAMEDIC_SKILL_ID];
  const candidates = registry.skills.filter((entry) => allowed.includes(entry.id));
  if (candidates.length === 0) return { ok: false, error: 'UNKNOWN_SKILL' };

  const named = request.skillId
    ? candidates.find((entry) => entry.id === request.skillId)
    : undefined;
  if (request.skillId && !named) return { ok: false, error: 'UNKNOWN_SKILL' };
  const skill =
    named ??
    candidates.reduce((best, entry) =>
      cpredSkillLevel(data, entry.id) > cpredSkillLevel(data, best.id) ? entry : best,
    );

  const dv = request.stabilizeDv;
  const targetTokenId = request.stabilizeTokenId;
  if (!isInteger(dv) || typeof targetTokenId !== 'string' || targetTokenId.length === 0) {
    return { ok: false, error: 'BAD_REQUEST' };
  }
  const targetName = request.stabilizeTargetName ?? 'cel';

  return finishCheck(
    `Ustabilizowanie → ${targetName}`,
    skillBreakdown(data, skill),
    wound,
    modifier,
    luckSpent,
    { stabilize: { dv, targetName, targetTokenId, skillName: skill.name } },
    context,
  );
}

/**
 * „Leczenie" of one Critical Injury (stage 30b): TECH + whichever skill the
 * printed sentence names, against the DV printed beside it.
 *
 * The branch is the healer's choice and the DV is not — it is read off the
 * wound the *target* carries, on the server, exactly as `stabilizeDv` is. What
 * is checked here is the one thing the rules gate: Chirurgia is not a skill
 * everybody has a level 0 in, it is a skill a non-Medyk does not have at all,
 * so asking for it without the Specialty is refused rather than rolled at zero.
 */
function planTreatInjuryRoll(
  data: CpredCharacterData,
  registry: CpredRegistry,
  request: CpredRollRequest,
  modifier: number,
  luckSpent: number,
  wound: CpredWoundCondition,
  context: CpredRollContext = {},
): { ok: true; plan: CpredRollPlan } | { ok: false; error: CpredRollProblem } {
  const dv = request.treatDv;
  const targetTokenId = request.treatTokenId;
  const injuryId = request.treatInjuryId;
  const skillId = request.treatSkillId;
  if (
    !isInteger(dv) ||
    typeof targetTokenId !== 'string' ||
    targetTokenId.length === 0 ||
    typeof injuryId !== 'string' ||
    injuryId.length === 0 ||
    typeof skillId !== 'string'
  ) {
    return { ok: false, error: 'BAD_REQUEST' };
  }

  let breakdown: RollBreakdownEntry[];
  let skillName: string;
  if (isCpredMedicineSkillId(skillId)) {
    const medicSkill = CPRED_MEDICINE_SKILLS.find((entry) => entry.id === skillId)!;
    const level = cpredMedicineSkillLevel(data, registry, skillId);
    // Not `UNKNOWN_SKILL` by accident: for this healer the skill really does
    // not exist, and the sentence the client shows says why (`cpredCareRefusal`).
    if (level < 1) return { ok: false, error: 'NO_SURGERY' };
    skillName = medicSkill.name;
    breakdown = [
      ...statRows(data, medicSkill.stat),
      { label: `${medicSkill.name} (Medycyna)`, value: level, kind: 'skill' },
    ];
  } else {
    const skill = registry.skills.find((entry) => entry.id === skillId);
    if (!skill) return { ok: false, error: 'UNKNOWN_SKILL' };
    skillName = skill.name;
    breakdown = skillBreakdown(data, skill);
  }

  const injuryName = request.treatInjuryName ?? 'rana';
  const targetName = request.treatTargetName ?? 'cel';
  // „Leczenie" is the default so a client that predates the quick-fix button
  // keeps meaning what it used to mean.
  const mode: CpredCareMode = request.treatMode === 'quickFix' ? 'quickFix' : 'treatment';
  // „Leczenie" always cures; a patch only does on the three rows that say so.
  const permanent = mode === 'treatment' || request.treatPermanent === true;
  return finishCheck(
    `${CPRED_CARE_MODE_LABELS[mode]}: ${injuryName} → ${targetName}`,
    breakdown,
    wound,
    modifier,
    luckSpent,
    {
      treatInjury: {
        dv,
        mode,
        permanent,
        targetName,
        targetTokenId,
        injuryId,
        injuryName,
        skillName,
      },
    },
    context,
  );
}

/**
 * Test Efektu Charyzmy (stage 30d): „wartość Efektu Charyzmy + 1k10" (s. 144).
 *
 * The only Check in the game with **no stat and no skill** in it — the rank
 * stands where CHA + Perswazja would. That is not an omission: the Rocker is
 * rolling their standing with a crowd, not their tongue, and a sheet with
 * CHA 8 does not get to borrow it.
 *
 * The wound penalty, the GM's modifier and Luck all still apply: it is a Test,
 * and every Test in this VTT goes through `finishCheck` for exactly that
 * reason.
 */
function planCharismaRoll(
  data: CpredCharacterData,
  registry: CpredRegistry,
  request: CpredRollRequest,
  modifier: number,
  luckSpent: number,
  wound: CpredWoundCondition,
  context: CpredRollContext,
): { ok: true; plan: CpredRollPlan } | { ok: false; error: CpredRollProblem } {
  const rank = cpredRoleAbilityRank(data, registry, CPRED_CHARISMA_ABILITY);
  const audience = request.charismaAudience;
  const purpose = request.charismaPurpose ?? 'favour';
  const problem = cpredCharismaProblem(rank, audience, purpose);
  if (problem === 'NO_ABILITY') return { ok: false, error: 'NO_ABILITY' };
  // Not a refusal by accident: „Jeśli tak nie jest, próba automatycznie się nie
  // udaje" (s. 144) — a request the tier does not carry never reaches the dice.
  if (problem === 'NO_CROWD') return { ok: false, error: 'NO_CROWD' };
  if (problem !== null || audience === undefined) return { ok: false, error: 'BAD_REQUEST' };

  // Etap 71f (G27): „Zdolność działa tylko na fanach” — prośba pada do grupy
  // z karty. Blokadę tygodnia sprawdza serwer, bo planer nie zna zegara.
  const group =
    purpose === 'favour'
      ? (data.fans.find((row) => row.id === request.charismaFanGroupId) ?? null)
      : null;
  if (purpose === 'favour' && cpredFavourProblem(data.fans, group?.id, audience, null)) {
    return { ok: false, error: 'NO_FAN_GROUP' };
  }
  const note =
    typeof request.charismaNote === 'string'
      ? request.charismaNote.trim().slice(0, CPRED_FAN_NOTE_MAX)
      : '';

  const dv = CPRED_CHARISMA_DV[audience];
  const effect = purpose === 'favour' ? (cpredCharismaEffect(rank!, audience) ?? '') : '';
  const title =
    purpose === 'fans'
      ? `Efekt Charyzmy: nowi fani — ${CPRED_CHARISMA_AUDIENCE_LABELS[audience]}`
      : `Efekt Charyzmy: przysługa — ${group?.name ?? CPRED_CHARISMA_AUDIENCE_LABELS[audience]}`;
  return finishCheck(
    title,
    [{ label: `${CPRED_CHARISMA_ABILITY} ${rank}`, value: rank!, kind: 'skill' }],
    wound,
    modifier,
    luckSpent,
    {
      charisma: {
        dv,
        audience,
        purpose,
        effect,
        ...(group ? { fanGroupId: group.id, fanGroupName: group.name } : {}),
        ...(note ? { note } : {}),
      },
    },
    context,
  );
}

/**
 * Pogłoski (stage 30d): „MG wykonuje potajemny Test twojej Wiarygodności +
 * 1k10" (s. 151). Shaped exactly like the Charisma check above — the rank
 * stands alone — and judged against four thresholds at once rather than one.
 */
function planRumourRoll(
  data: CpredCharacterData,
  registry: CpredRegistry,
  modifier: number,
  luckSpent: number,
  wound: CpredWoundCondition,
  context: CpredRollContext,
): { ok: true; plan: CpredRollPlan } | { ok: false; error: CpredRollProblem } {
  const rank = cpredRoleAbilityRank(data, registry, CPRED_CREDIBILITY_ABILITY);
  if (rank === null) return { ok: false, error: 'NO_ABILITY' };
  return finishCheck(
    'Pogłoski',
    [{ label: `${CPRED_CREDIBILITY_ABILITY} ${rank}`, value: rank, kind: 'skill' }],
    wound,
    modifier,
    luckSpent,
    { rumour: { rank } },
    context,
  );
}

/**
 * Test Rzetelności (stage 30d): „rzuć 1k10 […] Szansa N na 10, że odbiorcy
 * uwierzą" (s. 151–152).
 *
 * Not a Check and deliberately not built like one: no stat, no skill, no wound
 * penalty, no exploding ten and — RAW, in as many words — no Luck. What the
 * rank buys is the *chance*, not the roll, so the die stands bare and the plan
 * carries the number it is read against. The same shape a Death Save has, for
 * the same reason.
 */
function planReliabilityRoll(
  data: CpredCharacterData,
  registry: CpredRegistry,
  request: CpredRollRequest,
): { ok: true; plan: CpredRollPlan } | { ok: false; error: CpredRollProblem } {
  const rank = cpredRoleAbilityRank(data, registry, CPRED_CREDIBILITY_ABILITY);
  if (rank === null) return { ok: false, error: 'NO_ABILITY' };
  const proof = request.reliabilityProof ?? 'none';
  if (!(CPRED_PROOF_LEVELS as readonly string[]).includes(proof)) {
    return { ok: false, error: 'BAD_REQUEST' };
  }
  // Etap 71f (G30): materiał ma temat, a temat raz puszczony wraca tylko
  // „z nowymi informacjami” (s. 152).
  const again = request.reliabilityNewInfo === true;
  const topicProblem = cpredPublicationProblem(data.publications, request.reliabilityTopic, again);
  if (topicProblem === 'NO_TOPIC' || topicProblem === 'ALREADY_PUBLISHED') {
    return { ok: false, error: topicProblem };
  }
  const topic = (request.reliabilityTopic ?? '').trim();
  const base = cpredReliabilityChance(rank, 'none');
  return {
    ok: true,
    plan: {
      title: `Test Rzetelności: ${topic}`,
      formula: { terms: [{ kind: 'dice', sign: 1, count: 1, sides: 10 }] },
      breakdown: [],
      modifierTotal: 0,
      woundState: cpredSheetWoundState(data),
      luckSpent: 0,
      checkRule: false,
      reliability: {
        chance: cpredReliabilityChance(rank, proof),
        proof,
        base,
        topic,
        again: again && cpredTopicPublished(data.publications, topic),
      },
    },
  };
}

/**
 * A weapon's damage roll: the notation stored on the sheet row, plus an
 * optional flat modifier from the GM. The hit location travels with the plan
 * so the chat card can offer „Zastosuj" against the right armor.
 */
function planDamageRoll(
  data: CpredCharacterData,
  request: CpredRollRequest,
  modifier: number,
  state: CpredWoundState,
): { ok: true; plan: CpredRollPlan } | { ok: false; error: CpredRollProblem } {
  const weapon = data.weapons.find((row) => row.id === request.weaponRowId);
  if (!weapon) return { ok: false, error: 'UNKNOWN_WEAPON' };
  // A burst rolls 2d6 whatever the weapon prints, so the attack that produced
  // it may override the notation — but only the server ever fills that in.
  const parsed = parseRollNotation(request.damageNotation ?? weapon.damage ?? '');
  if (!parsed.ok || !parsed.formula.terms.some((term) => term.kind === 'dice')) {
    return { ok: false, error: 'BAD_DAMAGE' };
  }
  const multiplier = request.damageMultiplier ?? 1;
  if (!isInteger(multiplier) || multiplier < 1 || multiplier > CPRED_DAMAGE_MULTIPLIER_MAX) {
    return { ok: false, error: 'BAD_DAMAGE' };
  }

  const location: CpredHitLocation = request.location === 'head' ? 'head' : 'body';
  const breakdown: RollBreakdownEntry[] = [];
  const terms = [...parsed.formula.terms];
  // „+1 do obrażeń (przed uwzględnieniem pancerza)" (s. 146) — a term on the
  // damage roll, so the armour it then has to beat is the full one.
  const weakSpot = Math.max(0, Math.round(request.weakSpot ?? 0));
  if (weakSpot > 0) {
    breakdown.push({
      label: `Wykrycie słabości ${weakSpot}`,
      value: weakSpot,
      kind: 'situational',
    });
    terms.push({ kind: 'modifier', sign: 1, value: weakSpot });
  }
  if (modifier !== 0) {
    breakdown.push({ label: 'Modyfikator obrażeń', value: modifier, kind: 'situational' });
    terms.push({ kind: 'modifier', sign: modifier < 0 ? -1 : 1, value: Math.abs(modifier) });
  }

  const suffix = multiplier > 1 ? ` ×${multiplier}` : '';
  // „OBR." z karty (bez ataku, bez celu) to sam rzut kośćmi — jawny, ale nie
  // może czytać się na czacie jak trafienie, na które MG się nie zgodził
  // (zgłoszenie gracza z 15.10.2026). Obrażenia za trafienie zostają jak były.
  const standalone =
    request.attackMessageId === undefined &&
    !request.targetTokenId &&
    request.targetCoverId === undefined &&
    request.targetVehicleId === undefined &&
    !request.areaTargets?.length;
  const what = standalone ? 'sam rzut obrażeń, bez ataku' : 'obrażenia';
  // Osłona i auto nie mają Korpusu (66e, pkt 26): „Biurko — obrażenia
  // (Korpus)” czytało się jak trafienie w figurę.
  const where =
    request.targetCoverId !== undefined
      ? 'osłona'
      : request.targetVehicleId !== undefined && !request.targetTokenId
        ? request.targetWindow
          ? 'szyba'
          : 'pojazd'
        : CPRED_HIT_LOCATION_LABELS[location];
  return {
    ok: true,
    plan: {
      title: `${weapon.name} — ${what} (${where})${suffix}`,
      formula: { terms },
      breakdown,
      modifierTotal: modifier + weakSpot,
      woundState: state,
      luckSpent: 0,
      checkRule: false,
      damage: {
        location,
        weaponName: weapon.name,
        ...(multiplier > 1 ? { multiplier } : {}),
        // FAQ: Wykrycie słabości przy Ogniu ciągłym dochodzi po pomnożeniu
        // kości, a przed pancerzem — term rzutu zostaje (karta pokazuje sumę),
        // a `damageTotal` odejmuje go przed mnożeniem i dodaje po nim.
        ...(multiplier > 1 && weakSpot > 0 ? { afterMultiplier: weakSpot } : {}),
        ...(request.targetTokenId ? { targetTokenId: request.targetTokenId } : {}),
        ...(request.targetCoverId !== undefined ? { targetCoverId: request.targetCoverId } : {}),
        ...(request.targetVehicleId !== undefined
          ? { targetVehicleId: request.targetVehicleId }
          : {}),
        ...(request.targetVehicleId !== undefined && request.targetWindow
          ? { targetWindow: request.targetWindow }
          : {}),
        ...(request.areaTargets ? { areaTargets: request.areaTargets } : {}),
        ...(request.attackMessageId !== undefined
          ? { attackMessageId: request.attackMessageId }
          : {}),
        ...(request.ammo ? { ammo: request.ammo } : {}),
        ...(request.aimedAt ? { aimedAt: request.aimedAt } : {}),
        ...(request.halvesArmor ? { halvesArmor: true as const } : {}),
        ...(request.ignoresArmor ? { ignoreArmor: true as const } : {}),
        ...(request.barrierSp !== undefined && request.barrierSp > 0
          ? { barrierSp: request.barrierSp }
          : {}),
        ...(request.barrierFrom ? { barrierFrom: request.barrierFrom } : {}),
      },
    },
  };
}

/** A Death Save: a bare 1d10 judged against BODY (see `CpredDeathSavePlan`). */
function planDeathSaveRoll(
  data: CpredCharacterData,
  state: CpredWoundState,
): { ok: true; plan: CpredRollPlan } {
  // Etap 39: BC **jak teraz** — Rzut na Śmierć jest rzutem „pod Cechę", więc
  // narkotyk, który obniżył Budowę Ciała, obniża też szansę na przeżycie. Pule
  // (maks. PW, próg Poważnie Rannego) zostają przy Cesze bazowej — patrz
  // nagłówek `stateffects.ts`. Etap 59a: z wszczepami, bez egzoszkieletu.
  const target = cpredSheetDeathSaveTarget(data);
  const savesTaken = Math.max(0, Math.round(data.deathSaves));
  const hitPenalty = Math.max(0, Math.round(data.deathSaveHits));
  const injuryPenalty = injuryDeathSavePenalty(data.criticalInjuries);
  return {
    ok: true,
    plan: {
      title: 'Test Przeżywalności',
      formula: { terms: [{ kind: 'dice', sign: 1, count: 1, sides: 10 }] },
      breakdown: [],
      modifierTotal: 0,
      woundState: state,
      luckSpent: 0,
      checkRule: false,
      deathSave: {
        target,
        modifier: cpredDeathSaveModifier(data),
        savesTaken,
        hitPenalty,
        injuryPenalty,
      },
    },
  };
}

export interface CpredDeathSaveOutcome {
  survived: boolean;
  /** The die alone, before the modifier. */
  natural: number;
  /** Die plus modifier — what is compared against the target. */
  total: number;
  target: number;
  modifier: number;
  /** True when a natural 10 failed the save regardless of the numbers. */
  automaticFailure: boolean;
}

/**
 * Resolves one Death Save: you survive by rolling (die + modifier) under BODY.
 * A natural 10 always fails, however high BODY is (RAW).
 */
export function resolveCpredDeathSave(
  natural: number,
  plan: Pick<CpredDeathSavePlan, 'target' | 'modifier'>,
): CpredDeathSaveOutcome {
  const total = natural + plan.modifier;
  const automaticFailure = natural === 10;
  return {
    survived: !automaticFailure && total < plan.target,
    natural,
    total,
    target: plan.target,
    modifier: plan.modifier,
    automaticFailure,
  };
}
