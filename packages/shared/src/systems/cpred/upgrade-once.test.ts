import { describe, expect, it } from 'vitest';
import type { CpredAmmoProfile } from './ammo.js';
import { ammoFitsWeapon } from './ammo.js';
import { ammoOptionsFor, cpredAmmoLoadable, cpredExoticAmmoChoices } from './ammostock.js';
import { attachmentFitsWeapon } from './attachments.js';
import {
  createDefaultCharacterData,
  buildCpredRegistry,
  mergeCharacterData,
  normalizeCharacterData,
  parseCharacterData,
  type CpredArmorRow,
  type CpredCharacterData,
  type CpredCyberwareRow,
  type CpredGearRow,
  type CpredWeaponRow,
} from './character.js';
import { resolveWeapon, type WeaponEntry } from './compendium.js';
import {
  cpredApplyItemUpgrade,
  cpredItemUpgradeProblem,
  cpredRowWeapon,
  cpredStampItemRow,
  cpredUpgradesForTarget,
} from './itemupgrade.js';

/**
 * „Dany przedmiot można ulepszyć tylko raz” (s. 148) na rzeczach, które w VTT
 * zmieniają kształt albo leżą w stosie, i amunicja broni egzotycznej (s. 347).
 * Przegląd Ulepszania z 16.12.2026.
 */

const sheet = (extra: Partial<CpredCharacterData>): CpredCharacterData =>
  normalizeCharacterData({ ...createDefaultCharacterData(), ...extra });

const chrome = (id: string, slug: string, name: string, extra = {}): CpredCyberwareRow => ({
  id,
  name,
  notes: '',
  compendiumId: `cyberware.${slug}`,
  ...extra,
});

const plates = (data: CpredCharacterData) =>
  data.armor.filter((row) => row.id.startsWith('chrome:'));

describe('stos: ulepsza się jedna sztuka', () => {
  const ids = () => 'nowy';
  const eyes: CpredGearRow = {
    id: 'g1',
    name: 'Cyberoko',
    notes: '',
    compendiumId: 'cyberware.cyberoko',
    qty: 3,
  };

  it('z trzech sztuk ze stemplem wychodzi jedna, dwie zostają zwykłe', () => {
    const next = cpredStampItemRow([eyes], 'g1', 'humanity', ids);
    expect(next).toEqual([
      { ...eyes, qty: 2 },
      { ...eyes, id: 'nowy', qty: 1, upgrade: 'humanity' },
    ]);
  });

  it('pojedyncza sztuka zostaje na swoim wierszu', () => {
    expect(cpredStampItemRow([{ ...eyes, qty: 1 }], 'g1', 'humanity', ids)).toEqual([
      { ...eyes, qty: 1, upgrade: 'humanity' },
    ]);
  });
});

describe('stempel mieszka na wszczepie', () => {
  it('Rosomaki po Ulepszaniu: stempel na wszczepie, wyjęte i włożone wracają Doskonałe', () => {
    const claws = chrome('cw-1', 'rosomaki', 'Rosomaki');
    const worn = sheet({ cyberware: [claws] });
    const row = worn.weapons.find((weapon) => weapon.id === 'chrome:cw-1')!;
    const upgraded = mergeCharacterData(worn, {
      weapons: worn.weapons.map((weapon) =>
        weapon.id === row.id ? cpredApplyItemUpgrade(weapon, 'excellent') : weapon,
      ),
    });
    expect(upgraded.cyberware[0]!.upgrade).toBe('excellent');
    // Montaż od nowa: wszczep niesie stempel, wiersz broni powstaje świeży.
    const again = sheet({ cyberware: [{ ...claws, id: 'cw-2', upgrade: 'excellent' }] });
    expect(again.weapons.find((weapon) => weapon.id === 'chrome:cw-2')!.upgrade).toBe('excellent');
  });

  it('wszczep ulepszony przed montażem zajmuje też swój wiersz broni', () => {
    const worn = sheet({
      cyberware: [chrome('cw-1', 'rosomaki', 'Rosomaki', { upgrade: 'humanity' })],
    });
    const row = worn.weapons.find((weapon) => weapon.id === 'chrome:cw-1')!;
    expect(cpredItemUpgradeProblem('excellent', { kind: 'weapon', row, resolved: null })).toBe(
      'ALREADY_UPGRADED',
    );
  });

  it('Pancerz podskórny: jedno ulepszenie podnosi głowę i korpus, drugiego nie ma', () => {
    const worn = sheet({ cyberware: [chrome('cw-1', 'pancerz-podskorny', 'Pancerz podskórny')] });
    const ablated = mergeCharacterData(worn, {
      armor: worn.armor.map((row) =>
        row.location === 'body' ? { ...row, spCurrent: 4 } : row,
      ) as CpredArmorRow[],
    });
    const upgraded = mergeCharacterData(ablated, {
      armor: ablated.armor.map((row) =>
        row.id === 'chrome:cw-1/head' ? cpredApplyItemUpgrade(row, 'armorSp') : row,
      ),
    });
    expect(plates(upgraded).map((row) => [row.location, row.spCurrent, row.sp])).toEqual([
      ['head', 12, 12],
      ['body', 5, 12],
    ]);
    for (const row of plates(upgraded)) {
      expect(cpredUpgradesForTarget({ kind: 'armor', row })).toEqual([]);
    }
    // Kolejne odczyty karty niczego już nie dodają.
    expect(plates(normalizeCharacterData(upgraded))).toEqual(plates(upgraded));
    // Świeżo wszczepiony ze stemplem — od razu z ulepszoną OB.
    const again = sheet({
      cyberware: [chrome('cw-2', 'splot-skorny', 'Splot skórny', { upgrade: 'armorSp' })],
    });
    expect(plates(again).map((row) => row.sp)).toEqual([8, 8]);
  });
});

