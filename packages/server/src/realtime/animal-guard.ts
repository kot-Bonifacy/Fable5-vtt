import type { CpredAnimalAct, CpredCharacterData, CpredRegistry } from '@vtt/shared';
import { cpredAnimalRefusal, parseCharacterData, readCreatureState } from '@vtt/shared';
import { RealtimeError } from './registry.js';

/**
 * Blokady psa na ścieżkach serwera (etap 83c1) — osobny moduł bez zależności,
 * żeby woła go każda ścieżka (ekonomia, chrom, ekwipunek, Sieć, fotele, PD)
 * bez pętli importów z `animals.ts`.
 *
 * Kod odmowy i zdanie po polsku daje `shared` (`cpredAnimalRefusal`,
 * `CPRED_ANIMAL_REFUSALS`). Ostatnią strażą zostaje normalizacja karty, która
 * zwierzęciu i tak zdejmuje pancerz, chrom i Wyposażenie (`cpredAnimalBody`) —
 * blokada mówi „nie”, zanim ktoś zapłaci albo coś zniknie po cichu.
 */
export function refuseAnimal(
  sheet: Pick<CpredCharacterData, 'creature'>,
  act: CpredAnimalAct,
): void {
  const refusal = cpredAnimalRefusal(sheet, act);
  if (refusal) throw new RealtimeError(refusal);
}

/** Pies w trybie „Samodzielnie” (83d), czytany z surowej karty — rzuca za niego serwer. */
export function animalPlaysItself(data: string): boolean {
  if (!data.includes('"creature"')) return false;
  try {
    const creature = (JSON.parse(data) as { creature?: unknown }).creature;
    return readCreatureState(creature)?.mode === 'auto';
  } catch {
    return false;
  }
}

/** To samo z surowej karty z bazy; bez karty (statysta, figura bez karty) — nic. */
export function refuseAnimalCard(
  registry: CpredRegistry,
  card: { data: string } | null | undefined,
  act: CpredAnimalAct,
): void {
  if (!card) return;
  // Tani odsiew: parsowanie karty tylko wtedy, gdy w ogóle może być psem.
  if (!card.data.includes('"creature"')) return;
  refuseAnimal(parseCharacterData(card.data, registry), act);
}
