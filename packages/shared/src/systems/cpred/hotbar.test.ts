import { describe, expect, it } from 'vitest';
import {
  cpredFireModes,
  cpredHotbarGroups,
  cpredHotbarInHand,
  cpredWeaponIcon,
  cpredWeaponModeSlot,
  cpredWeaponOptions,
  cpredActionRefusal,
  cpredTurnExhausted,
  cpredTurnRefusalInput,
  hotbarSlotsFor,
  CPRED_SNEAK_GM_REFUSAL,
  CPRED_SNEAK_STOP_LABEL,
  type CpredHotbarInput,
  type CpredHotbarWeaponSlot,
} from './hotbar.js';
import { CPRED_HOLSTERED_REFUSAL, CPRED_JAM_REFUSAL } from './attacks.js';
import type { ResolvedWeapon, WeaponTypeDefinition } from './compendium.js';
import type { CpredAttachmentProfile } from './attachments.js';
import type { CpredAmmoProfile } from './ammo.js';
import { CPRED_SHIELD_TWO_HANDED_REFUSAL, type CpredWeaponRow } from './character.js';
import { STATIST_WEAPON_ROW_ID } from './statist.js';
import {
  CPRED_ACTION_COMBAT_AWARENESS,
  CPRED_ACTION_FIELD_REPAIR,
  CPRED_ACTION_HOLD,
  CPRED_ACTION_JUMP,
  CPRED_ACTION_MOVE,
  CPRED_ACTION_RUN,
  CPRED_ACTION_SCANNER,
  CPRED_ACTION_SNEAK,
  CPRED_ACTION_STABILIZE,
  CPRED_ACTION_RELOAD,
  CPRED_ACTION_STAND_UP,
  cpredTurnBudget,
  freshCpredTurn,
  spendCpredTurn,
  type CpredTurnSpend,
  type CpredTurnState,
} from './turn.js';

/**
 * Stage 16f: the action bar is generated from what the token can do, so the
 * only thing worth testing is that generation — which weapon becomes how many
 * slots, and which of them are already refused before anybody clicks.
 */

const pistol: ResolvedWeapon = {
  damage: '3k6',
  magazine: 12,
  rof: 2,
  hands: 1,
  concealable: true,
  attachmentSlots: 3,
  skillId: 'handgun',
  rangeDv: [13, 15, 20, 25, 30, 30, null, null],
  melee: false,
};

const smg: ResolvedWeapon = {
  ...pistol,
  magazine: 30,
  autofire: { max: 3, rangeDv: [13, 15, 20, 25, 30, 30, null, null] },
  suppressive: true,
};

const knife: ResolvedWeapon = { ...pistol, magazine: null, melee: true, rangeDv: undefined };

function weaponRow(overrides: Partial<CpredWeaponRow> = {}): CpredWeaponRow {
  return {
    id: 'row-1',
    name: 'Ciężki pistolet',
    damage: '3k6',
    ammoCurrent: 8,
    ammoMax: 12,
    ammoType: 'Pistoletowa',
    rof: '2',
    notes: '',
    compendiumId: 'weapon.heavy-pistol',
    ...overrides,
  } as CpredWeaponRow;
}

function input(overrides: Partial<CpredHotbarInput> = {}): CpredHotbarInput {
  return {
    sheet: { weapons: [weaponRow()] },
    resolve: () => pistol,
    statuses: [],
    turn: null,
    isGm: false,
    ...overrides,
  };
}

const weaponSlots = (slots: ReturnType<typeof hotbarSlotsFor>): CpredHotbarWeaponSlot[] =>
  slots.filter((slot): slot is CpredHotbarWeaponSlot => slot.kind === 'weapon');

describe('cpredWeaponOptions — jedno ramię od etapu 38a: wiersze karty', () => {
  it('reads the sheet rows when there is a sheet', () => {
    const options = cpredWeaponOptions(
      { weapons: [weaponRow(), weaponRow({ id: 'row-2', name: 'Maczeta', ammoMax: 0 })] },
      () => pistol,
    );
    expect(options.map((option) => option.name)).toEqual(['Ciężki pistolet', 'Maczeta']);
    expect(options[0]!.ammo).toEqual({ current: 8, max: 12 });
    // A weapon that counts no rounds gets no magazine badge at all.
    expect(options[1]!.ammo).toBeNull();
  });

  it('czyta broń figury ostatystykowanej szybkim edytorem jak każdą inną (38a)', () => {
    const options = cpredWeaponOptions(
      {
        weapons: [
          weaponRow({
            id: STATIST_WEAPON_ROW_ID,
            name: 'Obrzyn',
            ammoCurrent: 1,
            ammoMax: 2,
          }),
        ],
      },
      () => pistol,
    );
    expect(options).toHaveLength(1);
    expect(options[0]!.name).toBe('Obrzyn');
    expect(options[0]!.ammo).toEqual({ current: 1, max: 2 });
  });

  it('gives an unstatted token nothing to shoot with', () => {
    expect(cpredWeaponOptions(null, () => pistol)).toEqual([]);
  });

  it('niepytana karta trzyma pierwszą broń, resztę gasi do zamiany (29.10.2026)', () => {
    const options = cpredWeaponOptions(
      { weapons: [weaponRow(), weaponRow({ id: 'row-2', name: 'Maczeta', ammoMax: 0 })] },
      () => pistol,
    );
    expect(options[0]!.notDrawn).toBeUndefined();
    expect(options[1]!.notDrawn).toBe('swap');
  });

  it('gasi broń spoza rąk do zamiany, gdy w ręku jest inna (etap 41, 29.10.2026)', () => {
    const options = cpredWeaponOptions(
      {
        weapons: [weaponRow(), weaponRow({ id: 'row-2', name: 'Maczeta', ammoMax: 0 })],
        drawnWeaponRowIds: ['row-2'],
      },
      () => pistol,
    );
    // Jedna broń w rękach: pistolet obok maczety już się nie mieści.
    expect(options[0]!.notDrawn).toBe('swap');
    expect(options[1]!.notDrawn).toBeUndefined();
  });

  it('granatu nie gasi nigdy — rzuca się nim bez dobywania (29.10.2026)', () => {
    const grenade = { ...pistol, thrown: true, ammoPatterns: ['grenade' as const] };
    const options = cpredWeaponOptions(
      {
        weapons: [
          weaponRow(),
          weaponRow({ id: 'row-2', name: 'Granat', compendiumId: 'weapon.grenade', ammoMax: 0 }),
        ],
        drawnWeaponRowIds: [],
      },
      (id) => (id === 'weapon.grenade' ? grenade : pistol),
    );
    expect(options[0]!.notDrawn).toBe('holstered');
    expect(options[1]!.notDrawn).toBeUndefined();
  });
});

describe('broń spoza rąk na pasku akcji (etap 41, zdania z 13.09)', () => {
  it('przy pustych rękach każe dobyć, a nie chować', () => {
    const slots = hotbarSlotsFor(
      input({ sheet: { weapons: [weaponRow()], drawnWeaponRowIds: [] } }),
    );
    const weapons = weaponSlots(slots);
    expect(weapons.length).toBeGreaterThan(0);
    for (const slot of weapons) expect(slot.disabled).toBe(CPRED_HOLSTERED_REFUSAL);
  });

  it('znaczy broń spoza rąk osobno od przejściowych odmów (25.09)', () => {
    // Pasek zdejmuje z kursora tylko broń, która wyszła z rąk — pusty magazynek
    // też szarzeje slot, ale gracz ma wtedy przeładować, a nie zmienić broń.
    const holstered = weaponSlots(
      hotbarSlotsFor(input({ sheet: { weapons: [weaponRow()], drawnWeaponRowIds: [] } })),
    );
    expect(holstered.every((slot) => slot.outOfHand)).toBe(true);
    const empty = weaponSlots(
      hotbarSlotsFor(input({ sheet: { weapons: [weaponRow({ ammoCurrent: 0 })] } })),
    );
    expect(empty[0]!.disabled).not.toBeNull();
    expect(empty.every((slot) => !slot.outOfHand)).toBe(true);
  });
});

