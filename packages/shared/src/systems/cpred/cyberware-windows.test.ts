import { describe, expect, it } from 'vitest';
import {
  CYBERWARE_NEURAL_BUILTIN_CHIP_SOCKETS,
  bodySlotsForRow,
  cyberwareBackfillRow,
  cyberwareBodyMap,
  cyberwareBodyWindows,
  cyberwareCapacity,
  cyberwareChipSockets,
  cyberwareFitsSpot,
  cyberwareSpotBodySlot,
  cyberwareInstallationFrom,
  cyberwareInstallRefusal,
  cyberwareInstallRefusalMessage,
  type CyberwareBodySlot,
  type CyberwareInstallation,
} from './cyberware.js';
import { cpredCyberwareIcon, cpredCyberwareRowIcon } from './cyberwareicons.js';
import {
  buildCpredRegistry,
  createDefaultCharacterData,
  parseCharacterData,
  validateCharacterDataPatch,
  type CpredCyberwareRow,
} from './character.js';
import { buildCompendium, validateCompendiumEntry } from './compendium.js';
import { parseCyberwareIcons, withCyberwareIcons } from './itemicons.js';
import { cpredPlayerItemPatchProblem } from './itemlocks.js';

/**
 * Etap 76a: okna części ciała, ręka czy noga (`limb`), montaż w konkretne
 * pudełko, czipy w Gniazdach czipów (decyzja MG z 02.12) i ikony z pól.
 */

type Row = CyberwareInstallation & { id: string; name: string; compendiumId?: string };

let seq = 0;
function row(fields: Partial<Row>): Row {
  seq += 1;
  return { id: `r${seq}`, name: fields.name ?? `Wszczep ${seq}`, ...fields };
}

const arm = (bodySlot?: CyberwareBodySlot) =>
  row({ name: 'Ręka', type: 'cyberlimb', foundation: true, slots: 4, limb: 'arm', bodySlot });
const leg = (bodySlot?: CyberwareBodySlot) =>
  row({ name: 'Noga', type: 'cyberlimb', foundation: true, slots: 3, limb: 'leg', bodySlot });
const blade = (bodySlot?: CyberwareBodySlot) =>
  row({ name: 'Ostrze', type: 'cyberlimb', limb: 'arm', bodySlot });
const link = () => row({ name: 'Sprzęg', type: 'neuralware', foundation: true, slots: 5 });
const socket = () => row({ name: 'Gniazdo', type: 'neuralware', chipSockets: 1 });
const chip = () => row({ name: 'Czip', type: 'neuralware', chip: true, slotCost: 0 });
const grip = () => row({ name: 'Uchwyt', type: 'cyberlimb', slotFamily: 'neuralware' });

describe('miejsce wiersza: rodzina gniazd i limb', () => {
  it('wszczep do ręki ma do wyboru tylko ręce, do nogi tylko nogi, bez limb — wszystko', () => {
    expect(bodySlotsForRow({ type: 'cyberlimb', limb: 'arm' })).toEqual(['armRight', 'armLeft']);
    expect(bodySlotsForRow({ type: 'cyberlimb', limb: 'leg' })).toEqual(['legRight', 'legLeft']);
    expect(bodySlotsForRow({ type: 'cyberlimb', limb: 'any' })).toHaveLength(4);
    expect(bodySlotsForRow({ type: 'cyberlimb' })).toHaveLength(4);
    expect(bodySlotsForRow({ type: 'internal' })).toEqual([]);
  });

  it('Uchwyt podskórny stoi w Sprzęgu, nie w ręce', () => {
    expect(bodySlotsForRow(grip())).toEqual(['neural']);
    const map = cyberwareBodyMap([grip()]);
    expect(map.slots.neural).toHaveLength(1);
    expect(map.unplaced).toHaveLength(0);
  });

  it('ostrze wpisane w nogę nie stoi w nodze — czeka na miejsce', () => {
    const map = cyberwareBodyMap([leg('legRight'), blade('legRight')]);
    expect(map.slots.legRight.map((r) => r.name)).toEqual(['Noga']);
    expect(map.unplaced.map((r) => r.name)).toEqual(['Ostrze']);
  });
});

