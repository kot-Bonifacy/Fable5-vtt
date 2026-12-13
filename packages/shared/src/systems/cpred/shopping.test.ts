import { describe, expect, it } from 'vitest';
import type { CpredArmorRow } from './character.js';
import type { CompendiumEntry } from './compendium.js';
import { effectiveArmor } from './damage.js';
import { armorPieceName, armorWornOnLabel } from './locations.js';
import {
  cpredCatalogBoughtRow,
  cpredHoodedArmorRows,
  cpredWithFittingPaid,
  purchasedArmorLocation,
  purchasedSheetRow,
} from './shopping.js';

// Invented catalogue row — the real armor list lives in data/private.
const jacket = {
  id: 'armor.test-jacket',
  name: 'Kurtka testowa',
  category: 'armor',
  sp: 9,
  locations: ['head', 'body'],
} as unknown as CompendiumEntry;

function worn(location: CpredArmorRow['location'], equipped?: boolean): CpredArmorRow {
  return {
    id: `worn-${location}`,
    name: 'Coś',
    notes: '',
    sp: 7,
    spCurrent: 7,
    location,
    ...(equipped === undefined ? {} : { equipped }),
  };
}

// Sztuki bez pary głowa + korpus — te dalej szukają gołego miejsca.
const vest = { ...jacket, id: 'armor.test-vest', locations: ['body'] } as CompendiumEntry;
const helmet = { ...jacket, id: 'armor.test-helmet', locations: ['head'] } as CompendiumEntry;
const either = {
  ...jacket,
  id: 'armor.test-either',
  locations: ['head', 'shield'],
} as CompendiumEntry;

function locationOf(armor: CpredArmorRow[], entry: CompendiumEntry = either) {
  const built = purchasedSheetRow(entry, null, 'new', armor);
  return built?.list === 'armor' ? built.row.location : null;
}

describe('purchased armor location', () => {
  it('puts a piece that fits several spots on the first bare one', () => {
    expect(locationOf([])).toBe('head');
    expect(locationOf([worn('head')])).toBe('shield');
  });

  it('counts a hooded jacket as covering the head', () => {
    const hooded = { ...worn('body'), coversHead: true as const };
    expect(locationOf([hooded])).toBe('shield');
  });

  it('ignores a piece that is carried, not worn', () => {
    expect(locationOf([worn('head', false)])).toBe('head');
  });

  it('falls back to the first spot when every one is covered', () => {
    expect(locationOf([worn('head'), worn('shield')])).toBe('head');
    expect(locationOf([], vest)).toBe('body');
    expect(locationOf([worn('head')], helmet)).toBe('head');
  });

  it('keeps a shield in hand whatever is worn', () => {
    expect(purchasedArmorLocation(['shield'], [])).toBe('shield');
    expect(purchasedArmorLocation(['shield'], [worn('shield')])).toBe('shield');
  });

  it('defaults to the body without a sheet', () => {
    const built = purchasedSheetRow(jacket, null, 'new');
    expect(built?.list === 'armor' && built.row.location).toBe('body');
  });
});

describe('armorWornOnLabel', () => {
  it('reads head and body as one piece covering both (house rule 24.11.2026)', () => {
    expect(armorWornOnLabel(['body', 'head'])).toBe('głowę i korpus');
    expect(armorWornOnLabel(['head', 'body', 'shield'])).toBe('głowę i korpus albo rękę (tarcza)');
  });

  it('reads other lists as a choice, not a sum', () => {
    expect(armorWornOnLabel(['head', 'shield'])).toBe('głowę albo rękę (tarcza)');
  });

  it('names a single location plainly', () => {
    expect(armorWornOnLabel(['head'])).toBe('głowę');
    expect(armorWornOnLabel(['shield'])).toBe('rękę (tarcza)');
  });
});

describe('hooded jacket — one piece for head and body (house rule 24.11.2026)', () => {
  it('buys a head-and-body piece as one hooded row on the body', () => {
    const built = purchasedSheetRow(jacket, null, 'a', [worn('body')]);
    expect(built?.list === 'armor' && built.row).toMatchObject({
      name: 'Kurtka testowa',
      location: 'body',
      coversHead: true,
    });
  });

  it('protects the head with the same row, so a head hit ablates the shared SP', () => {
    const built = purchasedSheetRow(jacket, null, 'a', []);
    const armor = built?.list === 'armor' ? [built.row] : [];
    expect(effectiveArmor(armor, 'head')?.id).toBe('a');
    expect(effectiveArmor(armor, 'body')?.id).toBe('a');
    const { coversHead: _hood, ...bare } = armor[0]!;
    expect(effectiveArmor([bare], 'head')).toBeNull();
  });
});

