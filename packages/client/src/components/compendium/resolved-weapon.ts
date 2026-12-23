import { useMemo } from 'react';
import type { CompendiumEntry, ResolvedWeapon } from '@vtt/shared';
import { resolveWeapon } from '@vtt/shared';
import { useCompendiumStore } from '../../stores/compendiumStore.js';

/** Broń z liczbami typu bazowego; `null` dla każdego innego wpisu. */
export function useResolvedWeapon(entry: CompendiumEntry): ResolvedWeapon | null {
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  return useMemo(
    () =>
      entry.category === 'weapon'
        ? resolveWeapon(entry, { weaponTypeById: new Map(Object.entries(weaponTypeById)) })
        : null,
    [entry, weaponTypeById],
  );
}
