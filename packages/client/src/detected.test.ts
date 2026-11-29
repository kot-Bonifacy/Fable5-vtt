import { describe, expect, it } from 'vitest';
import type { SceneView, ThermalBlip, TokenView } from '@vtt/shared';
import { detectedEntries } from './map/detected.js';

const SCENE = {
  id: 's1',
  visibility: 'dynamic',
  dark: true,
  grid: { sizePx: 100 },
} as Pick<SceneView, 'id' | 'visibility' | 'dark' | 'grid'>;

function token(patch: Partial<TokenView> & { id: string }): TokenView {
  return {
    sceneId: 's1',
    name: patch.id,
    x: 0,
    y: 0,
    size: 1,
    ownerId: null,
    hidden: false,
    disposition: null,
    ...patch,
  } as TokenView;
}

const EYES = token({
  id: 'iskra',
  ownerId: 'u1',
  senses: { night: true, thermal: true },
});
const blip = (id: string, x: number, heat: ThermalBlip['heat'] = 'warm'): ThermalBlip => ({
  id,
  x,
  y: 50,
  size: 'medium',
  heat,
});

describe('pasek wykrytych (etap 75c)', () => {
  it('wrogowie i sygnatury, najbliższy pierwszy', () => {
    const entries = detectedEntries({
      isGm: false,
      scene: SCENE,
      tokens: [
        EYES,
        token({ id: 'szerszen', x: 900, disposition: 'hostile' }),
        token({ id: 'handlarz', x: 300, disposition: 'neutral' }),
        token({ id: 'kolega', x: 200, ownerId: 'u2' }),
      ],
      blips: [blip('b-far', 1950, 'hot'), blip('b-near', 550)],
    });
    expect(entries?.map((entry) => entry.key)).toEqual([
      'blip:b-near',
      'foe:szerszen',
      'blip:b-far',
    ]);
    expect(entries?.[1]).toMatchObject({ x: 950, y: 50, extent: 100, label: 'Wróg: szerszen' });
    expect(entries?.[2]?.label).toBe('Sygnatura ciepła — gorąca');
  });

  it('bez termowizji, na jasnej scenie i u MG paska nie ma', () => {
    const tokens = [token({ id: 'szerszen', disposition: 'hostile' })];
    expect(detectedEntries({ isGm: false, scene: SCENE, tokens, blips: [] })).toBeNull();
    expect(
      detectedEntries({
        isGm: false,
        scene: { ...SCENE, dark: false },
        tokens: [EYES, ...tokens],
        blips: [],
      }),
    ).toBeNull();
    expect(
      detectedEntries({ isGm: true, scene: SCENE, tokens: [EYES, ...tokens], blips: [] }),
    ).toBeNull();
    // Posiadacz bez nikogo w polu — pusty pasek, nie brak paska.
    expect(detectedEntries({ isGm: false, scene: SCENE, tokens: [EYES], blips: [] })).toEqual([]);
  });
});
