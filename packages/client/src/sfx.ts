import {
  MAP_FX_SOUNDS,
  type CreatureSound,
  type CreatureSpecies,
  type MapFxSound,
} from '@vtt/shared';
import { useSettingsStore } from './stores/settingsStore.js';

/**
 * The map's sound layer (stage 27i).
 *
 * The same shape the cup's rattle took in 27d — plain `Audio` elements, no Web
 * Audio graph — because the requirement is the same and it is a small one:
 * play a short sample now, at a volume the user picked, and never let a failure
 * to do so break anything. A gunshot that cannot play because the browser has
 * not seen a click yet is a gunshot nobody misses.
 *
 * One dial governs it: **the sound slider**, shared with dice, cup and
 * notifications since 24.09 (the GM found separate sliders too many options);
 * `SFX_GAIN` below is what keeps the map in proportion to the rest. Until
 * 24.09 „Animacja 3D" off silenced the map too, but the map's pictures never
 * obeyed that switch, so it only took the sound away without saying so.
 */

/** Sample file per sound. Extensions differ — the packs differ (see ATTRIBUTION). */
const SFX_FILES: Readonly<Record<MapFxSound, string>> = {
  'shot-pistol': '/sfx/shot-pistol.wav',
  'shot-rifle': '/sfx/shot-rifle.wav',
  'shot-sniper': '/sfx/shot-sniper.wav',
  'shot-shotgun': '/sfx/shot-shotgun.wav',
  bowstring: '/sfx/bowstring.wav',
  swing: '/sfx/swing.wav',
  punch: '/sfx/punch.ogg',
  bite: '/sfx/bite.ogg',
  flame: '/sfx/flame.ogg',
  launch: '/sfx/launch.wav',
  impact: '/sfx/impact.wav',
  wound: '/sfx/wound.wav',
  ricochet: '/sfx/ricochet.ogg',
  explosion: '/sfx/explosion.ogg',
  gas: '/sfx/gas.wav',
  zap: '/sfx/zap.wav',
  'reload-pistol': '/sfx/reload-pistol.wav',
  'reload-rifle': '/sfx/reload-rifle.wav',
  step: '/sfx/step.ogg',
};

/**
 * How loud each sample is *relative to the others*, before the slider.
 *
 * Levelling by ear is what a mixing desk is for, and this project has none —
 * so the numbers below are the honest correction for packs recorded by
 * different people: the gunshots come off a real range and clip, the interface
 * clicks are studio-quiet. Anything a player finds wrong is one number here.
 */
const SFX_GAIN: Readonly<Record<MapFxSound, number>> = {
  'shot-pistol': 0.55,
  'shot-rifle': 0.55,
  'shot-sniper': 0.6,
  'shot-shotgun': 0.6,
  bowstring: 0.7,
  swing: 0.7,
  punch: 0.75,
  bite: 0.7,
  flame: 0.7,
  launch: 0.7,
  impact: 0.7,
  wound: 0.75,
  ricochet: 0.6,
  explosion: 0.85,
  gas: 0.7,
  zap: 0.75,
  // Obie próbki przeładowania są znormalizowane do 0 dBFS, a magazynek nie jest
  // wystrzałem: schodzą niżej niż broń, którą ładują.
  'reload-pistol': 0.6,
  'reload-rifle': 0.6,
  // Quiet on purpose. A footstep is punctuation, not an event — the stage said
  // „o ile nie zmęczy przy stole", and a step at the volume of a gunshot would.
  step: 0.35,
};

/**
 * A tiny pool per sound, so a burst of five does not fight over one element.
 *
 * `HTMLAudioElement` can only be playing once; restarting it cuts the previous
 * shot off mid-bang, which is exactly what a burst must *not* sound like. Four
 * voices is what `MAP_FX_MAX_TRACERS` needs at the rate the renderer staggers
 * them, and the fifth simply reuses the oldest.
 */
const VOICES_PER_SOUND = 4;

const pools = new Map<string, { elements: HTMLAudioElement[]; next: number }>();

function poolFor(file: string): { elements: HTMLAudioElement[]; next: number } {
  let pool = pools.get(file);
  if (!pool) {
    pool = {
      elements: Array.from({ length: VOICES_PER_SOUND }, () => {
        const audio = new Audio(file);
        audio.preload = 'auto';
        return audio;
      }),
      next: 0,
    };
    pools.set(file, pool);
  }
  return pool;
}

