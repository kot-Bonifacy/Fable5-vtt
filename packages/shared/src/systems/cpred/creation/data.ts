import { ROLE_RANK_MIN } from '../sheet/limits.js';
import type { CpredRegistry } from '../sheet/registry.js';
import { CPRED_STAT_IDS, type CpredStatId } from '../stats.js';

/**
 * Character creation (stage 25a) — the mechanical half of the wizard.
 *
 * Everything the rules say lives in `cpred/creation.json` (Role stat templates,
 * Role skill lists, pools and limits) — the sample in `data/public` and the
 * imported set in `data/private` — and is replayed here; this module holds the
 * arithmetic and the refusals, never a table.
 *
 * Two of the book's three methods are implemented, by the GM's decision:
 *
 *  - **Krawędziarz** („Na skróty") rolls 1d10 per stat and reads the value out
 *    of the Role's template column, then spends the skill pool on the twenty
 *    skills that Role lists.
 *  - **Kompletny Pakiet** („Wyliczanie") buys stats out of a point pool and
 *    spends the skill pool on anything at all.
 *
 * **Ulicznik** (templates) is deliberately absent: it is ten pre-made
 * characters rather than a procedure, and belongs with ready-made sheets.
 */

/** Highest 1d10 row a Role template can hold — the roll that reads it. */
export const CPRED_TEMPLATE_ROLLS = 10;

export interface CpredCreationLimits {
  statMin: number;
  statMax: number;
  skillMin: number;
  skillMax: number;
}

/** One „Ranga Postaci" row: how many stat points that kind of character buys. */
export interface CpredCreationRank {
  id: string;
  name: string;
  points: number;
}

export interface CpredCreationRole {
  /** Role id of `roles.json`. */
  id: string;
  /** Ten rows of ten stats, in `statOrder`; empty when the data file has none. */
  statTemplates: number[][];
  /** Skill ids this Role may spend points on (Krawędziarz). */
  skills: string[];
}

/**
 * The free Culture of Origin language (s. 45): one skill row, level 4, costing
 * nothing. *Which* language it is comes from the lifepath table in stage 25b —
 * the sheet has a single „Język" row with nowhere to write the specialisation,
 * so 25a only grants the level.
 */
export interface CpredCreationFreeLanguage {
  skillId: string;
  level: number;
}

/**
 * Starting money (stage 25c, s. 41–42 and s. 98–104).
 *
 * Two methods, two very different opening hands: a Krawędziarz gets the Role's
 * fixed package plus pocket money („Otrzymujesz też 500 ed, które możesz
 * dowolnie wydać teraz lub już w czasie gry"), a Kompletny Pakiet buys
 * everything („Masz 2550 ed… Do tego masz 800 ed do wydania tylko na Modę").
 */
export interface CpredCreationBudgets {
  edgerunner: number;
  complete: number;
  /**
   * The fashion-only half of the Complete Package's money. The VTT has no
   * clothing catalogue, so this number is **shown and not spendable** — a
   * wallet that could buy a rifle with it would be handing out 800 ed.
   */
  fashion: number;
}

/**
 * Wyposażenie Roli gratis dla Kompletnego Pakietu (etap 47a, decyzja MG
 * z 09.10.2026). W cenniku domowym 2550 ed nie starcza na dek i sprzęg,
 * a bez nich Netrunner nie gra swoją Rolą — więc podstawowe narzędzie Roli
 * przychodzi za darmo, a gotówka zostaje na resztę. Wartości są celowo
 * nierówne: ma działać Rola, nie równać się kwota. Krawędziarz tego nie
 * dostaje — jego pakiet Roli dokłada MG w całości.
 */
export interface CpredRoleKit {
  /** Wpisy katalogu, które Rola dostaje zawsze. */
  entries: string[];
  /** Jeden do wyboru (Solo: broń); pusta lista — bez wyboru. */
  choose: string[];
}

/**
 * Pakiet Ulicznika jednej Roli (etap 49b, s. 86–87 i 98) — z niego losuje się
 * NPC-a jednym klikiem (`cpredRandomNpc`). Umiejętności to tabela Ulicznika
 * (suma 86 punktów po cenie Krawędziarza), a `items` to sloty broni i tarczy:
 * w slocie alternatywy „lub”, z których przychodzi jedna. `null` w slocie to
 * rzecz, której NPC z okna nie dostaje (granat — w VTT amunicja), więc ten
 * wybór zostawia slot pusty. Amunicji, sprzętu i cyborgizacji tu nie ma
 * (decyzja MG z 10.10: losowy NPC bierze z pakietu tylko broń i pancerz).
 */
