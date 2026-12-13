/**
 * Głos zwierzęcia: słownik dźwięków i mowy ciała gatunku oraz skład wiersza
 * czatu (etap 83b).
 *
 * Model nigdy nie pisze tekstu psa — wybiera klucz z `CREATURE_SOUNDS`
 * i `CREATURE_BODY`, a wiersz składa `composeCreatureLine` z wariantów
 * poniżej, losowanych RNG serwera. Dźwięk wypowiedziany („Hau! Hau!”) stoi
 * zwykłym tekstem, dźwięk opisany i mowa ciała — kursywą Markdownu czatu.
 */

import type { DiceRng } from '../dice.js';
import type {
  CreatureAction,
  CreatureBody,
  CreatureSound,
  CreatureSpecies,
  CreatureTemperament,
} from './species.js';

export interface CreatureVoice {
  /** Warianty każdego dźwięku poza `none`; tekst albo `_kursywa_`. */
  sounds: Record<Exclude<CreatureSound, 'none'>, readonly string[]>;
  /** Warianty mowy ciała poza `none`; zawsze kursywą. */
  body: Record<Exclude<CreatureBody, 'none'>, readonly string[]>;
}

/** Słownik psa — kilka wariantów na dźwięk, żeby wiersze się nie powtarzały. */
export const DOG_VOICE: CreatureVoice = {
  sounds: {
    bark: ['Hau! Hau!', 'Hau!', 'Hau, hau!'],
    bark_loud: ['HAU! HAU! HAU!', 'HAU! HAU!', 'WRAU! HAU! HAU!'],
    growl: ['Wrrr…', 'Grrr…', 'Wrrrrr…'],
    growl_low: ['_warczy nisko_', '_warczy głucho_', '_cicho powarkuje_'],
    whine: ['_skomli_', '_cicho popiskuje_', '_skomli żałośnie_'],
    yelp: ['_skowyczy z bólu_', 'Auuu!', '_krótko skowyczy_'],
    howl: ['_wyje_', 'Auuuuuu!', '_wyje przeciągle_'],
  },
  body: {
    wag: ['_merda ogonem_', '_macha ogonem całym zadem_'],
    hackles: ['_jeży sierść_', '_jeży sierść na karku_'],
    ears_back: ['_kładzie uszy po sobie_', '_tuli uszy_'],
    teeth: ['_szczerzy kły_', '_odsłania zęby_'],
    sniff_air: ['_węszy w powietrzu_', '_unosi nos i węszy_'],
    tail_tucked: ['_podkula ogon_', '_chowa ogon pod siebie_'],
    crouch: ['_przypada do ziemi_', '_kuli się nisko_'],
  },
};

export const CREATURE_VOICES: Record<CreatureSpecies, CreatureVoice> = {
  dog: DOG_VOICE,
};

/** Krótka nazwa dźwięku — podpis ikony w belce i słowo w śladzie decyzji MG. */
export const CREATURE_SOUND_LABELS: Record<CreatureSound, string> = {
  none: 'Bez dźwięku',
  bark: 'Szczeknij',
  bark_loud: 'Ujadaj',
  growl: 'Warknij',
  growl_low: 'Warcz nisko',
  whine: 'Zaskomlij',
  yelp: 'Zaskowycz',
  howl: 'Zawyj',
};

export const CREATURE_BODY_LABELS: Record<CreatureBody, string> = {
  none: 'Bez gestu',
  wag: 'Merda ogonem',
  hackles: 'Jeży sierść',
  ears_back: 'Kładzie uszy',
  teeth: 'Szczerzy kły',
  sniff_air: 'Węszy',
  tail_tucked: 'Podkula ogon',
  crouch: 'Przypada do ziemi',
};

/**
 * Dźwięki, które „cicho” wycisza. Warczenie nisko, skomlenie i skowyt
 * z bólu zostają — pies nie umie ich powstrzymać, a stół powinien je słyszeć.
 */
