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

/** Tyle z karty, ile trzeba, żeby powiązać zwierzę z jego panem. */
interface CardWithCreature {
  data: { creature?: { ownerCharacterId: string | null } | null | undefined };
}

/**
 * Pan zwierzęcia, jeśli jego karta jest u tego widza (zlecenie MG z 20.12).
 * `null` — to nie zwierzę, pies bez pana albo karta pana niewidoczna.
 */
export function animalMasterId(
  characterId: string,
  characters: Record<string, CardWithCreature | undefined>,
): string | null {
  const masterId = characters[characterId]?.data.creature?.ownerCharacterId ?? null;
  return masterId && characters[masterId] ? masterId : null;
}

/** Zwierzęta postaci w kolejności `order` (dziś najwyżej jedno — `CPRED_ANIMALS_PER_OWNER`). */
export function animalsOf(
  masterId: string,
  order: readonly string[],
  characters: Record<string, CardWithCreature | undefined>,
): string[] {
  return order.filter((id) => characters[id]?.data.creature?.ownerCharacterId === masterId);
}

/**
 * Lista kart ze zwierzętami wpiętymi zaraz pod swoim panem (zlecenie MG
 * z 20.12: pies nie stoi na liście na równi z ludźmi). Zwierzę, którego pana
 * na tej liście nie ma, zostaje na swoim miejscu.
 */
export function animalsUnderMasters(
  ids: readonly string[],
  characters: Record<string, CardWithCreature | undefined>,
): string[] {
  const listed = new Set(ids);
  const tucked = (id: string) => {
    const masterId = characters[id]?.data.creature?.ownerCharacterId;
    return Boolean(masterId && masterId !== id && listed.has(masterId));
  };
  const result: string[] = [];
  for (const id of ids) {
    if (tucked(id)) continue;
    result.push(id);
    for (const other of ids) {
      if (
        other !== id &&
        tucked(other) &&
        characters[other]?.data.creature?.ownerCharacterId === id
      )
        result.push(other);
    }
  }
  return result;
}
