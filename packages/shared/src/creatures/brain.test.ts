import { describe, expect, it } from 'vitest';
import {
  availableCreatureActions,
  buildCreatureSchema,
  compileAnimalPrompt,
  creatureCompelledAction,
  creatureOrderedAction,
  creatureReflex,
  describeCreatureDecision,
  parseCreatureDecision,
  type CreatureBrainFigure,
  type CreatureBrainState,
} from './index.js';

/** Etap 83d: mózg psa — schemat, prompt i druga kontrola odpowiedzi modelu. */

const figure = (over: Partial<CreatureBrainFigure> & { id: string }): CreatureBrainFigure => ({
  label: over.id,
  distanceM: 4,
  adjacent: false,
  hostile: false,
  pack: false,
  statuses: [],
  ...over,
});

const state = (over: Partial<CreatureBrainState> = {}): CreatureBrainState => ({
  name: 'Reks',
  species: 'dog',
  temperament: 'alert',
  order: null,
  quiet: false,
  condition: null,
  statuses: [],
  owner: { name: 'Iskra', distanceM: 6, adjacent: false },
  figures: [],
  round: 2,
  step: 1,
  canMove: true,
  canAct: true,
  lessons: [],
  forced: null,
  pickTarget: false,
  ...over,
});

const answer = (over: Record<string, unknown>) =>
  JSON.stringify({ action: 'stay', target: 'none', sound: 'none', body: 'none', ...over });

const enumOf = (schema: Record<string, unknown>, field: string): string[] =>
  (schema.properties as Record<string, { enum: string[] }>)[field]!.enum;

const ganger = figure({ id: 'tok-ganger', label: 'Ganger', adjacent: true, distanceM: 2 });
const attacker = { ...ganger, hostile: true };
const lena = figure({ id: 'tok-lena', label: 'Lena', pack: true, adjacent: true, distanceM: 2 });

describe('menu i schemat', () => {
  it('z własnej woli gryzie tylko sąsiada, który zaatakował psa albo pana', () => {
    expect(availableCreatureActions(state({ figures: [ganger] }))).not.toContain('bite');
    expect(availableCreatureActions(state({ figures: [attacker] }))).toContain('bite');
    expect(
      availableCreatureActions(state({ figures: [{ ...attacker, adjacent: false }] })),
    ).not.toContain('bite');
    // Stada nie gryzie, nawet gdy ktoś z niego trafił psa.
    expect(availableCreatureActions(state({ figures: [{ ...lena, hostile: true }] }))).toEqual(
      expect.not.arrayContaining(['bite', 'retreat', 'approach']),
    );
  });

  it('bez Akcji nie gryzie, bez metrów nie chodzi', () => {
    const tired = state({ figures: [attacker], canMove: false, canAct: false });
    expect(availableCreatureActions(tired)).toEqual(['stay', 'guard', 'sniff']);
  });

  it('cele to klucze f1…, a nie imiona; „cicho” zdejmuje głośne dźwięki', () => {
    const schema = buildCreatureSchema(state({ figures: [ganger, lena], quiet: true }));
    expect(enumOf(schema, 'target')).toEqual(['none', 'owner', 'f1', 'f2']);
    expect(enumOf(schema, 'sound')).toEqual(['none', 'growl_low', 'whine', 'yelp']);
    expect(schema.required).toEqual(['action', 'target', 'sound', 'body']);
  });

  it('rozkaz zdany zostawia modelowi tylko głos i gest', () => {
    const ordered = state({
      figures: [ganger],
      forced: { action: 'bite', target: ganger.id },
    });
    const schema = buildCreatureSchema(ordered);
    expect(enumOf(schema, 'action')).toEqual(['bite']);
    expect(enumOf(schema, 'target')).toEqual(['f1']);
    // Model, który i tak napisze swoje, niczego nie zmienia (pomiar z 11.12).
    const parsed = parseCreatureDecision(
      answer({ action: 'guard', target: 'owner', sound: 'yelp', body: 'teeth' }),
      ordered,
    );
    expect(parsed).toEqual({
      ok: true,
      decision: { action: 'bite', target: ganger.id, sound: 'yelp', body: 'teeth' },
    });
  });

  it('„Bierz go” bez celu: model wskazuje obcego, kod wie, czy najpierw podejść', () => {
    const far = figure({ id: 'tok-far', label: 'Snajper', distanceM: 12 });
    const picking = state({ figures: [ganger, lena, far], pickTarget: true });
    expect(enumOf(buildCreatureSchema(picking), 'target')).toEqual(['f1', 'f3']);
    expect(
      parseCreatureDecision(answer({ action: 'approach', target: 'f1' }), picking),
    ).toMatchObject({ ok: true, decision: { action: 'bite', target: ganger.id } });
    expect(parseCreatureDecision(answer({ action: 'bite', target: 'f3' }), picking)).toMatchObject({
      ok: true,
      decision: { action: 'approach', target: far.id },
    });
    expect(parseCreatureDecision(answer({ action: 'bite', target: 'f2' }), picking)).toEqual({
      ok: false,
      error: 'CREATURE_BITE_NOT_ALLOWED',
    });
  });
});

