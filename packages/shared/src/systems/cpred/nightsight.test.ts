import { describe, expect, it } from 'vitest';
import type { CpredAttachmentProfile } from './attachments.js';
import {
  buildCpredRegistry,
  validateCharacterDataPatch,
  type CpredWeaponRow,
} from './character.js';
import { cpredSetGearConnected } from './chromestats.js';
import type { ResolvedWeapon } from './compendium.js';
import { cpredHotbarGroups, cpredHotbarInHand, hotbarSlotsFor } from './hotbar.js';
import { cpredTakeRows } from './inventory.js';
import { cpredPlayerItemPatchProblem } from './itemlocks.js';
import {
  cpredCurrentVisionMode,
  cpredEffectiveVisionMode,
  cpredSeesThroughObscurement,
  cpredSheetSenses,
  cpredSheetWeaponSights,
  cpredStoredVisionMode,
  cpredVisionModesAvailable,
} from './nightsight.js';

/**
 * Tryb wzroku i noktowizor broni w ręku (zlecenia MG z 29.11.2026): rządek
 * „Wzrok” wybiera zwykłe / noktowizję / termowizję, każda rzecz daje swój tryb
 * (etap 85), celownik działa tylko w rękach, a z planera ataku — zerowanie kar za ciemność (testy przy
 * `attacks.test.ts` › „dodatki do broni”).
 */

// Od etapu 79f (G7) skutek tylko w parze oczu.
const OWL_EYE = [
  { name: 'Widzenie w ciemności/podczerwieni/UV', bodySlot: 'eyeLeft' },
  { name: 'Widzenie w ciemności/podczerwieni/UV', bodySlot: 'eyeRight' },
];

const NIGHT_SIGHT: CpredAttachmentProfile = {
  id: 'attachment.night-sight',
  name: 'Celownik noktowizyjny',
  fit: {},
  ignoresObscurement: true,
};

const THERMAL_SIGHT: CpredAttachmentProfile = {
  id: 'attachment.thermal-sight',
  name: 'Celownik termowizyjny',
  fit: {},
  ignoresObscurement: true,
  sight: 'thermal',
};

const pistol: ResolvedWeapon = {
  damage: '3k6',
  magazine: 8,
  rof: 2,
  hands: 1,
  concealable: false,
  attachmentSlots: 2,
  skillId: 'handgun',
  rangeDv: [13, 15, 20, 25, 30, 30, null, null],
  melee: false,
};

/** Gunmart Midnight Defender — noktowizor wbudowany w model. */
const defender: ResolvedWeapon = { ...pistol, builtInAttachmentIds: ['attachment.night-sight'] };

function row(overrides: Partial<CpredWeaponRow> = {}): CpredWeaponRow {
  return {
    id: 'w1',
    name: 'Gunmart Midnight Defender',
    damage: '3k6',
    ammoCurrent: 8,
    ammoMax: 8,
    ammoType: 'Pistoletowa',
    rof: '2',
    notes: '',
    compendiumId: 'weapon.gunmart-midnight-defender',
    ...overrides,
  } as CpredWeaponRow;
}

const knife = (): CpredWeaponRow =>
  row({ id: 'w2', name: 'Nóż', compendiumId: 'weapon.knife', ammoMax: 0, ammoCurrent: 0 });

const lookup = { catalogue: [NIGHT_SIGHT, THERMAL_SIGHT], weaponTypeById: new Map() };

