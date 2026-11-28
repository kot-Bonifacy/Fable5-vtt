import { describe, expect, it } from 'vitest';
import { validateCompendiumEntry, type VehicleEntry } from './compendium.js';
import { readCpredFleet, cpredFleetProblem } from './roleability.js';
import {
  cpredDriverIncapable,
  cpredCoastSpeed,
  CPRED_VEHICLE_FALLBACK,
  cpredFleetRowLevel,
  cpredGuessFleetVehicle,
  cpredVehicleDerived,
  cpredVehicleFromCatalog,
  cpredVehicleLayout,
  cpredVehicleHpAfterUpgrades,
  cpredVehicleModelByArt,
  cpredVehicleToModel,
  cpredVehiclePatch,
  cpredVehicleSize,
  cpredVehicleSkillId,
  cpredVehicleSeatBehindGlass,
  cpredVehicleSeatInSidecar,
  cpredVehicleUpgradeKindNote,
  cpredVehicleUpgradeProblem,
  cpredVehicleUpgradesProblem,
  readCpredVehicle,
  cpredInterfaceLinkDodges,
  cpredVehicleHit,
  cpredVehicleWindowHit,
  cpredVehicleWindows,
  cpredVehicleWrecked,
  cpredVehicleTopSpeed,
  cpredVehicleWheelHit,
  cpredVehicleWheels,
  cpredVehicleWheelsLeft,
} from './vehicles.js';
import {
  VEHICLE_ART,
  VEHICLE_LAYOUTS,
  vehicleArtLengthM,
  vehicleArtScale,
  vehicleLayoutFor,
} from '../../vehicles.js';

const entry = (over: Partial<VehicleEntry>): VehicleEntry => ({
  id: 'vehicle.test',
  name: 'Test',
  category: 'vehicle',
  cost: 1000,
  vehicleKind: 'car',
  hp: 50,
  seats: 4,
  move: 20,
  ...over,
});

const CATALOG: VehicleEntry[] = [
  entry({
    id: 'vehicle.motocykl',
    name: 'Motocykl',
    vehicleKind: 'motorcycle',
    seats: 2,
    hp: 35,
    motoLevel: 1,
  }),
  entry({
    id: 'vehicle.supermotocykl',
    name: 'Supermotocykl',
    vehicleKind: 'motorcycle',
    seats: 2,
    hp: 35,
    move: 60,
    motoLevel: 7,
  }),
  entry({ id: 'vehicle.samochod-kompaktowy', name: 'Samochód kompaktowy', motoLevel: 1 }),
  entry({ id: 'vehicle.samochod-sportowy', name: 'Samochód sportowy', move: 40, motoLevel: 5 }),
  entry({ id: 'vehicle.motorowka', name: 'Motorówka', vehicleKind: 'boat', motoLevel: 5 }),
];

describe('readCpredVehicle', () => {
  it('fills defaults for an empty or broken payload', () => {
    const stats = readCpredVehicle('{nope');
    expect(stats.kind).toBe(CPRED_VEHICLE_FALLBACK.kind);
    expect(stats.hpMax).toBe(50);
    expect(stats.hp).toBe(50);
    expect(stats.upgrades).toEqual([]);
  });

  it('drops unknown upgrades and duplicate row ids', () => {
    const stats = readCpredVehicle({
      kind: 'car',
      upgrades: [
        { id: 'a', upgradeId: 'nitro' },
        { id: 'a', upgradeId: 'nitro' },
        { id: 'b', upgradeId: 'laserSharks' },
      ],
    });
    expect(stats.upgrades.map((row) => row.upgradeId)).toEqual(['nitro']);
  });

  it('lets current HP reach the reinforced ceiling', () => {
    const stats = readCpredVehicle({
      hpMax: 50,
      hp: 70,
      upgrades: [{ id: 'r', upgradeId: 'reinforced' }],
    });
    expect(stats.hp).toBe(70);
    expect(readCpredVehicle({ hpMax: 50, hp: 70 }).hp).toBe(50);
  });
});

