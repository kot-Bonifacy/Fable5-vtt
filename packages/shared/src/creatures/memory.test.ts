import { describe, expect, it } from 'vitest';
import {
  CREATURE_MEMORY_MAX,
  availableCreatureActions,
  compileAnimalPrompt,
  compileMeetingPrompt,
  creatureFeelingAfter,
  creatureMainStranger,
  creatureMeetingNeedsBrain,
  creatureMeetingReflex,
  creatureMemoryKey,
  creatureReflex,
  forgetPerson,
  parseCreatureDecision,
  readCreatureMemory,
  rememberPerson,
  type CreatureBrainFigure,
  type CreatureBrainState,
  type CreatureMeeting,
  type CreatureMemory,
  type CreatureStranger,
} from './index.js';

/** Etap 88b: pamięć osób psa — zapis, odczyt i to, co zmienia w odruchu i w promptach. */

const row = (who: string, over: Partial<CreatureMemory> = {}): CreatureMemory => ({
  who,
  label: who,
  feeling: 'hates',
  cause: 'hurt-owner',
  ...over,
});

describe('zapis pamięci', () => {
  it('klucz to karta, a bez karty — figura', () => {
    expect(creatureMemoryKey({ id: 'tok-1', characterId: 'char-1' })).toBe('c:char-1');
    expect(creatureMemoryKey({ id: 'tok-1', characterId: null })).toBe('t:tok-1');
  });

  it('rana budzi nienawiść albo lęk wg charakteru, leczenie i walka u boku — sympatię', () => {
    expect(creatureFeelingAfter('aggressive', 'hurt-dog')).toBe('hates');
    expect(creatureFeelingAfter('alert', 'hurt-owner')).toBe('hates');
    expect(creatureFeelingAfter('fearful', 'hurt-owner')).toBe('fears');
    expect(creatureFeelingAfter('clingy', 'hurt-dog')).toBe('fears');
    expect(creatureFeelingAfter('aggressive', 'healed')).toBe('likes');
    expect(creatureFeelingAfter('fearful', 'fought-beside')).toBe('likes');
  });

  it('nowy wpis idzie na górę, ta sama osoba się odświeża, a lista ma limit', () => {
    let memory: CreatureMemory[] = [];
    for (let index = 0; index < CREATURE_MEMORY_MAX + 2; index += 1) {
      memory = rememberPerson(memory, row(`c:${index}`));
    }
    expect(memory).toHaveLength(CREATURE_MEMORY_MAX);
    expect(memory[0]!.who).toBe(`c:${CREATURE_MEMORY_MAX + 1}`);
    expect(memory.some((entry) => entry.who === 'c:0')).toBe(false);
    memory = rememberPerson(memory, row('c:3', { feeling: 'likes', cause: 'healed' }));
    expect(memory[0]).toMatchObject({ who: 'c:3', feeling: 'likes' });
    expect(memory.filter((entry) => entry.who === 'c:3')).toHaveLength(1);
    expect(forgetPerson(memory, 'c:3').some((entry) => entry.who === 'c:3')).toBe(false);
  });

  it('walka u boku nie zmazuje urazy, leczenie tak', () => {
    const grudge = [row('c:zbir', { feeling: 'fears', cause: 'hurt-dog' })];
    expect(
      rememberPerson(grudge, row('c:zbir', { feeling: 'likes', cause: 'fought-beside' }))[0],
    ).toMatchObject({ feeling: 'fears' });
    expect(
      rememberPerson(grudge, row('c:zbir', { feeling: 'likes', cause: 'healed' }))[0],
    ).toMatchObject({ feeling: 'likes' });
  });

  it('odczyt odrzuca złe wpisy po cichu i pilnuje limitu', () => {
    const raw = [
      row('c:a'),
      { who: 'zly-klucz', label: 'x', feeling: 'hates', cause: 'gm' },
      { who: 'c:b', label: 'B', feeling: 'kocha', cause: 'gm' },
      row('c:a'),
      ...Array.from({ length: 10 }, (_v, index) => row(`t:${index}`)),
    ];
    const memory = readCreatureMemory(raw);
    expect(memory).toHaveLength(CREATURE_MEMORY_MAX);
    expect(memory[0]!.who).toBe('c:a');
    expect(memory.filter((entry) => entry.who === 'c:a')).toHaveLength(1);
    expect(readCreatureMemory('nie lista')).toEqual([]);
  });
});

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
  temperament: 'clingy',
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

const hated = figure({
  id: 'tok-zbir',
  label: 'Zbir',
  adjacent: true,
  distanceM: 1,
  memory: { feeling: 'hates', cause: 'hurt-owner' },
});