describe('cpredHotbarInHand — na pasku tylko broń w rękach (02.11.2026)', () => {
  const twoGuns = (drawn: string[]) =>
    hotbarSlotsFor(
      input({
        sheet: {
          weapons: [weaponRow(), weaponRow({ id: 'row-2', name: 'Drugi pistolet' })],
          drawnWeaponRowIds: drawn,
        },
      }),
    );

  it('zdejmuje schowaną broń razem z jej przeładowaniem', () => {
    const { slots, holstered } = cpredHotbarInHand(twoGuns(['row-2']));
    const weaponRows = new Set(weaponSlots(slots).map((slot) => slot.weaponRowId));
    expect([...weaponRows]).toEqual(['row-2']);
    expect(slots.filter((slot) => slot.kind === 'reload').map((slot) => slot.id)).toEqual([
      'reload:row-2',
    ]);
    expect(holstered).toEqual(['Ciężki pistolet']);
    // Akcje z katalogu zostają.
    expect(slots.some((slot) => slot.kind === 'action')).toBe(true);
  });

  it('pierwsza na pasku jest broń w ręku, a nie schowana', () => {
    const groups = cpredHotbarGroups(cpredHotbarInHand(twoGuns(['row-2'])).slots);
    const first = groups[0]!;
    expect(first.kind).toBe('weapon');
    expect(first.kind === 'weapon' && first.weaponRowId).toBe('row-2');
  });

  it('przy pustych rękach nie zostaje żadna broń, ale zostaje lista schowanych', () => {
    const { slots, holstered } = cpredHotbarInHand(twoGuns([]));
    expect(weaponSlots(slots)).toEqual([]);
    expect(holstered).toEqual(['Ciężki pistolet', 'Drugi pistolet']);
  });

  it('nie rusza paska, gdy wszystko jest w rękach', () => {
    const all = hotbarSlotsFor(input());
    const { slots, holstered } = cpredHotbarInHand(all);
    expect(slots).toEqual(all);
    expect(holstered).toEqual([]);
  });
});

describe('broń dwuręczna przy tarczy na pasku akcji (10.10.2026)', () => {
  const shield = {
    id: 's1',
    name: 'Tarcza kuloodporna',
    notes: '',
    sp: 10,
    spCurrent: 10,
    location: 'shield' as const,
  };

  it('gasi broń dwuręczną, jednoręczną zostawia', () => {
    const options = cpredWeaponOptions(
      {
        weapons: [weaponRow({ compendiumId: 'weapon.rifle' }), weaponRow({ id: 'row-2' })],
        armor: [shield],
        drawnWeaponRowIds: ['row-2'],
      },
      (id) => (id === 'weapon.rifle' ? { ...smg, hands: 2 } : pistol),
    );
    expect(options[0]!.notDrawn).toBe('shield');
    expect(options[1]!.notDrawn).toBeUndefined();
  });

  it('mówi, że to tarcza blokuje', () => {
    const slots = weaponSlots(
      hotbarSlotsFor(
        input({
          sheet: { weapons: [weaponRow({ compendiumId: 'weapon.rifle' })], armor: [shield] },
          resolve: (id) => (id === 'weapon.rifle' ? { ...smg, hands: 2 } : pistol),
        }),
      ),
    );
    expect(slots.length).toBeGreaterThan(0);
    for (const slot of slots) expect(slot.disabled).toBe(CPRED_SHIELD_TWO_HANDED_REFUSAL);
  });

  // 05.11.2026 (przebieg 66c, Szew): strzelba pierwsza na karcie stoi w „Rękach”,
  // tarcza obok — pasek zgubił broń, zamiast pokazać ją z powodem.
  it('broń dwuręczna w rękach przy tarczy zostaje na pasku, wygaszona', () => {
    const resolve = (id: string | null | undefined) =>
      id === 'weapon.rifle' ? { ...smg, hands: 2 as const } : pistol;
    const held = cpredHotbarInHand(
      hotbarSlotsFor(
        input({
          sheet: {
            weapons: [weaponRow({ compendiumId: 'weapon.rifle' }), weaponRow({ id: 'row-2' })],
            armor: [shield],
          },
          resolve,
        }),
      ),
    ).slots.filter((slot) => slot.kind === 'weapon');
    expect(held.length).toBeGreaterThan(0);
    for (const slot of held) {
      expect(slot.weaponRowId).toBe('row-1');
      expect(slot.disabled).toBe(CPRED_SHIELD_TWO_HANDED_REFUSAL);
    }

    // Schowana — z paska znika jak każda inna.
    const away = cpredHotbarInHand(
      hotbarSlotsFor(
        input({
          sheet: {
            weapons: [weaponRow({ compendiumId: 'weapon.rifle' }), weaponRow({ id: 'row-2' })],
            armor: [shield],
            drawnWeaponRowIds: ['row-2'],
          },
          resolve,
        }),
      ),
    ).slots.filter((slot) => slot.kind === 'weapon');
    expect(away.map((slot) => slot.weaponRowId)).not.toContain('row-1');
  });
});

describe('cpredFireModes — the weapon decides how many slots it takes', () => {
  it('gives a plain pistol one mode', () => {
    expect(cpredFireModes(pistol)).toEqual(['single']);
  });

  it('grows the row only for a weapon that really bursts', () => {
    expect(cpredFireModes(smg)).toEqual(['single', 'autofire', 'suppressive']);
  });

  it('treats an unknown weapon as a single-shot one', () => {
    expect(cpredFireModes(null)).toEqual(['single']);
  });
});

describe('hotbarSlotsFor — weapons', () => {
  it('turns each fire mode into its own slot', () => {
    const slots = weaponSlots(hotbarSlotsFor(input({ resolve: () => smg })));
    expect(slots.map((slot) => slot.mode)).toEqual(['single', 'autofire', 'suppressive']);
    expect(slots[0]!.weaponRowId).toBe('row-1');
  });

  it('keeps the fire mode out of the label so it cannot be truncated away', () => {
    const slots = weaponSlots(hotbarSlotsFor(input({ resolve: () => smg })));
    expect(slots.map((slot) => slot.label)).toEqual([
      'Ciężki pistolet',
      'Ciężki pistolet',
      'Ciężki pistolet',
    ]);
    expect(slots.map((slot) => slot.modeLabel)).toEqual([null, 'seria', 'zapora']);
  });

  it('refuses a single shot from an empty magazine', () => {
    const slots = weaponSlots(
      hotbarSlotsFor(input({ sheet: { weapons: [weaponRow({ ammoCurrent: 0 })] } })),
    );
    expect(slots[0]!.disabled).toMatch(/Pusty magazynek/);
  });

  it('refuses a burst that cannot pay its ten rounds, while the single shot stays live', () => {
    const slots = weaponSlots(
      hotbarSlotsFor(
        input({ sheet: { weapons: [weaponRow({ ammoCurrent: 4 })] }, resolve: () => smg }),
      ),
    );
    expect(slots[0]!.disabled).toBeNull();
    expect(slots[1]!.disabled).toMatch(/Za mało amunicji/);
  });

  it('never refuses a weapon that counts no rounds', () => {
    const slots = weaponSlots(
      hotbarSlotsFor(
        input({
          sheet: { weapons: [weaponRow({ ammoMax: 0, ammoCurrent: 0, name: 'Maczeta' })] },
          resolve: () => knife,
        }),
      ),
    );
    expect(slots[0]!.disabled).toBeNull();
    expect(slots[0]!.melee).toBe(true);
  });
});