describe('pojemność: czipy i Uchwyt', () => {
  it('Uchwyt liczy się w Cybersynapsach, a nie w Cyberkończynach', () => {
    const capacity = cyberwareCapacity([link(), grip()]);
    expect(capacity.map((family) => family.type)).toEqual(['neuralware']);
    expect(capacity[0]).toMatchObject({ capacity: 5, used: 1, missingFoundation: false });
  });

  it('dwa Gniazda mieszczą dwa czipy i zajmują 2 z 5 gniazd Sprzęgu', () => {
    const rows = [link(), socket(), socket(), chip(), chip()];
    const [neural] = cyberwareCapacity(rows);
    expect(neural).toMatchObject({ capacity: 5, used: 2, chips: { capacity: 2, used: 2 } });
    expect(cyberwareInstallRefusal(rows, chip())).toBe('NO_CHIP_SOCKET');
  });

  it('Sprzęg nie ma wbudowanych Gniazd czipów (podręcznik główny)', () => {
    expect(CYBERWARE_NEURAL_BUILTIN_CHIP_SOCKETS).toBe(0);
    expect(cyberwareChipSockets([link()])).toEqual({ capacity: 0, used: 0 });
    expect(cyberwareCapacity([link()])[0]?.chips).toBeUndefined();
  });
});

describe('odmowa montażu z czipami, Uchwytem i miejscem (76a)', () => {
  it('czip bez Gniazda czipów — NO_CHIP_SOCKET, bez Sprzęgu — MISSING_FOUNDATION', () => {
    expect(cyberwareInstallRefusal([link()], chip())).toBe('NO_CHIP_SOCKET');
    expect(cyberwareInstallRefusal([], chip())).toBe('MISSING_FOUNDATION');
    expect(cyberwareInstallRefusal([link(), socket()], chip())).toBeNull();
  });

  it('Gniazdo czipów zajmuje gniazdo Sprzęgu — szóste się nie zmieści', () => {
    const full = [link(), socket(), socket(), socket(), socket(), socket()];
    expect(cyberwareInstallRefusal(full, socket())).toBe('NO_SLOTS');
  });

  it('Uchwyt wchodzi bez cyberręki, ale nie bez Sprzęgu', () => {
    expect(cyberwareInstallRefusal([link()], grip())).toBeNull();
    expect(cyberwareInstallRefusal([arm('armRight')], grip())).toBe('MISSING_FOUNDATION');
  });

  it('pełna prawa ręka odmawia w tym pudełku, choć lewa ma miejsce', () => {
    const rows = [arm('armRight'), arm('armLeft'), ...[1, 2, 3, 4].map(() => blade('armRight'))];
    expect(cyberwareInstallRefusal(rows, blade(), 'armRight')).toBe('NO_SLOTS_HERE');
    expect(cyberwareInstallRefusal(rows, blade(), 'armLeft')).toBeNull();
    // Bez miejsca liczy się rodzina — jak przed 76a.
    expect(cyberwareInstallRefusal(rows, blade())).toBeNull();
  });

  it('opcja w pudełku bez podstawy — MISSING_FOUNDATION, druga podstawa — PLACE_TAKEN', () => {
    const rows = [arm('armRight')];
    expect(cyberwareInstallRefusal(rows, blade(), 'armLeft')).toBe('MISSING_FOUNDATION');
    expect(cyberwareInstallRefusal(rows, arm(), 'armRight')).toBe('PLACE_TAKEN');
    expect(cyberwareInstallRefusal(rows, arm(), 'armLeft')).toBeNull();
  });

  it('wszczep za 0 gniazd wchodzi do pełnej ręki', () => {
    const rows = [arm('armRight'), ...[1, 2, 3, 4].map(() => blade('armRight'))];
    const hand = row({ type: 'cyberlimb', limb: 'arm', slotCost: 0 });
    expect(cyberwareInstallRefusal(rows, hand, 'armRight')).toBeNull();
  });

  it('zdanie odmowy mówi, w którym miejscu', () => {
    expect(cyberwareInstallRefusalMessage('NO_SLOTS_HERE', 'armRight')).toBe(
      'W prawej cyberręce nie ma wolnych gniazd (s. 111).',
    );
    expect(cyberwareInstallRefusalMessage('NO_SLOTS')).toContain('rodzinie');
  });
});

