/**
 * Zdarzenia i karta czatu towarzysza-zwierzęcia (etap 83c1) — rdzeń, bez
 * liczb systemu RPG.
 *
 *  - `animal:buy` — gracz (albo MG za kartę) kupuje psa z Kompendium albo
 *    u lady handlarza z kategorią „Zwierzęta”. Imię i charakter jadą w tym
 *    samym żądaniu (okno „Nowy pies” stoi przed „Zapłać”), więc nie ma psa
 *    bez imienia.
 *  - `animal:voice` — szczeknięcie, warknięcie, skomlenie i mowa ciała.
 *    **Serwer nie przyjmuje tekstu**: składa wiersz ze słownika gatunku.
 *  - `animal:temperament` — charakter zmienia wyłącznie MG (decyzja z 11.12).
 */

import type {
  CreatureBody,
  CreatureSound,
  CreatureSpecies,
  CreatureTemperament,
} from './species.js';

/** Najdłuższe imię psa — jak imię karty z kreatora. */
export const CREATURE_NAME_MAX = 40;

export interface AnimalBuyPayload {
  /** Karta kupującego — portfel i właściciel psa. */
  characterId: string;
  /** Wpis Kompendium kategorii `animal`. */
  entryId: string;
  /** Lada handlarza; bez niej — Kompendium. */
  merchantId?: string;
  /** Cena z przycisku — `QUOTE_CHANGED`, gdy serwer liczy inaczej. */
  expectPrice: number;
  name: string;
  temperament: CreatureTemperament;
}

export interface AnimalBuyResult {
  /** Nowa karta psa. */
  characterId: string;
  /** Figura psa na aktywnej scenie; `null` — kupujący nie stoi na niej (karta czeka w „Postaciach”). */
  tokenId: string | null;
  balance: number;
  price: number;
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
