import { describe, expect, it } from 'vitest';
import { buildCompendium, type CompendiumEntry, type WeaponEntry } from './compendium.js';
import {
  CPRED_NO_WEAPON_TRAITS,
  cpredCyberwareUcStat,
  cpredDefaultSortDirection,
  cpredDiceAverage,
  cpredEntryStat,
  cpredMatchesWeaponTraits,
  cpredSortCatalog,
  cpredWeaponTraits,
  cpredWeaponTraitsActive,
  type CpredCatalogSortKey,
} from './catalogsort.js';

const registry = buildCompendium([
  {
    weaponTypes: [
      {
        id: 'weapon-type.heavy-pistol',
        name: 'Ciężki pistolet',
        skillId: 'handgun',
        damage: '3k6',
        magazine: 8,
        rof: 2,
        hands: 1,
        concealable: true,
        melee: false,
      },
      {
        id: 'weapon-type.assault-rifle',
        name: 'Karabin szturmowy',
        skillId: 'shoulder-arms',
        damage: '5k6',
        magazine: 25,
        rof: 1,
        hands: 2,
        concealable: false,
        melee: false,
      },
      {
        id: 'weapon-type.very-heavy-melee',
        name: 'Bardzo duża broń biała',
        skillId: 'melee-weapon',
        damage: '4k6',
        magazine: null,
        rof: 1,
        hands: 2,
        concealable: false,
        melee: true,
      },
    ],
  },
]);

function weapon(id: string, typeId: string | null, extra: Partial<WeaponEntry> = {}): WeaponEntry {
  return {
    id,
    name: id,
    category: 'weapon',
    weaponTypeId: typeId,
    quality: 'standard',
    cost: 100,
    ...extra,
  };
}