describe('hotbarSlotsFor — reloading', () => {
  it('offers a reload only for a weapon with a magazine', () => {
    const slots = hotbarSlotsFor(
      input({
        sheet: { weapons: [weaponRow(), weaponRow({ id: 'row-2', name: 'Maczeta', ammoMax: 0 })] },
      }),
    );
    const reloads = slots.filter((slot) => slot.kind === 'reload');
    expect(reloads).toHaveLength(1);
    expect(reloads[0]!.id).toBe('reload:row-1');
  });

  it('greys out a reload of a full magazine', () => {
    const slots = hotbarSlotsFor(input({ sheet: { weapons: [weaponRow({ ammoCurrent: 12 })] } }));
    const reload = slots.find((slot) => slot.kind === 'reload');
    expect(reload?.disabled).toMatch(/pełny/);
  });

  it('offers a statist the same reload as a sheet (29.08)', () => {
    const sheet = { weapons: [weaponRow({ ammoCurrent: 1, ammoMax: 6 })] };
    const slots = hotbarSlotsFor(input({ sheet }));
    const reload = slots.find((slot) => slot.kind === 'reload');
    expect(reload).toBeDefined();
    expect(reload?.disabled).toBeNull();
    expect(weaponSlots(slots)).toHaveLength(1);
  });

  it('greys out a statist whose magazine is already full', () => {
    const sheet = { weapons: [weaponRow({ ammoCurrent: 6, ammoMax: 6 })] };
    const slots = hotbarSlotsFor(input({ sheet }));
    const reload = slots.find((slot) => slot.kind === 'reload');
    expect(reload?.disabled).toMatch(/pełny/);
  });

  it('gives an unarmed statist nothing to reload — no magazine, no box', () => {
    const sheet = { weapons: [weaponRow({ ammoCurrent: 0, ammoMax: 0 })] };
    const slots = hotbarSlotsFor(input({ sheet }));
    expect(slots.some((slot) => slot.kind === 'reload')).toBe(false);
  });
});

describe('hotbarSlotsFor — what a status and a spent turn forbid', () => {
  it('greys out weapons and actions for a token that may not act', () => {
    const slots = hotbarSlotsFor(input({ statuses: ['unconscious'] }));
    expect(weaponSlots(slots)[0]!.disabled).not.toBeNull();
    const stand = slots.find(
      (slot) => slot.kind === 'action' && slot.actionId === CPRED_ACTION_STAND_UP,
    );
    expect(stand?.disabled).not.toBeNull();
  });

  it('keeps „Wstanie" live for a Powalony token — it is the cure, not the symptom', () => {
    const slots = hotbarSlotsFor(input({ statuses: ['prone'] }));
    const stand = slots.find(
      (slot) => slot.kind === 'action' && slot.actionId === CPRED_ACTION_STAND_UP,
    );
    expect(stand?.disabled).toBeNull();
    // …while Bieg, which is movement, is not.
    const run = slots.find((slot) => slot.kind === 'action' && slot.actionId === CPRED_ACTION_RUN);
    expect(run?.disabled).not.toBeNull();
  });

  it('refuses everything Action-priced once the turn Action is gone', () => {
    const slots = hotbarSlotsFor(input({ turn: { actionSpent: true, moveSpent: true } }));
    expect(weaponSlots(slots)[0]!.disabled).toMatch(/już wykorzystana/);
  });

  it('keeps an LA 2 weapon live for the second attack of an open Attack Action (#62)', () => {
    const turn = { actionSpent: true, moveSpent: false, attackOpen: true };
    const slots = weaponSlots(hotbarSlotsFor(input({ turn })));
    expect(slots.find((slot) => slot.mode === 'single')?.disabled).toBeNull();
    // Broń o SS 1 nie mieści się w połowie Akcji — ta sama odmowa co na serwerze.
    const slow = weaponSlots(
      hotbarSlotsFor(input({ turn, resolve: () => ({ ...pistol, rof: 1 }) })),
    );
    expect(slow[0]!.disabled).toMatch(/już wykorzystana/);
    // Przeładowanie dalej kosztuje Akcję, której już nie ma.
    const reload = hotbarSlotsFor(input({ turn })).find((slot) => slot.kind === 'reload');
    expect(reload?.disabled).toMatch(/już wykorzystana/);
    // Status mówi „nie” niezależnie od budżetu.
    const stunned = weaponSlots(hotbarSlotsFor(input({ turn, statuses: ['unconscious'] })));
    expect(stunned[0]!.disabled).not.toBeNull();
  });

  it('counts the attacks left in the Action on every weapon slot (etap 63a)', () => {
    const attacksOf = (turn: CpredHotbarInput['turn'], rof = 2) =>
      weaponSlots(hotbarSlotsFor(input({ turn, resolve: () => ({ ...pistol, rof }) }))).map(
        (slot) => [slot.mode, slot.attacks],
      );
    // Poza walką nikt nie liczy.
    expect(attacksOf(null)[0]![1]).toBeNull();
    const fresh = { actionSpent: false, moveSpent: false };
    expect(attacksOf(fresh)[0]).toEqual(['single', { left: 2, max: 2 }]);
    expect(attacksOf(fresh, 1)[0]).toEqual(['single', { left: 1, max: 1 }]);
    // Pierwszy strzał z SS 2: zostaje jeden.
    const open = { actionSpent: true, moveSpent: false, attackOpen: true };
    expect(attacksOf(open)[0]).toEqual(['single', { left: 1, max: 2 }]);
    expect(attacksOf(open, 1)[0]).toEqual(['single', { left: 0, max: 1 }]);
    expect(attacksOf({ actionSpent: true, moveSpent: false })[0]).toEqual([
      'single',
      { left: 0, max: 2 },
    ]);
    // Rana, która zabrała Akcję, zeruje licznik od początku tury.
    expect(attacksOf({ ...fresh, blockedAction: 'Uraz' })[0]![1]).toEqual({ left: 0, max: 2 });
  });

  it('never refuses the GM, whose overspend is logged rather than blocked', () => {
    const slots = hotbarSlotsFor(
      input({ turn: { actionSpent: true, moveSpent: true }, isGm: true }),
    );
    expect(weaponSlots(slots)[0]!.disabled).toBeNull();
  });

  it('holds Bieg back until the Move Action of this turn has been used (RAW)', () => {
    const before = hotbarSlotsFor(input({ turn: { actionSpent: false, moveSpent: false } }));
    const after = hotbarSlotsFor(input({ turn: { actionSpent: false, moveSpent: true } }));
    const runOf = (slots: ReturnType<typeof hotbarSlotsFor>) =>
      slots.find((slot) => slot.kind === 'action' && slot.actionId === CPRED_ACTION_RUN);
    expect(runOf(before)?.disabled).toMatch(/Bieg wymaga/);
    expect(runOf(after)?.disabled).toBeNull();
  });
});

