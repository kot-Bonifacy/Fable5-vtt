import { describe, expect, it } from 'vitest';
import type { TokenDisposition } from '@vtt/shared';
import { settledDispositionOrder } from './disposition.js';

/** Figura NPC-a (bez właściciela) z jawną postawą. */
const npc = (id: string, disposition: TokenDisposition) => ({ id, disposition, ownerId: null });
const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

describe('settledDispositionOrder (zaległość z 04.12)', () => {
  it('pierwszy rysunek: wrogie na górze, w grupie kolejność sceny', () => {
    const rows = settledDispositionOrder(
      [],
      [npc('a', 'neutral'), npc('b', 'hostile'), { id: 'p', disposition: null, ownerId: 'u1' }],
    );
    expect(ids(rows)).toEqual(['b', 'a', 'p']);
  });

  it('zmiana postawy nie przestawia wiersza, który już stoi', () => {
    const before = ['b', 'a', 'c'];
    const rows = settledDispositionOrder(before, [
      npc('a', 'hostile'),
      npc('b', 'hostile'),
      npc('c', 'neutral'),
    ]);
    expect(ids(rows)).toEqual(['b', 'a', 'c']);
  });

  it('nowa figura wchodzi na koniec swojej grupy, zdjęta wypada', () => {
    const rows = settledDispositionOrder(
      ['b', 'a', 'gone', 'p'],
      [
        npc('a', 'neutral'),
        npc('b', 'hostile'),
        { id: 'p', disposition: null, ownerId: 'u1' },
        npc('new-foe', 'hostile'),
        npc('new-npc', 'neutral'),
      ],
    );
    expect(ids(rows)).toEqual(['b', 'new-foe', 'a', 'new-npc', 'p']);
  });
});
