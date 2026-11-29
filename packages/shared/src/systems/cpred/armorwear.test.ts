import { describe, expect, it } from 'vitest';
import type { CpredArmorRow } from './character.js';
import {
  cpredArmorSlotBlocker,
  cpredArmorWearActionId,
  cpredArmorWearChanges,
  cpredArmorWearPatched,
  cpredArmorWearProblem,
} from './armorwear.js';
import { CPRED_CASING_ROW_ID } from './casing.js';
import { CPRED_ACTION_ARMOR_OFF, CPRED_ACTION_ARMOR_ON, CPRED_ACTION_SHIELD } from './turn.js';

function piece(
  id: string,
  location: CpredArmorRow['location'],
  extra: Partial<CpredArmorRow> = {},
) {
  return { id, name: id, notes: '', sp: 11, spCurrent: 11, location, ...extra } as CpredArmorRow;
}

describe('pancerz w walce (29.11.2026)', () => {
  const jacket = piece('jacket', 'body');
  const vest = piece('vest', 'body', { equipped: false });
  const helmet = piece('helmet', 'head', { equipped: false });
  const hood = piece('hood', 'body', { coversHead: true, equipped: false });

  it('omyłkowy gest niczego nie zmienia', () => {
    expect(cpredArmorWearChanges(jacket, 'wear')).toBe(false);
    expect(cpredArmorWearChanges(jacket, 'remove')).toBe(true);
    expect(cpredArmorWearChanges(vest, 'remove')).toBe(false);
  });

  it('w walce na zajęte miejsce się nie zakłada, poza walką tak', () => {
    const armor = [jacket, vest, helmet];
    expect(cpredArmorWearProblem(armor, vest, 'wear', true)).toBe('ARMOR_SLOT_TAKEN');
    expect(cpredArmorWearProblem(armor, vest, 'wear', false)).toBeNull();
    expect(cpredArmorWearProblem(armor, helmet, 'wear', true)).toBeNull();
    expect(cpredArmorWearProblem(armor, jacket, 'remove', true)).toBeNull();
  });

  it('sztuka z kapturem zajmuje głowę i korpus', () => {
    const wornHelmet = { ...helmet, equipped: true };
    expect(cpredArmorSlotBlocker([wornHelmet, hood], hood)?.id).toBe('helmet');
    expect(cpredArmorSlotBlocker([{ ...hood, equipped: true }, helmet], helmet)?.id).toBe('hood');
  });

  it('obudowy maszyny gest nie rusza', () => {
    const casing = piece(CPRED_CASING_ROW_ID, 'body');
    expect(cpredArmorWearProblem([casing], casing, 'remove', false)).toBe('ARMOR_CASING');
  });

  it('tarcza płaci „Przygotuj/upuść tarczę”, pancerz własne Akcje', () => {
    expect(cpredArmorWearActionId(piece('s', 'shield'), 'wear')).toBe(CPRED_ACTION_SHIELD);
    expect(cpredArmorWearActionId(piece('s', 'shield'), 'remove')).toBe(CPRED_ACTION_SHIELD);
    expect(cpredArmorWearActionId(vest, 'wear')).toBe(CPRED_ACTION_ARMOR_ON);
    expect(cpredArmorWearActionId(jacket, 'remove')).toBe(CPRED_ACTION_ARMOR_OFF);
  });

  it('łata zmieniająca `equipped` istniejącego wiersza jest wykryta, nowy wiersz nie', () => {
    expect(cpredArmorWearPatched([jacket], [{ ...jacket, equipped: false }])).toBe(true);
    expect(cpredArmorWearPatched([jacket], [{ ...jacket, notes: 'x' }])).toBe(false);
    expect(cpredArmorWearPatched([jacket], [jacket, helmet])).toBe(false);
    expect(cpredArmorWearPatched([jacket, vest], [vest])).toBe(false);
  });
});
