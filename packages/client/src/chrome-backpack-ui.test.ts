import { describe, expect, it } from 'vitest';
import type {
  CompendiumEntry,
  CpredCharacterData,
  CpredCyberwareRow,
  CpredGearRow,
  CyberwareEntry,
} from '@vtt/shared';
import {
  backpackChromeItems,
  chipRefusalShortText,
  classifyBackpackChromeRow,
} from './chrome-backpack-ui.js';

function chromeEntry(id: string, extra: Partial<CyberwareEntry> = {}): CyberwareEntry {
  return {
    id,
    category: 'cyberware',
    name: id,
    source: 'core',
    ...extra,
  } as CyberwareEntry;
}

function gearRow(id: string, extra: Partial<CpredGearRow> = {}): CpredGearRow {
  return {
    id,
    name: id,
    qty: 1,
    notes: '',
    ...extra,
  };
}

function sheetData(
  gear: CpredGearRow[] = [],
  cyberware: CpredCyberwareRow[] = [],
): CpredCharacterData {
  return {
    gear,
    cyberware,
    criticalInjuries: [],
  } as unknown as CpredCharacterData;
}

const ENTRIES: Record<string, CompendiumEntry> = {
  'cyberware.cyberreka': chromeEntry('cyberware.cyberreka', {
    name: 'Cyberręka',
    type: 'cyberlimb',
    limb: 'arm',
    foundation: true,
    slots: 4,
    install: 'hospital',
  }),
  'cyberware.czip-pamieci': chromeEntry('cyberware.czip-pamieci', {
    name: 'Czip pamięci',
    type: 'neuralware',
    chip: true,
    install: 'none',
  }),
  'cyberware.czip-umiejetnosci': chromeEntry('cyberware.czip-umiejetnosci', {
    name: 'Czip Umiejętności',
    type: 'neuralware',
    chip: true,
    install: 'none',
  }),
  'gear.latarka': {
    id: 'gear.latarka',
    category: 'gear',
    name: 'Latarka',
    source: 'core',
  } as CompendiumEntry,
};

describe('chrome-backpack-ui (etap 84d)', () => {
  it('odróżnia czip „Bez operacji”, czysty wszczep, brudny chrom i pomija zwykły sprzęt / amunicję / qty 0', () => {
    const rows: CpredGearRow[] = [
      gearRow('g-lamp', { name: 'Latarka', compendiumId: 'gear.latarka' }),
      gearRow('g-ammo', {
        name: 'Naboje',
        compendiumId: 'cyberware.cyberreka',
        ammo: { ammoId: 'ammo.basic', calibre: 'pistolet średni', pattern: 'bullet' },
      }),
      gearRow('g-zero', { name: 'Cyberręka', compendiumId: 'cyberware.cyberreka', qty: 0 }),
      gearRow('g-arm', { name: 'Cyberręka', compendiumId: 'cyberware.cyberreka', qty: 2 }),
      gearRow('g-dirty', {
        name: 'Cyberręka',
        compendiumId: 'cyberware.cyberreka',
        dirty: true,
      }),
      gearRow('g-mem', { name: 'Czip pamięci', compendiumId: 'cyberware.czip-pamieci' }),
      gearRow('g-skill-blank', {
        name: 'Czip Umiejętności',
        compendiumId: 'cyberware.czip-umiejetnosci',
      }),
      gearRow('g-skill-rec', {
        name: 'Czip Umiejętności',
        compendiumId: 'cyberware.czip-umiejetnosci',
        skillId: 'handgun',
      }),
    ];

    const items = backpackChromeItems(sheetData(rows), ENTRIES);
    expect(items.map((item) => [item.row.id, item.kind])).toEqual([
      ['g-arm', 'implant'],
      ['g-dirty', 'dirty'],
      ['g-mem', 'chip'],
      ['g-skill-blank', 'chip'],
      ['g-skill-rec', 'chip'],
    ]);

    expect(items[0]!.labourPrice).toBe(10_000);
    expect(items[0]!.fittingPaid).toBe(false);
    // MG 13.12: Oczyszczenie to połowa robocizny, z montażem w cenie.
    expect(items[1]!.labourPrice).toBe(5_000);
    expect(items[0]!.icon).toMatch(/^cw-/);
    expect(items[1]!.icon).toBe('knife');
    expect(items[2]!.skillChip).toBe(false);
    expect(items[3]!.skillChip).toBe(true);
    expect(items[3]!.recordedSkillId).toBeUndefined();
    expect(items[4]!.skillChip).toBe(true);
    expect(items[4]!.recordedSkillId).toBe('handgun');
  });

  it('wszczep z opłaconym montażem (MG 13.12) nie ma robocizny', () => {
    const [paid] = backpackChromeItems(
      sheetData([
        gearRow('g-new', {
          name: 'Cyberręka',
          compendiumId: 'cyberware.cyberreka',
          fittingPaid: true,
        }),
      ]),
      ENTRIES,
    );
    expect(paid).toMatchObject({ kind: 'implant', fittingPaid: true, labourPrice: 0 });
  });

  it('wylicza odmowę gniazd czipu dla postaci bez Sprzęgu, bez wolnego Gniazda i z wolnym Gniazdem', () => {
    const chipRow = gearRow('g-mem', {
      name: 'Czip pamięci',
      compendiumId: 'cyberware.czip-pamieci',
    });

    const noNeural = classifyBackpackChromeRow(chipRow, sheetData([chipRow], []), ENTRIES);
    expect(noNeural?.chipRefusal).toBe('MISSING_FOUNDATION');
    expect(noNeural?.chipBlockShort).toBe('Brak Sprzęgu neuralnego');

    const neuralOnly: CpredCyberwareRow[] = [
      {
        id: 'cw-1',
        name: 'Sprzęg neuralny',
        type: 'neuralware',
        foundation: true,
        slots: 5,
        bodySlot: 'neural',
        humanityLoss: 7,
        notes: '',
      },
    ];
    const noSocket = classifyBackpackChromeRow(chipRow, sheetData([chipRow], neuralOnly), ENTRIES);
    expect(noSocket?.chipRefusal).toBe('NO_CHIP_SOCKET');
    expect(noSocket?.chipBlockShort).toBe('Brak wolnego Gniazda czipów');

    const withSocket: CpredCyberwareRow[] = [
      ...neuralOnly,
      {
        id: 'cw-2',
        name: 'Gniazdo czipów',
        type: 'neuralware',
        bodySlot: 'neural',
        slotCost: 1,
        chipSockets: 1,
        humanityLoss: 7,
        notes: '',
      },
    ];
    const ready = classifyBackpackChromeRow(chipRow, sheetData([chipRow], withSocket), ENTRIES);
    expect(ready?.chipRefusal).toBeNull();
    expect(ready?.chipBlockShort).toBeNull();
  });

  it('skraca znane kody odmowy czipu na zwięzłe etykiety', () => {
    expect(chipRefusalShortText('MISSING_FOUNDATION')).toBe('Brak Sprzęgu neuralnego');
    expect(chipRefusalShortText('NO_CHIP_SOCKET')).toBe('Brak wolnego Gniazda czipów');
    expect(chipRefusalShortText('CRITICAL_INJURY')).toBe('Rana krytyczna blokuje miejsce');
  });
});
