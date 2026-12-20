/**
 * Zdarzenia i karta czatu towarzysza-zwierzęcia (etap 83c1) — rdzeń, bez
 * liczb systemu RPG.
 *
 *  - `animal:buy` — gracz (albo MG za kartę) kupuje konkretne zwierzę z lady
 *    handlarza (etap 87 — z Kompendium się nie kupuje). Imię jedzie w tym
 *    samym żądaniu (okno „Nowy pies” stoi przed „Zapłać”), więc nie ma psa
 *    bez imienia; portret i charakter ma egzemplarz.
 *  - `animal:voice` — szczeknięcie, warknięcie, skomlenie i mowa ciała.
 *    **Serwer nie przyjmuje tekstu**: składa wiersz ze słownika gatunku.
 *    Tylko MG (13.12) — gracz głosem ani gestem psa nie steruje.
 *  - `animal:temperament` — charakter zmienia wyłącznie MG (decyzja z 11.12).
 *  - `animal:memory` — MG dopisuje osobę do pamięci psa albo ją kasuje (88b).
 *  - `animal:mode` — „Ręcznie / Samodzielnie” (83d), właściciel i MG.
 *  - `animal:command` — rozkaz z belki; ten sam skutek ma wiersz czatu.
 *  - `animal:turn` — klient: „Wstrzymaj” / „Dalej”; serwer: stan tury psa,
 *    tylko do właściciela i MG.
 *  - `animal:bubble` — serwer: dymek nad figurą psa bez wiersza czatu
 *    (inicjatywa w spokoju, 88c), do widzów sceny.
 */

import type {
  CreatureBody,
  CreatureCommandKind,
  CreatureMode,
  CreatureSound,
  CreatureSpecies,
  CreatureTemperament,
} from './species.js';
import type { CreatureFeeling } from './memory.js';

/** Najdłuższe imię psa — jak imię karty z kreatora. */
export const CREATURE_NAME_MAX = 40;

export interface AnimalBuyPayload {
  /** Karta kupującego — portfel i właściciel psa. */
  characterId: string;
  /** Lada handlarza. */
  merchantId: string;
  /** Egzemplarz z lady — każde zwierzę jest jedno. */
  animalId: string;
  /** Cena z przycisku — `QUOTE_CHANGED`, gdy serwer liczy inaczej. */
  expectPrice: number;
  name: string;
}

export interface AnimalBuyResult {
  /** Nowa karta psa. */
  characterId: string;
  /** Figura psa na aktywnej scenie; `null` — kupujący nie stoi na niej (karta czeka w „Postaciach”). */
  tokenId: string | null;
  balance: number;
  price: number;
}

/** Serwer → widzowie sceny: dymek psa bez wiersza czatu (etap 88c). */
export interface AnimalBubblePush {
  tokenId: string;
  species: CreatureSpecies;
  /** Dźwięk do odegrania razem z dymkiem; `none` — cisza. */
  sound: CreatureSound;
  /** Zdanie ze słownika gatunku, kursywą Markdownu jak wiersz `animal`. */
  text: string;
}

export interface AnimalVoicePayload {
  /** Karta psa. */
  characterId: string;
  sound: CreatureSound;
  body: CreatureBody;
}

export interface AnimalTemperamentPayload {
  characterId: string;
  temperament: CreatureTemperament;
}

/**
 * Pamięć osób psa (etap 88b), tylko MG: `remember` — osoba z karty kampanii
 * i uczucie, `forget` — wpis o kluczu `who` znika.
 */
export type AnimalMemoryPayload =
  | { characterId: string; op: 'remember'; personId: string; feeling: CreatureFeeling }
  | { characterId: string; op: 'forget'; who: string };

export interface AnimalModePayload {
  characterId: string;
  mode: CreatureMode;
}

export interface AnimalCommandPayload {
  characterId: string;
  command: CreatureCommandKind;
  /** Figura dla „Bierz go” i „Pilnuj”. */
  targetTokenId?: string;
}

export interface AnimalCommandResult {
  /** `done` — rozkaz przyjęty; `test` — czeka na Test właściciela. */
  outcome: 'done' | 'test';
}

/** `hold` — „Wstrzymaj” turę psa, `go` — „Dalej” (albo od razu, bez czekania). */
export interface AnimalTurnPayload {
  characterId: string;
  action: 'hold' | 'go';
}

/**
 * Tura psa w trybie „Samodzielnie”: `waiting` — odliczanie na „Wstrzymaj”,
 * `playing` — pies działa, `held` — czeka na rękę właściciela, `done` — po turze.
 */
export interface AnimalTurnState {
  characterId: string;
  tokenId: string;
  name: string;
  phase: 'waiting' | 'playing' | 'held' | 'done';
  /** Ile zostało z odliczania (`waiting`). */
  remainingMs?: number;
  /** Pies zagrał odruchem, bez modelu. */
  reflex?: boolean;
  /** Dlaczego odruch — zdanie tylko dla MG. */
  detail?: string;
}

/**
 * Wiersz czatu `animal` — jawny dla stołu jak `say` (szczekanie słychać, nawet
 * gdy psa nie widać). Tekst wiersza (`ChatMessageView.text`) to złożona linia;
 * podpis to imię psa (`speakerName`). Dymek nad figurą rysuje klient tylko
 * wtedy, gdy ma figurę `tokenId` u siebie (widzi psa).
 */
export interface AnimalLogEntry {
  characterId: string;
  /** Figura psa na scenie, z której padł głos; `null` — pies bez figury. */
  tokenId: string | null;
  species: CreatureSpecies;
  sound: CreatureSound;
  body: CreatureBody;
  /** Portret psa do podpisu wiersza (nadaje go MG); `null` — glif. */
  portraitUrl: string | null;
}

/** Imię psa z żądania: przycięte, niepuste, bez znaków sterujących. `null` — złe. */
export function readCreatureName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const printable = [...raw].filter((char) => {
    const code = char.charCodeAt(0);
    return code >= 0x20 && code !== 0x7f;
  });
  const name = printable.join('').trim().replace(/\s+/g, ' ');
  if (name.length === 0 || name.length > CREATURE_NAME_MAX) return null;
  return name;
}
