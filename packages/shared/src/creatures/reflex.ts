/**
 * Odruch zwierzęcia bez AI (etap 83b): rozkaz + sytuacja → decyzja.
 *
 * Gdy gateway padł, brama AI jest zamknięta albo model nie zdążył, pies nie
 * czeka — gra turę według tej reguły (projekt 83, „Tura psa w walce”):
 *
 *  - z rozkazem „bierz go” gryzie cel, gdy stoi obok, a podchodzi, gdy nie,
 *  - bez rozkazu zostaje i warczy, a gryzie **tylko** tego, kto zaatakował
 *    jego albo właściciela i stoi obok — agresywny także Wroga obok (etap 88a),
 *    każdy także tego, kogo nienawidzi, a przed tym, kogo się boi, cofa się (88b),
 *  - kto zranił właściciela, tego pies goni i gryzie bez względu na charakter
 *    (decyzja MG z 20.12.2026); zdany rozkaz wygrywa,
 *  - rozkaz przegrany w Teście (`obeys: false`) liczy się jak brak rozkazu —
 *    pies „robi po swojemu”.
 *
 * Funkcja jest czysta: odległości, sąsiedztwo i to, kto kogo zaatakował,
 * liczy wołający (serwer zna planer, mgłę i dziennik walki).
 */

import {
  CREATURE_FOLLOW_DISTANCE_M,
  CREATURE_TARGET_NONE,
  CREATURE_TARGET_OWNER,
  type CreatureAction,
  type CreatureDecision,
  type CreatureOrder,
  type CreatureTemperament,
} from './species.js';
import { creatureQuietSound, defaultCreatureExpression } from './voice.js';
import type { CreatureRecollection } from './memory.js';

/** Figura, którą zwierzę widzi albo czuje (bez siebie i właściciela). */
export interface CreatureSituationFigure {
  id: string;
  /** Odległość w metrach — do wyboru najbliższej. */
  distanceM: number;
  /** Stoi na sąsiednim polu, czyli w zasięgu kłów. */
  adjacent: boolean;
  /** Zaatakowała w tej walce zwierzę albo jego właściciela. */
  hostile: boolean;
  /** Postawa Wróg — agresywny pies gryzie ją w walce sam (etap 88a). */
  foe?: boolean;
  /** Zabrała w tej walce właścicielowi PW — pies rusza na nią sam (etap 88a). */
  woundedOwner?: boolean;
  /** Co pies o niej pamięta (etap 88b) — nienawidzonego gryzie sam, przed tym, kogo się boi, cofa się. */
  memory?: CreatureRecollection;
}

export interface CreatureSituation {
  temperament: CreatureTemperament;
  order: CreatureOrder | null;
  quiet: boolean;
  /** Właściciel na scenie; `null` — nie ma go tu. */
  owner: { distanceM: number } | null;
  figures: readonly CreatureSituationFigure[];
  /** Ma jeszcze metry ruchu; brak pola — nie wiadomo, więc wolno (etap 88b). */
  canMove?: boolean;
}

function decide(
  situation: CreatureSituation,
  action: CreatureAction,
  target: string,
): CreatureDecision {
  const expression = defaultCreatureExpression(action, situation.temperament);
  return {
    action,
    target,
    sound: creatureQuietSound(expression.sound, situation.quiet),
    body: expression.body,
  };
}

/** Bliżej niż tyle ten, kogo pies się boi, każe mu się cofnąć (odruch w walce, 88b). */
export const CREATURE_FEAR_DISTANCE_M = 4;

function nearest<T extends { distanceM: number }>(rows: readonly T[]): T | undefined {
  return rows.reduce<T | undefined>(
    (best, row) => (best === undefined || row.distanceM < best.distanceM ? row : best),
    undefined,
  );
}

function ownerFar(situation: CreatureSituation): boolean {
  return situation.owner !== null && situation.owner.distanceM > CREATURE_FOLLOW_DISTANCE_M;
}

