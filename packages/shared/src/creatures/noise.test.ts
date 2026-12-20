import { describe, expect, it } from 'vitest';
import {
  buildNoiseSchema,
  compileNoisePrompt,
  creatureNoiseReflex,
  parseNoiseDecision,
  type CreatureNoise,
} from './index.js';

/** Etap 88a: huk przy psie — sam głos i gest, od razu. */

const noise = (over: Partial<CreatureNoise> = {}): CreatureNoise => ({
  name: 'Reks',
  temperament: 'alert',
  quiet: false,
  kind: 'shot',
  distanceM: 6,
  shooter: { label: 'Bolec', pack: false, owner: false },
  atHerd: false,
  lessons: [],
  ...over,
});

describe('huk', () => {
  it('odruch zależy od charakteru i od tego, kto strzelał', () => {
    expect(creatureNoiseReflex(noise())).toMatchObject({ sound: 'bark_loud', body: 'hackles' });
    expect(creatureNoiseReflex(noise({ temperament: 'fearful', kind: 'blast' }))).toMatchObject({
      sound: 'whine',
      body: 'crouch',
    });
    const own = { shooter: { label: 'Iskra', pack: true, owner: true } };
    expect(creatureNoiseReflex(noise({ temperament: 'aggressive', ...own }))).toMatchObject({
      sound: 'none',
      body: 'hackles',
    });
    // Lękliwy boi się także broni swoich.
    expect(creatureNoiseReflex(noise({ temperament: 'fearful', ...own })).sound).toBe('whine');
    // „Cicho”: ujadanie przechodzi w niski warkot albo ciszę.
    expect(creatureNoiseReflex(noise({ quiet: true })).sound).not.toBe('bark_loud');
  });

  it('schemat to sam dźwięk i gest; prompt opisuje huk', () => {
    const schema = buildNoiseSchema(noise({ quiet: true }));
    expect(schema.required).toEqual(['sound', 'body']);
    expect((schema.properties as Record<string, { enum: string[] }>).sound!.enum).not.toContain(
      'bark',
    );
    const prompt = compileNoisePrompt(noise({ atHerd: true }));
    expect(prompt.user).toBe('Huk! strzał 6 m od psa, strzelał Bolec, w psa albo właściciela.');
    expect(prompt.system).toContain('ruszy się dopiero w swojej kolejce');
  });

  it('zły dźwięk bierze odruch, cisza i spokój modelu zostają', () => {
    expect(parseNoiseDecision('{"sound":"miau","body":"wag"}', noise())).toEqual({
      ok: true,
      decision: { action: 'stay', target: 'none', sound: 'bark_loud', body: 'wag' },
    });
    expect(parseNoiseDecision('{"sound":"none","body":"none"}', noise())).toMatchObject({
      ok: true,
      decision: { sound: 'none', body: 'none' },
    });
    expect(parseNoiseDecision('nic', noise())).toEqual({
      ok: false,
      error: 'CREATURE_UNPARSABLE',
    });
  });
});