describe('tryby wzroku', () => {
  it('brak pola i śmieć to zwykłe widzenie', () => {
    expect(cpredStoredVisionMode({})).toBe('normal');
    expect(cpredStoredVisionMode({ visionMode: 'x-ray' })).toBe('normal');
    expect(cpredStoredVisionMode({ visionMode: 'thermal' })).toBe('thermal');
  });

  it('dostępne: zwykłe zawsze, reszta z tego, co postać ma (etap 85)', () => {
    expect(cpredVisionModesAvailable({}, [])).toEqual(['normal']);
    expect(cpredVisionModesAvailable({}, ['night'])).toEqual(['normal', 'night']);
    expect(cpredVisionModesAvailable({}, ['thermal'])).toEqual(['normal', 'thermal']);
    expect(cpredVisionModesAvailable({}, ['thermal', 'night'])).toEqual([
      'normal',
      'night',
      'thermal',
    ]);
    expect(cpredVisionModesAvailable({ cyberware: OWL_EYE }, [])).toEqual([
      'normal',
      'night',
      'thermal',
    ]);
  });

  it('zapisany tryb bez źródła działa jak zwykły', () => {
    expect(cpredEffectiveVisionMode('thermal', ['normal', 'night'])).toBe('normal');
    expect(cpredEffectiveVisionMode('night', ['normal', 'night'])).toBe('night');
  });
});

describe('cpredSheetSenses — tryb wzroku z karty', () => {
  it('celownik daje tylko swój tryb — noktowizyjny termowizji nie (etap 85)', () => {
    const sheet = {
      weapons: [row({ sightOn: 'night' })],
      drawnWeaponRowIds: ['w1'],
      visionMode: 'night',
    };
    expect(cpredSheetSenses(sheet)).toEqual({ night: true, thermal: false });
    expect(cpredSheetSenses({ ...sheet, visionMode: 'thermal' })).toEqual({
      night: false,
      thermal: false,
    });
    const hot = { ...sheet, weapons: [row({ sightOn: 'thermal' })] };
    expect(cpredSheetSenses(hot)).toEqual({ night: false, thermal: false });
    expect(cpredSheetSenses({ ...hot, visionMode: 'thermal' })).toEqual({
      night: false,
      thermal: true,
    });
  });

  it('zwykły tryb nie daje niczego, nawet z flagą na broni', () => {
    const sheet = { weapons: [row({ sightOn: 'night' })], drawnWeaponRowIds: ['w1'] };
    expect(cpredSheetSenses(sheet)).toEqual({ night: false, thermal: false });
  });

  it('schowana broń nie patrzy, choć flaga pamięta „włączony”', () => {
    const weapons = [row({ sightOn: 'night' }), knife()];
    expect(cpredSheetWeaponSights({ weapons, drawnWeaponRowIds: ['w2'] })).toEqual([]);
    expect(cpredSheetWeaponSights({ weapons, drawnWeaponRowIds: [] })).toEqual([]);
    expect(cpredSheetSenses({ weapons, drawnWeaponRowIds: [], visionMode: 'night' })).toEqual({
      night: false,
      thermal: false,
    });
    // Po ponownym dobyciu działa od razu.
    expect(cpredSheetWeaponSights({ weapons, drawnWeaponRowIds: ['w1'] })).toEqual(['night']);
  });

  it('karta, której nikt nie pytał, trzyma pierwszą broń — także z noktowizorem', () => {
    expect(cpredSheetWeaponSights({ weapons: [row({ sightOn: 'night' }), knife()] })).toEqual([
      'night',
    ]);
    expect(cpredSheetWeaponSights({ weapons: [knife(), row({ sightOn: 'night' })] })).toEqual([]);
  });

  it('cyberoko: tryby są rozłączne, a domyślnie zwykłe', () => {
    expect(cpredSheetSenses({ cyberware: OWL_EYE })).toEqual({ night: false, thermal: false });
    expect(cpredSheetSenses({ cyberware: OWL_EYE, visionMode: 'night' })).toEqual({
      night: true,
      thermal: false,
    });
    expect(cpredSheetSenses({ cyberware: OWL_EYE, visionMode: 'thermal' })).toEqual({
      night: false,
      thermal: true,
    });
  });

  it('wszczepy z jednym trybem: Noktowizja w parze oczu, Termowizja w jednym (etap 85)', () => {
    const eye = (name: string, bodySlot: string) => ({ name, bodySlot });
    const nightPair = [eye('Noktowizja', 'eyeLeft'), eye('Noktowizja', 'eyeRight')];
    expect(cpredVisionModesAvailable({ cyberware: nightPair }, [])).toEqual(['normal', 'night']);
    expect(cpredVisionModesAvailable({ cyberware: [nightPair[0]!] }, [])).toEqual(['normal']);
    expect(cpredVisionModesAvailable({ cyberware: [eye('Termowizja', 'eyeLeft')] }, [])).toEqual([
      'normal',
      'thermal',
    ]);
  });

  it('gogle patrzą dopiero na oczach, a na oczach są jedne (etap 85)', () => {
    const gear = [
      { id: 'g1', name: 'Gogle noktowizyjne', qty: 1 },
      { id: 'g2', name: 'Gogle termowizyjne', qty: 1 },
      { id: 'g3', name: 'Ramownica linearna ∑ (Sigma)', qty: 1, connected: true },
    ];
    expect(cpredVisionModesAvailable({ gear }, [])).toEqual(['normal']);
    const night = cpredSetGearConnected(gear, 'g1', true);
    expect(cpredVisionModesAvailable({ gear: night }, [])).toEqual(['normal', 'night']);
    expect(cpredSheetSenses({ gear: night, visionMode: 'night' }).night).toBe(true);
    const thermal = cpredSetGearConnected(night, 'g2', true);
    expect(cpredVisionModesAvailable({ gear: thermal }, [])).toEqual(['normal', 'thermal']);
    // Egzoszkielet to nie gogle — zostaje podłączony.
    expect(thermal.find((item) => item.id === 'g3')?.connected).toBe(true);
    const off = cpredSetGearConnected(thermal, 'g2', false);
    expect(cpredVisionModesAvailable({ gear: off }, [])).toEqual(['normal']);
  });

  it('termowizja bez cyberoka i bez noktowizora w rękach nie działa', () => {
    expect(
      cpredSheetSenses({
        weapons: [row({ sightOn: 'night' }), knife()],
        drawnWeaponRowIds: ['w2'],
        visionMode: 'thermal',
      }),
    ).toEqual({ night: false, thermal: false });
  });
});

