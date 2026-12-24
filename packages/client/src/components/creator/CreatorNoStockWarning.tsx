import { useMemo } from 'react';
import {
  cpredWeaponsWithoutStock,
  isWeaponEntry,
  resolveWeapon,
  type CpredCharacterData,
} from '@vtt/shared';
import { useCompendiumStore } from '../../stores/compendiumStore.js';

/**
 * „Broń bez zapasu amunicji: …” (etap 46c) — kupiona broń przychodzi
 * załadowana, ale bez naboi w ekwipunku przeładowanie odmówi.
 */
export function CreatorNoStockWarning({ sheet }: { sheet: CpredCharacterData }) {
  const entriesById = useCompendiumStore((s) => s.entries);
  const weaponTypes = useCompendiumStore((s) => s.weaponTypeById);
  const names = useMemo(() => {
    const types = new Map(Object.entries(weaponTypes));
    // Dwie sztuki tej samej broni (gratis Roli i koszyk) to jedna nazwa.
    return [
      ...new Set(
        cpredWeaponsWithoutStock(sheet, (compendiumId) => {
          const entry = compendiumId ? entriesById[compendiumId] : undefined;
          return entry && isWeaponEntry(entry)
            ? resolveWeapon(entry, { weaponTypeById: types })
            : null;
        }),
      ),
    ];
  }, [sheet, entriesById, weaponTypes]);
  if (names.length === 0) return null;
  return (
    <p className="creator-no-stock" role="note">
      Broń bez zapasu amunicji: {names.join(', ')}. Magazynek jest pełny, ale przeładować się nie da
      — dokup amunicję na półce „Amunicja”.
    </p>
  );
}
