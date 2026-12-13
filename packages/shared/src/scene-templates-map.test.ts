import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readSceneTemplate } from './scene-templates.js';
import { createDefaultCharacterData } from './systems/cpred/character.js';
import { cpredCasingRow } from './systems/cpred/casing.js';
import type { CompendiumEntry } from './systems/cpred/compendium.js';
import {
  cpredTemplateChromeAndDeck,
  cpredTemplateChromeIds,
  cpredTemplateContainerSheet,
  cpredTemplateLockRule,
  cpredTemplateMerchantRows,
  cpredTemplateNetArchitecture,
  cpredTemplateNetProgramIds,
  cpredTemplateNpcFinish,
  cpredTemplateProblems,
  readCpredTemplateAnimals,
  readCpredTemplateAssortment,
  readCpredTemplateContainer,
  readCpredTemplateNets,
  readCpredTemplateNpcExtras,
  type CpredTemplatePlacedFigure,
} from './systems/cpred/scene-template.js';

/** Wzorzec zwykłej mapy z tym, co doszło w etapie 66b. */
const mapTemplate = () => ({
  schemaVersion: 1,
  name: 'Hala',
  scene: {
    kind: 'map',
    backgroundUrl: '/public/scenes/hala/map.webp',
    backgroundWidth: 1000,
    backgroundHeight: 600,
    gridSizePx: 50,
    dark: true,
    darkSightM: 2,
  },
  figures: [
    { key: 'kam', name: 'Kamera', x: 1.5, y: 1.5, glyph: 'camera', facing: 450, visionRange: 30 },
    { key: 'dron', name: 'Dron', x: 4.5, y: 2.5, glyph: 'drone', heat: 'cold' },
    { name: 'Strażnik', x: 6.5, y: 2.5 },
  ],
  walls: [
    {
      points: [
        [0, 0],
        [10, 0],
        [10, 6],
      ],
    },
    {
      kind: 'door',
      points: [
        [2, 6],
        [4, 6],
      ],
      playerToggle: true,
      locked: true,
    },
    {
      kind: 'barrier',
      points: [
        { x: 5, y: 1 },
        { x: 5, y: 4 },
      ],
      armor: 10,
    },
  ],
  covers: [{ name: 'Skrzynia', x: 3, y: 3, width: 1, height: 0.5, hp: 20 }],
  accessPoints: [{ name: 'Konsola', x: 8, y: 5, net: 'siec' }],
  system: {
    net: [
      {
        key: 'siec',
        name: 'Sieć hali',
        floors: [
          { kind: 'password', label: 'Hasło' },
          {
            kind: 'controlNode',
            label: 'Węzeł',
            devices: [{ figure: 'kam' }, { figure: 'dron', on: false }],
          },
          { kind: 'ice', programs: [['program.nie-ma', 'program.jest'], ['program.zaden']] },
          { kind: 'file', label: 'Plik', dv: 12 },
        ],
      },
    ],
  },
});

describe('wzorzec zwykłej mapy (etap 66b)', () => {
  it('czyta ciemność, ściany, osłony, gniazda i pola figur', () => {
    const template = readSceneTemplate(mapTemplate(), 'hala')!;
    expect(template).not.toBeNull();
    expect(template.scene).toMatchObject({
      kind: 'map',
      dark: true,
      darkSightM: 2,
      explore: true,
      partySight: false,
      visibility: 'dynamic',
      metersPerSquare: 2,
    });
    expect(template.figures[0]).toMatchObject({
      key: 'kam',
      glyph: 'camera',
      facing: 90,
      visionRange: 30,
    });
    // Ciepło dla termowizji (etap 75b): ręka autora albo samo.
    expect(template.figures[1]).toMatchObject({ heat: 'cold' });
    expect(template.figures[2]).toMatchObject({ key: null, glyph: null, facing: null, heat: null });
    expect(template.walls.map((wall) => wall.kind)).toEqual(['wall', 'door', 'barrier']);
    expect(template.walls[1]).toMatchObject({ playerToggle: true, locked: true, open: false });
    expect(template.walls[2]).toMatchObject({
      armor: 10,
      points: [
        { x: 5, y: 1 },
        { x: 5, y: 4 },
      ],
    });
    expect(template.covers[0]).toMatchObject({ name: 'Skrzynia', hp: 20, hidden: false });
    expect(template.accessPoints[0]).toMatchObject({ net: 'siec', hidden: true, notes: '' });
  });

  it('stara mapa bez nowych pól: jasno, bez ścian, pamięć mapy włączona', () => {
    const raw = { ...mapTemplate(), scene: { ...mapTemplate().scene, dark: undefined } };
    const { walls: _w, covers: _c, accessPoints: _a, system: _s, ...bare } = raw;
    const template = readSceneTemplate(bare, 'hala')!;
    expect(template.scene).toMatchObject({ dark: false, explore: true, darkSightM: 2 });
    expect(template.walls).toEqual([]);
    expect(template.system).toBeNull();
  });

  it('odmawia w całości zepsutych ścian, figur i gniazd', () => {
    type Raw = ReturnType<typeof mapTemplate>;
    const cases: [string, (raw: Raw) => unknown][] = [
      ['ściana z jednym punktem', (raw) => ({ ...raw, walls: [{ points: [[0, 0]] }] })],
      [
        'ściana stoi w miejscu',
        (raw) => ({
          ...raw,
          walls: [
            {
              points: [
                [1, 1],
                [1, 1],
              ],
            },
          ],
        }),
      ],
      [
        'nieznany rodzaj',
        (raw) => ({
          ...raw,
          walls: [
            {
              kind: 'lava',
              points: [
                [0, 0],
                [1, 0],
              ],
            },
          ],
        }),
      ],
      [
        'pancerz zwykłej ściany',
        (raw) => ({
          ...raw,
          walls: [
            {
              points: [
                [0, 0],
                [1, 0],
              ],
              armor: 5,
            },
          ],
        }),
      ],
      ['zła ikona', (raw) => ({ ...raw, figures: [{ name: 'X', x: 1, y: 1, glyph: 'ufo' }] })],
      [
        'powtórzony klucz figury',
        (raw) => ({ ...raw, figures: [raw.figures[0], { ...raw.figures[1], key: 'kam' }] }),
      ],
      [
        'osłona bez PW',
        (raw) => ({ ...raw, covers: [{ name: 'X', x: 0, y: 0, width: 1, height: 1 }] }),
      ],
      [
        'gniazdo z kluczem spoza wzoru',
        (raw) => ({ ...raw, accessPoints: [{ name: 'X', x: 0, y: 0, net: 'Zła Sieć' }] }),
      ],
      ['ciemność nie-boolean', (raw) => ({ ...raw, scene: { ...raw.scene, dark: 'tak' } })],
      [
        'ściany na pościgu',
        (raw) => ({
          ...raw,
          scene: { ...raw.scene, kind: 'chase', chase: { direction: 'left', tempo: 40 } },
        }),
      ],
    ];
    for (const [label, broken] of cases) {
      expect(readSceneTemplate(broken(mapTemplate()), 'hala'), label).toBeNull();
    }
  });
});

