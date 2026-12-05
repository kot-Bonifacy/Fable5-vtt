/**
 * Etap 79g2 — EMP wyłącza chrom (G2, #90; bramka MG z 04.12, decyzje z 05.12).
 * Testy porównują liczby i `id`, nie zdania opisu.
 */
import { describe, expect, it } from 'vitest';
import {
  CPRED_EMP_LEG_MOVE_PENALTY,
  cpredEmpBlind,
  cpredEmpDeadArms,
  cpredEmpDraw,
  cpredEmpMoveModifiers,
  cpredEmpOffRowIds,
  cpredEmpOffWith,
  cpredEmpRowLabel,
  cpredWorkingCyberware,
  readCpredEmpOff,
} from './chromeemp.js';
import {
  buildCpredRegistry,
  cpredBlockedHands,
  cpredChromeWeaponEmpOff,
  cpredChromeWeaponReady,
  cpredHandsRefusal,
  createDefaultCharacterData,
  normalizeCharacterData,
  parseCharacterData,
  type CpredCharacterData,
  type CpredCyberwareRow,
} from './character.js';
import { cpredChromeInitiative, cpredChromeSenses, cpredSkillLevel } from './chromestats.js';
import { cpredEffectiveStats, cpredSheetDeathSaveTarget } from './stateffects.js';
import { cpredSheetHpMax } from './statblock.js';
import { cpredWoundSuspensionSource } from './woundsuspension.js';
import { cpredBareHandsRows } from './barehands.js';
import { hasCyberarm } from './cyberware.js';
import { cpredSandevistanRefusal } from './sandevistan.js';
import { cpredArmorWearProblem } from './armorwear.js';
import { cpredChromeWeaponRowId } from './cyberweapons.js';
import { cpredMoveBudgetFromSheet } from './movement.js';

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

const LINK = cw('n', 'cyberware.sprzeg-neuralny', 'Sprzęg neuralny', {
  type: 'neuralware',
  foundation: true,
  slots: 5,
});
const KERENZIKOV = cw('k', 'cyberware.kerenzikov', 'Kerenzikov', { type: 'neuralware' });
const SANDEVISTAN = cw('s', 'cyberware.sandevistan', 'Sandevistan', { type: 'neuralware' });
const PAIN = cw('p', 'cyberware.edytor-bolu', 'Edytor bólu', { type: 'neuralware', chip: true });
const SOCKET = cw('g', 'cyberware.gniazdo-czipow', 'Gniazdo czipów', {
  type: 'neuralware',
  chipSockets: 1,
});
const SKILLCHIP = cw('c', 'cyberware.czip-umiejetnosci', 'Czip Umiejętności', {
  type: 'neuralware',
  chip: true,
  skillId: 'handgun',
});
const ARM = cw('ar', 'cyberware.cyberreka', 'Cyberręka', {
  type: 'cyberlimb',
  foundation: true,
  slots: 4,
  bodySlot: 'armRight',
  limb: 'arm',
});
const ARM_L = cw('al', 'cyberware.cyberreka', 'Cyberręka', {
  type: 'cyberlimb',
  foundation: true,
  slots: 4,
  bodySlot: 'armLeft',
  limb: 'arm',
});
const CLAWS = cw('cl', 'cyberware.rosomaki', 'Rosomaki', {
  type: 'cyberlimb',
  bodySlot: 'armRight',
  limb: 'arm',
});
const LEG = cw('lg', 'cyberware.cybernoga', 'Cybernoga', {
  type: 'cyberlimb',
  foundation: true,
  slots: 3,
  bodySlot: 'legLeft',
  limb: 'leg',
});
const SHIELDING = cw('ws', 'cyberware.wzmocniona-oslona', 'Wzmocniona osłona', {
  type: 'cyberlimb',
  bodySlot: 'legLeft',
});
const EYE_L = cw('el', 'cyberware.cyberoko', 'Cyberoko', {
  type: 'cyberoptics',
  foundation: true,
  slots: 3,
  bodySlot: 'eyeLeft',
});
const EYE_R = cw('er', 'cyberware.cyberoko', 'Cyberoko', {
  type: 'cyberoptics',
  foundation: true,
  slots: 3,
  bodySlot: 'eyeRight',
});
const NIGHT_L = cw('nl', 'cyberware.widzenie-w-ciemnosci-podczerwieni-uv', 'Widzenie w ciemności', {
  type: 'cyberoptics',
  bodySlot: 'eyeLeft',
});
const NIGHT_R = cw('nr', 'cyberware.widzenie-w-ciemnosci-podczerwieni-uv', 'Widzenie w ciemności', {
  type: 'cyberoptics',
  bodySlot: 'eyeRight',
});
const SUBDERMAL = cw('sd', 'cyberware.pancerz-podskorny', 'Pancerz podskórny', {
  type: 'external',
});
const LACE = cw('la', 'cyberware.przeszczep-splotu-miesniowokostnego', 'Przeszczep splotu', {
  type: 'internal',
});
const SIGMA = cw('si', 'cyberware.implantowana-ramownica-linearna-sigma', 'Ramownica ∑', {
  type: 'borgware',
});

