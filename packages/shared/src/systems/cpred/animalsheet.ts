/**
 * Karta nowego psa (etap 83b) — to, co zakup (`animal:buy`, 83c) zapisuje
 * jako dane karty. Osobny plik, bo potrzebuje `character.ts`, a `animals.ts`
 * jest przez `character.ts` importowany.
 */

import {
  createCreatureState,
  type CreatureSpecies,
  type CreatureTemperament,
} from '../../creatures/index.js';
import { CPRED_DOG_HP, CPRED_DOG_SKILLS, CPRED_DOG_STATS } from './animals.js';
import {
  createDefaultCharacterData,
  normalizeCharacterData,
  type CpredCharacterData,
} from './character.js';
import { humanityMaxWith } from './cyberware.js';
import { createDefaultStatBlock } from './statblock.js';

/**
 * Pełna karta psa: Cechy i Umiejętności psa bojowego, wydrukowane PW 25 na
 * pełnym liczniku, Szczęście 0, Kły (dokłada normalizacja), bez Roli,
 * pieniędzy i ekwipunku. Umiejętności, których rejestr kampanii nie zna
 * (próbka z repo nie ma Wytrwałości), odpadną przy pierwszym odczycie karty.
 */
export function cpredAnimalSheet(
  species: CreatureSpecies,
  temperament: CreatureTemperament,
  ownerCharacterId: string | null = null,
): CpredCharacterData {
  const stats = { ...CPRED_DOG_STATS };
  const base = createDefaultCharacterData();
  return normalizeCharacterData({
    ...base,
    stats,
    hpCurrent: CPRED_DOG_HP,
    luckCurrent: 0,
    humanityCurrent: humanityMaxWith(stats, []),
    skills: { ...CPRED_DOG_SKILLS },
    statBlock: { ...createDefaultStatBlock(), hpMax: CPRED_DOG_HP },
    creature: createCreatureState(species, temperament, ownerCharacterId),
  });
}