describe('część CP RED wzorca mapy (etap 66b)', () => {
  it('karta NPC-a: wiersz plecaka i Wartość bojowa obok wydrukowanych PW', () => {
    const extras = readCpredTemplateNpcExtras({
      gear: [{ name: 'Drzazga', notes: 'Cel', qty: 0 }, { name: '  ' }],
      statBlock: { combatValue: 12 },
    });
    expect(extras.gear).toEqual([{ name: 'Drzazga', notes: 'Cel', qty: 1 }]);
    const base = {
      ...createDefaultCharacterData(),
      statBlock: { combatValue: null, weaponSkill: null, noBulletDodge: false, hpMax: 20 },
    };
    let n = 0;
    const sheet = cpredTemplateNpcFinish(base, extras, () => `row-${++n}`);
    expect(sheet.gear.at(-1)).toEqual({ id: 'row-1', name: 'Drzazga', notes: 'Cel', qty: 1 });
    expect(sheet.statBlock).toMatchObject({ combatValue: 12, hpMax: 20 });

    // Etap 86: rzecz z katalogu i założona od początku — gogle, które patrzą.
    const worn = readCpredTemplateNpcExtras({
      gear: [{ name: 'Gogle', compendiumId: 'gear.gogle-noktowizyjne', worn: true }],
    });
    expect(cpredTemplateNpcFinish(base, worn, () => 'g').gear.at(-1)).toMatchObject({
      compendiumId: 'gear.gogle-noktowizyjne',
      connected: true,
    });

    const untouched = cpredTemplateNpcFinish(base, readCpredTemplateNpcExtras({}), () => 'x');
    expect(untouched.statBlock).toBe(base.statBlock);
    expect(untouched.gear).toEqual(base.gear);
  });

  it('obudowa maszyny (26.11): wiersz pancerza na początku, a w problemach skala i ludzki pancerz obok', () => {
    const extras = readCpredTemplateNpcExtras({ casing: 11 });
    expect(extras.casing).toBe(11);
    expect(readCpredTemplateNpcExtras({ casing: 'gruba' }).casing).toBe(0);
    const base = { ...createDefaultCharacterData(), armor: [] };
    const sheet = cpredTemplateNpcFinish(base, extras, () => 'x');
    expect(sheet.armor).toEqual([cpredCasingRow(11)]);
    expect(cpredTemplateNpcFinish(base, readCpredTemplateNpcExtras({}), () => 'x').armor).toEqual(
      [],
    );

    const withTurret = (system: Record<string, unknown>) => {
      const raw = mapTemplate();
      raw.figures = [
        ...raw.figures,
        { key: 'wiez', name: 'Wieżyczka', x: 3.5, y: 3.5, glyph: 'turret', system } as never,
      ];
      return cpredTemplateProblems(readSceneTemplate(raw, 'hala')!);
    };
    expect(withTurret({ casing: 11 })).toEqual([]);
    expect(withTurret({ casing: 0 })).toEqual(['figura wiez: OB obudowy poza skalą 1–30']);
    expect(withTurret({ casing: 11, armorBody: ['armor.kurtka-warsztatowa'] })).toEqual([
      'figura wiez: obudowa razem z pancerzem na głowie albo korpusie',
    ]);
  });

  it('Architektura: urządzenia z ikony figury, uśpione wyłączone, PT poziomu i alternatywy LOD-u', () => {
    const template = readSceneTemplate(mapTemplate(), 'hala')!;
    const [net] = readCpredTemplateNets(template.system);
    expect(cpredTemplateNetProgramIds([net!])).toEqual([
      'program.nie-ma',
      'program.jest',
      'program.zaden',
    ]);
    const placed: Record<string, CpredTemplatePlacedFigure> = {
      kam: { tokenId: 't-kam', name: 'Kamera', glyph: 'camera' },
      dron: { tokenId: 't-dron', name: 'Dron', glyph: 'drone' },
    };
    const built = cpredTemplateNetArchitecture(net!, {
      figure: (key) => placed[key],
      defaultDv: 8,
      knownProgram: (id) => id === 'program.jest',
    });
    const floors = built.architecture.branches[0]!.floors;
    expect(floors.map((floor) => floor.kind)).toEqual(['password', 'controlNode', 'ice', 'file']);
    expect(floors[0]!.dv).toBe(8);
    expect(floors[3]!.dv).toBe(12);
    expect(floors[1]!.devices).toEqual([
      { id: 'tpl-kam', name: 'Kamera', deviceKind: 'camera', tokenId: 't-kam' },
      { id: 'tpl-dron', name: 'Dron', deviceKind: 'drone', tokenId: 't-dron' },
    ]);
    expect(floors[2]!.programIds).toEqual(['program.jest']);
    expect(built.devices).toEqual([{ deviceId: 'tpl-dron', on: false }]);
    expect(built.missing).toEqual(['program.zaden']);
    expect(built.architecture.difficulty).toBe('standard');
  });

  it('urządzenie bez figury wypada do missing', () => {
    const template = readSceneTemplate(mapTemplate(), 'hala')!;
    const [net] = readCpredTemplateNets(template.system);
    const built = cpredTemplateNetArchitecture(net!, {
      figure: () => undefined,
      defaultDv: 8,
      knownProgram: () => true,
    });
    expect(built.missing).toEqual(['figure:kam', 'figure:dron']);
    expect(built.architecture.branches[0]!.floors[1]!.devices).toBeUndefined();
  });

  it('cpredTemplateProblems łapie złe klucze, figury bez ikony i urządzenia poza węzłem', () => {
    expect(cpredTemplateProblems(readSceneTemplate(mapTemplate(), 'hala')!)).toEqual([]);
    const raw = mapTemplate();
    raw.accessPoints = [{ name: 'Konsola', x: 8, y: 5, net: 'inna' }];
    raw.system.net[0]!.floors.push({
      kind: 'file',
      label: 'Plik z urządzeniem',
      devices: [{ figure: 'nie-ma' }],
    } as never);
    (raw.system.net[0]!.floors[1]!.devices as { figure: string }[]).push({ figure: 'kam' });
    const problems = cpredTemplateProblems(readSceneTemplate(raw, 'hala')!);
    expect(problems).toEqual(
      expect.arrayContaining([
        'figura kam podpięta dwa razy',
        'net siec: urządzenia poza węzłem kontrolnym (Plik z urządzeniem)',
        'net siec: brak figury nie-ma',
        'gniazdo Konsola: brak Architektury inna',
      ]),
    );
  });
});

describe('format wzorca: sklep na karcie figury (24.11, „Hacienda Malcolma”)', () => {
  const withShop = (figure: Record<string, unknown>) => {
    const raw = mapTemplate();
    raw.figures = [...raw.figures, figure as never];
    return raw;
  };
  const shop = {
    name: 'Handlarka',
    x: 8.5,
    y: 2.5,
    merchant: { sign: 'Apteka', open: true, access: 'reach', priceMul: 120 },
    system: { assortment: { base: 0, categories: { chems: 4 } } },
  };

  it('figura niesie ustawienia sklepu, a moduł CP RED — asortyment z kompendium', () => {
    const template = readSceneTemplate(withShop(shop), 'hala')!;
    const figure = template.figures.find((row) => row.name === 'Handlarka')!;
    expect(figure.merchant).toEqual({ sign: 'Apteka', open: true, access: 'reach', priceMul: 120 });
    expect(readCpredTemplateAssortment(figure.system)).toEqual({
      base: 0,
      categories: { chems: 4 },
    });
    expect(template.figures.find((row) => row.name === 'Strażnik')!.merchant).toBeNull();
    expect(cpredTemplateProblems(template)).toEqual([]);
  });

  it('zły sklep albo sklep na figurze urządzenia odrzuca cały wzorzec', () => {
    expect(readSceneTemplate(withShop({ ...shop, merchant: { priceMul: 0 } }), 'hala')).toBeNull();
    expect(readSceneTemplate(withShop({ ...shop, merchant: 'tak' }), 'hala')).toBeNull();
    expect(readSceneTemplate(withShop({ ...shop, glyph: 'turret' }), 'hala')).toBeNull();
  });

  it('krzywy asortyment i asortyment bez sklepu to problemy wzorca z repo', () => {
    const bad = readSceneTemplate(
      withShop({ ...shop, system: { assortment: { base: 9 } } }),
      'hala',
    )!;
    expect(readCpredTemplateAssortment(bad.figures.at(-1)!.system)).toBeNull();
    expect(cpredTemplateProblems(bad)).toEqual(['figura Handlarka: zły asortyment']);
    const lonely = readSceneTemplate(withShop({ ...shop, merchant: undefined }), 'hala')!;
    expect(cpredTemplateProblems(lonely)).toEqual(['figura Handlarka: asortyment bez sklepu']);
  });

  it('zwierzęta na ladzie (etap 87): portret i charakter obowiązkowe, portret niepowtarzalny', () => {
    const withAnimals = (animals: unknown, merchant: unknown = shop.merchant) =>
      readSceneTemplate(withShop({ ...shop, merchant, system: { animals } }), 'hala')!;
    const dog = { portrait: '57.webp', temperament: 'alert' };
    const good = withAnimals([dog]);
    expect(readCpredTemplateAnimals(good.figures.at(-1)!.system)).toEqual([
      { entryId: 'animal.pies-bojowy', temperament: 'alert', portrait: '57.webp' },
    ]);
    expect(cpredTemplateProblems(good)).toEqual([]);
    expect(cpredTemplateProblems(withAnimals([{ temperament: 'alert' }]))).toEqual([
      'figura Handlarka: nieczytelne zwierzę na sprzedaż',
    ]);
    expect(cpredTemplateProblems(withAnimals([dog, dog]))).toEqual([
      'figura Handlarka: dwa zwierzęta z tym samym portretem',
    ]);
    expect(cpredTemplateProblems(withAnimals([dog], undefined))).toEqual([]);
    expect(cpredTemplateProblems(withAnimals([dog], null))).toEqual([
      'figura Handlarka: zwierzęta bez sklepu',
    ]);
  });
});

