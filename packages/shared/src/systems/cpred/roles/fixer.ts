import type { CostCategory } from '../costbands.js';
import { type CpredAbilityTier, cpredAbilityTierAt } from './tiers.js';

// ────────────────────── Znajomości (Fixer, s. 159–161) ──────────────────────

export const CPRED_OPERATOR_ABILITY = 'Znajomości';

/** Targowanie się to CHA + Handel + ranga Znajomości + 1k10 (s. 159). */
export const CPRED_HAGGLE_SKILL_ID = 'trading';

/**
 * Jeden targ z drabiny. Sześć wierszy, po jednym na szczebel — wolno dobić
 * jednego targu z rangi Fixera **albo niższej**, więc to menu, a nie automat:
 * Fixer rangi 9 wybiera spośród pięciu.
 *
 * `discount` niesie tylko te dwa, które VTT umie policzyć do końca (−10% i −20%
 * przy zakupie). Pozostałe cztery opisują pieniądze, których w tym projekcie
 * nie ma: szóstą sztukę hurtu, ratę za miesiąc, wynagrodzenie Ekipy i zapłatę
 * za Zlecenie. Stoją w menu, bo Fixer wybiera z sześciu — menu z dwoma po cichu
 * przepisałoby Rolę (ta sama decyzja, co przy Ulepszaniu z 30b).
 */
export interface CpredHaggleDeal {
  id: string;
  /** Najniższa ranga Znajomości, która pozwala dobić tego targu. */
  level: number;
  name: string;
  text: string;
  /** Procent zniżki przy zakupie; brak = targ, którego VTT nie liczy. */
  discount?: number;
}

export const CPRED_HAGGLE_DEALS: readonly CpredHaggleDeal[] = [
  {
    id: 'percent10',
    level: 1,
    name: 'Dziesięć procent',
    text: 'Cena przesuwa się o 10% na Twoją korzyść — w górę przy sprzedaży, w dół przy zakupie.',
    discount: 10,
  },
  {
    id: 'sixthFree',
    level: 3,
    name: 'Szósta sztuka gratis',
    text: 'Przy zakupie co najmniej pięciu jednakowych sztuk szósta idzie gratis.',
  },
  {
    id: 'crewRaise',
    level: 5,
    name: 'Podwyżka dla Ekipy',
    text: 'Każdy z Ekipy dostaje od zleceniodawcy 20% więcej.',
  },
  {
    id: 'halfLater',
    level: 7,
    name: 'Pół teraz, pół za miesiąc',
    text:
      'Rzecz Luksusową albo Superluksusową bierzesz za pół ceny, drugą połowę oddajesz po ' +
      'miesiącu. Niespłacona rata zamyka Ci ten targ na dobre, u każdego.',
  },
  {
    id: 'percent20',
    level: 9,
    name: 'Dwadzieścia procent',
    text: 'Cena przesuwa się o 20% na Twoją korzyść — w górę przy sprzedaży, w dół przy zakupie.',
    discount: 20,
  },
  {
    id: 'doublePay',
    level: 10,
    name: 'Podwójna zapłata',
    text: 'Za Niebezpieczne Zlecenie zleceniodawca płaci każdemu z Ekipy dwa razy tyle.',
  },
];

export function cpredHaggleDeal(id: string): CpredHaggleDeal | null {
  return CPRED_HAGGLE_DEALS.find((deal) => deal.id === id) ?? null;
}

/** Targi w zasięgu tej rangi — z jej szczebla i niższych. */
export function cpredHaggleDeals(rank: number): CpredHaggleDeal[] {
  return CPRED_HAGGLE_DEALS.filter((deal) => deal.level <= rank);
}

export interface CpredOperatorTier extends CpredAbilityTier {
  /** Z kim Fixer robi interesy na tym szczeblu. */
  contacts: string;
  /**
   * Najwyższe pasmo cenowe zawsze osiągalne. `null` na szczeblu 5–6, bo ten
   * jeden **nie drukuje pasma**: w jego miejscu stoi Nocny. Pasmo z niższego
   * szczebla wtedy zostaje — patrz `cpredOperatorReach`.
   */
  reach: CostCategory | null;
  /** Zasięg jednym zdaniem (z Nocnym i Nocnym Północnym), sparafrazowany (G37). */
  reachText: string;
  /** Targ, który ten szczebel otwiera — id z `CPRED_HAGGLE_DEALS`. */
  dealId: string;
  /** „Wazeliniarz" — w ile kultur Fixer umie się wtopić. */
  chameleon: string;
}

