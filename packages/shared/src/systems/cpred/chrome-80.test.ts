/**
 * Etap 80 — chrom wycięty w terenie (decyzje MG z 09.12): Test WOLA +
 * Koncentracja o PT montażu, porażka zapamiętuje postać, sukces daje brudną
 * sztukę; Medyk ją oczyszcza, handlarz płaci połowę.
 */
import { describe, expect, it } from 'vitest';
import {
  buildCpredRegistry,
  createDefaultCharacterData,
  normalizeCharacterData,
  parseCharacterData,
  type CpredCharacterData,
  type CpredCyberwareRow,
  type CpredGearRow,
  type CpredRegistry,
} from './character.js';
import { cpredChromeBill, cpredChromeOffer } from './chromeclinic.js';
import type { CompendiumEntry, CyberwareEntry } from './compendium.js';
import { CYBERWARE_INSTALL_COST } from './cyberware.js';
import {
  cpredFieldCutApply,
  cpredFieldCutCheck,
  cpredFieldCutFailed,
  cpredFieldCutViews,
} from './fieldharvest.js';
import { cpredGearRowOfEntry, cpredLandInGear } from './inventory.js';
import { cpredPlayerItemPatchProblem } from './itemlocks.js';
import { cpredRowCatalogPrice } from './merchant.js';

const registry: CpredRegistry = buildCpredRegistry(
  { skills: [{ id: 'concentration', name: 'Koncentracja', stat: 'will' }] },
  { roles: [{ id: 'medtech', name: 'Medyk', ability: 'Medycyna' }] },
);

function cw(
  id: string,
  compendiumId: string,
  name: string,
  extra: Partial<CpredCyberwareRow> = {},
): CpredCyberwareRow {
  return {
    id,
    name,
    notes: '',
    compendiumId,
    install: 'clinic',
    humanityLoss: 0,
    ...extra,
  } as CpredCyberwareRow;
}

function sheet(patch: Partial<CpredCharacterData> = {}): CpredCharacterData {
  const base = createDefaultCharacterData();
  return normalizeCharacterData({ ...base, stats: { ...base.stats, tech: 8 }, ...patch });
}

const ARM = cw('arm', 'cyberware.cyberreka', 'Cyberręka', {
  type: 'cyberlimb',
  foundation: true,
  slots: 4,
  limb: 'arm',
  bodySlot: 'armLeft',
  install: 'hospital',
});
const CLAWS = cw('cl', 'cyberware.pazury', 'Pazury', {
  type: 'cyberlimb',
  limb: 'arm',
  bodySlot: 'armLeft',
  slotCost: 1,
});
const EYE = cw('eye', 'cyberware.cyberoko', 'Cyberoko', {
  type: 'cyberoptics',
  foundation: true,
  slots: 3,
  install: 'gallery',
  bodySlot: 'eyeLeft',
});
const CHIP = cw('ch', 'cyberware.czip', 'Czip', {
  type: 'neuralware',
  install: 'none',
  chip: true,
});

const ENTRIES: Record<string, CyberwareEntry> = {
  'cyberware.pazury': {
    id: 'cyberware.pazury',
    category: 'cyberware',
    name: 'Pazury',
    type: 'cyberlimb',
    install: 'clinic',
    cost: 500,
    description: '',
    source: '',
  } as unknown as CyberwareEntry,
};
const entryOf = (id: string): CompendiumEntry | undefined => ENTRIES[id];
const skillName = (id: string) => registry.skills.find((skill) => skill.id === id)?.name;
let seq = 0;
const makeId = () => `n${++seq}`;

describe('wycięcie w terenie — lista i powody', () => {
  const body = sheet({ cyberware: [ARM, CLAWS, EYE, CHIP] });
  const options = { inCombat: false, entryOf, skillName };

  it('PT montażu, najpierw opcje, czipy idą łupem', () => {
    const views = cpredFieldCutViews(body, 'kowal', options);
    expect(views.map((view) => [view.rowId, view.dv, view.blocked ?? null])).toEqual([
      ['arm', 17, 'HAS_OPTIONS'],
      ['cl', 15, null],
      ['eye', 13, null],
    ]);
  });

  it('w walce wszystko wyszarzone', () => {
    const views = cpredFieldCutViews(body, 'kowal', { ...options, inCombat: true });
    expect(views.every((view) => view.blocked === 'IN_COMBAT')).toBe(true);
    expect(cpredFieldCutCheck(body, 'cl', 'kowal', { ...options, inCombat: true })).toEqual({
      ok: false,
      error: 'IN_COMBAT',
    });
  });

  it('nieudana próba zamyka to ciało tej postaci, innej nie', () => {
    const tried = cpredFieldCutFailed(body, 'kowal');
    expect(cpredFieldCutFailed(tried, 'kowal').harvestTried).toEqual(['kowal']);
    expect(cpredFieldCutCheck(tried, 'cl', 'kowal', options)).toEqual({
      ok: false,
      error: 'ALREADY_TRIED',
    });
    expect(cpredFieldCutCheck(tried, 'cl', 'iskra', options).ok).toBe(true);
  });

  it('nieznany wiersz i czip to ROW_NOT_FOUND', () => {
    expect(cpredFieldCutCheck(body, 'ch', 'kowal', options)).toEqual({
      ok: false,
      error: 'ROW_NOT_FOUND',
    });
  });

  it('pamięć prób przeżywa zapis karty, a śmieci odpadają', () => {
    const parsed = parseCharacterData(
      JSON.stringify({ ...body, harvestTried: ['kowal', 7, '', 'kowal', 'iskra'] }),
      registry,
    );
    expect(parsed.harvestTried).toEqual(['kowal', 'iskra']);
  });
});