describe('format wzorca: własne rzeczy handlarza poza półką (25.11, „Sklep Piotrówny”)', () => {
  it('flaga ukrywa każdy wiersz broni, pancerza i plecaka; bez niej nakładki nie ma', () => {
    const sheet = {
      ...createDefaultCharacterData(),
      weapons: [{ id: 'w1' }, { id: 'w2' }],
      armor: [{ id: 'a1' }],
      gear: [{ id: 'g1' }],
    } as never;
    expect(cpredTemplateMerchantRows({ ownGearHidden: true }, sheet)).toEqual({
      'weapons:w1': { hidden: true },
      'weapons:w2': { hidden: true },
      'armor:a1': { hidden: true },
      'gear:g1': { hidden: true },
    });
    expect(cpredTemplateMerchantRows({}, sheet)).toEqual({});
    expect(cpredTemplateMerchantRows({ ownGearHidden: 'tak' }, sheet)).toEqual({});
  });

  it('krzywa flaga albo flaga bez sklepu to problemy wzorca z repo', () => {
    const raw = mapTemplate();
    raw.figures = [
      ...raw.figures,
      { name: 'Bez sklepu', x: 8.5, y: 2.5, system: { ownGearHidden: true } } as never,
      {
        name: 'Krzywa',
        x: 9.5,
        y: 2.5,
        merchant: { open: true },
        system: { ownGearHidden: 'tak' },
      } as never,
    ];
    expect(cpredTemplateProblems(readSceneTemplate(raw, 'hala')!)).toEqual([
      'figura Bez sklepu: ownGearHidden bez sklepu',
      'figura Krzywa: zła flaga ownGearHidden',
    ]);
  });
});

describe('format wzorca: przydział Twórcy Technika (25.11, „Sklep Piotrówny”)', () => {
  const withTech = (system: Record<string, unknown>) => {
    const raw = mapTemplate();
    raw.figures = [...raw.figures, { name: 'Technik', x: 8.5, y: 2.5, system } as never];
    return readSceneTemplate(raw, 'hala')!;
  };

  it('punkty Specjalizacji trafiają na kartę, brak pola zostawia przydział z okna', () => {
    const extras = readCpredTemplateNpcExtras({
      fabrication: { upgrade: 10, repair: 6, nonsense: 3, invent: -1 },
    });
    expect(extras.fabrication).toEqual({ upgrade: 10, repair: 6 });
    const base = createDefaultCharacterData();
    const sheet = cpredTemplateNpcFinish(base, extras, () => 'x');
    expect(sheet.fabrication).toEqual({ upgrade: 10, repair: 6 });
    const untouched = cpredTemplateNpcFinish(base, readCpredTemplateNpcExtras({}), () => 'x');
    expect(untouched.fabrication).toBe(base.fabrication);
  });

  it('przydział ponad Rangę, bez Rangi albo krzywy to problemy wzorca z repo', () => {
    const ok = withTech({ roleId: 'tech', roleRank: 10, fabrication: { upgrade: 10, repair: 10 } });
    expect(cpredTemplateProblems(ok)).toEqual([]);
    const tooMuch = withTech({ roleId: 'tech', roleRank: 4, fabrication: { upgrade: 5 } });
    expect(cpredTemplateProblems(tooMuch)).toEqual([
      'figura Technik: przydział Twórcy nie mieści się w Randze',
    ]);
    const purse = withTech({
      roleId: 'tech',
      roleRank: 2,
      fabrication: { upgrade: 2, repair: 2, invent: 1 },
    });
    expect(cpredTemplateProblems(purse)).toHaveLength(1);
    const noRank = withTech({ fabrication: { upgrade: 1 } });
    expect(cpredTemplateProblems(noRank)).toHaveLength(1);
    const crooked = withTech({ roleId: 'tech', roleRank: 10, fabrication: { upgrade: 1.5 } });
    expect(cpredTemplateProblems(crooked)).toEqual(['figura Technik: zły przydział Twórcy']);
  });
});

describe('format wzorca: Medycyna, PW i Rany na starcie (28.11, „Klinika weterynaryjna”)', () => {
  const withFigure = (system: Record<string, unknown>) => {
    const raw = mapTemplate();
    raw.figures = [...raw.figures, { name: 'Lekarka', x: 8.5, y: 2.5, system } as never];
    return readSceneTemplate(raw, 'hala')!;
  };

  it('przydział Medycyny trafia na kartę ze środkami Farmaceutyków w kolejności tabeli', () => {
    const extras = readCpredTemplateNpcExtras({
      medicine: { surgery: 4, pharma: 2, cryo: 2, nonsense: 1 },
    });
    expect(extras.medicine).toEqual({ surgery: 4, pharma: 2, cryo: 2 });
    const base = createDefaultCharacterData();
    const sheet = cpredTemplateNpcFinish(base, extras, () => 'x');
    expect(sheet.medicine).toEqual({ surgery: 4, pharma: 2, cryo: 2 });
    expect(sheet.pharmaPicks).toEqual(['pharma.antybiotyk', 'pharma.dynadetoks']);
    const untouched = cpredTemplateNpcFinish(base, readCpredTemplateNpcExtras({}), () => 'x');
    expect(untouched.medicine).toBe(base.medicine);
    expect(untouched.pharmaPicks).toBe(base.pharmaPicks);
  });

  it('PW na starcie przycina się do maksimum karty, rany dokleja serwer jako wiersze', () => {
    const base = createDefaultCharacterData();
    const max = base.hpCurrent;
    const wounded = cpredTemplateNpcFinish(
      base,
      readCpredTemplateNpcExtras({ hpCurrent: 6 }),
      () => 'x',
      [{ id: 'injury.x', name: 'Rana', effect: 'Boli.', assigned: true }],
    );
    expect(wounded.hpCurrent).toBe(6);
    expect(wounded.criticalInjuries).toEqual([
      { id: 'injury.x', name: 'Rana', effect: 'Boli.', assigned: true },
    ]);
    const over = cpredTemplateNpcFinish(
      base,
      readCpredTemplateNpcExtras({ hpCurrent: max + 50 }),
      () => 'x',
    );
    expect(over.hpCurrent).toBe(max);
    expect(readCpredTemplateNpcExtras({ hpCurrent: -1 }).hpCurrent).toBeNull();
    expect(
      readCpredTemplateNpcExtras({ injuries: ['injury.a', ['injury.b', 'injury.c'], []] }).injuries,
    ).toEqual([['injury.a'], ['injury.b', 'injury.c']]);
  });

  it('Medycyna poza Medykiem albo ponad Rangę, złe PW i nieczytelne rany to problemy wzorca', () => {
    const ok = withFigure({
      roleId: 'medtech',
      roleRank: 8,
      medicine: { surgery: 4, pharma: 1, cryo: 3 },
    });
    expect(cpredTemplateProblems(ok)).toEqual([]);
    expect(
      cpredTemplateProblems(
        withFigure({ roleId: 'medtech', roleRank: 4, medicine: { surgery: 5 } }),
      ),
    ).toEqual(['figura Lekarka: przydział Medycyny nie mieści się w Randze']);
    expect(
      cpredTemplateProblems(withFigure({ roleId: 'tech', roleRank: 8, medicine: { surgery: 1 } })),
    ).toContain('figura Lekarka: przydział Medycyny poza Medykiem');
    expect(
      cpredTemplateProblems(
        withFigure({ roleId: 'medtech', roleRank: 8, medicine: { cryo: 0.5 } }),
      ),
    ).toEqual(['figura Lekarka: zły przydział Medycyny']);
    expect(cpredTemplateProblems(withFigure({ hpMax: 30, hpCurrent: 31 }))).toEqual([
      'figura Lekarka: PW na starcie poza 0–PW maks.',
    ]);
    expect(cpredTemplateProblems(withFigure({ hpMax: 30, hpCurrent: 0 }))).toEqual([]);
    expect(cpredTemplateProblems(withFigure({ injuries: ['injury.a', 7] }))).toEqual([
      'figura Lekarka: nieczytelne Rany Krytyczne',
    ]);
    expect(cpredTemplateProblems(withFigure({ medicalService: 'tak' }))).toEqual([
      'figura Lekarka: medicalService to nie tak / nie',
    ]);
  });

  it('płatne leczenie (66h2) trafia na kartę tylko jako `true`', () => {
    const base = createDefaultCharacterData();
    const open = cpredTemplateNpcFinish(
      base,
      readCpredTemplateNpcExtras({ medicalService: true }),
      () => 'x',
    );
    expect(open.medicalService).toBe(true);
    const none = cpredTemplateNpcFinish(base, readCpredTemplateNpcExtras({}), () => 'x');
    expect(none.medicalService).toBeUndefined();
  });
});

