import { describe, expect, it } from 'vitest';
import {
  CREATURE_TEMPERAMENTS,
  availableMeetingActions,
  buildMeetingSchema,
  compileMeetingPrompt,
  creatureFollowsOwner,
  creatureMainStranger,
  creatureMeetingNeedsBrain,
  creatureMeetingReflex,
  creatureScentExpression,
  parseMeetingDecision,
  type CreatureMeeting,
  type CreatureStranger,
} from './index.js';

const stranger = (over: Partial<CreatureStranger> = {}): CreatureStranger => ({
  id: 't-barman',
  label: 'Barman',
  distanceM: 6,
  attitude: 'neutral',
  approachable: true,
  ...over,
});

const meeting = (over: Partial<CreatureMeeting> = {}): CreatureMeeting => ({
  name: 'Reks',
  temperament: 'alert',
  quiet: false,
  guarding: false,
  canMove: true,
  owner: { distanceM: 4, adjacent: false },
  strangers: [stranger()],
  lessons: [],
  ...over,
});

const enums = (state: CreatureMeeting) =>
  (buildMeetingSchema(state) as { properties: Record<string, { enum: string[] }> }).properties;

const reply = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ action: 'stay', target: 'none', sound: 'none', body: 'none', ...over });

describe('za właścicielem', () => {
  it('trzymają tylko posłuchane „Zostań” i „Pilnuj”', () => {
    expect(creatureFollowsOwner(null)).toBe(true);
    for (const kind of ['heel', 'release', 'attack', 'search'] as const) {
      expect(creatureFollowsOwner({ kind, obeys: true })).toBe(true);
    }
    for (const kind of ['stay', 'guard'] as const) {
      expect(creatureFollowsOwner({ kind, obeys: true })).toBe(false);
      expect(creatureFollowsOwner({ kind, obeys: false })).toBe(true);
    }
  });
});

describe('spotkanie z obcym', () => {
  it('zajmuje go najpierw wróg, potem najbliższy obojętny', () => {
    const far = stranger({ id: 't-wrog', attitude: 'hostile', distanceM: 20 });
    const near = stranger({ id: 't-bliski', distanceM: 3 });
    expect(creatureMainStranger([stranger(), far, near])?.id).toBe('t-wrog');
    expect(creatureMainStranger([stranger(), near])?.id).toBe('t-bliski');
    expect(creatureMainStranger([])).toBeNull();
  });

  it('modelu pyta tylko o Neutralnego', () => {
    expect(creatureMeetingNeedsBrain(meeting())).toBe(true);
    for (const attitude of ['friendly', 'hostile'] as const) {
      expect(creatureMeetingNeedsBrain(meeting({ strangers: [stranger({ attitude })] }))).toBe(
        false,
      );
    }
  });

  it('na Wroga warczy każdy pies, także uciszony', () => {
    for (const temperament of CREATURE_TEMPERAMENTS) {
      for (const quiet of [true, false]) {
        const decision = creatureMeetingReflex(
          meeting({ temperament, quiet, strangers: [stranger({ attitude: 'hostile' })] }),
        );
        expect(decision?.sound).toMatch(/^growl/);
        expect(decision?.action).toBe(temperament === 'fearful' ? 'retreat' : 'stay');
      }
    }
  });

  it('do Przyjaznego najwyżej merda, nigdy nie szczeka', () => {
    for (const temperament of CREATURE_TEMPERAMENTS) {
      const decision = creatureMeetingReflex(
        meeting({ temperament, strangers: [stranger({ attitude: 'friendly' })] }),
      );
      if (decision) expect(decision).toMatchObject({ action: 'stay', sound: 'none', body: 'wag' });
    }
  });

  it('bez ruchu zostaje samo „stay”, a podejść wolno tylko w smyczy', () => {
    expect(availableMeetingActions(meeting({ canMove: false }))).toEqual(['stay']);
    expect(
      availableMeetingActions(meeting({ strangers: [stranger({ approachable: false })] })),
    ).toEqual(['stay', 'retreat', 'follow']);
    expect(creatureMeetingReflex(meeting({ temperament: 'fearful', canMove: false }))?.action).toBe(
      'stay',
    );
  });

  it('pilnujący nie milczy, a uciszony nie szczeka', () => {
    expect(enums(meeting({ guarding: true })).sound!.enum).not.toContain('none');
    const quiet = enums(meeting({ guarding: true, quiet: true })).sound!.enum;
    expect(quiet).toContain('growl_low');
    expect(quiet).not.toContain('bark');
    expect(creatureMeetingReflex(meeting({ guarding: true, quiet: true }))?.sound).toBe(
      'growl_low',
    );
  });

  it('prompt nie zna gryzienia ani imienia w enumie', () => {
    const state = meeting({ lessons: ['Boi się huku.'] });
    const { system, user } = compileMeetingPrompt(state);
    expect(system).toContain('Boi się huku.');
    expect(user).toContain('f1: Barman, nieznajomy, spokojny, 6 m');
    expect(JSON.stringify(buildMeetingSchema(state))).not.toContain('Barman');
    expect(enums(state).action!.enum).not.toContain('bite');
  });

  it('czyta decyzję i odrzuca to, czego nie było w menu', () => {
    const state = meeting();
    expect(
      parseMeetingDecision(reply({ action: 'approach', target: 'f1', body: 'wag' }), state),
    ).toEqual({
      ok: true,
      decision: { action: 'approach', target: 't-barman', sound: 'none', body: 'wag' },
    });
    expect(parseMeetingDecision(reply({ action: 'bite', target: 'f1' }), state)).toMatchObject({
      error: 'CREATURE_UNKNOWN_ACTION',
    });
    expect(parseMeetingDecision(reply({ action: 'approach', target: 'f7' }), state)).toMatchObject({
      error: 'CREATURE_UNKNOWN_TARGET',
    });
    expect(parseMeetingDecision('Hau!', state)).toMatchObject({ error: 'CREATURE_UNPARSABLE' });
    expect(parseMeetingDecision(reply({ action: 'retreat' }), state)).toMatchObject({
      decision: { target: 't-barman' },
    });
    // Uciszony pies nie zaszczeka, choćby model kazał.
    expect(parseMeetingDecision(reply({ sound: 'bark' }), meeting({ quiet: true }))).toMatchObject({
      decision: { sound: 'none' },
    });
  });
});

describe('zapach ukrytego', () => {
  it('zawsze daje znak, a przy skradającym się panu bez głosu', () => {
    for (const temperament of CREATURE_TEMPERAMENTS) {
      expect(creatureScentExpression(temperament, false).sound).toBe('growl_low');
      const silent = creatureScentExpression(temperament, true);
      expect(silent.sound).toBe('none');
      expect(silent.body).not.toBe('none');
    }
  });
});
