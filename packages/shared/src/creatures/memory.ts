/**
 * Pamięć osób zwierzęcia (etap 88b, decyzje MG z 20.12.2026) — rdzeń, bez
 * liczb systemu RPG.
 *
 * Pies pamięta kilka osób: kogo **lubi**, kogo się **boi**, kogo **nienawidzi**.
 * Wpisy dopisuje kod po zdarzeniach (zranił psa albo pana, leczył psa, walczył
 * u boku pana) albo MG ręką; kasuje MG. Pamięć jest krótka: najwyżej
 * `CREATURE_MEMORY_MAX` osób, nowe zdarzenie wypycha najstarszy wpis, a zdarzenie
 * z tą samą osobą odświeża jej wpis.
 *
 * Pamięć widzi tylko MG — mieszka w profilu mózgu psa (`BotAnimal.memory`), nie
 * na karcie, którą dostaje właściciel. Nazwa we wpisie jest prawdziwą nazwą
 * figury (dla MG), do promptu idzie tylko uczucie i powód przy figurze z listy.
 *
 * Osobę rozpoznaje karta (`c:<id karty>`) — ta przeżywa zmianę sceny. Figura bez
 * karty ma klucz figury (`t:<id figury>`), więc pies pamięta ją tylko na tej
 * scenie.
 */

import type { CreatureTemperament } from './species.js';

export const CREATURE_FEELINGS = ['likes', 'fears', 'hates'] as const;
export type CreatureFeeling = (typeof CREATURE_FEELINGS)[number];

export const CREATURE_FEELING_LABELS: Record<CreatureFeeling, string> = {
  likes: 'lubi',
  fears: 'boi się',
  hates: 'nienawidzi',
};

export function isCreatureFeeling(value: unknown): value is CreatureFeeling {
  return typeof value === 'string' && (CREATURE_FEELINGS as readonly string[]).includes(value);
}

/** Skąd wpis: zdarzenie przy stole albo ręka MG. */
export const CREATURE_MEMORY_CAUSES = [
  'hurt-dog',
  'hurt-owner',
  'healed',
  'fought-beside',
  'gm',
] as const;
export type CreatureMemoryCause = (typeof CREATURE_MEMORY_CAUSES)[number];

export const CREATURE_MEMORY_CAUSE_LABELS: Record<CreatureMemoryCause, string> = {
  'hurt-dog': 'zranił psa',
  'hurt-owner': 'zranił właściciela',
  healed: 'leczył psa',
  'fought-beside': 'walczył u boku właściciela',
  gm: 'wpis MG',
};

function isCreatureMemoryCause(value: unknown): value is CreatureMemoryCause {
  return typeof value === 'string' && (CREATURE_MEMORY_CAUSES as readonly string[]).includes(value);
}

/** Tylu osób pies pamięta naraz — „krótka pamięć” (decyzja MG z 20.12). */
export const CREATURE_MEMORY_MAX = 6;

const WHO_MAX_LENGTH = 80;
const LABEL_MAX_LENGTH = 80;

export interface CreatureMemory {
  /** `c:<id karty>` albo `t:<id figury>` — `creatureMemoryKey`. */
  who: string;
  /** Prawdziwa nazwa osoby — widzi ją tylko MG. */
  label: string;
  feeling: CreatureFeeling;
  cause: CreatureMemoryCause;
}

/** Co z pamięci idzie do sytuacji figury — uczucie i powód, bez nazwy. */
export type CreatureRecollection = Pick<CreatureMemory, 'feeling' | 'cause'>;

/** Klucz osoby: karta, gdy figura ją ma, inaczej sama figura. */
export function creatureMemoryKey(figure: { id: string; characterId: string | null }): string {
  return figure.characterId ? `c:${figure.characterId}` : `t:${figure.id}`;
}

/**
 * Uczucie po zdarzeniu: rana od kogoś — agresywny i czujny nienawidzą,
 * lękliwy i przylepny się boją; leczenie i walka u boku pana — lubi.
 */
export function creatureFeelingAfter(
  temperament: CreatureTemperament,
  cause: Exclude<CreatureMemoryCause, 'gm'>,
): CreatureFeeling {
  if (cause === 'healed' || cause === 'fought-beside') return 'likes';
  return temperament === 'aggressive' || temperament === 'alert' ? 'hates' : 'fears';
}

/**
 * Dopisuje albo odświeża wpis (na górę listy) i przycina do limitu. „Walczył
 * u boku” nie zmazuje urazy — lęku ani nienawiści do tej samej osoby;
 * leczenie i ręka MG zmieniają każde uczucie.
 */
export function rememberPerson(
  memory: readonly CreatureMemory[],
  entry: CreatureMemory,
): CreatureMemory[] {
  const known = memory.find((row) => row.who === entry.who);
  if (entry.cause === 'fought-beside' && known && known.feeling !== 'likes') return [...memory];
  return [entry, ...memory.filter((row) => row.who !== entry.who)].slice(0, CREATURE_MEMORY_MAX);
}

export function forgetPerson(memory: readonly CreatureMemory[], who: string): CreatureMemory[] {
  return memory.filter((row) => row.who !== who);
}

export function creatureRecollection(
  memory: readonly CreatureMemory[],
  who: string,
): CreatureRecollection | undefined {
  const row = memory.find((entry) => entry.who === who);
  return row ? { feeling: row.feeling, cause: row.cause } : undefined;
}

/** Odczyt z profilu — zły wpis odpada po cichu, profil musi się wczytać zawsze. */
export function readCreatureMemory(raw: unknown): CreatureMemory[] {
  if (!Array.isArray(raw)) return [];
  const rows: CreatureMemory[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const input = item as Record<string, unknown>;
    if (
      typeof input.who !== 'string' ||
      !/^[ct]:./.test(input.who) ||
      input.who.length > WHO_MAX_LENGTH ||
      typeof input.label !== 'string' ||
      !isCreatureFeeling(input.feeling) ||
      !isCreatureMemoryCause(input.cause) ||
      rows.some((row) => row.who === input.who)
    ) {
      continue;
    }
    rows.push({
      who: input.who,
      label: input.label.slice(0, LABEL_MAX_LENGTH),
      feeling: input.feeling,
      cause: input.cause,
    });
    if (rows.length === CREATURE_MEMORY_MAX) break;
  }
  return rows;
}

const PROMPT_FEELINGS: Record<CreatureFeeling, string> = {
  likes: 'pies go LUBI',
  fears: 'pies się go BOI',
  hates: 'pies go NIENAWIDZI',
};

/** Kawałek wiersza figury w prompcie: „pies go NIENAWIDZI (zranił właściciela)”. */
export function creatureRecollectionPhrase(recollection: CreatureRecollection): string {
  const why =
    recollection.cause === 'gm' ? '' : ` (${CREATURE_MEMORY_CAUSE_LABELS[recollection.cause]})`;
  return `${PROMPT_FEELINGS[recollection.feeling]}${why}`;
}

/** Nienawiść i lęk liczą się jak zagrożenie — przy spotkaniu i w walce. */
export function creatureRecollectionThreat(
  recollection: CreatureRecollection | undefined,
): boolean {
  return recollection?.feeling === 'hates' || recollection?.feeling === 'fears';
}
