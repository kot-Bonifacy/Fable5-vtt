/**
 * Inicjatywa w spokoju (etap 88c, decyzje MG z 20.12.2026) — rdzeń, bez liczb
 * systemu RPG.
 *
 * Po 8–12 minutach spokoju samodzielny pies sam coś robi: obwąchuje miejsce
 * (drzwi, bramę, skrzynię, osłonę), podchodzi do kogoś albo robi gest na miejscu
 * (ziewa, drapie się, przeciąga, otrząsa, tarza). Wybiera **model**, a bez niego
 * **odruch** — losowanie z wagami charakteru. Stół widzi czynność **tylko
 * dymkiem** nad figurą, bez wiersza czatu.
 *
 *  - Model, jak wszędzie u psa, wybiera wyłącznie z enumów; zdanie dymka składa
 *    słownik (`CREATURE_IDLE_PHRASES`), a w dymku nie stoi żadna nazwa — tylko
 *    rodzaj miejsca („drzwi”, „skrzynię”).
 *  - Pies omija zagrożenie: miejsca bliżej niż `CREATURE_FEAR_DISTANCE_M` od Wroga
 *    albo kogoś, kogo się boi lub nienawidzi, i takie figury nie wchodzą do menu.
 *    Lękliwy podchodzi tylko do swoich i do tego, kogo lubi.
 *  - Ostatnia czynność wypada z menu — model lubi powtarzać to samo.
 */

import type { DiceRng } from '../dice.js';
import { readCreatureJson, type CreatureBrainError } from './brain.js';
import {
  creatureRecollectionPhrase,
  creatureRecollectionThreat,
  type CreatureRecollection,
} from './memory.js';
import type { CreatureAttitude } from './peace.js';
import { CREATURE_FEAR_DISTANCE_M } from './reflex.js';
import {
  CREATURE_TARGET_NONE,
  CREATURE_TEMPERAMENT_HINTS,
  CREATURE_TEMPERAMENT_LABELS,
  isCreatureSound,
  type CreatureSound,
  type CreatureSpecies,
  type CreatureTemperament,
} from './species.js';
import { CREATURE_VOICES, creatureQuietSound } from './voice.js';

/** Spokój, po którym pies sam coś robi — losowo w tym przedziale (decyzja MG). */
export const CREATURE_IDLE_MIN_MS = 8 * 60_000;
export const CREATURE_IDLE_MAX_MS = 12 * 60_000;

/** Tyle ostatnich czynności pies pamięta, żeby się nie powtarzać. */
export const CREATURE_IDLE_RECENT = 2;

/** Do miejsca dalej niż tyle od psa pies z nudów nie idzie. */
export const CREATURE_IDLE_REACH_M = 12;

/** Najwyżej tyle miejsc i figur w menu modelu. */
export const CREATURE_IDLE_MENU_MAX = 8;

export const CREATURE_IDLE_ACTS = [
  'explore',
  'visit',
  'yawn',
  'scratch',
  'stretch',
  'shake',
  'roll',
] as const;
export type CreatureIdleAct = (typeof CREATURE_IDLE_ACTS)[number];

/** Czynności bez ruchu — działają też przy „Ruch graczy: Stop” i „Zostań”. */
const GESTURES: readonly CreatureIdleAct[] = ['yawn', 'scratch', 'stretch', 'shake', 'roll'];

export function isCreatureIdleAct(value: unknown): value is CreatureIdleAct {
  return typeof value === 'string' && (CREATURE_IDLE_ACTS as readonly string[]).includes(value);
}

/** Podpis czynności w śladzie decyzji MG. */
export const CREATURE_IDLE_ACT_LABELS: Record<CreatureIdleAct, string> = {
  explore: 'Obwąchuje miejsce',
  visit: 'Podchodzi',
  yawn: 'Ziewa',
  scratch: 'Drapie się',
  stretch: 'Przeciąga się',
  shake: 'Otrząsa się',
  roll: 'Tarza się',
};

/** Dźwięki, które pasują do nudy; reszta (warkot, skowyt) to sprawa bodźców. */
const IDLE_SOUNDS: readonly CreatureSound[] = ['none', 'bark', 'whine', 'howl'];

