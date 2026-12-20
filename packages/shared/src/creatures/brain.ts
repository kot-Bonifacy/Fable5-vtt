/**
 * Mózg zwierzęcia (etap 83d): pytanie do modelu, schemat odpowiedzi i jej
 * walidacja — rdzeń, bez liczb systemu RPG.
 *
 * Cztery rzeczy niosą ten plik.
 *
 * 1. **Model wybiera wyłącznie klucze.** Odpowiedź to JSON z samymi enumami
 *    (`action`, `target`, `sound`, `body`); wiersz czatu składa słownik gatunku.
 *    Figury mają w enumie `f1…f12`, nie imiona — dwie figury o tej samej nazwie
 *    się nie mylą, a imię gracza nie wchodzi do gramatyki.
 * 2. **Rozkaz zdany wykonuje kod** (pomiar z 11.12: model na zdane „bierz go”
 *    potrafił odpowiedzieć „guard”). Wołający podaje wtedy `forced`, a enum akcji
 *    i celu ma jedną pozycję — modelowi zostaje dźwięk i mowa ciała.
 * 3. **Z własnej woli pies gryzie tylko napastnika** psa albo właściciela
 *    (decyzja MG 12.12.2026), agresywny także Wroga (20.12), każdy także tego,
 *    kogo nienawidzi (pamięć osób, 88b), nigdy stada.
 *    Kto zranił pana, tego pies goni z przymusu, jak przy zdanym rozkazie
 *    (`creatureCompelledAction`). Akcja, której nie wolno, nie stoi w enumie,
 *    a parser sprawdza to drugi raz — gramatyka bywa nieobsługiwana.
 * 4. **Zła odpowiedź nie zatrzymuje stołu**: jedna poprawka, potem odruch
 *    (`reflex.ts`).
 */

import {
  CREATURE_BODY,
  CREATURE_COMMAND_LABELS,
  CREATURE_SOUNDS,
  CREATURE_TARGET_NONE,
  CREATURE_TARGET_OWNER,
  CREATURE_TEMPERAMENT_HINTS,
  CREATURE_TEMPERAMENT_LABELS,
  isCreatureAction,
  isCreatureBody,
  isCreatureSound,
  type CreatureAction,
  type CreatureDecision,
  type CreatureOrder,
  type CreatureSpecies,
  type CreatureTemperament,
} from './species.js';
import {
  creatureReflex,
  creatureVengeance,
  type CreatureSituation,
  type CreatureSituationFigure,
} from './reflex.js';
import { creatureQuietSound, defaultCreatureExpression } from './voice.js';
import { creatureRecollectionPhrase } from './memory.js';

/** Ile figur wchodzi do enuma — najbliższe; reszty pies „nie zauważa”. */
export const CREATURE_BRAIN_FIGURES_MAX = 12;
/** Najwyżej tyle decyzji na turę: Akcja Ruchu i Akcja, jak u bota (20b). */
export const CREATURE_TURN_STEPS_MAX = 2;
export const CREATURE_BRAIN_MAX_TOKENS = 120;
export const CREATURE_BRAIN_TEMPERATURE = 0.7;
/** Dłużej niż tyle pies na model nie czeka — potem odruch. */
export const CREATURE_BRAIN_TIMEOUT_MS = 8_000;

/** Figura tak, jak ją zna mózg: sytuacja odruchu plus nazwa i przynależność. */
export interface CreatureBrainFigure extends CreatureSituationFigure {
  label: string;
  /** Stado właściciela — drużyna. Psa nie da się na nie poszczuć. */
  pack: boolean;
  statuses: string[];
}

/** Jak figurę opisuje prompt: postawa, którą stół i tak widzi w kolorze (83e). */
const FOE_WORD = 'WRÓG';

export interface CreatureBrainState {
  name: string;
  species: CreatureSpecies;
  temperament: CreatureTemperament;
  order: CreatureOrder | null;
  quiet: boolean;
  /** „Poważnie ranny” — słowami, bez punktów. */
  condition: string | null;
  statuses: string[];
  owner: { name: string; distanceM: number; adjacent: boolean } | null;
  figures: CreatureBrainFigure[];
  round: number;
  step: number;
  canMove: boolean;
  canAct: boolean;
  /** Lekcje MG z profilu. */
  lessons: string[];
  /** Rozkaz zdany w Teście albo zemsta za pana — akcję i cel wybrał kod. */
  forced: { action: CreatureAction; target: string } | null;
  /** Co pies usłyszał od swojej ostatniej tury — zdania do promptu (etap 88a). */
  heard?: string[];
  /** „Bierz go” bez wskazanej figury — model wybiera spośród obcych. */
  pickTarget: boolean;
}