describe('cpredVehicleDerived', () => {
  it('adds +20 PUK, +2 seats per Seat upgrade, hull SP and glass', () => {
    const derived = cpredVehicleDerived({
      hpMax: 50,
      seats: 4,
      upgrades: [
        { upgradeId: 'reinforced' },
        { upgradeId: 'extraSeats' },
        { upgradeId: 'extraSeats' },
        { upgradeId: 'armoredHull' },
        { upgradeId: 'bulletproofGlass' },
        { upgradeId: 'bulletproofGlass' },
        { upgradeId: 'nitro' },
      ] as never,
    });
    expect(derived).toMatchObject({ hpMax: 70, seats: 8, hullSp: 13, windowHp: 30, nitroTanks: 1 });
  });

  it('thin glass is 15 PW, no glass is no cover', () => {
    expect(
      cpredVehicleDerived({
        hpMax: 1,
        seats: 1,
        upgrades: [{ upgradeId: 'bulletproofGlass' }] as never,
      }).windowHp,
    ).toBe(15);
    expect(cpredVehicleDerived({ hpMax: 1, seats: 1, upgrades: [] }).windowHp).toBe(0);
  });
});

describe('upgrade rules', () => {
  it('refuses reinforced frame on a motorcycle', () => {
    expect(cpredVehicleUpgradeProblem('motorcycle', [], 'reinforced')).toBe('UPGRADE_NOT_FOR_KIND');
    expect(cpredVehicleUpgradeProblem('car', [], 'reinforced')).toBeNull();
  });

  it('a rocket pod needs the reinforced frame, in any order of rows', () => {
    expect(cpredVehicleUpgradeProblem('car', [], 'rocketPod')).toBe('UPGRADE_NEEDS_REINFORCED');
    expect(
      cpredVehicleUpgradesProblem('car', [{ upgradeId: 'rocketPod' }, { upgradeId: 'reinforced' }]),
    ).toBeNull();
  });

  it('once means once, glass twice, seats once on small vehicles only', () => {
    expect(cpredVehicleUpgradeProblem('car', [{ upgradeId: 'armoredHull' }], 'armoredHull')).toBe(
      'UPGRADE_ONCE',
    );
    const glass = [{ upgradeId: 'bulletproofGlass' as const }];
    expect(cpredVehicleUpgradeProblem('car', glass, 'bulletproofGlass')).toBeNull();
    expect(cpredVehicleUpgradeProblem('car', [...glass, ...glass], 'bulletproofGlass')).toBe(
      'UPGRADE_ONCE',
    );
    const seats = [{ upgradeId: 'extraSeats' as const }];
    expect(cpredVehicleUpgradeProblem('motorcycle', seats, 'extraSeats')).toBe('UPGRADE_ONCE');
    expect(cpredVehicleUpgradeProblem('car', seats, 'extraSeats')).toBeNull();
  });

  it('motocykl: szyby dopiero z koszem, w dowolnej kolejności wierszy (MG 28.11)', () => {
    expect(cpredVehicleUpgradeProblem('motorcycle', [], 'bulletproofGlass')).toBe(
      'UPGRADE_NEEDS_SIDECAR',
    );
    const sidecar = [{ upgradeId: 'extraSeats' as const }];
    expect(cpredVehicleUpgradeProblem('motorcycle', sidecar, 'bulletproofGlass')).toBeNull();
    expect(
      cpredVehicleUpgradesProblem('motorcycle', [
        { upgradeId: 'bulletproofGlass' },
        { upgradeId: 'bulletproofGlass' },
        { upgradeId: 'extraSeats' },
      ]),
    ).toBeNull();
    // Zdjęty kosz zabiera podstawę szybom.
    expect(cpredVehicleUpgradesProblem('motorcycle', [{ upgradeId: 'bulletproofGlass' }])).toBe(
      'UPGRADE_NEEDS_SIDECAR',
    );
    // Auto i skuter wodny — bez zmian.
    expect(cpredVehicleUpgradeProblem('car', [], 'bulletproofGlass')).toBeNull();
    expect(cpredVehicleUpgradeProblem('jetski', [], 'bulletproofGlass')).toBeNull();
    // Uzbrojenie i reszta z listy s. 163–165 wchodzą w motocykl bez kosza.
    for (const id of [
      'armoredHull',
      'machineGun',
      'flamethrower',
      'meleeMount',
      'nitro',
    ] as const) {
      expect(cpredVehicleUpgradeProblem('motorcycle', [], id)).toBeNull();
    }
  });

  it('motocykl: szyby osłaniają tylko kosz, w aucie każdy fotel', () => {
    const bike = readCpredVehicle({
      kind: 'motorcycle',
      seats: 2,
      upgrades: [
        { id: 's', upgradeId: 'extraSeats' },
        { id: 'g', upgradeId: 'bulletproofGlass' },
      ],
    });
    expect([0, 1, 2, 3].map((seat) => cpredVehicleSeatInSidecar(bike, seat))).toEqual([
      false,
      false,
      true,
      true,
    ]);
    expect([0, 1, 2, 3].map((seat) => cpredVehicleSeatBehindGlass(bike, seat))).toEqual([
      false,
      false,
      true,
      true,
    ]);
    const car = readCpredVehicle({ kind: 'car', seats: 4 });
    expect([0, 3].map((seat) => cpredVehicleSeatBehindGlass(car, seat))).toEqual([true, true]);
    expect(cpredVehicleSeatInSidecar(car, 5)).toBe(false);
  });

  it('dopisek o osłonie jadących tylko przy pancerzu i szybach motocykla', () => {
    expect(cpredVehicleUpgradeKindNote('motorcycle', 'armoredHull')).toMatch(/bez osłony/);
    expect(cpredVehicleUpgradeKindNote('motorcycle', 'bulletproofGlass')).toMatch(/tandemie/);
    expect(cpredVehicleUpgradeKindNote('motorcycle', 'nitro')).toBeNull();
    expect(cpredVehicleUpgradeKindNote('car', 'armoredHull')).toBeNull();
  });

  it('auto z szybami przestawione na motocykl gubi szyby, z koszem je zatrzymuje', () => {
    const entry = {
      id: 'vehicle.m',
      vehicleKind: 'motorcycle' as const,
      hp: 35,
      seats: 2,
      move: 20,
    };
    const glassOnly = readCpredVehicle({
      kind: 'car',
      upgrades: [{ id: 'g', upgradeId: 'bulletproofGlass' }],
    });
    expect(cpredVehicleToModel(glassOnly, entry).dropped).toEqual(['bulletproofGlass']);
    const withSeats = readCpredVehicle({
      kind: 'car',
      upgrades: [
        { id: 'g', upgradeId: 'bulletproofGlass' },
        { id: 's', upgradeId: 'extraSeats' },
      ],
    });
    expect(cpredVehicleToModel(withSeats, entry).dropped).toEqual([]);
  });

  it('ram plough fits a car but not a motorcycle or jetski', () => {
    expect(cpredVehicleUpgradeProblem('car', [], 'ram')).toBeNull();
    expect(cpredVehicleUpgradeProblem('motorcycle', [], 'ram')).toBe('UPGRADE_NOT_FOR_KIND');
    expect(cpredVehicleUpgradeProblem('jetski', [], 'ram')).toBe('UPGRADE_NOT_FOR_KIND');
  });
});

