/**
 * Etap 79g1 — pancerz z chromu (G1, #89; bramka MG z 04.12, decyzje z 05.12).
 * Pancerz podskórny i Splot skórny jako stałe wiersze pancerza głowy i korpusu.
 * Testy porównują liczby i `id`, nie zdania opisu.
 */
import { describe, expect, it } from 'vitest';
import {
  CPRED_CHROME_PLATING,
  cpredArmorRowsToAblate,
  cpredChromePlatingOf,
  cpredChromePlatingRowId,
  cpredIsChromePlatingRow,
} from './chromeplating.js';
import { cpredArmorWearProblem } from './armorwear.js';
import {
  buildCpredRegistry,
  cpredArmorPenalty,
  createDefaultCharacterData,
  mergeCharacterData,
  normalizeCharacterData,
  parseCharacterData,
  type CpredArmorRow,
  type CpredCharacterData,
  type CpredCyberwareRow,
} from './character.js';
import { effectiveArmor } from './damage.js';
import { cpredInventoryView, cpredTakeRows } from './inventory.js';
import { cpredPlayerItemPatchProblem } from './itemlocks.js';
import { cpredRestDay } from './recovery.js';

function chrome(id: string, compendiumId: string, name: string): CpredCyberwareRow {
  return {
    id,
    name,
    notes: '',
    compendiumId,
    type: 'external',
    install: 'hospital',
    humanityLoss: 14,
  } as CpredCyberwareRow;
}

const SUBDERMAL = chrome('cw-sub', 'cyberware.pancerz-podskorny', 'Pancerz podskórny');
const SKINWEAVE = chrome('cw-weave', 'cyberware.splot-skorny', 'Splot skórny');
const ARM = {
  ...chrome('cw-arm', 'cyberware.cyberreka', 'Cyberręka'),
  type: 'cyberlimb',
  foundation: true,
  slots: 4,
} as CpredCyberwareRow;
const SHIELD = {
  ...chrome('cw-sh', 'cyberware.wysuwana-tarcza', 'Wysuwana tarcza'),
  type: 'cyberlimb',
} as CpredCyberwareRow;

function sheet(overrides: Partial<CpredCharacterData> = {}): CpredCharacterData {
  return normalizeCharacterData({ ...createDefaultCharacterData(), ...overrides });
}

function jacket(id: string, sp: number, extra: Partial<CpredArmorRow> = {}): CpredArmorRow {
  return { id, name: `Kurtka ${id}`, notes: '', sp, spCurrent: sp, location: 'body', ...extra };
}

const HEAD = cpredChromePlatingRowId('cw-sub', 'head');
const BODY = cpredChromePlatingRowId('cw-sub', 'body');

