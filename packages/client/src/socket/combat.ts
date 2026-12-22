import type {
  CombatFacedownConcedePayload,
  CombatFacedownPayload,
  CombatFacedownResistPayload,
  CombatGrapplePayload,
  CombatGrappleResistPayload,
  CombatNextPayload,
  CombatView,
  ReputationRecognisePayload,
  RollGesture,
  SocketAck,
} from '@vtt/shared';
import {
  CPRED_DEATH_SAVE_PENDING_MESSAGE,
  CPRED_FACEDOWN_PROBLEM_MESSAGES,
  CPRED_GRAPPLE_PROBLEM_MESSAGES,
  GM_OVER_BUDGET,
} from '@vtt/shared';
import { loadOwedDeathSave } from '../death-save.js';
import { PLAYER_MOVE_PACE_NOTE, PLAYER_MOVE_STOP_NOTE } from '../map/player-move.js';
import { noteAck, notifyRefusal } from '../notices.js';
import { useCombatStore } from '../stores/combatStore.js';
import { COMBAT_PENDING_NOTE } from '../walk-halt.js';
import { emitSceneAck, socket } from './connection.js';
import type { RefusalTable } from './refusal-texts.js';
import { common, refusalText } from './refusal-texts.js';

/** Kolejka walki, budżet tury, zapasy i Konfrontacja. */

/* Combat tracker (stage 14). Every call resolves with the fresh combat view;
   the same state also arrives as a broadcast, so the UI may ignore the ack. */

export const startCombat = (sceneId: string, tokenIds: string[]) =>
  emitSceneAck<CombatView>('combat:start', { sceneId, tokenIds });

export const addToCombat = (tokenIds: string[]) =>
  emitSceneAck<CombatView>('combat:add', { tokenIds });

export const removeFromCombat = (combatantId: string) =>
  emitSceneAck<CombatView>('combat:remove', { combatantId });

export const rollCombatInitiativeForAll = (rerollAll = false) =>
  emitSceneAck<CombatView>('combat:roll-all', { rerollAll });

export const rerollCombatTie = (combatantIds: string[]) =>
  emitSceneAck<CombatView>('combat:reroll-tie', { combatantIds });

export const setCombatInitiative = (combatantId: string, initiative: number | null) =>
  emitSceneAck<CombatView>('combat:set-initiative', { combatantId, initiative });

export const reorderCombat = (combatantIds: string[]) =>
  emitSceneAck<CombatView>('combat:order', { combatantIds });

export const nextCombatTurn = () => {
  // Etap 70e: tura, którą ten ekran widzi — serwer odmawia MG kroku z tury,
  // która już minęła (kolejka czeka u klienta za kośćmi obrony Sieci).
  const seen = useCombatStore.getState().combat;
  const payload: CombatNextPayload = seen
    ? { activeCombatantId: seen.activeCombatantId, round: seen.round }
    : {};
  return emitSceneAck<CombatView>('combat:next', payload).then((ack) => {
    // Kończę turę bez Testu Przeżywalności (17.10): powód musi dojść do gracza,
    // bo przycisk sam z siebie tylko się odblokowuje. Kubek od razu trzyma
    // ten Test (24.10) — następnym krokiem jest rzut, nie szukanie przycisku.
    if (!ack.ok && ack.error === 'DEATH_SAVE_PENDING') {
      notifyRefusal('action', combatErrorText(ack.error));
      loadOwedDeathSave();
    }
    if (!ack.ok && ack.error === 'TURN_MOVED_ON') {
      notifyRefusal('action', combatErrorText(ack.error));
    }
    return ack;
  });
};

export const previousCombatTurn = () => emitSceneAck<CombatView>('combat:previous', {});

export const endCombat = () => emitSceneAck('combat:end', {});

/**
 * One participant's own initiative, thrown with the dice cup — the gesture
 * carries into the server's RNG and the result lands on chat like any roll.
 */
export function sendInitiativeRoll(combatantId: string, gesture?: RollGesture): void {
  const payload = gesture ? { combatantId, gesture } : { combatantId };
  socket?.emit('combat:roll', payload, (ack: SocketAck<{ initiative: number }>) => {
    noteAck('action', ack, combatErrorText);
  });
}

