/**
 * Pies w zasadach CP RED (etap 83b, zlecenie MG z 11.12.2026; liczby przyjęte
 * na bramce MG 11.12).
 *
 * CP RED nie ma statystyk zwierząt — podręcznik zna tylko Umiejętność „Opieka
 * nad zwierzętami” (INT) — więc **wszystko tu jest zasadą domową**
 * (`decyzje-i-uproszczenia.md`). Rdzeń (`shared/creatures`) zna gatunek,
 * charakter, rozkazy i głos; ten moduł daje im liczby:
 *
 *  - kartę psa bojowego (Cechy, Umiejętności, wydrukowane PW 25, bez pancerza),
 *  - **Kły** — stały wiersz broni na Bijatyce, 2k6, ROF 1, z ominięciem
 *    pancerza celu; jedyna broń psa,
 *  - wpis Kompendium „Pies bojowy” na półce „Zwierzęta” za 10 000 ed,
 *  - Test rozkazu w walce (INT + Opieka nad zwierzętami właściciela, PT 13,
 *    PT 15 przy Poważnie Rannym psie, jeden na rundę),
 *  - Percepcję węchem (+2, 6 m drogi),
 *  - blokady: chrom, broń, pancerz, Wyposażenie, Sieć, kierownica, awanse.
 *
 * Moduł nie importuje karty w czasie działania (`character.ts` importuje jego);
 * kartę nowego psa składa `animalsheet.ts`.
 */

import {
  isCreatureSpecies,
  readCreatureState,
  type CreatureCommandKind,
  type CreatureSpecies,
  type CreatureState,
} from '../../creatures/index.js';
import type { CpredCharacterData, CpredWeaponRow } from './character.js';
import type { ResolvedWeapon } from './compendium.js';
import type { CpredRollRequest, CpredWoundState } from './rolls.js';
import type { CpredStats } from './stats.js';

// ── Karta ────────────────────────────────────────────────────────────────

/**
 * Pierwszy Test rozkazu tej rundy (decyzja MG 11.12: „jeden Test rozkazu na
 * rundę”). Kolejny rozkaz w tej samej rundzie nie rzuca drugi raz — dostaje
 * ten sam wynik: pies w tej rundzie słucha albo nie.
 */
export interface CpredCommandCheck {
  /** Id walki (starcia), w której padł Test — nowa walka liczy od nowa. */
  combatKey: string;
  round: number;
  obeys: boolean;
}

/** Stan zwierzęcia na karcie CP RED: rdzeń plus pamięć Testu rozkazu. */
export interface CpredCreature extends CreatureState {
  orderCheck?: CpredCommandCheck;
}

/** `null` — nie zwierzę, `undefined` — zepsuty zapis. */
export function readCpredCreature(raw: unknown): CpredCreature | null | undefined {
  const state = readCreatureState(raw);
  if (!state) return state;
  const check = (raw as { orderCheck?: unknown }).orderCheck;
  if (typeof check === 'object' && check !== null) {
    const input = check as Record<string, unknown>;
    if (
      typeof input.combatKey === 'string' &&
      input.combatKey.length > 0 &&
      input.combatKey.length <= 64 &&
      typeof input.round === 'number' &&
      Number.isInteger(input.round) &&
      input.round >= 0
    ) {
      return {
        ...state,
        orderCheck: { combatKey: input.combatKey, round: input.round, obeys: input.obeys === true },
      };
    }
  }
  return state;
}

/** Czy ta karta to zwierzę (pies). */
export function cpredIsAnimalSheet(sheet: { creature?: CpredCreature | null }): boolean {
  return sheet.creature !== null && sheet.creature !== undefined;
}

/**
 * Pies bojowy — propozycja z projektu 83 przyjęta przez MG 11.12. Szczęście 0,
 * więc kubek nie proponuje żetonów; REF 6, więc pies nie uchyla się przed
 * kulami (Unik dystansowy wymaga REF 8+, s. 169) — unika tylko ciosów.
 */
