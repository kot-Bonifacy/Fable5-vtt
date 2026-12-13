import { randomBytes } from 'node:crypto';
import { CPRED_DOG_ENTRY_ID, type CreatureTemperament } from '@vtt/shared';
import type { PrismaClient } from './db.js';

/**
 * Pies na sprzedaż dla testów (etap 87) — tylko dla `*.test.ts`.
 *
 * Od 87 psa kupuje się wyłącznie z lady, więc test, któremu chodzi o psa, a nie
 * o sklep, dostaje gotowego zdalnego handlarza z jednym egzemplarzem i kupuje
 * go `animal:buy`. Układanie lady przez MG sprawdza `animals.test.ts`.
 */
export async function dogForSale(
  built: { prisma: PrismaClient },
  campaignId: string,
  temperament: CreatureTemperament = 'alert',
): Promise<{ merchantId: string; animalId: string }> {
  const animalId = randomBytes(6).toString('hex');
  const keeper = await built.prisma.character.create({
    data: { campaignId, name: 'Hodowca', data: '{}' },
  });
  const merchant = await built.prisma.merchant.create({
    data: {
      campaignId,
      characterId: keeper.id,
      open: true,
      access: 'remote',
      animals: JSON.stringify([
        { id: animalId, entryId: CPRED_DOG_ENTRY_ID, temperament, portraitUrl: null },
      ]),
    },
  });
  return { merchantId: merchant.id, animalId };
}