describe('format wzorca: chrom i cyberdek NPC-a (09.12, „Kryjówka Maelstromu”)', () => {
  const entries: CompendiumEntry[] = [
    {
      id: 'cyberware.sprzeg',
      name: 'Sprzęg neuralny',
      category: 'cyberware',
      cost: 500,
      type: 'neuralware',
      install: 'clinic',
      foundation: true,
      slots: 5,
      humanityLoss: '2k6',
      humanityLossFixed: 7,
    },
    {
      id: 'cyberware.zlacza',
      name: 'Złącza interfejsu',
      category: 'cyberware',
      cost: 500,
      type: 'neuralware',
      install: 'clinic',
      humanityLoss: '2k6',
      humanityLossFixed: 7,
    },
    {
      id: 'cyberware.reka',
      name: 'Cyberręka',
      category: 'cyberware',
      cost: 500,
      type: 'cyberlimb',
      install: 'hospital',
      foundation: true,
      slots: 4,
      limb: 'arm',
      humanityLoss: '2k6',
      humanityLossFixed: 7,
    },
    {
      id: 'cyberware.tatuaz',
      name: 'Tatuaż świetlny',
      category: 'cyberware',
      cost: 100,
      type: 'fashionware',
      install: 'gallery',
    },
    { id: 'gear.dek', name: 'Dek', category: 'gear', cost: 500, deckSlots: 3 },
    {
      id: 'program.miecz',
      name: 'Miecz',
      category: 'program',
      cost: 50,
      programClass: 'attacker',
      target: 'antiProgram',
      atk: 1,
      def: 0,
      rez: 0,
    },
    {
      id: 'program.kruk',
      name: 'Kruk',
      category: 'program',
      cost: 50,
      programClass: 'attacker',
      blackIce: true,
      atk: 6,
      def: 2,
      rez: 15,
      per: 6,
      speed: 4,
    },
  ];
  const lookup = (id: string) => entries.find((entry) => entry.id === id);
  const counter = () => {
    let n = 0;
    return () => `r${(n += 1)}`;
  };

  it('wszczepy jak po montażu, ze stałą utratą Człowieczeństwa i pudełkiem sylwetki', () => {
    const extras = readCpredTemplateNpcExtras({
      cyberware: [
        'cyberware.sprzeg',
        ['cyberware.nieznany', 'cyberware.zlacza'],
        { ids: ['cyberware.reka'], bodySlot: 'armLeft' },
        { ids: ['cyberware.tatuaz'], bodySlot: 'eyeLeft' },
        'cyberware.brak',
        [],
      ],
    });
    expect(extras.cyberware).toHaveLength(5);
    const base = createDefaultCharacterData();
    const { sheet, missing } = cpredTemplateChromeAndDeck(base, extras, lookup, counter());
    expect(missing).toEqual(['cyberware.brak']);
    expect(
      sheet.cyberware.map((row) => [row.name, row.bodySlot ?? null, row.humanityLoss]),
    ).toEqual([
      ['Sprzęg neuralny', null, 7],
      ['Złącza interfejsu', null, 7],
      ['Cyberręka', 'armLeft', 7],
      // Tatuaż nie ma pudełka — oko wypada, wiersz zostaje.
      ['Tatuaż świetlny', null, 0],
    ]);
    expect(sheet.cyberware[0]).toMatchObject({
      compendiumId: 'cyberware.sprzeg',
      install: 'clinic',
      foundation: true,
      slots: 5,
      humanityMaxPenalty: 2,
    });
    // EMP 5 → 50; −21 stałej utraty, sufit 50 − 3 × 2 = 44.
    expect(base.humanityCurrent).toBe(50);
    expect(sheet.humanityCurrent).toBe(29);
    const bare = cpredTemplateChromeAndDeck(
      base,
      readCpredTemplateNpcExtras({}),
      lookup,
      counter(),
    );
    expect(bare).toEqual({ sheet: base, missing: [] });
  });

  it('cyberdek podpięty z Programami w gniazdach; co się nie mieści, zostaje w Wyposażeniu', () => {
    const extras = readCpredTemplateNpcExtras({
      cyberdeck: {
        deck: ['gear.nieznany', 'gear.dek'],
        programs: ['program.miecz', ['program.zly', 'program.kruk'], 'program.miecz', 'program.x'],
      },
    });
    const { sheet, missing } = cpredTemplateChromeAndDeck(
      createDefaultCharacterData(),
      extras,
      lookup,
      counter(),
    );
    expect(missing).toEqual(['program.x']);
    expect(sheet.cyberdeck).toMatchObject({ compendiumId: 'gear.dek', name: 'Dek', slots: 3 });
    expect(sheet.cyberdeck!.installed.map((slot) => [slot.name, slot.kind])).toEqual([
      ['Miecz', 'program'],
      ['Kruk', 'program'],
    ]);
    // Dek zszedł z Wyposażenia do gniazda; Kruk (Czarny LOD) zajął dwa, więc
    // drugi Miecz nie zmieścił się w trzech gniazdach i został w plecaku.
    expect(sheet.gear.map((row) => row.name)).toEqual(['Miecz']);
    const noDeck = cpredTemplateChromeAndDeck(
      createDefaultCharacterData(),
      readCpredTemplateNpcExtras({ cyberdeck: { deck: 'gear.brak', programs: ['program.miecz'] } }),
      lookup,
      counter(),
    );
    expect(noDeck.missing).toEqual(['gear.brak']);
    expect(noDeck.sheet.cyberdeck).toBeNull();
    expect(noDeck.sheet.gear.map((row) => row.name)).toEqual(['Miecz']);
    expect(
      cpredTemplateChromeIds(
        readCpredTemplateNpcExtras({
          cyberware: [['a', 'b']],
          cyberdeck: { deck: 'd', programs: [['p', 'q']] },
        }),
      ),
    ).toEqual(['a', 'b', 'd', 'p', 'q']);
  });

  it('Zmysł Walki Solo trafia na kartę; poza Solo, ponad Rangę albo w pół progu to problem', () => {
    const extras = readCpredTemplateNpcExtras({
      combatAwareness: { preciseAttack: 3, fastReflexes: 2, threatSense: 1, nonsense: 4 },
    });
    expect(extras.combatAwareness).toEqual({ preciseAttack: 3, fastReflexes: 2, threatSense: 1 });
    const base = createDefaultCharacterData();
    expect(cpredTemplateNpcFinish(base, extras, () => 'x').combatAwareness).toEqual({
      preciseAttack: 3,
      fastReflexes: 2,
      threatSense: 1,
    });
    const withFigure = (system: Record<string, unknown>) => {
      const raw = mapTemplate();
      raw.figures = [...raw.figures, { name: 'Szefowa', x: 8.5, y: 2.5, system } as never];
      return readSceneTemplate(raw, 'hala')!;
    };
    const solo = { roleId: 'solo', roleRank: 6 };
    expect(
      cpredTemplateProblems(withFigure({ ...solo, combatAwareness: { preciseAttack: 6 } })),
    ).toEqual([]);
    for (const bad of [
      { ...solo, combatAwareness: { preciseAttack: 4 } },
      { ...solo, combatAwareness: { fastReflexes: 7 } },
      { roleId: 'tech', roleRank: 6, combatAwareness: { fastReflexes: 1 } },
    ]) {
      expect(cpredTemplateProblems(withFigure(bad))).toEqual([
        'figura Szefowa: przydział Zmysłu Walki poza Solo albo ponad Rangę',
      ]);
    }
    expect(
      cpredTemplateProblems(withFigure({ ...solo, combatAwareness: { fastReflexes: 0.5 } })),
    ).toEqual(['figura Szefowa: zły przydział Zmysłu Walki']);
  });

  it('nieczytelny chrom albo dek to problemy wzorca z repo', () => {
    const withFigure = (system: Record<string, unknown>) => {
      const raw = mapTemplate();
      raw.figures = [...raw.figures, { name: 'Ganger', x: 8.5, y: 2.5, system } as never];
      return readSceneTemplate(raw, 'hala')!;
    };
    expect(
      cpredTemplateProblems(
        withFigure({
          cyberware: ['cyberware.sprzeg', { ids: ['cyberware.reka'], bodySlot: 'armRight' }],
          cyberdeck: { deck: 'gear.dek', programs: ['program.miecz'] },
        }),
      ),
    ).toEqual([]);
    expect(cpredTemplateProblems(withFigure({ cyberware: ['cyberware.sprzeg', 7] }))).toEqual([
      'figura Ganger: nieczytelny chrom',
    ]);
    expect(
      cpredTemplateProblems(
        withFigure({ cyberware: [{ ids: 'cyberware.reka', bodySlot: 'ogon' }] }),
      ),
    ).toEqual(['figura Ganger: nieczytelny chrom']);
    expect(
      cpredTemplateProblems(withFigure({ cyberdeck: { programs: ['program.miecz'] } })),
    ).toEqual(['figura Ganger: nieczytelny cyberdek']);
    expect(
      cpredTemplateProblems(withFigure({ cyberdeck: { deck: 'gear.dek', programs: ['p', 3] } })),
    ).toEqual(['figura Ganger: nieczytelny cyberdek']);
  });
});

