import { cpredChromeSpeedwareClash } from './chromestats.js';
import { humanityMax } from './derived.js';
import { CPRED_PRICE_SCALE_DURABLE } from './pricing.js';
import type { CpredStats } from './stats.js';

/**
 * Cyberware and Humanity (stage 23a, s. 110–120 and 229–232).
 *
 * The whole module exists to break one loop cleanly. Humanity is EMP × 10, and
 * EMP is Humanity ÷ 10 — read naively that is circular. The rulebook is not:
 * the EMP *written on the sheet* is the base value a character was built with,
 * and the EMP *used in play* follows from the Humanity left after the chrome.
 * So `stats.emp` is a source and never a result — nothing here ever writes a
 * computed EMP back into the stats.
 *
 * The second rule with teeth is the ceiling: „Każda cyborgizacja obniża
 * maksymalne Człowieczeństwo o 2. Każda borgizacja obniża maksymalne
 * Człowieczeństwo o 4. Cyborgizacje powodujące zerową utratę Człowieczeństwa
 * przy montażu nie obniżają maksymalnego Człowieczeństwa" (s. 230). Therapy
 * gives points back; only pulling the hardware out gives the ceiling back.
 */

/** The eight families of the rulebook's cyberware tables (s. 110). */
export const CYBERWARE_TYPES = [
  'fashionware',
  'neuralware',
  'cyberoptics',
  'cyberaudio',
  'internal',
  'external',
  'cyberlimb',
  'borgware',
] as const;
export type CyberwareType = (typeof CYBERWARE_TYPES)[number];

export const CYBERWARE_TYPE_LABELS: Record<CyberwareType, string> = {
  fashionware: 'Cybermoda',
  neuralware: 'Cybersynapsy',
  cyberoptics: 'Cyberoptyka',
  cyberaudio: 'Cyberaudio',
  internal: 'Cyborgizacje wewnętrzne',
  external: 'Cyborgizacje zewnętrzne',
  cyberlimb: 'Cyberkończyny',
  borgware: 'Borgizacje',
};

export function isCyberwareType(value: unknown): value is CyberwareType {
  return typeof value === 'string' && (CYBERWARE_TYPES as readonly string[]).includes(value);
}

/**
 * „Montaż" — where the thing gets fitted (s. 110). `none` is the table's „Nd.":
 * a chip you push into a socket, which needs no surgeon at all.
 */
export const CYBERWARE_INSTALLS = ['gallery', 'clinic', 'hospital', 'none'] as const;
export type CyberwareInstall = (typeof CYBERWARE_INSTALLS)[number];

export const CYBERWARE_INSTALL_LABELS: Record<CyberwareInstall, string> = {
  gallery: 'Galeria',
  clinic: 'Klinika',
  hospital: 'Szpital',
  none: 'Bez operacji',
};

/** „Typowe PT operacji" (s. 226) — what a Medtech rolls against to fit it. */
export const CYBERWARE_INSTALL_DV: Record<CyberwareInstall, number | null> = {
  gallery: 13,
  clinic: 15,
  hospital: 17,
  none: null,
};

/**
 * „Montaż znalezionej cyborgizacji" (s. 226, cennik s. 375). Charged **only**
 * for chrome the character already holds: a new piece's price includes the
 * operation („Koszt operacji […] jest wliczony w cenę", s. 111).
 *
 * Cennik domowy (etap 47a): razy sprzęt trwały — 1000 / 5000 / 10 000 ed.
 */
export const CYBERWARE_INSTALL_COST: Record<CyberwareInstall, number> = {
  gallery: 100 * CPRED_PRICE_SCALE_DURABLE,
  clinic: 500 * CPRED_PRICE_SCALE_DURABLE,
  hospital: 1000 * CPRED_PRICE_SCALE_DURABLE,
  none: 0,
};

export function isCyberwareInstall(value: unknown): value is CyberwareInstall {
  return typeof value === 'string' && (CYBERWARE_INSTALLS as readonly string[]).includes(value);
}

/** „Każdy punkt Empatii przekłada się na 10 punktów Człowieczeństwa" (s. 229). */
export const HUMANITY_PER_EMP = 10;

/** Ceiling lost per installed piece (s. 230); borgware costs twice as much. */
export const HUMANITY_MAX_PENALTY_CYBERWARE = 2;
export const HUMANITY_MAX_PENALTY_BORGWARE = 4;

/**
 * Floor on Humanity. Below zero is a legal state — „Ostra cyberpsychoza. MG
 * przejmuje kontrolę nad Postacią" (s. 232) — so the sheet may not clamp at 0
 * the way every other pool does; it only refuses absurd numbers.
 */
export const HUMANITY_MIN = -99;

/** Ceiling on slots one piece may provide or take; guards imported data. */
export const CYBERWARE_SLOTS_MAX = 10;

/** Slots a family with no foundation allows: „tylko 7 cyborgizacji" (s. 111). */
export const CYBERWARE_POOL_LIMIT = 7;

/** Families installed without a base piece, capped by count rather than slots. */
export const CYBERWARE_POOL_TYPES: readonly CyberwareType[] = [
  'fashionware',
  'internal',
  'external',
];

/**
 * Rodziny, w których opcja bez cyborgizacji podstawowej nie ma się czego trzymać
 * (s. 111): „Większość typów cyborgizacji wymaga zainstalowania podstawowej
 * modyfikacji … Ta podstawowa cyborgizacja oferuje pewną liczbę gniazd".
 *
 * **Większość, nie wszystkie** — i to jest cała treść tej stałej. Trzy rodziny
 * podręcznik zwalnia wprost („Cybermoda oraz cyborgizacje wewnętrzne
 * i zewnętrzne nie wymagają modyfikacji podstawowych") i one są wyżej;
 * czwartą, **Borgizacje**, zwalnia milczeniem: tabela borgizacji nie ma ani
 * nagłówka z gniazdami, ani żadnej podstawy, bo ramownica **jest** podstawą
 * samą w sobie. Do 04.09.2026 liczyło się je jak cyberoko i karta pisała nad
 * Ramownicą „brak cyborgizacji podstawowej", której nie da się kupić.
 */
export const CYBERWARE_FOUNDATION_TYPES: readonly CyberwareType[] = [
  'neuralware',
  'cyberoptics',
  'cyberaudio',
  'cyberlimb',
];

/**
 * Ręka czy noga (etap 76a). Rodzina `cyberlimb` obejmuje jedno i drugie, więc
 * sama rodzina nie powie, czy Pazury mogą siedzieć w nodze — odpowiada na to `limb`.
 * `any` (i brak pola) znaczy „ręka albo noga", czyli zachowanie sprzed 76a.
 */
export const CYBERWARE_LIMBS = ['arm', 'leg', 'any'] as const;
export type CyberwareLimb = (typeof CYBERWARE_LIMBS)[number];

export const CYBERWARE_LIMB_LABELS: Record<CyberwareLimb, string> = {
  arm: 'Ręka',
  leg: 'Noga',
  any: 'Ręka lub noga',
};

export function isCyberwareLimb(value: unknown): value is CyberwareLimb {
  return typeof value === 'string' && (CYBERWARE_LIMBS as readonly string[]).includes(value);
}

/**
 * Gniazda czipów wbudowane w Sprzęg neuralny (etap 76, decyzja MG z 02.12):
 * **zero**, jak w podręczniku głównym. Wariant z Edgerunners Mission Kit dawał
 * dwa — MG go odrzucił, bo za bardzo łagodzi koszt chromu w Człowieczeństwie.
 * Jedna stała na wypadek zmiany zdania (`decyzje-i-uproszczenia.md`).
 */
export const CYBERWARE_NEURAL_BUILTIN_CHIP_SOCKETS = 0;

/**
 * The cyberware half of a sheet row, as the rules see it.
 *
 * Structural rather than the concrete row type, so this module never imports
 * `character.ts` — the dependency runs the other way, and a cycle between the
 * sheet and its rules would be paid for at every future stage.
 */