describe('okna sylwetki (cyberwareBodyWindows)', () => {
  it('prawa ręka: 4 kratki, wielokratkowy wszczep, dłoń w pasku, wolne kratki', () => {
    const rows = [
      arm('armRight'),
      blade('armRight'),
      row({ name: 'Działko', type: 'cyberlimb', limb: 'arm', slotCost: 2, bodySlot: 'armRight' }),
      row({ name: 'Dłoń', type: 'cyberlimb', limb: 'arm', slotCost: 0, bodySlot: 'armRight' }),
    ];
    const { windows } = cyberwareBodyWindows(rows);
    const right = windows.find((w) => w.id === 'armRight')!;
    expect(right.foundations.map((r) => r.name)).toEqual(['Ręka']);
    expect(right.items.map((i) => [i.row.name, i.span])).toEqual([
      ['Ostrze', 1],
      ['Działko', 2],
    ]);
    expect(right.strip.map((i) => i.row.name)).toEqual(['Dłoń']);
    expect(right).toMatchObject({ capacity: 4, used: 3, free: 1, overflow: 0 });
    const left = windows.find((w) => w.id === 'armLeft')!;
    expect(left).toMatchObject({ capacity: 0, used: 0, free: 0, missingFoundation: false });
  });

  it('przepełnienie i brak podstawy widać w oknie', () => {
    const rows = [
      arm('armRight'),
      ...[1, 2, 3, 4, 5].map(() => blade('armRight')),
      blade('armLeft'),
    ];
    const { windows } = cyberwareBodyWindows(rows);
    expect(windows.find((w) => w.id === 'armRight')).toMatchObject({ overflow: 1, free: 0 });
    expect(windows.find((w) => w.id === 'armLeft')).toMatchObject({ missingFoundation: true });
  });

  it('Sprzęg ma rząd Gniazd czipów, a Uchwyt siedzi w jego kratkach', () => {
    const rows = [link(), socket(), chip(), grip()];
    const neural = cyberwareBodyWindows(rows).windows.find((w) => w.id === 'neural')!;
    expect(neural.items.map((i) => i.row.name)).toEqual(['Gniazdo', 'Uchwyt']);
    expect(neural.chips).toMatchObject({ capacity: 1, free: 0, overflow: 0 });
    expect(neural.chips?.items.map((i) => i.row.name)).toEqual(['Czip']);
    expect(neural).toMatchObject({ capacity: 5, used: 2, free: 3 });
  });

  it('Sprzęg bez Gniazda: rząd czipów ma zero kratek', () => {
    const neural = cyberwareBodyWindows([link()]).windows.find((w) => w.id === 'neural')!;
    expect(neural.chips).toMatchObject({ capacity: 0, items: [], free: 0 });
  });

  it('strefy: 7 kratek w trzech, Borgizacje bez kratek, wiersz bez rodziny we wnętrzu', () => {
    const rows = [
      row({ name: 'Filtr', type: 'internal' }),
      row({ name: 'Stary', type: undefined }),
      row({ name: 'Ramownica', type: 'borgware' }),
      row({ name: 'Tatuaż', type: 'fashionware' }),
    ];
    const { windows } = cyberwareBodyWindows(rows);
    const zone = (id: string) => windows.find((w) => w.id === id)!;
    expect(zone('internal')).toMatchObject({ kind: 'zone', label: 'Wnętrze ciała', capacity: 7 });
    expect(zone('internal').items.map((i) => i.row.name)).toEqual(['Filtr', 'Stary']);
    expect(zone('internal')).toMatchObject({ used: 2, free: 5 });
    expect(zone('borgware')).toMatchObject({ capacity: null, used: 1, free: 0 });
    expect(zone('fashionware')).toMatchObject({ used: 1, free: 6 });
    expect(zone('external')).toMatchObject({ used: 0, free: 7 });
  });

  it('oko z parą nie ma znaczka, oko bez pary ma', () => {
    const lens = (bodySlot: CyberwareBodySlot, compendiumId = 'cw.filtr') =>
      row({ name: 'Filtr', compendiumId, type: 'cyberoptics', paired: true, bodySlot });
    const eye = (bodySlot: CyberwareBodySlot) =>
      row({ type: 'cyberoptics', foundation: true, slots: 3, bodySlot });
    const pair = cyberwareBodyWindows([
      eye('eyeRight'),
      eye('eyeLeft'),
      lens('eyeRight'),
      lens('eyeLeft'),
    ]);
    for (const id of ['eyeRight', 'eyeLeft']) {
      expect(pair.windows.find((w) => w.id === id)!.items[0]?.unpaired).toBe(false);
    }
    const alone = cyberwareBodyWindows([eye('eyeRight'), eye('eyeLeft'), lens('eyeRight')]);
    expect(alone.windows.find((w) => w.id === 'eyeRight')!.items[0]?.unpaired).toBe(true);
  });

  it('oko bez miejsca stoi w pasku „Bez miejsca”', () => {
    const { unplaced } = cyberwareBodyWindows([
      row({ name: 'Oko', type: 'cyberoptics', foundation: true, slots: 3 }),
    ]);
    expect(unplaced.map((i) => i.row.name)).toEqual(['Oko']);
  });

  it('każdy wiersz trafia dokładnie raz, a liczby zgadzają się z cyberwareCapacity', () => {
    const rows = [
      link(),
      socket(),
      chip(),
      grip(),
      arm('armRight'),
      blade('armRight'),
      blade(),
      leg('legLeft'),
      row({ type: 'cyberlimb', slotCost: 0, bodySlot: 'legLeft' }),
      row({ type: 'cyberoptics', foundation: true, slots: 3, bodySlot: 'eyeLeft' }),
      row({ type: 'cyberoptics', slotCost: 2, bodySlot: 'eyeLeft' }),
      row({ type: 'cyberaudio', foundation: true, slots: 3 }),
      row({ type: 'cyberaudio' }),
      row({ type: 'internal' }),
      row({ type: 'external' }),
      row({ type: 'fashionware' }),
      row({ type: 'borgware' }),
      row({}),
    ];
    const { windows, unplaced } = cyberwareBodyWindows(rows);
    const seen = [
      ...windows.flatMap((w) => [
        ...w.foundations,
        ...w.items.map((i) => i.row),
        ...w.strip.map((i) => i.row),
        ...(w.chips?.items.map((i) => i.row) ?? []),
      ]),
      ...unplaced.map((i) => i.row),
    ];
    expect(seen.map((r) => r.id).sort()).toEqual(rows.map((r) => r.id).sort());
    const capacity = cyberwareCapacity(rows);
    for (const family of capacity) {
      for (const place of family.places ?? []) {
        const window = windows.find((w) => w.id === place.slot)!;
        expect([window.capacity, window.used]).toEqual([place.capacity, place.used]);
      }
    }
    const limbs = capacity.find((family) => family.type === 'cyberlimb')!;
    expect(limbs.unplaced).toBe(1);
  });
});