function sheet(rows: CpredCyberwareRow[], off: string[] = []): CpredCharacterData {
  const base = createDefaultCharacterData();
  return normalizeCharacterData({
    ...base,
    stats: { ...base.stats, body: 6, will: 6, move: 6 },
    cyberware: rows,
    empOff: off.length > 0 ? { rowIds: off } : null,
  });
}

describe('etap 79g2 — stan na karcie', () => {
  it('czytnik przyjmuje listę id i odrzuca śmieci', () => {
    expect(readCpredEmpOff({ rowIds: ['a', 'a', 7, ''] })).toEqual({ rowIds: ['a'] });
    expect(readCpredEmpOff({ rowIds: [] })).toBe(null);
    expect(readCpredEmpOff('x')).toBe(null);
    expect(cpredEmpOffWith({ rowIds: ['a'] }, ['b'])).toEqual({ rowIds: ['a', 'b'] });
  });

  it('pole przeżywa zapis i odczyt karty', () => {
    const registry = buildCpredRegistry({ skills: [] }, { roles: [] });
    const data = sheet([KERENZIKOV], ['k']);
    expect(parseCharacterData(JSON.stringify(data), registry).empOff).toEqual({ rowIds: ['k'] });
  });

  it('podstawa gasi opcje swojego miejsca, a wiersz bez miejsca — tylko siebie', () => {
    const rows = [LINK, KERENZIKOV, PAIN, ARM, CLAWS, LACE];
    expect([...cpredEmpOffRowIds({ cyberware: rows, empOff: { rowIds: ['n'] } })].sort()).toEqual([
      'k',
      'n',
      'p',
    ]);
    expect([...cpredEmpOffRowIds({ cyberware: rows, empOff: { rowIds: ['ar'] } })].sort()).toEqual([
      'ar',
      'cl',
    ]);
    expect(cpredWorkingCyberware({ cyberware: rows, empOff: { rowIds: ['la'] } })).toHaveLength(5);
  });
});

describe('etap 79g2 — losowanie (s. 347)', () => {
  it('pancerz z chromu i kończyna z Wzmocnioną osłoną nie trafiają do puli', () => {
    const drawn = cpredEmpDraw({ cyberware: [SUBDERMAL, LEG, SHIELDING, KERENZIKOV] }, () => 1);
    expect(drawn.map((row) => row.id)).toEqual(['k']);
  });

  it('wylosowana podstawa zabiera z puli swoje opcje — drugi los idzie gdzie indziej', () => {
    // Kość zawsze 1: pierwsza w puli jest Cyberręka, potem Rosomaki odpadają.
    const drawn = cpredEmpDraw({ cyberware: [ARM, CLAWS, KERENZIKOV] }, () => 1);
    expect(drawn.map((row) => row.id)).toEqual(['ar', 'k']);
  });

  it('to, co już nie działa, nie losuje się drugi raz', () => {
    const drawn = cpredEmpDraw(
      { cyberware: [ARM, CLAWS, KERENZIKOV], empOff: { rowIds: ['ar'] } },
      () => 1,
    );
    expect(drawn.map((row) => row.id)).toEqual(['k']);
  });

  it('podpis na czacie mówi, którą stronę zgasiło i że z opcjami', () => {
    expect(cpredEmpRowLabel([ARM, CLAWS], ARM)).toBe('Cyberręka (prawa) z opcjami');
    expect(cpredEmpRowLabel([ARM_L], ARM_L)).toBe('Cyberręka (lewa)');
    expect(cpredEmpRowLabel([KERENZIKOV], KERENZIKOV)).toBe('Kerenzikov');
  });
});