describe('etap 79g1 — wiersze pancerza z chromu (ZEW-02, ZEW-03)', () => {
  it('tabela: Pancerz podskórny OB 11, Splot skórny OB 7 — po wpisie albo nazwie', () => {
    expect(CPRED_CHROME_PLATING.map((spec) => spec.sp)).toEqual([11, 7]);
    expect(cpredChromePlatingOf({ name: 'x', compendiumId: 'cyberware.splot-skorny' })?.sp).toBe(7);
    expect(cpredChromePlatingOf({ name: ' Pancerz podskórny ' })?.sp).toBe(11);
    expect(cpredChromePlatingOf({ name: 'Cyberręka', compendiumId: 'cyberware.cyberreka' })).toBe(
      null,
    );
  });

  it('wszczep w ciele daje głowę i korpus z OB 11, założone i bez kary; wyjęty — wiersze znikają', () => {
    const data = sheet({ cyberware: [SUBDERMAL] });
    const rows = data.armor.filter(cpredIsChromePlatingRow);
    expect(rows.map((row) => [row.id, row.location, row.sp, row.spCurrent])).toEqual([
      [HEAD, 'head', 11, 11],
      [BODY, 'body', 11, 11],
    ]);
    expect(rows.every((row) => row.equipped !== false && row.name === 'Pancerz podskórny')).toBe(
      true,
    );
    expect(cpredArmorPenalty(data.armor)).toBe(0);
    expect(effectiveArmor(data.armor, 'head')?.id).toBe(HEAD);
    expect(effectiveArmor(data.armor, 'body')?.spCurrent).toBe(11);
    const removed = mergeCharacterData(data, { cyberware: [] });
    expect(removed.armor.filter(cpredIsChromePlatingRow)).toEqual([]);
  });

  it('zdarte OB, Ulepszanie i uwagi zostają przy odczycie; nazwa idzie za wszczepem', () => {
    const data = sheet({ cyberware: [SUBDERMAL] });
    const hit = mergeCharacterData(data, {
      armor: data.armor.map((row) =>
        row.id === BODY ? { ...row, spCurrent: 8, notes: 'po strzelaninie' } : row,
      ),
    });
    const reread = parseCharacterData(
      JSON.stringify(hit),
      buildCpredRegistry({ skills: [] }, { roles: [] }),
    );
    expect(reread.armor.find((row) => row.id === BODY)).toMatchObject({
      spCurrent: 8,
      notes: 'po strzelaninie',
    });
    const renamed = mergeCharacterData(hit, {
      cyberware: [{ ...SUBDERMAL, name: 'Płytki pod skórą' }],
    });
    expect(renamed.armor.find((row) => row.id === HEAD)?.name).toBe('Płytki pod skórą');
    expect(renamed.armor.find((row) => row.id === BODY)?.spCurrent).toBe(8);
  });

  it('Pancerz podskórny i Splot skórny razem: cztery wiersze, lokacja bierze najwyższą OB', () => {
    const data = sheet({ cyberware: [SUBDERMAL, SKINWEAVE] });
    expect(data.armor.filter(cpredIsChromePlatingRow)).toHaveLength(4);
    expect(effectiveArmor(data.armor, 'head')?.sp).toBe(11);
  });

  it('tarcza z ręki i pancerz z chromu żyją obok siebie', () => {
    const data = sheet({ cyberware: [ARM, SHIELD, SUBDERMAL] });
    expect(data.armor.map((row) => row.id).sort()).toEqual(['chrome:cw-sh', HEAD, BODY].sort());
    expect(cpredIsChromePlatingRow(data.armor.find((row) => row.id === 'chrome:cw-sh')!)).toBe(
      false,
    );
    // Drugi odczyt nie gubi ani tarczy, ani pancerza.
    const again = normalizeCharacterData(data);
    expect(again.armor).toHaveLength(3);
  });
});

describe('etap 79g1 — najwyższa OB i uszkodzenie wszystkich źródeł (s. 363)', () => {
  it('kurtka mocniejsza od pancerza stoi na korpusie; trafienie zdziera obie, głowa — sam chrom', () => {
    const data = sheet({ cyberware: [SUBDERMAL], armor: [jacket('k', 12)] });
    const body = effectiveArmor(data.armor, 'body')!;
    expect(body.id).toBe('k');
    expect(cpredArmorRowsToAblate(data.armor, 'body', body).map((row) => row.id)).toEqual([
      'k',
      BODY,
    ]);
    const head = effectiveArmor(data.armor, 'head')!;
    expect(cpredArmorRowsToAblate(data.armor, 'head', head).map((row) => row.id)).toEqual([HEAD]);
  });

  it('pancerz z chromu mocniejszy: kulę zatrzymuje chrom, zdziera się i kurtka', () => {
    const data = sheet({ cyberware: [SUBDERMAL], armor: [jacket('k', 7)] });
    const body = effectiveArmor(data.armor, 'body')!;
    expect(body.id).toBe(BODY);
    expect(cpredArmorRowsToAblate(data.armor, 'body', body).map((row) => row.id)).toEqual([
      BODY,
      'k',
    ]);
  });

  it('kurtka z kapturem liczy się na głowie; zdjęta i tarcza — nie', () => {
    const data = sheet({
      cyberware: [SUBDERMAL],
      armor: [
        jacket('kaptur', 12, { coversHead: true }),
        jacket('plecak', 13, { equipped: false }),
        { ...jacket('tarcza', 10), location: 'shield' },
      ],
    });
    const head = effectiveArmor(data.armor, 'head')!;
    expect(head.id).toBe('kaptur');
    expect(cpredArmorRowsToAblate(data.armor, 'head', head).map((row) => row.id)).toEqual([
      'kaptur',
      HEAD,
    ]);
  });

  it('bez pancerza z chromu zdziera się tylko sztuka, która zatrzymała kulę (jak dotąd)', () => {
    const data = sheet({ armor: [jacket('a', 12), jacket('b', 7)] });
    const body = effectiveArmor(data.armor, 'body')!;
    expect(cpredArmorRowsToAblate(data.armor, 'body', body).map((row) => row.id)).toEqual(['a']);
  });
});