describe('hotbarSlotsFor — a wound says why, a spent Action says when', () => {
  const spine = 'Uraz kręgosłupa: w kolejnej Turze nie możesz wykonać Akcji.';

  it('puts the wound’s own sentence on the slot instead of „już wykorzystana"', () => {
    const slots = hotbarSlotsFor(
      input({ turn: { actionSpent: true, moveSpent: false, blockedAction: spine } }),
    );
    // The Action *is* counted as spent (that is how the tracker paints it), so
    // without the reason the button would blame the player for using it.
    expect(weaponSlots(slots)[0]!.disabled).toBe(spine);
  });

  it('says the same thing to the GM, because it is a fact about the figure', () => {
    const slots = hotbarSlotsFor(
      input({ turn: { actionSpent: true, moveSpent: false, blockedAction: spine }, isGm: true }),
    );
    expect(weaponSlots(slots)[0]!.disabled).toBe(spine);
  });

  it('lets a status outrank the wound — both are true, one is being looked at', () => {
    const slots = hotbarSlotsFor(
      input({
        statuses: ['unconscious'],
        turn: { actionSpent: true, moveSpent: false, blockedAction: spine },
      }),
    );
    expect(weaponSlots(slots)[0]!.disabled).not.toBe(spine);
  });

  it('carries the movement block to Bieg the same way', () => {
    const leg = 'Złamana noga: w tej Turze nie wykonasz Akcji Ruchu.';
    const slots = hotbarSlotsFor(
      input({ turn: { actionSpent: false, moveSpent: true, blockedMove: leg } }),
    );
    const run = slots.find((slot) => slot.kind === 'action' && slot.actionId === CPRED_ACTION_RUN);
    expect(run?.disabled).toBe(leg);
  });
});

describe('hotbarSlotsFor — Skok (19.10.2026)', () => {
  const jumpOf = (slots: ReturnType<typeof hotbarSlotsFor>) =>
    slots.find((slot) => slot.kind === 'action' && slot.actionId === CPRED_ACTION_JUMP);
  const turn = { actionSpent: false, moveSpent: false };

  it('stoi na pasku każdego, z własną ikoną, i nie pyta o Akcję', () => {
    const slot = jumpOf(hotbarSlotsFor(input({ turn: { actionSpent: true, moveSpent: true } })));
    expect(slot?.icon).toBe('jump');
    expect(slot?.disabled).toBeNull();
  });

  it('kto nie ma 8 m w zasobie, nie skacze', () => {
    expect(jumpOf(hotbarSlotsFor(input({ turn, moveMetresLeft: 8 })))?.disabled).toBeNull();
    expect(jumpOf(hotbarSlotsFor(input({ turn, moveMetresLeft: 7.95 })))?.disabled).toBeNull();
    expect(jumpOf(hotbarSlotsFor(input({ turn, moveMetresLeft: 6 })))?.disabled).toBe(
      'Skok kosztuje 8 m ruchu — zostało ci 6\u00A0m.',
    );
    // Nikt nie liczy metrów — figura bez RUCHU, scena bez puli.
    expect(jumpOf(hotbarSlotsFor(input({ turn, moveMetresLeft: null })))?.disabled).toBeNull();
    // MG budżet nie odmawia (14b).
    expect(
      jumpOf(hotbarSlotsFor(input({ turn, moveMetresLeft: 2, isGm: true })))?.disabled,
    ).toBeNull();
  });

  it('odmawia mu to samo, co marszowi — stan i rana na Ruchu', () => {
    expect(jumpOf(hotbarSlotsFor(input({ statuses: ['prone'] })))?.disabled).not.toBeNull();
    const leg = 'Złamana noga: w tej Turze nie wykonasz Akcji Ruchu.';
    expect(
      jumpOf(hotbarSlotsFor(input({ turn: { ...turn, blockedMove: leg }, moveMetresLeft: 12 })))
        ?.disabled,
    ).toBe(leg);
    // Zakładka „Walka” pyta tę samą funkcję.
    expect(
      cpredActionRefusal(CPRED_ACTION_JUMP, { statuses: [], turn, isGm: false, moveMetresLeft: 3 }),
    ).toMatch(/Skok kosztuje 8 m/);
  });
});

describe('hotbarSlotsFor — Skaner (26b)', () => {
  const scannerOf = (slots: ReturnType<typeof hotbarSlotsFor>) =>
    slots.find((slot) => slot.kind === 'action' && slot.actionId === CPRED_ACTION_SCANNER);

  it('gives the slot to a netrunner — the only figure whose click the server honours', () => {
    const slots = hotbarSlotsFor(input({ netrunner: true }));
    expect(scannerOf(slots)?.label).toBe('Skaner');
    // No form: the roll happens where the figure stands, with nothing to fill in.
    expect(scannerOf(slots)?.kind === 'action' && scannerOf(slots)).toMatchObject({
      needsForm: false,
    });
  });

  it('leaves it off every other bar', () => {
    expect(scannerOf(hotbarSlotsFor(input()))).toBeUndefined();
  });

  it('costs an Action like anything else — a spent turn greys it out', () => {
    const slots = hotbarSlotsFor(
      input({ netrunner: true, turn: { actionSpent: true, moveSpent: false } }),
    );
    expect(scannerOf(slots)?.disabled).toMatch(/już wykorzystana/);
  });
});

describe('hotbarSlotsFor — grappling turns one slot into its opposite', () => {
  it('offers „Wyrwij się" to whoever is Held', () => {
    const slots = hotbarSlotsFor(input({ grapple: 'defender' }));
    const grapple = slots.find((slot) => slot.kind === 'action' && slot.actionId === 'grapple');
    expect(grapple?.label).toBe('Wyrwij się');
  });

  it('offers the whole Hold to the one doing the holding — choking is an Action too', () => {
    const slots = hotbarSlotsFor(input({ grapple: 'attacker' }));
    const grapple = slots.find((slot) => slot.kind === 'action' && slot.actionId === 'grapple');
    expect(grapple?.label).toBe('Zwarcie');
  });
});

describe('hotbarSlotsFor — figura bez karty', () => {
  it('gives an unstatted token only the catalogue actions', () => {
    const slots = hotbarSlotsFor(input({ sheet: null }));
    expect(slots.every((slot) => slot.kind === 'action')).toBe(true);
  });
});

/**
 * Stage 27h: the panel draws a picture per slot, and the picture is a rules
 * decision — „which of these is a shotgun" is answered by the compendium, never
 * by matching words in a weapon's name.
 */
describe('cpredWeaponIcon', () => {
  it('reads the weapon type first, whatever the row is called', () => {
    expect(cpredWeaponIcon({ ...pistol, typeId: 'weapon-type.shotgun' })).toBe('shotgun');
    expect(cpredWeaponIcon({ ...pistol, typeId: 'weapon-type.very-heavy-pistol' })).toBe(
      'pistol-very-heavy',
    );
    expect(cpredWeaponIcon({ ...pistol, typeId: 'weapon-type.heavy-pistol' })).toBe('pistol-heavy');
    expect(cpredWeaponIcon({ ...smg, typeId: 'weapon-type.heavy-submachine-gun' })).toBe(
      'smg-heavy',
    );
  });

  it('draws the model when the entry names its own picture (24.09)', () => {
    // A revolver is a heavy pistol by the rules — only the entry can say so.
    expect(
      cpredWeaponIcon({ ...pistol, typeId: 'weapon-type.heavy-pistol', icon: 'revolver' }),
    ).toBe('revolver');
  });

  it('falls back to the skill when the type is one nobody mapped', () => {
    expect(
      cpredWeaponIcon({ ...pistol, typeId: 'weapon-type.sample-rifle', skillId: 'shoulder-arms' }),
    ).toBe('rifle');
    expect(cpredWeaponIcon({ ...knife, typeId: undefined, skillId: 'melee-weapon' })).toBe('sword');
  });

  it('falls back to what the weapon does when it has neither', () => {
    expect(cpredWeaponIcon({ ...pistol, skillId: null, explosive: true })).toBe('grenade');
    expect(cpredWeaponIcon({ ...pistol, skillId: null, thrown: true })).toBe('knife');
    expect(cpredWeaponIcon({ ...knife, skillId: null })).toBe('sword');
    expect(cpredWeaponIcon(null)).toBe('pistol');
  });

  it('puts a picture on every slot the bar builds', () => {
    const slots = hotbarSlotsFor(input({ resolve: () => smg }));
    expect(slots.every((slot) => slot.icon.length > 0)).toBe(true);
    const reload = slots.find((slot) => slot.kind === 'reload');
    expect(reload?.icon).toBe('reload');
    const stand = slots.find(
      (slot) => slot.kind === 'action' && slot.actionId === CPRED_ACTION_STAND_UP,
    );
    expect(stand?.icon).toBe('stand-up');
  });
});

