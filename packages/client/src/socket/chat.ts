import type {
  ChatClearRequest,
  ChatClearedPush,
  ChatHistoryPage,
  ChatSendPayload,
  RollGesture,
  RollParseError,
  SocketAck,
} from '@vtt/shared';
import {
  CHAT_COMMANDS_HELP,
  MAX_DICE_PER_TERM,
  MAX_DIE_SIDES,
  MAX_ROLL_TERMS,
  parseChatInput,
} from '@vtt/shared';
import { animalRefusalText } from '../animal-errors.js';
import { rollPresentation } from '../roll-presentation.js';
import { oldestMessageId, useChatStore } from '../stores/chatStore.js';
import { RATE_LIMITED_TEXT, emitSceneAck, socket } from './connection.js';
import { CHARACTER_AWAITING_GM_TEXT } from './refusal-texts.js';
import { randomTableErrorText } from './tables.js';

/** Czat: wpisywanie, komendy, historia i ich odmowy. */

export function chatErrorText(code: string): string {
  const animal = animalRefusalText(code);
  if (animal) return animal;
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'RATE_LIMITED':
      return RATE_LIMITED_TEXT;
    case 'UNKNOWN_COMMAND':
      return `Nieznana komenda. ${CHAT_COMMANDS_HELP}`;
    case 'WHISPER_MISSING_TARGET':
      return 'Podaj adresata szeptu: /w <imię> <treść>';
    case 'WHISPER_MISSING_TEXT':
      return 'Podaj treść szeptu: /w <imię> <treść>';
    case 'TARGET_NOT_FOUND':
      return 'Nie znaleziono odbiorcy o tym imieniu.';
    case 'TARGET_IS_SELF':
      return 'Nie możesz szeptać do samego siebie.';
    case 'SESSION_NOT_RUNNING':
      return 'Między sesjami czat służy do rozmowy — rzuty i tabele wrócą przy stole.';
    case 'MESSAGE_TOO_LONG':
      return 'Wiadomość jest za długa (limit 2000 znaków).';
    case 'ROLL_MISSING_NOTATION':
      return 'Podaj formułę rzutu: /r 1d10+5';
    case 'ROLL_BAD_NOTATION':
      return 'Nieprawidłowa formuła rzutu (przykłady: 1d10+5, 2d6+3).';
    case 'AS_BOT_MISSING_TARGET':
      return 'Podaj imię bota albo NPC-a ze sceny: /jako <imię> <treść>';
    case 'AS_BOT_MISSING_TEXT':
      return 'Podaj treść wypowiedzi: /jako <imię> <treść>';
    case 'BOT_NOT_FOUND':
      return 'Nie ma bota ani NPC-a na tej scenie o tym imieniu.';
    case 'FORBIDDEN':
      return 'Tylko MG może mówić w imieniu NPC-a.';
    case 'NO_CAMPAIGN':
      return 'Brak aktywnej kampanii — czat jest niedostępny.';
    default:
      return `Błąd czatu: ${code}`;
  }
}

/** Local hints for roll-notation mistakes — matches the server's validation. */
export function rollErrorText(reason: 'MISSING_NOTATION' | RollParseError): string {
  switch (reason) {
    case 'MISSING_NOTATION':
    case 'EMPTY':
      return 'Podaj formułę rzutu: /r 1d10+5';
    case 'TOO_MANY_TERMS':
      return `Za dużo członów w formule (maksymalnie ${MAX_ROLL_TERMS}).`;
    case 'TOO_MANY_DICE':
      return `Za dużo kości w jednym członie (maksymalnie ${MAX_DICE_PER_TERM}).`;
    case 'BAD_SIDES':
      return `Nieprawidłowa liczba ścianek kości (od 2 do ${MAX_DIE_SIDES}).`;
    case 'SYNTAX':
      return 'Nieprawidłowa formuła rzutu (przykłady: 1d10+5, 2d6+3).';
  }
}

/**
 * Sends raw chat input. Obvious mistakes (unknown command, incomplete
 * whisper) are caught locally for an instant hint; the server re-parses and
 * stays authoritative for everything else. `gesture` accompanies rolls
 * thrown with the dice cup.
 */
export function sendChatInput(text: string, gesture?: RollGesture): void {
  const store = useChatStore.getState();
  const parsed = parseChatInput(text);
  if (parsed.kind === 'empty') return;
  if (parsed.kind === 'unknown-command') {
    store.addNote(`Nieznana komenda /${parsed.command}. ${CHAT_COMMANDS_HELP}`);
    return;
  }
  if (parsed.kind === 'invalid-whisper') {
    store.addNote(
      chatErrorText(
        parsed.reason === 'MISSING_TARGET' ? 'WHISPER_MISSING_TARGET' : 'WHISPER_MISSING_TEXT',
      ),
    );
    return;
  }
  if (parsed.kind === 'invalid-as-bot') {
    store.addNote(
      chatErrorText(
        parsed.reason === 'MISSING_TARGET' ? 'AS_BOT_MISSING_TARGET' : 'AS_BOT_MISSING_TEXT',
      ),
    );
    return;
  }
  if (parsed.kind === 'invalid-roll') {
    store.addNote(rollErrorText(parsed.reason));
    return;
  }
  const payload: ChatSendPayload = parsed.kind === 'roll' && gesture ? { text, gesture } : { text };
  // #73 — `/tab` jedzie przez `chat:send`, ale jego odmowy (FORBIDDEN, brak
  // tabeli) mówią o tabelach, nie o `/jako`.
  const tableCommand = parsed.kind === 'rolltable' || parsed.kind === 'invalid-rolltable';
  const errorText = (code: string): string =>
    tableCommand && (code === 'FORBIDDEN' || code.startsWith('TABLE_'))
      ? randomTableErrorText(code)
      : chatErrorText(code);
  socket?.emit('chat:send', payload, (ack: SocketAck) => {
    if (!ack.ok) useChatStore.getState().addNote(errorText(ack.error));
  });
}

/** „Wyczyść czat” MG (24.10): usuwa wszystkie wiersze czatu kampanii. */
export const clearChat = () =>
  emitSceneAck<ChatClearedPush>('chat:clear', { confirm: true } satisfies ChatClearRequest);

/** Requests the previous page of chat history (infinite scroll upwards). */
export function loadOlderHistory(): void {
  const store = useChatStore.getState();
  if (!socket || store.loadingHistory || !store.hasMoreHistory) return;
  const beforeId = oldestMessageId(store.items);
  if (beforeId === null) return;

  store.setLoadingHistory(true);
  socket.emit('chat:history', { beforeId }, (ack: SocketAck<ChatHistoryPage>) => {
    rollPresentation.deliver(() => {
      const chat = useChatStore.getState();
      if (ack.ok && ack.data) {
        chat.prependHistory(ack.data);
      } else {
        chat.setLoadingHistory(false);
      }
    });
  });
}