export type CreatureSpotKind = 'door' | 'gate' | 'container' | 'pile' | 'cover';

/** Miejsce do obwąchania. `label` idzie tylko do promptu, nigdy do dymka. */
export interface CreatureSpot {
  id: string;
  kind: CreatureSpotKind;
  label: string;
  distanceM: number;
  /** Odległość od najbliższego zagrożenia (Wróg, lęk, nienawiść); `null` — żadnego. */
  threatM: number | null;
}

export interface CreatureIdleFigure {
  id: string;
  label: string;
  distanceM: number;
  attitude: CreatureAttitude;
  /** Figura gracza albo „oczy drużyny” — swój. */
  pack: boolean;
  /** Wolno podejść: nie stoi tuż obok i mieści się w smyczy. */
  approachable: boolean;
  memory?: CreatureRecollection;
}

/** Pies w spokoju: co ma wokół i co mu wolno. */
export interface CreatureIdle {
  name: string;
  temperament: CreatureTemperament;
  quiet: boolean;
  /** Może odejść od pana: ma nogi, nie trzyma go „Zostań”, „Pilnuj” ani „Do nogi”. */
  canWander: boolean;
  /** Ile minut trwa spokój — do promptu. */
  calmMinutes: number;
  owner: { distanceM: number } | null;
  spots: CreatureSpot[];
  figures: CreatureIdleFigure[];
  /** Ostatnie czynności, najnowsza pierwsza. */
  recent: CreatureIdleAct[];
  lessons: string[];
}

export interface CreatureIdleDecision {
  act: CreatureIdleAct;
  /** Id miejsca (`explore`), figury (`visit`) albo `none`. */
  target: string;
  sound: CreatureSound;
}

export type CreatureIdleResult =
  { ok: true; decision: CreatureIdleDecision } | { ok: false; error: CreatureBrainError };

/** Pauza spokoju przed następną inicjatywą. */
export function creatureIdleDelayMs(rng: DiceRng): number {
  const span = (CREATURE_IDLE_MAX_MS - CREATURE_IDLE_MIN_MS) / 1000;
  return CREATURE_IDLE_MIN_MS + (rng(span + 1) - 1) * 1000;
}

function safe(threatM: number | null): boolean {
  return threatM === null || threatM > CREATURE_FEAR_DISTANCE_M;
}

/** Miejsca, do których pies pójdzie: w zasięgu i z dala od zagrożenia. */
export function creatureIdleSpots(idle: CreatureIdle): CreatureSpot[] {
  if (!idle.canWander) return [];
  return idle.spots
    .filter((spot) => spot.distanceM <= CREATURE_IDLE_REACH_M && safe(spot.threatM))
    .slice(0, CREATURE_IDLE_MENU_MAX);
}

/** Do kogo pies podejdzie z nudów: nie do Wroga i nie do tego, kogo się boi albo nienawidzi. */
export function creatureIdleVisitable(idle: CreatureIdle): CreatureIdleFigure[] {
  if (!idle.canWander) return [];
  return idle.figures
    .filter((figure) => {
      if (!figure.approachable || figure.attitude === 'hostile') return false;
      if (creatureRecollectionThreat(figure.memory)) return false;
      // Lękliwy do obcego sam nie idzie — tylko do swoich i do tego, kogo lubi.
      if (idle.temperament === 'fearful') {
        return figure.pack || figure.attitude === 'friendly' || figure.memory?.feeling === 'likes';
      }
      return true;
    })
    .slice(0, CREATURE_IDLE_MENU_MAX);
}

/** Czynności w menu: gesty zawsze, ruch — gdy jest dokąd; bez ostatniej. */
export function availableIdleActs(idle: CreatureIdle): CreatureIdleAct[] {
  const all = CREATURE_IDLE_ACTS.filter((act) => {
    if (act === 'explore') return creatureIdleSpots(idle).length > 0;
    if (act === 'visit') return creatureIdleVisitable(idle).length > 0;
    return true;
  });
  const last = idle.recent[0];
  const fresh = all.filter((act) => act !== last);
  return fresh.length > 0 ? fresh : all;
}