describe('cpredVehiclePatch', () => {
  const base = readCpredVehicle({
    kind: 'car',
    hpMax: 50,
    upgrades: [{ id: 'f', upgradeId: 'nitro', fleetRowId: 'row1' }],
  });

  it('keeps fleet upgrades whatever the GM sends', () => {
    const result = cpredVehiclePatch(base, { upgrades: [{ id: 'g', upgradeId: 'armoredHull' }] });
    expect(result.ok && result.stats.upgrades.map((row) => row.upgradeId)).toEqual([
      'nitro',
      'armoredHull',
    ]);
  });

  it('refuses an upgrade that breaks the rules', () => {
    expect(cpredVehiclePatch(base, { upgrades: [{ id: 'g', upgradeId: 'rocketPod' }] })).toEqual({
      ok: false,
      code: 'UPGRADE_NEEDS_REINFORCED',
    });
  });

  it('refuses junk numbers', () => {
    expect(cpredVehiclePatch(base, { hp: 'lots' }).ok).toBe(false);
  });

  it('reinforced frame moves current PUK too, unless the GM sent them', () => {
    const mounted = cpredVehiclePatch(base, { upgrades: [{ id: 'r', upgradeId: 'reinforced' }] });
    expect(mounted.ok && [mounted.stats.hp, cpredVehicleDerived(mounted.stats).hpMax]).toEqual([
      70, 70,
    ]);
    if (!mounted.ok) return;
    const removed = cpredVehiclePatch(mounted.stats, { upgrades: [] });
    expect(removed.ok && removed.stats.hp).toBe(50);
    const typed = cpredVehiclePatch(base, {
      hp: 30,
      upgrades: [{ id: 'r', upgradeId: 'reinforced' }],
    });
    expect(typed.ok && typed.stats.hp).toBe(30);
  });
});