describe('wzorce map w data/public/scenes (etap 66b)', () => {
  const root = resolve(import.meta.dirname, '../../../data/public/scenes');
  const ids = readdirSync(root, { withFileTypes: true })
    .filter((dirent) => dirent.isDirectory())
    .map((dirent) => dirent.name);

  it('część CP RED każdego wzorca trzyma się kupy, a Architektury przechodzą walidację', () => {
    expect(ids).toContain('fabryka-dronow');
    for (const id of ids) {
      const raw: unknown = JSON.parse(readFileSync(join(root, id, 'scene.json'), 'utf8'));
      const template = readSceneTemplate(raw, id)!;
      expect(cpredTemplateProblems(template), id).toEqual([]);
      const byKey = new Map(template.figures.map((figure) => [figure.key, figure]));
      const zones = new Map(template.zones.map((zone) => [zone.key, zone]));
      const walls = new Map(template.walls.map((wall, index) => [wall.key, index]));
      for (const net of readCpredTemplateNets(template.system)) {
        const built = cpredTemplateNetArchitecture(net, {
          figure: (key) => {
            const figure = byKey.get(key);
            return figure
              ? { tokenId: `t-${key}`, name: figure.name, glyph: figure.glyph }
              : undefined;
          },
          zone: (key) => (zones.has(key) ? { name: zones.get(key)!.name ?? key } : undefined),
          wall: (key) => (walls.has(key) ? { wallId: walls.get(key)! + 1 } : undefined),
          defaultDv: 8,
          knownProgram: () => true,
        });
        expect(built.missing, `${id}/${net.key}`).toEqual([]);
      }
    }
  });

  it('fabryka dronów: ciemno, każdy widzi sam, uśpione lądowiska i drzazga w prototypie', () => {
    const raw: unknown = JSON.parse(
      readFileSync(join(root, 'fabryka-dronow', 'scene.json'), 'utf8'),
    );
    const template = readSceneTemplate(raw, 'fabryka-dronow')!;
    expect(template.scene).toMatchObject({ dark: true, partySight: false, visibility: 'dynamic' });
    const [net] = readCpredTemplateNets(template.system);
    const off = net!.floors.flatMap((floor) => floor.devices.filter((device) => !device.on));
    expect(off).toHaveLength(11);
    const prototype = template.figures.find((figure) => figure.key === 'prototyp')!;
    expect(readCpredTemplateNpcExtras(prototype.system).gear[0]!.name).toMatch(/Drzazga/);
    expect(template.accessPoints.every((point) => point.net === 'fabryka')).toBe(true);
    // 70f: Sowa strzela sama ze swojego lądowiska (obszar straży), a węzły
    // noszą nazwy rodzajów jak w Sieci ze sceny.
    expect(template.zones).toEqual([
      expect.objectContaining({ key: 'ladowisko-sowy', figure: 'prototyp', hidden: false }),
    ]);
    expect(
      net!.floors.filter((floor) => floor.kind === 'controlNode').map((floor) => floor.label),
    ).toEqual([
      'Monitoring',
      'Obrona: patrol',
      'Obrona: lądowiska północ',
      'Obrona: lądowiska boczne',
    ]);
  });

  it('po zamknięciu: 47 odcinków (46 ze sceny MG + drzwi z kuchni na salę), zamki, ukryte kamery, strefa i szafka w Sieci', () => {
    const raw: unknown = JSON.parse(
      readFileSync(join(root, 'po-zamknieciu', 'scene.json'), 'utf8'),
    );
    const template = readSceneTemplate(raw, 'po-zamknieciu')!;
    expect(template).not.toBeNull();
    expect(template.scene).toMatchObject({ dark: true, darkSightM: 4, playerMove: 'explore' });
    expect(template.walls).toHaveLength(47);
    const count = (kind: string) => template.walls.filter((wall) => wall.kind === kind).length;
    expect([count('wall'), count('door'), count('window'), count('gate')]).toEqual([32, 12, 1, 2]);
    const locked = template.walls.filter((wall) => wall.locked);
    expect(locked.map((wall) => cpredTemplateLockRule(wall.lockRule).dv).sort()).toEqual([
      13, 13, 15, 17,
    ]);
    expect(template.walls.find((wall) => wall.key === 'drzwi-gabinetu')).toMatchObject({
      kind: 'door',
      locked: true,
    });
    const cameras = template.figures.filter((figure) => figure.glyph === 'camera');
    expect(cameras).toHaveLength(5);
    expect(cameras.every((figure) => figure.hidden && figure.disposition === 'neutral')).toBe(true);
    // 28.11: nocne oświetlenie sali, przedsionka, kuchni i korytarza (zlecenie MG).
    expect(template.lights).toHaveLength(11);
    expect(template.zones).toEqual([
      expect.objectContaining({ key: 'podloga', hidden: true, armed: true, x: 22, y: 10 }),
      // 70f: obszar straży wieżyczki to cały gabinet.
      expect.objectContaining({ key: 'straz-wiezyczki', figure: 'wiezyczka', x: 21, y: 6 }),
    ]);
    expect(template.walls.find((wall) => wall.key === 'drzwi-gabinetu')!.netControlled).toBe(true);
    const szafka = readCpredTemplateContainer(template.containers[0]!.system);
    expect(szafka).toMatchObject({ lock: 'locked', dv: 13, keyHolder: 'maly', eddies: 200 });
    // 70f: węzły wg rodzaju, jak w Sieci ze sceny — wieżyczka osobno od zamka i podłogi.
    const [net] = readCpredTemplateNets(template.system);
    expect(net!.floors.map((floor) => [floor.kind, floor.label])).toEqual([
      ['password', 'Hasło: konto kierownika sali'],
      ['controlNode', 'Monitoring'],
      ['controlNode', 'Obrona'],
      ['controlNode', 'Instalacje'],
      ['file', 'Plik: zeszyt Kucharza'],
    ]);
    const wired = (at: number) =>
      net!.floors[at]!.devices.map((device) => device.zone ?? device.wall ?? device.figure);
    expect(wired(2)).toEqual(['wiezyczka']);
    expect(wired(3)).toEqual(['podloga', 'drzwi-gabinetu']);
  });

  it('hacienda Malcolma: 46 odcinków ze sceny MG, sklep Jannet, obrona za LOD-em na PT 12, haki tylko z komputera', () => {
    const raw: unknown = JSON.parse(
      readFileSync(join(root, 'hacienda-malcolma', 'scene.json'), 'utf8'),
    );
    const template = readSceneTemplate(raw, 'hacienda-malcolma')!;
    expect(template.scene).toMatchObject({ dark: true, playerMove: 'explore' });
    expect(template.walls).toHaveLength(46);
    const count = (kind: string) => template.walls.filter((wall) => wall.kind === kind).length;
    expect([count('wall'), count('door'), count('window'), count('barrier')]).toEqual([
      19, 6, 7, 14,
    ]);
    // Jannet bez cyfry w imieniu, ze sklepem; Malcolm — Fixer bez sklepu.
    const jannet = template.figures.find((figure) => figure.key === 'jannet')!;
    expect(jannet.name).toBe('Jannet');
    expect(jannet.merchant).toMatchObject({ open: true, access: 'reach' });
    expect(readCpredTemplateAssortment(jannet.system)).toEqual({
      base: 0,
      categories: { chems: 4 },
    });
    const malcolm = template.figures.find((figure) => figure.key === 'malcolm')!;
    expect(malcolm.merchant).toBeNull();
    expect(template.figures.every((figure) => figure.disposition === 'neutral')).toBe(true);

    const [house, computer] = readCpredTemplateNets(template.system);
    // Kamery na PT 8 dla każdego netrunnera, obrona dopiero za Czarnym LOD-em na PT 12.
    const ice = house!.floors.findIndex((floor) => floor.kind === 'ice');
    expect(house!.floors.slice(0, ice).every((floor) => floor.dv === 8)).toBe(true);
    expect(house!.floors.slice(ice + 1).every((floor) => floor.dv === 12)).toBe(true);
    const offAtStart = house!.floors.flatMap((floor) =>
      floor.devices.filter((device) => !device.on).map((device) => device.figure),
    );
    expect(offAtStart).toHaveLength(6);
    expect(offAtStart).not.toContain('wiez-gabinet');
    // Haki: plik z podwójnymi księgami tylko w Sieci komputera, za hasłem i LOD-em.
    expect(computer!.floors.map((floor) => floor.kind)).toEqual([
      'password',
      'ice',
      'file',
      'file',
    ]);
    expect(computer!.floors[2]!.notes).toMatch(/Valentinos/);
    expect(
      template.accessPoints.filter((point) => point.net === 'komputer').map((point) => point.name),
    ).toEqual(['Komputer Malcolma']);
  });

  it('sklep Piotrówny: Technik R10 z Twórcą, broń i warsztat aut, wieżyczki sklepu wyłączone', () => {
    const raw: unknown = JSON.parse(
      readFileSync(join(root, 'sklep-piotrowny', 'scene.json'), 'utf8'),
    );
    const template = readSceneTemplate(raw, 'sklep-piotrowny')!;
    expect(template.name).toBe('Sklep Piotrówny');
    expect(template.scene).toMatchObject({ dark: true, playerMove: 'explore', metersPerSquare: 2 });
    // Mapa 24 × 18 kratek.
    expect(template.scene.backgroundWidth! / template.scene.gridSizePx).toBeCloseTo(24, 3);
    expect(template.scene.backgroundHeight! / template.scene.gridSizePx).toBeCloseTo(18, 3);

    const piotrowna = template.figures.find((figure) => figure.key === 'piotrowna')!;
    expect(piotrowna.portrait).toBe('34.webp');
    expect(piotrowna.merchant).toMatchObject({
      open: true,
      access: 'reach',
      betweenSessions: true,
    });
    expect(piotrowna.system).toMatchObject({ roleId: 'tech', roleRank: 10 });
    const fabrication = readCpredTemplateNpcExtras(piotrowna.system).fabrication;
    expect(Object.values(fabrication).reduce((sum, points) => sum + points, 0)).toBe(20);
    const assortment = readCpredTemplateAssortment(piotrowna.system)!;
    expect(assortment.categories).toMatchObject({
      weapon: 3,
      attachment: 3,
      armor: 3,
      gear: 3,
      vehicle: 3,
      vehicleUpgrade: 4,
    });
    expect(assortment.categories.vehicle).toBeGreaterThan(0);
    expect(template.figures.filter((figure) => figure.merchant !== null)).toHaveLength(1);
    expect(template.figures.every((figure) => figure.disposition === 'neutral')).toBe(true);

    // Godziny otwarcia: wieżyczki hali i parkingu wyłączone, zbrojownia pilnuje zawsze.
    const [shop] = readCpredTemplateNets(template.system);
    const devices = shop!.floors.flatMap((floor) => floor.devices);
    const off = devices.filter((device) => !device.on).map((device) => device.figure);
    expect(off.sort()).toEqual(['wiez-hala', 'wiez-parking']);
    expect(devices.find((device) => device.figure === 'wiez-zbrojownia')!.on).toBe(true);
    expect(shop!.floors.some((floor) => floor.kind === 'file')).toBe(false);
    expect(template.zones.every((zone) => zone.hidden && zone.figure !== null)).toBe(true);
    // Cztery namalowane auta to tylko osłony, bez pojazdów sceny.
    expect(template.vehicles).toEqual([]);
    expect(template.covers.filter((cover) => cover.y > 13)).toHaveLength(4);
  });
});