/* Action economy (stage 14b). The budget itself is never sent by the client —
   it only names an intention, and the server answers with the fresh tracker. */

export const spendCombatAction = (actionId: string, note?: string, combatantId?: string) =>
  emitSceneAck<CombatView>('combat:action', {
    actionId,
    ...(note ? { note } : {}),
    ...(combatantId ? { combatantId } : {}),
  });

/** „Wykonaj mimo to” — serwer powtarza wstrzymaną intencję MG. */
export function confirmOverspend(askId: string): void {
  void emitSceneAck('combat:overspend', { askId }).then((ack) => {
    noteAck('overspend', ack, combatErrorText);
  });
}

/** GM waves one refused action through — a single-use pass. */
export const allowCombatAction = (combatantId: string, messageId?: number) =>
  emitSceneAck<CombatView>('combat:allow', {
    combatantId,
    ...(messageId !== undefined ? { messageId } : {}),
  });

/** „Wstrzymanie Akcji": a described trigger, a queue value, or both. */
export const holdCombatAction = (
  declaration: { trigger?: string; initiative?: number | null },
  combatantId?: string,
) =>
  emitSceneAck<CombatView>('combat:hold', {
    ...declaration,
    ...(combatantId ? { combatantId } : {}),
  });

export const releaseCombatHold = (combatantId: string) =>
  emitSceneAck<CombatView>('combat:hold-release', { combatantId });

export const resetCombatTurn = (combatantId: string) =>
  emitSceneAck<CombatView>('combat:reset-turn', { combatantId });

/** „Ruch utrudniony": the mover declares it, the server charges double for it. */
export const setCombatTerrain = (hard: boolean, combatantId?: string) =>
  emitSceneAck<CombatView>('combat:terrain', {
    hard,
    ...(combatantId ? { combatantId } : {}),
  });

/* Grappling (stage 14d). Like an attack, the client names an intention and a
   target token — never a distance, never a DV, never who ends up holding whom. */

/** Pochwycenie, taking an item, or wrestling free — one opposed test each. */
export function sendGrappleAttempt(
  characterId: string,
  targetTokenId: string,
  intent: 'hold' | 'item' | 'escape',
  attackerTokenId?: string,
  gesture?: RollGesture,
  /** Punkty Szczęścia z licznika kubka; 0 = bez Szczęścia. */
  luckSpent = 0,
): void {
  const payload: CombatGrapplePayload<RollGesture> = {
    characterId,
    targetTokenId,
    intent,
    ...(attackerTokenId ? { attackerTokenId } : {}),
    ...(luckSpent > 0 ? { luckSpent } : {}),
    ...(gesture ? { gesture } : {}),
  };
  socket?.emit('grapple:attempt', payload, (ack: SocketAck<{ messageId: number }>) => {
    noteAck('action', ack, grappleAckErrorText);
  });
}

/** „Broń się": the defender answers an attempt already sitting on the chat. */
export function sendGrappleResist(
  messageId: number,
  characterId: string,
  gesture?: RollGesture,
  /** Punkty Szczęścia z licznika kubka; 0 = bez Szczęścia. */
  luckSpent = 0,
): void {
  const payload: CombatGrappleResistPayload<RollGesture> = {
    messageId,
    characterId,
    ...(luckSpent > 0 ? { luckSpent } : {}),
    ...(gesture ? { gesture } : {}),
  };
  socket?.emit('grapple:resist', payload, (ack: SocketAck<{ total: number; won: boolean }>) => {
    noteAck('action', ack, grappleAckErrorText);
  });
}

/** Duszenie, Rzut, Ludzka tarcza, Uwolnienie — no roll, just an Action. */
export const sendGrappleAction = (
  kind: 'choke' | 'throw' | 'human-shield' | 'release',
  combatantId?: string,
) =>
  emitSceneAck<CombatView>('grapple:action', {
    kind,
    ...(combatantId ? { combatantId } : {}),
  });

/**
 * Konfrontacja (stage 23c): starting one. Costs no Action and needs no combat,
 * so unlike a Pochwycenie there is nothing here to be refused for being out of
 * turn — only for being out of sight.
 */