describe('cpredVehicleHpAfterUpgrades', () => {
  const plain = [{ upgradeId: 'nitro' as const }];
  const framed = [...plain, { upgradeId: 'reinforced' as const }];

  it('adds 20 on mounting and takes 20 on removal, damage stays', () => {
    expect(cpredVehicleHpAfterUpgrades(40, plain, framed)).toBe(60);
    expect(cpredVehicleHpAfterUpgrades(60, framed, plain)).toBe(40);
    expect(cpredVehicleHpAfterUpgrades(40, plain, plain)).toBe(40);
  });

  it('a wreck stays a wreck, removal never wrecks a running car', () => {
    expect(cpredVehicleHpAfterUpgrades(0, plain, framed)).toBe(0);
    expect(cpredVehicleHpAfterUpgrades(5, framed, plain)).toBe(1);
  });
});

describe('catalogue and body', () => {
  it('a new vehicle from the catalogue has full PUK and its own body', () => {
    const bike = cpredVehicleFromCatalog(CATALOG[0]!);
    expect(bike).toMatchObject({
      kind: 'motorcycle',
      hp: 35,
      hpMax: 35,
      catalogId: 'vehicle.motocykl',
    });
    expect(cpredVehicleLayout(bike)).toBe('bike-2');
    expect(cpredVehicleSize(bike)).toEqual({ widthSq: 2, lengthSq: 3 });
    expect(cpredVehicleLayout(cpredVehicleFromCatalog(CATALOG[2]!))).toBe('car-4');
    expect(cpredVehicleFromCatalog(null).hpMax).toBe(50);
  });

  it('seat upgrades grow the layout, a van past six seats', () => {
    const van = readCpredVehicle({
      kind: 'car',
      seats: 4,
      upgrades: [
        { id: 'a', upgradeId: 'extraSeats' },
        { id: 'b', upgradeId: 'extraSeats' },
      ],
    });
    expect(cpredVehicleLayout(van)).toBe('van-8');
    expect(cpredVehicleSize(van)).toEqual({ widthSq: 3, lengthSq: 7 });
    // Furgon z modelu z Ulepszeniem foteli: osiem miejsc w bryle furgonu.
    expect(cpredVehicleLayout(readCpredVehicle({ kind: 'car', seats: 6, van: true }))).toBe(
      'van-6',
    );
    expect(
      cpredVehicleLayout(
        readCpredVehicle({
          kind: 'car',
          seats: 6,
          van: true,
          upgrades: [{ id: 'a', upgradeId: 'extraSeats' }],
        }),
      ),
    ).toBe('van-8');
  });

  it('every layout puts the driver first and keeps seats inside the body', () => {
    for (const seats of Object.values(VEHICLE_LAYOUTS)) {
      expect(seats[0]?.driver).toBe(true);
      expect(seats.filter((seat) => seat.driver)).toHaveLength(1);
      for (const seat of seats) {
        expect(seat.x).toBeGreaterThan(0);
        expect(seat.x).toBeLessThan(1);
        expect(seat.y).toBeGreaterThan(0);
        expect(seat.y).toBeLessThan(1);
      }
    }
    expect(vehicleLayoutFor('bike', 4)).toBe('car-4');
    expect(vehicleLayoutFor('car', 30)).toBe('van-8');
    // Furgon (MG 06.11): sześć foteli w trzech rzędach za kabiną, osiem — w czterech.
    expect(vehicleLayoutFor('van', 6)).toBe('van-6');
    expect(vehicleLayoutFor('van', 4)).toBe('van-6');
    expect(vehicleLayoutFor('van', 8)).toBe('van-8');
    for (const id of ['van-6', 'van-8'] as const) {
      expect(VEHICLE_LAYOUTS[id][0]!.y).toBeGreaterThanOrEqual(0.3);
    }
  });

  it('the driving skill follows the kind', () => {
    expect(cpredVehicleSkillId('car')).toBe('driving');
    expect(cpredVehicleSkillId('jetski')).toBe('pilot-sea-vehicle');
    expect(cpredVehicleSkillId('gyro')).toBe('pilot-air-vehicle');
  });

  it('the compendium validates a vehicle entry', () => {
    const ok = validateCompendiumEntry({
      category: 'vehicle',
      name: 'Samochód kompaktowy',
      vehicleKind: 'car',
      hp: 50,
      seats: 4,
      move: 20,
      motoLevel: 1,
      cost: 30000,
    });
    expect(ok.ok && ok.entry.id).toBe('vehicle.samochod-kompaktowy');
    const bad = validateCompendiumEntry({ category: 'vehicle', name: 'X', vehicleKind: 'tank' });
    expect(bad.ok).toBe(false);
  });
});