export const CPRED_DOG_STATS: Readonly<CpredStats> = {
  int: 2,
  ref: 6,
  dex: 7,
  tech: 0,
  cool: 5,
  will: 4,
  luck: 0,
  move: 8,
  body: 5,
  emp: 3,
};

/** Umiejętności psa po id z `skills.json` (bez Umiejętności z próbki — odpadają przy odczycie). */
export const CPRED_DOG_SKILLS: Readonly<Record<string, number>> = {
  perception: 6,
  tracking: 6,
  brawling: 6,
  evasion: 6,
  athletics: 6,
  stealth: 4,
  endurance: 4,
  concentration: 2,
};

/** Wydrukowane PW psa (`statBlock.hpMax`) — z Cech wyszłoby 35. */
export const CPRED_DOG_HP = 25;

// ── Kły ──────────────────────────────────────────────────────────────────

/** Id stałego wiersza Kłów — jak gołe ręce: ten sam na każdej karcie psa. */
export const CPRED_FANGS_ROW_ID = 'natural.fangs';
/** Wpis typu, którym Kły atakują: Bijatyka (Umiejętność, zasięg wręcz). */
export const CPRED_FANGS_ENTRY_ID = 'weapon.brawling';
/** Typ broni Kłów — własny, żeby obrażeń nie liczyła tabela BC pięści. */
export const CPRED_FANGS_TYPE_ID = 'weapon-type.fangs';
/** 2k6, ale z ominięciem pancerza (MG 12.12.2026) — pies gryzie w nieosłonięte ciało. */
export const CPRED_FANGS_DAMAGE = '2k6';
export const CPRED_FANGS_ROF = 1;

/** Czy to wiersz Kłów (po id — wiersz nigdzie nie wędruje). */
export function cpredIsFangsRow(row: { id: string } | string): boolean {
  return (typeof row === 'string' ? row : row.id) === CPRED_FANGS_ROW_ID;
}

/**
 * Stały wiersz Kłów. Dokłada go normalizacja karty zwierzęcia zamiast gołych
 * rąk (`cpredBareHandsRows`), więc łata go nie niesie, a handel, łup i skrzynia
 * go nie widzą — tak jak pięści (`cpredIsBareHandsRow` zna jego id).
 */
export function cpredFangsRow(): CpredWeaponRow {
  return {
    id: CPRED_FANGS_ROW_ID,
    name: 'Kły',
    compendiumId: CPRED_FANGS_ENTRY_ID,
    notes: 'Własne kły — jedyna broń psa.',
    damage: CPRED_FANGS_DAMAGE,
    ammoCurrent: 0,
    ammoMax: 0,
    ammoType: '',
    rof: String(CPRED_FANGS_ROF),
  };
}

/**
 * Kły tak, jak widzi je stół: wpis Bijatyki (Umiejętność i zasięg), a na nim
 * zasada domowa — ROF 1, stałe 2k6 (własny typ, więc `attackDamageNotation`
 * czyta obrażenia z wiersza, a nie z tabeli BC) i pancerz ominięty: pies umie
 * ugryźć w nieosłoniętą część ciała. Pojazd takiej części nie ma, więc na nim
 * Kły zostają przy połowie OB (`halvesArmor`) jak broń biała. Każdą inną broń
 * zwraca bez zmian.
 */
export function cpredNaturalWeaponResolved(
  resolved: ResolvedWeapon,
  row: { id?: string },
): ResolvedWeapon {
  if (row.id !== CPRED_FANGS_ROW_ID) return resolved;
  return {
    ...resolved,
    damage: CPRED_FANGS_DAMAGE,
    rof: CPRED_FANGS_ROF,
    hands: 1,
    concealable: false,
    attachmentSlots: 0,
    halvesArmor: true,
    ignoresArmor: true,
    melee: true,
    typeId: CPRED_FANGS_TYPE_ID,
    typeName: 'Kły',
    // Etap 83c2: własna sylwetka na kaflu belki — bez niej Bijatyka dawała pięść.
    icon: 'fangs',
  };
}

// ── Kompendium ───────────────────────────────────────────────────────────