export function sendFacedownAttempt(
  characterId: string,
  targetTokenId: string,
  challengerTokenId?: string,
  gesture?: RollGesture,
  /** Punkty Szczęścia z licznika kubka; 0 = bez Szczęścia. */
  luckSpent = 0,
): void {
  const payload: CombatFacedownPayload<RollGesture> = {
    characterId,
    targetTokenId,
    ...(challengerTokenId ? { challengerTokenId } : {}),
    ...(luckSpent > 0 ? { luckSpent } : {}),
    ...(gesture ? { gesture } : {}),
  };
  socket?.emit('facedown:attempt', payload, (ack: SocketAck<{ messageId: number }>) => {
    noteAck('action', ack, facedownAckErrorText);
  });
}

/** „Postaw się": the other side answers with real dice instead of half a one. */
export function sendFacedownResist(
  messageId: number,
  characterId: string,
  gesture?: RollGesture,
  /** Punkty Szczęścia z licznika kubka; 0 = bez Szczęścia. */
  luckSpent = 0,
): void {
  const payload: CombatFacedownResistPayload<RollGesture> = {
    messageId,
    characterId,
    ...(luckSpent > 0 ? { luckSpent } : {}),
    ...(gesture ? { gesture } : {}),
  };
  socket?.emit('facedown:resist', payload, (ack: SocketAck<{ total: number }>) => {
    noteAck('action', ack, facedownAckErrorText);
  });
}

/** The loser picks: back off, or stand there and carry the −2. */
export function sendFacedownConcede(messageId: number, choice: 'withdraw' | 'stand'): void {
  const payload: CombatFacedownConcedePayload = { messageId, choice };
  socket?.emit('facedown:concede', payload, (ack: SocketAck<{ choice: string }>) => {
    noteAck('action', ack, facedownAckErrorText);
  });
}

/** „Czy go znam?" — 1k10 against the other person's Reputation (s. 193). */
export function sendReputationRecognise(characterId: string, targetTokenId: string): void {
  const payload: ReputationRecognisePayload = { characterId, targetTokenId };
  socket?.emit('reputation:recognise', payload, (ack: SocketAck<{ known: boolean }>) => {
    noteAck('action', ack, facedownAckErrorText);
  });
}

const FACEDOWN_REFUSALS: RefusalTable = {
  ...common('CHARACTER_AWAITING_GM', 'ATTACKER_NOT_ON_SCENE'),
  ALREADY_ANSWERED: 'Ta Konfrontacja została już zakwestionowana.',
  NOT_THE_DEFENDER: 'Tylko druga strona Konfrontacji może się postawić.',
};

export function facedownAckErrorText(code: string): string {
  return (
    refusalText(code, CPRED_FACEDOWN_PROBLEM_MESSAGES, FACEDOWN_REFUSALS) ?? combatErrorText(code)
  );
}

const GRAPPLE_REFUSALS: RefusalTable = {
  ...common('CHARACTER_AWAITING_GM'),
  NOT_AN_OPPOSED_TEST: 'Ten wpis nie jest testem spornym.',
  ALREADY_ANSWERED: 'Ten test został już zakwestionowany.',
  TOKEN_HAS_NO_HP: 'Ten cel nie ma punktów wytrzymałości.',
};

export function grappleAckErrorText(code: string): string {
  return (
    refusalText(code, CPRED_GRAPPLE_PROBLEM_MESSAGES, GRAPPLE_REFUSALS) ?? combatErrorText(code)
  );
}

