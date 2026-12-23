import { type CpredAbilityTier, cpredAbilityTierAt } from './tiers.js';

// ───────────────────── Wiarygodność (Media, s. 151–153) ─────────────────────

export const CPRED_CREDIBILITY_ABILITY = 'Wiarygodność';

export interface CpredCredibilityTier extends CpredAbilityTier {
  /** Dostęp — z kim Media umie się skontaktować. */
  access: string;
  /** Zasięg — do ilu odbiorców dociera materiał. */
  audience: string;
  /** Rzetelność — szansa N na 10, że publika da wiarę materiałowi. */
  reliability: number;
  /** Efekt — skala zmian, jakie publikacja powoduje. */
  effect: string;
}

export const CPRED_CREDIBILITY_TIERS: readonly CpredCredibilityTier[] = [
  {
    id: 'credibility-1-2',
    min: 1,
    max: 2,
    page: 152,
    access: 'Przywódcy z sąsiedztwa, szefowie gangów, lokalni urzędnicy',
    audience: 'Tylko najbliższa okolica.',
    reliability: 2,
    effect: 'Drobne zmiany: płotki dostają nauczkę i może trochę się pohamują.',
  },
  {
    id: 'credibility-3-4',
    min: 3,
    max: 4,
    page: 152,
    access:
      'Szefowie gangów z całego Miasta, drobni politycy, kierownicy średniego szczebla, znane twarze z dzielnicy',
    audience: 'Masz rozpoznawalne nazwisko w lokalnym Kanale Aktualności albo Banku Danych.',
    reliability: 3,
    effect: 'Widoczne skutki: drobni gracze półświatka idą siedzieć albo tracą wpływy.',
  },
  {
    id: 'credibility-5-6',
    min: 5,
    max: 6,
    page: 152,
    access: 'Grube ryby Miasta: radni, lokalne gwiazdy',
    audience: 'Czyta i ogląda cię całe Miasto — Kanały Aktualności i TV.',
    reliability: 4,
    effect: 'Miasto się zmienia: grube ryby trafiają za kraty, rada uchwala nowe przepisy.',
  },
  {
    id: 'credibility-7-8',
    min: 7,
    max: 8,
    page: 152,
    access: 'Dyrektorzy miejscowych Korporacji, władze Miasta, znane gwiazdy',
    audience: 'Twoje materiały zna cały stan, a Ty jesteś już trochę gwiazdą.',
    reliability: 5,
    effect: 'Skutki w kilku miastach; średnie Korporacje i urzędy tracą wpływy.',
  },
  {
    id: 'credibility-9',
    min: 9,
    max: 9,
    page: 152,
    access: 'Regionalne kierownictwo Korporacji, politycy stanowi, sławy',
    audience: 'Rozpoznaje cię spora część kraju — z ogólnokrajowego kanału informacyjnego.',
    reliability: 6,
    effect: 'Skutki w całym kraju: upadają wielkie Korporacje albo rząd.',
  },
  {
    id: 'credibility-10',
    min: 10,
    max: 10,
    page: 153,
    access: 'Przywódcy światowi, prezesi wielkich Korporacji, gwiazdy znane wszędzie',
    audience: 'Zna cię cały świat; ważne osoby przychodzą, gdy coś ma wyciec dyskretnie.',
    reliability: 7,
    effect: 'Świat się zmienia: upadają rządy i Megakorporacje, rodzą się prawa międzynarodowe.',
  },
];

export function cpredCredibilityTierAt(rank: number): CpredCredibilityTier | null {
  return cpredAbilityTierAt(CPRED_CREDIBILITY_TIERS, rank);
}

/** Test Rzetelności to jedna k10 i nic więcej (s. 151). */
export const CPRED_RELIABILITY_DIE = 10;

/**
 * Dowody w materiale. Podręcznik drukuje dwie premie, które się sumują: +1 za
 * co najmniej jeden solidny, czytelny dowód i +2 za więcej niż cztery
 * nie do podważenia. Ponieważ materiał z pięcioma
 * niepodważalnymi dowodami ma tym samym ten jeden rzetelny, trzeci stopień
 * niesie sumę obu — i dlatego to jedna lista, a nie dwa niezależne pola.
 */