describe('etap 79g1 — pancerz z chromu nie jest przedmiotem', () => {
  it('nie zdejmuje się go (CHROME_ARMOR_FIXED) i nie zagradza miejsca kurtce w walce', () => {
    const data = sheet({ cyberware: [SUBDERMAL], armor: [jacket('k', 12, { equipped: false })] });
    const body = data.armor.find((row) => row.id === BODY)!;
    expect(cpredArmorWearProblem(data.armor, body, 'remove', false)).toBe('CHROME_ARMOR_FIXED');
    expect(cpredArmorWearProblem(data.armor, body, 'remove', true)).toBe('CHROME_ARMOR_FIXED');
    const coat = data.armor.find((row) => row.id === 'k')!;
    expect(cpredArmorWearProblem(data.armor, coat, 'wear', true)).toBeNull();
  });

  it('poza Wymianą, łupem i łatą gracza', () => {
    const data = sheet({ cyberware: [SUBDERMAL] });
    expect(cpredInventoryView(data).some((view) => view.rowId === BODY)).toBe(false);
    expect(cpredTakeRows(data, [{ list: 'armor', rowId: BODY }])).toEqual({
      ok: false,
      error: 'ITEM_NOT_FOUND',
    });
    expect(cpredPlayerItemPatchProblem(data, { armor: [] })).toBe('ITEM_LOCKED');
    expect(
      cpredPlayerItemPatchProblem(data, {
        armor: data.armor.map((row) => ({ ...row, equipped: false })),
      }),
    ).toBe('ITEM_LOCKED');
  });
});

describe('etap 79g1 — naprawa po dniu leczenia (s. 363, decyzja MG z 05.12)', () => {
  const wounded = (overrides: Partial<CpredCharacterData>) =>
    sheet({ hpCurrent: 10, recovery: { stabilized: true, antibioticDays: 0 }, ...overrides });

  it('dzień leczenia PW dokłada 1 OB głowie i korpusowi', () => {
    const base = wounded({ cyberware: [SUBDERMAL] });
    const data = {
      ...base,
      armor: base.armor.map((row) => ({ ...row, spCurrent: 9 })),
    };
    const result = cpredRestDay(data);
    expect(result.armorRepaired).toEqual([
      { name: 'Pancerz podskórny (głowa)', from: 9, to: 10 },
      { name: 'Pancerz podskórny (korpus)', from: 9, to: 10 },
    ]);
  });

  it('przemianowany wszczep dalej się zrasta', () => {
    const base = wounded({ cyberware: [{ ...SKINWEAVE, name: 'Siateczka' }] });
    const data = { ...base, armor: base.armor.map((row) => ({ ...row, spCurrent: 3 })) };
    expect(cpredRestDay(data).armorRepaired.map((entry) => entry.to)).toEqual([4, 4]);
  });

  it('pełne PW — pancerz z chromu się nie naprawia (decyzja MG: tylko w dniu leczenia)', () => {
    const base = sheet({ cyberware: [SUBDERMAL] });
    const data = {
      ...base,
      recovery: { stabilized: true, antibioticDays: 0 },
      armor: base.armor.map((row) => ({ ...row, spCurrent: 5 })),
    };
    const result = cpredRestDay(data);
    expect(result.refusal).toBe('alreadyFull');
    expect(result.armorRepaired).toEqual([]);
  });
});
