import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../dice.js';
import {
  CREATURE_BODY,
  CREATURE_SOUNDS,
  CREATURE_TEMPERAMENTS,
  CREATURE_ACTIONS,
  DOG_VOICE,
  applyCreatureCommand,
  composeCreatureLine,
  characterDataIsCreature,
  readCreatureName,
  createCreatureState,
  creaturePainExpression,
  creatureQuietSound,
  creatureReflex,
  defaultCreatureExpression,
  detectCreatureCommand,
  readCreatureState,
  type CreatureSituation,
} from './index.js';

/** RNG, który zawsze wybiera pierwszy wariant. */
const first = () => 1;

describe('readCreatureState', () => {
  it('reads a dog with an order and keeps it', () => {
    expect(
      readCreatureState({
        kind: 'animal',
        species: 'dog',
        temperament: 'fearful',
        order: { kind: 'attack', targetId: 't1', obeys: false },
        quiet: true,
        ownerCharacterId: 'c-iskra',
      }),
    ).toEqual({
      kind: 'animal',
      mode: 'manual',
      species: 'dog',
      temperament: 'fearful',
      order: { kind: 'attack', targetId: 't1', obeys: false },
      quiet: true,
      ownerCharacterId: 'c-iskra',
    });
  });

  it('karta bez właściciela-postaci i zepsute id właściciela — `null` (83c1)', () => {
    const base = { kind: 'animal', species: 'dog', temperament: 'alert' };
    expect(readCreatureState(base)?.ownerCharacterId).toBeNull();
    expect(readCreatureState({ ...base, ownerCharacterId: 42 })?.ownerCharacterId).toBeNull();
    expect(
      readCreatureState({ ...base, ownerCharacterId: 'x'.repeat(65) })?.ownerCharacterId,
    ).toBeNull();
  });

  it('rozpoznaje kartę zwierzęcia po surowym JSON-ie (83c1)', () => {
    expect(
      characterDataIsCreature(JSON.stringify({ creature: createCreatureState('dog', 'alert') })),
    ).toBe(true);
    expect(characterDataIsCreature(JSON.stringify({ creature: null, notes: 'creature' }))).toBe(
      false,
    );
    expect(characterDataIsCreature('{"creature":')).toBe(false);
    expect(characterDataIsCreature('{"name":"Iskra"}')).toBe(false);
    expect(characterDataIsCreature(null)).toBe(false);
  });

  it('null for a sheet that is not an animal, undefined for a broken record', () => {
    expect(readCreatureState(null)).toBeNull();
    expect(readCreatureState(undefined)).toBeNull();
    expect(readCreatureState({ kind: 'animal', species: 'cat' })).toBeUndefined();
    expect(readCreatureState('dog')).toBeUndefined();
  });

  it('a bad order or temperament degrades instead of breaking the card', () => {
    expect(
      readCreatureState({
        kind: 'animal',
        species: 'dog',
        temperament: 'x',
        order: { kind: 'fly' },
      }),
    ).toEqual(createCreatureState('dog', 'alert'));
  });
});

