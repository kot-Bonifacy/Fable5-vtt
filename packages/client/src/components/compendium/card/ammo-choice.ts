import { useMemo, useState } from 'react';
import type { CpredCalibreOption } from '@vtt/shared';
import {
  CPRED_AMMO_PACK_SIZE,
  cpredCalibreKey,
  cpredCalibreOptions,
  isAmmoEntry,
  toAmmoProfile,
} from '@vtt/shared';
import type { AmmoPurchaseChoice } from '../../../compendium-items.js';
import { useCompendiumStore } from '../../../stores/compendiumStore.js';
import type { EntryDeal } from './entry-deal.js';

export interface AmmoChoice {
  calibres: CpredCalibreOption[];
  calibre: CpredCalibreOption | undefined;
  setCalibre: (weaponTypeId: string) => void;
  packs: number;
  setPacks: (packs: number) => void;
  packSize: number;
  /** Do zakupu i „Dodaj za darmo”; `undefined` — wpis nie jest amunicją na paczki. */
  purchase: AmmoPurchaseChoice | undefined;
}

/**
 * Etap 46c: amunicja — kaliber (rodzina z pola „Amunicja” typu broni)
 * i liczba paczek (s. 344: 10 naboi albo 1 granat). Domyślny kaliber to
 * pierwszy, do którego postać ma broń.
 */
export function useAmmoChoice({ entry, sheet }: EntryDeal): AmmoChoice {
  const weaponTypeById = useCompendiumStore((s) => s.weaponTypeById);
  const calibres = useMemo(
    () =>
      isAmmoEntry(entry)
        ? cpredCalibreOptions(toAmmoProfile(entry), Object.values(weaponTypeById))
        : [],
    [entry, weaponTypeById],
  );
  const [picked, setCalibre] = useState('');
  const [packs, setPacks] = useState(1);
  const own = calibres.find((option) =>
    (sheet?.weapons ?? []).some(
      (row) => cpredCalibreKey(row.ammoType) === cpredCalibreKey(option.calibre),
    ),
  );
  const calibre = calibres.find((option) => option.weaponTypeId === picked) ?? own ?? calibres[0];
  return {
    calibres,
    calibre,
    setCalibre,
    packs,
    setPacks,
    packSize: calibre ? CPRED_AMMO_PACK_SIZE[calibre.pattern] : 1,
    purchase: calibre ? { weaponTypeId: calibre.weaponTypeId, packs } : undefined,
  };
}