describe('wpis, wiersz i stare wiersze', () => {
  it('wiersz kopiuje limb, czipy, rodzinę gniazd i parę przy montażu', () => {
    expect(
      cyberwareInstallationFrom({
        type: 'cyberlimb',
        limb: 'arm',
        humanityLossFixed: 3,
        humanityLoss: '1k6',
      }),
    ).toMatchObject({ type: 'cyberlimb', limb: 'arm', humanityMaxPenalty: 2 });
    expect(cyberwareInstallationFrom({ type: 'neuralware', chipSockets: 1 })).toEqual({
      type: 'neuralware',
      chipSockets: 1,
    });
    expect(cyberwareInstallationFrom({ type: 'cyberlimb', slotFamily: 'neuralware' })).toEqual({
      type: 'cyberlimb',
      slotFamily: 'neuralware',
    });
    // `any` to brak pola — jak przed 76a.
    expect(cyberwareInstallationFrom({ type: 'cyberlimb', limb: 'any' })).toEqual({
      type: 'cyberlimb',
    });
  });

  it('stare Gniazdo czipów dostaje chipSockets i gniazdo Sprzęgu, drugie przejście nic nie robi', () => {
    const old = { id: 'g', name: 'Gniazdo', type: 'neuralware' as const, slotCost: 0 };
    const entry = { type: 'neuralware' as const, chipSockets: 1 };
    const next = cyberwareBackfillRow(old, entry);
    expect(next).toEqual({ id: 'g', name: 'Gniazdo', type: 'neuralware', chipSockets: 1 });
    expect(cyberwareBackfillRow(next!, entry)).toBeNull();
  });

  it('stary wiersz dostaje limb i czip, a pole już ustawione zostaje', () => {
    expect(cyberwareBackfillRow({ type: 'cyberlimb' }, { type: 'cyberlimb', limb: 'arm' })).toEqual(
      {
        type: 'cyberlimb',
        limb: 'arm',
      },
    );
    expect(
      cyberwareBackfillRow({ type: 'cyberlimb', limb: 'leg' }, { type: 'cyberlimb', limb: 'arm' }),
    ).toBeNull();
    expect(
      cyberwareBackfillRow(
        { type: 'neuralware', slotCost: 0 },
        { type: 'neuralware', chip: true, slotCost: 0 },
      ),
    ).toEqual({ type: 'neuralware', slotCost: 0, chip: true });
    expect(cyberwareBackfillRow({ type: 'internal' }, { type: 'internal' })).toBeNull();
  });

  it('kompendium przyjmuje nowe pola i odrzuca bzdury', () => {
    const ok = validateCompendiumEntry({
      category: 'cyberware',
      name: 'Gniazdo',
      type: 'neuralware',
      chipSockets: 1,
      icon: 'cw-chip',
      cost: 100,
    });
    expect(ok.ok && ok.entry).toMatchObject({ chipSockets: 1, icon: 'cw-chip' });
    const limb = validateCompendiumEntry({
      category: 'cyberware',
      name: 'Ostrze',
      type: 'cyberlimb',
      limb: 'arm',
      paired: true,
      slotFamily: 'cyberlimb',
      cost: 100,
    });
    expect(limb.ok && limb.entry).toMatchObject({ limb: 'arm', paired: true });
    expect(limb.ok && limb.entry.category === 'cyberware' && limb.entry.slotFamily).toBe(undefined);
    for (const bad of [{ chipSockets: -1 }, { chipSockets: 99 }, { icon: 'pistol' }]) {
      const result = validateCompendiumEntry({ category: 'cyberware', name: 'X', cost: 1, ...bad });
      expect(result.ok).toBe(false);
    }
  });

  it('karta przenosi nowe pola przez zapis i wycina bzdury', () => {
    const registry = buildCpredRegistry({ skills: [] }, { roles: [] });
    const result = validateCharacterDataPatch(
      {
        cyberware: [
          { id: 'a', name: 'Ostrze', notes: '', type: 'cyberlimb', limb: 'arm', paired: true },
          { id: 'b', name: 'Gniazdo', notes: '', type: 'neuralware', chipSockets: 1 },
          { id: 'c', name: 'Czip', notes: '', type: 'neuralware', chip: true },
          { id: 'd', name: 'Uchwyt', notes: '', type: 'cyberlimb', slotFamily: 'neuralware' },
          { id: 'e', name: 'Bzdura', notes: '', limb: 'tail', chipSockets: 'x', slotFamily: 'x' },
        ],
      },
      registry,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const rows = result.patch.cyberware!;
    expect(rows[0]).toMatchObject({ limb: 'arm', paired: true });
    expect(rows[1]).toMatchObject({ chipSockets: 1 });
    expect(rows[2]).toMatchObject({ chip: true });
    expect(rows[3]).toMatchObject({ slotFamily: 'neuralware' });
    expect(rows[4]).toEqual({ id: 'e', name: 'Bzdura', notes: '' });
    const data = parseCharacterData(
      JSON.stringify({ ...createDefaultCharacterData(), cyberware: rows }),
      registry,
    );
    expect(data.cyberware[0]).toMatchObject({ limb: 'arm' });
  });

  it('gracz nie przestawi ostrza do nogi — BODY_SLOT_MISMATCH', () => {
    const current = { ...createDefaultCharacterData(), cyberware: [] as CpredCyberwareRow[] };
    const bladeRow: CpredCyberwareRow = {
      id: 'b',
      name: 'Ostrze',
      notes: '',
      type: 'cyberlimb',
      limb: 'arm',
    };
    current.cyberware = [bladeRow];
    expect(
      cpredPlayerItemPatchProblem(current, { cyberware: [{ ...bladeRow, bodySlot: 'legRight' }] }),
    ).toBe('BODY_SLOT_MISMATCH');
    expect(
      cpredPlayerItemPatchProblem(current, { cyberware: [{ ...bladeRow, bodySlot: 'armLeft' }] }),
    ).toBeNull();
  });
});

describe('ikony cyborgizacji (76a)', () => {
  it('bez przydziału ikona wynika z pól: podstawa, czip, Uchwyt, rodzina, noga', () => {
    expect(cpredCyberwareIcon({ type: 'cyberoptics', foundation: true })).toBe('cw-eye');
    expect(cpredCyberwareIcon({ type: 'cyberlimb', foundation: true, limb: 'leg' })).toBe('cw-leg');
    expect(cpredCyberwareIcon({ type: 'cyberlimb', foundation: true })).toBe('cw-arm');
    expect(cpredCyberwareIcon({ type: 'neuralware', chip: true })).toBe('cw-chip');
    expect(cpredCyberwareIcon({ type: 'neuralware', chipSockets: 1 })).toBe('cw-chip');
    expect(cpredCyberwareIcon({ type: 'cyberlimb', slotFamily: 'neuralware' })).toBe(
      'cw-interface',
    );
    expect(cpredCyberwareIcon({ type: 'cyberlimb', limb: 'leg' })).toBe('cw-leg');
    expect(cpredCyberwareIcon({ type: 'cyberlimb' })).toBe('cw-hand');
    expect(cpredCyberwareIcon({ type: 'internal' })).toBe('cw-organ');
    expect(cpredCyberwareIcon({ type: 'external' })).toBe('cw-pocket');
    expect(cpredCyberwareIcon({ type: 'fashionware' })).toBe('cw-fashion');
    expect(cpredCyberwareIcon({ type: 'borgware' })).toBe('cw-frame');
    expect(cpredCyberwareIcon({})).toBe('cw-organ');
  });

  it('własna ikona wygrywa, wiersz bierze ją z wpisu', () => {
    expect(cpredCyberwareIcon({ type: 'cyberlimb', icon: 'cw-blade' })).toBe('cw-blade');
    expect(cpredCyberwareIcon({ type: 'cyberlimb', icon: 'nie-ma' })).toBe('cw-hand');
    const lookup = (id: string) =>
      id === 'cw.ostrze' ? { type: 'cyberlimb' as const, icon: 'cw-blade' } : undefined;
    expect(cpredCyberwareRowIcon({ compendiumId: 'cw.ostrze', type: 'cyberlimb' }, lookup)).toBe(
      'cw-blade',
    );
    expect(cpredCyberwareRowIcon({ compendiumId: 'cw.znikl', type: 'cyberlimb' }, lookup)).toBe(
      'cw-hand',
    );
  });

  it('plik przydziału: nieznana grupa odpada, wpis spoza cyborgizacji też', () => {
    const parsed = parseCyberwareIcons({
      icons: { 'cyberware.a': 'cw-blade', 'cyberware.b': 'pistol', 'weapon.c': 'cw-gun' },
    });
    expect(parsed.icons).toEqual({ 'cyberware.a': 'cw-blade', 'weapon.c': 'cw-gun' });
    expect(parsed.issues).toHaveLength(1);
    const registry = buildCompendium([
      {
        entries: [
          { id: 'cyberware.a', category: 'cyberware', name: 'A', cost: 1 },
          { id: 'weapon.c', category: 'gear', name: 'C', cost: 1 },
        ],
      },
    ]);
    const next = withCyberwareIcons(registry, parsed.icons);
    expect(next.entryById.get('cyberware.a')).toMatchObject({ icon: 'cw-blade' });
    expect(next.entryById.get('weapon.c')).not.toHaveProperty('icon');
  });
});

describe('„+" w oknie sylwetki: co pasuje do miejsca (etap 76c)', () => {
  const armBase = { type: 'cyberlimb' as const, foundation: true, slots: 4, limb: 'arm' as const };
  const legBase = { type: 'cyberlimb' as const, foundation: true, slots: 3, limb: 'leg' as const };
  const claws = { type: 'cyberlimb' as const, limb: 'arm' as const, slotCost: 2 };
  const skin = { type: 'cyberlimb' as const, slotCost: 0 };

  it('puste pudełko ręki przyjmuje tylko podstawę ręki', () => {
    const spot = { window: 'armRight', kind: 'foundation' } as const;
    expect(cyberwareFitsSpot(armBase, spot)).toBe(true);
    expect(cyberwareFitsSpot(legBase, spot)).toBe(false);
    expect(cyberwareFitsSpot(claws, spot)).toBe(false);
  });

  it('wolna kratka ręki: opcje do ręki i „ręka lub noga”, bez nogi i bez pojemności', () => {
    const spot = { window: 'armLeft', kind: 'option' } as const;
    expect(cyberwareFitsSpot(claws, spot)).toBe(true);
    expect(cyberwareFitsSpot(skin, spot)).toBe(true);
    expect(cyberwareFitsSpot(armBase, spot)).toBe(false);
    expect(cyberwareFitsSpot({ type: 'cyberlimb', limb: 'leg' }, spot)).toBe(false);
    expect(cyberwareFitsSpot({ type: 'cyberlimb', limb: 'arm', slotCost: 9 }, spot)).toBe(true);
  });

  it('Sprzęg: kratka modyfikacji bez czipów, rząd czipów tylko czipy, pusty rząd — Gniazdo', () => {
    const socketEntry = { type: 'neuralware' as const, chipSockets: 1 };
    const chipEntry = { type: 'neuralware' as const, chip: true };
    const gripEntry = { type: 'cyberlimb' as const, slotFamily: 'neuralware' as const };
    const option = { window: 'neural', kind: 'option' } as const;
    expect(cyberwareFitsSpot(socketEntry, option)).toBe(true);
    expect(cyberwareFitsSpot(gripEntry, option)).toBe(true);
    expect(cyberwareFitsSpot(chipEntry, option)).toBe(false);
    expect(cyberwareFitsSpot(chipEntry, { window: 'neural', kind: 'chip' })).toBe(true);
    expect(cyberwareFitsSpot(socketEntry, { window: 'neural', kind: 'chip' })).toBe(false);
    expect(cyberwareFitsSpot(socketEntry, { window: 'neural', kind: 'chipSocket' })).toBe(true);
    expect(cyberwareFitsSpot(chipEntry, { window: 'neural', kind: 'chipSocket' })).toBe(false);
  });

  it('strefa liczy tylko rodzinę i nie wysyła pudełka', () => {
    const spot = { window: 'internal', kind: 'option' } as const;
    expect(cyberwareFitsSpot({ type: 'internal' }, spot)).toBe(true);
    expect(cyberwareFitsSpot({ type: 'external' }, spot)).toBe(false);
    expect(cyberwareFitsSpot({}, spot)).toBe(false);
    expect(cyberwareSpotBodySlot(spot)).toBeUndefined();
    expect(cyberwareSpotBodySlot({ window: 'eyeLeft', kind: 'option' })).toBe('eyeLeft');
  });
});
