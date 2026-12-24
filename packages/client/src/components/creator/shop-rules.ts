import { useMemo } from 'react';
import type { CompendiumCategory, CreationShopRules } from '@vtt/shared';
import { shopTierContextOf, useCompendiumStore } from '../../stores/compendiumStore.js';

/** Półki z miniaturą rodzaju — na „Sprzęcie” stałaby przy garstce pozycji. */
export function shelfIcons(category: CompendiumCategory): boolean {
  return (
    category === 'weapon' || category === 'armor' || category === 'ammo' || category === 'cyberware'
  );
}

/**
 * The creator's shelf rules for this campaign: Role tools from the data files
 * and the GM's per-entry choices, both from the compendium store.
 */
export function useCreationShopRules(): CreationShopRules {
  const roleTools = useCompendiumStore((s) => s.roleTools);
  const overrides = useCompendiumStore((s) => s.shopTierOverrides);
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  return useMemo(
    () => ({ roleTools, ...shopTierContextOf(overrides, weaponTypeById) }),
    [roleTools, overrides, weaponTypeById],
  );
}