describe('wzorzec „Kryjówka Maelstromu” (09.12, etap 66i)', () => {
  const root = resolve(import.meta.dirname, '../../../data/public/scenes');

  it('Mama w biurze w prawym górnym rogu, dwóch pod drzwiami, chrom i Złącza u każdego z gangu', () => {
    const raw: unknown = JSON.parse(
      readFileSync(join(root, 'kryjowka-maelstromu', 'scene.json'), 'utf8'),
    );
    const template = readSceneTemplate(raw, 'kryjowka-maelstromu')!;
    expect(template.name).toBe('Kryjówka Maelstromu');
    expect(cpredTemplateProblems(template)).toEqual([]);
    // Mapa 24 × 16 kratek po 2 m.
    expect(template.scene.backgroundWidth! / template.scene.gridSizePx).toBe(24);
    expect(template.scene.backgroundHeight! / template.scene.gridSizePx).toBe(16);

    const gang = template.figures.filter((figure) => figure.glyph === null);
    expect(gang.map((figure) => figure.portrait)).toEqual([
      '50.webp',
      '51.webp',
      '53.webp',
      '52.webp',
      '54.webp',
    ]);
    expect(template.figures.every((figure) => figure.disposition === 'neutral')).toBe(true);
    for (const figure of gang) {
      const ids = readCpredTemplateNpcExtras(figure.system).cyberware.flatMap((row) => row.ids);
      expect(ids, figure.name).toContain('cyberware.sprzeg-neuralny');
      expect(ids, figure.name).toContain('cyberware.zlacza-interfejsu');
    }

    // Mama: Solo z karabinem szturmowym, w biurze za drzwiami w prawym górnym rogu.
    const mama = template.figures.find((figure) => figure.key === 'mama')!;
    expect(mama.system).toMatchObject({ roleId: 'solo', roleRank: 6 });
    expect(readCpredTemplateNpcExtras(mama.system).combatAwareness).toEqual({
      preciseAttack: 3,
      fastReflexes: 2,
      threatSense: 1,
    });
    expect((mama.system as { weapons: string[][] }).weapons[0]).toContain('weapon.assault-rifle');
    // Etap 86: Mama patrzy termowizją, Bolec ma na oczach gogle noktowizyjne.
    expect(readCpredTemplateNpcExtras(mama.system).cyberware.flatMap((row) => row.ids)).toContain(
      'cyberware.termowizja',
    );
    const bolec = template.figures.find((figure) => figure.key === 'bolec')!;
    expect(readCpredTemplateNpcExtras(bolec.system).gear[0]).toMatchObject({
      name: 'Gogle noktowizyjne',
      worn: true,
    });
    const office = template.walls.find((wall) => wall.key === 'drzwi-biuro')!;
    expect(mama.x).toBeGreaterThan(17.2);
    expect(mama.y).toBeLessThan(office.points[0]!.y);

    // Start przed wejściem: strażnicy i chorągiewka po stronie ulicy.
    const entrance = template.walls.find((wall) => wall.key === 'drzwi-wejscie')!;
    const street = entrance.points[0]!.y;
    const outside = template.figures.filter((figure) => !figure.glyph && figure.y > street);
    expect(outside.map((figure) => figure.key).sort()).toEqual(['bolec', 'glosnik']);
    expect(template.scene.spawn!.y).toBeGreaterThan(street);

    // Netrunnerzy z dekami, Sieć kryjówki z wieżyczką i zamkami obu drzwi.
    const decks = gang.filter((figure) => readCpredTemplateNpcExtras(figure.system).cyberdeck);
    expect(decks.map((figure) => figure.key)).toEqual(['glosnik', 'szpila']);
    const [net] = readCpredTemplateNets(template.system);
    const devices = net!.floors.flatMap((floor) => floor.devices);
    expect(devices.map((device) => device.figure || device.wall)).toEqual([
      'kam-wejscie',
      'kam-hala',
      'kam-biuro',
      'wiez-hala',
      'drzwi-wejscie',
      'drzwi-biuro',
    ]);
    // Skrzynka z chromem w biurze, klucz u Mamy.
    const box = readCpredTemplateContainer(
      template.containers.find((container) => container.key === 'skrzynka')!.system,
    );
    expect(box.keyHolder).toBe('mama');
    expect(box.items[0]!.ids[0]).toBe('cyberware.sandevistan');
  });
});

