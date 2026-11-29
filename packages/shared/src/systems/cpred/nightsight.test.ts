import { describe, expect, it } from 'vitest';
import type { CpredAttachmentProfile } from './attachments.js';
import {
  buildCpredRegistry,
  validateCharacterDataPatch,
  type CpredWeaponRow,
} from './character.js';
import type { ResolvedWeapon } from './compendium.js';
import { cpredHotbarGroups, cpredHotbarInHand, hotbarSlotsFor } from './hotbar.js';
import { cpredTakeRows } from './inventory.js';
import { cpredPlayerItemPatchProblem } from './itemlocks.js';
import {
  cpredEffectiveVisionMode,
  cpredNextVisionMode,
  cpredSeesThroughObscurement,
  cpredSheetSenses,
  cpredSheetWeaponNightSight,
  cpredStoredVisionMode,
  cpredVisionModesAvailable,
} from './nightsight.js';

/**
 * Tryb wzroku i noktowizor broni w ręku (zlecenia MG z 29.11.2026): kafel
 * „Wzrok” przełącza zwykłe / noktowizję / termowizję, noktowizor daje oba
 * tryby i działa tylko w rękach, a z planera ataku — zerowanie kar za ciemność (testy przy
 * `attacks.test.ts` › „dodatki do broni”).
 */

const OWL_EYE = [{ name: 'Widzenie w ciemności/podczerwieni/UV' }];