describe('Tabor Rodziny', () => {
  it('guesses the vehicle of an old row by name, longest name first', () => {
    expect(cpredGuessFleetVehicle('Supermotocykl Rodziny', 7, CATALOG).entry?.id).toBe(
      'vehicle.supermotocykl',
    );
    expect(cpredGuessFleetVehicle('samochod sportowy', 5, CATALOG)).toMatchObject({
      guessed: false,
    });
  });

  it('falls back on a hint word, then on the compact', () => {
    expect(cpredGuessFleetVehicle('Stara łódź wujka', 5, CATALOG)).toMatchObject({
      kind: 'boat',
      guessed: true,
    });
    expect(cpredGuessFleetVehicle('Rumak', 1, CATALOG)).toMatchObject({
      guessed: true,
      entry: { id: 'vehicle.samochod-kompaktowy' },
    });
  });

  it('the row takes the level of what was chosen, so the rank check bites', () => {
    const lookup = (id: string) => CATALOG.find((row) => row.id === id) ?? null;
    const [row] = readCpredFleet([
      {
        id: 'r',
        kind: 'vehicle',
        name: 'Supermotocykl',
        level: 1,
        compendiumId: 'vehicle.supermotocykl',
      },
    ]);
    const level = cpredFleetRowLevel(row!, lookup);
    expect(level).toBe(7);
    expect(cpredFleetProblem([{ ...row!, level }], 4)).toBe('LEVEL_ABOVE_RANK');
    const [upgrade] = readCpredFleet([
      {
        id: 'u',
        kind: 'upgrade',
        name: 'Opancerzenie',
        level: 1,
        upgradeId: 'armoredHull',
        vehicleId: 'v1',
      },
    ]);
    expect(cpredFleetRowLevel(upgrade!, lookup)).toBe(5);
    expect(upgrade).toMatchObject({ vehicleId: 'v1', upgradeId: 'armoredHull' });
  });

  it('a vehicle row does not keep an upgrade id and vice versa', () => {
    const rows = readCpredFleet([
      {
        id: 'a',
        kind: 'vehicle',
        name: 'Auto',
        level: 1,
        upgradeId: 'nitro',
        compendiumId: 'vehicle.x',
      },
      {
        id: 'b',
        kind: 'upgrade',
        name: 'Nitro',
        level: 1,
        compendiumId: 'vehicle.x',
        upgradeId: 'nitro',
      },
    ]);
    expect(rows[0]).not.toHaveProperty('upgradeId');
    expect(rows[1]).not.toHaveProperty('compendiumId');
  });
});

describe('pojazd w pościgu (65c)', () => {
  it('bez kierowcy auto powoli zwalnia: połowa na rundę, poniżej 4 stoi (05.11)', () => {
    expect(cpredCoastSpeed(40)).toBe(20);
    expect(cpredCoastSpeed(20)).toBe(10);
    expect(cpredCoastSpeed(10)).toBe(5);
    expect(cpredCoastSpeed(5)).toBe(0);
    expect(cpredCoastSpeed(0)).toBe(0);
  });

  it('Nieprzytomny, Martwy i Śmiertelnie Ranny nie prowadzą', () => {
    expect(cpredDriverIncapable(['mortally-wounded'])).toBe(true);
    expect(cpredDriverIncapable(['unconscious'])).toBe(true);
    expect(cpredDriverIncapable(['prone'])).toBe(false);
  });
});

