import { describe, expect, it } from 'vitest';
import type {
  CompendiumEntry,
  CpredChromeItem,
  CpredChromeService,
  CyberwareEntry,
  MerchantView,
} from '@vtt/shared';
import {
  chromeBackpackItemId,
  chromeCleanItemId,
  chromeClinicFocusItemId,
  chromeClinicSpotLabel,
  chromeEntryUcValue,
  isChromeOnlyMerchant,
  sortChromeShelfItems,
  visibleChromeClinicTabs,
} from './chrome-clinic-ui.js';
import { useChromeClinicStore } from './stores/chromeClinicStore.js';
import { useHelpStore } from './stores/helpStore.js';

function merchant(partial: Partial<MerchantView> = {}): MerchantView {
  return {
    id: 'm1',
    name: 'Doktor Kostka',
    access: 'reach',
    betweenSessions: false,
    priceMul: 100,
    buyBackPct: 50,
    cash: 10000,
    assortment: null,
    rows: [],
    ...partial,
  };
}

function chromeEntry(id: string, extra: Partial<CyberwareEntry> = {}): CyberwareEntry {
  return {
    id,
    category: 'cyberware',
    name: id,
    source: 'core',
    ...extra,
  } as CyberwareEntry;
}

function chromeItem(id: string, extra: Partial<CpredChromeItem> = {}): CpredChromeItem {
  return {
    id: `shelf:${id}`,
    service: 'shelf',
    label: id,
    entryId: id,
    price: 1000,
    dv: 15,
    ...extra,
  };
}