export const CPRED_DOG_ENTRY_ID = 'animal.pies-bojowy';
/** Cena psa — decyzja MG z 11.12, Superluksusowe; mnożnik cennika domowego 1. */
export const CPRED_DOG_PRICE = 10_000;

/**
 * Wpisy półki „Zwierzęta”, dokładane przez serwer do plików kompendium jak
 * Farmaceutyki (`CPRED_PHARMA_COMPENDIUM_FILE`). Treść jest własna — podręcznik
 * psa nie zna — więc wpis żyje w repo, a nie w `data/private`.
 */
export const CPRED_ANIMAL_COMPENDIUM_FILE = {
  source: 'Zasada domowa MG z 11.12.2026 (etap 83)',
  entries: [
    {
      id: CPRED_DOG_ENTRY_ID,
      category: 'animal',
      species: 'dog',
      name: 'Pies bojowy',
      cost: CPRED_DOG_PRICE,
      costCategory: 'superLuxury',
      description:
        'Wyszkolony pies obronny. Słucha rozkazów właściciela (w walce Test INT + Opieka ' +
        'nad zwierzętami), gryzie Kłami i węchem wyczuwa ukrytych. Każdy jest jedyny w swoim ' +
        'rodzaju: ma własny wygląd i charakter, a kupuje się go tylko u handlarza, poza walką; ' +
        'imię nadajesz przy zakupie. Psa nie da się uzbroić, opancerzyć ani schromować.',
    },
  ],
};

/** Gatunek wpisu Kompendium zwierzęcia — `null` dla każdego innego wpisu. */
export function cpredAnimalEntrySpecies(entry: {
  category: string;
  species?: unknown;
}): CreatureSpecies | null {
  return entry.category === 'animal' && isCreatureSpecies(entry.species) ? entry.species : null;
}

/** Jeden pies na postać w tej wersji (obciążenie AI i belki, projekt 83). */
export const CPRED_ANIMALS_PER_OWNER = 1;

// ── Test rozkazu ─────────────────────────────────────────────────────────

export const CPRED_COMMAND_STAT_ID = 'int';
export const CPRED_COMMAND_SKILL_ID = 'animal-handling';
export const CPRED_COMMAND_DV = 13;
/** PT rozkazu, gdy pies jest Poważnie Ranny (albo gorzej) — ból zagłusza głos. */
export const CPRED_COMMAND_DV_HURT = 15;

export function cpredCommandDv(dogWound: CpredWoundState): number {
  return dogWound === 'serious' || dogWound === 'mortal' ? CPRED_COMMAND_DV_HURT : CPRED_COMMAND_DV;
}

/**
 * „Cicho” i „Wolny” niczego psu nie każą — pierwszy ucisza, drugi zdejmuje
 * rozkaz — więc także w walce idą bez Testu (decyzja MG 12.12.2026).
 */
export const CPRED_COMMANDS_WITHOUT_TEST: ReadonlySet<CreatureCommandKind> = new Set([
  'quiet',
  'free',
]);

/** Walka, w której pada rozkaz: id starcia i bieżąca runda. */
export interface CpredCommandCombat {
  combatKey: string;
  round: number;
}

/**
 * Co rozkaz kosztuje:
 *
 *  - `free` — poza walką pies słucha bez Testu,
 *  - `test` — pierwszy rozkaz rundy: właściciel rzuca INT + Opieka nad
 *    zwierzętami o `dv`,
 *  - `settled` — w tej rundzie Test już padł; nowy rozkaz bierze jego wynik.
 *
 * Rozkaz nie kosztuje Akcji (decyzja MG 11.12).
 */
export type CpredCommandGate =
  | { kind: 'free' }
  | { kind: 'test'; statId: 'int'; skillId: string; dv: number }
  | { kind: 'settled'; obeys: boolean };

