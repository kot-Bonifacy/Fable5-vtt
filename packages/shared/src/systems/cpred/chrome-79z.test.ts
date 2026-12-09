/**
 * Etap 79z — zamknięcie weryfikacji chromu. Znalezisko drugiego rozegrania
 * „Dnia w Klinice”: przypomnienie EMP na początku tury mówiło „MG mówi które”,
 * choć karta od 79g2 zna wylosowane wiersze (`empOff`).
 */
import { describe, expect, it } from 'vitest';
import { cpredEmpReminder, type CpredEmpSheet } from './chromeemp.js';
import { cpredTurnReminders } from './statuses.js';

const sheet: CpredEmpSheet = {
  cyberware: [
    { id: 'eye', name: 'Cyberoko', type: 'cyberoptics', foundation: true, bodySlot: 'eyeRight' },
    { id: 'scope', name: 'Celownik optyczny', slotFamily: 'cyberoptics', bodySlot: 'eyeRight' },
    { id: 'link', name: 'Sprzęg neuralny', type: 'neuralware', foundation: true },
    { id: 'socket', name: 'Gniazdo czipów', slotFamily: 'neuralware' },
  ],
  empOff: { rowIds: ['scope', 'socket'] },
};

describe('79z: przypomnienie EMP nazywa zgaszony chrom', () => {
  it('nazywa wylosowane wiersze w kolejności losowania', () => {
    expect(cpredEmpReminder(sheet)).toBe(
      'Impuls EMP wyłączył ci: Celownik optyczny, Gniazdo czipów — do zejścia statusu EMP.',
    );
  });

  it('podstawa dostaje dopisek „z opcjami”, jak na karcie skutku', () => {
    expect(cpredEmpReminder({ ...sheet, empOff: { rowIds: ['eye'] } })).toContain(
      'Cyberoko (prawe) z opcjami',
    );
  });

  it('bez wylosowanych wierszy — nic (zostaje zdanie ogólne)', () => {
    expect(cpredEmpReminder({ ...sheet, empOff: null })).toBeNull();
    expect(cpredEmpReminder({ ...sheet, empOff: { rowIds: ['gone'] } })).toBeNull();
  });

  it('cpredTurnReminders: karta podana — nazwy, bez karty — zdanie ogólne', () => {
    expect(cpredTurnReminders(['emp'], { empSheet: sheet })).toEqual([
      'Impuls EMP wyłączył ci: Celownik optyczny, Gniazdo czipów — do zejścia statusu EMP.',
    ]);
    const plain = cpredTurnReminders(['emp']);
    expect(plain).toHaveLength(1);
    expect(plain[0]).toContain('MG mówi które');
    expect(cpredTurnReminders(['emp'], { empSheet: { cyberware: [], empOff: null } })).toEqual(
      plain,
    );
  });

  it('inne statusy bez zmian', () => {
    expect(cpredTurnReminders(['suppressed', 'emp'], { empSheet: sheet })[0]).toContain('osłony');
  });
});
