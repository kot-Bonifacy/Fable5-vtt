import { describe, expect, it } from 'vitest';
import { readSheetSenses } from './sheets.js';

/** Zmysły figury z surowego JSON-u karty: chrom, EMP i gogle (etap 85). */

const senses = (sheet: object) => readSheetSenses({ data: JSON.stringify(sheet) });
const NONE = { night: false, thermal: false };

describe('readSheetSenses', () => {
  const eye = (id: string, bodySlot: string) => ({
    id,
    name: 'Noktowizja',
    compendiumId: 'cyberware.noktowizja',
    type: 'cyberoptics',
    bodySlot,
  });

  it('para w dwóch oczach patrzy, dwie sztuki w jednym oku — nie', () => {
    const night = { visionMode: 'night' };
    expect(senses({ ...night, cyberware: [eye('a', 'eyeLeft'), eye('b', 'eyeRight')] })).toEqual({
      night: true,
      thermal: false,
    });
    expect(senses({ ...night, cyberware: [eye('a', 'eyeLeft'), eye('b', 'eyeLeft')] })).toEqual(
      NONE,
    );
  });

  it('chrom wyłączony impulsem EMP nie patrzy na mapie', () => {
    const sheet = { visionMode: 'night', cyberware: [eye('a', 'eyeLeft'), eye('b', 'eyeRight')] };
    expect(senses({ ...sheet, empOff: { rowIds: ['a'] } })).toEqual(NONE);
  });

  it('gogle patrzą tylko założone, a smartkulary i lornetka — nigdy', () => {
    const goggles = { id: 'g', name: 'Gogle termowizyjne', qty: 1 };
    const thermal = { visionMode: 'thermal' };
    expect(senses({ ...thermal, gear: [goggles] })).toEqual(NONE);
    expect(senses({ ...thermal, gear: [{ ...goggles, connected: true }] })).toEqual({
      night: false,
      thermal: true,
    });
    for (const name of ['Lornetka', 'Smartkulary']) {
      expect(senses({ ...thermal, gear: [{ ...goggles, name, connected: true }] })).toEqual(NONE);
    }
  });
});
