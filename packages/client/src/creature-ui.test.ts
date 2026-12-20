import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CPRED_ANIMAL_REFUSALS } from '@vtt/shared';
import { animalRefusalText } from './animal-errors.js';
import { peopleFirst } from './creature-cards.js';
import {
  bubbleTextOf,
  bindCreatureBubbles,
  receiveCreatureBubble,
  receiveCreatureVoice,
} from './creature-voice.js';
import { playCreatureSound } from './sfx.js';
import { useCharacterStore, type CharacterSheetView } from './stores/characterStore.js';

vi.mock('./sfx.js', () => ({ playCreatureSound: vi.fn() }));

describe('pies w kliencie (etap 83c2)', () => {
  it('dymek gubi podkreślniki kursywy, a sam opis zostaje kursywą', () => {
    expect(bubbleTextOf('Hau! Hau!')).toEqual({ text: 'Hau! Hau!', italic: false });
    expect(bubbleTextOf('_warczy nisko_')).toEqual({ text: 'warczy nisko', italic: true });
    expect(bubbleTextOf('Hau! _merda ogonem_')).toEqual({
      text: 'Hau! merda ogonem',
      italic: false,
    });
  });

  it('odmowy psa mają zdania po polsku, inne kody zostają funkcji ścieżki', () => {
    expect(animalRefusalText('ANIMAL_NO_CHROME')).toBe(CPRED_ANIMAL_REFUSALS.ANIMAL_NO_CHROME);
    expect(animalRefusalText('TOO_FAST')).toMatch(/odczekaj/);
    expect(animalRefusalText('BAD_NAME')).toMatch(/Imię psa/);
    expect(animalRefusalText('NOT_AN_ANIMAL')).toMatch(/pies/);
    expect(animalRefusalText('COMBAT_LOCKED')).toBeNull();
    expect(animalRefusalText(undefined)).toBeNull();
  });

  it('dymek dostaje tylko świeży wiersz `animal` z figurą psa', () => {
    const heard: [string, string][] = [];
    bindCreatureBubbles((tokenId, line) => heard.push([tokenId, line]) > 0);
    const base = { id: 1, authorId: 'u', authorName: 'Reks', createdAt: '', text: 'Hau!' };
    receiveCreatureVoice({ ...base, kind: 'say' });
    receiveCreatureVoice({
      ...base,
      kind: 'animal',
      animal: {
        characterId: 'dog',
        tokenId: null,
        species: 'dog',
        sound: 'bark',
        body: 'none',
        portraitUrl: null,
      },
    });
    receiveCreatureVoice({
      ...base,
      kind: 'animal',
      animal: {
        characterId: 'dog',
        tokenId: 't-dog',
        species: 'dog',
        sound: 'bark',
        body: 'none',
        portraitUrl: null,
      },
    });
    bindCreatureBubbles(null);
    expect(heard).toEqual([['t-dog', 'Hau!']]);
    // Dźwięk gra też bez figury na mapie — psa za ścianą słychać.
    expect(vi.mocked(playCreatureSound).mock.calls).toEqual([
      ['dog', 'bark'],
      ['dog', 'bark'],
    ]);
  });

  it('dymek bez czatu (88c): dźwięk tylko u widza, który psa ma na mapie', () => {
    vi.mocked(playCreatureSound).mockClear();
    const shown: string[] = [];
    bindCreatureBubbles((tokenId, line) => {
      if (tokenId !== 't-dog') return false;
      shown.push(line);
      return true;
    });
    const push = { species: 'dog', sound: 'whine', text: '_skomli i ziewa szeroko_' } as const;
    receiveCreatureBubble({ ...push, tokenId: 't-other' });
    receiveCreatureBubble({ ...push, tokenId: 't-dog' });
    receiveCreatureBubble({ ...push, tokenId: 't-dog', sound: 'none', text: '_otrząsa się_' });
    bindCreatureBubbles(null);
    expect(shown).toEqual(['_skomli i ziewa szeroko_', '_otrząsa się_']);
    expect(vi.mocked(playCreatureSound).mock.calls).toEqual([['dog', 'whine']]);
  });

  describe('„moja postać” bez psa', () => {
    beforeEach(() => {
      const card = (id: string, creature: boolean) =>
        ({
          id,
          data: { creature: creature ? { kind: 'animal' } : null },
        }) as unknown as CharacterSheetView;
      useCharacterStore.setState({
        characters: { kruk: card('kruk', false), reks: card('reks', true) },
      });
    });

    it('figury gracza mają postać przed psem, pies zostaje na końcu', () => {
      const tokens = [
        { id: 'a', characterId: 'reks' },
        { id: 'b', characterId: 'kruk' },
        { id: 'c', characterId: null },
      ];
      expect(peopleFirst(tokens).map((token) => token.id)).toEqual(['b', 'c', 'a']);
    });
  });
});