describe('wzorzec „Zakład ripperdoca” (09.12, etap 66j)', () => {
  const root = resolve(import.meta.dirname, '../../../data/public/scenes');

  it('Kostka sam za ladą: Medyk R9 z półką chromu do poziomu 3, Sieć z długiem, magazyn na zamek', () => {
    const raw: unknown = JSON.parse(
      readFileSync(join(root, 'zaklad-ripperdoca', 'scene.json'), 'utf8'),
    );
    const template = readSceneTemplate(raw, 'zaklad-ripperdoca')!;
    expect(template.name).toBe('Zakład ripperdoca');
    expect(cpredTemplateProblems(template)).toEqual([]);
    expect(template.scene.backgroundWidth! / template.scene.gridSizePx).toBe(24);
    expect(template.scene.backgroundHeight! / template.scene.gridSizePx).toBe(16);

    // Jedyna osoba to ripperdoc (MG 09.12: „nikt inny”) — reszta to kamery i wieżyczka.
    const people = template.figures.filter((figure) => figure.glyph === null);
    expect(people.map((figure) => [figure.key, figure.portrait])).toEqual([['kostka', '55.webp']]);
    expect(template.figures.every((figure) => figure.disposition === 'neutral')).toBe(true);
    const kostka = people[0]!;
    expect(kostka.system).toMatchObject({
      roleId: 'medtech',
      roleRank: 9,
      medicalService: true,
      ownGearHidden: true,
      medicine: { surgery: 5, pharma: 2, cryo: 2 },
    });
    // Sklep: sam chrom do poziomu 3 (Wojskowe) po cenie katalogowej.
    expect(kostka.merchant).toMatchObject({ priceMul: 100, open: true });
    expect(readCpredTemplateAssortment(kostka.system)).toEqual({
      base: 0,
      categories: { cyberware: 3 },
    });
    const chrome = readCpredTemplateNpcExtras(kostka.system).cyberware;
    expect(chrome.filter((row) => row.bodySlot === 'armRight').map((row) => row.ids[0])).toEqual([
      'cyberware.cyberreka',
      'cyberware.dlon-z-narzedziami',
      'cyberware.skaner-medyczny',
    ]);

    // Start na ulicy przed wejściem, Kostka w środku.
    const entrance = template.walls.find((wall) => wall.key === 'drzwi-wejscie')!;
    expect(template.scene.spawn!.y).toBeGreaterThan(entrance.points[0]!.y);
    expect(kostka.y).toBeLessThan(entrance.points[0]!.y);

    // Hak: plik z długiem za Czarnym LOD-em, dwa wejścia do Sieci.
    const [net] = readCpredTemplateNets(template.system);
    const kinds = net!.floors.map((floor) => floor.kind);
    expect(kinds.indexOf('ice')).toBeLessThan(
      net!.floors.findIndex((floor) => floor.label.includes('46 000 ed')),
    );
    expect(template.accessPoints.map((point) => point.net)).toEqual(['zaklad', 'zaklad']);
    expect(net!.floors.flatMap((floor) => floor.devices).map((d) => d.figure || d.wall)).toEqual([
      'kam-wejscie',
      'kam-poczekalnia',
      'kam-magazyn',
      'wiez-poczekalnia',
      'drzwi-wejscie',
      'drzwi-magazyn',
    ]);

    // Skrzynia z demobilu w magazynie, klucz u Kostki.
    const crate = readCpredTemplateContainer(
      template.containers.find((container) => container.key === 'skrzynia-demobil')!.system,
    );
    expect(crate.keyHolder).toBe('kostka');
    expect(crate.items.map((item) => item.ids[0])).toEqual([
      'cyberware.pancerz-podskorny',
      'cyberware.wysuwana-bron-dystansowa',
      'cyberware.kerenzikov',
    ]);
  });
});