export function cpredCommandGate(
  creature: Pick<CpredCreature, 'orderCheck'>,
  combat: CpredCommandCombat | null,
  dogWound: CpredWoundState,
  command?: CreatureCommandKind,
): CpredCommandGate {
  if (!combat || (command && CPRED_COMMANDS_WITHOUT_TEST.has(command))) return { kind: 'free' };
  const check = creature.orderCheck;
  if (check && check.combatKey === combat.combatKey && check.round === combat.round) {
    return { kind: 'settled', obeys: check.obeys };
  }
  return {
    kind: 'test',
    statId: CPRED_COMMAND_STAT_ID,
    skillId: CPRED_COMMAND_SKILL_ID,
    dv: cpredCommandDv(dogWound),
  };
}

/** Wezwanie do Testu rozkazu — kubek właściciela (83d dokłada adres rozliczenia). */
export function cpredCommandRequest(): CpredRollRequest {
  return { kind: 'skill', skillId: CPRED_COMMAND_SKILL_ID };
}

/** Sukces tylko powyżej PT — `>=` przy PT jest błędem (`decyzje-i-uproszczenia.md`). */
export function cpredCommandObeyed(total: number, dv: number): boolean {
  return total > dv;
}

/** Zapamiętuje Test tej rundy na stanie psa. */
export function cpredWithCommandCheck(
  creature: CpredCreature,
  combat: CpredCommandCombat,
  obeys: boolean,
): CpredCreature {
  return { ...creature, orderCheck: { ...combat, obeys } };
}

/** Rozkazy, które pies przyjmuje — wszystkie z rdzenia; lista dla belki. */
export const CPRED_DOG_COMMANDS: readonly CreatureCommandKind[] = [
  'heel',
  'stay',
  'guard',
  'attack',
  'release',
  'search',
  'quiet',
  'free',
];

// ── Węch ─────────────────────────────────────────────────────────────────

export const CPRED_SCENT_SKILL_ID = 'perception';
/** Premia węchu do Percepcji psa przeciw ukrytym (zasada domowa, bramka MG 11.12). */
export const CPRED_SCENT_BONUS = 2;
/** Zasięg węchu w metrach **drogi** (planer, nie w linii prostej; przez ścianę nie). */
export const CPRED_SCENT_RANGE_M = 6;

/** Czy ukryta figura jest w zasięgu węchu; `null` — planer nie znalazł drogi. */
export function cpredScentInRange(pathMetres: number | null): boolean {
  return pathMetres !== null && pathMetres <= CPRED_SCENT_RANGE_M;
}

/**
 * Klucz próby węchu na liście `tried` ukrytej figury — osobny od Percepcji
 * wzrokowej. `search` to jedna dodatkowa próba z rozkazu „Szukaj” (83e);
 * figura, która zmieni kryjówkę, zeruje całą listę.
 */
export function cpredScentKey(dogCharacterId: string, search: boolean): string {
  return `${search ? 'scent-search' : 'scent'}:${dogCharacterId}`;
}

/** Test węchu: Percepcja psa z premią, rzut ukryty (rzuca serwer). */
export function cpredScentRequest(): CpredRollRequest {
  return { kind: 'skill', skillId: CPRED_SCENT_SKILL_ID, modifier: CPRED_SCENT_BONUS };
}

/**
 * Czy pies wyczuł: wynik (z premią) **powyżej** Skradania albo `spotDv`
 * ukrytej figury — remis wygrywa ukryty, jak przy Percepcji (s. 169).
 */
export function cpredScentDetects(total: number, hiddenDv: number): boolean {
  return total > hiddenDv;
}

// ── Blokady ──────────────────────────────────────────────────────────────

export type CpredAnimalRefusal =
  | 'ANIMAL_NO_CHROME'
  | 'ANIMAL_NO_WEAPONS'
  | 'ANIMAL_NO_ARMOR'
  | 'ANIMAL_NO_GEAR'
  | 'ANIMAL_NO_NET'
  | 'ANIMAL_NO_DRIVING'
  | 'ANIMAL_NO_ADVANCEMENT'
  | 'ANIMAL_NO_CREATOR'
  | 'ANIMAL_NO_SPEECH'
  | 'ANIMAL_LIMIT'
  | 'ANIMAL_COUNTER_ONLY'
  | 'ANIMAL_SOLD'
  | 'ANIMAL_NOT_OWNER'
  | 'ANIMAL_SILENT';