describe('druga kontrola odpowiedzi', () => {
  it('odrzuca śmieci, akcję i cel spoza menu oraz gryzienie bez powodu', () => {
    const calm = state({ figures: [ganger] });
    expect(parseCreatureDecision('Hau!', calm)).toEqual({
      ok: false,
      error: 'CREATURE_UNPARSABLE',
    });
    expect(parseCreatureDecision(answer({ action: 'talk' }), calm)).toEqual({
      ok: false,
      error: 'CREATURE_UNKNOWN_ACTION',
    });
    expect(parseCreatureDecision(answer({ action: 'bite', target: 'f9' }), calm)).toEqual({
      ok: false,
      error: 'CREATURE_UNKNOWN_TARGET',
    });
    expect(parseCreatureDecision(answer({ action: 'bite', target: 'f1' }), calm)).toEqual({
      ok: false,
      error: 'CREATURE_BITE_NOT_ALLOWED',
    });
  });

  it('zły dźwięk nie unieważnia decyzji, a „cicho” ucisza szczekanie', () => {
    const parsed = parseCreatureDecision(
      answer({ action: 'bite', target: 'f1', sound: 'miau', body: 'salto' }),
      state({ figures: [attacker], quiet: true }),
    );
    expect(parsed).toEqual({
      ok: true,
      decision: { action: 'bite', target: attacker.id, sound: 'none', body: 'teeth' },
    });
  });

  it('czyta JSON także z tekstem dookoła', () => {
    const parsed = parseCreatureDecision(`Oto: ${answer({ body: 'wag' })} koniec`, state());
    expect(parsed).toMatchObject({ ok: true, decision: { action: 'stay', body: 'wag' } });
  });
});

describe('prompt', () => {
  it('mówi o charakterze, rozkazie i napastniku, bez postaw i punktów', () => {
    const prompt = compileAnimalPrompt(
      state({
        temperament: 'fearful',
        figures: [attacker, lena],
        order: { kind: 'heel', obeys: false },
        lessons: ['Boi się huku.'],
      }),
    );
    expect(prompt.system).toContain('lękliwy');
    expect(prompt.system).toContain('- Boi się huku.');
    expect(prompt.user).toContain('„Do nogi” — pies NIE słucha');
    expect(prompt.user).toContain('f1: Ganger, obcy, tuż obok, ZAATAKOWAŁ');
    expect(prompt.user).toContain('f2: Lena, stado');
    expect(`${prompt.system}${prompt.user}`).not.toMatch(/Wrogi|Neutralny|PW/);
  });
});

describe('rozkaz wykonuje kod', () => {
  const base = { temperament: 'alert' as const, quiet: false, owner: { distanceM: 8 } };
  it('zdany rozkaz ma akcję, niezdany i „Bierz go” bez celu — nie', () => {
    const figures = [ganger];
    expect(
      creatureOrderedAction({
        ...base,
        figures,
        order: { kind: 'attack', targetId: ganger.id, obeys: true },
      }),
    ).toEqual({ action: 'bite', target: ganger.id });
    expect(
      creatureOrderedAction({ ...base, figures, order: { kind: 'heel', obeys: true } }),
    ).toEqual({ action: 'follow', target: 'owner' });
    expect(
      creatureOrderedAction({ ...base, figures, order: { kind: 'attack', obeys: true } }),
    ).toBeNull();
    expect(
      creatureOrderedAction({ ...base, figures, order: { kind: 'heel', obeys: false } }),
    ).toBeNull();
    expect(creatureOrderedAction({ ...base, figures, order: null })).toBeNull();
  });

  it('opis decyzji nazywa figurę', () => {
    const label = (id: string) => (id === ganger.id ? 'Ganger' : undefined);
    expect(describeCreatureDecision({ action: 'bite', target: ganger.id }, label)).toBe(
      'Gryzie: Ganger',
    );
    expect(describeCreatureDecision({ action: 'guard', target: 'owner' }, label)).toBe(
      'Pilnuje właściciela',
    );
  });
});

