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
import { cpredSheetSenses, cpredSheetWeaponNightSight } from './nightsight.js';

/**
 * Noktowizor broni w ręku (zlecenie MG z 29.11.2026): włącznik na wierszu
 * broni, działa tylko w rękach, daje noktowizję na mapie, a z planera ataku —
 * zerowanie kar za ciemność (testy przy `attacks.test.ts` › „dodatki do broni”).
 */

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

describe('cpredSheetSenses — noktowizja z broni w rękach', () => {
  it('włączony noktowizor broni w rękach daje noktowizję, bez termowizji', () => {
    const sheet = { weapons: [row({ nightSightOn: true })], drawnWeaponRowIds: ['w1'] };
    expect(cpredSheetSenses(sheet)).toEqual({ night: true, thermal: false });
  });

  it('wyłączony nie daje niczego', () => {
    expect(cpredSheetSenses({ weapons: [row()], drawnWeaponRowIds: ['w1'] })).toEqual({
      night: false,
      thermal: false,
    });
  });

  it('schowana broń nie patrzy, choć włącznik pamięta „włączony”', () => {
    const weapons = [row({ nightSightOn: true }), knife()];
    expect(cpredSheetWeaponNightSight({ weapons, drawnWeaponRowIds: ['w2'] })).toBe(false);
    expect(cpredSheetWeaponNightSight({ weapons, drawnWeaponRowIds: [] })).toBe(false);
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

  it('chrom w oku dalej daje oba zmysły, z bronią czy bez', () => {
    const owl = {
      cyberware: [{ name: 'Widzenie w ciemności/podczerwieni/UV' }],
      weapons: [row()],
    };
    expect(cpredSheetSenses(owl)).toEqual({ night: true, thermal: true });
    expect(cpredSheetSenses({ cyberware: owl.cyberware })).toEqual({ night: true, thermal: true });
  });
});

describe('włącznik na pasku akcji', () => {
  const bar = (weapon: CpredWeaponRow, resolved: ResolvedWeapon = defender, drawn = ['w1']) =>
    hotbarSlotsFor({
      sheet: { weapons: [weapon, knife()], drawnWeaponRowIds: drawn },
      resolve: (id) =>
        id === 'weapon.knife' ? { ...pistol, melee: true, magazine: null } : resolved,
      attachments: lookup,
      statuses: [],
      turn: null,
      isGm: false,
    });

  it('broń z wbudowanym noktowizorem w rękach ma darmowy włącznik', () => {
    const slot = bar(row()).find((entry) => entry.kind === 'night-sight');
    expect(slot).toMatchObject({
      kind: 'night-sight',
      id: 'night-sight:w1',
      icon: 'night-vision',
      weaponRowId: 'w1',
      on: false,
      cost: 'free',
      disabled: null,
      label: 'Włącz noktowizor: Gunmart Midnight Defender',
    });
    const on = bar(row({ nightSightOn: true })).find((entry) => entry.kind === 'night-sight');
    expect(on).toMatchObject({ on: true, label: 'Wyłącz noktowizor: Gunmart Midnight Defender' });
  });

  it('dołożony celownik noktowizyjny też ma włącznik', () => {
    const slots = bar(row({ attachmentIds: ['attachment.night-sight'] }), pistol);
    expect(slots.some((entry) => entry.kind === 'night-sight')).toBe(true);
  });

  it('broń bez noktowizora i broń schowana włącznika nie mają', () => {
    expect(bar(row(), pistol).some((entry) => entry.kind === 'night-sight')).toBe(false);
    expect(bar(row(), defender, ['w2']).some((entry) => entry.kind === 'night-sight')).toBe(false);
  });

  it('wydana Akcja włącznika nie blokuje — przełączenie nic nie kosztuje', () => {
    const slots = hotbarSlotsFor({
      sheet: { weapons: [row()], drawnWeaponRowIds: ['w1'] },
      resolve: () => defender,
      attachments: lookup,
      statuses: [],
      turn: { actionSpent: true, moveLeft: 0, moveMax: 6 } as never,
      isGm: false,
    });
    expect(slots.find((entry) => entry.kind === 'night-sight')?.disabled).toBeNull();
  });

  it('w grupach stoi jako narzędzie broni i znika z nią, gdy broń wychodzi z rąk', () => {
    const groups = cpredHotbarGroups(cpredHotbarInHand(bar(row())).slots);
    expect(groups.map((group) => group.id)).toContain('night-sight:w1');
    const slots = bar(row()).map((entry) =>
      entry.kind === 'weapon' && entry.weaponRowId === 'w1' ? { ...entry, outOfHand: true } : entry,
    );
    expect(cpredHotbarInHand(slots).slots.some((entry) => entry.kind === 'night-sight')).toBe(
      false,
    );
  });
});

describe('flaga na wierszu broni', () => {
  it('przechodzi przez walidację karty', () => {
    const registry = buildCpredRegistry({ skills: [] }, { roles: [] });
    const result = validateCharacterDataPatch({ weapons: [row({ nightSightOn: true })] }, registry);
    if (!result.ok) throw new Error('patch');
    expect(result.patch.weapons?.[0]?.nightSightOn).toBe(true);
  });

  it('gracz nie włącza jej łatą karty — tylko zdarzeniem', () => {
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