describe('kary za ciemność przy ataku wg trybu', () => {
  it('chrom zeruje w noktowizji i termowizji, w zwykłym nie', () => {
    expect(cpredSeesThroughObscurement({ cyberware: OWL_EYE }, row(), [])).toBe(false);
    expect(
      cpredSeesThroughObscurement({ cyberware: OWL_EYE, visionMode: 'night' }, row(), []),
    ).toBe(true);
    expect(
      cpredSeesThroughObscurement({ cyberware: OWL_EYE, visionMode: 'thermal' }, row(), []),
    ).toBe(true);
  });

  it('celownik zeruje tylko w swoim trybie i tylko na swojej broni', () => {
    const lit = row({ sightOn: 'night' });
    expect(cpredSeesThroughObscurement({ visionMode: 'night' }, lit, [NIGHT_SIGHT])).toBe(true);
    expect(cpredSeesThroughObscurement({ visionMode: 'thermal' }, lit, [NIGHT_SIGHT])).toBe(false);
    const hot = row({ sightOn: 'thermal' });
    expect(cpredSeesThroughObscurement({ visionMode: 'thermal' }, hot, [THERMAL_SIGHT])).toBe(true);
    expect(cpredSeesThroughObscurement({ visionMode: 'night' }, hot, [THERMAL_SIGHT])).toBe(false);
    // Gogle zerują z każdej broni, w swoim trybie.
    const gear = [{ name: 'Gogle termowizyjne', qty: 1, connected: true }];
    expect(cpredSeesThroughObscurement({ gear, visionMode: 'thermal' }, row(), [])).toBe(true);
    expect(cpredSeesThroughObscurement({ gear, visionMode: 'night' }, row(), [])).toBe(false);
    expect(cpredSeesThroughObscurement({}, lit, [NIGHT_SIGHT])).toBe(false);
    expect(cpredSeesThroughObscurement({ visionMode: 'night' }, row(), [NIGHT_SIGHT])).toBe(false);
    expect(cpredSeesThroughObscurement({ visionMode: 'night' }, lit, [])).toBe(false);
  });
});