function idleSounds(idle: CreatureIdle): CreatureSound[] {
  return IDLE_SOUNDS.filter((sound) => creatureQuietSound(sound, idle.quiet) === sound);
}

export function buildIdleSchema(idle: CreatureIdle): Record<string, unknown> {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      act: { type: 'string', enum: availableIdleActs(idle) },
      target: {
        type: 'string',
        enum: [
          CREATURE_TARGET_NONE,
          ...creatureIdleSpots(idle).map((_spot, index) => `p${index + 1}`),
          ...creatureIdleVisitable(idle).map((_figure, index) => `f${index + 1}`),
        ],
      },
      sound: { type: 'string', enum: idleSounds(idle) },
    },
    required: ['act', 'target', 'sound'],
  };
}

const SPOT_WORDS: Record<CreatureSpotKind, string> = {
  door: 'drzwi',
  gate: 'brama',
  container: 'skrzynia',
  pile: 'stos rzeczy',
  cover: 'osłona',
};

const ATTITUDE_WORDS: Record<CreatureAttitude, string> = {
  friendly: 'przyjazny',
  neutral: 'nieznajomy, spokojny',
  hostile: 'WRÓG',
};

const ACT_HINTS: Record<CreatureIdleAct, string> = {
  explore: 'obwąchuje miejsce z pola target (p…)',
  visit: 'podchodzi do figury z pola target (f…)',
  yawn: 'ziewa',
  scratch: 'drapie się',
  stretch: 'przeciąga się',
  shake: 'otrząsa się',
  roll: 'tarza się na grzbiecie',
};

const RECENT_WORDS: Record<CreatureIdleAct, string> = {
  explore: 'obwąchiwał miejsce',
  visit: 'podchodził do kogoś',
  yawn: 'ziewał',
  scratch: 'drapał się',
  stretch: 'przeciągał się',
  shake: 'otrząsał się',
  roll: 'tarzał się',
};

/** Prompt inicjatywy — siostra `compileMeetingPrompt`. */
export function compileIdlePrompt(idle: CreatureIdle): { system: string; user: string } {
  const spots = creatureIdleSpots(idle);
  const figures = creatureIdleVisitable(idle);
  const acts = availableIdleActs(idle);
  const system = [
    `Sterujesz psem o imieniu ${idle.name}. Charakter: ${
      CREATURE_TEMPERAMENT_LABELS[idle.temperament]
    }. ${CREATURE_TEMPERAMENT_HINTS[idle.temperament]}`,
    `${idle.name} jest zwierzęciem: nie mówi i nie rozumie zdań.`,
    'Od dłuższej chwili nic się nie dzieje — spokój. Pies sam z siebie coś robi:',
    'wybierz jedną czynność, która pasuje do jego charakteru i do tego, co ma wokół.',
    'Pies pamięta niektóre osoby — kogo lubi, kogo się boi, kogo nienawidzi — i to też wpływa na wybór.',
    'Odpowiadasz WYŁĄCZNIE obiektem JSON. Pola: act (czynność), target (p1, p2… miejsce z listy,',
    'f1, f2… figura z listy albo none), sound (dźwięk; w spokoju zwykle none).',
    `Czynności: ${CREATURE_IDLE_ACTS.map((act) => `${act} ${ACT_HINTS[act]}`).join('; ')}.`,
    'Dźwięki: none cisza, bark szczeknięcie, whine skomlenie, howl wycie.',
    ...(idle.lessons.length > 0
      ? ['Wskazówki o tym psie:', ...idle.lessons.map((lesson) => `- ${lesson}`)]
      : []),
  ].join('\n');
  const user = [
    `Spokój od ${idle.calmMinutes} min.`,
    idle.owner
      ? `Właściciel: ${Math.round(idle.owner.distanceM)} m od psa.`
      : 'Właściciela nie widać.',
    ...(spots.length > 0
      ? [
          'Miejsca w pobliżu:',
          ...spots.map(
            (spot, index) =>
              `p${index + 1}: ${SPOT_WORDS[spot.kind]}${
                spot.label && spot.kind !== 'door' && spot.kind !== 'gate' ? ` „${spot.label}”` : ''
              }, ${Math.round(spot.distanceM)} m`,
          ),
        ]
      : []),
    ...(figures.length > 0
      ? [
          'Figury w pobliżu:',
          ...figures.map(
            (figure, index) =>
              `f${index + 1}: ${figure.label}, ${
                figure.pack ? 'swój (drużyna właściciela)' : ATTITUDE_WORDS[figure.attitude]
              }, ${Math.round(figure.distanceM)} m${
                figure.memory ? `, ${creatureRecollectionPhrase(figure.memory)}` : ''
              }`,
          ),
        ]
      : []),
    ...(idle.recent.length > 0
      ? [`Ostatnio pies: ${idle.recent.map((act) => RECENT_WORDS[act]).join(', ')}.`]
      : []),
    `Może teraz: ${acts.map((act) => `${act} (${ACT_HINTS[act]})`).join('; ')}.`,
  ].join('\n');
  return { system, user };
}