const COMBAT_REFUSALS: RefusalTable = {
  ...common('CHARACTER_AWAITING_GM', 'DODGE_BLOCKED', 'BACKUP_CANNOT_DODGE'),
  NOT_A_TARGET: 'To pojemnik, a nie przeciwnik — nie walczy i nie da się go pochwycić.',
  COMBAT_NOT_FOUND: 'Nie ma trwającej walki na tej scenie.',
  TURN_MOVED_ON:
    'Kolejka poszła już dalej — poczekaj, aż opadną kości, i spójrz, czyja teraz tura.',
  // Etap 72c: runda pościgu stoi na Wyścigu.
  RACE_PENDING: 'Runda czeka na Wyścig — rzuć za gracza albo pomiń go; cofnąć się nie ma do czego.',
  COMBATANT_NOT_FOUND: 'Nie znaleziono uczestnika walki — odśwież stronę.',
  INITIATIVE_ALREADY_ROLLED:
    'Inicjatywę rzuca się raz na całą walkę. Przerzut może zarządzić tylko MG.',
  COMBATANT_HAS_NO_FIGURE:
    'Ten uczestnik nie ma figury na mapie — Czarny LOD działa tylko w Sieci.',
  TOKEN_NOT_FOUND: 'Nie znaleziono tokenu — odśwież stronę.',
  TOO_MANY_COMBATANTS: 'Za dużo uczestników walki.',
  FORBIDDEN: 'To nie jest twoja tura.',
  SCENE_NOT_FOUND: 'Scena zniknęła — odśwież stronę.',
  // Budget refusals (stage 14b) — the same wording the GM's card shows.
  NOT_YOUR_TURN: 'To nie jest twoja tura.',
  NO_ACTION_LEFT: 'Nie masz już Akcji w tej turze.',
  NO_MOVE_LEFT: 'Nie masz już Akcji Ruchu w tej turze.',
  ROF_EXCEEDED: 'Ta broń nie zmieści się w rozpoczętej Akcji Ataku (LA).',
  AIM_NEEDS_FULL_ACTION: 'Celowanie zabiera całą Akcję — nie po rozpoczętym ataku.',
  RUN_NEEDS_MOVE: 'Bieg wymaga wcześniejszego wykonania Akcji Ruchu w tej turze.',
  RUN_BLOCKED: 'Kierowca nie biegnie — Ruch daje mu pojazd.',
  HOLD_NEEDS_DECLARATION: 'Wstrzymanie Akcji wymaga opisu wyzwalacza albo wartości w kolejce.',
  HOLD_NEEDS_INITIATIVE: 'Wstrzymując Akcję, podaj wartość inicjatywy, przy której wchodzisz.',
  HOLD_NOT_LOWER: 'Wstrzymanie obniża inicjatywę — podaj wartość niższą niż Twoja.',
  NOTHING_HELD: 'Ten uczestnik nie ma wstrzymanej Akcji.',
  USE_HOLD_EVENT: 'Wstrzymanie Akcji deklaruje się osobnym przyciskiem.',
  // Stage 14c: the metres (or the status) that stopped the drag are on the
  // refusal card; the tracker only needs to say that it was stopped.
  MOVE_REFUSED: 'Ruch odrzucony — szczegóły na karcie odmowy.',
  [GM_OVER_BUDGET]: 'Poza zasadami — zdecyduj na pasku nad mapą.',
  OVERSPEND_EXPIRED: 'To pytanie już wygasło — wykonaj akcję jeszcze raz.',
  // Etap 45: „Ruch graczy: Stop” w górnym pasku MG.
  MOVE_LOCKED: PLAYER_MOVE_STOP_NOTE,
  MOVE_PACE: PLAYER_MOVE_PACE_NOTE,
  COMBAT_PENDING: COMBAT_PENDING_NOTE,
  // Stage 14d: the refusal already carries its own sentence on the card.
  STATUS_BLOCKED: 'Stan tokenu nie pozwala na tę Akcję — szczegóły na karcie odmowy.',
  NO_ABILITY: 'Ta postać nie ma tej Zdolności Specjalnej.',
  BACKUP_LEVEL_TOO_HIGH: 'Można wezwać wyłącznie grupę o poziomie nie wyższym niż Zdolność.',
  BACKUP_NOT_FOUND: 'Nie ma takiego wezwania w toku.',
  UNKNOWN_BACKUP_TIER: 'Nie znam takiej kategorii Wsparcia.',
  // Stage 14e: a Critical Injury took this turn's Action or Move Action away
  // before it began. The wound's own sentence rides on the refusal card.
  ACTION_BLOCKED: 'Rana krytyczna zabiera ci Akcję w tej turze — szczegóły na karcie odmowy.',
  MOVE_BLOCKED: 'Rana krytyczna zabiera ci Akcję Ruchu w tej turze — szczegóły na karcie odmowy.',
  // 17.10: Śmiertelnie Ranny najpierw rzuca Test Przeżywalności (s. 187).
  DEATH_SAVE_PENDING: CPRED_DEATH_SAVE_PENDING_MESSAGE,
};

/** Polish messages for tracker rejections. */
export function combatErrorText(code: string): string {
  return refusalText(code, COMBAT_REFUSALS) ?? `Błąd walki: ${code}`;
}