describe('NPC i urządzenie włączają optykę same (etap 86)', () => {
  const NIGHT = [{ name: 'Gogle noktowizyjne', qty: 1, connected: true }];
  const THERMAL = [{ name: 'Gogle termowizyjne', qty: 1, connected: true }];

  it('bez wyboru MG patrzy najlepszym trybem: termowizja przed noktowizją', () => {
    const auto = { auto: true };
    expect(cpredCurrentVisionMode({}, ['normal', 'night', 'thermal'], auto)).toBe('thermal');
    expect(cpredCurrentVisionMode({}, ['normal', 'night'], auto)).toBe('night');
    expect(cpredCurrentVisionMode({}, ['normal'], auto)).toBe('normal');
    // Postać gracza — dalej zwykłe, dopóki sama nie wybierze.
    expect(cpredCurrentVisionMode({}, ['normal', 'night', 'thermal'])).toBe('normal');
  });

  it('wybór MG wygrywa, także „zwykłe”, a tryb bez źródła wraca do samoczynnego', () => {
    const auto = { auto: true };
    const all = ['normal', 'night', 'thermal'] as const;
    expect(cpredCurrentVisionMode({ visionMode: 'normal' }, all, auto)).toBe('normal');
    expect(cpredCurrentVisionMode({ visionMode: 'night' }, all, auto)).toBe('night');
    expect(cpredCurrentVisionMode({ visionMode: 'thermal' }, ['normal', 'night'], auto)).toBe(
      'night',
    );
  });

  it('zmysły: gogle, celownik z katalogu i urządzenie, które termowizji nie ma nigdy', () => {
    const auto = { auto: true };
    expect(cpredSheetSenses({ gear: NIGHT }, auto)).toEqual({ night: true, thermal: false });
    expect(cpredSheetSenses({}, auto, ['thermal'])).toEqual({ night: false, thermal: true });
    expect(cpredSheetSenses({ gear: THERMAL }, { auto: true, device: true })).toEqual({
      night: true,
      thermal: false,
    });
    expect(cpredSheetSenses({ gear: NIGHT })).toEqual({ night: false, thermal: false });
  });

  it('strzał bez kary za ciemność: czym NPC patrzy, tym celuje', () => {
    const auto = { auto: true };
    const device = { auto: true, device: true };
    expect(cpredSeesThroughObscurement({}, row(), [], auto)).toBe(false);
    expect(cpredSeesThroughObscurement({ gear: NIGHT }, row(), [], auto)).toBe(true);
    expect(cpredSeesThroughObscurement({}, row(), [NIGHT_SIGHT], auto)).toBe(true);
    expect(cpredSeesThroughObscurement({ visionMode: 'normal' }, row(), [NIGHT_SIGHT], auto)).toBe(
      false,
    );
    expect(cpredSeesThroughObscurement({}, row(), [], device)).toBe(true);
    expect(cpredSeesThroughObscurement({ visionMode: 'normal' }, row(), [], device)).toBe(false);
    // Jasna scena: urządzenie optyki nie włącza.
    expect(cpredSeesThroughObscurement({}, row(), [], { device: true })).toBe(false);
  });

  it('rządek drona na belce MG: zwykłe i noktowizja, włączona, w stożku 90°', () => {
    const slots = (sight: { device?: boolean; auto?: boolean }) =>
      hotbarSlotsFor({
        sheet: { weapons: [] },
        resolve: () => null,
        sight,
        statuses: [],
        turn: null,
        isGm: true,
      }).find((entry) => entry.kind === 'vision');
    const dark = slots({ device: true, auto: true });
    expect(dark).toMatchObject({ mode: 'night' });
    expect(dark?.kind === 'vision' && dark.options.map((option) => option.mode)).toEqual([
      'normal',
      'night',
    ]);
    expect(dark?.hint).toContain('90°');
    expect(slots({ device: true })).toMatchObject({ mode: 'normal' });
  });
});

