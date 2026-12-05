import { describe, expect, it } from 'vitest';
import {
  CPRED_CHROME_HANDS_BUSY_REFUSAL,
  CPRED_CHROME_WEAPONS,
  cpredChromeWeaponResolved,
  cpredChromeWeaponRowId,
  cpredIsChromeWeaponRow,
} from './cyberweapons.js';
import {
  buildCpredRegistry,
  parseCharacterData,
  cpredChromeWeaponReady,
  cpredDrawnWeapons,
  cpredWeaponOutsideHands,
  createDefaultCharacterData,
  mergeCharacterData,
  normalizeCharacterData,
  type CpredCharacterData,
  type CpredCyberwareRow,
  type CpredOutsideHands,
  type CpredWeaponRow,
} from './character.js';
import { cpredGrenadesOutsideHands } from './ammostock.js';
import { planCpredAttack } from './attacks.js';
import { cpredInventoryView, cpredTakeRows } from './inventory.js';
import { cpredPlayerItemPatchProblem } from './itemlocks.js';
import { cpredRowWeapon } from './itemupgrade.js';
import { hotbarSlotsFor } from './hotbar.js';
import type { ResolvedWeapon } from './compendium.js';

const registry = buildCpredRegistry(
  {
    skills: [
      { id: 'handgun', name: 'Broń krótka', stat: 'ref' },
      { id: 'melee-weapon', name: 'Broń biała', stat: 'dex' },
      { id: 'evasion', name: 'Unik', stat: 'dex' },
    ],
  },
  { roles: [{ id: 'solo', name: 'Solo', ability: 'Zmysł Walki' }] },
);

function chrome(id: string, compendiumId: string, name: string): CpredCyberwareRow {
  return {
    id,
    name,
    notes: '',
    compendiumId,
    type: 'cyberlimb',
    install: 'clinic',
    humanityLoss: 7,
  } as CpredCyberwareRow;
}

const ROSOMAKI = chrome('cw-ros', 'cyberware.rosomaki', 'Rosomaki');
const DART = chrome('cw-dart', 'cyberware.pistolet-strzalkowy', 'Pistolet strzałkowy');
const FANGS = chrome('cw-fang', 'cyberware.wampirki', 'Wampirki');
const SNAKE = chrome('cw-snake', 'cyberware.cyberwaz', 'Cyberwąż');

function sheet(overrides: Partial<CpredCharacterData> = {}): CpredCharacterData {
  return normalizeCharacterData({ ...createDefaultCharacterData(), ...overrides });
}

function gun(id = 'w-gun', name = 'Pistolet'): CpredWeaponRow {
  return {
    id,
    name,
    notes: '',
    compendiumId: id === 'w-rifle' ? 'weapon.rifle' : 'weapon.pistol',
    damage: '2k6',
    ammoCurrent: 12,
    ammoMax: 12,
    ammoType: 'Ś. Pistolet',
    rof: '2',
  };
}

const heavyMelee: ResolvedWeapon = {
  damage: '3k6',
  magazine: null,
  rof: 2,
  hands: 1,
  concealable: false,
  attachmentSlots: 0,
  skillId: 'melee-weapon',
  melee: true,
};
const veryHeavy: ResolvedWeapon = { ...heavyMelee, damage: '4k6', rof: 1, hands: 2 };
const pistol: ResolvedWeapon = {
  damage: '2k6',
  magazine: 12,
  rof: 2,
  hands: 1,
  concealable: true,
  attachmentSlots: 3,
  skillId: 'handgun',
  melee: false,
  rangeDv: [13, 15, 20, 25, 30, 30, null, null],
};

/** Katalog wołającego: karabin dwuręczny, reszta jednoręczna. */
const outside: CpredOutsideHands = cpredGrenadesOutsideHands((row) =>
  row.compendiumId === 'weapon.rifle' ? { ...pistol, hands: 2 } : pistol,
);

const shield = {
  id: 'a-shield',
  name: 'Tarcza kuloodporna',
  notes: '',
  sp: 10,
  spCurrent: 10,
  location: 'shield' as const,
};

