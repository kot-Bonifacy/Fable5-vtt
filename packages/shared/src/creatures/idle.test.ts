import { describe, expect, it } from 'vitest';
import {
  CREATURE_IDLE_MAX_MS,
  CREATURE_IDLE_MIN_MS,
  availableIdleActs,
  buildIdleSchema,
  compileIdlePrompt,
  composeIdleLine,
  creatureIdleDelayMs,
  creatureIdleReflex,
  creatureIdleSpots,
  creatureIdleVisitable,
  parseIdleDecision,
  type CreatureIdle,
  type CreatureIdleFigure,
  type CreatureSpot,
} from './index.js';

/** Etap 88c: inicjatywa w spokoju — co pies robi sam z siebie. */

const door: CreatureSpot = {
  id: 'wall:7',
  kind: 'door',
  label: '',
  distanceM: 5,
  threatM: null,
};
const crate: CreatureSpot = {
  id: 'token:c1',
  kind: 'container',
  label: 'Skrzynia Arasaki',
  distanceM: 3,
  threatM: null,
};
const barman: CreatureIdleFigure = {
  id: 'barman',
  label: 'Barman',
  distanceM: 6,
  attitude: 'neutral',
  pack: false,
  approachable: true,
};

const idle = (over: Partial<CreatureIdle> = {}): CreatureIdle => ({
  name: 'Reks',
  temperament: 'alert',
  quiet: false,
  canWander: true,
  calmMinutes: 9,
  owner: { distanceM: 1 },
  spots: [door, crate],
  figures: [barman],
  recent: [],
  lessons: [],
  ...over,
});

/** Kości po kolei; po wyczerpaniu zawsze 1. */
const dice =
  (...faces: number[]) =>
  (sides: number) =>
    Math.min(sides, faces.shift() ?? 1);

