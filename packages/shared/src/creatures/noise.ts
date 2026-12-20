/**
 * Huk przy zwierzęciu (etap 88a, decyzja MG z 20.12.2026): strzał albo wybuch
 * niedaleko psa w trybie „Samodzielnie”. Pies odzywa się od razu dźwiękiem
 * i gestem — CP RED nie daje akcji poza turą, więc nogi i zęby zostają na jego
 * turę, a huk wchodzi do jej promptu (`CreatureBrainState.heard`).
 *
 * Model wybiera wyłącznie klucze słownika, jak przy turze i spotkaniu. Odruch
 * (`creatureNoiseReflex`) zależy od charakteru i od tego, czy strzelał ktoś ze
 * stada — rdzeń, bez liczb systemu RPG.
 */

import {
  CREATURE_BODY,
  CREATURE_SOUNDS,
  CREATURE_TARGET_NONE,
  CREATURE_TEMPERAMENT_HINTS,
  CREATURE_TEMPERAMENT_LABELS,
  isCreatureBody,
  isCreatureSound,
  type CreatureBody,
  type CreatureDecision,
  type CreatureSound,
  type CreatureTemperament,
} from './species.js';
import { readCreatureJson, type CreatureBrainResult } from './brain.js';
import { creatureQuietSound } from './voice.js';

/** Dalej niż tyle od psa huk go nie rusza (strzelec albo miejsce trafienia). */
export const CREATURE_NOISE_HEAR_M = 20;
/** Najwyżej jedna reakcja psa na huk w tym czasie — seria nie zasypuje czatu. */
export const CREATURE_NOISE_COOLDOWN_MS = 5_000;
/** Tyle huków od ostatniej tury pies pamięta w prompcie tury. */
export const CREATURE_NOISE_MEMORY = 4;

export type CreatureNoiseKind = 'shot' | 'blast';

export interface CreatureNoise {
  name: string;
  temperament: CreatureTemperament;
  quiet: boolean;
  kind: CreatureNoiseKind;
  /** Odległość psa od huku — bliższy koniec: strzelec albo trafienie. */
  distanceM: number;
  /** Kto strzelał; `null` — pies go nie widzi. */
  shooter: { label: string; pack: boolean; owner: boolean } | null;
  /** Celem był pies albo jego właściciel. */
  atHerd: boolean;
  lessons: string[];
}

const KIND_WORDS: Record<CreatureNoiseKind, string> = { shot: 'strzał', blast: 'wybuch' };

/** Jedno zdanie o huku — do promptu reakcji i do „Od ostatniej tury” tury psa. */
export function describeCreatureNoise(
  noise: Omit<CreatureNoise, 'lessons' | 'name' | 'temperament' | 'quiet'>,
): string {
  const who = !noise.shooter
    ? 'nie wiadomo kto'
    : noise.shooter.owner
      ? 'strzelał właściciel'
      : noise.shooter.pack
        ? `strzelał ${noise.shooter.label} (stado)`
        : `strzelał ${noise.shooter.label}`;
  return `${KIND_WORDS[noise.kind]} ${Math.round(noise.distanceM)} m od psa, ${who}${
    noise.atHerd ? ', w psa albo właściciela' : ''
  }`;
}

/**
 * Odruch na huk według charakteru. Huk ze stada płoszy tylko lękliwego —
 * reszta psów zna broń swoich; obcy strzał zawsze budzi reakcję.
 */
export function creatureNoiseReflex(noise: CreatureNoise): CreatureDecision {
  const own = noise.shooter?.pack === true && !noise.atHerd;
  const pick = (sound: CreatureSound, body: CreatureBody): CreatureDecision => ({
    action: 'stay',
    target: CREATURE_TARGET_NONE,
    sound: creatureQuietSound(sound, noise.quiet),
    body,
  });
  switch (noise.temperament) {
    case 'fearful':
      return pick('whine', noise.kind === 'blast' ? 'crouch' : 'tail_tucked');
    case 'aggressive':
      return own ? pick('none', 'hackles') : pick('growl', 'teeth');
    case 'alert':
      return own ? pick('none', 'sniff_air') : pick('bark_loud', 'hackles');
    case 'clingy':
      return own ? pick('none', 'ears_back') : pick('whine', 'ears_back');
  }
}

/**
 * Huk nie boli: skowyt z bólu wypada z enumu (pomiar 20.12 — z nim Qwen4
 * odpowiadał „yelp” na każdy huk, bez względu na charakter).
 */
function availableSounds(noise: CreatureNoise): CreatureSound[] {
  return CREATURE_SOUNDS.filter(
    (sound) => sound !== 'yelp' && creatureQuietSound(sound, noise.quiet) === sound,
  );
}

/** Schemat dla gramatyki — sam dźwięk i gest, bez akcji: nogi czekają na turę. */
export function buildNoiseSchema(noise: CreatureNoise): Record<string, unknown> {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      sound: { type: 'string', enum: availableSounds(noise) },
      body: { type: 'string', enum: [...CREATURE_BODY] },
    },
    required: ['sound', 'body'],
  };
}

/** Prompt huku — siostra `compileMeetingPrompt`. */
export function compileNoisePrompt(noise: CreatureNoise): { system: string; user: string } {
  const system = [
    `Sterujesz psem o imieniu ${noise.name}. Charakter: ${
      CREATURE_TEMPERAMENT_LABELS[noise.temperament]
    }. ${CREATURE_TEMPERAMENT_HINTS[noise.temperament]}`,
    `${noise.name} jest zwierzęciem: nie mówi i nie rozumie zdań. Teraz tylko reaguje głosem i ciałem — ruszy się dopiero w swojej kolejce.`,
    'Huk psa nie boli — to hałas. Reakcja ma pasować do charakteru i do tego, kto strzelał: broń swojego stada pies zna, obcy huk to co innego.',
    'Lękliwy się kuli albo skomli, agresywny warczy na obcego strzelca, czujny ujada i jeży sierść, przylepny tuli się do właściciela. Strzał właściciela zwykle budzi mniej niż obcy.',
    'Odpowiadasz WYŁĄCZNIE obiektem JSON. Pola: sound (dźwięk), body (mowa ciała).',
    'Dźwięki: bark szczeknięcie, bark_loud ujadanie, growl warknięcie, growl_low niski warkot,',
    'whine skomlenie, howl wycie, none cisza.',
    'Mowa ciała: wag merda ogonem, hackles jeży sierść, ears_back kładzie uszy, teeth szczerzy kły,',
    'sniff_air węszy, tail_tucked podkula ogon, crouch przypada do ziemi, none nic.',
    ...(noise.lessons.length > 0
      ? ['Wskazówki o tym psie:', ...noise.lessons.map((lesson) => `- ${lesson}`)]
      : []),
  ].join('\n');
  const user = `Huk! ${describeCreatureNoise(noise)}.`;
  return { system, user };
}

/** Czyta odpowiedź; zły dźwięk albo gest bierze odruch, nie odrzuca całości. */
export function parseNoiseDecision(raw: string, noise: CreatureNoise): CreatureBrainResult {
  const json = readCreatureJson(raw);
  if (!json) return { ok: false, error: 'CREATURE_UNPARSABLE' };
  const fallback = creatureNoiseReflex(noise);
  const sound =
    isCreatureSound(json.sound) && availableSounds(noise).includes(json.sound)
      ? json.sound
      : fallback.sound;
  return {
    ok: true,
    decision: {
      action: 'stay',
      target: CREATURE_TARGET_NONE,
      sound,
      body: isCreatureBody(json.body) ? json.body : fallback.body,
    },
  };
}
