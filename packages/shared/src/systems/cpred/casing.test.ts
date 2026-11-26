import { describe, expect, it } from 'vitest';
import {
  CPRED_CASING_NAME,
  CPRED_CASING_ROW_ID,
  cpredCasingRow,
  cpredIsCasingRow,
} from './casing.js';
import { createDefaultCharacterData, type CpredArmorRow } from './character.js';
import { effectiveArmor } from './damage.js';
import { cpredAllItemRefs, cpredInventoryView, cpredMoveItems } from './inventory.js';
import { cpredPlayerItemPatchProblem } from './itemlocks.js';
import { cpredSighting, cpredSightingLine, CPRED_SIGHTING_CASING_PLACE } from './sighting.js';
import { cpredItemRowIcon } from './itemicons.js';
import { cpredMerchantShelf } from './merchant.js';

const kevlar: CpredArmorRow = {
  id: 'kev',
  name: 'Kevlar',
  notes: '',
  sp: 7,
  spCurrent: 7,
  location: 'body',
};

function turret(extra: CpredArmorRow[] = []) {
  return { ...createDefaultCharacterData(), armor: [cpredCasingRow(11)!, ...extra] };
}

describe('pancerna obudowa maszyny (26.11.2026)', () => {
  it('wiersz: zastrzeżone id, korpus z głową jednym OB, OB w skali pancerza', () => {
    expect(cpredCasingRow(11)).toEqual({
      id: CPRED_CASING_ROW_ID,
      name: CPRED_CASING_NAME,
      notes: '',
      sp: 11,
      spCurrent: 11,
      location: 'body',
      coversHead: true,
    });
    expect(cpredCasingRow(0)).toBeNull();
    expect(cpredCasingRow(-3)).toBeNull();
    expect(cpredCasingRow(Number.NaN)).toBeNull();
    expect(cpredCasingRow(99)!.sp).toBe(30);
    expect(cpredIsCasingRow(CPRED_CASING_ROW_ID)).toBe(true);
    expect(cpredIsCasingRow(kevlar)).toBe(false);
  });

  it('chroni głowę i korpus jak każdy pancerz', () => {
    const data = turret();
    expect(effectiveArmor(data.armor, 'body')?.id).toBe(CPRED_CASING_ROW_ID);
    expect(effectiveArmor(data.armor, 'head')?.id).toBe(CPRED_CASING_ROW_ID);
  });

  it('nie jest przedmiotem: brak w widoku wymiany, „Zabierz wszystko” i przeniesieniu', () => {
    const data = turret([kevlar]);
    expect(cpredInventoryView(data).map((view) => view.rowId)).toEqual(['kev']);
    expect(cpredAllItemRefs(data)).toEqual([{ list: 'armor', rowId: 'kev' }]);
    const moved = cpredMoveItems(data, createDefaultCharacterData(), [
      { list: 'armor', rowId: CPRED_CASING_ROW_ID },
    ]);
    expect(moved).toEqual({ ok: false, error: 'ITEM_NOT_FOUND' });
    // Przeniesienie czegoś innego zostawia obudowę na miejscu.
    const rest = cpredMoveItems(data, createDefaultCharacterData(), [
      { list: 'armor', rowId: 'kev' },
    ]);
    expect(rest.ok && rest.result.from.armor.map((row) => row.id)).toEqual([CPRED_CASING_ROW_ID]);
  });

  it('nie stoi na półce handlarza — ani dla gracza, ani dla MG', () => {
    const shelf = cpredMerchantShelf(
      { ...turret([kevlar]), weapons: [] },
      {},
      1,
      { priceOf: () => null },
      { forGm: true },
    );
    expect(shelf.map((row) => row.rowId)).toEqual(['kev']);
  });

  it('łata gracza nie wyrzuca, nie zdejmuje ani nie przekłada obudowy; OB w dół wolno', () => {
    const data = turret([kevlar]);
    const casing = data.armor[0]!;
    expect(cpredPlayerItemPatchProblem(data, { armor: [kevlar] })).toBe('ITEM_LOCKED');
    expect(
      cpredPlayerItemPatchProblem(data, { armor: [{ ...casing, equipped: false }, kevlar] }),
    ).toBe('ITEM_LOCKED');
    expect(
      cpredPlayerItemPatchProblem(data, { armor: [{ ...casing, location: 'head' }, kevlar] }),
    ).toBe('ITEM_LOCKED');
    expect(
      cpredPlayerItemPatchProblem(data, { armor: [{ ...casing, spCurrent: 10 }, kevlar] }),
    ).toBeNull();
    // Zwykły pancerz obok dalej da się wyrzucić.
    expect(cpredPlayerItemPatchProblem(data, { armor: [casing] })).toBeNull();
  });

  it('oględziny: obudowa jako obudowa całej maszyny, nie „pancerz na głowie i korpusie”', () => {
    const glance = cpredSighting(turret());
    expect(glance.armor).toEqual([
      {
        location: 'body',
        coversHead: true,
        casing: true,
        locationLabel: CPRED_SIGHTING_CASING_PLACE,
        name: CPRED_CASING_NAME,
      },
    ]);
    expect(cpredSightingLine(glance)).toBe(`${CPRED_CASING_NAME} · Puste ręce`);
    const detail = cpredSighting(turret(), { detailed: true });
    expect(detail.armor[0]).toMatchObject({ casing: true, sp: 11, spCurrent: 11 });
  });

  it('miniatura wiersza: sylwetka obudowy, nie kurtka z kapturem', () => {
    const icon = cpredItemRowIcon(
      'armor',
      { id: CPRED_CASING_ROW_ID, armorLocation: 'body', coversHead: true },
      () => undefined,
      { weaponTypeById: new Map() },
    );
    expect(icon).toBe('casing');
  });
});