describe('pamięć w walce', () => {
  it('nienawidzonego gryzie sam każdy charakter — model i odruch', () => {
    const now = state({ figures: [hated] });
    expect(availableCreatureActions(now)).toContain('bite');
    const bite = JSON.stringify({ action: 'bite', target: 'f1', sound: 'growl', body: 'teeth' });
    expect(parseCreatureDecision(bite, now)).toMatchObject({ ok: true });
    expect(
      creatureReflex({
        temperament: 'clingy',
        order: null,
        quiet: false,
        owner: null,
        figures: [hated],
      }),
    ).toMatchObject({ action: 'bite', target: 'tok-zbir' });
  });

  it('stada nie gryzie, nawet gdy go nienawidzi', () => {
    const packHated = { ...hated, pack: true };
    expect(availableCreatureActions(state({ figures: [packHated] }))).not.toContain('bite');
  });

  it('przed tym, kogo się boi, odruch się cofa — o ile ma metry', () => {
    const feared = figure({
      id: 'tok-ochroniarz',
      distanceM: 3,
      memory: { feeling: 'fears', cause: 'hurt-dog' },
    });
    const base = { temperament: 'alert' as const, order: null, quiet: false, owner: null };
    expect(creatureReflex({ ...base, figures: [feared] })).toMatchObject({
      action: 'retreat',
      target: 'tok-ochroniarz',
    });
    expect(creatureReflex({ ...base, figures: [feared], canMove: false }).action).toBe('guard');
    // Daleko — pies tylko pilnuje pana.
    expect(creatureReflex({ ...base, figures: [{ ...feared, distanceM: 12 }] }).action).toBe(
      'guard',
    );
  });

  it('prompt tury mówi, co pies pamięta, i że nienawidzonego gryzie', () => {
    const { system, user } = compileAnimalPrompt(state({ figures: [hated] }));
    expect(system).toContain('kogo NIENAWIDZI');
    expect(user).toContain('pies go NIENAWIDZI (zranił właściciela)');
    const liked = figure({ id: 'tok-doc', memory: { feeling: 'likes', cause: 'gm' } });
    expect(compileAnimalPrompt(state({ figures: [liked] })).user).toMatch(/pies go LUBI(?! \()/);
  });
});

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

describe('pamięć przy spotkaniu', () => {
  it('model pyta się o każdego, kogo pies pamięta — także o Wroga i Przyjaznego', () => {
    const remembered = { memory: { feeling: 'likes' as const, cause: 'healed' as const } };
    expect(
      creatureMeetingNeedsBrain(meeting({ strangers: [stranger({ attitude: 'hostile' })] })),
    ).toBe(false);
    expect(
      creatureMeetingNeedsBrain(
        meeting({ strangers: [stranger({ attitude: 'hostile', ...remembered })] }),
      ),
    ).toBe(true);
    expect(
      creatureMeetingNeedsBrain(
        meeting({ strangers: [stranger({ attitude: 'friendly', ...remembered })] }),
      ),
    ).toBe(true);
  });

  it('uraza zajmuje psa przed obojętnym, pamiętany przed obcym', () => {
    const near = stranger({ id: 't-near', distanceM: 2 });
    const feared = stranger({
      id: 't-feared',
      distanceM: 9,
      attitude: 'friendly',
      memory: { feeling: 'fears', cause: 'hurt-dog' },
    });
    expect(creatureMainStranger([near, feared])?.id).toBe('t-feared');
    const liked = stranger({
      id: 't-liked',
      distanceM: 9,
      memory: { feeling: 'likes', cause: 'gm' },
    });
    expect(creatureMainStranger([near, liked])?.id).toBe('t-liked');
  });

  it('odruch: strach — chowa się, nienawiść — warczy jak na Wroga, sympatia — merda', () => {
    const fears = { memory: { feeling: 'fears' as const, cause: 'hurt-dog' as const } };
    expect(creatureMeetingReflex(meeting({ strangers: [stranger(fears)] }))).toMatchObject({
      action: 'retreat',
      sound: 'whine',
    });
    expect(
      creatureMeetingReflex(meeting({ canMove: false, strangers: [stranger(fears)] })),
    ).toMatchObject({ action: 'stay', sound: 'whine', body: 'ears_back' });
    const hates = { memory: { feeling: 'hates' as const, cause: 'hurt-owner' as const } };
    expect(
      creatureMeetingReflex(meeting({ strangers: [stranger({ attitude: 'friendly', ...hates })] })),
    ).toMatchObject({ action: 'stay', sound: 'growl', body: 'hackles' });
    const likes = { memory: { feeling: 'likes' as const, cause: 'healed' as const } };
    expect(creatureMeetingReflex(meeting({ strangers: [stranger(likes)] }))).toMatchObject({
      action: 'approach',
      body: 'wag',
    });
    expect(
      creatureMeetingReflex(meeting({ temperament: 'aggressive', strangers: [stranger(likes)] })),
    ).toMatchObject({ action: 'stay', body: 'wag' });
  });

  it('prompt spotkania mówi, co pies pamięta', () => {
    const { system, user } = compileMeetingPrompt(
      meeting({ strangers: [stranger({ memory: { feeling: 'fears', cause: 'hurt-dog' } })] }),
    );
    expect(system).toContain('Pies pamięta niektóre osoby');
    expect(user).toContain('Barman, nieznajomy, spokojny, 6 m, pies się go BOI (zranił psa)');
  });
});
