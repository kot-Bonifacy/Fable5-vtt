/* ══════════════════════════════════════════════════════════════════════════ *
 *  Etap 30d — cztery Zdolności, które nie dotykają wymiany ognia
 *
 *  Rocker, Fixer, Nomada i Media zamykają etap 30, a łączy je kształt, którego
 *  poprzednie trzy sesje nie miały: **drabina rang**. Podręcznik drukuje je
 *  ramkami „POZIOMY 1 I 2", „POZIOMY 3 I 4"… aż do dziewiątki, gdzie przestaje
 *  parować — więc szczeblem jest przedział, nie liczba, i stąd `min`/`max`
 *  zamiast wiersza na każdy poziom.
 *
 *  Wszystko, co poniżej, jest czytane **z samej karty**: ranga plus tabela.
 *  Świat (kto jest fanem, kto sprzedaje, kto uwierzy) zostaje przy MG i nigdzie
 *  tu nie wchodzi — dokładnie tak, jak planer ataku zostawia zasięgi mapie.
 * ══════════════════════════════════════════════════════════════════════════ */

/** Wspólny szczebel drabiny: przedział rang plus strona, na której stoi. */
export interface CpredAbilityTier {
  id: string;
  /** Najniższa i najwyższa ranga tego szczebla — „POZIOMY 7 I 8" to 7 i 8. */
  min: number;
  max: number;
  page: number;
}

/** Szczebel, na którym stoi ta ranga; null poniżej pierwszego (ranga 0). */
export function cpredAbilityTierAt<T extends CpredAbilityTier>(
  tiers: readonly T[],
  rank: number,
): T | null {
  return tiers.find((tier) => rank >= tier.min && rank <= tier.max) ?? null;
}

/** Szczeble aż do tej rangi włącznie — cała droga, którą postać przeszła. */
export function cpredAbilityTiersUpTo<T extends CpredAbilityTier>(
  tiers: readonly T[],
  rank: number,
): T[] {
  return tiers.filter((tier) => tier.min <= rank);
}