/** Etap 88a (decyzje MG z 20.12.2026): agresywny i Wróg, zemsta za pana. */
describe('agresywny gryzie Wroga, każdy goni tego, kto zranił pana', () => {
  const foe = { ...ganger, foe: true };
  const base = { quiet: false, owner: { distanceM: 3 }, order: null };

  it('tylko agresywny dostaje „bite” na Wroga, który go nie zaatakował', () => {
    expect(availableCreatureActions(state({ figures: [foe] }))).not.toContain('bite');
    expect(
      availableCreatureActions(state({ temperament: 'aggressive', figures: [foe] })),
    ).toContain('bite');
    expect(
      parseCreatureDecision(
        answer({ action: 'bite', target: 'f1' }),
        state({ temperament: 'aggressive', figures: [foe] }),
      ),
    ).toMatchObject({ ok: true, decision: { action: 'bite', target: foe.id } });
    expect(
      parseCreatureDecision(answer({ action: 'bite', target: 'f1' }), state({ figures: [foe] })),
    ).toEqual({ ok: false, error: 'CREATURE_BITE_NOT_ALLOWED' });
  });

  it('odruch agresywnego gryzie Wroga obok, innego charakteru — nie', () => {
    const figures = [foe];
    expect(creatureReflex({ ...base, temperament: 'aggressive', figures })).toMatchObject({
      action: 'bite',
      target: foe.id,
    });
    expect(creatureReflex({ ...base, temperament: 'alert', figures }).action).toBe('stay');
    // Daleki Wróg: odruch nie biegnie, tylko pilnuje pana.
    expect(
      creatureReflex({
        ...base,
        temperament: 'aggressive',
        figures: [{ ...foe, adjacent: false, distanceM: 9 }],
      }).action,
    ).toBe('guard');
  });

  it('sprawca rany pana: każdy charakter biegnie i gryzie, zdany rozkaz wygrywa', () => {
    const wounder = { ...ganger, adjacent: false, distanceM: 7, woundedOwner: true };
    const figures = [wounder];
    for (const temperament of ['fearful', 'clingy', 'alert', 'aggressive'] as const) {
      expect(creatureCompelledAction({ ...base, temperament, figures })).toEqual({
        action: 'approach',
        target: wounder.id,
      });
      expect(creatureReflex({ ...base, temperament, figures })).toMatchObject({
        action: 'approach',
        target: wounder.id,
      });
    }
    expect(
      creatureCompelledAction({
        ...base,
        temperament: 'fearful',
        figures: [{ ...wounder, adjacent: true }],
      }),
    ).toEqual({ action: 'bite', target: wounder.id });
    // Zdany „Zostań” trzyma psa, niezdany i „Wolny” — nie.
    const at = { ...base, temperament: 'alert' as const, figures };
    expect(creatureCompelledAction({ ...at, order: { kind: 'stay', obeys: true } })).toEqual({
      action: 'stay',
      target: 'none',
    });
    expect(creatureCompelledAction({ ...at, order: { kind: 'stay', obeys: false } })?.target).toBe(
      wounder.id,
    );
    expect(
      creatureCompelledAction({ ...at, order: { kind: 'release', obeys: true } })?.target,
    ).toBe(wounder.id);
    expect(creatureReflex({ ...at, order: { kind: 'release', obeys: true } }).target).toBe(
      wounder.id,
    );
  });

  it('prompt zna Wroga, sprawcę rany i huki od ostatniej tury', () => {
    const prompt = compileAnimalPrompt(
      state({
        temperament: 'aggressive',
        figures: [foe, { ...ganger, id: 'tok-b', label: 'Bolec', woundedOwner: true }],
        heard: ['strzał 6 m od psa, strzelał Bolec'],
      }),
    );
    expect(prompt.system).toContain('i każdego WROGA');
    expect(prompt.user).toContain('f1: Ganger, obcy, tuż obok, WRÓG');
    expect(prompt.user).toContain('f2: Bolec, obcy, tuż obok, ZRANIŁ właściciela');
    expect(prompt.user).toContain('Od ostatniej tury: strzał 6 m od psa, strzelał Bolec.');
    expect(compileAnimalPrompt(state()).system).toContain('tylko tego, kto zaatakował');
  });
});