export interface CyberwareInstallation {
  type?: CyberwareType;
  /** Ceiling this piece costs while it is in the body (2, 4 or 0). */
  humanityMaxPenalty?: number;
  /** Base piece that provides slots (a cyberarm), rather than an option. */
  foundation?: boolean;
  /** Slots provided (foundation) — meaningless on an option. */
  slots?: number;
  /** Slots taken (option); absent means the table's default of one. */
  slotCost?: number;
  /**
   * Which box on the silhouette this piece sits in (stage 27c) — „która ręka?".
   * Absent on a row nobody has placed yet, and on the families that have no box.
   */
  bodySlot?: CyberwareBodySlot;
  /** Etap 76a: ręka, noga albo jedno i drugie — tylko w rodzinie `cyberlimb`. */
  limb?: CyberwareLimb;
  /**
   * Etap 76a: czip — siedzi w Gnieździe czipów, nie w gnieździe Sprzęgu.
   * Jedno Gniazdo mieści jeden czip (decyzja MG z 02.12).
   */
  chip?: boolean;
  /** Etap 76a: ile miejsc na czipy daje ta sztuka (Gniazdo czipów — 1). */
  chipSockets?: number;
  /**
   * Etap 76a: rodzina, której gniazda zajmuje wszczep, gdy to nie jego własna.
   * Uchwyt podskórny stoi w tabeli Cyberkończyn, a zajmuje gniazdo Sprzęgu
   * (decyzja z 02.12) — wtedy `type: 'cyberlimb'`, `slotFamily: 'neuralware'`.
   */
  slotFamily?: CyberwareType;
  /**
   * Etap 76a: wszczep działa w parze — po jednej sztuce w każdym oku albo
   * w każdej nodze („wymaga dwojga cyberoczu"). Okno sylwetki rysuje sztuce
   * bez pary znaczek; montażu to nie blokuje (pozycja z 24.10 w `POMYSLY.md`).
   */
  paired?: boolean;
  /**
   * Etap 79d1 (B3, #91): opcję wolno wszczepić jako **jedyną** w ręce albo
   * nodze biologicznej (s. 364) — w pudełko kończyny bez podstawy.
   */
  bioLimb?: boolean;
  /**
   * Etap 79d1 (B5, #93): dodatkowe gniazda opcji w innej rodzinie — System
   * nasłuchowy daje pięć gniazd cyberaudio (s. 366), sam żadnego nie zajmując.
   * Liczy się największa wartość, nie suma: takiego systemu ma się tylko jeden.
   */
  extraSlots?: number;
  /** Rodzina, której gniazda dokłada `extraSlots`. */
  extraSlotsFamily?: CyberwareType;
}

/** Pola wpisu, które wiersz kopiuje przy montażu i które czyta reszta modułu. */
export type CyberwareSlotFields = Pick<
  CyberwareInstallation,
  | 'type'
  | 'foundation'
  | 'slots'
  | 'slotCost'
  | 'limb'
  | 'chip'
  | 'chipSockets'
  | 'slotFamily'
  | 'paired'
  | 'bioLimb'
  | 'extraSlots'
  | 'extraSlotsFamily'
>;

/**
 * Rodzina, której gniazda wszczep zajmuje (etap 76a) — własna, chyba że wpis
 * mówi inaczej (`slotFamily`). Podstawa zawsze liczy się we własnej rodzinie.
 */
export function cyberwareSlotFamily(
  row: Pick<CyberwareInstallation, 'type' | 'slotFamily' | 'foundation'>,
): CyberwareType | undefined {
  if (row.foundation === true) return row.type;
  return row.slotFamily ?? row.type;
}

/** What a piece of cyberware costs in Humanity, as printed in the tables. */
export interface CyberwareHumanityLoss {
  /** Dice notation rolled in play („2k6"); absent when the loss is flat. */
  humanityLoss?: string;
  /** Value printed before the parens — used at character creation (s. 111). */
  humanityLossFixed?: number;
  /** „1k6/2, zaokrąglij w górę" — half the dice, rounded up. */
  humanityLossHalved?: boolean;
}

/**
 * Ceiling penalty a piece carries. Read off the catalogue entry once, at
 * install time, and copied onto the sheet row — editing the table later must
 * not silently rewrite hardware that is already in somebody's body.
 */
export function cyberwareHumanityMaxPenalty(
  entry: CyberwareHumanityLoss & { type?: CyberwareType },
): number {
  const costsHumanity =
    (entry.humanityLoss !== undefined && entry.humanityLoss !== '') ||
    (entry.humanityLossFixed ?? 0) > 0;
  if (!costsHumanity) return 0;
  return entry.type === 'borgware' ? HUMANITY_MAX_PENALTY_BORGWARE : HUMANITY_MAX_PENALTY_CYBERWARE;
}

/**
 * The catalogue fields a sheet row copies when the hardware goes in.
 *
 * A copy rather than a lookup, for the reason every row on this sheet keeps its
 * own numbers (stages 14c, 15, 16g): the GM may retune the catalogue tomorrow,
 * and the chrome already in somebody's chest must not silently change what it
 * costs them.
 */
export function cyberwareInstallationFrom(
  entry: CyberwareHumanityLoss & CyberwareSlotFields,
): CyberwareInstallation {
  const penalty = cyberwareHumanityMaxPenalty(entry);
  return {
    ...(entry.type ? { type: entry.type } : {}),
    ...(penalty > 0 ? { humanityMaxPenalty: penalty } : {}),
    ...(entry.foundation ? { foundation: true as const, slots: entry.slots ?? 0 } : {}),
    ...(!entry.foundation && entry.slotCost !== undefined ? { slotCost: entry.slotCost } : {}),
    ...cyberwarePlacementFields(entry),
  };
}

/**
 * Pola miejsca i czipów, które wiersz kopiuje z wpisu (etap 76a). Osobno, bo
 * to samo kopiuje uzupełnianie starych wierszy (`cyberwareBackfillRow`).
 */
function cyberwarePlacementFields(entry: CyberwareSlotFields): CyberwareInstallation {
  return {
    ...(entry.limb && entry.limb !== 'any' ? { limb: entry.limb } : {}),
    ...(entry.chip ? { chip: true as const } : {}),
    ...(entry.chipSockets !== undefined && entry.chipSockets > 0
      ? { chipSockets: entry.chipSockets }
      : {}),
    ...(entry.slotFamily && entry.slotFamily !== entry.type && !entry.foundation
      ? { slotFamily: entry.slotFamily }
      : {}),
    ...(entry.paired ? { paired: true as const } : {}),
    ...(entry.bioLimb ? { bioLimb: true as const } : {}),
    ...(entry.extraSlots !== undefined && entry.extraSlots > 0 && entry.extraSlotsFamily
      ? { extraSlots: entry.extraSlots, extraSlotsFamily: entry.extraSlotsFamily }
      : {}),
  };
}

/**
 * Wiersz sprzed etapu 76a uzupełniony z wpisu kompendium — albo `null`, gdy
 * nie ma czego dopisać.
 *
 * Dopisuje **tylko brakujące** pola miejsca i czipów, więc drugie przejście nic
 * nie zmienia (idempotentne — serwer woła to przy każdym starcie i po imporcie
 * paczki). Jedyna zmiana liczby: Gniazdo czipów skopiowane przed 76a ze
 * `slotCost: 0` (błąd parsera, `decyzje-i-uproszczenia.md` z 02.12) dostaje
 * koszt wpisu razem z `chipSockets` — a wiersz z `chipSockets` tu już nie wraca.
 */
export function cyberwareBackfillRow<T extends CyberwareInstallation>(
  row: T,
  entry: CyberwareSlotFields,
): T | null {
  const fields = cyberwarePlacementFields(entry);
  const patch: Partial<CyberwareInstallation> = {};
  for (const key of Object.keys(fields) as (keyof CyberwareInstallation)[]) {
    if (row[key] === undefined) Object.assign(patch, { [key]: fields[key] });
  }
  if (patch.chipSockets !== undefined && !row.foundation) {
    const cost = entry.slotCost ?? 1;
    if ((row.slotCost ?? 1) !== cost) {
      if (entry.slotCost === undefined) patch.slotCost = undefined;
      else patch.slotCost = entry.slotCost;
    }
  }
  if (Object.keys(patch).length === 0) return null;
  const next = { ...row, ...patch };
  if ('slotCost' in patch && patch.slotCost === undefined) delete next.slotCost;
  return next;
}

/**
 * Humanity this character can hold: EMP × 10 minus what the chrome permanently
 * costs. Never negative — a body stuffed past its own Empathy simply has no
 * room left, and the current value is clamped to this by the sheet.
 */
export function humanityMaxWith(
  stats: Pick<CpredStats, 'emp'>,
  cyberware: readonly CyberwareInstallation[],
): number {
  const penalty = cyberware.reduce((sum, row) => sum + (row.humanityMaxPenalty ?? 0), 0);
  return Math.max(0, humanityMax(stats) - penalty);
}

