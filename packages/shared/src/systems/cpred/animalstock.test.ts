import { describe, expect, it } from 'vitest';
import { CPRED_ANIMAL_COMPENDIUM_FILE, CPRED_DOG_ENTRY_ID } from './animals.js';
import {
  CPRED_ANIMAL_STOCK_MAX,
  cpredAnimalOnCounter,
  cpredAnimalQuote,
  readCpredAnimalStock,
} from './animalstock.js';
import type { AnimalEntry } from './compendium.js';

const dog = CPRED_ANIMAL_COMPENDIUM_FILE.entries[0] as unknown as AnimalEntry;
const portraitUrl = '/uploads/campaigns/c1/portraits/pies.webp';
const row = { id: 'a1', entryId: CPRED_DOG_ENTRY_ID, temperament: 'alert', portraitUrl };

describe('zwierzęta na ladzie (etap 87)', () => {
  it('czyta egzemplarze z kolumny, a zepsuty wiersz odpada sam', () => {
    expect(
      readCpredAnimalStock(
        JSON.stringify([row, { ...row, id: 'a2', temperament: 'leniwy' }, null, { ...row }]),
      ),
    ).toEqual([row]);
    expect(readCpredAnimalStock('nie JSON')).toEqual([]);
    expect(readCpredAnimalStock(undefined)).toEqual([]);
  });

  it('obcy adres portretu nie przechodzi, zła cena wraca do katalogu', () => {
    expect(
      readCpredAnimalStock([{ ...row, portraitUrl: 'https://example.com/pies.png', price: -5 }]),
    ).toEqual([{ ...row, portraitUrl: null }]);
  });

  it('lada ma sufit', () => {
    const many = Array.from({ length: CPRED_ANIMAL_STOCK_MAX + 3 }, (_, i) => ({
      ...row,
      id: `a${i}`,
    }));
    expect(readCpredAnimalStock(many)).toHaveLength(CPRED_ANIMAL_STOCK_MAX);
  });

  it('pies stoi na ladzie od poziomu 4 „Zwierzęta”; „pozostałe” go nie obejmują', () => {
    expect(cpredAnimalOnCounter(dog, { base: 0, categories: { animal: 4 } })).toBe(true);
    expect(cpredAnimalOnCounter(dog, { base: 0, categories: { animal: 3 } })).toBe(false);
    expect(cpredAnimalOnCounter(dog, { base: 4, categories: {} })).toBe(false);
    // Bez asortymentu półka to dokładnie to, co wyłożył MG.
    expect(cpredAnimalOnCounter(dog, null)).toBe(true);
  });

  it('cena: katalog razy mnożnik, własna bez mnożnika, targ schodzi z obu', () => {
    expect(cpredAnimalQuote(dog, {}, { priceMul: 90 })).toEqual({ listed: 9_000, price: 9_000 });
    expect(cpredAnimalQuote(dog, { price: 6_000 }, { priceMul: 90, discount: 10 })).toEqual({
      listed: 6_000,
      price: 5_400,
    });
  });
});