describe('etap 79g2 — skutki gasną', () => {
  it('PRZ-11 Kerenzikov wyłączony nie dodaje Inicjatywy, a w Sprzęgu gaśnie razem z nim', () => {
    expect(cpredChromeInitiative(sheet([LINK, KERENZIKOV]))?.value).toBe(2);
    expect(cpredChromeInitiative(sheet([LINK, KERENZIKOV], ['k']))).toBe(null);
    expect(cpredChromeInitiative(sheet([LINK, KERENZIKOV], ['n']))).toBe(null);
  });

  it('D2 Edytor bólu pod EMP nie zawiesza kar Poważnie Rannego', () => {
    expect(cpredWoundSuspensionSource(sheet([LINK, PAIN]))).toBe('Edytor bólu');
    expect(cpredWoundSuspensionSource(sheet([LINK, PAIN], ['p']))).toBe(null);
  });

  it('Czip Umiejętności wyłączony gra poziomem wyuczonym', () => {
    expect(cpredSkillLevel(sheet([LINK, SOCKET, SKILLCHIP]), 'handgun')).toBe(3);
    expect(cpredSkillLevel(sheet([LINK, SOCKET, SKILLCHIP], ['c']), 'handgun')).toBe(0);
  });

  it('noktowizja gaśnie, gdy pada jedno cyberoko pary', () => {
    const rows = [EYE_L, EYE_R, NIGHT_L, NIGHT_R];
    expect(cpredChromeSenses(sheet(rows)).night).toBe(true);
    expect(cpredChromeSenses(sheet(rows, ['el'])).night).toBe(false);
  });

  it('ramownica wg FAQ: BC i Przeżywalność spadają, PW zostają', () => {
    const on = sheet([LACE, SIGMA]);
    const off = sheet([LACE, SIGMA], ['si']);
    expect(cpredEffectiveStats(on).body).toBe(12);
    expect(cpredEffectiveStats(off).body).toBe(8);
    expect(cpredSheetHpMax(off)).toBe(cpredSheetHpMax(on));
    expect(cpredSheetDeathSaveTarget(off)).toBeLessThan(cpredSheetDeathSaveTarget(on));
  });

  it('cyberręka wyłączona nie podnosi szczebla pięści', () => {
    const off = sheet([ARM], ['ar']);
    expect(hasCyberarm(cpredWorkingCyberware(off))).toBe(false);
    expect(cpredBareHandsRows(off)[0]!.damage).toBe(cpredBareHandsRows(sheet([]))[0]!.damage);
  });

  it('cyberbroń w wyłączonej ręce nie działa', () => {
    const off = sheet([ARM, CLAWS], ['ar']);
    const claws = off.weapons.find((row) => row.id === cpredChromeWeaponRowId('cl'))!;
    expect(claws).toBeDefined();
    expect(cpredChromeWeaponEmpOff(off, claws)).toBe(true);
    expect(cpredChromeWeaponReady(off, claws)).toBe(false);
    const on = sheet([ARM, CLAWS]);
    expect(
      cpredChromeWeaponReady(
        on,
        on.weapons.find((row) => row.id === claws.id)!,
      ),
    ).toBe(true);
  });

  it('Sandevistan wyłączony się nie włącza', () => {
    expect(cpredSandevistanRefusal(sheet([LINK, SANDEVISTAN]), 0)).toBe(null);
    expect(cpredSandevistanRefusal(sheet([LINK, SANDEVISTAN], ['s']), 0)).toBe('SANDEVISTAN_EMP');
  });
});

describe('etap 79g2 — część ciała bezwładna (decyzja MG z 05.12)', () => {
  it('wyłączona cyberręka zajmuje dłoń: dwuręczna odpada, jednoręczna jeszcze nie', () => {
    const off = sheet([ARM], ['ar']);
    expect(cpredEmpDeadArms(off)).toEqual(['armRight']);
    expect(cpredBlockedHands(off)).toBe(1);
    expect(cpredHandsRefusal(off, 2)).toBe('armEmp');
    expect(cpredHandsRefusal(off, 1)).toBe(null);
    const both = sheet([ARM, ARM_L], ['ar', 'al']);
    expect(cpredHandsRefusal(both, 1)).toBe('armEmp');
    expect(cpredHandsRefusal(sheet([ARM, ARM_L]), 2)).toBe(null);
  });

  it('wyłączona cybernoga zabiera RUCH jak Złamana noga', () => {
    const off = sheet([LEG], ['lg']);
    expect(cpredEmpMoveModifiers(off)).toEqual([
      { label: 'Lewa cybernoga (EMP)', value: CPRED_EMP_LEG_MOVE_PENALTY },
    ]);
    const budget = cpredMoveBudgetFromSheet({
      move: 6,
      hpCurrent: 30,
      hpMax: 30,
      extra: cpredEmpMoveModifiers(off),
    });
    expect(budget.move).toBe(2);
  });

  it('oba cyberoczy wyłączone — figura nie widzi; jedno — widzi', () => {
    expect(cpredEmpBlind(sheet([EYE_L, EYE_R], ['el', 'er']))).toBe(true);
    expect(cpredEmpBlind(sheet([EYE_L, EYE_R], ['el']))).toBe(false);
  });
});

describe('etap 79g2 — pancerz i tarcza', () => {
  it('tarcza z ręki wyłączonej stoi, jak stała', () => {
    const shield = cw('sh', 'cyberware.wysuwana-tarcza', 'Wysuwana tarcza', {
      type: 'cyberlimb',
      bodySlot: 'armRight',
    });
    const off = sheet([ARM, shield], ['ar']);
    const row = off.armor.find((armor) => armor.location === 'shield');
    expect(row).toBeDefined();
    expect(cpredArmorWearProblem(off.armor, row!, 'wear', false, off)).toBe('CHROME_EMP_OFF');
    const on = sheet([ARM, shield]);
    const fine = on.armor.find((armor) => armor.location === 'shield')!;
    expect(cpredArmorWearProblem(on.armor, fine, 'wear', false, on)).not.toBe('CHROME_EMP_OFF');
  });
});
