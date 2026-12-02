import { describe, expect, it } from 'vitest';
import type { CyberwareEntry } from '@vtt/shared';
import { withBackfilledCyberware } from './cyberware-backfill.js';

const entries: Record<string, CyberwareEntry> = {
  'cyberware.gniazdo': {
    id: 'cyberware.gniazdo',
    category: 'cyberware',
    name: 'Gniazdo',
    cost: 1,
    type: 'neuralware',
    chipSockets: 1,
  },
  'cyberware.ostrze': {
    id: 'cyberware.ostrze',
    category: 'cyberware',
    name: 'Ostrze',
    cost: 1,
    type: 'cyberlimb',
    limb: 'arm',
  },
};
const lookup = (id: string) => entries[id];

describe('withBackfilledCyberware (etap 76a)', () => {
  it('stare Gniazdo czipów dostaje chipSockets i gniazdo Sprzęgu, reszta karty bez zmian', () => {
    const raw = JSON.stringify({
      notes: 'bez zmian',
      cyberware: [
        {
          id: 'g',
          name: 'Gniazdo',
          notes: '',
          compendiumId: 'cyberware.gniazdo',
          type: 'neuralware',
          slotCost: 0,
        },
        { id: 'o', name: 'Ostrze', notes: '', compendiumId: 'cyberware.ostrze', type: 'cyberlimb' },
        { id: 'w', name: 'Własny MG', notes: '', type: 'cyberlimb' },
      ],
    });
    const next = JSON.parse(withBackfilledCyberware(raw, lookup)!);
    expect(next.notes).toBe('bez zmian');
    expect(next.cyberware[0]).toEqual({
      id: 'g',
      name: 'Gniazdo',
      notes: '',
      compendiumId: 'cyberware.gniazdo',
      type: 'neuralware',
      chipSockets: 1,
    });
    expect(next.cyberware[1]).toMatchObject({ limb: 'arm' });
    expect(next.cyberware[2]).toEqual({ id: 'w', name: 'Własny MG', notes: '', type: 'cyberlimb' });
    // Drugie przejście nie ma czego dopisać.
    expect(withBackfilledCyberware(JSON.stringify(next), lookup)).toBeNull();
  });

  it('karta bez chromu, zepsuty JSON i nieznany wpis — bez zmian', () => {
    expect(withBackfilledCyberware('{', lookup)).toBeNull();
    expect(withBackfilledCyberware(JSON.stringify({ cyberware: [] }), lookup)).toBeNull();
    expect(
      withBackfilledCyberware(
        JSON.stringify({ cyberware: [{ id: 'x', compendiumId: 'cyberware.nieznany' }] }),
        lookup,
      ),
    ).toBeNull();
  });
});
