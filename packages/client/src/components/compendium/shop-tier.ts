import { useMemo } from 'react';
import type { ShopTierContext } from '@vtt/shared';
import { shopTierContextOf, useCompendiumStore } from '../../stores/compendiumStore.js';

/** Wybory MG i nazwy typów broni — to, czego chce każde pytanie o poziom sklepu wpisu. */
export function useShopTierContext(): ShopTierContext {
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const overrides = useCompendiumStore((s) => s.shopTierOverrides);
  return useMemo(() => shopTierContextOf(overrides, weaponTypeById), [overrides, weaponTypeById]);
}