/** Czyta odpowiedź i sprawdza ją drugi raz; zły dźwięk zamienia się w ciszę. */
export function parseIdleDecision(raw: string, idle: CreatureIdle): CreatureIdleResult {
  const json = readCreatureJson(raw);
  if (!json) return { ok: false, error: 'CREATURE_UNPARSABLE' };
  const { act } = json;
  if (!isCreatureIdleAct(act) || !availableIdleActs(idle).includes(act)) {
    return { ok: false, error: 'CREATURE_UNKNOWN_ACTION' };
  }
  const wanted = typeof json.target === 'string' ? json.target : '';
  let target = CREATURE_TARGET_NONE;
  if (act === 'explore') {
    const spot = /^p\d+$/.test(wanted)
      ? creatureIdleSpots(idle)[Number(wanted.slice(1)) - 1]
      : undefined;
    if (!spot) return { ok: false, error: 'CREATURE_UNKNOWN_TARGET' };
    target = spot.id;
  } else if (act === 'visit') {
    const figure = /^f\d+$/.test(wanted)
      ? creatureIdleVisitable(idle)[Number(wanted.slice(1)) - 1]
      : undefined;
    if (!figure) return { ok: false, error: 'CREATURE_UNKNOWN_TARGET' };
    target = figure.id;
  }
  const sound =
    isCreatureSound(json.sound) && idleSounds(idle).includes(json.sound) ? json.sound : 'none';
  return { ok: true, decision: { act, target, sound } };
}

/** Wagi odruchu: czujny i agresywny węszą, lękliwy się uspokaja, przylepny szuka towarzystwa. */
const REFLEX_WEIGHTS: Record<CreatureTemperament, Record<CreatureIdleAct, number>> = {
  alert: { explore: 5, visit: 1, yawn: 1, scratch: 1, stretch: 1, shake: 2, roll: 0 },
  aggressive: { explore: 4, visit: 1, yawn: 1, scratch: 2, stretch: 2, shake: 2, roll: 0 },
  fearful: { explore: 1, visit: 2, yawn: 3, scratch: 1, stretch: 1, shake: 3, roll: 0 },
  clingy: { explore: 1, visit: 4, yawn: 1, scratch: 1, stretch: 1, shake: 1, roll: 3 },
};

function pickWeighted<T>(rows: readonly { value: T; weight: number }[], rng: DiceRng): T | null {
  const total = rows.reduce((sum, row) => sum + row.weight, 0);
  if (total <= 0) return null;
  let roll = rng(total);
  for (const row of rows) {
    roll -= row.weight;
    if (roll <= 0) return row.value;
  }
  return rows.at(-1)?.value ?? null;
}

/**
 * Czynność bez modelu: losowanie z wagami charakteru, bez obu ostatnich
 * czynności. Miejsce — losowe z menu; figura — lubiana, swoja, potem najbliższa.
 */