/**
 * Kto zranił właściciela, tego pies goni — bez względu na charakter (decyzja MG
 * z 20.12.2026). Z kilku — najbliższego. `null`: nikt panu PW nie zabrał.
 */
export function creatureVengeance(
  situation: Pick<CreatureSituation, 'figures'>,
): { action: 'bite' | 'approach'; target: string } | null {
  const wounder = nearest(situation.figures.filter((row) => row.woundedOwner === true));
  if (!wounder) return null;
  return { action: wounder.adjacent ? 'bite' : 'approach', target: wounder.id };
}

/**
 * Bez rozkazu: goni tego, kto zranił pana, gryzie sąsiada, który zaatakował
 * stado (agresywny — także Wroga obok), inaczej stoi i warczy.
 */
function onItsOwn(situation: CreatureSituation): CreatureDecision {
  const vengeance = creatureVengeance(situation);
  if (vengeance) return decide(situation, vengeance.action, vengeance.target);
  const attacker = nearest(
    situation.figures.filter(
      (row) => (row.hostile || row.memory?.feeling === 'hates') && row.adjacent,
    ),
  );
  if (attacker) return decide(situation, 'bite', attacker.id);
  const fierce = situation.temperament === 'aggressive';
  const foe = fierce
    ? nearest(situation.figures.filter((row) => row.foe === true && row.adjacent))
    : undefined;
  if (foe) return decide(situation, 'bite', foe.id);
  // Przed tym, kogo się boi (88b), pies się cofa, gdy ten podszedł blisko.
  const feared = nearest(
    situation.figures.filter(
      (row) => row.memory?.feeling === 'fears' && row.distanceM <= CREATURE_FEAR_DISTANCE_M,
    ),
  );
  if (feared && situation.canMove !== false) return decide(situation, 'retreat', feared.id);
  const threat = situation.figures.some(
    (row) =>
      row.hostile ||
      (fierce && row.foe === true) ||
      row.memory?.feeling === 'hates' ||
      row.memory?.feeling === 'fears',
  );
  if (threat) return decide(situation, 'guard', CREATURE_TARGET_OWNER);
  return { ...decide(situation, 'stay', CREATURE_TARGET_NONE), sound: 'none' };
}

export function creatureReflex(situation: CreatureSituation): CreatureDecision {
  const order = situation.order?.obeys ? situation.order : null;
  if (!order) return onItsOwn(situation);
  switch (order.kind) {
    case 'attack': {
      const target =
        (order.targetId !== undefined
          ? situation.figures.find((row) => row.id === order.targetId)
          : undefined) ?? nearest(situation.figures.filter((row) => row.hostile));
      if (!target) return decide(situation, 'guard', CREATURE_TARGET_OWNER);
      return decide(situation, target.adjacent ? 'bite' : 'approach', target.id);
    }
    case 'guard': {
      const intruder = nearest(situation.figures.filter((row) => row.adjacent && row.hostile));
      if (intruder) return decide(situation, 'bite', intruder.id);
      return decide(situation, 'guard', order.targetId ?? CREATURE_TARGET_OWNER);
    }
    case 'release': {
      // „Wolny” zdejmuje smycz, nie zemstę za pana.
      const vengeance = creatureVengeance(situation);
      if (vengeance) return decide(situation, vengeance.action, vengeance.target);
      return ownerFar(situation)
        ? decide(situation, 'follow', CREATURE_TARGET_OWNER)
        : decide(situation, 'stay', CREATURE_TARGET_NONE);
    }
    case 'heel':
      return ownerFar(situation)
        ? decide(situation, 'follow', CREATURE_TARGET_OWNER)
        : decide(situation, 'stay', CREATURE_TARGET_NONE);
    case 'stay':
      return decide(situation, 'stay', CREATURE_TARGET_NONE);
    case 'search':
      return decide(situation, 'sniff', CREATURE_TARGET_NONE);
  }
}