export const CPRED_ANIMAL_REFUSALS: Record<CpredAnimalRefusal, string> = {
  ANIMAL_NO_CHROME: 'Psa nie da się schromować — żaden Medyk nie wszczepi mu cyborgizacji.',
  ANIMAL_NO_WEAPONS: 'Pies walczy tylko własnymi kłami — broni mu nie dasz.',
  ANIMAL_NO_ARMOR: 'Pies nie nosi pancerza.',
  ANIMAL_NO_GEAR: 'Pies niczego nie nosi.',
  ANIMAL_NO_NET: 'Pies nie podłączy się do Sieci.',
  ANIMAL_NO_DRIVING: 'Pies nie prowadzi — może jechać jako pasażer.',
  ANIMAL_NO_ADVANCEMENT: 'Pies nie awansuje za PD.',
  ANIMAL_NO_CREATOR: 'Psa nie tworzy się kreatorem postaci — kupuje się go.',
  ANIMAL_NO_SPEECH: 'Pies nie mówi — szczeka, warczy i skomli z belki „Głos”.',
  ANIMAL_LIMIT: 'Ta postać ma już psa.',
  ANIMAL_COUNTER_ONLY: 'Zwierzę kupuje się tylko u handlarza — w Kompendium jest sam opis.',
  ANIMAL_SOLD: 'Tego zwierzęcia nie ma już na ladzie.',
  ANIMAL_NOT_OWNER: 'Ten pies słucha tylko swojego właściciela.',
  ANIMAL_SILENT: 'Pies leży bez ruchu — nie wyda z siebie głosu.',
};

/** Czynności, których zwierzę nie robi — każda ma swój kod odmowy. */
export type CpredAnimalAct =
  'chrome' | 'weapon' | 'armor' | 'gear' | 'net' | 'drive' | 'advance' | 'creator' | 'speak';

const ACT_REFUSALS: Record<CpredAnimalAct, CpredAnimalRefusal> = {
  chrome: 'ANIMAL_NO_CHROME',
  weapon: 'ANIMAL_NO_WEAPONS',
  armor: 'ANIMAL_NO_ARMOR',
  gear: 'ANIMAL_NO_GEAR',
  net: 'ANIMAL_NO_NET',
  drive: 'ANIMAL_NO_DRIVING',
  advance: 'ANIMAL_NO_ADVANCEMENT',
  creator: 'ANIMAL_NO_CREATOR',
  speak: 'ANIMAL_NO_SPEECH',
};

/**
 * Kod odmowy, gdy tę czynność ma zrobić zwierzę (albo dostać ją zwierzę: chrom
 * „do” psa, broń w łapy). `null` dla każdej innej karty. Serwer woła to na
 * ścieżkach chromu, ekwipunku, łupu, handlu, Sieci, foteli i PD (83c).
 */
export function cpredAnimalRefusal(
  sheet: { creature?: CpredCreature | null },
  act: CpredAnimalAct,
): CpredAnimalRefusal | null {
  return cpredIsAnimalSheet(sheet) ? ACT_REFUSALS[act] : null;
}

/**
 * Ciało zwierzęcia przed normalizacją broni: pusta lista broni (Kły dokłada
 * zaraz potem `cpredWithBareHands`), bez pancerza, chromu, Wyposażenia, deku
 * i trzymanej broni. Ostatnia straż za blokadami serwera — wiersz, który się
 * prześlizgnie, znika przy zapisie.
 */
export function cpredAnimalBody(): Pick<
  CpredCharacterData,
  'weapons' | 'armor' | 'gear' | 'cyberware' | 'cyberdeck' | 'drawnWeaponRowIds'
> {
  return {
    weapons: [],
    armor: [],
    gear: [],
    cyberware: [],
    cyberdeck: null,
    drawnWeaponRowIds: [],
  };
}