/**
 * EMP as it is used in play: „Zawsze, gdy tracisz tyle Człowieczeństwa, że
 * zmienia się cyfra symbolizująca dziesiątki … twoja Empatia także się
 * odpowiednio obniża" (s. 229). Rounded down, and never below zero — a
 * cyberpsycho rolls EMP checks on the bare die.
 */
export function empFromHumanity(humanityCurrent: number): number {
  return Math.max(0, Math.floor(humanityCurrent / HUMANITY_PER_EMP));
}

/**
 * The stats a Check actually uses. Only EMP ever differs, which is why this
 * returns the same object when nothing changed: the roll planner compares by
 * value, and an allocation per breakdown entry would be pure waste.
 */
export function effectiveCpredStats(stats: CpredStats, humanityCurrent: number): CpredStats {
  const emp = empFromHumanity(humanityCurrent);
  return emp === stats.emp ? stats : { ...stats, emp };
}

/** How far along the ladder of s. 232 this character is. */
export const CYBERPSYCHOSIS_LEVELS = [
  'none',
  'edge',
  'dissociative',
  'cyberpsychosis',
  'severe',
] as const;
export type CyberpsychosisLevel = (typeof CYBERPSYCHOSIS_LEVELS)[number];

export interface CyberpsychosisState {
  level: CyberpsychosisLevel;
  /** EMP the thresholds were read from — the current one, not the base. */
  emp: number;
  /** Short Polish name, for a chip on the sheet. */
  label: string;
  /** What the rulebook asks of the table at this rung. */
  note: string;
}

/**
 * „ZASADY CYBERPSYCHOZY" (s. 232), keyed on the *current* EMP. The bottom rung
 * needs Humanity as well, because EMP 0 with points left is a cyberpsycho the
 * player still plays, and EMP 0 below zero is one the GM takes over.
 */
export function cyberpsychosisFor(humanityCurrent: number): CyberpsychosisState {
  const emp = empFromHumanity(humanityCurrent);
  if (emp >= 3) {
    return { level: 'none', emp, label: 'Bez zaburzeń', note: 'Brak cyberpsychozy.' };
  }
  if (emp === 2) {
    return {
      level: 'edge',
      emp,
      label: 'Na granicy',
      note: 'Na granicy zaburzenia dysocjacyjnego — odegraj to.',
    };
  }
  if (emp === 1) {
    return {
      level: 'dissociative',
      emp,
      label: 'Dysocjacja',
      note: 'Zaburzenie dysocjacyjne, na granicy cyberpsychozy: co najmniej 3 symptomy z listy Hare’a.',
    };
  }
  if (humanityCurrent < 0) {
    return {
      level: 'severe',
      emp,
      label: 'Ostra cyberpsychoza',
      note: 'Człowieczeństwo poniżej zera — MG przejmuje kontrolę nad Postacią, dopóki nie wróci powyżej zera.',
    };
  }
  return {
    level: 'cyberpsychosis',
    emp,
    label: 'Cyberpsychoza',
    note: 'Cyberpsychoza: co najmniej 5 symptomów z listy Hare’a.',
  };
}

// ───────────────────────── sylwetka ze strony trzeciej ─────────────────────────

/**
 * The boxes drawn around the body on page three of the printed sheet (stage
 * 27c). Eight of them, exactly as the sheet prints: one Neural Link, one
 * Cyberaudio, and a right/left pair for eyes, arms and legs.
 *
 * A *place on the body*, which is a different question from the *family* the
 * catalogue puts a piece in. Cyberoptics tells you a thing goes in an eye;
 * only this says which one — and `cyberlimb` covers arms and legs alike, so
 * the family cannot answer even that much on its own.
 */
export const CYBERWARE_BODY_SLOTS = [
  'neural',
  'cyberaudio',
  'eyeRight',
  'eyeLeft',
  'armRight',
  'armLeft',
  'legRight',
  'legLeft',
] as const;
export type CyberwareBodySlot = (typeof CYBERWARE_BODY_SLOTS)[number];

export const CYBERWARE_BODY_SLOT_LABELS: Record<CyberwareBodySlot, string> = {
  neural: 'Sprzęg neuralny',
  cyberaudio: 'Cyberaudio',
  eyeRight: 'Prawe cyberoko',
  eyeLeft: 'Lewe cyberoko',
  armRight: 'Prawa cyberręka',
  armLeft: 'Lewa cyberręka',
  legRight: 'Prawa cybernoga',
  legLeft: 'Lewa cybernoga',
};

/** Etap 79d1 (B3): pudełko kończyny bez podstawy, w którym siedzi opcja. */
export const CYBERWARE_BIO_LIMB_LABELS: Partial<Record<CyberwareBodySlot, string>> = {
  armRight: 'Prawa ręka (biologiczna)',
  armLeft: 'Lewa ręka (biologiczna)',
  legRight: 'Prawa noga (biologiczna)',
  legLeft: 'Lewa noga (biologiczna)',
};

/** Which family belongs in which box. */
export const CYBERWARE_BODY_SLOT_TYPES: Record<CyberwareBodySlot, CyberwareType> = {
  neural: 'neuralware',
  cyberaudio: 'cyberaudio',
  eyeRight: 'cyberoptics',
  eyeLeft: 'cyberoptics',
  armRight: 'cyberlimb',
  armLeft: 'cyberlimb',
  legRight: 'cyberlimb',
  legLeft: 'cyberlimb',
};

export function isCyberwareBodySlot(value: unknown): value is CyberwareBodySlot {
  return typeof value === 'string' && (CYBERWARE_BODY_SLOTS as readonly string[]).includes(value);
}

/**
 * Boxes a family may be dropped into — what the sheet offers as a choice.
 * Empty for the four families that have no box at all and print as side lists.
 */
export function bodySlotsForType(type: CyberwareType): CyberwareBodySlot[] {
  return CYBERWARE_BODY_SLOTS.filter((slot) => CYBERWARE_BODY_SLOT_TYPES[slot] === type);
}

/**
 * Where a piece goes when nobody has said. Only the two families with exactly
 * one box get one: an eye and a limb are a genuine question („które oko?", the
 * one stage 23a deliberately left to the prose), and answering it by guessing
 * would put chrome in a leg the character does not have.
 */
export function defaultBodySlot(type: CyberwareType | undefined): CyberwareBodySlot | null {
  if (!type) return null;
  const slots = bodySlotsForType(type);
  return slots.length === 1 ? slots[0]! : null;
}

/** A row as the silhouette needs to see it: its family and its declared box. */
export interface CyberwarePlacement {
  type?: CyberwareType;
  bodySlot?: CyberwareBodySlot;
  /** Etap 76a: ręka czy noga. */
  limb?: CyberwareLimb;
  /** Etap 76a: rodzina, której gniazda wszczep zajmuje (Uchwyt → Sprzęg). */
  slotFamily?: CyberwareType;
  foundation?: boolean;
}

const LIMB_BODY_SLOTS: Record<Exclude<CyberwareLimb, 'any'>, readonly CyberwareBodySlot[]> = {
  arm: ['armRight', 'armLeft'],
  leg: ['legRight', 'legLeft'],
};

/**
 * Pudełka, w których ten wiersz (albo wpis) może siedzieć — etap 76a, w miejsce
 * `bodySlotsForType` wszędzie tam, gdzie wybiera się gniazdo. Liczy rodzinę
 * gniazd (`slotFamily`: Uchwyt podskórny w Sprzęgu) i `limb` (Pazury nie
 * wchodzą w nogę). Pusta lista — rodzina bez pudełka (strefy pod sylwetką).
 */
export function bodySlotsForRow(row: CyberwarePlacement): CyberwareBodySlot[] {
  const family = cyberwareSlotFamily(row);
  if (!family) return [];
  const slots = bodySlotsForType(family);
  if (family !== 'cyberlimb' || !row.limb || row.limb === 'any') return slots;
  const allowed = LIMB_BODY_SLOTS[row.limb];
  return slots.filter((slot) => allowed.includes(slot));
}

/** Czy wpis albo wiersz może stać w tym pudełku sylwetki (etap 76a). */
export function cyberwareFitsBodySlot(row: CyberwarePlacement, slot: CyberwareBodySlot): boolean {
  return bodySlotsForRow(row).includes(slot);
}