describe('koła (zasada domowa 24.11)', () => {
  it('auto ma 4 koła, motocykl 2, łódź i żyrokopter żadnych', () => {
    expect(cpredVehicleWheels('car')).toBe(4);
    expect(cpredVehicleWheels('motorcycle')).toBe(2);
    expect(cpredVehicleWheels('boat')).toBe(0);
    expect(cpredVehicleWheels('gyro')).toBe(0);
  });

  it('zapis przycina przestrzelone koła do liczby kół, brak pola to 0', () => {
    expect(readCpredVehicle({ kind: 'car' }).wheelsShot).toBe(0);
    expect(readCpredVehicle({ kind: 'car', wheelsShot: 9 }).wheelsShot).toBe(4);
    expect(readCpredVehicle({ kind: 'motorcycle', wheelsShot: 3 }).wheelsShot).toBe(2);
    expect(readCpredVehicle({ kind: 'boat', wheelsShot: 1 }).wheelsShot).toBe(0);
  });

  it('każde koło zabiera 50 mil/h (10 Ruchu) z prędkości maksymalnej, najniżej 0', () => {
    expect(cpredVehicleTopSpeed({ move: 40, wheelsShot: 0 })).toBe(40);
    expect(cpredVehicleTopSpeed({ move: 40, wheelsShot: 1 })).toBe(30);
    expect(cpredVehicleTopSpeed({ move: 20, wheelsShot: 3 })).toBe(0);
  });

  it('trafienie: koło przestrzelone, prędkość −50 mil/h i nie ponad nową maksymalną', () => {
    const car = readCpredVehicle({ kind: 'car', move: 40 });
    expect(cpredVehicleWheelHit(car, 30)).toMatchObject({
      wheelsBefore: 0,
      wheelsAfter: 1,
      wheels: 4,
      speedBefore: 30,
      speedAfter: 20,
      topSpeed: 30,
    });
    // Pełny gaz: 40 − 10 = 30, sufit też 30.
    expect(cpredVehicleWheelHit(car, 40)?.speedAfter).toBe(30);
    // Wolno jadące auto staje, a nie cofa się.
    expect(cpredVehicleWheelHit(car, 5)?.speedAfter).toBe(0);
    const shredded = readCpredVehicle({ kind: 'car', move: 40, wheelsShot: 3 });
    expect(cpredVehicleWheelHit(shredded, 10)).toMatchObject({ speedAfter: 0, topSpeed: 0 });
    // Ostatnie koło przestrzelone — nie ma już w co celować.
    const flat = readCpredVehicle({ kind: 'car', move: 40, wheelsShot: 4 });
    expect(cpredVehicleWheelsLeft(flat)).toBe(0);
    expect(cpredVehicleWheelHit(flat, 0)).toBeNull();
  });

  it('Test kierowcy zdany (27.11): koło zabiera tylko 25 mil/h z maksimum, prędkość zostaje', () => {
    const car = readCpredVehicle({ kind: 'car', move: 20 });
    expect(cpredVehicleWheelHit(car, 20, true)).toMatchObject({
      wheelsAfter: 1,
      heldAfter: 1,
      held: true,
      speedBefore: 20,
      speedAfter: 15,
      topSpeed: 15,
    });
    expect(cpredVehicleWheelHit(car, 10, true)?.speedAfter).toBe(10);
    // Jedno utrzymane i jedno oblane: 20 − 5 − 10 = 5.
    const mixed = readCpredVehicle({ kind: 'car', move: 20, wheelsShot: 1, wheelsHeld: 1 });
    expect(cpredVehicleWheelHit(mixed, 15)).toMatchObject({
      heldAfter: 1,
      held: false,
      speedAfter: 5,
      topSpeed: 5,
    });
    expect(cpredVehicleTopSpeed({ move: 20, wheelsShot: 4, wheelsHeld: 4 })).toBe(0);
    expect(cpredVehicleTopSpeed({ move: 40, wheelsShot: 2, wheelsHeld: 1 })).toBe(25);
  });

  it('utrzymanych kół nie ma więcej niż przestrzelonych', () => {
    expect(readCpredVehicle({ kind: 'car', wheelsShot: 1, wheelsHeld: 3 }).wheelsHeld).toBe(1);
    expect(readCpredVehicle({ kind: 'car' }).wheelsHeld).toBe(0);
  });

  it('łata MG wymienia opony', () => {
    const car = readCpredVehicle({ kind: 'car', wheelsShot: 2, wheelsHeld: 1 });
    const patched = cpredVehiclePatch(car, { wheelsShot: 0 });
    expect(patched.ok && patched.stats.wheelsShot).toBe(0);
    expect(patched.ok && patched.stats.wheelsHeld).toBe(0);
  });
});