/**
 * Stage 27h, second pass: the panel draws one box per weapon and folds the fire
 * modes inside it, while the flat list keeps its shape for the bot's turn.
 */
describe('cpredHotbarGroups', () => {
  it('folds one weapon into one row whatever it can do', () => {
    const groups = cpredHotbarGroups(hotbarSlotsFor(input({ resolve: () => smg })));
    const weapons = groups.filter((group) => group.kind === 'weapon');
    expect(weapons).toHaveLength(1);
    expect(weapons[0]!.kind === 'weapon' && weapons[0]!.modes.map((slot) => slot.mode)).toEqual([
      'single',
      'autofire',
      'suppressive',
    ]);
  });

  it('folds the modes of one gun into one group, the reload right after it', () => {
    const groups = cpredHotbarGroups(hotbarSlotsFor(input({ resolve: () => smg })));
    expect(groups[0]!.kind).toBe('weapon');
    // Before grouping the same bar spent three boxes on that single weapon.
    expect(groups[1]!.kind).toBe('reload');
  });

  it('keeps a reload and an Action as rows of their own', () => {
    const groups = cpredHotbarGroups(hotbarSlotsFor(input({ resolve: () => pistol })));
    const kinds = groups.map((group) => group.kind);
    expect(kinds).toContain('reload');
    expect(kinds).toContain('action');
    const action = groups.find((group) => group.kind === 'action');
    expect(action?.kind === 'action' && action.slot.kind).toBe('action');
  });

  it('picks the remembered mode, and forgets one the weapon no longer has', () => {
    const groups = cpredHotbarGroups(hotbarSlotsFor(input({ resolve: () => smg })));
    const weapon = groups[0]!;
    if (weapon.kind !== 'weapon') throw new Error('pierwsza grupa nie jest bronią');
    expect(cpredWeaponModeSlot(weapon, 'suppressive').mode).toBe('suppressive');
    expect(cpredWeaponModeSlot(weapon, undefined).mode).toBe('single');

    const plain = cpredHotbarGroups(hotbarSlotsFor(input({ resolve: () => pistol })))[0]!;
    if (plain.kind !== 'weapon') throw new Error('pierwsza grupa nie jest bronią');
    expect(cpredWeaponModeSlot(plain, 'autofire').mode).toBe('single');
  });

  it('leaves the flat list — the one a bot reads — untouched', () => {
    const slots = hotbarSlotsFor(input({ resolve: () => smg }));
    const weaponSlots = slots.filter((slot) => slot.kind === 'weapon');
    expect(weaponSlots).toHaveLength(3);
    expect(weaponSlots.every((slot) => slot.id.startsWith('weapon:'))).toBe(true);
  });
});

describe('hotbarSlotsFor — Zmysł Walki (30a)', () => {
  const awarenessOf = (slots: ReturnType<typeof hotbarSlotsFor>) =>
    slots.find((slot) => slot.kind === 'action' && slot.actionId === CPRED_ACTION_COMBAT_AWARENESS);

  it('daje pudełko Solo i nikomu innemu', () => {
    expect(awarenessOf(hotbarSlotsFor(input({ combatAwareness: true })))?.label).toBe(
      'Zmysł Walki',
    );
    expect(awarenessOf(hotbarSlotsFor(input()))).toBeUndefined();
  });

  it('nie gaśnie po zużytej Akcji — pudełko tylko otwiera panel', () => {
    // Akcję płaci zapis nowego przydziału, nie zajrzenie do własnych punktów.
    const slots = hotbarSlotsFor(
      input({ combatAwareness: true, turn: { actionSpent: true, moveSpent: true } }),
    );
    expect(awarenessOf(slots)?.disabled).toBeNull();
  });

  it('stoi obok Skanera, gdy ktoś ma obie Zdolności', () => {
    const slots = hotbarSlotsFor(input({ netrunner: true, combatAwareness: true }));
    expect(awarenessOf(slots)).toBeDefined();
    expect(
      slots.find((slot) => slot.kind === 'action' && slot.actionId === CPRED_ACTION_SCANNER),
    ).toBeDefined();
  });
});

describe('hotbarSlotsFor — Prowizorka Technika (12.12)', () => {
  const jacket = {
    id: 'a1',
    name: 'Kurtka',
    notes: '',
    sp: 11,
    spCurrent: 7,
    location: 'body' as const,
  };
  const slotsOf = (
    armor: NonNullable<Parameters<typeof input>[0]>['fieldRepair'],
    turn: { actionSpent: boolean; moveSpent: boolean } | null = null,
    isGm = false,
  ) =>
    hotbarSlotsFor(input({ fieldRepair: armor, turn, isGm })).filter(
      (slot) => slot.kind === 'action' && slot.actionId === CPRED_ACTION_FIELD_REPAIR,
    );

  it('stoi tylko przy noszonej, startej sztuce, którą wolno załatać', () => {
    expect(slotsOf({ armor: [jacket], repair: 3 })).toMatchObject([
      {
        id: 'action:field-repair:a1',
        label: 'Prowizorka: Kurtka',
        hint: 'Test TECH + Podstawowe naprawy + Naprawa. Udany: OB 7 → 11 na 30 min.',
        armorRowId: 'a1',
        cost: 'action',
        disabled: null,
      },
    ]);
    const plate = { ...jacket, id: 'chrome:cw-1/body', name: 'Pancerz podskórny' };
    expect(slotsOf({ armor: [plate], repair: 3 })).toMatchObject([
      { hint: 'Test TECH + Cyberinżynieria + Naprawa. Udany: OB 7 → 11 na 30 min.' },
    ]);
    const none: (typeof jacket & Record<string, unknown>)[] = [
      { ...jacket, spCurrent: 11 },
      { ...jacket, equipped: false },
      { ...jacket, fieldRepairSpent: true },
      { ...jacket, fieldRepair: { restoredFrom: 7, minutes: 30 } },
    ];
    for (const row of none) expect(slotsOf({ armor: [row], repair: 3 })).toEqual([]);
    expect(slotsOf({ armor: [jacket], repair: 0 })).toEqual([]);
    expect(slotsOf(null)).toEqual([]);
  });

  it('daje osobny slot kurtce i hełmowi, a po wydanej Akcji gaśnie — MG nie', () => {
    const armor = [jacket, { ...jacket, id: 'a2', name: 'Hełm', location: 'head' as const }];
    const spent = { actionSpent: true, moveSpent: false };
    expect(slotsOf({ armor, repair: 1 }).map((slot) => slot.label)).toEqual([
      'Prowizorka: Kurtka',
      'Prowizorka: Hełm',
    ]);
    expect(slotsOf({ armor, repair: 1 }, spent).every((slot) => slot.disabled)).toBe(true);
    expect(slotsOf({ armor, repair: 1 }, spent, true).every((slot) => !slot.disabled)).toBe(true);
  });
});

/**
 * Etap 31, uzupełnienie z 01.09: bagnet i granatnik podwieszany są bronią,
 * a broń mieszka na pasku akcji. Do tej pory `cpredHotbarSlots` czytało wyłącznie
 * `sheet.weapons`, więc jedyną drogą do nich była karta postaci — a gracz
 * prowadzący figurę paskiem musiał otwierać kartę, żeby dźgnąć.
 */