export const CPRED_OPERATOR_TIERS: readonly CpredOperatorTier[] = [
  {
    id: 'operator-1-2',
    min: 1,
    max: 2,
    page: 160,
    contacts: 'Lokalni liderzy, szefowie gangów, urzędnicy z dzielnicy',
    reach: 'everyday',
    reachText: 'Rzeczy Tanie i Codzienne zdobędziesz zawsze — choćby po kawałku.',
    dealId: 'percent10',
    chameleon: 'Kultury i grupy okolicy, gangi też, znasz na wylot.',
  },
  {
    id: 'operator-3-4',
    min: 3,
    max: 4,
    page: 160,
    contacts: 'Szefowie gangów z całego Miasta, drobni politycy, kierownicy średniego szczebla',
    reach: 'expensive',
    reachText: 'Rzeczy Kosztowne i tańsze zdobędziesz zawsze.',
    dealId: 'sixthFree',
    chameleon:
      'Wtapiasz się w jeszcze jedną kulturę; jej język wpisz jako Umiejętność na poziomie 4.',
  },
  {
    id: 'operator-5-6',
    min: 5,
    max: 6,
    page: 160,
    contacts: 'Grube ryby Miasta: radni, lokalne gwiazdy',
    reach: null,
    reachText:
      'Co miesiąc z Fixerami Twojej rangi stawiasz Nocny — tam jest towar z każdego pasma ' +
      'cenowego (s. 338).',
    dealId: 'crewRaise',
    chameleon: 'Wtapiasz się w dwie kultury więcej (razem trzy); ich języki wpisz na poziomie 4.',
  },
  {
    id: 'operator-7-8',
    min: 7,
    max: 8,
    page: 161,
    contacts: 'Dyrektorzy miejscowych Korporacji, władze Miasta, znane gwiazdy',
    reach: 'veryExpensive',
    reachText: 'Rzeczy Bardzo kosztowne i tańsze zdobędziesz zawsze.',
    dealId: 'halfLater',
    chameleon: 'Wtapiasz się w trzy kultury więcej (razem cztery); ich języki wpisz na poziomie 4.',
  },
  {
    id: 'operator-9',
    min: 9,
    max: 9,
    page: 161,
    contacts: 'Regionalne kierownictwo Korporacji, politycy stanowi, sławy',
    reach: 'luxury',
    reachText:
      'Rzeczy Luksusowe i tańsze zdobędziesz zawsze. Przy Nocnym zwołasz też Nocny Północny ' +
      '— zjazd bossów półświatka.',
    dealId: 'percent20',
    chameleon: 'Wtapiasz się nie tylko w kultury okolicy, ale i w Korporacje oraz agencje rządowe.',
  },
  {
    id: 'operator-10',
    min: 10,
    max: 10,
    page: 161,
    contacts: 'Przywódcy światowi, prezesi wielkich Korporacji, gwiazdy znane wszędzie',
    reach: 'superLuxury',
    reachText: 'Rzeczy Superluksusowe i tańsze zdobędziesz zawsze.',
    dealId: 'doublePay',
    chameleon:
      'Wtopisz się niemal wszędzie — także w tajne stowarzyszenia, sekty i kluby „tylko dla członków”.',
  },
];

export function cpredOperatorTierAt(rank: number): CpredOperatorTier | null {
  return cpredAbilityTierAt(CPRED_OPERATOR_TIERS, rank);
}

/** Poziomy Znajomości, na których Wazeliniarz daje nową kulturę (s. 160–161, FAQ). */
export const CPRED_OPERATOR_LANGUAGE_RANKS: readonly number[] = [3, 5, 7];

/**
 * Przypomnienie przy awansie (etap 71g1, G36; FIX-12): Znajomości na 3, 5 albo 7
 * to nowa kultura i jej język na poziomie 4. VTT trzyma jeden wiersz Języka
 * (wiele języków — `POMYSLY.md`), więc automat tylko przypomina; null — awans
 * innej Zdolności albo poziom bez nowej kultury.
 */
export function cpredOperatorLanguageReminder(ability: string, to: number): string | null {
  if (ability !== CPRED_OPERATOR_ABILITY || !CPRED_OPERATOR_LANGUAGE_RANKS.includes(to)) {
    return null;
  }
  return (
    `Znajomości ${to} — Wazeliniarz: nowa kultura i jej język na poziomie 4, inny niż już ` +
    'znane (s. 160–161). Karta ma jeden wiersz Języka — dopisz go w notatkach.'
  );
}