describe('„+1 OB” i „Doskonała” tylko tam, gdzie mają sens', () => {
  it('tarcza ma PW, nie OB', () => {
    const shield: CpredArmorRow = {
      id: 'a1',
      name: 'Tarcza kuloodporna',
      notes: '',
      sp: 10,
      spCurrent: 10,
      location: 'shield',
    };
    expect(cpredUpgradesForTarget({ kind: 'armor', row: shield })).not.toContain('armorSp');
    expect(cpredItemUpgradeProblem('armorSp', { kind: 'armor', row: shield })).toBe(
      'UPGRADE_NOT_FOR_ITEM',
    );
    // Tarcza z ręki znika z wszczepem — nie ma czego ulepszać.
    const arm = { ...shield, id: 'chrome:cw-1' };
    expect(cpredUpgradesForTarget({ kind: 'armor', row: arm })).not.toContain('fastRepair');
  });

  it('granat to amunicja — jakości się nie podnosi', () => {
    const row = { id: 'w1', name: 'Granat', notes: '' } as CpredWeaponRow;
    const grenade = {
      damage: '6k6',
      magazine: null,
      rof: 1,
      hands: 1 as const,
      concealable: true,
      attachmentSlots: 0,
      skillId: 'athletics',
      melee: false,
      thrown: true,
    };
    expect(cpredUpgradesForTarget({ kind: 'weapon', row, resolved: grenade })).not.toContain(
      'excellent',
    );
  });
});