describe('dog voice', () => {
  it('has variants for every sound and body key', () => {
    for (const sound of CREATURE_SOUNDS) {
      if (sound !== 'none') expect(DOG_VOICE.sounds[sound].length).toBeGreaterThan(0);
    }
    for (const body of CREATURE_BODY) {
      if (body !== 'none') expect(DOG_VOICE.body[body].length).toBeGreaterThan(0);
    }
  });

  it('never prints a word a dog could not say', () => {
    const spoken = Object.values(DOG_VOICE.sounds)
      .flat()
      .filter((line) => !line.startsWith('_'));
    for (const line of spoken) expect(line).toMatch(/^[HAUWRGhauwrg!,.… ]+$/);
  });

  it('composes the line: spoken sound before the gesture, two descriptions merged', () => {
    expect(composeCreatureLine('dog', { sound: 'bark', body: 'wag' }, first)).toBe(
      'Hau! Hau! _merda ogonem_',
    );
    expect(composeCreatureLine('dog', { sound: 'growl_low', body: 'hackles' }, first)).toBe(
      '_warczy nisko i jeży sierść_',
    );
    expect(composeCreatureLine('dog', { sound: 'none', body: 'teeth' }, first)).toBe(
      '_szczerzy kły_',
    );
    expect(composeCreatureLine('dog', { sound: 'none', body: 'none' }, first)).toBeNull();
  });

  it('draws variants with the injected RNG', () => {
    const rng = createSeededRng(7);
    const lines = new Set(
      Array.from({ length: 30 }, () =>
        composeCreatureLine('dog', { sound: 'bark', body: 'none' }, rng),
      ),
    );
    expect(lines.size).toBeGreaterThan(1);
    for (const line of lines) expect(DOG_VOICE.sounds.bark).toContain(line);
  });

  it('„cicho” silences barking but not pain', () => {
    expect(creatureQuietSound('bark_loud', true)).toBe('none');
    expect(creatureQuietSound('howl', true)).toBe('none');
    expect(creatureQuietSound('yelp', true)).toBe('yelp');
    expect(creatureQuietSound('growl_low', true)).toBe('growl_low');
    expect(creatureQuietSound('bark', false)).toBe('bark');
  });

  it('pain is always a yelp, the posture follows the temperament', () => {
    const bodies = CREATURE_TEMPERAMENTS.map((temperament) => {
      const expression = creaturePainExpression(temperament);
      expect(expression.sound).toBe('yelp');
      return expression.body;
    });
    expect(new Set(bodies).size).toBe(CREATURE_TEMPERAMENTS.length);
    expect(bodies).not.toContain('none');
  });

  it('every action and temperament has a default expression', () => {
    for (const action of CREATURE_ACTIONS) {
      for (const temperament of CREATURE_TEMPERAMENTS) {
        const expression = defaultCreatureExpression(action, temperament);
        expect(CREATURE_SOUNDS).toContain(expression.sound);
        expect(CREATURE_BODY).toContain(expression.body);
      }
    }
    expect(defaultCreatureExpression('approach', 'fearful')).toEqual({
      sound: 'whine',
      body: 'crouch',
    });
  });
});

describe('detectCreatureCommand', () => {
  it.each([
    ['Reks, do nogi!', 'heel'],
    ['Reks — za mną', 'heel'],
    ['reks siad', 'stay'],
    ['Reks, zostan.', 'stay'],
    ['Reks, waruj!', 'stay'],
    ['Reks, pilnuj go', 'guard'],
    ['Reks, bierz go!', 'attack'],
    ['REKS! GRYZ!', 'attack'],
    ['Bierz go, Reks!', 'attack'],
    ['Reks, puść!', 'release'],
    ['Reks, zostaw to', 'release'],
    ['Reks, szukaj', 'search'],
    ['Reks, cicho', 'quiet'],
    ['Reks, wolny', 'free'],
    ['Reks, luz', 'free'],
  ] as const)('%s → %s', (line, kind) => {
    expect(detectCreatureCommand(line, 'Reks')).toBe(kind);
  });

  it('ignores ordinary talk and other names', () => {
    expect(detectCreatureCommand('Reks jest głodny', 'Reks')).toBeNull();
    expect(detectCreatureCommand('Reks!', 'Reks')).toBeNull();
    expect(detectCreatureCommand('Burek, siad', 'Reks')).toBeNull();
    expect(detectCreatureCommand('Siad tutaj i czekaj', 'Reks')).toBeNull();
    expect(detectCreatureCommand('No to Reks, bierz go', 'Reks')).toBeNull();
    expect(detectCreatureCommand('Reks, siad', '')).toBeNull();
  });

  it('matches multi-word names and Polish letters in the name', () => {
    expect(detectCreatureCommand('Szary Łapa, do nogi', 'Szary Łapa')).toBe('heel');
    expect(detectCreatureCommand('szary lapa siad', 'Szary Łapa')).toBe('stay');
  });
});

describe('applyCreatureCommand', () => {
  const dog = createCreatureState('dog', 'alert');

  it('a standing order replaces the previous one and carries the target', () => {
    const attacking = applyCreatureCommand(dog, 'attack', { targetId: 't9' });
    expect(attacking.order).toEqual({ kind: 'attack', targetId: 't9', obeys: true });
    expect(applyCreatureCommand(attacking, 'heel').order).toEqual({ kind: 'heel', obeys: true });
  });

  it('a target only sticks to orders that take one', () => {
    expect(applyCreatureCommand(dog, 'stay', { targetId: 't9' }).order).toEqual({
      kind: 'stay',
      obeys: true,
    });
  });

  it('a failed Test leaves the order but marks it disobeyed', () => {
    expect(applyCreatureCommand(dog, 'attack', { obeys: false }).order?.obeys).toBe(false);
  });

  it('„cicho” keeps the order, „wolny” clears order and silence', () => {
    const quiet = applyCreatureCommand(applyCreatureCommand(dog, 'guard'), 'quiet');
    expect(quiet.quiet).toBe(true);
    expect(quiet.order?.kind).toBe('guard');
    expect(applyCreatureCommand(quiet, 'free')).toEqual(dog);
  });
});