/**
 * Pudełko, w którym wiersz naprawdę stoi: wybrane, jeśli do niego pasuje,
 * a inaczej jedyne możliwe (Sprzęg, Cyberaudio). `null` — oko albo kończyna,
 * o których nikt jeszcze nie powiedział, gdzie są, albo rodzina bez pudełka.
 */
export function cyberwarePlacedSlot(row: CyberwarePlacement): CyberwareBodySlot | null {
  const options = bodySlotsForRow(row);
  if (row.bodySlot && options.includes(row.bodySlot)) return row.bodySlot;
  return options.length === 1 ? options[0]! : null;
}

/** The two boxes on the silhouette that are an arm. */
const CYBERARM_BODY_SLOTS: readonly CyberwareBodySlot[] = ['armRight', 'armLeft'];

/**
 * Does this body carry a cyberarm? The Brawling table asks: „BC 4 lub mniej
 * z cyberręką — 2k6" (s. 176), which is the one place the rules let hardware
 * move a character up a damage rung.
 *
 * Two conditions, both needed. `foundation` separates the arm itself from the
 * options screwed into it — a Big Knucks in a cyberarm shares its box and is
 * not an arm. `bodySlot` separates an arm from a leg, because both are
 * `cyberlimb` and only the placement on the silhouette (stage 27c) says which.
 * A foundation limb nobody has placed therefore grants nothing: the sheet
 * genuinely does not know whether it is an arm, and guessing would hand out
 * a damage rung on a leg.
 */
export function hasCyberarm(rows: readonly (CyberwarePlacement & { foundation?: boolean })[]) {
  return rows.some(
    (row) =>
      row.foundation === true &&
      row.bodySlot !== undefined &&
      CYBERARM_BODY_SLOTS.includes(row.bodySlot),
  );
}

/**
 * The four columns beside the silhouette on page three, in the sheet's order.
 * Everything that is not fitted to a named place on the body prints here.
 */
export const CYBERWARE_BODY_LISTS = [
  'internal',
  'external',
  'fashionware',
  'borgware',
] as const satisfies readonly CyberwareType[];
export type CyberwareBodyList = (typeof CYBERWARE_BODY_LISTS)[number];

export interface CyberwareBodyMap<T> {
  /** Rows fitted to each box; a box with none prints empty, as on paper. */
  slots: Record<CyberwareBodySlot, T[]>;
  /** The four side columns. */
  lists: Record<CyberwareBodyList, T[]>;
  /**
   * Eyes and limbs nobody has placed yet. They are *not* silently dropped into
   * a box — the sheet asks, because the answer is the player's.
   */
  unplaced: T[];
}

/**
 * Sorts a character's chrome onto page three.
 *
 * Family decides the destination, and a row with no family at all lands in
 * „Cyborgizacje wewnętrzne": that is where the sheet's own catch-all sits, and
 * rows written before stage 23a have no family to read.
 */
export function cyberwareBodyMap<T extends CyberwarePlacement>(
  rows: readonly T[],
): CyberwareBodyMap<T> {
  const slots = Object.fromEntries(CYBERWARE_BODY_SLOTS.map((slot) => [slot, [] as T[]])) as Record<
    CyberwareBodySlot,
    T[]
  >;
  const lists = Object.fromEntries(CYBERWARE_BODY_LISTS.map((list) => [list, [] as T[]])) as Record<
    CyberwareBodyList,
    T[]
  >;
  const unplaced: T[] = [];

  for (const row of rows) {
    // Etap 76a: rodzina gniazd, nie tabeli — Uchwyt podskórny stoi w Sprzęgu.
    const type = cyberwareSlotFamily(row);
    if (type && (CYBERWARE_BODY_LISTS as readonly CyberwareType[]).includes(type)) {
      lists[type as CyberwareBodyList].push(row);
      continue;
    }
    if (!type) {
      lists.internal.push(row);
      continue;
    }
    // A declared box wins, but only when it fits the row — a row that changed
    // family in the catalogue must not stay in a leg, and since 76a an arm
    // option must not sit in one either (`limb`).
    const slot = cyberwarePlacedSlot(row);
    if (slot) slots[slot].push(row);
    else unplaced.push(row);
  }

  return { slots, lists, unplaced };
}

// ───────────── kończyna biologiczna i gniazda z zewnątrz (etap 79d1) ─────────────

/**
 * Ile gniazd ma ręka albo noga biologiczna (B3, #91): jedną opcję oznaczoną
 * `bioLimb` (s. 364). Standardowa dłoń i stopa zajmują zero gniazd, więc
 * mieszczą się obok tej opcji bez osobnej reguły.
 */
export const CYBERWARE_BIO_LIMB_SLOTS = 1;

/** Pudełka kończyn — tylko one mają biologiczną wersję na jedną opcję. */
const LIMB_BOXES: readonly CyberwareBodySlot[] = ['armRight', 'armLeft', 'legRight', 'legLeft'];

export function isCyberwareLimbBox(slot: CyberwareBodySlot): boolean {
  return LIMB_BOXES.includes(slot);
}

/**
 * Czy to pudełko kończyny jest dziś biologiczne — bez cyberręki ani cybernogi
 * w nim. Wiersze to całe ciało albo sama rodzina, wszystko jedno.
 */
export function cyberwareIsBioBox(
  rows: readonly CyberwareInstallation[],
  slot: CyberwareBodySlot,
): boolean {
  return (
    isCyberwareLimbBox(slot) &&
    !rows.some((row) => row.foundation === true && cyberwarePlacedSlot(row) === slot)
  );
}

/**
 * Opcja siedząca w kończynie biologicznej: oznaczona `bioLimb` i postawiona
 * w pudełku kończyny bez podstawy. Taka opcja nie zajmuje gniazd cyberkończyn,
 * tylko jedyne miejsce ręki biologicznej.
 */
export function cyberwareInBioLimb(
  row: CyberwareInstallation,
  rows: readonly CyberwareInstallation[],
): boolean {
  if (row.foundation === true || row.bioLimb !== true) return false;
  const slot = cyberwarePlacedSlot(row);
  return slot !== null && cyberwareIsBioBox(rows, slot);
}

/**
 * Gniazda, które rodzinie dokładają wszczepy z innych rodzin (B5, #93) —
 * największa wartość, bo System nasłuchowy ma się jeden (s. 366).
 */
export function cyberwareExtraSlots(
  rows: readonly CyberwareInstallation[],
  type: CyberwareType,
): number {
  return rows.reduce(
    (best, row) =>
      row.extraSlotsFamily === type && (row.extraSlots ?? 0) > best ? row.extraSlots! : best,
    0,
  );
}

/** Room left in one family of cyberware — what the sheet prints as „3 / 4". */
export interface CyberwareCapacity {
  type: CyberwareType;
  label: string;
  /** Slots the foundations give, or the 7-piece pool limit. */
  capacity: number;
  used: number;
  /** True for the families the rulebook caps by piece count, not by slot. */
  pool: boolean;
  /** Options installed with no base piece to sit in („brak cyberoka"). */
  missingFoundation: boolean;
  /**
   * The same arithmetic done again per box on the silhouette (stage 27c), for
   * the families that have boxes — so „Cyberkończyny 2 / 8" can finally say
   * *which* limb the two are in.
   *
   * Absent for the families with no box at all (Cybermoda, Borgizacje…).
   * Present but possibly all-zero for the others: an empty right arm is a real
   * answer and the sheet prints it, exactly as page three prints empty boxes.
   */
  places?: CyberwarePlaceCapacity[];
  /**
   * Eyes and limbs nobody has assigned a box to. They still count in the family
   * total above — they are in the body — but no box can account for them, so a
   * per-limb sum that ignored them would quietly disagree with the family row.
   */
  unplaced?: number;
  /**
   * Etap 76a, tylko Cybersynapsy: „Gniazda czipów: N / M". `capacity` to
   * zamontowane Gniazda czipów (plus wbudowane, dziś zero), `used` — czipy.
   * Brak pola, gdy w ciele nie ma ani Gniazda, ani czipu.
   */
  chips?: { capacity: number; used: number };
}

/** Slot arithmetic inside one box on the silhouette („prawa cyberręka"). */
export interface CyberwarePlaceCapacity {
  slot: CyberwareBodySlot;
  label: string;
  capacity: number;
  used: number;
  /** An option in this box with no base piece in the same box. */
  missingFoundation: boolean;
  /** Etap 79d1 (B3): ręka albo noga biologiczna z opcją — jedno miejsce. */
  bio?: boolean;
}