export type CreatureBrainError =
  | 'CREATURE_UNPARSABLE'
  | 'CREATURE_UNKNOWN_ACTION'
  | 'CREATURE_UNKNOWN_TARGET'
  | 'CREATURE_BITE_NOT_ALLOWED';

export const CREATURE_BRAIN_ERROR_LABELS: Record<CreatureBrainError, string> = {
  CREATURE_UNPARSABLE: 'Model nie oddał decyzji w wymaganym formacie.',
  CREATURE_UNKNOWN_ACTION: 'Model wybrał akcję, której nie ma na liście.',
  CREATURE_UNKNOWN_TARGET: 'Model wskazał figurę, której pies nie widzi.',
  CREATURE_BITE_NOT_ALLOWED: 'Model kazał gryźć kogoś, kogo pies sam z siebie nie ugryzie.',
};

export type CreatureBrainResult =
  { ok: true; decision: CreatureDecision } | { ok: false; error: CreatureBrainError };

function menu(state: CreatureBrainState): CreatureBrainFigure[] {
  return state.figures.slice(0, CREATURE_BRAIN_FIGURES_MAX);
}

function keyOf(state: CreatureBrainState, id: string): string {
  if (id === CREATURE_TARGET_NONE || id === CREATURE_TARGET_OWNER) return id;
  const index = menu(state).findIndex((figure) => figure.id === id);
  return index < 0 ? CREATURE_TARGET_NONE : `f${index + 1}`;
}

/**
 * Kogo w tym stanie wolno ugryźć: napastnika i tego, kto zranił pana,
 * agresywnemu — Wroga (20.12), a przy „Bierz go” bez celu — obcego.
 */
function mayBite(state: CreatureBrainState, figure: CreatureBrainFigure): boolean {
  if (figure.pack) return false;
  if (figure.hostile || figure.woundedOwner === true || state.pickTarget) return true;
  // Kogo nienawidzi (88b), tego gryzie sam — każdy charakter.
  if (figure.memory?.feeling === 'hates') return true;
  return state.temperament === 'aggressive' && figure.foe === true;
}

/** Zdanie promptu o tym, kogo pies gryzie sam z siebie — zależy od charakteru. */
function biteRule(temperament: CreatureTemperament): string {
  return temperament === 'aggressive'
    ? 'Gryzie sam z siebie tego, kto zaatakował jego albo właściciela, każdego WROGA i tego, kogo NIENAWIDZI. Stada nie gryzie nigdy.'
    : 'Gryzie sam z siebie tylko tego, kto zaatakował jego albo właściciela, i tego, kogo NIENAWIDZI. Stada nie gryzie nigdy.';
}

/** Akcje, na które psa dziś stać — to wchodzi do enuma. */
export function availableCreatureActions(state: CreatureBrainState): CreatureAction[] {
  if (state.forced) return [state.forced.action];
  const strangers = menu(state).filter((figure) => !figure.pack);
  const bite =
    state.canAct && strangers.some((figure) => figure.adjacent && mayBite(state, figure));
  const approach = state.canMove && strangers.some((figure) => !figure.adjacent);
  if (state.pickTarget && (bite || approach)) {
    return [...(approach ? (['approach'] as const) : []), ...(bite ? (['bite'] as const) : [])];
  }
  return [
    'stay',
    'guard',
    'sniff',
    ...(state.canMove && state.owner && !state.owner.adjacent ? (['follow'] as const) : []),
    ...(approach ? (['approach'] as const) : []),
    ...(state.canMove && strangers.length > 0 ? (['retreat'] as const) : []),
    ...(bite ? (['bite'] as const) : []),
  ];
}

function availableTargets(state: CreatureBrainState): string[] {
  if (state.forced) return [keyOf(state, state.forced.target)];
  const figures = menu(state);
  if (state.pickTarget) {
    const strangers = figures.filter((figure) => !figure.pack);
    if (strangers.length > 0) return strangers.map((figure) => keyOf(state, figure.id));
  }
  return [
    CREATURE_TARGET_NONE,
    ...(state.owner ? [CREATURE_TARGET_OWNER] : []),
    ...figures.map((figure) => keyOf(state, figure.id)),
  ];
}

/** Schemat dla gramatyki — wyłącznie enumy, każde pole wymagane (lekcja z 20a). */
export function buildCreatureSchema(state: CreatureBrainState): Record<string, unknown> {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      action: { type: 'string', enum: availableCreatureActions(state) },
      target: { type: 'string', enum: availableTargets(state) },
      sound: {
        type: 'string',
        enum: CREATURE_SOUNDS.filter((sound) => creatureQuietSound(sound, state.quiet) === sound),
      },
      body: { type: 'string', enum: [...CREATURE_BODY] },
    },
    required: ['action', 'target', 'sound', 'body'],
  };
}