describe('creatureReflex', () => {
  const base: CreatureSituation = {
    temperament: 'alert',
    order: null,
    quiet: false,
    owner: { distanceM: 1 },
    figures: [],
  };
  const foe = { id: 'foe', distanceM: 1, adjacent: true, hostile: true };
  const far = { id: 'far', distanceM: 8, adjacent: false, hostile: false };

  it('with „bierz go” bites the target next to it and approaches one farther away', () => {
    const order = { kind: 'attack' as const, targetId: 'far', obeys: true };
    expect(creatureReflex({ ...base, order, figures: [foe, far] })).toMatchObject({
      action: 'approach',
      target: 'far',
    });
    expect(
      creatureReflex({ ...base, order, figures: [{ ...far, adjacent: true, distanceM: 1 }] }),
    ).toMatchObject({ action: 'bite', target: 'far' });
  });

  it('without an order stays and growls, biting only who attacked the pack', () => {
    expect(creatureReflex({ ...base, figures: [far] })).toMatchObject({
      action: 'stay',
      target: 'none',
      sound: 'none',
    });
    expect(creatureReflex({ ...base, figures: [{ ...far, adjacent: true }] }).action).toBe('stay');
    expect(creatureReflex({ ...base, figures: [{ ...foe, adjacent: false }] })).toMatchObject({
      action: 'guard',
      sound: 'growl_low',
    });
    expect(creatureReflex({ ...base, figures: [foe] })).toMatchObject({
      action: 'bite',
      target: 'foe',
    });
  });

  it('a disobeyed order counts as no order', () => {
    const order = { kind: 'attack' as const, targetId: 'far', obeys: false };
    expect(creatureReflex({ ...base, order, figures: [far] }).action).toBe('stay');
  });

  it('„do nogi” follows a distant owner, „zostań” stays put, „szukaj” sniffs', () => {
    const heel = { kind: 'heel' as const, obeys: true };
    expect(creatureReflex({ ...base, order: heel, owner: { distanceM: 6 } })).toMatchObject({
      action: 'follow',
      target: 'owner',
    });
    expect(creatureReflex({ ...base, order: heel }).action).toBe('stay');
    expect(
      creatureReflex({ ...base, order: { kind: 'stay', obeys: true }, figures: [foe] }).action,
    ).toBe('stay');
    expect(creatureReflex({ ...base, order: { kind: 'search', obeys: true } }).action).toBe(
      'sniff',
    );
  });

  it('„pilnuj” bites an attacker next to it and otherwise guards its charge', () => {
    const guard = { kind: 'guard' as const, targetId: 'door', obeys: true };
    expect(creatureReflex({ ...base, order: guard })).toMatchObject({
      action: 'guard',
      target: 'door',
    });
    expect(creatureReflex({ ...base, order: guard, figures: [foe] })).toMatchObject({
      action: 'bite',
      target: 'foe',
    });
  });

  it('„puść” never bites', () => {
    const release = { kind: 'release' as const, obeys: true };
    expect(creatureReflex({ ...base, order: release, figures: [foe] }).action).toBe('stay');
  });

  it('a quiet dog keeps its gestures but drops the barking', () => {
    const order = { kind: 'attack' as const, obeys: true };
    const decision = creatureReflex({
      ...base,
      temperament: 'aggressive',
      quiet: true,
      order,
      figures: [foe],
    });
    expect(decision).toMatchObject({ action: 'bite', sound: 'none', body: 'teeth' });
  });
});

describe('readCreatureName (83c1)', () => {
  it('przycina, zwija spacje i odrzuca puste, za długie i nie-napisy', () => {
    expect(readCreatureName('  Reks  ')).toBe('Reks');
    expect(readCreatureName('Pan\u0007  Kieł')).toBe('Pan Kieł');
    expect(readCreatureName('   ')).toBeNull();
    expect(readCreatureName('x'.repeat(41))).toBeNull();
    expect(readCreatureName(7)).toBeNull();
  });
});