export function creatureIdleReflex(idle: CreatureIdle, rng: DiceRng): CreatureIdleDecision {
  const available = availableIdleActs(idle);
  const fresh = available.filter((act) => !idle.recent.includes(act));
  const weights = REFLEX_WEIGHTS[idle.temperament];
  const pool = (fresh.length > 0 ? fresh : available).map((act) => ({
    value: act,
    weight: weights[act],
  }));
  const act =
    pickWeighted(pool, rng) ??
    pickWeighted(
      GESTURES.filter((gesture) => available.includes(gesture)).map((value) => ({
        value,
        weight: 1,
      })),
      rng,
    ) ??
    'yawn';
  if (act === 'explore') {
    const spots = creatureIdleSpots(idle);
    return { act, target: spots[rng(spots.length) - 1]!.id, sound: 'none' };
  }
  if (act === 'visit') {
    const rank = (figure: CreatureIdleFigure) =>
      figure.memory?.feeling === 'likes' ? 0 : figure.pack ? 1 : 2;
    const [figure] = [...creatureIdleVisitable(idle)].sort(
      (a, b) => rank(a) - rank(b) || a.distanceM - b.distanceM,
    );
    return { act, target: figure!.id, sound: 'none' };
  }
  return { act, target: CREATURE_TARGET_NONE, sound: 'none' };
}

/** Zdania dymka: kursywą, bez nazw — miejsce zna tylko rodzajem. */
export interface CreatureIdlePhrases {
  explore: Record<CreatureSpotKind, readonly string[]>;
  acts: Record<Exclude<CreatureIdleAct, 'explore'>, readonly string[]>;
}

export const DOG_IDLE_PHRASES: CreatureIdlePhrases = {
  explore: {
    door: ['_obwąchuje szparę pod drzwiami_', '_węszy przy drzwiach_'],
    gate: ['_węszy przy bramie_', '_obwąchuje bramę_'],
    container: ['_obwąchuje skrzynię_', '_węszy przy skrzyni_'],
    pile: ['_grzebie nosem w stosie rzeczy_', '_obwąchuje stos rzeczy_'],
    cover: ['_węszy dookoła z nosem przy ziemi_', '_obwąchuje wszystko dookoła_'],
  },
  acts: {
    visit: ['_podchodzi z ciekawością_', '_idzie się przywitać_'],
    yawn: ['_ziewa szeroko_', '_ziewa z piskiem_'],
    scratch: ['_drapie się tylną łapą za uchem_', '_drapie się zawzięcie_'],
    stretch: ['_przeciąga się, wypinając zad_', '_przeciąga się z wyciągniętymi łapami_'],
    shake: ['_otrząsa się od nosa po ogon_', '_otrząsa się_'],
    roll: ['_tarza się na grzbiecie_', '_przewraca się na plecy i wierzga łapami_'],
  },
};

export const CREATURE_IDLE_PHRASES: Record<CreatureSpecies, CreatureIdlePhrases> = {
  dog: DOG_IDLE_PHRASES,
};

function pick(variants: readonly string[], rng: DiceRng): string {
  const index = Math.min(variants.length, Math.max(1, Math.floor(rng(variants.length)))) - 1;
  return variants[index] ?? variants[0] ?? '';
}

/**
 * Zdanie dymka: dźwięk (jeśli jest) i czynność. Dwa opisy kursywą zlewają się
 * w jedno („_skomli i ziewa szeroko_”), wypowiedziany dźwięk stoi przed nim.
 */
export function composeIdleLine(
  species: CreatureSpecies,
  decision: Pick<CreatureIdleDecision, 'act' | 'sound'>,
  spotKind: CreatureSpotKind | null,
  rng: DiceRng,
): string {
  const phrases = CREATURE_IDLE_PHRASES[species];
  const variants =
    decision.act === 'explore' ? phrases.explore[spotKind ?? 'cover'] : phrases.acts[decision.act];
  const deed = pick(variants, rng);
  if (decision.sound === 'none') return deed;
  const sound = pick(CREATURE_VOICES[species].sounds[decision.sound], rng);
  const soundInner = sound.startsWith('_') && sound.endsWith('_') ? sound.slice(1, -1) : null;
  return soundInner !== null ? `_${soundInner} i ${deed.slice(1)}` : `${sound} ${deed}`;
}