describe('format wzorca: światła, zamki, strefy i pojemniki (etap 66e)', () => {
  const extended = () => ({
    ...mapTemplate(),
    walls: [
      ...mapTemplate().walls,
      {
        kind: 'door',
        key: 'drzwi',
        points: [
          [6, 6],
          [7, 6],
        ],
        locked: true,
        lockRule: { dv: 15, skills: ['electronics-security'] },
      },
    ],
    lights: [{ x: 2, y: 2, brightM: 6, dimM: 3, color: '#FF4D9D', flicker: true }],
    zones: [
      {
        key: 'podloga',
        x: 1,
        y: 4,
        width: 3,
        height: 1,
        notes: 'Korytarz',
        spotDv: 15,
        system: { entryIds: ['defense.nie-ma', 'defense.iskrownik'] },
      },
    ],
    containers: [
      {
        key: 'szafka',
        name: 'Szafka',
        x: 8.5,
        y: 1.5,
        preset: 'stash',
        system: {
          lock: 'locked',
          dv: 13,
          keyHolder: 'kam',
          items: [{ ids: ['weapon.a', 'weapon.b'] }, 'gear.c', { ids: ['gear.d'], qty: 3 }],
          eddies: 200,
        },
      },
    ],
    system: {
      net: [
        {
          key: 'siec',
          name: 'Sieć hali',
          floors: [
            { kind: 'password' },
            {
              kind: 'controlNode',
              label: 'Zabezpieczenia',
              devices: [
                { figure: 'kam' },
                { zone: 'podloga', on: false },
                { wall: 'drzwi', name: 'Zamek' },
              ],
            },
          ],
        },
      ],
    },
  });

  it('czyta nowe pola, a światło dostaje promienie w kolejności i barwę małymi literami', () => {
    const template = readSceneTemplate(extended(), 'hala')!;
    expect(template).not.toBeNull();
    expect(template.lights).toEqual([
      { x: 2, y: 2, brightM: 6, dimM: 6, color: '#ff4d9d', flicker: true, enabled: true },
    ]);
    expect(template.walls.at(-1)).toMatchObject({
      key: 'drzwi',
      lockRule: { dv: 15, skills: ['electronics-security'] },
    });
    expect(template.walls[0]).toMatchObject({ key: null, lockRule: null });
    expect(template.zones[0]).toMatchObject({
      key: 'podloga',
      name: null,
      hidden: true,
      armed: true,
      spotDv: 15,
      disarmDv: null,
    });
    expect(template.containers[0]).toMatchObject({ preset: 'stash', hidden: false });
    expect(cpredTemplateProblems(template)).toEqual([]);
  });

  it('stary wzorzec bez nowych pól czyta się z pustymi listami', () => {
    const template = readSceneTemplate(mapTemplate(), 'hala')!;
    expect(template.lights).toEqual([]);
    expect(template.zones).toEqual([]);
    expect(template.containers).toEqual([]);
  });

  it('odmawia w całości zepsutych świateł, kluczy, zamków, stref i pojemników', () => {
    type Raw = ReturnType<typeof extended>;
    const door = (extra: Record<string, unknown>) => ({
      kind: 'door',
      points: [
        [0, 6],
        [1, 6],
      ],
      ...extra,
    });
    const cases: [string, (raw: Raw) => unknown][] = [
      ['światło bez promienia', (raw) => ({ ...raw, lights: [{ x: 1, y: 1, brightM: 2 }] })],
      [
        'światło z barwą słowem',
        (raw) => ({ ...raw, lights: [{ x: 1, y: 1, brightM: 2, dimM: 4, color: 'red' }] }),
      ],
      [
        'klucz zwykłej ściany',
        (raw) => ({
          ...raw,
          walls: [
            {
              key: 'x',
              points: [
                [0, 0],
                [1, 0],
              ],
            },
          ],
        }),
      ],
      [
        'klucz łańcucha z trzech punktów',
        (raw) => ({
          ...raw,
          walls: [
            door({
              key: 'x',
              points: [
                [0, 0],
                [1, 0],
                [1, 1],
              ],
            }),
          ],
        }),
      ],
      [
        'klucz otworu powtórzony',
        (raw) => ({ ...raw, walls: [door({ key: 'x' }), door({ key: 'x' })] }),
      ],
      ['zamek nie-obiekt', (raw) => ({ ...raw, walls: [door({ lockRule: 13 })] })],
      [
        'zamek zwykłej ściany',
        (raw) => ({
          ...raw,
          walls: [
            {
              points: [
                [0, 0],
                [1, 0],
              ],
              lockRule: { dv: 13 },
            },
          ],
        }),
      ],
      ['strefa bez rozmiaru', (raw) => ({ ...raw, zones: [{ ...raw.zones[0], width: 0 }] })],
      ['strefa z PT poza skalą', (raw) => ({ ...raw, zones: [{ ...raw.zones[0], spotDv: 99 }] })],
      ['powtórzony klucz strefy', (raw) => ({ ...raw, zones: [raw.zones[0], raw.zones[0]] })],
      [
        'pojemnik-stos',
        (raw) => ({ ...raw, containers: [{ ...raw.containers[0], preset: 'pile' }] }),
      ],
      [
        'pojemnik bez nazwy',
        (raw) => ({ ...raw, containers: [{ ...raw.containers[0], name: ' ' }] }),
      ],
      [
        'światła na pościgu',
        (raw) => ({
          ...raw,
          walls: [],
          covers: [],
          accessPoints: [],
          zones: [],
          containers: [],
          scene: { ...raw.scene, kind: 'chase', chase: { direction: 'left', tempo: 40 } },
        }),
      ],
    ];
    for (const [label, broken] of cases) {
      expect(readSceneTemplate(broken(extended()), 'hala'), label).toBeNull();
    }
  });

  it('Architektura: strefa to System środowiskowy z wiązaniem, otwór to drzwi z id ściany', () => {
    const template = readSceneTemplate(extended(), 'hala')!;
    const [net] = readCpredTemplateNets(template.system);
    const built = cpredTemplateNetArchitecture(net!, {
      figure: (key) =>
        key === 'kam' ? { tokenId: 't-kam', name: 'Kamera', glyph: 'camera' } : undefined,
      zone: (key) => (key === 'podloga' ? { name: 'Iskrownik' } : undefined),
      wall: (key) => (key === 'drzwi' ? { wallId: 41 } : undefined),
      defaultDv: 8,
      knownProgram: () => true,
    });
    expect(built.missing).toEqual([]);
    expect(built.architecture.branches[0]!.floors[1]!.devices).toEqual([
      { id: 'tpl-kam', name: 'Kamera', deviceKind: 'camera', tokenId: 't-kam' },
      { id: 'tpl-zone-podloga', name: 'Iskrownik', deviceKind: 'environment' },
      { id: 'tpl-wall-drzwi', name: 'Zamek', deviceKind: 'door', wallId: 41 },
    ]);
    expect(built.zones).toEqual([
      { zone: 'podloga', floorId: 'tpl-floor-2', deviceId: 'tpl-zone-podloga' },
    ]);
    expect(built.devices).toEqual([{ deviceId: 'tpl-zone-podloga', on: false }]);

    const lonely = cpredTemplateNetArchitecture(net!, {
      figure: () => undefined,
      defaultDv: 8,
      knownProgram: () => true,
    });
    expect(lonely.missing).toEqual(['figure:kam', 'zone:podloga', 'wall:drzwi']);
    expect(lonely.zones).toEqual([]);
  });

  it('cpredTemplateProblems łapie brak strefy i otworu, zły zamek, klucz bez figury i podwójne wpięcie', () => {
    const raw = extended();
    raw.walls[raw.walls.length - 1] = {
      ...raw.walls.at(-1)!,
      lockRule: { dv: 0, skills: ['lockpick'] },
    } as never;
    raw.zones[0] = { ...raw.zones[0]!, key: 'inna', system: { entryIds: [] } } as never;
    raw.containers[0]!.system = {
      ...raw.containers[0]!.system,
      lock: 'sejf',
      keyHolder: 'nikt',
      items: [{ ids: [] }],
    } as never;
    const devices = raw.system.net[0]!.floors[1]!.devices as Record<string, unknown>[];
    devices.push({ wall: 'nie-ma' }, { figure: 'kam' }, { figure: 'kam', zone: 'inna' });
    const problems = cpredTemplateProblems(readSceneTemplate(raw, 'hala')!);
    expect(problems).toEqual(
      expect.arrayContaining([
        'net siec: brak strefy podloga',
        'net siec: brak otworu nie-ma',
        'net siec: nieczytelne urządzenie w węźle Zabezpieczenia',
        'figura kam podpięta dwa razy',
        'zamek drzwi: PT poza skalą',
        'zamek drzwi: nieznana Umiejętność',
        'strefa inna: brak wpisu kompendium',
        'pojemnik Szafka: zły stan',
        'pojemnik Szafka: brak figury nikt z kluczem',
        'pojemnik Szafka: nieczytelna rzecz',
      ]),
    );
  });

  it('pojemnik: zamek, rzeczy z ilością i gotówka na karcie z polem container', () => {
    const spec = readCpredTemplateContainer({
      lock: 'locked',
      dv: 15,
      skills: ['pick-lock', 'hacking'],
      items: [{ ids: ['gear.a'], qty: 3 }, 'weapon.b', { ids: [] }],
      eddies: 200,
    });
    expect(spec).toMatchObject({ lock: 'locked', dv: 15, skills: ['pick-lock'], eddies: 200 });
    expect(spec.items).toEqual([
      { ids: ['gear.a'], qty: 3 },
      { ids: ['weapon.b'], qty: 1 },
    ]);
    const sheet = cpredTemplateContainerSheet(
      spec,
      [
        { row: { list: 'gear', row: { id: 'r1', name: 'Latarka', notes: '', qty: 1 } }, qty: 3 },
        {
          row: {
            list: 'weapons',
            row: {
              id: 'r2',
              name: 'PM',
              notes: '',
              damage: '2k6',
              ammoCurrent: 30,
              ammoMax: 30,
              ammoType: '',
              rof: '1',
            },
          },
          qty: 1,
        },
      ],
      'klucz-1',
    );
    expect(sheet.container).toMatchObject({ lock: 'locked', dv: 15, keyId: 'klucz-1', tried: [] });
    expect(sheet.gear).toEqual([{ id: 'r1', name: 'Latarka', notes: '', qty: 3 }]);
    expect(sheet.weapons.map((row) => row.name)).toEqual(['PM']);
    expect(sheet.eddies).toBe(200);
    // Domyślnie zamknięty na klamkę, bez gotówki i bez klucza.
    expect(readCpredTemplateContainer(undefined)).toMatchObject({
      lock: 'closed',
      keyHolder: null,
      items: [],
      eddies: 0,
    });
  });

  it('70f: obszar straży figury, „Poza Siecią” strefy i „Sterowane z Sieci” otworu', () => {
    const raw = extended();
    raw.walls[raw.walls.length - 1] = { ...raw.walls.at(-1)!, netControlled: true } as never;
    const guard = { x: 3, y: 1, width: 3, height: 2, figure: 'dron', system: { entryIds: ['x'] } };
    const template = readSceneTemplate(
      {
        ...raw,
        zones: [{ ...raw.zones[0]!, netExcluded: true }, guard],
      },
      'hala',
    )!;
    expect(template).not.toBeNull();
    expect(template.walls.at(-1)).toMatchObject({ key: 'drzwi', netControlled: true });
    expect(template.walls[1]).toMatchObject({ kind: 'door', netControlled: false });
    expect(template.zones[0]).toMatchObject({ key: 'podloga', figure: null, netExcluded: true });
    expect(template.zones[1]).toMatchObject({ key: null, figure: 'dron', netExcluded: false });
    expect(cpredTemplateProblems(template)).toEqual([]);

    // Odmowa w całości: figura spoza wzorca, dwa obszary jednej figury,
    // „Sterowane z Sieci” na zwykłej ścianie, zły typ przełącznika.
    const broken: [string, unknown][] = [
      ['figura spoza wzorca', { ...raw, zones: [{ ...guard, figure: 'nie-ma' }] }],
      ['dwa obszary jednej figury', { ...raw, zones: [guard, guard] }],
      [
        'sterowana ściana',
        {
          ...raw,
          walls: [
            {
              points: [
                [0, 0],
                [1, 0],
              ],
              netControlled: true,
            },
          ],
        },
      ],
      ['„Poza Siecią” napisem', { ...raw, zones: [{ ...raw.zones[0], netExcluded: 'tak' }] }],
    ];
    for (const [label, input] of broken) {
      expect(readSceneTemplate(input, 'hala'), label).toBeNull();
    }

    // CP RED: obszar straży tylko na wieżyczce albo dronie i nie jako urządzenie węzła.
    const onCamera = readSceneTemplate(
      { ...raw, zones: [raw.zones[0], { ...guard, figure: 'kam' }] },
      'hala',
    )!;
    expect(cpredTemplateProblems(onCamera)).toContain(
      'strefa ?: obszar straży figury kam bez ikony wieżyczki ani drona',
    );
    const wired = readSceneTemplate(
      { ...raw, zones: [{ ...raw.zones[0], figure: 'dron' }] },
      'hala',
    )!;
    expect(cpredTemplateProblems(wired)).toContain(
      'strefa podloga: obszar straży podpięty do węzła jako urządzenie',
    );
  });

  it('zamek otworu: wyrozumiały odczyt, bez listy prób; gotówka NPC-a na karcie', () => {
    expect(
      cpredTemplateLockRule({ dv: 17, skills: ['electronics-security'], tried: ['c1'] }),
    ).toEqual({ dv: 17, skills: ['electronics-security'], keyId: null, tried: [] });
    const extras = readCpredTemplateNpcExtras({ eddies: 300 });
    const sheet = cpredTemplateNpcFinish(createDefaultCharacterData(), extras, () => 'x');
    expect(sheet.eddies).toBe(300);
    expect(readCpredTemplateNpcExtras({ eddies: -5 }).eddies).toBe(0);
  });
});