describe('chrome-clinic-ui (etap 84b)', () => {
  describe('isChromeOnlyMerchant', () => {
    it('zwraca true dla sklepu z samym asortymentem cyberware nawet po odkupie rzeczy', () => {
      const kostka = merchant({
        assortment: { base: 0, categories: { cyberware: 3 } },
        rows: [
          {
            list: 'gear',
            rowId: 'r1',
            name: 'Stara Cyberręka',
            detail: '',
            qty: 1,
            stackable: false,
            price: 5000,
            infinite: false,
          },
        ],
      });
      expect(isChromeOnlyMerchant(kostka)).toBe(true);
    });

    it('zwraca false dla sklepu z innymi kategoriami i towarem na półce', () => {
      const hybrid = merchant({
        assortment: { base: 1, categories: { cyberware: 2 } },
        rows: [
          {
            list: 'gear',
            rowId: 'kat:gear.latarka',
            name: 'Latarka',
            detail: '',
            qty: 1,
            stackable: true,
            price: 100,
            infinite: true,
            catalog: true,
          },
        ],
      });
      expect(isChromeOnlyMerchant(hybrid)).toBe(false);
    });

    it('zwraca true dla pustej półki bez asortymentu i false gdy stoją wiersze lub pojazdy', () => {
      expect(isChromeOnlyMerchant(merchant())).toBe(true);
      expect(
        isChromeOnlyMerchant(
          merchant({
            rows: [
              {
                list: 'weapons',
                rowId: 'w1',
                name: 'Pistolet',
                detail: '',
                qty: 1,
                stackable: false,
                price: 500,
                infinite: false,
              },
            ],
          }),
        ),
      ).toBe(false);
      expect(isChromeOnlyMerchant(merchant({ repairsVehicles: true }))).toBe(false);
    });
  });

  describe('visibleChromeClinicTabs', () => {
    const emptyTabs = (): Record<CpredChromeService, CpredChromeItem[]> => ({
      shelf: [],
      backpack: [],
      clean: [],
      remove: [],
      therapy: [],
      harvest: [],
    });

    it('zostawia cztery stałe zakładki i chowa puste Oczyszczenie oraz Z ciała', () => {
      expect(visibleChromeClinicTabs(emptyTabs())).toEqual([
        'shelf',
        'backpack',
        'remove',
        'therapy',
      ]);
    });

    it('pokazuje Oczyszczenie i Z ciała, gdy mają co najmniej jedną pozycję', () => {
      const tabs = emptyTabs();
      tabs.clean.push(chromeItem('clean1', { service: 'clean' }));
      expect(visibleChromeClinicTabs(tabs)).toEqual([
        'shelf',
        'backpack',
        'clean',
        'remove',
        'therapy',
      ]);
      tabs.harvest.push(chromeItem('harv1', { service: 'harvest' }));
      expect(visibleChromeClinicTabs(tabs)).toEqual([
        'shelf',
        'backpack',
        'clean',
        'remove',
        'therapy',
        'harvest',
      ]);
    });
  });

  describe('chromeClinicSpotLabel', () => {
    it('rozróżnia podstawę od opcji w pudełkach sylwetki, a strefy i czipy zostawia czyste', () => {
      expect(chromeClinicSpotLabel({ window: 'armRight', kind: 'foundation' })).toBe(
        'Prawa cyberręka (podstawa)',
      );
      expect(chromeClinicSpotLabel({ window: 'armRight', kind: 'option' })).toBe(
        'Prawa cyberręka (opcje)',
      );
      expect(chromeClinicSpotLabel({ window: 'neural', kind: 'chip' })).toBe('Gniazda czipów');
      expect(chromeClinicSpotLabel({ window: 'internal', kind: 'option' })).toBe('Wnętrze ciała');
    });
  });

  describe('chromeEntryUcValue i sortChromeShelfItems', () => {
    const entries: Record<string, CompendiumEntry> = {
      a: chromeEntry('a', { type: 'cyberoptics', humanityLoss: '2k6', humanityLossFixed: 7 }),
      b: chromeEntry('b', {
        type: 'fashionware',
        humanityLoss: '1k6',
        humanityLossHalved: true,
        humanityLossFixed: 2,
      }),
      c: chromeEntry('c', { type: 'cyberlimb', humanityLoss: '4k6', humanityLossFixed: 14 }),
      d: chromeEntry('d', { type: 'fashionware' }),
    };

    it('liczy średnie UC z kości (także połówki) i 0 dla wpisu bez UC', () => {
      expect(chromeEntryUcValue(entries.a as CyberwareEntry)).toBe(7);
      expect(chromeEntryUcValue(entries.b as CyberwareEntry)).toBe(1.75);
      expect(chromeEntryUcValue(entries.d as CyberwareEntry)).toBe(0);
      expect(chromeEntryUcValue(undefined)).toBeNull();
    });

    it('przy sortowaniu trzyma dostępne na górze, a zablokowane na dole — oba bloki posortowane', () => {
      const items = [
        chromeItem('c', { label: 'Zeta', price: 5000, blocked: 'MISSING_FOUNDATION' }),
        chromeItem('a', { label: 'Beta', price: 3000 }),
        chromeItem('b', { label: 'Alfa', price: 1000, blocked: 'NO_SLOTS_HERE' }),
        chromeItem('d', { label: 'Gamma', price: 500 }),
      ];

      expect(sortChromeShelfItems(items, 'name', entries).map((i) => i.label)).toEqual([
        'Beta',
        'Gamma',
        'Alfa',
        'Zeta',
      ]);
      expect(sortChromeShelfItems(items, 'price', entries).map((i) => i.label)).toEqual([
        'Gamma',
        'Beta',
        'Alfa',
        'Zeta',
      ]);
      expect(sortChromeShelfItems(items, 'uc', entries).map((i) => i.label)).toEqual([
        'Gamma',
        'Beta',
        'Alfa',
        'Zeta',
      ]);
    });
  });

  describe('helpStore.openTab', () => {
    it('otwiera Poradnik na wskazanej zakładce niezależnie od poprzedniej', () => {
      useHelpStore.setState({ open: false, tab: 'shortcuts' });
      useHelpStore.getState().openTab('chrome');
      expect(useHelpStore.getState().open).toBe(true);
      expect(useHelpStore.getState().tab).toBe('chrome');
    });
  });

  describe('chromeClinicFocusItemId i chromeClinicStore (etap 84d)', () => {
    it('buduje itemId dla plecaka, oczyszczenia i zachowuje zgodność z rowId dla wyjęcia', () => {
      expect(chromeBackpackItemId('cyberware.cyberreka')).toBe('gear:cyberware.cyberreka');
      expect(chromeBackpackItemId('cyberware.cyberreka', true)).toBe(
        'gear-paid:cyberware.cyberreka',
      );
      expect(chromeCleanItemId('r42')).toBe('clean:r42');
      expect(chromeClinicFocusItemId({ itemId: 'gear:cyberware.cyberreka' })).toBe(
        'gear:cyberware.cyberreka',
      );
      expect(chromeClinicFocusItemId({ itemId: 'clean:r42', rowId: 'r99' })).toBe('clean:r42');
      expect(chromeClinicFocusItemId({ rowId: 'cw7' })).toBe('remove:cw7');
      expect(chromeClinicFocusItemId({})).toBeNull();
    });

    it('zapisuje focus z tab i itemId oraz podbija nonce przy ponownym otwarciu', () => {
      useChromeClinicStore.getState().close();
      useChromeClinicStore.getState().open('tok-doc', {
        characterId: 'char-1',
        tab: 'backpack',
        itemId: 'gear:cyberware.cyberreka',
      });
      const first = useChromeClinicStore.getState();
      expect(first.surgeonTokenId).toBe('tok-doc');
      expect(first.focus).toEqual({
        characterId: 'char-1',
        tab: 'backpack',
        itemId: 'gear:cyberware.cyberreka',
      });
      useChromeClinicStore.getState().open('tok-doc', {
        characterId: 'char-1',
        tab: 'clean',
        itemId: 'clean:r42',
      });
      const second = useChromeClinicStore.getState();
      expect(second.nonce).toBe(first.nonce + 1);
      expect(second.focus.tab).toBe('clean');
      expect(second.focus.itemId).toBe('clean:r42');
      useChromeClinicStore.getState().close();
    });
  });
});