describe('hotbarSlotsFor — broń przykręcona do wiersza (31)', () => {
  const rifle: ResolvedWeapon = {
    ...pistol,
    magazine: 25,
    attachmentSlots: 4,
    skillId: 'shoulder-arms',
    typeId: 'weapon-type.assault-rifle',
  };

  const BAYONET: CpredAttachmentProfile = {
    id: 'attachment.bayonet',
    name: 'Bagnet',
    fit: { skillIds: ['shoulder-arms'] },
    secondary: { weaponTypeId: 'weapon-type.light-melee' },
  };

  const LAUNCHER: CpredAttachmentProfile = {
    id: 'attachment.underbarrel-grenade-launcher',
    name: 'Granatnik podwieszany',
    fit: { skillIds: ['shoulder-arms'] },
    slots: 2,
    secondary: { weaponTypeId: 'weapon-type.grenade-launcher', magazine: 1 },
  };

  const SCOPE: CpredAttachmentProfile = {
    id: 'attachment.sniping-scope',
    name: 'Luneta snajperska',
    fit: { notSkillIds: ['archery'] },
  };

  const types: WeaponTypeDefinition[] = [
    {
      id: 'weapon-type.light-melee',
      name: 'Lekka broń biała',
      damage: '1k6',
      magazine: null,
      rof: 2,
      hands: 1,
      concealable: true,
      attachmentSlots: 0,
      skillId: 'melee-weapon',
      melee: true,
    },
    {
      id: 'weapon-type.grenade-launcher',
      name: 'Granatnik',
      damage: '6k6',
      magazine: 2,
      rof: 1,
      hands: 2,
      concealable: false,
      attachmentSlots: 0,
      skillId: 'heavy-weapons',
      explosive: true,
    } as WeaponTypeDefinition,
  ];

  const lookup = {
    catalogue: [BAYONET, LAUNCHER, SCOPE],
    weaponTypeById: new Map(types.map((type) => [type.id, type])),
  };

  const armed = (row: Partial<CpredWeaponRow>, attachmentIds: string[]) =>
    input({
      sheet: {
        weapons: [
          weaponRow({
            ammoCurrent: 25,
            ammoMax: 25,
            compendiumId: 'weapon.rifle',
            attachmentIds,
            ...row,
          } as Partial<CpredWeaponRow>),
        ],
      },
      resolve: () => rifle,
      attachments: lookup,
    });

  it('daje bagnetowi własny slot pod karabinem', () => {
    const slots = weaponSlots(hotbarSlotsFor(armed({}, ['attachment.bayonet'])));
    expect(slots).toHaveLength(2);
    expect(slots[0]!.attachmentId).toBeNull();
    const bayonet = slots[1]!;
    expect(bayonet.label).toBe('Bagnet');
    expect(bayonet.attachmentId).toBe('attachment.bayonet');
    expect(bayonet.weaponRowId).toBe('row-1');
    // Broń biała, więc planer odmówi jej powyżej dwóch metrów — i pasek to wie.
    expect(bayonet.melee).toBe(true);
    expect(bayonet.icon).toBe('knife');
    expect(bayonet.id).toBe('weapon:row-1@attachment.bayonet:single');
  });

  it('granatnik podwieszany celuje w POLE i ma własny magazynek na jeden granat', () => {
    const slots = weaponSlots(
      hotbarSlotsFor(armed({}, ['attachment.underbarrel-grenade-launcher'])),
    );
    const launcher = slots[1]!;
    expect(launcher.pointTarget).toBe(true);
    expect(launcher.ammo).toEqual({ current: 1, max: 1 });
    // Magazynek karabinu nietknięty — to dwie różne rury.
    expect(slots[0]!.ammo).toEqual({ current: 25, max: 25 });
  });

  it('zużyty granat siedzi w attachmentAmmo, nie w magazynku karabinu', () => {
    const slots = weaponSlots(
      hotbarSlotsFor(
        armed({ attachmentAmmo: { 'attachment.underbarrel-grenade-launcher': 0 } }, [
          'attachment.underbarrel-grenade-launcher',
        ]),
      ),
    );
    expect(slots[1]!.ammo).toEqual({ current: 0, max: 1 });
    expect(slots[1]!.disabled).toBe('Pusty magazynek — przeładuj.');
    expect(slots[0]!.disabled).toBeNull();
  });

  it('przeładowanie broni podwieszanej to osobne pudełko z jej id', () => {
    const slots = hotbarSlotsFor(
      armed({ attachmentAmmo: { 'attachment.underbarrel-grenade-launcher': 0 } }, [
        'attachment.underbarrel-grenade-launcher',
      ]),
    );
    const reloads = slots.filter((slot) => slot.kind === 'reload');
    expect(reloads.map((slot) => slot.id)).toEqual([
      'reload:row-1',
      'reload:row-1@attachment.underbarrel-grenade-launcher',
    ]);
    const secondary = reloads[1]!;
    if (secondary.kind !== 'reload') throw new Error('to nie jest przeładowanie');
    expect(secondary.attachmentId).toBe('attachment.underbarrel-grenade-launcher');
    expect(secondary.label).toBe('Przeładuj: Granatnik podwieszany');
    expect(secondary.disabled).toBeNull();
  });

  it('dodatek bez własnej broni nie dokłada slotu', () => {
    // Luneta zmienia rozbicie strzału, a nie liczbę sposobów strzelania.
    const slots = weaponSlots(hotbarSlotsFor(armed({}, ['attachment.sniping-scope'])));
    expect(slots).toHaveLength(1);
  });

  it('to, czego nie dałoby się zamontować, nie daje broni', () => {
    // Ta sama zasada co na karcie: lista jest sądzona przy odczycie, więc
    // bagnet wpisany do łuku nie staje się bagnetem.
    const slots = weaponSlots(
      hotbarSlotsFor(
        input({
          sheet: {
            weapons: [
              weaponRow({ attachmentIds: ['attachment.bayonet'] } as Partial<CpredWeaponRow>),
            ],
          },
          resolve: () => ({ ...pistol, skillId: 'archery' }),
          attachments: lookup,
        }),
      ),
    );
    expect(slots).toHaveLength(1);
  });

  it('bez katalogu dodatków pasek wygląda dokładnie tak, jak wyglądał', () => {
    // Tura bota nie podaje katalogu — i ma dostać ten sam pasek co dotąd.
    const slots = weaponSlots(
      hotbarSlotsFor({ ...armed({}, ['attachment.bayonet']), attachments: undefined }),
    );
    expect(slots).toHaveLength(1);
  });

  it('bagnet i karabin to dwie grupy, mimo wspólnego wiersza', () => {
    const groups = cpredHotbarGroups(hotbarSlotsFor(armed({}, ['attachment.bayonet'])));
    const weapons = groups.filter((group) => group.kind === 'weapon');
    expect(weapons).toHaveLength(2);
    expect(weapons.map((group) => group.id)).toEqual([
      'weapon:row-1',
      'weapon:row-1@attachment.bayonet',
    ]);
  });
});

