import { CREATURE_SPECIES_LABELS } from '@vtt/shared';
import { useCharacterStore } from '../../stores/characterStore.js';
import { animalMasterId, animalsOf } from '../../creature-cards.js';

/**
 * Zwierzę zapisane przy karcie pana (zlecenie MG z 20.12): wiersz „Pies”
 * z imieniem, klik otwiera kartę zwierzęcia. Psa nie wybiera się jako postaci
 * — należy do kogoś z drużyny i stąd się do niego dochodzi.
 */
export function MasterAnimals({ masterId }: { masterId: string }) {
  const order = useCharacterStore((s) => s.order);
  const characters = useCharacterStore((s) => s.characters);
  const openSheet = useCharacterStore((s) => s.openSheet);
  return animalsOf(masterId, order, characters).map((id) => {
    const pet = characters[id]!;
    return (
      <div key={id} className="cp-field cp-row">
        <span className="cp-label">{CREATURE_SPECIES_LABELS[pet.data.creature!.species]}</span>
        <button
          type="button"
          className="cp-card-link"
          onClick={() => openSheet(id)}
          title="Otwórz kartę zwierzęcia"
        >
          {pet.name}
        </button>
      </div>
    );
  });
}

/** Druga strona tego samego powiązania: na karcie psa — czyj jest. */
export function AnimalMaster({ characterId }: { characterId: string }) {
  const characters = useCharacterStore((s) => s.characters);
  const openSheet = useCharacterStore((s) => s.openSheet);
  const masterId = animalMasterId(characterId, characters);
  if (!masterId) return null;
  return (
    <div className="cp-field cp-row">
      <span className="cp-label">Właściciel</span>
      <button
        type="button"
        className="cp-card-link"
        onClick={() => openSheet(masterId)}
        title="Otwórz kartę właściciela"
      >
        {characters[masterId]!.name}
      </button>
    </div>
  );
}