describe('rządek „Wzrok” w belce', () => {
  const bar = (
    weapon: CpredWeaponRow,
    resolved: ResolvedWeapon = defender,
    drawn = ['w1'],
    extra: { cyberware?: typeof OWL_EYE; visionMode?: 'night' | 'thermal' } = {},
  ) =>
    hotbarSlotsFor({
      sheet: { weapons: [weapon, knife()], drawnWeaponRowIds: drawn, ...extra },
      resolve: (id) =>
        id === 'weapon.knife' ? { ...pistol, melee: true, magazine: null } : resolved,
      attachments: lookup,
      statuses: [],
      turn: null,
      isGm: false,
    });

  it('broń z oboma celownikami (Starshot) daje darmowy rządek z trzema trybami', () => {
    const starshot = {
      ...pistol,
      builtInAttachmentIds: ['attachment.night-sight', 'attachment.thermal-sight'],
    };
    const slot = bar(row(), starshot).find((entry) => entry.kind === 'vision');
    expect(slot).toMatchObject({
      kind: 'vision',
      id: 'vision',
      icon: 'plain-sight',
      mode: 'normal',
      cost: 'free',
      disabled: null,
      label: 'Wzrok: Zwykłe widzenie',
    });
    expect(slot?.kind === 'vision' && slot.options).toEqual([
      expect.objectContaining({ mode: 'normal', icon: 'plain-sight', label: 'Zwykłe widzenie' }),
      expect.objectContaining({ mode: 'night', icon: 'night-vision', label: 'Noktowizja' }),
      expect.objectContaining({ mode: 'thermal', icon: 'thermal-vision', label: 'Termowizja' }),
    ]);
    const on = bar(row({ sightOn: 'night' }), defender, ['w1'], { visionMode: 'night' });
    expect(on.find((entry) => entry.kind === 'vision')).toMatchObject({
      mode: 'night',
      icon: 'night-vision',
      label: 'Wzrok: Noktowizja',
    });
    const hot = bar(row({ sightOn: 'thermal' }), starshot, ['w1'], { visionMode: 'thermal' });
    expect(hot.find((entry) => entry.kind === 'vision')).toMatchObject({
      mode: 'thermal',
      icon: 'thermal-vision',
      label: 'Wzrok: Termowizja',
    });
  });

  it('Midnight Defender ma na rządku tylko noktowizję, celownik termowizyjny — termowizję', () => {
    const modes = (slots: ReturnType<typeof bar>) => {
      const slot = slots.find((entry) => entry.kind === 'vision');
      return slot?.kind === 'vision' ? slot.options.map((option) => option.mode) : [];
    };
    expect(modes(bar(row()))).toEqual(['normal', 'night']);
    const thermal = row({ attachmentIds: ['attachment.thermal-sight'] });
    expect(modes(bar(thermal, pistol))).toEqual(['normal', 'thermal']);
    // Zapisana termowizja na Defenderze pokazuje się jako zwykłe widzenie.
    const stale = bar(row(), defender, ['w1'], { visionMode: 'thermal' });
    expect(stale.find((entry) => entry.kind === 'vision')).toMatchObject({ mode: 'normal' });
  });

  it('cyberoko daje trzy tryby — także bez broni z noktowizorem', () => {
    const night = bar(row(), pistol, ['w1'], { cyberware: OWL_EYE, visionMode: 'night' });
    expect(night.find((entry) => entry.kind === 'vision')).toMatchObject({ mode: 'night' });
    const thermal = bar(row(), pistol, ['w1'], { cyberware: OWL_EYE, visionMode: 'thermal' });
    expect(thermal.find((entry) => entry.kind === 'vision')).toMatchObject({
      mode: 'thermal',
      icon: 'thermal-vision',
    });
  });

  it('dołożony celownik noktowizyjny też daje rządek', () => {
    const slots = bar(row({ attachmentIds: ['attachment.night-sight'] }), pistol);
    expect(slots.some((entry) => entry.kind === 'vision')).toBe(true);
  });

  it('bez noktowizora w rękach i bez chromu rządka nie ma', () => {
    expect(bar(row(), pistol).some((entry) => entry.kind === 'vision')).toBe(false);
    expect(bar(row(), defender, ['w2']).some((entry) => entry.kind === 'vision')).toBe(false);
  });

  it('noktowizja zapisana przy schowanej broni pokazuje się jako zwykłe', () => {
    const away = bar(row({ sightOn: 'night' }), defender, ['w2'], { visionMode: 'night' });
    expect(away.some((entry) => entry.kind === 'vision')).toBe(false);
    const owl = bar(row(), defender, ['w2'], { cyberware: OWL_EYE, visionMode: 'thermal' });
    expect(owl.find((entry) => entry.kind === 'vision')).toMatchObject({ mode: 'thermal' });
  });

  it('wydana Akcja rządka nie blokuje — przełączenie nic nie kosztuje', () => {
    const slots = hotbarSlotsFor({
      sheet: { weapons: [row()], drawnWeaponRowIds: ['w1'] },
      resolve: () => defender,
      attachments: lookup,
      statuses: [],
      turn: { actionSpent: true, moveLeft: 0, moveMax: 6 } as never,
      isGm: false,
    });
    expect(slots.find((entry) => entry.kind === 'vision')?.disabled).toBeNull();
  });

  it('w grupach stoi sam, a nie przy broni', () => {
    const groups = cpredHotbarGroups(cpredHotbarInHand(bar(row())).slots);
    expect(groups.find((group) => group.id === 'vision')?.kind).toBe('vision');
  });
});