export interface CpredStreetratKit {
  /** Id Umiejętności → poziom z tabeli Ulicznika. */
  skills: Record<string, number>;
  items: (string | null)[][];
  armor: { head: string | null; body: string | null };
}

/**
 * Jedna rzecz pakietu Roli Krawędziarza (etap 71g1, G33). `qty` to sztuki —
 * a dla amunicji paczki (s. 344: 10 naboi albo 1 granat), z typem broni, który
 * wyznacza kaliber, jak klucz koszyka (`creationBasketKey`).
 */
export interface CpredKitItem {
  id: string;
  qty: number;
  weaponType: string | null;
}

/**
 * Pakiet Roli Krawędziarza (etap 71g1, G33; s. 98, 103 i 117): broń, pancerz,
 * Ekwipunek, Osprzęt i cyborgizacje Roli plus strój. Slot to lista alternatyw
 * „lub” — slot z jedną przychodzi zawsze, z kilkoma czeka na wybór gracza
 * (`CpredCreationDraft.kitPicks`); alternatywa to kilka rzeczy naraz (strzelba
 * razem z nabojami zapalającymi do niej). Strój idzie na kartę prozą: VTT nie ma
 * katalogu Mody (decyzja MG z 10.10).
 */
export interface CpredEdgerunnerKit {
  slots: CpredKitItem[][][];
  clothing: string;
}

/** Parsed `cpred/creation.json`. */
export interface CpredCreationData {
  /** Stat ids in the order the Role templates print their columns. */
  statOrder: CpredStatId[];
  limits: CpredCreationLimits;
  /** Points both methods spend on skills (86 in the core rulebook). */
  skillPoints: number;
  statRanks: CpredCreationRank[];
  defaultStatRankId: string;
  /** Rank the Role's Special Ability starts at (4). */
  roleAbilityStart: number;
  /** Skills every character carries at `limits.skillMin` or better. */
  basicSkills: string[];
  freeLanguage: CpredCreationFreeLanguage | null;
  budgets: CpredCreationBudgets;
  roles: CpredCreationRole[];
  /** Rola → wyposażenie gratis Kompletnego Pakietu (etap 47a); brak Roli — nic. */
  roleKits: Record<string, CpredRoleKit>;
  /** Rola → pakiet Ulicznika dla losowego NPC-a (etap 49b); brak Roli — nie da się losować. */
  streetrat: Record<string, CpredStreetratKit>;
  /** Rola → pakiet Roli Krawędziarza (etap 71g1); brak Roli — pakiet daje MG ręką. */
  edgerunnerKits: Record<string, CpredEdgerunnerKit>;
}

export const DEFAULT_CREATION_BUDGETS: CpredCreationBudgets = {
  edgerunner: 500,
  complete: 2550,
  fashion: 800,
};

export const DEFAULT_CREATION_LIMITS: CpredCreationLimits = {
  statMin: 2,
  statMax: 8,
  skillMin: 2,
  skillMax: 6,
};

/**
 * What the creator falls back to with no data file at all: every rule it can
 * state without the book, and no Roles. The wizard then refuses at step one
 * („brak danych tworzenia postaci") instead of building a broken sheet.
 */
export const EMPTY_CPRED_CREATION_DATA: CpredCreationData = {
  statOrder: [...CPRED_STAT_IDS],
  limits: DEFAULT_CREATION_LIMITS,
  skillPoints: 86,
  statRanks: [],
  defaultStatRankId: '',
  roleAbilityStart: ROLE_RANK_MIN,
  basicSkills: [],
  freeLanguage: null,
  budgets: DEFAULT_CREATION_BUDGETS,
  roles: [],
  roleKits: {},
  streetrat: {},
  edgerunnerKits: {},
};

/** The registry's creation data, or the empty set that refuses politely. */
export function creationDataOf(registry: CpredRegistry): CpredCreationData {
  return registry.creation ?? EMPTY_CPRED_CREATION_DATA;
}

export function creationRole(
  data: CpredCreationData,
  roleId: string | null,
): CpredCreationRole | null {
  if (roleId === null) return null;
  return data.roles.find((role) => role.id === roleId) ?? null;
}