describe('wycięcie w terenie — skutek', () => {
  it('wiersz schodzi z ciała, do Wyposażenia trafia brudna sztuka', () => {
    const body = sheet({ cyberware: [ARM, CLAWS] });
    const cutter = sheet();
    const done = cpredFieldCutApply(body, cutter, 'cl', skillName, makeId);
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(done.body.cyberware.map((row) => row.id)).toEqual(['arm']);
    expect(done.cutter.gear).toEqual([
      expect.objectContaining({ name: 'Pazury', compendiumId: 'cyberware.pazury', dirty: true }),
    ]);
  });

  it('brudny nie skleja się z czystym i nie jest „znaleziony do montażu”', () => {
    const clean: CpredGearRow = {
      id: 'g1',
      name: 'Pazury',
      notes: '',
      qty: 1,
      compendiumId: 'cyberware.pazury',
    };
    const dirty: CpredGearRow = { ...clean, id: 'g2', dirty: true };
    const landed = cpredLandInGear(sheet(), [dirty, clean], makeId)!;
    expect(landed.gear).toHaveLength(2);
    expect(cpredGearRowOfEntry([dirty], 'cyberware.pazury')).toBeUndefined();
    expect(cpredGearRowOfEntry(landed.gear, 'cyberware.pazury')?.dirty).toBeUndefined();
  });

  it('normalizacja trzyma „brudny” tylko przy wierszu z wpisem', () => {
    const data = parseCharacterData(
      JSON.stringify(
        sheet({
          gear: [
            {
              id: 'a',
              name: 'Pazury',
              notes: '',
              qty: 1,
              compendiumId: 'cyberware.pazury',
              dirty: true,
            },
            { id: 'b', name: 'Notatnik', notes: '', qty: 1, dirty: true },
          ],
        }),
      ),
      registry,
    );
    expect(data.gear.map((row) => row.dirty ?? null)).toEqual([true, null]);
  });

  it('gracz nie zdejmie „brudny” łatą karty', () => {
    const row: CpredGearRow = {
      id: 'a',
      name: 'Pazury',
      notes: '',
      qty: 1,
      compendiumId: 'cyberware.pazury',
      dirty: true,
    };
    const { dirty: _gone, ...washed } = row;
    expect(
      cpredPlayerItemPatchProblem(
        { weapons: [], armor: [], gear: [row], cyberware: [] },
        { gear: [washed] },
      ),
    ).toBe('ITEM_LOCKED');
  });

  it('handlarz liczy brudny za połowę', () => {
    const ctx = { priceOf: (id: string) => (id === 'cyberware.pazury' ? 500 : null) };
    const row: CpredGearRow = {
      id: 'a',
      name: 'Pazury',
      notes: '',
      qty: 1,
      compendiumId: 'cyberware.pazury',
    };
    expect(cpredRowCatalogPrice('gear', row, ctx)).toBe(500);
    const dirtyRow: CpredGearRow = { ...row, dirty: true };
    expect(cpredRowCatalogPrice('gear', dirtyRow, ctx)).toBe(250);
  });
});

describe('Oczyszczenie u Medyka', () => {
  const dirty: CpredGearRow = {
    id: 'd1',
    name: 'Pazury',
    notes: '',
    qty: 1,
    compendiumId: 'cyberware.pazury',
    dirty: true,
  };
  const patient = sheet({ gear: [dirty] });

  it('brudny stoi w „Oczyszczeniu”, nie w „Z plecaka”', () => {
    const items = cpredChromeOffer(patient, sheet(), [], registry, entryOf).items;
    expect(items.filter((item) => item.service === 'backpack')).toEqual([]);
    expect(items.filter((item) => item.service === 'clean')).toEqual([
      expect.objectContaining({
        id: 'clean:d1',
        rowId: 'd1',
        dv: 15,
        price: CYBERWARE_INSTALL_COST.clinic / 2,
      }),
    ]);
    const bill = cpredChromeBill({ items }, 'clean:d1');
    expect(bill.ok && bill.bill.price).toBe(CYBERWARE_INSTALL_COST.clinic / 2);
  });

  it('Medyk czyści swój własny za darmo', () => {
    const item = cpredChromeOffer(patient, patient, [], registry, entryOf, {
      selfInstall: true,
    }).items.find((entry) => entry.id === 'clean:d1');
    expect(item?.price).toBe(0);
    expect(item?.blocked).toBeUndefined();
  });
});
