import { describe, expect, it } from 'vitest';
import type { CpredArmorRow } from './character.js';
import type { CompendiumEntry } from './compendium.js';
import { armorPieceName, armorWornOnLabel } from './locations.js';
import { purchasedArmorLocation, purchasedSheetRow } from './shopping.js';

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

function locationOf(armor: CpredArmorRow[]) {
  const built = purchasedSheetRow(jacket, null, 'new', armor);
  return built?.list === 'armor' ? built.row.location : null;
}

describe('purchased armor location (one piece covers one spot)', () => {
  it('puts the first piece on the body', () => {
    expect(locationOf([])).toBe('body');
  });

  it('puts the second piece on the bare head', () => {
    expect(locationOf([worn('body')])).toBe('head');
  });

  it('ignores a piece that is carried, not worn', () => {
    expect(locationOf([worn('body', false)])).toBe('body');
  });

  it('falls back to the body when both spots are covered', () => {
    expect(locationOf([worn('body'), worn('head')])).toBe('body');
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
  it('reads several locations as a choice, not a sum', () => {
    const label = armorWornOnLabel(['body', 'head']);
    expect(label).toMatch(/^głowę albo korpus/);
    expect(label).toContain('wersja na głowę to osobny zakup');
    // Not „buy two jackets" — the head piece is a version, not a second copy.
    expect(label).not.toMatch(/dwie|dwa/);
  });

  it('names a single location plainly', () => {
    expect(armorWornOnLabel(['head'])).toBe('głowę');
    expect(armorWornOnLabel(['shield'])).toBe('rękę (tarcza)');
  });
});

describe('armorPieceName — the head version of a head-or-body piece (24.11.2026)', () => {
  it('names the second jacket bought as its head version', () => {
    const first = purchasedSheetRow(jacket, null, 'a', []);
    const second = purchasedSheetRow(jacket, null, 'b', [worn('body')]);
    expect(first?.list === 'armor' && [first.row.name, first.row.location]).toEqual([
      'Kurtka testowa',
      'body',
    ]);
    expect(second?.list === 'armor' && [second.row.name, second.row.location]).toEqual([
      'Kurtka testowa (głowa)',
      'head',
    ]);
  });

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
