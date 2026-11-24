import { describe, expect, it } from 'vitest';
import { withHoodedArmor } from './armor-hood.js';

const fits = (id: string) => id === 'armor.jacket';

describe('withHoodedArmor (24.11.2026)', () => {
  it('scala parę korpus + „(głowa)” w kurtkę z kapturem i nie rusza reszty karty', () => {
    const raw = JSON.stringify({
      notes: 'bez zmian',
      armor: [
        {
          id: 'b',
          name: 'Kurtka',
          compendiumId: 'armor.jacket',
          notes: '',
          sp: 11,
          spCurrent: 11,
          location: 'body',
        },
        {
          id: 'h',
          name: 'Kurtka (głowa)',
          compendiumId: 'armor.jacket',
          notes: '',
          sp: 11,
          spCurrent: 9,
          location: 'head',
        },
      ],
    });
    const next = JSON.parse(withHoodedArmor(raw, fits)!);
    expect(next.notes).toBe('bez zmian');
    expect(next.armor).toEqual([
      {
        id: 'b',
        name: 'Kurtka',
        compendiumId: 'armor.jacket',
        notes: '',
        sp: 11,
        spCurrent: 9,
        location: 'body',
        coversHead: true,
      },
    ]);
  });

  it('zwraca null, gdy nie ma czego scalać albo JSON jest zepsuty', () => {
    expect(withHoodedArmor('{', fits)).toBeNull();
    expect(withHoodedArmor(JSON.stringify({ armor: [] }), fits)).toBeNull();
    expect(
      withHoodedArmor(
        JSON.stringify({
          armor: [{ id: 'x', name: 'Hełm', notes: '', sp: 7, spCurrent: 7, location: 'head' }],
        }),
        fits,
      ),
    ).toBeNull();
  });
});
