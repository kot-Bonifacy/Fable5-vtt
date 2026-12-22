/**
 * Price bands (etap 92b) — a leaf without imports: `compendium.ts` puts a band
 * on every entry and `economy.ts` turns the band into money, and the catalogue
 * reaches the character sheet, which reads `economy.ts`.
 */

/** Price bands used by the rulebook's shopping tables ("100 ed (Premium)"). */
export const COST_CATEGORIES = [
  'cheap',
  'everyday',
  'costly',
  'premium',
  'expensive',
  'veryExpensive',
  'luxury',
  'superLuxury',
] as const;
export type CostCategory = (typeof COST_CATEGORIES)[number];

/**
 * Labels of the Polish edition. The ladder is one price per band — 10 Tanie,
 * 20 Codzienne, 50 Drogie, 100 Premium, 500 Kosztowne, 1000 B. kosztowne,
 * 5000 Luksusowe, 10000 Superluksusowe — so „Drogie" sits *below* „Kosztowne",
 * which is the opposite of what the English names suggest.
 */
export const COST_CATEGORY_LABELS: Record<CostCategory, string> = {
  cheap: 'Tanie',
  everyday: 'Codzienne',
  costly: 'Drogie',
  premium: 'Premium',
  expensive: 'Kosztowne',
  veryExpensive: 'Bardzo kosztowne',
  luxury: 'Luksusowe',
  superLuxury: 'Superluksusowe',
};