describe('etap 79e1 — wiersz cyberbroni z wszczepu (M9, G3, G3b)', () => {
  it('tabela zna dziesięć wszczepów-broni (od 79e2 z granatnikiem)', () => {
    expect(CPRED_CHROME_WEAPONS.map((spec) => spec.key)).toEqual([
      'pazury',
      'rosomaki',
      'rozpruwacze',
      'szatkownica',
      'jebklykcie',
      'stopaszpon',
      'wampirki',
      'cyberwaz',
      'pistolet-strzalkowy',
      'wysuwany-granatnik',
    ]);
  });

  it('REK-09 Rosomaki w ciele dają wiersz broni: duża broń biała 3k6, przed gołymi rękami', () => {
    const data = sheet({ cyberware: [ROSOMAKI] });
    const row = data.weapons.find((w) => w.id === cpredChromeWeaponRowId('cw-ros'));
    expect(row).toMatchObject({
      name: 'Rosomaki',
      compendiumId: 'weapon.heavy-melee',
      damage: '3k6',
      rof: '2',
      ammoMax: 0,
      chromeWeapon: 'rosomaki',
    });
    expect(data.weapons.at(-1)?.id).toBe('bare-hands.brawling');
    expect(cpredIsChromeWeaponRow(row!)).toBe(true);
    expect(cpredWeaponOutsideHands(row!)).toBe(true);
  });

  it('wiersz stoi poza limitem rąk — pierwsza broń z karty to dalej pistolet', () => {
    const data = sheet({ cyberware: [ROSOMAKI], weapons: [gun()] });
    expect(cpredDrawnWeapons(data).map((w) => w.id)).toEqual(['w-gun']);
  });

  it('wyjęty wszczep zabiera wiersz broni (także z rąk zapisanych ręką)', () => {
    const data = sheet({ cyberware: [ROSOMAKI], weapons: [gun()] });
    const out = mergeCharacterData(
      { ...data, drawnWeaponRowIds: [cpredChromeWeaponRowId('cw-ros')] },
      { cyberware: [] },
    );
    expect(out.weapons.some((w) => cpredIsChromeWeaponRow(w))).toBe(false);
    expect(out.drawnWeaponRowIds).toEqual([]);
  });

  it('OPT-06 Pistolet strzałkowy: średni pistolet, jeden nabój, magazynek przeżywa zapis', () => {
    const data = sheet({ cyberware: [DART] });
    const row = data.weapons.find((w) => w.chromeWeapon === 'pistolet-strzalkowy')!;
    expect(row).toMatchObject({
      compendiumId: 'weapon.medium-pistol',
      ammoCurrent: 1,
      ammoMax: 1,
    });
    const fired = mergeCharacterData(data, {
      weapons: data.weapons.map((w) => (w.id === row.id ? { ...w, ammoCurrent: 0 } : w)),
    });
    expect(fired.weapons.find((w) => w.id === row.id)?.ammoCurrent).toBe(0);
  });

  it('stempel Ulepszania i uwagi zostają, liczby wraca tabela', () => {
    const data = sheet({ cyberware: [ROSOMAKI] });
    const id = cpredChromeWeaponRowId('cw-ros');
    const edited = mergeCharacterData(data, {
      weapons: data.weapons.map((w) =>
        w.id === id ? { ...w, upgrade: 'excellent', notes: 'Szpony', damage: '9k6' } : w,
      ),
    });
    expect(edited.weapons.find((w) => w.id === id)).toMatchObject({
      upgrade: 'excellent',
      notes: 'Szpony',
      damage: '3k6',
    });
  });

  it('czytnik karty zachowuje klucz cyberbroni i odrzuca nieznany', () => {
    const data = sheet({ cyberware: [ROSOMAKI] });
    const read = parseCharacterData(JSON.parse(JSON.stringify(data)), registry);
    expect(read.weapons.find((w) => w.chromeWeapon)?.chromeWeapon).toBe('rosomaki');
    const forged = parseCharacterData(
      { weapons: [{ ...gun(), chromeWeapon: 'miecz-swietlny' }] },
      registry,
    );
    expect(forged.weapons[0]?.chromeWeapon).toBeUndefined();
  });

  it('wszczep wpisany ręką rozpoznaje się po nazwie', () => {
    const data = sheet({ cyberware: [{ ...ROSOMAKI, compendiumId: undefined }] });
    expect(data.weapons.some((w) => w.chromeWeapon === 'rosomaki')).toBe(true);
  });
});

describe('etap 79e1 — katalog przy wierszu cyberbroni', () => {
  it('WEW-02 Cyberwąż jest jednoręczny i ukryty, choć typ to bardzo duża broń biała', () => {
    const resolved = cpredChromeWeaponResolved(veryHeavy, { chromeWeapon: 'cyberwaz' });
    expect(resolved).toMatchObject({ hands: 1, concealable: true, damage: '4k6' });
  });

  it('WEW-13 Wampirki są doskonałej jakości', () => {
    expect(cpredChromeWeaponResolved(heavyMelee, { chromeWeapon: 'wampirki' }).quality).toBe(
      'excellent',
    );
  });

  it('zwykły wiersz zostaje bez zmian; Ulepszanie nakłada się po chromie', () => {
    expect(cpredChromeWeaponResolved(heavyMelee, {})).toBe(heavyMelee);
    expect(
      cpredRowWeapon(heavyMelee, { chromeWeapon: 'rosomaki', upgrade: 'excellent' }),
    ).toMatchObject({ quality: 'excellent', hands: 1 });
  });
});