/**
 * Slot arithmetic, per family **and** — since 22.08 — per box on the silhouette.
 *
 * Stage 23a counted per family only, because asking „which eye?" on every
 * install was friction the table did not want, and two eyes giving six slots
 * made the question rarely matter. Stage 27c then made the sheet ask anyway
 * (the silhouette has boxes), so the answer was already in the data and only
 * the arithmetic still ignored it: „Cyberkończyny 2 / 8" would not say whether
 * both options sat in the same arm.
 *
 * The family row stays the headline — it is what the rulebook's Humanity ledger
 * is written against, and it is the number that must not silently change. The
 * per-box breakdown rides alongside in `places`, with everything nobody has
 * placed counted once in `unplaced`, so the two views always add up.
 */
export function cyberwareCapacity(rows: readonly CyberwareInstallation[]): CyberwareCapacity[] {
  return CYBERWARE_TYPES.flatMap<CyberwareCapacity>((type) => {
    // Etap 76a: rodzina gniazd — Uchwyt podskórny liczy się w Cybersynapsach.
    const family = rows.filter((row) => cyberwareSlotFamily(row) === type);
    if (family.length === 0) return [];
    const pool = CYBERWARE_POOL_TYPES.includes(type);
    if (pool) {
      return [
        {
          type,
          label: CYBERWARE_TYPE_LABELS[type],
          capacity: CYBERWARE_POOL_LIMIT,
          used: family.length,
          pool: true,
          missingFoundation: false,
        },
      ];
    }
    const foundations = family.filter((row) => row.foundation === true);
    const options = family.filter((row) => row.foundation !== true);
    // Tylko rodziny z WIĘCEJ niż jednym pudełkiem — „które oko?" i „która ręka?".
    // Cybersynapsy i Cyberaudio mają po jednym, więc rozbicie powtarzałoby tam
    // wiersz rodziny co do liczby i byłoby samym szumem.
    const boxes = bodySlotsForType(type);
    const perBox = boxes.length > 1;
    const chips = cyberwareChipSockets(family);
    // Etap 79d1: ręka biologiczna z opcją ma swoje jedno miejsce (B3), a System
    // nasłuchowy dokłada gniazda cyberaudio — o ile jest zestaw (B5).
    const bioBoxes = boxes.filter(
      (slot) =>
        cyberwareIsBioBox(family, slot) && options.some((row) => cyberwarePlacedSlot(row) === slot),
    );
    const extra = foundations.length > 0 ? cyberwareExtraSlots(rows, type) : 0;
    const homeless = options.filter((row) => !cyberwareInBioLimb(row, family));
    return [
      {
        type,
        label: CYBERWARE_TYPE_LABELS[type],
        capacity:
          foundations.reduce((sum, row) => sum + (row.slots ?? 0), 0) +
          extra +
          bioBoxes.length * CYBERWARE_BIO_LIMB_SLOTS,
        used: options.reduce((sum, row) => sum + cyberwareSlotsTaken(row), 0),
        pool: false,
        missingFoundation:
          CYBERWARE_FOUNDATION_TYPES.includes(type) &&
          homeless.length > 0 &&
          foundations.length === 0,
        ...(perBox
          ? {
              places: boxes.map((slot) => {
                const here = family.filter((row) => cyberwarePlacedSlot(row) === slot);
                const base = here.filter((row) => row.foundation === true);
                const opts = here.filter((row) => row.foundation !== true);
                const bio = base.length === 0 && bioBoxes.includes(slot);
                return {
                  slot,
                  label: CYBERWARE_BODY_SLOT_LABELS[slot],
                  capacity: bio
                    ? CYBERWARE_BIO_LIMB_SLOTS
                    : base.reduce((sum, row) => sum + (row.slots ?? 0), 0),
                  used: opts.reduce((sum, row) => sum + cyberwareSlotsTaken(row), 0),
                  missingFoundation:
                    base.length === 0 && opts.some((row) => !cyberwareInBioLimb(row, family)),
                  ...(bio ? { bio: true } : {}),
                };
              }),
              unplaced: family.filter((row) => cyberwarePlacedSlot(row) === null).length,
            }
          : {}),
        ...(type === 'neuralware' && (chips.capacity > 0 || chips.used > 0) ? { chips } : {}),
      },
    ];
  });
}

/**
 * Gniazda modyfikacji, które opcja zajmuje. Czip nie zajmuje żadnego — siedzi
 * w Gnieździe czipów (decyzja MG z 02.12), więc liczy się wyłącznie w `chips`.
 */
export function cyberwareSlotsTaken(row: Pick<CyberwareInstallation, 'chip' | 'slotCost'>): number {
  return row.chip === true ? 0 : (row.slotCost ?? 1);
}

/**
 * Miejsca na czipy w tym ciele: zamontowane Gniazda czipów (plus wbudowane
 * w Sprzęg — dziś zero, `CYBERWARE_NEURAL_BUILTIN_CHIP_SOCKETS`) i czipy,
 * które w nich siedzą.
 */
export function cyberwareChipSockets(rows: readonly CyberwareInstallation[]): {
  capacity: number;
  used: number;
} {
  const links = rows.filter((row) => row.foundation === true && row.type === 'neuralware').length;
  const sockets = rows.reduce((sum, row) => sum + (row.chipSockets ?? 0), 0);
  return {
    capacity: links * CYBERWARE_NEURAL_BUILTIN_CHIP_SOCKETS + sockets,
    used: rows.filter((row) => row.chip === true).length,
  };
}

// ───────────────────── okna sylwetki (etap 76a) ─────────────────────

/** Okno na stronie „Cyborgizacje": pudełko sylwetki albo strefa pod nią. */
export type CyberwareWindowId = CyberwareBodySlot | CyberwareBodyList;

/** Strefy dla rodzin bez miejsca na ciele (etap 76, rozstrzygnięcie do słowa MG). */
export const CYBERWARE_ZONE_LABELS: Record<CyberwareBodyList, string> = {
  internal: 'Wnętrze ciała',
  external: 'Pod skórą',
  fashionware: 'Cybermoda',
  borgware: 'Borgizacje',
};

/** Bliźniacze pudełka wszczepów parowanych. */
const PAIRED_BODY_SLOTS: Partial<Record<CyberwareBodySlot, CyberwareBodySlot>> = {
  eyeRight: 'eyeLeft',
  eyeLeft: 'eyeRight',
  legRight: 'legLeft',
  legLeft: 'legRight',
};

/** Co okno musi wiedzieć o wierszu — reszta (`T`) jedzie do karty bez zmian. */
export type CyberwareWindowRow = CyberwareInstallation & {
  name?: string;
  compendiumId?: string;
};

export interface CyberwareWindowItem<T> {
  row: T;
  /** Kratki, które zajmuje — `slotCost`, co najmniej jedna. */
  span: number;
  /** Wszczep parowany bez drugiej sztuki w bliźniaczym oku albo nodze. */
  unpaired: boolean;
}

export interface CyberwareBodyWindow<T> {
  id: CyberwareWindowId;
  kind: 'place' | 'zone';
  label: string;
  /** Rodzina, której gniazda liczy to okno. */
  family: CyberwareType;
  /** Podstawy w nagłówku okna (Cyberręka); w strefach zawsze pusto. */
  foundations: T[];
  /** Wszczepy w kratkach, w kolejności karty. */
  items: CyberwareWindowItem<T>[];
  /** Wszczepy za 0 gniazd (dłoń, pokrycie) — pasek pod kratkami, nie kratka. */
  strip: CyberwareWindowItem<T>[];
  /**
   * Kratki: gniazda podstaw w tym pudełku, w strefie limit sztuk (7). `null` —
   * Borgizacje, które nie mają ani podstawy, ani limitu, więc i kratek.
   */
  capacity: number | null;
  /** Zajęte kratki (suma `span`), w strefie liczba sztuk. */
  used: number;
  /** Wolne kratki („+"). */
  free: number;
  /** Zajęte ponad pojemność — kratki rysowane na czerwono. */
  overflow: number;
  /** Opcje w pudełku bez podstawy — „nie ma w czym". */
  missingFoundation: boolean;
  /** Etap 79d1 (B3): ręka albo noga biologiczna z opcją `bioLimb`. */
  bio?: boolean;
  /** Tylko Sprzęg neuralny: rząd „Gniazda czipów" — kratka na każde Gniazdo. */
  chips?: {
    capacity: number;
    items: CyberwareWindowItem<T>[];
    free: number;
    overflow: number;
  };
}