const LOUD_SOUNDS: ReadonlySet<CreatureSound> = new Set(['bark', 'bark_loud', 'growl', 'howl']);

/** Dźwięk po rozkazie „cicho”: głośny zamienia się w ciszę. */
export function creatureQuietSound(sound: CreatureSound, quiet: boolean): CreatureSound {
  return quiet && LOUD_SOUNDS.has(sound) ? 'none' : sound;
}

function pick(variants: readonly string[], rng: DiceRng): string {
  const index = Math.min(variants.length, Math.max(1, Math.floor(rng(variants.length)))) - 1;
  return variants[index] ?? variants[0] ?? '';
}

function italicInner(text: string): string | null {
  return text.length > 2 && text.startsWith('_') && text.endsWith('_') ? text.slice(1, -1) : null;
}

/**
 * Wiersz czatu i dymka z dźwięku i mowy ciała; `null`, gdy oba to `none`.
 *
 * Dwa opisy kursywą zlewają się w jedno zdanie („_warczy nisko i jeży
 * sierść_”), dźwięk wypowiedziany stoi przed gestem („Hau! Hau! _merda
 * ogonem_”).
 */
export function composeCreatureLine(
  species: CreatureSpecies,
  expression: { sound: CreatureSound; body: CreatureBody },
  rng: DiceRng,
): string | null {
  const voice = CREATURE_VOICES[species];
  const sound = expression.sound === 'none' ? null : pick(voice.sounds[expression.sound], rng);
  const body = expression.body === 'none' ? null : pick(voice.body[expression.body], rng);
  if (sound === null) return body;
  if (body === null) return sound;
  const soundInner = italicInner(sound);
  const bodyInner = italicInner(body);
  if (soundInner !== null && bodyInner !== null) return `_${soundInner} i ${bodyInner}_`;
  return `${sound} ${body}`;
}

/** Rana: skowyt zawsze, a charakter pokazuje postawą (13.12, zlecenie MG). */
export function creaturePainExpression(temperament: CreatureTemperament): {
  sound: CreatureSound;
  body: CreatureBody;
} {
  const body: Record<CreatureTemperament, CreatureBody> = {
    aggressive: 'teeth',
    alert: 'hackles',
    clingy: 'ears_back',
    fearful: 'tail_tucked',
  };
  return { sound: 'yelp', body: body[temperament] };
}

/**
 * Dźwięk i gest, gdy nikt ich nie wybrał: odruch bez AI (83d) i decyzja,
 * w której model dał `none` tam, gdzie sytuacja woła o głos. Charakter zmienia
 * ton, nie akcję.
 */
export function defaultCreatureExpression(
  action: CreatureAction,
  temperament: CreatureTemperament,
): { sound: CreatureSound; body: CreatureBody } {
  switch (action) {
    case 'bite':
      return temperament === 'aggressive'
        ? { sound: 'bark_loud', body: 'teeth' }
        : { sound: 'growl', body: 'teeth' };
    case 'approach':
      if (temperament === 'aggressive') return { sound: 'growl', body: 'teeth' };
      if (temperament === 'fearful') return { sound: 'whine', body: 'crouch' };
      if (temperament === 'clingy') return { sound: 'bark', body: 'wag' };
      return { sound: 'bark', body: 'hackles' };
    case 'guard':
      if (temperament === 'fearful') return { sound: 'growl_low', body: 'ears_back' };
      return { sound: 'growl_low', body: 'hackles' };
    case 'retreat':
      return temperament === 'aggressive'
        ? { sound: 'growl_low', body: 'hackles' }
        : { sound: 'whine', body: 'tail_tucked' };
    case 'sniff':
      return { sound: 'none', body: 'sniff_air' };
    case 'follow':
      return temperament === 'aggressive'
        ? { sound: 'none', body: 'none' }
        : { sound: 'none', body: 'wag' };
    case 'stay':
      return temperament === 'alert'
        ? { sound: 'none', body: 'sniff_air' }
        : { sound: 'none', body: 'none' };
  }
}
