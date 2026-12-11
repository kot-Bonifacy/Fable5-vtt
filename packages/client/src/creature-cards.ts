import { useCharacterStore } from './stores/characterStore.js';

/**
 * Czy figura albo karta to zwierzę (etap 83c2). Pies gracza ma ten sam
 * `ownerId` co jego postać, więc każde miejsce klienta, które szuka „mojej
 * postaci” po właścicielu (domyślna figura belki, kadr na start sceny,
 * plakat „Poza sceną”, kupujący w Kompendium), musi go pominąć — inaczej
 * belka i kamera łapią psa, gdy jego imię jest pierwsze w alfabecie.
 */
export function isCreatureCard(characterId: string | null | undefined): boolean {
  if (!characterId) return false;
  return Boolean(useCharacterStore.getState().characters[characterId]?.data.creature);
}

/** Figury gracza z ludźmi na przodzie — pies dopiero, gdy nie ma nikogo innego. */
export function peopleFirst<T extends { characterId?: string | null }>(tokens: T[]): T[] {
  const people = tokens.filter((token) => !isCreatureCard(token.characterId));
  const animals = tokens.filter((token) => isCreatureCard(token.characterId));
  return [...people, ...animals];
}