const ACTION_HINTS: Record<CreatureAction, string> = {
  follow: 'biegnie do właściciela',
  stay: 'zostaje na miejscu',
  approach: 'podchodzi do figury z pola target',
  bite: 'gryzie figurę z pola target',
  retreat: 'cofa się przed figurą z pola target',
  guard: 'staje przy właścicielu i pilnuje go',
  sniff: 'węszy',
};

function metres(value: number): string {
  return `${String(Math.round(value)).replace('.', ',')} m`;
}

/**
 * Prompt zwierzęcia — `compileAnimalPrompt` zamiast persony mówiącej: gatunek,
 * imię, charakter, lekcje MG i sytuacja. Pies nie zna zasad ani punktów — widzi
 * odległość, kto go zaatakował, kto zranił pana, Wroga (postawę stół widzi
 * w kolorze od 26.11) i co usłyszał od ostatniej tury.
 */
export function compileAnimalPrompt(state: CreatureBrainState): { system: string; user: string } {
  const figures = menu(state);
  const order = state.order;
  const orderLine = !order
    ? 'Rozkaz: żaden — pies robi, co chce.'
    : order.obeys
      ? `Rozkaz właściciela: „${CREATURE_COMMAND_LABELS[order.kind]}” — pies go słucha.`
      : `Rozkaz właściciela: „${CREATURE_COMMAND_LABELS[order.kind]}” — pies NIE słucha i robi po swojemu.`;
  const system = [
    `Sterujesz psem o imieniu ${state.name}. Charakter: ${
      CREATURE_TEMPERAMENT_LABELS[state.temperament]
    }. ${CREATURE_TEMPERAMENT_HINTS[state.temperament]}`,
    `${state.name} jest zwierzęciem: nie mówi, nie rozumie zdań, rozpoznaje proste komendy, ton głosu, zapachy i ruch.`,
    biteRule(state.temperament),
    'Odpowiadasz WYŁĄCZNIE obiektem JSON. Pola: action (co robi teraz), target (kogo dotyczy:',
    'owner = właściciel, f1, f2… = figury z listy, none = nikt), sound (dźwięk), body (mowa ciała).',
    'Dźwięki: bark szczeknięcie, bark_loud ujadanie, growl warknięcie, growl_low niski warkot,',
    'whine skomlenie, yelp skowyt z bólu, howl wycie, none cisza.',
    'Mowa ciała: wag merda ogonem, hackles jeży sierść, ears_back kładzie uszy, teeth szczerzy kły,',
    'sniff_air węszy, tail_tucked podkula ogon, crouch przypada do ziemi, none nic.',
    ...(state.lessons.length > 0
      ? ['Wskazówki o tym psie:', ...state.lessons.map((lesson) => `- ${lesson}`)]
      : []),
  ].join('\n');
  const user = [
    `Walka, runda ${state.round}. ${state.name}: ${state.condition ?? 'zdrowy'}${
      state.statuses.length > 0 ? `, ${state.statuses.join(', ')}` : ''
    }.`,
    state.owner
      ? `Właściciel: ${metres(state.owner.distanceM)}${state.owner.adjacent ? ' (tuż obok)' : ''}.`
      : 'Właściciela nie widać.',
    orderLine,
    ...(state.heard && state.heard.length > 0
      ? [`Od ostatniej tury: ${state.heard.join('; ')}.`]
      : []),
    'Figury:',
    ...(figures.length > 0
      ? figures.map((figure, index) =>
          [
            `f${index + 1}: ${figure.label}`,
            figure.pack ? 'stado' : 'obcy',
            figure.adjacent ? 'tuż obok' : metres(figure.distanceM),
            ...(figure.foe && !figure.pack ? [FOE_WORD] : []),
            ...(figure.woundedOwner && !figure.pack
              ? ['ZRANIŁ właściciela']
              : figure.hostile && !figure.pack
                ? ['ZAATAKOWAŁ psa albo właściciela']
                : []),
            ...(figure.memory ? [creatureRecollectionPhrase(figure.memory)] : []),
            ...figure.statuses,
          ].join(', '),
        )
      : ['nikogo nie widać']),
    `Może teraz: ${availableCreatureActions(state)
      .map((action) => `${action} (${ACTION_HINTS[action]})`)
      .join('; ')}.`,
  ].join('\n');
  return { system, user };
}

/** Pierwszy obiekt JSON z odpowiedzi modelu; `null` — nie ma żadnego. */
export function readCreatureJson(raw: string): Record<string, unknown> | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed: unknown = JSON.parse(raw.slice(start, end + 1));
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Czyta odpowiedź modelu i sprawdza ją drugi raz: akcja z menu, cel z menu,
 * zęby tylko tam, gdzie wolno. Zły dźwięk albo gest nie unieważnia decyzji —
 * wchodzi domyślny dla akcji i charakteru.
 */
