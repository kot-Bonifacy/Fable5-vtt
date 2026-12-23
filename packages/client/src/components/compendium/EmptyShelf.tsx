import type { ComponentProps } from 'react';
import { CPRED_NO_WEAPON_TRAITS, SHOP_TIER_LABELS, cyberwareSpotLabel } from '@vtt/shared';
import { NO_CHROME_FILTERS, chromeFiltersActive } from '../../compendium-chrome-ui.js';
import { COMPENDIUM_SHELF_LABELS, useCompendiumStore } from '../../stores/compendiumStore.js';
import { EmptyState } from '../EmptyState.js';
import { shelvesWithHits, type CatalogList } from './catalog-list.js';

/**
 * Trzy różne pustki, trzy różne odpowiedzi (27f): pusta baza czeka na import,
 * pusta kategoria na wpis, a pusty wynik szukania na skasowanie frazy — nie na
 * zakładanie niczego. Do tego puste miejsce na sylwetce i filtry, które
 * odsiały wszystko.
 */
export function EmptyShelf({ list }: { list: CatalogList }) {
  const store = useCompendiumStore();
  return <EmptyState {...emptyAnswer(list, store)} />;
}

function emptyAnswer(
  list: CatalogList,
  store: ReturnType<typeof useCompendiumStore.getState>,
): ComponentProps<typeof EmptyState> {
  const { category, found, counts, searching, spotMinTier } = list;
  const { installTarget, shopTier } = store;
  const phrase = store.query.trim();
  if (store.order.length === 0) {
    return {
      text: 'Kompendium jest puste — MG wczytuje je z rozdziałów podręcznika (skrypt importu w narzędziach).',
    };
  }
  if (installTarget && (spotMinTier !== null || found.length > 0)) {
    const spot = cyberwareSpotLabel(installTarget.spot);
    return {
      text:
        spotMinTier !== null
          ? `Cyborgizacje w miejsce „${spot}” wymagają poziomu sklepu ${spotMinTier} (${SHOP_TIER_LABELS[spotMinTier]}) — kampania ma odblokowany ${shopTier} (${SHOP_TIER_LABELS[shopTier]}).`
          : `Nic w Kompendium nie pasuje do miejsca „${spot}”.`,
      action: { label: 'Pokaż wszystkie cyborgizacje', onClick: store.clearCyberwareInstall },
    };
  }
  if (category === 'cyberware' && chromeFiltersActive(store.chromeFilter) && found.length > 0) {
    return {
      text: 'Żadna cyborgizacja nie pasuje do zaznaczonych filtrów.',
      action: {
        label: 'Zdejmij filtry cyborgizacji',
        onClick: () => store.setChromeFilter(NO_CHROME_FILTERS),
      },
    };
  }
  if (found.length > 0) {
    // Coś jest, tylko cechy albo typ broni to odsiały (01.12).
    return {
      text: 'Żadna broń nie ma naraz zaznaczonych cech i typu.',
      action: {
        label: 'Zdejmij filtry broni',
        onClick: () => {
          store.setWeaponTraits(CPRED_NO_WEAPON_TRAITS);
          list.setWeaponType(null);
        },
      },
    };
  }
  const elsewhere = shelvesWithHits(list);
  const best = elsewhere[0];
  if (searching && category && best) {
    const hits = elsewhere.map((id) => `${COMPENDIUM_SHELF_LABELS[id]} (${counts[id]})`);
    return {
      text: `Nic nie pasuje do „${phrase}” w kategorii „${COMPENDIUM_SHELF_LABELS[category]}”. Znalezione w: ${hits.join(', ')}.`,
      action: {
        label: `Pokaż: ${COMPENDIUM_SHELF_LABELS[best]}`,
        onClick: () => store.setCategory(best),
      },
    };
  }
  if (searching) {
    return {
      text: `Nic nie pasuje do „${phrase}” w żadnej kategorii.`,
      action: { label: 'Wyczyść szukanie', onClick: () => store.setQuery('') },
    };
  }
  return {
    text: 'Ta kategoria jest pusta.',
    ...(list.isGm ? { action: { label: '+ Własny wpis', onClick: () => store.edit('new') } } : {}),
  };
}