export const CPRED_PROOF_LEVELS = ['none', 'solid', 'irrefutable'] as const;
export type CpredProofLevel = (typeof CPRED_PROOF_LEVELS)[number];

export const CPRED_PROOF_BONUS: Record<CpredProofLevel, number> = {
  none: 0,
  solid: 1,
  irrefutable: 3,
};

export const CPRED_PROOF_LABELS: Record<CpredProofLevel, string> = {
  none: 'Bez twardych dowodów',
  solid: 'Rzetelny, zrozumiały dowód (+1)',
  irrefutable: 'Ponad 4 niepodważalne dowody (+1 i +2)',
};

/** Szansa „N na 10”, że publika da wiarę — z rangi i z dowodów w materiale. */
export function cpredReliabilityChance(rank: number, proof: CpredProofLevel): number {
  const tier = cpredCredibilityTierAt(rank);
  if (!tier) return 0;
  return Math.max(0, Math.min(CPRED_RELIABILITY_DIE, tier.reliability + CPRED_PROOF_BONUS[proof]));
}

/** „Szansa 2 na 10" znaczy: 1 albo 2 na kości. Przy szansie 10 wierzą zawsze. */
export function cpredAudienceBelieves(roll: number, chance: number): boolean {
  return roll >= 1 && roll <= chance;
}

/**
 * Pogłoski (s. 151). MG co najmniej dwa razy w tygodniu rzuca w ukryciu
 * Wiarygodność + 1k10 — kolumna „Zasłyszane" to progi tego rzutu,
 * kolumna „Aktywne" to PT zwykłego Testu Umiejętności, gdy Media szuka sam
 * (Przeszukiwanie baz danych, Konwersacja, Przesłuchiwanie).
 */
export interface CpredRumourTier {
  id: string;
  name: string;
  description: string;
  /** PT potajemnego rzutu MG. */
  passive: number;
  /** PT Testu Umiejętności, gdy Media szuka aktywnie. */
  active: number;
}

export const CPRED_RUMOUR_TIERS: readonly CpredRumourTier[] = [
  {
    id: 'vague',
    name: 'Mglista pogłoska',
    description: 'Absolutne minimum informacji — tyle, by ruszyć z poszukiwaniem prawdy.',
    passive: 7,
    active: 13,
  },
  {
    id: 'typical',
    name: 'Typowa pogłoska',
    description: 'Wystarczy, żeby śledztwo ruszyło o krok dalej.',
    passive: 9,
    active: 15,
  },
  {
    id: 'confirmed',
    name: 'Sprawdzona pogłoska',
    description: 'Jak typowa, ale z konkretami: nazwiska, miejsca, daty.',
    passive: 11,
    active: 17,
  },
  {
    id: 'detailed',
    name: 'Szczegółowa pogłoska',
    description: 'Zawiera to, co po sprawdzeniu bywa materiałem dowodowym reportażu.',
    passive: 13,
    active: 21,
  },
];

/** Ile razy w tygodniu MG rzuca ten Test — co najmniej dwa. */
export const CPRED_RUMOUR_ROLLS_PER_WEEK = 2;

/**
 * Pogłoska, którą przynosi ten wynik — najwyższy pobity próg.
 *
 * Remis nie zdaje — tabela żąda wyniku ponad PT i tak samo działa ogólna
 * zasada Testu (s. 130–131). Do 30.08 stało tu `>=` na podstawie decyzji MG z 28.08, która
 * cytowała nieistniejące w polskim wydaniu „równy lub wyższy"; poprawione.
 */
export function cpredRumourHeard(total: number): CpredRumourTier | null {
  let best: CpredRumourTier | null = null;
  for (const tier of CPRED_RUMOUR_TIERS) if (total > tier.passive) best = tier;
  return best;
}
