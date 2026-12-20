/**
 * Zwierzę poza walką (etap 83e, decyzje MG z 11.12 i 12.12.2026): kiedy idzie
 * za właścicielem, jak reaguje na obcego i jak wygląda, gdy kogoś wyczuło —
 * rdzeń, bez liczb systemu RPG.
 *
 *  1. **Za właścicielem chodzi kod, nie model** (`creatureFollowsOwner`).
 *     „Zostań” i „Pilnuj” trzymają psa na miejscu; rozkaz niezdany w walce liczy
 *     się jak brak rozkazu.
 *  2. **Obcy:** pies zna postawę figury (12.12) — stół i tak widzi jej kolor.
 *     Wroga obwarkuje odruch od razu, do Przyjaznego najwyżej merda, a wobec
 *     Neutralnego wybiera model, znowu z samych enumów (`brain.ts`). Kogo pies
 *     pamięta (88b, `memory.ts`), o tego pyta model zawsze; odruch: przed
 *     strachem chowa się, na nienawiść warczy jak na Wroga, do lubianego merda.
 *  3. **Węch** nie pyta modelu: warknięcie to jedyny znak, że pies kogoś
 *     wyczuł, więc nie może wypaść „none”.
 */

import {
  CREATURE_BODY,
  CREATURE_SOUNDS,
  CREATURE_TARGET_NONE,
  CREATURE_TARGET_OWNER,
  CREATURE_TEMPERAMENT_HINTS,
  CREATURE_TEMPERAMENT_LABELS,
  isCreatureAction,
  isCreatureBody,
  isCreatureSound,
  type CreatureAction,
  type CreatureBody,
  type CreatureDecision,
  type CreatureOrder,
  type CreatureSound,
  type CreatureTemperament,
} from './species.js';
import { CREATURE_BRAIN_FIGURES_MAX, readCreatureJson, type CreatureBrainResult } from './brain.js';
import { creatureQuietSound } from './voice.js';
import {
  creatureRecollectionPhrase,
  creatureRecollectionThreat,
  type CreatureRecollection,
} from './memory.js';

/** Tak szybko biegnie pies poza walką — figura gracza idzie 3 m/s, więc ją dogania. */
export const CREATURE_RUN_M_PER_S = 4.5;

/** Dalej od właściciela pies do obcego nie podchodzi. */
export const CREATURE_LEASH_M = 8;

/** Promień obchodu po „Szukaj”. */
export const CREATURE_SEARCH_RADIUS_M = 4;

/** Rozkaz, który trzyma psa w miejscu. Niezdany w walce nie trzyma. */
export function creatureHoldsPlace(order: CreatureOrder | null): boolean {
  return order !== null && order.obeys && (order.kind === 'stay' || order.kind === 'guard');
}

/** Czy pies poza walką chodzi za właścicielem. */
export function creatureFollowsOwner(order: CreatureOrder | null): boolean {
  return !creatureHoldsPlace(order);
}

export type CreatureAttitude = 'friendly' | 'neutral' | 'hostile';

export interface CreatureStranger {
  id: string;
  label: string;
  distanceM: number;
  attitude: CreatureAttitude;
  /** Wolno do niego podejść: nie stoi tuż obok i mieści się w smyczy. */
  approachable: boolean;
  /** Co pies o nim pamięta (etap 88b). */
  memory?: CreatureRecollection;
}

/** Spotkanie: nowe figury w polu widzenia psa i to, co mu teraz wolno. */
export interface CreatureMeeting {
  name: string;
  temperament: CreatureTemperament;
  quiet: boolean;
  /** „Pilnuj”: pies zostaje i głosu nie odmówi. */
  guarding: boolean;
  /** Pies może się ruszyć (Stop, „Przed walką” i „Zostań” to zabierają). */
  canMove: boolean;
  owner: { distanceM: number; adjacent: boolean } | null;
  strangers: CreatureStranger[];
  lessons: string[];
}

const ATTITUDE_RANK: Record<CreatureAttitude, number> = { hostile: 0, neutral: 1, friendly: 2 };

/** Ten, kogo pies nienawidzi albo się boi (88b), zajmuje go jak wróg. */
function rankOf(stranger: CreatureStranger): number {
  return creatureRecollectionThreat(stranger.memory) ? 0 : ATTITUDE_RANK[stranger.attitude];
}

/**
 * Kto psa zajmuje: najpierw wróg (i ten, do kogo pies ma urazę), potem
 * obojętny; z równych — ten, kogo pamięta, potem najbliższy.
 */
export function creatureMainStranger(
  strangers: readonly CreatureStranger[],
): CreatureStranger | null {
  return (
    [...strangers].sort(
      (a, b) =>
        rankOf(a) - rankOf(b) ||
        Number(b.memory !== undefined) - Number(a.memory !== undefined) ||
        a.distanceM - b.distanceM,
    )[0] ?? null
  );
}