describe('cpredHoodedArmorRows — old sheets merged (24.11.2026)', () => {
  const fits = (id: string) => id === jacket.id;
  const row = (
    id: string,
    location: CpredArmorRow['location'],
    extra: Partial<CpredArmorRow> = {},
  ): CpredArmorRow => ({
    ...worn(location),
    id,
    name: 'Kurtka testowa',
    compendiumId: jacket.id,
    ...extra,
  });

  it('merges a body row and its head version into one hooded row with the lower SP', () => {
    const merged = cpredHoodedArmorRows(
      [
        row('b', 'body', { spCurrent: 6 }),
        row('h', 'head', { name: 'Kurtka testowa (głowa)', spCurrent: 4 }),
      ],
      fits,
    );
    expect(merged).toEqual([row('b', 'body', { spCurrent: 4, coversHead: true })]);
  });

  it('hoods a lone body row and moves a lone head row to the body', () => {
    expect(cpredHoodedArmorRows([row('b', 'body')], fits)).toEqual([
      row('b', 'body', { coversHead: true }),
    ]);
    expect(
      cpredHoodedArmorRows([row('h', 'head', { name: 'Kurtka testowa (głowa)' })], fits),
    ).toEqual([row('h', 'body', { coversHead: true })]);
  });

  it('keeps a worn head row apart from a body row in the pack', () => {
    const merged = cpredHoodedArmorRows(
      [row('b', 'body', { equipped: false }), row('h', 'head')],
      fits,
    );
    expect(merged?.map((r) => [r.id, r.location, r.equipped, r.coversHead])).toEqual([
      ['b', 'body', false, true],
      ['h', 'body', undefined, true],
    ]);
  });

  it('leaves rows without a head-and-body entry alone and says so with null', () => {
    expect(cpredHoodedArmorRows([worn('head'), worn('body')], fits)).toBeNull();
    expect(cpredHoodedArmorRows([row('b', 'body', { coversHead: true })], fits)).toBeNull();
  });
});

describe('armorPieceName — a head-only copy of a head-and-body piece (24.11.2026)', () => {
  it('leaves a head-only piece and every non-head spot alone', () => {
    expect(armorPieceName('Hełm', 'head', ['head'])).toBe('Hełm');
    expect(armorPieceName('Kurtka', 'body', ['head', 'body'])).toBe('Kurtka');
    expect(armorPieceName('Tarcza', 'shield', ['shield'])).toBe('Tarcza');
  });

  it('is idempotent and takes the suffix off when the piece leaves the head', () => {
    const head = armorPieceName('Kurtka', 'head', ['head', 'body']);
    expect(armorPieceName(head, 'head', ['head', 'body'])).toBe('Kurtka (głowa)');
    expect(armorPieceName(head, 'body', ['head', 'body'])).toBe('Kurtka');
  });
});

describe('cpredCatalogBoughtRow — chrom kupiony do Wyposażenia (etap 77b)', () => {
  const eye = {
    id: 'cyberware.test-eye',
    name: 'Oko testowe',
    category: 'cyberware',
    cost: 100,
  } as unknown as CompendiumEntry;

  it('wszczep to wiersz Wyposażenia z wpisem, a „Wymiana” (purchasedSheetRow) go nie zna', () => {
    expect(cpredCatalogBoughtRow(eye, null, 'r1')).toEqual({
      list: 'gear',
      row: { id: 'r1', name: 'Oko testowe', compendiumId: 'cyberware.test-eye', notes: '', qty: 1 },
    });
    expect(purchasedSheetRow(eye, null, 'r1')).toBeNull();
  });

  it('zakup w Kompendium opłaca operację (MG 13.12), poza czipem „Bez operacji”', () => {
    const clinic = { ...eye, install: 'clinic' } as unknown as CompendiumEntry;
    const chip = { ...eye, install: 'none' } as unknown as CompendiumEntry;
    const bought = (entry: CompendiumEntry) =>
      cpredWithFittingPaid(cpredCatalogBoughtRow(entry, null, 'r1')!, entry).row;
    expect(bought(clinic)).toMatchObject({ fittingPaid: true });
    expect(bought(chip)).not.toHaveProperty('fittingPaid');
    // Sam wiersz katalogu (skrzynia sceny, Wytwarzanie) operacji nie opłaca.
    expect(cpredCatalogBoughtRow(clinic, null, 'r1')!.row).not.toHaveProperty('fittingPaid');
  });

  it('reszta katalogu jak purchasedSheetRow', () => {
    expect(cpredCatalogBoughtRow(vest, null, 'r2', [])).toEqual(
      purchasedSheetRow(vest, null, 'r2', []),
    );
  });
});