export interface CyberwareBodyWindows<T> {
  /** Osiem pudełek sylwetki, potem cztery strefy — w stałej kolejności. */
  windows: CyberwareBodyWindow<T>[];
  /** Oko albo kończyna bez wybranego miejsca — pasek „Bez miejsca". */
  unplaced: CyberwareWindowItem<T>[];
}

/**
 * Strona „Cyborgizacje" jako okna części ciała (etap 76).
 *
 * Każdy wiersz trafia **dokładnie raz**: do nagłówka okna (podstawa), do
 * kratek, do paska za 0 gniazd, do rzędu czipów Sprzęgu, do strefy albo do
 * paska „Bez miejsca". Rozkład robi `cyberwareBodyMap`, a liczby (pojemność,
 * zajęte, brak podstawy) pochodzą z `cyberwareCapacity` — okno ich nie liczy
 * drugi raz, więc karta i odmowa montażu nie mogą się rozjechać.
 */
export function cyberwareBodyWindows<T extends CyberwareWindowRow>(
  rows: readonly T[],
): CyberwareBodyWindows<T> {
  const map = cyberwareBodyMap(rows);
  const capacity = cyberwareCapacity(rows);
  const familyOf = (type: CyberwareType) => capacity.find((row) => row.type === type);
  const item = (row: T, unpaired = false): CyberwareWindowItem<T> => ({
    row,
    span: Math.max(1, cyberwareSlotsTaken(row)),
    unpaired,
  });
  const sameThing = (a: T, b: T) =>
    a.compendiumId !== undefined ? a.compendiumId === b.compendiumId : a.name === b.name;

  const windows: CyberwareBodyWindow<T>[] = [];
  for (const slot of CYBERWARE_BODY_SLOTS) {
    const type = CYBERWARE_BODY_SLOT_TYPES[slot];
    const here = map.slots[slot];
    const family = familyOf(type);
    const place = family?.places?.find((row) => row.slot === slot);
    const numbers = place ?? family;
    const twin = PAIRED_BODY_SLOTS[slot];
    const unpaired = (row: T) =>
      row.paired === true &&
      twin !== undefined &&
      !map.slots[twin].some((other) => sameThing(row, other));
    const foundations = here.filter((row) => row.foundation === true);
    const options = here.filter((row) => row.foundation !== true);
    const chipRows = options.filter((row) => row.chip === true);
    const items = options
      .filter((row) => row.chip !== true && cyberwareSlotsTaken(row) > 0)
      .map((row) => item(row, unpaired(row)));
    const strip = options
      .filter((row) => row.chip !== true && cyberwareSlotsTaken(row) === 0)
      .map((row) => item(row, unpaired(row)));
    const cap = numbers?.capacity ?? 0;
    const used = numbers?.used ?? 0;
    const chips = family?.chips ?? { capacity: 0, used: 0 };
    const bio = place?.bio === true;
    windows.push({
      id: slot,
      kind: 'place',
      label: bio
        ? (CYBERWARE_BIO_LIMB_LABELS[slot] ?? CYBERWARE_BODY_SLOT_LABELS[slot])
        : CYBERWARE_BODY_SLOT_LABELS[slot],
      ...(bio ? { bio: true } : {}),
      family: type,
      foundations,
      items,
      strip,
      capacity: cap,
      used,
      free: Math.max(0, cap - used),
      overflow: Math.max(0, used - cap),
      missingFoundation: numbers?.missingFoundation ?? false,
      ...(slot === 'neural'
        ? {
            chips: {
              capacity: chips.capacity,
              items: chipRows.map((row) => item(row)),
              free: Math.max(0, chips.capacity - chips.used),
              overflow: Math.max(0, chips.used - chips.capacity),
            },
          }
        : {}),
    });
  }
  for (const zone of CYBERWARE_BODY_LISTS) {
    const here = map.lists[zone];
    const family = familyOf(zone);
    const bounded = CYBERWARE_POOL_TYPES.includes(zone);
    // Strefa liczy sztuki, nie gniazda — każda zajmuje jedną kratkę. Wiersz
    // bez rodziny (sprzed 23a) stoi we „Wnętrzu ciała", ale rodziny nie ma,
    // więc `cyberwareCapacity` go nie liczy; okno dolicza go do zajętych.
    const used = bounded ? Math.max(family?.used ?? 0, here.length) : here.length;
    const cap = bounded ? CYBERWARE_POOL_LIMIT : null;
    windows.push({
      id: zone,
      kind: 'zone',
      label: CYBERWARE_ZONE_LABELS[zone],
      family: zone,
      foundations: [],
      items: here.map((row) => ({ row, span: 1, unpaired: false })),
      strip: [],
      capacity: cap,
      used,
      free: cap === null ? 0 : Math.max(0, cap - used),
      overflow: cap === null ? 0 : Math.max(0, used - cap),
      missingFoundation: false,
    });
  }
  return { windows, unplaced: map.unplaced.map((row) => item(row)) };
}

/**
 * Co montuje „+" w oknie sylwetki (etap 76c): podstawę w pustym pudełku, opcję
 * w wolnej kratce, czip w wolnym Gnieździe czipów albo samo Gniazdo czipów,
 * gdy rząd czipów jest pusty. W strefie (wnętrze, pod skórą…) liczy się tylko
 * rodzina, więc rodzaj nie ma tam znaczenia.
 */
export const CYBERWARE_INSTALL_KINDS = ['foundation', 'option', 'chip', 'chipSocket'] as const;
export type CyberwareInstallKind = (typeof CYBERWARE_INSTALL_KINDS)[number];

/** Miejsce, które kliknięto: okno sylwetki i rodzaj kratki. */
export interface CyberwareInstallSpot {
  window: CyberwareWindowId;
  kind: CyberwareInstallKind;
}

/**
 * Czy wpis Kompendium pasuje do klikniętego „+" — filtr listy montażu.
 *
 * Pudełko sylwetki pyta o to samo, o co serwer przy `bodySlot`
 * (`cyberwareFitsBodySlot`: rodzina gniazd i `limb`), a do tego o rodzaj
 * kratki. **Pojemności nie sprawdza**: wpis za trzy gniazda przy jednym wolnym
 * zostaje na liście, a odmowę (`NO_SLOTS_HERE`) mówi serwer — lista, która by
 * go chowała, nie powiedziałaby, dlaczego go nie ma.
 */
export function cyberwareFitsSpot(entry: CyberwareSlotFields, spot: CyberwareInstallSpot): boolean {
  if (!isCyberwareBodySlot(spot.window)) return cyberwareSlotFamily(entry) === spot.window;
  if (!cyberwareFitsBodySlot(entry, spot.window)) return false;
  switch (spot.kind) {
    case 'foundation':
      // Etap 79d1 (B3): w pustą kończynę wchodzi też opcja „jedyna w ręce
      // biologicznej” (Pazury) — „+” pustego pudełka ją pokazuje.
      return (
        entry.foundation === true || (entry.bioLimb === true && isCyberwareLimbBox(spot.window))
      );
    case 'option':
      return entry.foundation !== true && entry.chip !== true;
    case 'chip':
      return entry.chip === true;
    case 'chipSocket':
      return entry.foundation !== true && (entry.chipSockets ?? 0) > 0;
  }
}

/** „Prawa cyberręka", „Wnętrze ciała", „Gniazda czipów" — pasek montażu w Kompendium. */
export function cyberwareSpotLabel(spot: CyberwareInstallSpot): string {
  if (spot.kind === 'chip') return 'Gniazda czipów';
  if (spot.kind === 'chipSocket') return 'Sprzęg neuralny — Gniazdo czipów';
  return isCyberwareBodySlot(spot.window)
    ? CYBERWARE_BODY_SLOT_LABELS[spot.window]
    : CYBERWARE_ZONE_LABELS[spot.window];
}

/** Pudełko, które „+" wysyła z montażem (`bodySlot`) — strefy go nie mają. */
export function cyberwareSpotBodySlot(spot: CyberwareInstallSpot): CyberwareBodySlot | undefined {
  return isCyberwareBodySlot(spot.window) ? spot.window : undefined;
}

/**
 * The Humanity a freshly installed piece costs. `rolled` is the sum of the
 * notation's dice; a flat entry passes its own number. Halving happens here so
 * the „zaokrąglij w górę" of the tables lives in exactly one place.
 */
export function resolveHumanityLoss(rolled: number, halved: boolean): number {
  const loss = halved ? Math.ceil(rolled / 2) : rolled;
  return Math.max(0, loss);
}