describe('zacięta broń na pasku akcji (s. 244)', () => {
  const jammed = weaponRow({ jammed: true });

  it('gasi wszystkie tryby ognia i mówi, co trzeba zrobić', () => {
    const slots = hotbarSlotsFor(input({ sheet: { weapons: [jammed] }, resolve: () => smg }));
    const weapons = weaponSlots(slots);
    expect(weapons.length).toBeGreaterThan(1);
    for (const slot of weapons) expect(slot.disabled).toBe(CPRED_JAM_REFUSAL);
  });

  it('dokłada pudełko „Usuń usterkę" przed przeładowaniem', () => {
    const slots = hotbarSlotsFor(input({ sheet: { weapons: [jammed] } }));
    const ids = slots.map((slot) => slot.kind);
    expect(ids.indexOf('clear-jam')).toBeGreaterThan(-1);
    expect(ids.indexOf('clear-jam')).toBeLessThan(ids.indexOf('reload'));
    const box = slots.find((slot) => slot.kind === 'clear-jam');
    expect(box?.label).toBe('Usuń usterkę: Ciężki pistolet');
  });

  it('daje to pudełko także broni, która nie liczy naboi', () => {
    const machete = weaponRow({ id: 'row-2', name: 'Maczeta', ammoMax: 0, jammed: true });
    const slots = hotbarSlotsFor(input({ sheet: { weapons: [machete] }, resolve: () => knife }));
    expect(slots.some((slot) => slot.kind === 'reload')).toBe(false);
    expect(slots.some((slot) => slot.kind === 'clear-jam')).toBe(true);
  });

  it('nie pokazuje go broni sprawnej', () => {
    const slots = hotbarSlotsFor(input());
    expect(slots.some((slot) => slot.kind === 'clear-jam')).toBe(false);
  });

  it('gaśnie razem z resztą, gdy Akcja w tej turze jest już wydana', () => {
    const slots = hotbarSlotsFor(
      input({
        sheet: { weapons: [jammed] },
        turn: { actionSpent: true, blockedAction: null, blockedMove: null },
      } as Partial<CpredHotbarInput>),
    );
    const box = slots.find((slot) => slot.kind === 'clear-jam');
    expect(box?.disabled).toBe('Akcja w tej turze już wykorzystana.');
  });
});

describe('cpredActionRefusal — jedna odmowa dla obu drzwi (10.09)', () => {
  const free = { statuses: [], turn: null, isGm: false };

  it('holds Bieg back until the Move Action has been used — the same sentence the bar shows', () => {
    const before = cpredActionRefusal(CPRED_ACTION_RUN, {
      statuses: [],
      turn: { actionSpent: false, moveSpent: false },
      isGm: false,
    });
    const after = cpredActionRefusal(CPRED_ACTION_RUN, {
      statuses: [],
      turn: { actionSpent: false, moveSpent: true },
      isGm: false,
    });
    expect(before).toMatch(/Bieg wymaga/);
    expect(after).toBeNull();
    // …and the bar, which goes through the same function, agrees to the letter.
    const slots = hotbarSlotsFor(input({ turn: { actionSpent: false, moveSpent: false } }));
    const run = slots.find((slot) => slot.kind === 'action' && slot.actionId === CPRED_ACTION_RUN);
    expect(run?.disabled).toBe(before);
  });

  it('keeps „Wstanie" alive under a movement block — the cure survives the condition', () => {
    expect(cpredActionRefusal(CPRED_ACTION_STAND_UP, { ...free, statuses: ['prone'] })).toBeNull();
    expect(cpredActionRefusal(CPRED_ACTION_RUN, { ...free, statuses: ['prone'] })).not.toBeNull();
  });

  it('refuses the forms once the Action is spent — they pay for it like every other', () => {
    const spent = { statuses: [], turn: { actionSpent: true, moveSpent: false }, isGm: false };
    expect(cpredActionRefusal(CPRED_ACTION_STABILIZE, spent)).toMatch(/już wykorzystana/);
    expect(cpredActionRefusal(CPRED_ACTION_HOLD, spent)).toMatch(/już wykorzystana/);
  });

  it('leaves Akcja Ruchu to the movement block — it never touches the Action', () => {
    // Ten przycisk ma tylko zakładka „Walka"; na pasku ruch robi się ciągnięciem
    // figury. Bez gałęzi o koszcie wspólna odmowa gasiłaby go zdaniem o Akcji.
    const spent = { statuses: [], turn: { actionSpent: true, moveSpent: false }, isGm: false };
    expect(cpredActionRefusal(CPRED_ACTION_MOVE, spent)).toBeNull();
    expect(cpredActionRefusal(CPRED_ACTION_MOVE, { ...free, statuses: ['prone'] })).not.toBeNull();
  });

  it('never refuses the GM a budget, and still refuses them a status', () => {
    const spent = { statuses: [], turn: { actionSpent: true, moveSpent: true }, isGm: true };
    expect(cpredActionRefusal(CPRED_ACTION_STABILIZE, spent)).toBeNull();
    expect(
      cpredActionRefusal(CPRED_ACTION_STABILIZE, { ...spent, statuses: ['unconscious'] }),
    ).not.toBeNull();
  });
});

describe('cpredTurnRefusalInput — jedno czytanie budżetu tury', () => {
  it('reads the tracker’s resources the way both doors need them', () => {
    expect(cpredTurnRefusalInput(null)).toBeNull();
    expect(
      cpredTurnRefusalInput({
        resources: [
          { id: 'action', label: 'Akcja', used: 1, max: 1 },
          { id: 'move', label: 'Ruch', used: 0, max: 1, blocked: 'Uraz nogi.' },
        ],
      }),
    ).toEqual({
      actionSpent: true,
      moveSpent: false,
      attackOpen: false,
      blockedAction: null,
      blockedMove: 'Uraz nogi.',
    });
  });

  it('says the Attack Action still has room for a second attack (#62)', () => {
    const budget = (used: number, max: number) => ({
      resources: [
        { id: 'action', label: 'Akcja', used: 1, max: 1 },
        { id: 'attacks', label: 'Ataki', used, max },
      ],
    });
    expect(cpredTurnRefusalInput(budget(1, 2))?.attackOpen).toBe(true);
    expect(cpredTurnRefusalInput(budget(2, 2))?.attackOpen).toBe(false);
    // Zamknięta Akcja (SS 1, Celowanie) pokazuje sufit równy liczbie ataków.
    expect(cpredTurnRefusalInput(budget(1, 1))?.attackOpen).toBe(false);
  });
});