export function parseCreatureDecision(raw: string, state: CreatureBrainState): CreatureBrainResult {
  const json = readCreatureJson(raw);
  if (!json) return { ok: false, error: 'CREATURE_UNPARSABLE' };
  const figures = menu(state);
  const wanted = typeof json.target === 'string' ? json.target : '';
  const chosen = /^f\d+$/.test(wanted) ? figures[Number(wanted.slice(1)) - 1] : undefined;

  let action: CreatureAction;
  let target: string;
  if (state.forced) {
    ({ action, target } = state.forced);
  } else {
    if (!isCreatureAction(json.action)) return { ok: false, error: 'CREATURE_UNKNOWN_ACTION' };
    action = json.action;
    // „Bierz go” bez celu: figura się liczy, a czy najpierw podejść — wie kod.
    if (state.pickTarget && chosen && !chosen.pack && (action === 'bite' || action === 'approach'))
      action = chosen.adjacent ? 'bite' : 'approach';
    if (action === 'bite') {
      if (!chosen) return { ok: false, error: 'CREATURE_UNKNOWN_TARGET' };
      if (!chosen.adjacent || !mayBite(state, chosen))
        return { ok: false, error: 'CREATURE_BITE_NOT_ALLOWED' };
    }
    if (!availableCreatureActions(state).includes(action))
      return { ok: false, error: 'CREATURE_UNKNOWN_ACTION' };
    switch (action) {
      case 'bite':
        target = chosen!.id;
        break;
      case 'approach':
        if (!chosen || chosen.pack || chosen.adjacent)
          return { ok: false, error: 'CREATURE_UNKNOWN_TARGET' };
        target = chosen.id;
        break;
      case 'retreat': {
        const from = chosen && !chosen.pack ? chosen : figures.find((figure) => !figure.pack);
        if (!from) return { ok: false, error: 'CREATURE_UNKNOWN_TARGET' };
        target = from.id;
        break;
      }
      case 'follow':
      case 'guard':
        target = state.owner ? CREATURE_TARGET_OWNER : CREATURE_TARGET_NONE;
        break;
      default:
        target = CREATURE_TARGET_NONE;
    }
  }
  const fallback = defaultCreatureExpression(action, state.temperament);
  const sound = isCreatureSound(json.sound) ? json.sound : fallback.sound;
  return {
    ok: true,
    decision: {
      action,
      target,
      sound: creatureQuietSound(sound, state.quiet),
      body: isCreatureBody(json.body) ? json.body : fallback.body,
    },
  };
}

/**
 * Co robi pies, gdy słucha rozkazu — ta sama reguła co odruch, bo odruch z
 * rozkazem to właśnie jego wykonanie. `null`: rozkazu nie ma, pies go nie
 * słucha albo „Bierz go” nie ma celu — wtedy decyduje model.
 */
export function creatureOrderedAction(
  situation: CreatureSituation,
): { action: CreatureAction; target: string } | null {
  const order = situation.order;
  if (!order || !order.obeys) return null;
  if (order.kind === 'attack' && order.targetId === undefined) return null;
  const { action, target } = creatureReflex(situation);
  return { action, target };
}

const ACTION_WORDS: Record<CreatureAction, string> = {
  follow: 'Biegnie do właściciela',
  stay: 'Zostaje na miejscu',
  approach: 'Podchodzi do',
  bite: 'Gryzie',
  retreat: 'Cofa się przed',
  guard: 'Pilnuje właściciela',
  sniff: 'Węszy',
};

/** Jedno zdanie o decyzji — ślad MG i dziennik decyzji. */
export function describeCreatureDecision(
  decision: Pick<CreatureDecision, 'action' | 'target'>,
  labelOf: (id: string) => string | undefined,
): string {
  const words = ACTION_WORDS[decision.action];
  if (decision.action === 'bite' || decision.action === 'approach' || decision.action === 'retreat')
    return `${words}: ${labelOf(decision.target) ?? 'figura'}`;
  const guarded = decision.action === 'guard' ? labelOf(decision.target) : undefined;
  return guarded ? `Pilnuje: ${guarded}` : words;
}

/**
 * Co pies musi zrobić, zanim zapyta się modelu (etap 88a): zdany rozkaz,
 * a bez niego — zemsta na tym, kto zranił pana (decyzja MG z 20.12.2026,
 * bez względu na charakter). `null` — wolna wola, decyduje model.
 */
export function creatureCompelledAction(
  situation: CreatureSituation,
): { action: CreatureAction; target: string } | null {
  const ordered = creatureOrderedAction(situation);
  // „Wolny” zdejmuje smycz, nie zemstę.
  if (ordered && situation.order?.kind !== 'release') return ordered;
  // „Bierz go” bez celu zostaje wyborem modelu — wśród obcych jest sprawca.
  if (situation.order?.obeys && situation.order.kind === 'attack') return null;
  return creatureVengeance(situation);
}
