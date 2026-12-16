import { describe, expect, it } from 'vitest';
import { reinforcementEta, reinforcementNotice } from './reinforcements.js';

const row = (id: string, label: string, round: number) => ({ id, label, count: 4, round });

describe('posiłki w drodze na pasie kolejki', () => {
  it('odmienia Rundy i mówi „lada moment”, gdy termin minął', () => {
    expect(reinforcementEta({ round: 3 }, 2)).toBe('za 1 Rundę');
    expect(reinforcementEta({ round: 4 }, 2)).toBe('za 2 Rundy');
    expect(reinforcementEta({ round: 7 }, 2)).toBe('za 5 Rund');
    expect(reinforcementEta({ round: 2 }, 2)).toBe('lada moment');
  });

  it('pokazuje najbliższą grupę, a resztę liczy i wypisuje w dymku', () => {
    expect(reinforcementNotice([], 1)).toBeNull();
    expect(reinforcementNotice([row('a', 'Krawężnicy', 3)], 1)).toEqual({
      text: 'Wsparcie za 2 Rundy',
      title: 'W drodze: Krawężnicy ×4 za 2 Rundy',
    });
    const two = reinforcementNotice([row('a', 'C-SWAT', 5), row('b', 'Krawężnicy', 3)], 1);
    expect(two?.text).toBe('Wsparcie za 2 Rundy (+1)');
    expect(two?.title).toBe('W drodze: Krawężnicy ×4 za 2 Rundy · C-SWAT ×4 za 4 Rundy');
  });
});