describe('inicjatywa w spokoju', () => {
  it('pauza spokoju mieści się w 8–12 min', () => {
    expect(creatureIdleDelayMs(() => 1)).toBe(CREATURE_IDLE_MIN_MS);
    expect(creatureIdleDelayMs((sides) => sides)).toBe(CREATURE_IDLE_MAX_MS);
  });

  it('bez nóg zostają same gesty, a ostatnia czynność wypada z menu', () => {
    expect(availableIdleActs(idle({ canWander: false }))).toEqual([
      'yawn',
      'scratch',
      'stretch',
      'shake',
      'roll',
    ]);
    expect(availableIdleActs(idle())).toContain('explore');
    expect(availableIdleActs(idle({ recent: ['explore', 'yawn'] }))).not.toContain('explore');
    expect(availableIdleActs(idle({ recent: ['explore', 'yawn'] }))).toContain('yawn');
  });

  it('pies omija zagrożenie: miejsce przy Wrogu, Wroga i tego, kogo się boi', () => {
    const near = { ...door, threatM: 3 };
    expect(creatureIdleSpots(idle({ spots: [near, crate] }))).toEqual([crate]);
    const foe = { ...barman, id: 'foe', attitude: 'hostile' as const };
    const feared = {
      ...barman,
      id: 'zbir',
      memory: { feeling: 'fears' as const, cause: 'hurt-owner' as const },
    };
    expect(creatureIdleVisitable(idle({ figures: [foe, feared, barman] }))).toEqual([barman]);
  });

  it('lękliwy podchodzi tylko do swoich i do tego, kogo lubi', () => {
    const friend = { ...barman, id: 'lena', pack: true };
    const liked = {
      ...barman,
      id: 'wet',
      memory: { feeling: 'likes' as const, cause: 'healed' as const },
    };
    const visitable = creatureIdleVisitable(
      idle({ temperament: 'fearful', figures: [barman, friend, liked] }),
    );
    expect(visitable.map((figure) => figure.id)).toEqual(['lena', 'wet']);
  });

  it('schemat i prompt: miejsca p…, figury f…, nazwa skrzyni tylko w prompcie, pamięć przy figurze', () => {
    const liked = { ...barman, memory: { feeling: 'likes' as const, cause: 'healed' as const } };
    const state = idle({ figures: [liked], recent: ['yawn'] });
    const schema = buildIdleSchema(state) as {
      properties: { act: { enum: string[] }; target: { enum: string[] } };
    };
    expect(schema.properties.act.enum).not.toContain('yawn');
    expect(schema.properties.target.enum).toEqual(['none', 'p1', 'p2', 'f1']);
    const { user } = compileIdlePrompt(state);
    expect(user).toContain('p1: drzwi, 5 m');
    expect(user).toContain('p2: skrzynia „Skrzynia Arasaki”, 3 m');
    expect(user).toContain('f1: Barman, nieznajomy, spokojny, 6 m, pies go LUBI (leczył psa)');
    expect(user).toContain('Ostatnio pies: ziewał.');
  });

  it('parser: miejsce i figura z menu, gest bez celu, zły dźwięk to cisza', () => {
    expect(parseIdleDecision('{"act":"explore","target":"p2","sound":"none"}', idle())).toEqual({
      ok: true,
      decision: { act: 'explore', target: 'token:c1', sound: 'none' },
    });
    expect(parseIdleDecision('{"act":"visit","target":"f1","sound":"bark"}', idle())).toEqual({
      ok: true,
      decision: { act: 'visit', target: 'barman', sound: 'bark' },
    });
    expect(parseIdleDecision('{"act":"yawn","target":"p1","sound":"growl"}', idle())).toEqual({
      ok: true,
      decision: { act: 'yawn', target: 'none', sound: 'none' },
    });
    expect(parseIdleDecision('{"act":"explore","target":"f1","sound":"none"}', idle())).toEqual({
      ok: false,
      error: 'CREATURE_UNKNOWN_TARGET',
    });
    expect(
      parseIdleDecision(
        '{"act":"explore","target":"p1","sound":"none"}',
        idle({ canWander: false }),
      ),
    ).toEqual({ ok: false, error: 'CREATURE_UNKNOWN_ACTION' });
    expect(parseIdleDecision('nic', idle())).toEqual({ ok: false, error: 'CREATURE_UNPARSABLE' });
  });

  it('uciszony pies nie szczeka i nie wyje z nudów', () => {
    const schema = buildIdleSchema(idle({ quiet: true })) as {
      properties: { sound: { enum: string[] } };
    };
    expect(schema.properties.sound.enum).toEqual(['none', 'whine']);
  });

  it('odruch: wagi charakteru, bez obu ostatnich czynności', () => {
    // Czujny: explore 5, visit 1, yawn 1… — kość 1 trafia w explore.
    expect(creatureIdleReflex(idle(), dice(1, 2))).toEqual({
      act: 'explore',
      target: 'token:c1',
      sound: 'none',
    });
    const reflex = creatureIdleReflex(idle({ recent: ['explore', 'visit'] }), dice(1));
    expect(reflex.act).toBe('yawn');
    // Przylepny idzie najpierw do lubianego, potem do swojego.
    const friend = { ...barman, id: 'lena', pack: true, distanceM: 2 };
    const liked = {
      ...barman,
      id: 'wet',
      distanceM: 9,
      memory: { feeling: 'likes' as const, cause: 'gm' as const },
    };
    const clingy = idle({ temperament: 'clingy', figures: [friend, liked, barman] });
    // Przylepny: explore 1, visit 4 — kość 2 trafia w visit.
    expect(creatureIdleReflex(clingy, dice(2))).toEqual({
      act: 'visit',
      target: 'wet',
      sound: 'none',
    });
    // Bez nóg odruch daje gest.
    expect(['yawn', 'scratch', 'stretch', 'shake', 'roll']).toContain(
      creatureIdleReflex(idle({ canWander: false }), dice(1)).act,
    );
  });

  it('dymek bez nazw: rodzaj miejsca i dźwięk zlany z czynnością', () => {
    expect(composeIdleLine('dog', { act: 'explore', sound: 'none' }, 'door', () => 1)).toBe(
      '_obwąchuje szparę pod drzwiami_',
    );
    expect(composeIdleLine('dog', { act: 'yawn', sound: 'whine' }, null, () => 1)).toBe(
      '_skomli i ziewa szeroko_',
    );
    expect(composeIdleLine('dog', { act: 'visit', sound: 'bark' }, null, () => 1)).toBe(
      'Hau! Hau! _podchodzi z ciekawością_',
    );
  });
});
