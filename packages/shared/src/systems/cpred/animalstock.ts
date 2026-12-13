/**
 * Zwierzęta na sprzedaż u handlarza (etap 87, zlecenie MG z 13.12.2026).
 *
 * Każde zwierzę jest **niepowtarzalne**: na ladzie stoi konkretny egzemplarz
 * z własnym portretem i charakterem, a nie wpis „∞” z kompendium. Kupiony
 * znika z lady na dobre; następnego dokłada MG. Wpis Kompendium (`entryId`)
 * daje egzemplarzowi gatunek, opis i cenę — kupić się z niego nie da.
 *
 * Lista żyje w `Merchant.animals` (JSON) i pisze ją wyłącznie serwer.
 */

import { sanitizeTokenImageUrl } from '../../tokens.js';
import { isCreatureTemperament, type CreatureTemperament } from '../../creatures/index.js';
import { cpredAssortmentCovers, type CpredMerchantAssortment } from './assortment.js';
import type { AnimalEntry } from './compendium.js';
import { cpredHaggledPrice } from './roleability.js';
import type { ShopTierContext } from './shop.js';
import { cpredVehicleQuote } from './vehicle-models.js';

/** Najwięcej zwierząt u jednego handlarza — lada, nie schronisko. */
export const CPRED_ANIMAL_STOCK_MAX = 12;
/** Najwyższa własna cena egzemplarza. */
export const CPRED_ANIMAL_PRICE_MAX = 1_000_000;

/** Jeden egzemplarz na ladzie. Sztuk nie ma: drugi pies to drugi wiersz z własnym portretem. */
export interface CpredAnimalForSale {
  id: string;
  /** Wpis Kompendium kategorii `animal` — gatunek, opis i cena katalogowa. */
  entryId: string;
  temperament: CreatureTemperament;
  /** Portret z puli kampanii; `null` tylko ze wzorca bez zestawu portretów (testy, E2E). */
  portraitUrl: string | null;
  /** Własna cena MG — wygrywa z katalogiem i nie mnoży się przez „Cena %”. */
  price?: number;
}

export function isCpredAnimalPrice(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= CPRED_ANIMAL_PRICE_MAX
  );
}

function readAnimalForSale(raw: unknown): CpredAnimalForSale | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const input = raw as Record<string, unknown>;
  if (typeof input.id !== 'string' || input.id.length === 0 || input.id.length > 64) return null;
  if (typeof input.entryId !== 'string' || input.entryId.length === 0) return null;
  if (!isCreatureTemperament(input.temperament)) return null;
  return {
    id: input.id,
    entryId: input.entryId,
    temperament: input.temperament,
    portraitUrl: sanitizeTokenImageUrl(input.portraitUrl ?? null) ?? null,
    ...(isCpredAnimalPrice(input.price) ? { price: input.price } : {}),
  };
}

/** Lada z kolumny `Merchant.animals` albo z paczki. Zepsuty wiersz odpada sam, reszta zostaje. */
export function readCpredAnimalStock(raw: unknown): CpredAnimalForSale[] {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const stock: CpredAnimalForSale[] = [];
  for (const row of value) {
    const animal = readAnimalForSale(row);
    if (!animal || seen.has(animal.id)) continue;
    seen.add(animal.id);
    stock.push(animal);
    if (stock.length === CPRED_ANIMAL_STOCK_MAX) break;
  }
  return stock;
}

/**
 * Czy gracz widzi tego zwierzaka na ladzie. Handlarz z asortymentem sprzedaje
 * zwierzęta tylko do swojego poziomu „Zwierzęta” (pies to poziom 4, Czarny
 * rynek), a bez asortymentu półka to dokładnie to, co wyłożył MG.
 */
export function cpredAnimalOnCounter(
  entry: AnimalEntry,
  assortment: CpredMerchantAssortment | null,
  context: ShopTierContext = {},
): boolean {
  return assortment === null || cpredAssortmentCovers(entry, assortment, context);
}

/** Cena egzemplarza — jedna funkcja dla przycisku i serwera. `null` — wpis bez ceny. */
export function cpredAnimalQuote(
  entry: AnimalEntry,
  animal: Pick<CpredAnimalForSale, 'price'>,
  options: { priceMul?: number; discount?: number } = {},
): { listed: number; price: number } | null {
  if (animal.price === undefined) return cpredVehicleQuote(entry, options);
  return {
    listed: animal.price,
    price: cpredHaggledPrice(animal.price, options.discount ?? 0),
  };
}
