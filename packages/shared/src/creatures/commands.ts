/**
 * Rozkazy dla zwierzęcia (etap 83b): wąski detektor wiersza czatu i zmiana
 * stanu po rozkazie.
 *
 * Droga z czatu to wiersz właściciela z imieniem psa **na początku albo na
 * końcu** („Reks, do nogi!”, „Bierz go, Reks!”) i jednym ze zwrotów niżej
 * zaraz obok imienia. Wszystko inne to zwykła rozmowa — detektor jest celowo
 * wąski, bo fałszywy rozkaz w walce kosztuje Test. Pewną drogą jest wiersz
 * „Rozkaz” w lewej belce (83d).
 *
 * Porównanie idzie bez wielkości liter i bez znaków diakrytycznych („zostan”,
 * „gryz”), bo tak się pisze na czacie w ferworze. Imię psa musi paść
 * w mianowniku, tak jak na karcie — wołacz („Reksiu”) nie jest rozpoznawany.
 */

import type { CreatureCommandKind, CreatureOrder, CreatureState } from './species.js';

/** Zwroty każdego rozkazu — dłuższe przed krótszymi, żeby „bierz go” wygrało z „bierz”. */
const COMMAND_PHRASES: readonly (readonly [CreatureCommandKind, readonly string[]])[] = [
  ['heel', ['do nogi', 'noga', 'za mna', 'do mnie', 'wracaj', 'wroc', 'chodz', 'ze mna']],
  ['stay', ['zostan', 'siad', 'siadaj', 'siedz', 'waruj', 'lezec', 'lez', 'stoj', 'czekaj']],
  ['guard', ['pilnuj', 'strzez', 'pilnowac']],
  [
    'attack',
    ['bierz go', 'bierz ja', 'bierz ich', 'bierz', 'atakuj', 'gryz', 'lap go', 'lap ja', 'lap'],
  ],
  ['release', ['puszczaj', 'pusc', 'zostaw', 'spokoj', 'fe']],
  ['search', ['szukaj', 'wesz', 'tropi', 'tropic']],
  ['quiet', ['cicho', 'cisza', 'sza', 'ciii', 'cii']],
  ['free', ['wolny', 'wolna', 'wolne', 'luz', 'spocznij']],
];

/** Małe litery bez znaków diakrytycznych; „ł” nie rozkłada się przez NFD. */
export function foldCommandText(text: string): string {
  return text.toLocaleLowerCase('pl').normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/g, 'l');
}

function words(text: string): string[] {
  return foldCommandText(text).match(/\p{L}+/gu) ?? [];
}

function startsWithWords(haystack: readonly string[], needle: readonly string[]): boolean {
  return needle.length > 0 && needle.every((word, index) => haystack[index] === word);
}

function endsWithWords(haystack: readonly string[], needle: readonly string[]): boolean {
  const offset = haystack.length - needle.length;
  return (
    offset >= 0 &&
    needle.length > 0 &&
    needle.every((word, index) => haystack[offset + index] === word)
  );
}

function commandAtStart(tokens: readonly string[]): CreatureCommandKind | null {
  for (const [kind, phrases] of COMMAND_PHRASES) {
    for (const phrase of phrases) {
      if (startsWithWords(tokens, phrase.split(' '))) return kind;
    }
  }
  return null;
}

/**
 * Rozkaz z wiersza czatu albo `null`, gdy wiersz nie jest rozkazem dla tego
 * zwierzęcia. Kto wolno wydawać rozkazy (właściciel, MG), sprawdza wołający.
 */
export function detectCreatureCommand(text: string, name: string): CreatureCommandKind | null {
  const nameTokens = words(name);
  if (nameTokens.length === 0) return null;
  const tokens = words(text);
  if (startsWithWords(tokens, nameTokens)) {
    return commandAtStart(tokens.slice(nameTokens.length));
  }
  if (endsWithWords(tokens, nameTokens)) {
    return commandAtStart(tokens.slice(0, tokens.length - nameTokens.length));
  }
  return null;
}

/** Rozkazy, które wskazują figurę — „bierz go” i „pilnuj” (cel może zostać pusty). */
export function creatureCommandTakesTarget(kind: CreatureCommandKind): boolean {
  return kind === 'attack' || kind === 'guard';
}

/**
 * Stan po rozkazie. `obeys` to wynik Testu w walce (poza walką zawsze `true`);
 * cel bierze tylko rozkaz, który go przyjmuje.
 *
 *  - „cicho” — ucisza, rozkaz zostaje,
 *  - „wolny” — zdejmuje rozkaz i ciszę,
 *  - pozostałe — stają się stałym rozkazem.
 */
export function applyCreatureCommand(
  state: CreatureState,
  kind: CreatureCommandKind,
  options: { obeys?: boolean; targetId?: string } = {},
): CreatureState {
  if (kind === 'quiet') return { ...state, quiet: true };
  if (kind === 'free') return { ...state, order: null, quiet: false };
  const order: CreatureOrder = { kind, obeys: options.obeys !== false };
  if (options.targetId && creatureCommandTakesTarget(kind)) order.targetId = options.targetId;
  return { ...state, order };
}