describe('flaga na wierszu broni i tryb na karcie', () => {
  it('tryb wzroku przechodzi przez walidację karty, a nieznany odpada', () => {
    const registry = buildCpredRegistry({ skills: [] }, { roles: [] });
    const ok = validateCharacterDataPatch({ visionMode: 'thermal' }, registry);
    if (!ok.ok) throw new Error('patch');
    expect(ok.patch.visionMode).toBe('thermal');
    // Etap 86: „zwykłe” wybrane przez MG NPC-owi to wybór, nie brak wyboru.
    const off = validateCharacterDataPatch({ visionMode: 'normal' }, registry);
    if (!off.ok) throw new Error('patch');
    expect(off.patch.visionMode).toBe('normal');
    const junk = validateCharacterDataPatch({ visionMode: 'x-ray' }, registry);
    if (!junk.ok) throw new Error('patch');
    expect(junk.patch.visionMode).toBeUndefined();
  });

  it('flaga przechodzi przez walidację karty', () => {
    const registry = buildCpredRegistry({ skills: [] }, { roles: [] });
    const result = validateCharacterDataPatch({ weapons: [row({ sightOn: 'night' })] }, registry);
    if (!result.ok) throw new Error('patch');
    expect(result.patch.weapons?.[0]?.sightOn).toBe('night');
  });

  it('gracz nie włącza jej łatą karty — tylko serwer z trybem wzroku', () => {
    const current = { weapons: [row()], armor: [], gear: [], cyberware: [] };
    expect(cpredPlayerItemPatchProblem(current, { weapons: [row({ sightOn: 'night' })] })).toBe(
      'ITEM_LOCKED',
    );
    // Łata, która zostawia flagę, jaka była, przechodzi.
    const lit = { ...current, weapons: [row({ sightOn: 'night' })] };
    expect(
      cpredPlayerItemPatchProblem(lit, { weapons: [row({ sightOn: 'night', notes: 'x' })] }),
    ).toBeNull();
  });

  it('broń oddana z ręki ląduje u odbiorcy z wyłączonym noktowizorem', () => {
    const source = { weapons: [row({ sightOn: 'night' })], armor: [], gear: [], cyberware: [] };
    const result = cpredTakeRows(source, [{ list: 'weapons', rowId: 'w1' }]);
    if (!result.ok) throw new Error(result.error);
    expect((result.taken[0]!.row as CpredWeaponRow).sightOn).toBeUndefined();
  });
});
