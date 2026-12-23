import { useCharacterStore } from '../../stores/characterStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';

/**
 * Dla kogo Kompendium kupuje i liczy dopasowanie chromu: postać z „+” na
 * sylwetce, potem wybrana na karcie wpisu, potem karta na wierzchu (66e pkt 8:
 * MG z otwartą kartą Iskry dał pancerz Kowalowi), na końcu pierwsza z drużyny.
 * Lista i karta wpisu pytają tu obie, więc znaczek ✓/⚠ na liście i linia
 * werdyktu na karcie nie rozjadą się (etap 78b).
 */
export function useBuyTarget(): { id: string; name: string } | null {
  const characters = useCharacterStore((s) => s.characters);
  const order = useCharacterStore((s) => s.order);
  const openSheets = useCharacterStore((s) => s.openSheets);
  const installTarget = useCompendiumStore((s) => s.installTarget);
  const buyTargetId = useCompendiumStore((s) => s.buyTargetId);
  // Etap 83c2: karta psa na wierzchu nie jest kupującym — pies nie ma portfela.
  const known = (id: string | undefined) =>
    id !== undefined &&
    id !== '' &&
    order.includes(id) &&
    characters[id] !== undefined &&
    !characters[id].data.creature;
  const id = [
    installTarget?.characterId,
    buyTargetId,
    openSheets.findLast((sheet) => known(sheet)),
    order.find((first) => known(first)),
  ].find(known);
  const character = id ? characters[id] : undefined;
  return character ? { id: character.id, name: character.name } : null;
}