describe('etap 46c — zapas amunicji na pasku', () => {
  const heavy: ResolvedWeapon = { ...pistol, ammoType: 'C. Pistolet', ammoPatterns: ['bullet'] };
  const grenade: ResolvedWeapon = {
    ...pistol,
    magazine: null,
    thrown: true,
    explosive: true,
    ammoType: 'Granaty',
    ammoPatterns: ['grenade'],
  };
  const box = (qty: number, calibre: string, pattern: 'bullet' | 'grenade' = 'bullet') => ({
    id: `b-${calibre}`,
    name: calibre,
    notes: '',
    qty,
    ammo: { ammoId: null, calibre, pattern },
  });

  const launcher: ResolvedWeapon = { ...pistol, ammoType: 'Granaty', ammoPatterns: ['grenade'] };

  it('broń na kule nie ma liczby zapasu (bez dna, 23.10), granatnik ma', () => {
    const bullets = hotbarSlotsFor(input({ resolve: () => heavy, stockGear: [] }));
    expect(weaponSlots(bullets)[0]!.stock).toBeNull();
    expect(bullets.find((slot) => slot.kind === 'reload')?.disabled).toBeNull();
    const counted = hotbarSlotsFor(
      input({ resolve: () => launcher, stockGear: [box(4, 'granaty', 'grenade')] }),
    );
    expect(weaponSlots(counted)[0]!.stock).toBe(4);
    const reload = counted.find((slot) => slot.kind === 'reload');
    expect(reload).toMatchObject({ stock: 4, disabled: null });
    expect(reload?.hint).toContain('zapas 4');
  });

  it('przeładowanie granatnika bez zapasu jest wyszarzone, zanim gracz wyda Akcję', () => {
    const slots = hotbarSlotsFor(
      input({ resolve: () => launcher, stockGear: [box(2, 'Rakiety', 'grenade')] }),
    );
    expect(slots.find((slot) => slot.kind === 'reload')?.disabled).toBe(
      'Nie masz amunicji do tej broni.',
    );
  });

  it('bez granatów bieżącego rodzaju ładuje inny pasujący z ekwipunku (17.10)', () => {
    const smoke: CpredAmmoProfile = { id: 'ammo.smoke', name: 'Dymna', patterns: ['grenade'] };
    const smokes = {
      id: 'b-smoke',
      name: 'Amunicja dymna · Granaty',
      notes: '',
      qty: 3,
      ammo: { ammoId: 'ammo.smoke', calibre: 'Granaty', pattern: 'grenade' as const },
    };
    const sheet = { weapons: [weaponRow({ name: 'Granatnik', ammoCurrent: 0, ammoMax: 2 })] };
    const slots = hotbarSlotsFor(
      input({
        sheet,
        resolve: () => launcher,
        resolveAmmo: (id) => (id === smoke.id ? smoke : null),
        stockGear: [smokes],
      }),
    );
    // Strzał dalej mówi o pustym magazynku i zerowym zapasie zwykłych…
    expect(weaponSlots(slots)[0]!.stock).toBe(0);
    // …a przeładowanie ładuje dymne, zamiast odmawiać.
    expect(slots.find((slot) => slot.kind === 'reload')).toMatchObject({
      ammoId: 'ammo.smoke',
      stock: 3,
      disabled: null,
    });
    // Pełny magazynek zwykłych też można przeładować na dymne.
    const full = hotbarSlotsFor(
      input({
        sheet: { weapons: [weaponRow({ name: 'Granatnik', ammoCurrent: 2, ammoMax: 2 })] },
        resolve: () => launcher,
        resolveAmmo: (id) => (id === smoke.id ? smoke : null),
        stockGear: [smokes],
      }),
    );
    expect(full.find((slot) => slot.kind === 'reload')?.disabled).toBeNull();
  });

  it('granat ręczny bez magazynka rzuca z zapasu — pusty zapas odmawia rzutu', () => {
    const sheet = { weapons: [weaponRow({ name: 'Granat', ammoCurrent: 0, ammoMax: 0 })] };
    const none = hotbarSlotsFor(input({ sheet, resolve: () => grenade, stockGear: [] }));
    expect(weaponSlots(none)[0]!.disabled).toBe('Nie masz już czym rzucić — zapas jest pusty.');
    const two = hotbarSlotsFor(
      input({ sheet, resolve: () => grenade, stockGear: [box(2, 'Granaty', 'grenade')] }),
    );
    expect(weaponSlots(two)[0]).toMatchObject({ stock: 2, disabled: null });
    // Figura bez karty (bez ekwipunku) rzuca „bez dna”.
    const npc = hotbarSlotsFor(input({ sheet, resolve: () => grenade }));
    expect(weaponSlots(npc)[0]!.disabled).toBeNull();
  });
});

describe('Skradanie na pasku (etap 61)', () => {
  const sneakSlot = (slots: ReturnType<typeof hotbarSlotsFor>) =>
    slots.find((slot) => slot.kind === 'action' && slot.actionId === CPRED_ACTION_SNEAK);

  it('stoi tylko na pasku figury, która może się skradać', () => {
    expect(sneakSlot(hotbarSlotsFor(input()))).toBeUndefined();
    const slot = sneakSlot(hotbarSlotsFor(input({ sneak: { active: false } })));
    expect(slot).toMatchObject({ label: 'Skradanie', icon: 'sneak', disabled: null });
  });

  it('w trybie ten sam slot go kończy — także przy wydanej Akcji i dla MG', () => {
    const spent = { actionSpent: true, moveSpent: true };
    const slot = sneakSlot(hotbarSlotsFor(input({ sneak: { active: true }, turn: spent })));
    expect(slot).toMatchObject({ label: CPRED_SNEAK_STOP_LABEL, disabled: null });
    const gm = sneakSlot(hotbarSlotsFor(input({ sneak: { active: true }, isGm: true })));
    expect(gm?.disabled).toBeNull();
  });

  it('wejście w walce kosztuje Akcję, a MG nie prosi sam siebie', () => {
    const spent = { actionSpent: true, moveSpent: false };
    expect(
      sneakSlot(hotbarSlotsFor(input({ sneak: { active: false }, turn: spent })))?.disabled,
    ).toBeTruthy();
    expect(
      sneakSlot(hotbarSlotsFor(input({ sneak: { active: false }, isGm: true })))?.disabled,
    ).toBe(CPRED_SNEAK_GM_REFUSAL);
    expect(
      sneakSlot(hotbarSlotsFor(input({ sneak: { active: false }, statuses: ['unconscious'] })))
        ?.disabled,
    ).toBeTruthy();
  });
});

describe('cpredTurnExhausted — kiedy „Kończę turę” pulsuje (etap 63a)', () => {
  const spend = (state: CpredTurnState, what: CpredTurnSpend) => {
    const result = spendCpredTurn(state, what);
    if (!result.ok) throw new Error(result.error);
    return result.state;
  };
  const shot = (rof: number): CpredTurnSpend => ({
    kind: 'attack',
    weaponRowId: 'w',
    weaponName: 'Pistolet',
    rof,
  });

  it('waits for the second attack of an LA 2 weapon, not for the metres', () => {
    const fresh = freshCpredTurn({ metresPerMove: 12 });
    expect(cpredTurnExhausted(null)).toBe(false);
    expect(cpredTurnExhausted(cpredTurnBudget(fresh))).toBe(false);
    const once = spend(fresh, shot(2));
    expect(cpredTurnExhausted(cpredTurnBudget(once))).toBe(false);
    expect(cpredTurnExhausted(cpredTurnBudget(spend(once, shot(2))))).toBe(true);
    expect(cpredTurnExhausted(cpredTurnBudget(spend(fresh, shot(1))))).toBe(true);
  });

  it('counts an Action spent on anything else, a wound and a pending Death Save', () => {
    const fresh = freshCpredTurn({ metresPerMove: 12 });
    const reload = spend(fresh, { kind: 'action', actionId: CPRED_ACTION_RELOAD });
    expect(cpredTurnExhausted(cpredTurnBudget(reload))).toBe(true);
    const wounded = freshCpredTurn({ metresPerMove: 12 }, { noAction: 'Uraz' });
    expect(cpredTurnExhausted(cpredTurnBudget(wounded))).toBe(true);
    const dying = freshCpredTurn({ metresPerMove: 12 }, { noAction: 'Uraz', deathSave: true });
    expect(cpredTurnExhausted(cpredTurnBudget(dying))).toBe(false);
  });
});

describe('gołe ręce bez wpisu w kompendium (03.11.2026, pytanie MG)', () => {
  // Publiczna próbka kompendium (instancja E2E) nie ma `weapon.brawling` —
  // wiersz rozwiązuje się do `null`, a ostatni szczebel ikony to pistolet.
  it('Bijatyka rysuje pięść, Sztuki walki — swoją sylwetkę', () => {
    const slots = weaponSlots(
      hotbarSlotsFor(
        input({
          sheet: {
            weapons: [
              weaponRow({
                id: 'bare-hands.brawling',
                name: 'Bijatyka',
                compendiumId: 'weapon.brawling',
                ammoMax: 0,
              }),
              weaponRow({
                id: 'bare-hands.martial-arts',
                name: 'Sztuki walki',
                compendiumId: 'weapon.martial-arts',
                ammoMax: 0,
              }),
            ],
          },
          resolve: () => null,
        }),
      ),
    );
    expect(slots.find((slot) => slot.label === 'Bijatyka')?.icon).toBe('fist');
    expect(slots.find((slot) => slot.label === 'Sztuki walki')?.icon).toBe('martial-arts');
  });

  it('broń wpisana ręcznie bez wpisu dalej ma pistolet', () => {
    const slots = weaponSlots(hotbarSlotsFor(input({ resolve: () => null })));
    expect(slots[0]?.icon).toBe(cpredWeaponIcon(null));
  });
});
