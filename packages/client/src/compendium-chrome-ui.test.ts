import { describe, expect, it } from 'vitest';
import type { CompendiumEntry, CyberwareEntry, ShopTierContext } from '@vtt/shared';
import {
  NO_CHROME_FILTERS,
  chromeFiltersActive,
  matchesChromeCatalogFilter,
  shortCyberwareStats,
  spotBlockedMinTier,
} from './compendium-chrome-ui.js';

function chrome(
  id: string,
  name: string,
  extra: Partial<Omit<CyberwareEntry, 'id' | 'name' | 'category'>> = {},
): CyberwareEntry {
  return { id, name, category: 'cyberware', cost: 1000, ...extra };
}

describe('compendium-chrome-ui (etap 84c)', () => {
  it('shortCyberwareStats odróżnia podstawy, opcje, czipy, UC i rodziny o tej samej nazwie', () => {
    const arm = chrome('cyberware.cyberreka', 'Cyberręka', {
      type: 'cyberlimb',
      limb: 'arm',
      foundation: true,
      slots: 4,
      humanityLoss: '2k6',
      cost: 5000,
    });
    expect(shortCyberwareStats(arm)).toBe(
      'Podstawa · Cyberkończyny · 4 gniazda · UC 2k6 · 5\u00a0000 ed',
    );

    const scope = chrome('cyberware.celownik-optyczny', 'Celownik optyczny', {
      type: 'cyberoptics',
      slotCost: 1,
      humanityLoss: '1k6',
      cost: 5000,
    });
    expect(shortCyberwareStats(scope)).toBe('Cyberoptyka · 1 gn. · UC 1k6 · 5\u00a0000 ed');

    const chip = chrome('cyberware.czip-pamieci', 'Czip pamięci', {
      type: 'neuralware',
      chip: true,
      cost: 100,
    });
    expect(shortCyberwareStats(chip)).toBe('Cybersynapsy · czip · UC 0 · 100 ed');

    const fashionContacts = chrome('cyberware.zmiantakty', 'Zmiantakty', {
      type: 'fashionware',
      cost: 1000,
    });
    const opticContacts = chrome('cyberware.zmiantakty-cyberoptics', 'Zmiantakty', {
      type: 'cyberoptics',
      slotCost: 1,
      cost: 1000,
    });
    expect(shortCyberwareStats(fashionContacts)).toBe('Cybermoda · UC 0 · 1\u00a0000 ed');
    expect(shortCyberwareStats(opticContacts)).toBe('Cyberoptyka · 1 gn. · UC 0 · 1\u00a0000 ed');

    const internal = chrome('cyberware.detoksykator', 'Detoksykator', {
      type: 'internal',
      humanityLoss: '1k6',
      humanityLossHalved: true,
      cost: 1000,
    });
    expect(shortCyberwareStats(internal)).toBe('Wewnętrzne · UC 1k6/2 · 1\u00a0000 ed');
  });

  it('matchesChromeCatalogFilter składa filtr rodziny, podstaw i dopasowania', () => {
    const eye = chrome('cyberware.cyberoko', 'Cyberoko', {
      type: 'cyberoptics',
      foundation: true,
      slots: 3,
    });
    const scope = chrome('cyberware.celownik', 'Celownik', {
      type: 'cyberoptics',
      slotCost: 1,
    });
    const arm = chrome('cyberware.cyberreka', 'Cyberręka', {
      type: 'cyberlimb',
      foundation: true,
      slots: 4,
    });
    const fitOf = (entry: CompendiumEntry) =>
      entry.id === 'cyberware.cyberoko'
        ? {
            verdict: 'fits' as const,
            ok: true,
            confirm: false,
            message: 'ok',
            viaGear: [],
            links: [],
          }
        : {
            verdict: 'missingFoundation' as const,
            ok: false,
            confirm: true,
            message: 'brak',
            viaGear: [],
            links: [],
          };

    expect(chromeFiltersActive(NO_CHROME_FILTERS)).toBe(false);
    expect(
      [eye, scope, arm].filter((e) =>
        matchesChromeCatalogFilter(e, { ...NO_CHROME_FILTERS, family: 'cyberoptics' }, fitOf),
      ),
    ).toEqual([eye, scope]);
    expect(
      [eye, scope, arm].filter((e) =>
        matchesChromeCatalogFilter(e, { ...NO_CHROME_FILTERS, foundationsOnly: true }, fitOf),
      ),
    ).toEqual([eye, arm]);
    expect(
      [eye, scope, arm].filter((e) =>
        matchesChromeCatalogFilter(e, { ...NO_CHROME_FILTERS, fitsOnly: true }, fitOf),
      ),
    ).toEqual([eye]);
    expect(
      [eye, scope, arm].filter((e) =>
        matchesChromeCatalogFilter(
          e,
          { family: 'cyberoptics', foundationsOnly: true, fitsOnly: true },
          fitOf,
        ),
      ),
    ).toEqual([eye]);
  });

  it('spotBlockedMinTier znajduje najniższy wymagany poziom sklepu ponad odblokowanym', () => {
    const arm = chrome('cyberware.cyberreka', 'Cyberręka', {
      type: 'cyberlimb',
      limb: 'arm',
      foundation: true,
      slots: 4,
      tier: 2,
    });
    const eliteArm = chrome('cyberware.cyberreka-pro', 'Cyberręka wojskowa', {
      type: 'cyberlimb',
      limb: 'arm',
      foundation: true,
      slots: 4,
      tier: 3,
    });
    const fashion = chrome('cyberware.biomonitor', 'Biomonitor', {
      type: 'fashionware',
      tier: 1,
    });
    const entriesById: Record<string, CompendiumEntry> = {
      [arm.id]: arm,
      [eliteArm.id]: eliteArm,
      [fashion.id]: fashion,
    };
    const order = [fashion.id, eliteArm.id, arm.id];
    const ctx: ShopTierContext = { overrides: {}, weaponTypeName: () => undefined };

    expect(
      spotBlockedMinTier(entriesById, order, { window: 'armRight', kind: 'foundation' }, ctx, 1),
    ).toBe(2);
    expect(
      spotBlockedMinTier(entriesById, order, { window: 'armRight', kind: 'foundation' }, ctx, 2),
    ).toBe(3);
    expect(
      spotBlockedMinTier(entriesById, order, { window: 'armRight', kind: 'foundation' }, ctx, 3),
    ).toBeNull();
    expect(
      spotBlockedMinTier(entriesById, order, { window: 'eyeLeft', kind: 'foundation' }, ctx, 1),
    ).toBeNull();
  });
});