describe('etap 79e1 — wolna dłoń (decyzja MG z 05.12, „druga ręka wolna”)', () => {
  const ros = (data: CpredCharacterData) =>
    data.weapons.find((w) => w.chromeWeapon === 'rosomaki')!;

  it('puste ręce i jednoręczny pistolet — Rosomaki pod ręką', () => {
    const empty = sheet({ cyberware: [ROSOMAKI] });
    expect(cpredChromeWeaponReady(empty, ros(empty), outside)).toBe(true);
    const pistolHeld = sheet({ cyberware: [ROSOMAKI], weapons: [gun()] });
    expect(cpredChromeWeaponReady(pistolHeld, ros(pistolHeld), outside)).toBe(true);
  });

  it('broń dwuręczna albo tarcza z bronią — obie ręce zajęte', () => {
    const rifle = sheet({ cyberware: [ROSOMAKI], weapons: [gun('w-rifle', 'Karabin')] });
    expect(cpredChromeWeaponReady(rifle, ros(rifle), outside)).toBe(false);
    const shielded = sheet({ cyberware: [ROSOMAKI], weapons: [gun()], armor: [shield] });
    expect(cpredChromeWeaponReady(shielded, ros(shielded), outside)).toBe(false);
    const shieldOnly = sheet({ cyberware: [ROSOMAKI], weapons: [gun()], armor: [shield] });
    const holstered = { ...shieldOnly, drawnWeaponRowIds: [] };
    expect(cpredChromeWeaponReady(holstered, ros(holstered), outside)).toBe(true);
  });

  it('Wampirki i Cyberwąż nie pytają o ręce', () => {
    const data = sheet({ cyberware: [FANGS, SNAKE], weapons: [gun('w-rifle', 'Karabin')] });
    for (const row of data.weapons.filter((w) => cpredIsChromeWeaponRow(w))) {
      expect(cpredChromeWeaponReady(data, row, outside)).toBe(true);
    }
  });

  it('planer odmawia Rosomaków przy karabinie w rękach, przy pistolecie tnie', () => {
    const attack = (data: CpredCharacterData) =>
      planCpredAttack(
        { ...data, skills: { 'melee-weapon': 4 } },
        registry,
        { weaponRowId: ros(data).id, mode: 'single' },
        { row: ros(data), resolved: heavyMelee, outsideHands: outside },
        { name: 'Ganger', tokenId: 't1', metres: 1 },
        {},
      );
    const busy = attack(sheet({ cyberware: [ROSOMAKI], weapons: [gun('w-rifle', 'Karabin')] }));
    expect(busy).toEqual({ ok: false, error: 'CHROME_HANDS_BUSY' });
    expect(attack(sheet({ cyberware: [ROSOMAKI], weapons: [gun()] })).ok).toBe(true);
  });

  it('pasek akcji gasi kafel z tym samym zdaniem', () => {
    const data = sheet({ cyberware: [ROSOMAKI], weapons: [gun('w-rifle', 'Karabin')] });
    const slots = hotbarSlotsFor({
      sheet: data,
      resolve: (id) =>
        id === 'weapon.rifle'
          ? { ...pistol, hands: 2 }
          : id === 'weapon.heavy-melee'
            ? heavyMelee
            : pistol,
      statuses: [],
      turn: null,
      isGm: false,
    });
    const slot = slots.find((s) => s.kind === 'weapon' && s.label === 'Rosomaki');
    expect(slot && slot.kind === 'weapon' && slot.disabled).toBe(CPRED_CHROME_HANDS_BUSY_REFUSAL);
  });
});

describe('etap 79e1 — cyberbroń nie jest przedmiotem', () => {
  it('nie ma jej w oknie wymiany i nie da się jej zabrać', () => {
    const data = sheet({ cyberware: [ROSOMAKI] });
    expect(cpredInventoryView(data).some((v) => v.rowId.startsWith('chrome:'))).toBe(false);
    expect(
      cpredTakeRows(data, [{ list: 'weapons', rowId: cpredChromeWeaponRowId('cw-ros') }]),
    ).toEqual({ ok: false, error: 'ITEM_NOT_FOUND' });
  });

  it('gracz nie wyrzuci jej łatą karty, uwagi pisze', () => {
    const data = sheet({ cyberware: [ROSOMAKI], weapons: [gun()] });
    const without = data.weapons.filter((w) => !cpredIsChromeWeaponRow(w));
    expect(cpredPlayerItemPatchProblem(data, { weapons: without })).toBe('ITEM_LOCKED');
    const noted = data.weapons.map((w) =>
      cpredIsChromeWeaponRow(w) ? { ...w, notes: 'ciach' } : w,
    );
    expect(cpredPlayerItemPatchProblem(data, { weapons: noted })).toBeNull();
  });
});
