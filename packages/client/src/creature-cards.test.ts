import { describe, expect, it } from 'vitest';
import { animalMasterId, animalsOf, animalsUnderMasters } from './creature-cards.js';

const human = { data: {} };
const dogOf = (ownerCharacterId: string | null) => ({ data: { creature: { ownerCharacterId } } });

describe('animalsUnderMasters', () => {
  it('puts a pet right under its master', () => {
    const characters = { gary: human, morte: human, reks: dogOf('gary') };
    expect(animalsUnderMasters(['reks', 'morte', 'gary'], characters)).toEqual([
      'morte',
      'gary',
      'reks',
    ]);
  });

  it('leaves a pet in place when its master is not on the list', () => {
    const characters = { gary: human, morte: human, reks: dogOf('gary'), burek: dogOf(null) };
    expect(animalsUnderMasters(['reks', 'burek', 'morte'], characters)).toEqual([
      'reks',
      'burek',
      'morte',
    ]);
  });
});

describe('animalMasterId and animalsOf', () => {
  it('links the dog and its master both ways', () => {
    const characters = { gary: human, reks: dogOf('gary'), lost: dogOf('gone') };
    expect(animalMasterId('reks', characters)).toBe('gary');
    expect(animalMasterId('lost', characters)).toBeNull();
    expect(animalMasterId('gary', characters)).toBeNull();
    expect(animalsOf('gary', ['gary', 'reks', 'lost'], characters)).toEqual(['reks']);
  });
});