/**
 * Model pyta się o Neutralnego i o każdego, kogo pies pamięta (88b) — to jego
 * pole do popisu; Wroga i Przyjaznego bez wspomnień rozstrzyga odruch.
 */
export function creatureMeetingNeedsBrain(meeting: CreatureMeeting): boolean {
  const main = creatureMainStranger(meeting.strangers);
  return main !== null && (main.attitude === 'neutral' || main.memory !== undefined);
}

function act(
  meeting: CreatureMeeting,
  action: CreatureAction,
  target: string,
  sound: CreatureSound,
  body: CreatureBody,
): CreatureDecision {
  return { action, target, sound: creatureQuietSound(sound, meeting.quiet), body };
}

/**
 * Reakcja bez modelu: cała dla Wroga i Przyjaznego, a dla Neutralnego — gdy
 * model nie odpowiedział. `null` — pies nie zwraca na nikogo uwagi.
 */
export function creatureMeetingReflex(meeting: CreatureMeeting): CreatureDecision | null {
  const stranger = creatureMainStranger(meeting.strangers);
  if (!stranger) return null;
  const { temperament } = meeting;
  const stay = (sound: CreatureSound, body: CreatureBody) =>
    act(meeting, 'stay', CREATURE_TARGET_NONE, sound, body);
  const canFlee = meeting.canMove && meeting.owner !== null;
  const flees = temperament === 'fearful' && canFlee;
  const feeling = stranger.memory?.feeling;
  // Przed tym, kogo się boi (88b), każdy pies chowa się za pana.
  if (feeling === 'fears') {
    return canFlee
      ? act(meeting, 'retreat', stranger.id, 'whine', 'tail_tucked')
      : stay('whine', 'ears_back');
  }
  if (feeling === 'likes' && stranger.attitude !== 'hostile' && !meeting.guarding) {
    return (temperament === 'clingy' || temperament === 'alert') &&
      stranger.approachable &&
      meeting.canMove
      ? act(meeting, 'approach', stranger.id, 'none', 'wag')
      : stay('none', 'wag');
  }
  if (stranger.attitude === 'friendly' && feeling !== 'hates') {
    return temperament === 'clingy' || temperament === 'alert' ? stay('none', 'wag') : null;
  }
  if (stranger.attitude === 'hostile' || meeting.guarding || feeling === 'hates') {
    if (flees) return act(meeting, 'retreat', stranger.id, 'growl_low', 'tail_tucked');
    if (temperament === 'fearful') return stay('growl_low', 'ears_back');
    // Uciszony pies dalej warczy nisko — tego rozkaz nie zabiera.
    return stay(
      meeting.quiet ? 'growl_low' : 'growl',
      temperament === 'alert' ? 'hackles' : 'teeth',
    );
  }
  switch (temperament) {
    case 'aggressive':
      return stay('growl_low', 'hackles');
    case 'fearful':
      return flees
        ? act(meeting, 'retreat', stranger.id, 'whine', 'tail_tucked')
        : stay('whine', 'ears_back');
    case 'clingy':
      return stranger.approachable && meeting.canMove
        ? act(meeting, 'approach', stranger.id, 'none', 'wag')
        : stay('none', 'wag');
    case 'alert':
      return stay('bark', 'hackles');
  }
}

/** Zapach ukrytego: warkot albo — gdy pan się skrada — sama mowa ciała. */
export function creatureScentExpression(
  temperament: CreatureTemperament,
  silent: boolean,
): { sound: CreatureSound; body: CreatureBody } {
  const body: CreatureBody =
    temperament === 'fearful' ? 'ears_back' : temperament === 'clingy' ? 'sniff_air' : 'hackles';
  return { sound: silent ? 'none' : 'growl_low', body };
}

function menu(meeting: CreatureMeeting): CreatureStranger[] {
  return meeting.strangers.slice(0, CREATURE_BRAIN_FIGURES_MAX);
}

export function availableMeetingActions(meeting: CreatureMeeting): CreatureAction[] {
  if (!meeting.canMove) return ['stay'];
  return [
    'stay',
    ...(menu(meeting).some((row) => row.approachable) ? (['approach'] as const) : []),
    ...(meeting.owner ? (['retreat'] as const) : []),
    ...(meeting.owner && !meeting.owner.adjacent ? (['follow'] as const) : []),
  ];
}

function availableSounds(meeting: CreatureMeeting): CreatureSound[] {
  return CREATURE_SOUNDS.filter(
    (sound) =>
      creatureQuietSound(sound, meeting.quiet) === sound && !(meeting.guarding && sound === 'none'),
  );
}

export function buildMeetingSchema(meeting: CreatureMeeting): Record<string, unknown> {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      action: { type: 'string', enum: availableMeetingActions(meeting) },
      target: {
        type: 'string',
        enum: [CREATURE_TARGET_NONE, ...menu(meeting).map((_row, index) => `f${index + 1}`)],
      },
      sound: { type: 'string', enum: availableSounds(meeting) },
      body: { type: 'string', enum: [...CREATURE_BODY] },
    },
    required: ['action', 'target', 'sound', 'body'],
  };
}