describe('walka pojazdów (etap 65d1, s. 191)', () => {
  const armored = readCpredVehicle({
    kind: 'car',
    hpMax: 50,
    seats: 4,
    move: 40,
    upgrades: [
      { id: 'u1', upgradeId: 'armoredHull', notes: '' },
      { id: 'u2', upgradeId: 'bulletproofGlass', notes: '' },
    ],
  });

  it('trafienie w kadłub: obrażenia minus OB kadłuba z PUK, nadwyżka przepada', () => {
    const hit = cpredVehicleHit(armored, { damage: 20 });
    expect(hit).toMatchObject({ armorSp: 13, through: 7, lost: 7, hpAfter: 43, wrecked: false });
    const plain = readCpredVehicle({ kind: 'car', hpMax: 50, seats: 4, move: 40, hp: 5 });
    expect(cpredVehicleHit(plain, { damage: 30 })).toMatchObject({
      armorSp: 0,
      lost: 5,
      hpAfter: 0,
      wrecked: true,
    });
  });

  it('słaby punkt mnoży ×2 to, co przeszło przez OB; broń biała bierze połowę OB', () => {
    expect(cpredVehicleHit(armored, { damage: 20, weakSpot: true }).lost).toBe(14);
    expect(cpredVehicleHit(armored, { damage: 20, halvesArmor: true })).toMatchObject({
      armorSp: 7,
      lost: 13,
    });
    expect(cpredVehicleHit(armored, { damage: 20, barrierSp: 5 }).lost).toBe(2);
  });

  it('szyby kuloodporne: każda burta osobno, pełne PW tam, gdzie nic nie oberwało', () => {
    const windows = cpredVehicleWindows({ ...armored, windows: { left: 4 } });
    expect(windows?.left).toEqual({ hp: 4, max: 15 });
    expect(windows?.front).toEqual({ hp: 15, max: 15 });
    expect(cpredVehicleWindows(readCpredVehicle({ kind: 'car' }))).toBeNull();
    expect(cpredVehicleWindowHit(15, 20)).toEqual({ hpBefore: 15, hpAfter: 0 });
    // Odczyt przycina do sufitu i gubi burty spoza listy.
    const read = readCpredVehicle({ ...armored, windows: { left: 99, roof: 1, rear: 3 } });
    expect(read.windows).toEqual({ rear: 3 });
  });

  it('auto bez PUK to wrak', () => {
    expect(cpredVehicleWrecked({ ...armored, hp: 0 })).toBe(true);
    expect(cpredVehicleWrecked(armored)).toBe(false);
  });

  it('Ulepszone zespolenie: motocykl, złącza interfejsu i REF 8+ (s. 165)', () => {
    const bike = readCpredVehicle({
      kind: 'motorcycle',
      seats: 2,
      upgrades: [{ id: 'l', upgradeId: 'interfaceLink', notes: '' }],
    });
    const plugs = ['Złącza interfejsu'];
    expect(cpredInterfaceLinkDodges(bike, { ref: 8, cyberware: plugs })).toBe(true);
    expect(cpredInterfaceLinkDodges(bike, { ref: 7, cyberware: plugs })).toBe(false);
    expect(cpredInterfaceLinkDodges(bike, { ref: 9, cyberware: [] })).toBe(false);
    expect(cpredInterfaceLinkDodges({ ...bike, upgrades: [] }, { ref: 9, cyberware: plugs })).toBe(
      false,
    );
  });
});