/** Is the map allowed to make noise at all right now? */
function sfxEnabled(): boolean {
  return useSettingsStore.getState().soundVolume > 0;
}

/**
 * Plays one sample.
 *
 * `pitch` scatters otherwise identical rounds a little — ten shots from the
 * same file in a row read as a loop, and a burst is the one place that happens.
 * `gain` is for the caller who wants a quieter copy of a sound (a shot heard
 * across the map).
 */
export function playFxSound(sound: MapFxSound, options?: { pitch?: number; gain?: number }): void {
  playFile(SFX_FILES[sound], SFX_GAIN[sound] * (options?.gain ?? 1), options?.pitch ?? 1);
}

function playFile(file: string, gain: number, pitch: number): void {
  if (!sfxEnabled()) return;
  const volume = useSettingsStore.getState().soundVolume / 100;
  const pool = poolFor(file);
  const audio = pool.elements[pool.next % pool.elements.length]!;
  pool.next += 1;
  audio.volume = Math.max(0, Math.min(1, volume * gain));
  audio.playbackRate = pitch;
  try {
    audio.currentTime = 0;
  } catch {
    // Not loaded yet — `play` starts it from the beginning anyway.
  }
  void audio.play().catch(() => undefined);
}

/**
 * One footstep of a figure walking a planned route (stage 27j).
 *
 * Left and right are the same sample at two pitches rather than two files —
 * alternating is what makes a walk sound like a walk instead of a loop. It
 * has no switch of its own since 24.09: the SFX slider is the only dial, and
 * `SFX_GAIN.step` keeps it quiet enough not to tire the table.
 */
let stepFoot = 0;

export function playStepSound(): void {
  stepFoot ^= 1;
  playFxSound('step', { pitch: stepFoot === 0 ? 0.94 : 1.08 });
}

/**
 * Głos zwierzęcia: ile ujęć ma dźwięk i jak głośno gra. Pliki to
 * `/sfx/<gatunek>/<dźwięk>-<n>.ogg`, robi je `tools/audio/dog-voices/build.py`
 * z opcji wybranych przez MG. Próbki są wyrównane, więc liczby mówią, jak głośny
 * jest pies: ujadanie ponad warczenie, warczenie nisko pod wszystkim.
 */
export const CREATURE_SFX: Readonly<
  Record<
    CreatureSpecies,
    Readonly<Record<Exclude<CreatureSound, 'none'>, { takes: number; gain: number }>>
  >
> = {
  dog: {
    bark: { takes: 3, gain: 0.6 },
    bark_loud: { takes: 3, gain: 0.75 },
    growl: { takes: 3, gain: 0.55 },
    growl_low: { takes: 3, gain: 0.45 },
    whine: { takes: 2, gain: 0.45 },
    yelp: { takes: 1, gain: 0.65 },
    howl: { takes: 2, gain: 0.6 },
  },
};

const creatureFile = (species: CreatureSpecies, sound: CreatureSound, take: number): string =>
  `/sfx/${species}/${sound}-${take}.ogg`;

const lastTake = new Map<string, number>();

/** Jedno ujęcie głosu, nigdy dwa razy z rzędu to samo, gdy jest z czego wybierać. */
export function playCreatureSound(species: CreatureSpecies, sound: CreatureSound): void {
  if (sound === 'none') return;
  const { takes, gain } = CREATURE_SFX[species][sound];
  const key = `${species}/${sound}`;
  const last = lastTake.get(key);
  const step =
    last === undefined
      ? Math.floor(Math.random() * takes)
      : last + Math.floor(Math.random() * Math.max(1, takes - 1));
  const take = (step % takes) + 1;
  lastTake.set(key, take);
  playFile(creatureFile(species, sound, take), gain, 1);
}

/**
 * Pulls every sample into the browser cache.
 *
 * Called once when a scene opens rather than at module load: the first shot of
 * the evening must not be the one that arrives late, and 400 kB fetched while
 * the map is still drawing costs nobody anything.
 */
export function preloadFxSounds(): void {
  for (const sound of MAP_FX_SOUNDS) poolFor(SFX_FILES[sound]);
}