/**
 * Pasmo, do którego Fixer zawsze sięgnie.
 *
 * Szuka **w dół**, bo szczebel 5–6 nie drukuje pasma — w jego miejscu stoi
 * Nocny. Fixer rangi 6 nie sięga więc gorzej niż rangi 4: zatrzymuje pasmo
 * poprzedniego szczebla i dostaje Nocny na dokładkę. Odczyt w drugą stronę
 * („szczebel bez pasma to brak Zasięgu") kazałby awansowi odebrać zdolność, co
 * byłoby jedynym takim miejscem w całym podręczniku.
 */
export function cpredOperatorReach(rank: number): CostCategory | null {
  for (let index = CPRED_OPERATOR_TIERS.length - 1; index >= 0; index -= 1) {
    const tier = CPRED_OPERATOR_TIERS[index]!;
    if (tier.min <= rank && tier.reach !== null) return tier.reach;
  }
  return null;
}

/**
 * Targ dobity i czekający na wykorzystanie — jedna sztuka na karcie, bo
 * jedna transakcja znosi tylko jeden targ (s. 159).
 *
 * Zapisuje go wyłącznie serwer po udanym Targowaniu się (`character:haggle`),
 * a zdejmuje albo zakup, albo ręka Fixera. Ten sam układ, co przy `eddies`
 * z 23b: rzecz, która zmienia cenę, nie może mieć obok siebie drzwi bez rzutu.
 */
export interface CpredHaggleStruck {
  dealId: string;
  /** Procent zniżki przy najbliższym zakupie; 0 dla targów, których VTT nie liczy. */
  discount: number;
  /** Arytmetyka rzutu, dla dymka przy chipie: „19 vs 14". */
  note: string;
  /**
   * Etap 71e (G20): targ dobity przy ladzie tego handlarza — działa tylko
   * u niego. Brak — targ z sumą od MG, działa wszędzie (jak od 30d).
   */
  merchantId?: string;
}

export function readCpredHaggle(raw: unknown): CpredHaggleStruck | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const input = raw as Record<string, unknown>;
  const deal = typeof input.dealId === 'string' ? cpredHaggleDeal(input.dealId) : null;
  if (!deal) return null;
  const discount =
    typeof input.discount === 'number' && Number.isFinite(input.discount)
      ? Math.max(0, Math.min(100, Math.round(input.discount)))
      : (deal.discount ?? 0);
  const merchantId =
    typeof input.merchantId === 'string' &&
    input.merchantId.length > 0 &&
    input.merchantId.length <= 64
      ? input.merchantId
      : undefined;
  return {
    dealId: deal.id,
    discount,
    note: typeof input.note === 'string' ? input.note.slice(0, 120) : '',
    ...(merchantId !== undefined ? { merchantId } : {}),
  };
}

/** Cena po zniżce z dobitego targu — zaokrąglona w górę, na korzyść sprzedawcy. */
export function cpredHaggledPrice(price: number, discount: number): number {
  if (discount <= 0) return price;
  return Math.max(0, Math.ceil((price * (100 - discount)) / 100));
}

export type CpredHaggleProblem = 'NO_ABILITY' | 'UNKNOWN_DEAL' | 'DEAL_ABOVE_RANK' | 'BAD_VALUE';

export const CPRED_HAGGLE_PROBLEMS: Record<CpredHaggleProblem, string> = {
  NO_ABILITY: 'Ta postać nie ma Zdolności Specjalnej Znajomości.',
  UNKNOWN_DEAL: 'Nie ma takiego targu.',
  DEAL_ABOVE_RANK: 'Ten targ jest powyżej poziomu twoich Znajomości.',
  BAD_VALUE: 'Modyfikator drugiej strony jest poza zakresem.',
};

/** Ile wolno wpisać jako „CHA + Handel + Znajomości" drugiej strony. */
export const CPRED_HAGGLE_OPPONENT_MAX = 30;

export function cpredHaggleProblem(
  rank: number | null,
  dealId: unknown,
  opponentBonus: number,
): CpredHaggleProblem | null {
  if (rank === null) return 'NO_ABILITY';
  if (
    !Number.isInteger(opponentBonus) ||
    opponentBonus < 0 ||
    opponentBonus > CPRED_HAGGLE_OPPONENT_MAX
  ) {
    return 'BAD_VALUE';
  }
  if (typeof dealId !== 'string') return 'UNKNOWN_DEAL';
  const deal = cpredHaggleDeal(dealId);
  if (!deal) return 'UNKNOWN_DEAL';
  if (deal.level > rank) return 'DEAL_ABOVE_RANK';
  return null;
}