describe('grafika = model (MG 10.11)', () => {
  const aerozep = entry({
    id: 'vehicle.aerozep',
    vehicleKind: 'aircraft',
    hp: 100,
    seats: 2,
    move: 20,
  });
  const osa = entry({
    id: 'vehicle.osa',
    vehicleKind: 'motorcycle',
    hp: 35,
    seats: 2,
    move: 20,
    art: '/art/vehicles/osa.webp',
  });
  const upgrades = [
    { id: 'a', upgradeId: 'bulletproofGlass', notes: '' },
    { id: 'b', upgradeId: 'nitro', notes: '' },
    { id: 'c', upgradeId: 'reinforced', notes: '' },
  ] as const;

  it('Aerozep z ulepszeniami staje się motocyklem: liczby z modelu, niepasujące ulepszenia wypadają', () => {
    const before = readCpredVehicle({
      ...cpredVehicleFromCatalog(aerozep),
      upgrades,
      hp: 110,
    });
    expect(cpredVehicleDerived(before).hpMax).toBe(120);
    const { stats, dropped } = cpredVehicleToModel(before, osa);
    // Motocykl bez kosza nie ma gdzie trzymać szyb (MG 28.11).
    expect(dropped).toEqual(['reinforced', 'bulletproofGlass']);
    expect(stats).toMatchObject({
      kind: 'motorcycle',
      catalogId: 'vehicle.osa',
      hpMax: 35,
      seats: 2,
      move: 20,
      van: false,
    });
    expect(stats.upgrades.map((row) => row.upgradeId)).toEqual(['nitro']);
    // 10 PUK uszkodzeń zostaje po zmianie modelu.
    expect(stats.hp).toBe(25);
    expect(cpredVehicleLayout(stats)).toBe('bike-2');
  });

  it('wrak zostaje wrakiem, a ciężkie ulepszenie zostaje razem ze Wzmocnioną konstrukcją', () => {
    const wreck = readCpredVehicle({ ...cpredVehicleFromCatalog(osa), hp: 0 });
    expect(cpredVehicleToModel(wreck, aerozep).stats.hp).toBe(0);
    const van = readCpredVehicle({
      ...cpredVehicleFromCatalog(entry({ id: 'vehicle.van', seats: 6, van: true })),
      upgrades: [
        { id: 'r', upgradeId: 'rocketPod', notes: '' },
        { id: 'w', upgradeId: 'reinforced', notes: '' },
      ],
    });
    const car = cpredVehicleToModel(van, entry({ id: 'vehicle.car' }));
    expect(car.dropped).toEqual([]);
    expect(car.stats.upgrades.map((row) => row.id)).toEqual(['r', 'w']);
    expect(car.stats.van).toBe(false);
  });

  it('model po grafice: tylko wpis pojazdu z tym `art`', () => {
    const list = [aerozep, osa, { category: 'gear', art: '/art/vehicles/osa.webp' }];
    expect(cpredVehicleModelByArt(list, '/art/vehicles/osa.webp')?.id).toBe('vehicle.osa');
    expect(cpredVehicleModelByArt(list, '/art/vehicles/zadlo.webp')).toBeNull();
    expect(cpredVehicleModelByArt(list, null)).toBeNull();
  });

  it('skala miniatur: motocykl krótszy od auta, auto od furgonu, najdłuższy wypełnia ramkę', () => {
    expect(VEHICLE_ART.every((art) => art.lengthM > 1 && art.lengthM <= 10)).toBe(true);
    // Łódź kabinowa (10 m) nie zmniejsza aut — ramka mierzy się pojazdami drogowymi.
    expect(vehicleArtScale('/art/vehicles/perla.webp')).toBe(1);
    const osaScale = vehicleArtScale('/art/vehicles/osa.webp');
    const kombi = vehicleArtScale('/art/vehicles/wloczega.webp');
    const nomada = vehicleArtScale('/art/vehicles/nomada.webp');
    expect(osaScale).toBeLessThan(0.4);
    expect(kombi).toBeGreaterThan(osaScale);
    expect(nomada).toBe(1);
    // Grafika spoza galerii: długość z bryły.
    expect(vehicleArtLengthM('/uploads/c/x.png', 'bike-2')).toBeLessThan(
      vehicleArtLengthM('/uploads/c/x.png', 'van-6'),
    );
  });
});