const ATTITUDE_WORDS: Record<CreatureAttitude, string> = {
  friendly: 'swój, przyjazny',
  neutral: 'nieznajomy, spokojny',
  hostile: 'WRÓG',
};

const MEETING_HINTS: Partial<Record<CreatureAction, string>> = {
  stay: 'zostaje tam, gdzie jest, i patrzy',
  approach: 'podchodzi obwąchać figurę z pola target',
  retreat: 'chowa się za właściciela',
  follow: 'wraca do właściciela',
};

/** Prompt spotkania — siostra `compileAnimalPrompt` z walki. */
export function compileMeetingPrompt(meeting: CreatureMeeting): { system: string; user: string } {
  const system = [
    `Sterujesz psem o imieniu ${meeting.name}. Charakter: ${
      CREATURE_TEMPERAMENT_LABELS[meeting.temperament]
    }. ${CREATURE_TEMPERAMENT_HINTS[meeting.temperament]}`,
    `${meeting.name} jest zwierzęciem: nie mówi i nie rozumie zdań. Nie ma walki, pies nikogo nie gryzie.`,
    'Reakcja ma pasować do charakteru: nie każdy pies szczeka na każdego.',
    'Pies pamięta niektóre osoby — kogo lubi, kogo się boi, kogo nienawidzi. Wtedy reaguje według pamięci i charakteru.',
    'Odpowiadasz WYŁĄCZNIE obiektem JSON. Pola: action (co robi teraz), target (f1, f2… z listy albo none),',
    'sound (dźwięk), body (mowa ciała).',
    'Dźwięki: bark szczeknięcie, bark_loud ujadanie, growl warknięcie, growl_low niski warkot,',
    'whine skomlenie, yelp skowyt z bólu, howl wycie, none cisza.',
    'Mowa ciała: wag merda ogonem, hackles jeży sierść, ears_back kładzie uszy, teeth szczerzy kły,',
    'sniff_air węszy, tail_tucked podkula ogon, crouch przypada do ziemi, none nic.',
    ...(meeting.lessons.length > 0
      ? ['Wskazówki o tym psie:', ...meeting.lessons.map((lesson) => `- ${lesson}`)]
      : []),
  ].join('\n');
  const user = [
    'Spokój, spacer. Pies właśnie kogoś zobaczył.',
    meeting.owner
      ? `Właściciel: ${Math.round(meeting.owner.distanceM)} m${meeting.owner.adjacent ? ' (tuż obok)' : ''}.`
      : 'Właściciela nie widać.',
    ...(meeting.guarding ? ['Rozkaz: pilnuj tego miejsca — pies ostrzega każdego obcego.'] : []),
    'Nowe figury:',
    ...menu(meeting).map(
      (row, index) =>
        `f${index + 1}: ${row.label}, ${ATTITUDE_WORDS[row.attitude]}, ${Math.round(row.distanceM)} m${
          row.memory ? `, ${creatureRecollectionPhrase(row.memory)}` : ''
        }`,
    ),
    `Może teraz: ${availableMeetingActions(meeting)
      .map((action) => `${action} (${MEETING_HINTS[action]})`)
      .join('; ')}.`,
  ].join('\n');
  return { system, user };
}

/** Czyta odpowiedź i sprawdza ją drugi raz; zły dźwięk albo gest bierze odruch. */
export function parseMeetingDecision(raw: string, meeting: CreatureMeeting): CreatureBrainResult {
  const json = readCreatureJson(raw);
  if (!json) return { ok: false, error: 'CREATURE_UNPARSABLE' };
  const { action } = json;
  if (!isCreatureAction(action) || !availableMeetingActions(meeting).includes(action)) {
    return { ok: false, error: 'CREATURE_UNKNOWN_ACTION' };
  }
  const figures = menu(meeting);
  const wanted = typeof json.target === 'string' ? json.target : '';
  const chosen = /^f\d+$/.test(wanted) ? figures[Number(wanted.slice(1)) - 1] : undefined;
  let target = CREATURE_TARGET_NONE;
  if (action === 'approach') {
    if (!chosen?.approachable) return { ok: false, error: 'CREATURE_UNKNOWN_TARGET' };
    target = chosen.id;
  } else if (action === 'retreat') {
    target = (chosen ?? creatureMainStranger(figures))?.id ?? CREATURE_TARGET_NONE;
  } else if (action === 'follow') {
    target = CREATURE_TARGET_OWNER;
  }
  const fallback = creatureMeetingReflex(meeting);
  const sound =
    isCreatureSound(json.sound) && availableSounds(meeting).includes(json.sound)
      ? json.sound
      : (fallback?.sound ?? 'none');
  return {
    ok: true,
    decision: {
      action,
      target,
      sound,
      body: isCreatureBody(json.body) ? json.body : (fallback?.body ?? 'none'),
    },
  };
}