/** The two therapies of s. 230 — a week of work each, rolled by a Medtech. */
export const HUMANITY_THERAPIES = ['ordinary', 'extreme'] as const;
export type HumanityTherapy = (typeof HUMANITY_THERAPIES)[number];

export interface HumanityTherapyDefinition {
  label: string;
  /** What the patient gets back. */
  notation: string;
  /** Medical Tech DV the week is judged by (the GM rolls it, or waives it). */
  dv: number;
  /** Price of the therapy itself, in eddies (charged from stage 23b). */
  cost: number;
}

/** Cennik domowy (etap 47a): tydzień terapii kosztuje dwa razy tyle co w podręczniku. */
const THERAPY_PRICE_SCALE = 2;

export const HUMANITY_THERAPY_DEFINITIONS: Record<HumanityTherapy, HumanityTherapyDefinition> = {
  ordinary: {
    label: 'Zwykła utrata Człowieczeństwa',
    notation: '2k6',
    dv: 15,
    cost: 500 * THERAPY_PRICE_SCALE,
  },
  extreme: {
    label: 'Ekstremalna utrata Człowieczeństwa',
    notation: '4k6',
    dv: 17,
    cost: 1000 * THERAPY_PRICE_SCALE,
  },
};

export function isHumanityTherapy(value: unknown): value is HumanityTherapy {
  return typeof value === 'string' && (HUMANITY_THERAPIES as readonly string[]).includes(value);
}

/* ------------------------------------------------------------------ *
 * Czy jest gdzie to wszczepić, i kto trzyma skalpel (s. 111, s. 226)
 * ------------------------------------------------------------------ */

/**
 * Powody, dla których operacja się nie odbędzie — wszystkie ze strony 111.
 *
 * Do 04.09.2026 były wyłącznie ostrzeżeniem: `cyberwareCapacity` liczyło
 * `missingFoundation` i zajęte gniazda, karta rysowała czerwony chip, a montaż
 * i tak wchodził. Trzy kody, bo podręcznik stawia trzy różne warunki: opcja
 * potrzebuje podstawy, podstawa ma skończoną liczbę gniazd, a rodziny bez
 * podstawy mają limit sztuk („tylko 7 cyborgizacji").
 */
export const CYBERWARE_INSTALL_REFUSALS = [
  'MISSING_FOUNDATION',
  'NO_SLOTS',
  'POOL_FULL',
  'NO_SLOTS_HERE',
  'PLACE_TAKEN',
  'NO_CHIP_SOCKET',
  'BIO_LIMB_FULL',
  'CRITICAL_INJURY',
  'SPEEDWARE_TAKEN',
] as const;
export type CyberwareInstallRefusal = (typeof CYBERWARE_INSTALL_REFUSALS)[number];

export function isCyberwareInstallRefusal(value: unknown): value is CyberwareInstallRefusal {
  return (
    typeof value === 'string' && (CYBERWARE_INSTALL_REFUSALS as readonly string[]).includes(value)
  );
}

export const CYBERWARE_INSTALL_REFUSAL_MESSAGES: Record<CyberwareInstallRefusal, string> = {
  MISSING_FOUNDATION:
    'Nie ma w co tego wszczepić — ta rodzina wymaga najpierw cyborgizacji podstawowej (s. 111).',
  NO_SLOTS: 'Brak wolnych gniazd modyfikacji w tej rodzinie (s. 111).',
  POOL_FULL: `Ciało mieści tylko ${CYBERWARE_POOL_LIMIT} cyborgizacji tej rodziny (s. 111).`,
  NO_SLOTS_HERE: 'W tym miejscu na ciele nie ma wolnych gniazd (s. 111).',
  PLACE_TAKEN: 'To miejsce na ciele ma już cyborgizację podstawową.',
  NO_CHIP_SOCKET: 'Brak wolnego Gniazda czipów — jedno Gniazdo mieści jeden czip.',
  BIO_LIMB_FULL: 'Ręka albo noga biologiczna mieści tylko jedną cyborgizację (s. 364).',
  CRITICAL_INJURY:
    'W tym miejscu jest Rana Krytyczna — najpierw trzeba ją wyleczyć, potem wszczepiać (s. 110, 222).',
  SPEEDWARE_TAKEN:
    'W ciele jest już dopalacz prędkości innego rodzaju — naraz można mieć tylko jeden (s. 359).',
};

/**
 * Rany Krytyczne, które zamykają pudełko sylwetki dla montażu (G8, s. 110:
 * chromu nie wszczepia się w część ciała z raną, która jej dotyczy; s. 222:
 * najpierw leczenie, potem cyborgizacja).
 *
 * Rana na karcie nie ma strony, więc ręka blokuje **obie** ręce, noga obie
 * nogi, oko oba oczy (decyzja MG z 04.12, etap 79d). Rana spoza tabeli (MG
 * wpisał własną) niczego nie blokuje — tabela patrzy na `id` wpisu ran.
 */
export const CYBERWARE_INJURY_BOXES: Readonly<Record<string, readonly CyberwareBodySlot[]>> = {
  'injury.body-odcieta-reka': ['armRight', 'armLeft'],
  'injury.body-odcieta-dlon': ['armRight', 'armLeft'],
  'injury.body-zlamana-reka': ['armRight', 'armLeft'],
  'injury.body-strzaskane-palce': ['armRight', 'armLeft'],
  'injury.body-zlamana-noga': ['legRight', 'legLeft'],
  'injury.body-odcieta-noga': ['legRight', 'legLeft'],
  'injury.head-utrata-oka': ['eyeRight', 'eyeLeft'],
  'injury.head-uraz-oka': ['eyeRight', 'eyeLeft'],
  'injury.head-uraz-ucha': ['cyberaudio'],
  'injury.head-urwane-ucho': ['cyberaudio'],
  'injury.head-uraz-mozgu': ['neural'],
};

/** Czy któraś z ran zamyka to pudełko dla montażu (G8). */
export function cyberwareInjuryBlocks(
  injuries: readonly { id: string }[],
  bodySlot: CyberwareBodySlot,
): boolean {
  return injuries.some((injury) => CYBERWARE_INJURY_BOXES[injury.id]?.includes(bodySlot) === true);
}

/** „w prawej cyberręce" — miejscownik pudełka, do zdań odmowy (etap 76a). */
export const CYBERWARE_BODY_SLOT_LOCATIVE: Record<CyberwareBodySlot, string> = {
  neural: 'w Sprzęgu neuralnym',
  cyberaudio: 'w zestawie cyberaudio',
  eyeRight: 'w prawym cyberoku',
  eyeLeft: 'w lewym cyberoku',
  armRight: 'w prawej cyberręce',
  armLeft: 'w lewej cyberręce',
  legRight: 'w prawej cybernodze',
  legLeft: 'w lewej cybernodze',
};

/**
 * Etap 84a: nazwanie brakującej podstawy wprost, bez tautologii miejscownika
 * („W Sprzęgu neuralnym nie ma cyborgizacji podstawowej”).
 */
const MISSING_FOUNDATION_MESSAGES: Record<CyberwareBodySlot, string> = {
  neural: 'Brak podstawy: Sprzęg neuralny — najpierw wszczep Sprzęg neuralny (s. 111).',
  cyberaudio: 'Brak podstawy: Zestaw cyberaudio — najpierw wszczep Zestaw cyberaudio (s. 111).',
  eyeRight: 'W prawym oku nie ma Cyberoka — najpierw wszczep Cyberoko (s. 111).',
  eyeLeft: 'W lewym oku nie ma Cyberoka — najpierw wszczep Cyberoko (s. 111).',
  armRight: 'W prawej ręce nie ma Cyberręki — najpierw wszczep Cyberrękę (s. 111).',
  armLeft: 'W lewej ręce nie ma Cyberręki — najpierw wszczep Cyberrękę (s. 111).',
  legRight: 'W prawej nodze nie ma Cybernogi — najpierw wszczep Cybernogę (s. 111).',
  legLeft: 'W lewej nodze nie ma Cybernogi — najpierw wszczep Cybernogę (s. 111).',
};

/**
 * Zdanie odmowy — z miejscem, gdy montaż szedł w konkretne pudełko
 * („W prawej cyberręce nie ma wolnych gniazd").
 */
