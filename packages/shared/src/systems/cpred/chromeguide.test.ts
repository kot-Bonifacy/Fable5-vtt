import { describe, expect, it } from 'vitest';
import {
  CPRED_CHROME_FOUNDATIONS,
  cpredChromeFoundationGuide,
  cpredChromePoolGuide,
} from './chromeguide.js';
import type { CompendiumEntry, CyberwareEntry } from './compendium.js';
import { CYBERWARE_POOL_LIMIT, type CyberwareInstallation } from './cyberware.js';

/**
 * Poradnik cyborgizacji (etap 81). Wpisy wymyślone na wzór tabel — bez treści
 * podręcznika; podstawy szuka się po polach, więc id są dowolne.
 */

function chrome(id: string, patch: Partial<CyberwareEntry>): CyberwareEntry {
  return { id, name: id, category: 'cyberware', cost: 500, humanityLoss: '2k6', ...patch };
}

const link = chrome('x.link', {
  name: 'Sprzęg',
  type: 'neuralware',
  foundation: true,
  slots: 5,
  install: 'clinic',
});
const socket = chrome('x.socket', { name: 'Gniazdo', type: 'neuralware', chipSockets: 1 });
const holster = chrome('x.holster', {
  name: 'Uchwyt',
  type: 'cyberlimb',
  slotFamily: 'neuralware',
});
const eye = chrome('x.eye', {
  name: 'Oko',
  type: 'cyberoptics',
  foundation: true,
  slots: 3,
  install: 'clinic',
});
const arm = chrome('x.arm', {
  name: 'Ręka',
  type: 'cyberlimb',
  foundation: true,
  slots: 4,
  limb: 'arm',
  install: 'hospital',
});
const leg = chrome('x.leg', {
  name: 'Noga',
  type: 'cyberlimb',
  foundation: true,
  slots: 3,
  limb: 'leg',
  install: 'hospital',
});
const claws = chrome('x.claws', { name: 'Pazury', type: 'cyberlimb', limb: 'arm', bioLimb: true });
const skates = chrome('x.skates', { name: 'Rolki', type: 'cyberlimb', limb: 'leg', paired: true });
const plating = chrome('x.plating', { name: 'Pokrycie', type: 'cyberlimb' });
const knife: CompendiumEntry = {
  id: 'w.knife',
  name: 'Nóż',
  category: 'gear',
  cost: 10,
} as CompendiumEntry;
const catalog: CompendiumEntry[] = [
  link,
  socket,
  holster,
  eye,
  arm,
  leg,
  claws,
  skates,
  plating,
  knife,
];

const bySpot = (statuses: ReturnType<typeof cpredChromeFoundationGuide>, spot: string) =>
  statuses.find((status) => status.spec.spot === spot)!;

describe('cpredChromeFoundationGuide', () => {
  it('zna pięć podstaw od głowy do stóp i wpisy znajduje po polach', () => {
    const guide = cpredChromeFoundationGuide([], [], catalog);
    expect(guide.map((s) => s.spec.spot)).toEqual(['neural', 'eye', 'audio', 'arm', 'leg']);
    expect(bySpot(guide, 'arm').entry).toEqual({
      entryId: 'x.arm',
      name: 'Ręka',
      slots: 4,
      install: 'hospital',
    });
    expect(bySpot(guide, 'arm').installDv).toBe(17);
    expect(bySpot(guide, 'eye').installDv).toBe(15);
    // Brak wpisu w Kompendium — nazwa zastępcza zostaje w specyfikacji.
    expect(bySpot(guide, 'audio').entry).toBeNull();
    expect(bySpot(guide, 'audio').spec.fallbackName).toBe('Zestaw cyberaudio');
  });

  it('opcje trafiają do swojej podstawy: ręka nie dostaje Rolek, Sprzęg dostaje Uchwyt', () => {
    const guide = cpredChromeFoundationGuide([], [], catalog);
    expect(bySpot(guide, 'neural').options.map((o) => o.name)).toEqual(['Gniazdo', 'Uchwyt']);
    expect(bySpot(guide, 'arm').options).toEqual([
      { entryId: 'x.claws', name: 'Pazury', bioLimb: true },
      { entryId: 'x.plating', name: 'Pokrycie' },
    ]);
    expect(bySpot(guide, 'leg').options.map((o) => o.name)).toEqual(['Rolki', 'Pokrycie']);
  });

  it('liczy wszczepione podstawy po pudełkach, a sztukę bez miejsca kładzie w pierwsze wolne', () => {
    const rows: CyberwareInstallation[] = [
      { type: 'cyberlimb', foundation: true, slots: 4, limb: 'arm', bodySlot: 'armLeft' },
      // Stary wiersz bez `limb`, ale z pudełkiem nogi.
      { type: 'cyberlimb', foundation: true, slots: 3, bodySlot: 'legRight' },
      // Oko bez wybranego miejsca.
      { type: 'cyberoptics', foundation: true, slots: 3 },
      // Opcja w ręce nie jest podstawą.
      { type: 'cyberlimb', limb: 'arm', bodySlot: 'armRight' },
      { type: 'neuralware', foundation: true, slots: 5 },
    ];
    const guide = cpredChromeFoundationGuide(rows, [], catalog);
    expect(bySpot(guide, 'arm').installedBoxes).toEqual(['armLeft']);
    expect(bySpot(guide, 'leg').installedBoxes).toEqual(['legRight']);
    expect(bySpot(guide, 'eye').installedBoxes).toEqual(['eyeRight']);
    expect(bySpot(guide, 'neural').installed).toBe(1);
    expect(bySpot(guide, 'audio').installed).toBe(0);
  });

  it('Wyposażenie: czyste sztuki osobno od brudnych, amunicja i obce wpisy się nie liczą', () => {
    const gear = [
      { compendiumId: 'x.arm', qty: 2 },
      { compendiumId: 'x.arm', qty: 1, dirty: true },
      { compendiumId: 'x.claws', qty: 1 },
      { compendiumId: 'w.knife', qty: 3 },
      { qty: 1 },
    ];
    const guide = cpredChromeFoundationGuide([], gear, catalog);
    expect(bySpot(guide, 'arm').inGear).toBe(2);
    expect(bySpot(guide, 'arm').dirtyInGear).toBe(1);
    expect(bySpot(guide, 'leg').inGear).toBe(0);
  });

  it('każda podstawa ma przynajmniej jedno pudełko i ikonę', () => {
    for (const spec of CPRED_CHROME_FOUNDATIONS) {
      expect(spec.boxes.length).toBeGreaterThan(0);
      expect(spec.icon.startsWith('cw-')).toBe(true);
    }
  });
});

describe('cpredChromePoolGuide', () => {
  it('trzy rodziny bez podstawy, każda z własnym limitem', () => {
    const rows: CyberwareInstallation[] = [
      { type: 'fashionware' },
      { type: 'fashionware' },
      { type: 'internal' },
      { type: 'borgware' },
    ];
    expect(cpredChromePoolGuide(rows)).toEqual([
      { type: 'fashionware', used: 2, limit: CYBERWARE_POOL_LIMIT },
      { type: 'internal', used: 1, limit: CYBERWARE_POOL_LIMIT },
      { type: 'external', used: 0, limit: CYBERWARE_POOL_LIMIT },
    ]);
  });
});