describe('cechy broni (01.12.2026)', () => {
  it('ręce, zasięg i ukrycie przychodzą z typu broni', () => {
    expect(cpredWeaponTraits(weapon('a', 'weapon-type.heavy-pistol'), registry)).toEqual({
      hands: 1,
      reach: 'ranged',
      concealable: true,
    });
    expect(cpredWeaponTraits(weapon('b', 'weapon-type.very-heavy-melee'), registry)).toEqual({
      hands: 2,
      reach: 'melee',
      concealable: false,
    });
  });

  it('wpis może nadpisać ręce typu', () => {
    const traits = cpredWeaponTraits(
      weapon('c', 'weapon-type.assault-rifle', { hands: 1 }),
      registry,
    );
    expect(traits.hands).toBe(1);
  });

  it('broń bez typu liczy się jako jednoręczna, dystansowa, nie do ukrycia', () => {
    expect(cpredWeaponTraits(weapon('d', null), registry)).toEqual({
      hands: 1,
      reach: 'ranged',
      concealable: false,
    });
  });

  it('filtr łączy cechy koniunkcją', () => {
    const pistol = cpredWeaponTraits(weapon('a', 'weapon-type.heavy-pistol'), registry);
    const rifle = cpredWeaponTraits(weapon('b', 'weapon-type.assault-rifle'), registry);
    const sword = cpredWeaponTraits(weapon('c', 'weapon-type.very-heavy-melee'), registry);
    const twoHanded = { ...CPRED_NO_WEAPON_TRAITS, hands: 2 as const };
    expect([pistol, rifle, sword].map((t) => cpredMatchesWeaponTraits(t, twoHanded))).toEqual([
      false,
      true,
      true,
    ]);
    const twoHandedRanged = { ...twoHanded, reach: 'ranged' as const };
    expect([pistol, rifle, sword].map((t) => cpredMatchesWeaponTraits(t, twoHandedRanged))).toEqual(
      [false, true, false],
    );
    const hidden = { ...CPRED_NO_WEAPON_TRAITS, concealable: true };
    expect([pistol, rifle, sword].map((t) => cpredMatchesWeaponTraits(t, hidden))).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('pusty filtr przepuszcza wszystko i nie jest aktywny', () => {
    expect(cpredWeaponTraitsActive(CPRED_NO_WEAPON_TRAITS)).toBe(false);
    expect(cpredWeaponTraitsActive({ ...CPRED_NO_WEAPON_TRAITS, concealable: true })).toBe(true);
    const sword = cpredWeaponTraits(weapon('c', 'weapon-type.very-heavy-melee'), registry);
    expect(cpredMatchesWeaponTraits(sword, CPRED_NO_WEAPON_TRAITS)).toBe(true);
  });
});

describe('OBR. / OB do sortowania', () => {
  it('średnia z kości, także z polską literą i modyfikatorem', () => {
    expect(cpredDiceAverage('3k6')).toBe(10.5);
    expect(cpredDiceAverage('2d6+1')).toBe(8);
    expect(cpredDiceAverage('nic')).toBeNull();
  });

  it('broń — średnie obrażenia z typu, pancerz — OB, reszta — brak', () => {
    expect(cpredEntryStat(weapon('a', 'weapon-type.assault-rifle'), registry)).toBe(17.5);
    expect(
      cpredEntryStat(weapon('a', 'weapon-type.assault-rifle', { damage: '1k6' }), registry),
    ).toBe(3.5);
    const armor: CompendiumEntry = {
      id: 'k',
      name: 'Kurtka',
      category: 'armor',
      sp: 11,
      locations: ['body'],
      cost: 100,
    };
    expect(cpredEntryStat(armor, registry)).toBe(11);
    const gear: CompendiumEntry = { id: 'l', name: 'Latarka', category: 'gear', cost: 20 };
    expect(cpredEntryStat(gear, registry)).toBeNull();
  });

  it('cyborgizacja — średnia/stała UC z połowieniem i 0 przy braku UC (etap 84c)', () => {
    const dice: CompendiumEntry = {
      id: 'cyberware.oko',
      name: 'Cyberoko',
      category: 'cyberware',
      humanityLoss: '2k6',
      humanityLossFixed: 7,
      cost: 100,
    };
    const halved: CompendiumEntry = {
      id: 'cyberware.pol',
      name: 'Wszczep połowiony',
      category: 'cyberware',
      humanityLoss: '1k6',
      humanityLossHalved: true,
      humanityLossFixed: 2,
      cost: 100,
    };
    const fixedOnly: CompendiumEntry = {
      id: 'cyberware.stala',
      name: 'Wszczep stały',
      category: 'cyberware',
      humanityLossFixed: 4,
      cost: 100,
    };
    const fashion: CompendiumEntry = {
      id: 'cyberware.moda',
      name: 'Biomonitor',
      category: 'cyberware',
      cost: 100,
    };
    expect(cpredEntryStat(dice, registry)).toBe(7);
    expect(cpredEntryStat(halved, registry)).toBe(1.75);
    expect(cpredEntryStat(fixedOnly, registry)).toBe(4);
    expect(cpredEntryStat(fashion, registry)).toBe(0);
    expect(cpredCyberwareUcStat(fashion)).toBe(0);
  });
});

describe('kolejność listy', () => {
  const rows: (CpredCatalogSortKey & { id: string })[] = [
    { id: 'b', name: 'Ćma', price: 500, tier: 2, stat: null },
    { id: 'a', name: 'Arasaka', price: null, tier: 1, stat: 10 },
    { id: 'c', name: 'Bęben', price: 50, tier: null, stat: 20 },
    { id: 'd', name: 'Zet', price: 50, tier: 4, stat: 10 },
  ];
  const ids = (sorted: { id: string }[]) => sorted.map((r) => r.id);

  it('domyślnie zostawia kolejność wołającego', () => {
    expect(ids(cpredSortCatalog(rows, 'default', 'desc', (r) => r))).toEqual(['b', 'a', 'c', 'd']);
  });

  it('nazwą po polsku (Ć po C, przed D) w obu kierunkach', () => {
    expect(ids(cpredSortCatalog(rows, 'name', 'asc', (r) => r))).toEqual(['a', 'c', 'b', 'd']);
    expect(ids(cpredSortCatalog(rows, 'name', 'desc', (r) => r))).toEqual(['d', 'b', 'c', 'a']);
  });

  it('ceną — brak ceny na końcu w obu kierunkach, remis nazwą', () => {
    expect(ids(cpredSortCatalog(rows, 'price', 'asc', (r) => r))).toEqual(['c', 'd', 'b', 'a']);
    expect(ids(cpredSortCatalog(rows, 'price', 'desc', (r) => r))).toEqual(['b', 'c', 'd', 'a']);
  });

  it('dostępnością i statystyką', () => {
    expect(ids(cpredSortCatalog(rows, 'tier', 'asc', (r) => r))).toEqual(['a', 'b', 'd', 'c']);
    expect(ids(cpredSortCatalog(rows, 'stat', 'desc', (r) => r))).toEqual(['c', 'a', 'd', 'b']);
  });

  it('OBR. / OB domyślnie malejąco, UC cyborgizacji i reszta rosnąco', () => {
    expect(cpredDefaultSortDirection('stat')).toBe('desc');
    expect(cpredDefaultSortDirection('stat', 'weapon')).toBe('desc');
    expect(cpredDefaultSortDirection('stat', 'armor')).toBe('desc');
    expect(cpredDefaultSortDirection('stat', 'cyberware')).toBe('asc');
    expect(cpredDefaultSortDirection('price')).toBe('asc');
    expect(cpredDefaultSortDirection('name')).toBe('asc');
  });

  it('nie rusza listy wejściowej', () => {
    const copy = [...rows];
    cpredSortCatalog(rows, 'price', 'asc', (r) => r);
    expect(rows).toEqual(copy);
  });
});
