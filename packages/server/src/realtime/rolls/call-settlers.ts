import type { CreatureCommandKind } from '@vtt/shared';
import { isCreatureCommandKind } from '@vtt/shared';
import { RealtimeError, type RealtimeDeps } from '../registry.js';

/**
 * Szew między rzutem z wezwania a tym, co po nim rusza na mapie (etap 92p).
 *
 * Zdany rozkaz każe psu ugryźć, a zepsute rozbrajanie odpala strefę, która
 * strzela — i jedno, i drugie rzuca kolejnymi kartami, czyli wraca do rzutu.
 * Rzut nie importuje więc psa ani stref: podają tu swoje rozliczenie przy
 * ładowaniu. Rozliczenie, które samo nie rzuca kośćmi, `rolls/called.ts` woła
 * wprost.
 */

/** Adres rozkazu na zapisanym wezwaniu (etap 83d) — nigdy z żądania klienta. */
export interface AnimalOrderAddress {
  characterId: string;
  command: CreatureCommandKind;
  targetId?: string;
}

export function isAnimalOrderAddress(raw: unknown): raw is AnimalOrderAddress {
  if (typeof raw !== 'object' || raw === null) return false;
  const value = raw as Record<string, unknown>;
  return (
    typeof value.characterId === 'string' &&
    isCreatureCommandKind(value.command) &&
    (value.targetId === undefined || typeof value.targetId === 'string')
  );
}

/** Wynik Testu rozbrajania strefy (etap 58b). */
export interface DisarmTestResult {
  zoneId: number;
  tokenId: string;
  characterId: string;
  success: boolean;
  total: number;
  dv: number;
}

interface CallSettlers {
  /** `animal-orders.ts` */
  animalOrder: (
    deps: RealtimeDeps,
    campaignId: string,
    address: AnimalOrderAddress,
    success: boolean,
  ) => Promise<void>;
  /** `zones.ts` */
  disarm: (deps: RealtimeDeps, campaignId: string, result: DisarmTestResult) => Promise<void>;
}

const settlers: Partial<CallSettlers> = {};

export function provideCallSettler<K extends keyof CallSettlers>(
  kind: K,
  settle: CallSettlers[K],
): void {
  settlers[kind] = settle;
}

export function callSettler<K extends keyof CallSettlers>(kind: K): CallSettlers[K] {
  const settle = settlers[kind];
  if (!settle) throw new RealtimeError('INTERNAL');
  return settle;
}