const NIGHT_SIGHT: CpredAttachmentProfile = {
  id: 'attachment.night-sight',
  name: 'Celownik noktowizyjny',
  fit: {},
  ignoresObscurement: true,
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

const lookup = { catalogue: [NIGHT_SIGHT], weaponTypeById: new Map() };

describe('tryby wzroku', () => {
  it('brak pola i śmieć to zwykłe widzenie', () => {
    expect(cpredStoredVisionMode({})).toBe('normal');
    expect(cpredStoredVisionMode({ visionMode: 'x-ray' })).toBe('normal');
    expect(cpredStoredVisionMode({ visionMode: 'thermal' })).toBe('thermal');
  });

  it('dostępne: zwykłe zawsze, noktowizja i termowizja z chromu albo broni', () => {
    expect(cpredVisionModesAvailable({}, false)).toEqual(['normal']);
    expect(cpredVisionModesAvailable({}, true)).toEqual(['normal', 'night', 'thermal']);
    expect(cpredVisionModesAvailable({ cyberware: OWL_EYE }, false)).toEqual([
      'normal',
      'night',
      'thermal',
    ]);
  });

  it('kafel przechodzi po kolei i pomija tryby bez źródła', () => {
    const all = ['normal', 'night', 'thermal'] as const;
    expect(cpredNextVisionMode('normal', all)).toBe('night');
    expect(cpredNextVisionMode('night', all)).toBe('thermal');
    expect(cpredNextVisionMode('thermal', all)).toBe('normal');
    expect(cpredNextVisionMode('night', ['normal', 'night'])).toBe('normal');
    expect(cpredNextVisionMode('normal', ['normal', 'thermal'])).toBe('thermal');
  });

  it('zapisany tryb bez źródła działa jak zwykły', () => {
    expect(cpredEffectiveVisionMode('thermal', ['normal', 'night'])).toBe('normal');
    expect(cpredEffectiveVisionMode('night', ['normal', 'night'])).toBe('night');
  });
});

describe('cpredSheetSenses — tryb wzroku z karty', () => {
  it('noktowizja i termowizja z noktowizora broni w rękach — rozłączne', () => {
    const sheet = {
      weapons: [row({ nightSightOn: true })],
      drawnWeaponRowIds: ['w1'],
      visionMode: 'night',
    };
    expect(cpredSheetSenses(sheet)).toEqual({ night: true, thermal: false });
    expect(cpredSheetSenses({ ...sheet, visionMode: 'thermal' })).toEqual({
      night: false,
      thermal: true,
    });
  });

  it('zwykły tryb nie daje niczego, nawet z flagą na broni', () => {
    const sheet = { weapons: [row({ nightSightOn: true })], drawnWeaponRowIds: ['w1'] };
    expect(cpredSheetSenses(sheet)).toEqual({ night: false, thermal: false });
  });

  it('schowana broń nie patrzy, choć flaga pamięta „włączony”', () => {
    const weapons = [row({ nightSightOn: true }), knife()];
    expect(cpredSheetWeaponNightSight({ weapons, drawnWeaponRowIds: ['w2'] })).toBe(false);
    expect(cpredSheetWeaponNightSight({ weapons, drawnWeaponRowIds: [] })).toBe(false);
    expect(cpredSheetSenses({ weapons, drawnWeaponRowIds: [], visionMode: 'night' })).toEqual({
      night: false,
      thermal: false,
    });
    // Po ponownym dobyciu działa od razu.
    expect(cpredSheetWeaponNightSight({ weapons, drawnWeaponRowIds: ['w1'] })).toBe(true);
  });

  it('karta, której nikt nie pytał, trzyma pierwszą broń — także z noktowizorem', () => {
    expect(cpredSheetWeaponNightSight({ weapons: [row({ nightSightOn: true }), knife()] })).toBe(
      true,
    );
    expect(cpredSheetWeaponNightSight({ weapons: [knife(), row({ nightSightOn: true })] })).toBe(
      false,
    );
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

  it('termowizja bez cyberoka i bez noktowizora w rękach nie działa', () => {
    expect(
      cpredSheetSenses({
        weapons: [row({ nightSightOn: true }), knife()],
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

  it('noktowizor broni zeruje w noktowizji i termowizji, tylko na swojej broni', () => {
    const lit = row({ nightSightOn: true });
    expect(cpredSeesThroughObscurement({ visionMode: 'night' }, lit, [NIGHT_SIGHT])).toBe(true);
    expect(cpredSeesThroughObscurement({ visionMode: 'thermal' }, lit, [NIGHT_SIGHT])).toBe(true);
    expect(cpredSeesThroughObscurement({}, lit, [NIGHT_SIGHT])).toBe(false);
    expect(cpredSeesThroughObscurement({ visionMode: 'night' }, row(), [NIGHT_SIGHT])).toBe(false);
    expect(cpredSeesThroughObscurement({ visionMode: 'night' }, lit, [])).toBe(false);
  });
});

describe('kafel „Wzrok” na pasku akcji', () => {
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

  it('broń z wbudowanym noktowizorem w rękach daje darmowy kafel z trzema trybami', () => {
    expect(bar(row()).find((entry) => entry.kind === 'vision')).toMatchObject({
      kind: 'vision',
      id: 'vision',
      icon: 'plain-sight',
      mode: 'normal',
      next: 'night',
      cost: 'free',
      disabled: null,
      label: 'Wzrok: Zwykłe widzenie',
    });
    const on = bar(row({ nightSightOn: true }), defender, ['w1'], { visionMode: 'night' });
    expect(on.find((entry) => entry.kind === 'vision')).toMatchObject({
      mode: 'night',
      next: 'thermal',
      icon: 'night-vision',
      label: 'Wzrok: Noktowizja',
    });
    const hot = bar(row({ nightSightOn: true }), defender, ['w1'], { visionMode: 'thermal' });
    expect(hot.find((entry) => entry.kind === 'vision')).toMatchObject({
      mode: 'thermal',
      next: 'normal',
      icon: 'thermal-vision',
      label: 'Wzrok: Termowizja',
    });
  });

  it('cyberoko daje trzy tryby — także bez broni z noktowizorem', () => {
    const night = bar(row(), pistol, ['w1'], { cyberware: OWL_EYE, visionMode: 'night' });
    expect(night.find((entry) => entry.kind === 'vision')).toMatchObject({
      mode: 'night',
      next: 'thermal',
    });
    const thermal = bar(row(), pistol, ['w1'], { cyberware: OWL_EYE, visionMode: 'thermal' });
    expect(thermal.find((entry) => entry.kind === 'vision')).toMatchObject({
      mode: 'thermal',
      next: 'normal',
      icon: 'thermal-vision',
    });
  });

  it('dołożony celownik noktowizyjny też daje kafel', () => {
    const slots = bar(row({ attachmentIds: ['attachment.night-sight'] }), pistol);
    expect(slots.some((entry) => entry.kind === 'vision')).toBe(true);
  });

  it('bez noktowizora w rękach i bez chromu kafla nie ma', () => {
    expect(bar(row(), pistol).some((entry) => entry.kind === 'vision')).toBe(false);
    expect(bar(row(), defender, ['w2']).some((entry) => entry.kind === 'vision')).toBe(false);
  });

  it('noktowizja zapisana przy schowanej broni pokazuje się jako zwykłe', () => {
    const away = bar(row({ nightSightOn: true }), defender, ['w2'], { visionMode: 'night' });
    expect(away.some((entry) => entry.kind === 'vision')).toBe(false);
    const owl = bar(row(), defender, ['w2'], { cyberware: OWL_EYE, visionMode: 'thermal' });
    expect(owl.find((entry) => entry.kind === 'vision')).toMatchObject({ mode: 'thermal' });
  });

  it('wydana Akcja kafla nie blokuje — przełączenie nic nie kosztuje', () => {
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
    const junk = validateCharacterDataPatch({ visionMode: 'normal' }, registry);
    if (!junk.ok) throw new Error('patch');
    expect(junk.patch.visionMode).toBeUndefined();
  });

  it('flaga przechodzi przez walidację karty', () => {
    const registry = buildCpredRegistry({ skills: [] }, { roles: [] });
    const result = validateCharacterDataPatch({ weapons: [row({ nightSightOn: true })] }, registry);
    if (!result.ok) throw new Error('patch');
    expect(result.patch.weapons?.[0]?.nightSightOn).toBe(true);
  });

  it('gracz nie włącza jej łatą karty — tylko serwer z trybem wzroku', () => {
    const current = { weapons: [row()], armor: [], gear: [], cyberware: [] };
    expect(cpredPlayerItemPatchProblem(current, { weapons: [row({ nightSightOn: true })] })).toBe(
      'ITEM_LOCKED',
    );
    // Łata, która zostawia flagę, jaka była, przechodzi.
    const lit = { ...current, weapons: [row({ nightSightOn: true })] };
    expect(
      cpredPlayerItemPatchProblem(lit, { weapons: [row({ nightSightOn: true, notes: 'x' })] }),
    ).toBeNull();
  });

  it('broń oddana z ręki ląduje u odbiorcy z wyłączonym noktowizorem', () => {
    const source = { weapons: [row({ nightSightOn: true })], armor: [], gear: [], cyberware: [] };
    const result = cpredTakeRows(source, [{ list: 'weapons', rowId: 'w1' }]);
    if (!result.ok) throw new Error(result.error);
    expect((result.taken[0]!.row as CpredWeaponRow).nightSightOn).toBeUndefined();
  });
});
