import { describe, expect, it } from 'vitest';
import type { SceneView, TokenView } from '@vtt/shared';
import { surgeonNear } from './chrome-reach.js';

/** Siatka 100 px, 2 m na pole — sąsiednie pole to zasięg ręki. */
const scene = {
  id: 's1',
  grid: {
    sizePx: 100,
    offsetX: 0,
    offsetY: 0,
    color: '#fff',
    alpha: 1,
    visible: true,
    players: false,
  },
  metersPerSquare: 2,
} as unknown as SceneView;

function token(id: string, x: number, extra: Partial<TokenView> = {}): TokenView {
  return { id, sceneId: 's1', x, y: 0, size: 1, name: id, ...extra } as unknown as TokenView;
}

describe('surgeonNear (etap 77c)', () => {
  const patient = token('ola', 0, { characterId: 'c-ola' });

  it('daje najbliższego Medyka z Chirurgią w zasięgu ręki', () => {
    const tokens = {
      ola: patient,
      far: token('far', 500, { characterId: 'c-far', chromeClinic: true }),
      near: token('near', 100, { characterId: 'c-near', chromeClinic: true }),
    };
    expect(surgeonNear(tokens, scene, 'c-ola')?.id).toBe('near');
  });

  it('nikogo, gdy Medyk stoi dalej niż ręka albo nie wszczepia', () => {
    const tokens = {
      ola: patient,
      far: token('far', 300, { characterId: 'c-far', chromeClinic: true }),
      nurse: token('nurse', 100, { characterId: 'c-nurse', clinic: true }),
    };
    expect(surgeonNear(tokens, scene, 'c-ola')).toBeNull();
  });

  it('własna figura pacjenta się nie liczy, figura z innej sceny też', () => {
    const tokens = {
      ola: token('ola', 0, { characterId: 'c-ola', chromeClinic: true }),
      other: token('other', 100, { characterId: 'c-x', chromeClinic: true, sceneId: 's2' }),
    };
    expect(surgeonNear(tokens, scene, 'c-ola')).toBeNull();
    expect(surgeonNear(tokens, null, 'c-ola')).toBeNull();
  });
});