export function cyberwareInstallRefusalMessage(
  refusal: CyberwareInstallRefusal,
  bodySlot?: CyberwareBodySlot,
): string {
  if (!bodySlot) return CYBERWARE_INSTALL_REFUSAL_MESSAGES[refusal];
  if (refusal === 'MISSING_FOUNDATION') {
    return MISSING_FOUNDATION_MESSAGES[bodySlot];
  }
  const where = CYBERWARE_BODY_SLOT_LOCATIVE[bodySlot];
  const capital = where.charAt(0).toUpperCase() + where.slice(1);
  if (refusal === 'NO_SLOTS_HERE') return `${capital} nie ma wolnych gniazd (s. 111).`;
  if (refusal === 'PLACE_TAKEN') return `${capital} jest już cyborgizacja podstawowa.`;
  return CYBERWARE_INSTALL_REFUSAL_MESSAGES[refusal];
}

/**
 * Czy to ciało przyjmie jeszcze tę cyborgizację?
 *
 * Ta sama arytmetyka, którą `cyberwareCapacity` rysuje na karcie. Bez
 * `bodySlot` liczona **na rodzinie** — zwykły montaż z Kompendium nie wie
 * jeszcze, które oko. Z `bodySlot` (etap 76a: „+" w oknie „Prawa cyberręka")
 * dochodzi to samo pytanie **w tym pudełku**: czy jest w nim podstawa
 * (`MISSING_FOUNDATION`), czy nie stoi w nim już inna (`PLACE_TAKEN`, przy
 * montażu podstawy) i czy zostały w nim gniazda (`NO_SLOTS_HERE`). Że wpis
 * w ogóle pasuje do pudełka (`cyberwareFitsBodySlot`), sprawdza wołający —
 * to błąd żądania, a nie zasada, którą MG może przejść.
 *
 * Czip (etap 76a) nie zajmuje gniazd Sprzęgu, tylko Gniazdo czipów:
 * `NO_CHIP_SOCKET`, gdy wszystkie są zajęte (albo żadnego nie ma).
 *
 * Wpis bez rodziny nie jest odmawiany. Wiersze sprzed etapu 23a rodziny nie
 * mają, a odmowa oparta na brakującym polu blokowałaby import podręcznika
 * zamiast pilnować zasady.
 */
export function cyberwareInstallRefusal(
  // Etap 79f (G5): nazwa i wpis wiersza — po nich odmowa drugiego dopalacza.
  rows: readonly (CyberwareInstallation & { name?: string; compendiumId?: string })[],
  entry: CyberwareSlotFields & { name?: string; id?: string },
  bodySlot?: CyberwareBodySlot,
  /** Etap 79d1 (G8): Rany Krytyczne pacjenta — zamykają swoje pudełka. */
  injuries: readonly { id: string }[] = [],
): CyberwareInstallRefusal | null {
  const type = cyberwareSlotFamily(entry);
  if (!type) return null;
  if (bodySlot && cyberwareInjuryBlocks(injuries, bodySlot)) return 'CRITICAL_INJURY';
  // Etap 79f (G5, PRZ-05): drugi rodzaj dopalacza prędkości — po nazwie i wpisie.
  if (cpredChromeSpeedwareClash(rows, entry)) return 'SPEEDWARE_TAKEN';
  const family = rows.filter((row) => cyberwareSlotFamily(row) === type);
  if (CYBERWARE_POOL_TYPES.includes(type)) {
    return family.length >= CYBERWARE_POOL_LIMIT ? 'POOL_FULL' : null;
  }
  // Borgizacja jest podstawą sama dla siebie: nie ma czego zajmować ani czym
  // się podeprzeć, więc jedyne, co ją ogranicza, to Człowieczeństwo i cena.
  if (!CYBERWARE_FOUNDATION_TYPES.includes(type)) return null;
  const here = bodySlot ? family.filter((row) => cyberwarePlacedSlot(row) === bodySlot) : [];
  // Podstawa wchodzi zawsze: to ona dopiero tworzy gniazda, więc nie ma ich
  // sobie czym zająć. Druga cyberręka jest legalna i musi być — sylwetka ma
  // dwa pudełka. Ale nie dwie w jednym (etap 76a).
  if (entry.foundation) {
    return bodySlot && here.some((row) => row.foundation === true) ? 'PLACE_TAKEN' : null;
  }
  const cost = cyberwareSlotsTaken(entry);
  const optionsHere = here.filter((row) => row.foundation !== true);
  const usedHere = optionsHere.reduce((sum, row) => sum + cyberwareSlotsTaken(row), 0);
  // Etap 79d1 (B3, #91): ręka albo noga biologiczna przyjmuje jedną opcję
  // `bioLimb` (s. 364) — bez żadnej cyberkończyny w ciele.
  if (bodySlot && entry.chip !== true && cyberwareIsBioBox(family, bodySlot)) {
    if (entry.bioLimb !== true) return 'MISSING_FOUNDATION';
    return usedHere + cost > CYBERWARE_BIO_LIMB_SLOTS ? 'BIO_LIMB_FULL' : null;
  }
  const foundations = family.filter((row) => row.foundation === true);
  if (foundations.length === 0) return 'MISSING_FOUNDATION';
  if (entry.chip === true) {
    const chips = cyberwareChipSockets(family);
    return chips.used + 1 > chips.capacity ? 'NO_CHIP_SOCKET' : null;
  }
  // Etap 79d1 (B5, #93): System nasłuchowy dokłada gniazda cyberaudio.
  const extra = cyberwareExtraSlots(rows, type);
  if (bodySlot) {
    const base = here.filter((row) => row.foundation === true);
    if (base.length === 0) return 'MISSING_FOUNDATION';
    const single = bodySlotsForType(type).length === 1;
    const capacityHere =
      base.reduce((sum, row) => sum + (row.slots ?? 0), 0) + (single ? extra : 0);
    if (usedHere + cost > capacityHere) return 'NO_SLOTS_HERE';
  }
  // Rodzina liczy gniazda podstaw; opcje w kończynach biologicznych mają swoje
  // jedyne miejsce i gniazd cyberkończyn nie zajmują.
  const capacity = foundations.reduce((sum, row) => sum + (row.slots ?? 0), 0) + extra;
  const used = family
    .filter((row) => row.foundation !== true && !cyberwareInBioLimb(row, family))
    .reduce((sum, row) => sum + cyberwareSlotsTaken(row), 0);
  return used + cost > capacity ? 'NO_SLOTS' : null;
}

/**
 * „Nie możesz sam sobie wszczepić cyborgizacji, chyba że jest to cyborgizacja
 * dostępna w galerii" (s. 226) — jedyne miejsce, w którym miejsce montażu
 * decyduje o czymś innym niż PT i cena.
 */
export const CYBERWARE_SELF_INSTALL: CyberwareInstall = 'gallery';

export function cyberwareAllowsSelfInstall(install: CyberwareInstall | undefined): boolean {
  return install === undefined || install === 'none' || install === CYBERWARE_SELF_INSTALL;
}

/**
 * Czy montaż tego wpisu wymaga Testu montażu, gdy zleca go gracz (decyzja MG
 * z 24.10.2026). Gracz wszczepia wyłącznie z Testem — Medykiem z karty albo
 * prośbą do Medyka drużyny; montaż bez Testu (i ripperdoc MG) zostaje MG.
 * Chip „Bez operacji" nie ma PT, więc nie ma czego zdawać, a wpis bez miejsca
 * montażu to wiersz sprzed etapu 23a — odmowa na brakującym polu blokowałaby
 * import zamiast pilnować zasady.
 */
export function cyberwareNeedsSurgeon(install: CyberwareInstall | undefined): boolean {
  return install !== undefined && CYBERWARE_INSTALL_DV[install] !== null;
}

/**
 * Sufit liczby, którą MG wpisuje za ripperdoca. Najlepszy chirurg podręcznika
 * ma TECHNIKĘ 8 i Chirurgię 10, więc osiemnaście jest granicą tego, co da się
 * uzasadnić kartą; dwadzieścia zostawia MG margines na modyfikatory sceny.
 */
export const CYBERWARE_SURGEON_SKILL_MAX = 20;

/**
 * Ripperdoc z ulicy, jakiego okno montażu proponuje z góry: TECHNIKA 6 +
 * Chirurgia 6. Klinikę (PT 15) trafia w siedmiu przypadkach na dziesięć —
 * dość pewnie, żeby MG nie musiał tej liczby ruszać przy każdym wszczepie,
 * i nie tak pewnie, żeby Test był formalnością.
 */
export const CYBERWARE_SURGEON_SKILL_DEFAULT = 12;