describe('broń egzotyczna strzela zwykłą amunicją (s. 347)', () => {
  const type = (id: string, patterns: string[], extra = {}) => ({
    id,
    name: id,
    hands: 1,
    damage: '2k6',
    magazine: 12,
    rof: 2,
    concealable: true,
    attachmentSlots: 3,
    skillId: 'handgun',
    melee: false,
    ammoPatterns: patterns,
    ...extra,
  });
  const weaponTypeById = new Map(
    [
      type('weapon-type.pistol', ['bullet']),
      type('weapon-type.launcher', ['grenade']),
      type('weapon-type.flamer', ['shell'], { ammoIds: ['ammo.flamer'], attachmentSlots: 0 }),
      type('weapon-type.homebrew', ['bullet'], { attachmentSlots: undefined }),
    ].map((entry) => [entry.id, entry]),
  ) as never;
  const gun = (id: string, weaponTypeId: string, slots?: number) =>
    resolveWeapon(
      {
        id,
        name: id,
        category: 'weapon',
        cost: 100,
        quality: 'standard',
        weaponTypeId,
        ...(slots === undefined ? {} : { attachmentSlots: slots }),
      } as WeaponEntry,
      { weaponTypeById },
    );
  const round = (id: string, extra: Partial<CpredAmmoProfile> = {}): CpredAmmoProfile => ({
    id,
    name: id,
    patterns: ['bullet', 'shell', 'grenade'],
    ...extra,
  });
  const ordinary = round('ammo.standard');
  const piercing = round('ammo.ap', { ablationBonus: 1 });
  const rubber = round('ammo.rubber', { nonLethal: true });
  const catalogue = [ordinary, piercing, rubber];
  const airgun = gun('weapon.pistolet-pneumatyczny', 'weapon-type.pistol', 0);

  it('zwykła tak, niestandardowa nie — a zwykła broń bierze wszystkie', () => {
    expect(airgun.exotic).toBe(true);
    expect(ammoOptionsFor(catalogue, airgun)).toEqual([ordinary]);
    expect(ammoOptionsFor(catalogue, gun('weapon.x', 'weapon-type.pistol'))).toHaveLength(3);
    // Własna broń MG bez słowa o gniazdach nie jest egzotyczna.
    expect(gun('weapon.mg', 'weapon-type.homebrew').exotic).toBeUndefined();
  });

  it('naboje załadowane wcześniej pasują, więc planer puszcza strzał', () => {
    expect(ammoFitsWeapon(piercing, airgun)).toBe(true);
    expect(cpredAmmoLoadable(piercing, airgun)).toBe(false);
  });

  it('wyjątki z opisu: „Kowboj” każdy granat, akumulatory żadnego wyboru', () => {
    const cowboy = gun('weapon.granatnik-militech-cowboy-u-56', 'weapon-type.launcher', 0);
    expect(ammoOptionsFor(catalogue, cowboy)).toHaveLength(3);
    const row = { id: 'w1', name: 'x', notes: '' } as CpredWeaponRow;
    const stun = gun('weapon.pistolet-ogluszajacy', 'weapon-type.pistol', 0);
    for (const resolved of [cowboy, stun]) {
      expect(cpredExoticAmmoChoices(catalogue, resolved)).toEqual([]);
      expect(cpredUpgradesForTarget({ kind: 'weapon', row, resolved })).not.toContain('exoticAmmo');
    }
  });

  it('Ulepszanie wpuszcza jeden wybrany rodzaj, miotacz zachowuje swój', () => {
    const row = cpredApplyItemUpgrade(
      { id: 'w1', name: 'x', notes: '' } as CpredWeaponRow,
      'exoticAmmo',
      'ammo.ap',
    );
    expect(row).toMatchObject({ upgrade: 'exoticAmmo', upgradeAmmoId: 'ammo.ap' });
    expect(cpredExoticAmmoChoices(catalogue, airgun)).toEqual([piercing, rubber]);
    expect(ammoOptionsFor(catalogue, cpredRowWeapon(airgun, row))).toEqual([ordinary, piercing]);
    const flamer = cpredRowWeapon(gun('weapon.miotacz-ognia', 'weapon-type.flamer', 0), row);
    expect(ammoOptionsFor([...catalogue, round('ammo.flamer')], flamer).map((a) => a.id)).toEqual([
      'ammo.ap',
      'ammo.flamer',
    ]);
    // Stempel sprzed 16.12 bez wyboru: zapłacona broń strzela jak dotąd.
    expect(
      ammoOptionsFor(catalogue, cpredRowWeapon(airgun, { upgrade: 'exoticAmmo' })),
    ).toHaveLength(3);
  });

  it('gniazdo z Ulepszania nie robi z egzotyka zwykłej broni', () => {
    const upgraded = cpredRowWeapon(airgun, { upgrade: 'exoticSlot' });
    expect(upgraded.attachmentSlots).toBe(1);
    expect(ammoOptionsFor(catalogue, upgraded)).toEqual([ordinary]);
    expect(attachmentFitsWeapon({ id: 'attachment.scope', fit: {} }, upgraded)).toBe(true);
  });

  it('wybrany nabój przeżywa zapis karty, a sam bez ulepszenia odpada', () => {
    const rules = buildCpredRegistry({ skills: [] }, { roles: [] });
    const base = { id: 'w1', name: 'x', notes: '', damage: '2k6', rof: '2' };
    const read = (extra: object) =>
      parseCharacterData({ weapons: [{ ...base, ...extra }] }, rules).weapons[0]!;
    expect(read({ upgrade: 'exoticAmmo', upgradeAmmoId: 'ammo.ap' }).upgradeAmmoId).toBe('ammo.ap');
    expect(read({ upgrade: 'slot', upgradeAmmoId: 'ammo.ap' }).upgradeAmmoId).toBeUndefined();
  });
});
