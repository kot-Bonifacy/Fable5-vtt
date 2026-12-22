import { describe, expect, it } from 'vitest';
import type { CpredAttackMeta } from '@vtt/shared';
import { judgeCone } from './realtime/attacks/verdict.js';
import type { BlastTarget } from './realtime/areas.js';

/**
 * A spread of shot judged per figure (house rule 28.11.2026): one attack roll,
 * held against the DV of each figure's own distance in the cone.
 */
describe('judgeCone', () => {
  const meta = {
    dv: 13,
    coneDvTable: [13, 15, 20, null, null, null, null, null],
  } as unknown as CpredAttackMeta;

  function row(name: string, metres: number, extra: Partial<BlastTarget['view']> = {}) {
    return { view: { tokenId: name, name, metres, canEvade: true, ...extra } } as BlastTarget;
  }

  it('hits the close ones and misses the far ones with the same roll', () => {
    const judged = judgeCone([row('blisko', 4), row('średnio', 10), row('daleko', 20)], meta, 16);
    expect(judged.map((entry) => [entry.view.name, entry.view.dv, entry.view.spared])).toEqual([
      ['blisko', 13, undefined],
      ['średnio', 15, undefined],
      ['daleko', 20, 'missed'],
    ]);
    // A missed figure has nothing to dodge.
    expect(judged[2]!.view.canEvade).toBeUndefined();
    expect(judged[0]!.view.canEvade).toBe(true);
  });

  it('needs to beat the DV, not reach it', () => {
    const [entry] = judgeCone([row('remis', 10)], meta, 15);
    expect(entry!.view.spared).toBe('missed');
  });

  it('leaves whoever a wall already spared spared by the wall', () => {
    const [entry] = judgeCone(
      [row('za ścianą', 4, { spared: 'wall', canEvade: undefined })],
      meta,
      30,
    );
    expect(entry!.view.spared).toBe('wall');
    expect(entry!.view.dv).toBe(13);
  });
});
