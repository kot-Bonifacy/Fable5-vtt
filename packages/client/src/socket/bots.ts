import type {
  BotActionTraceBroadcast,
  BotChatPayload,
  BotCreatePayload,
  BotLesson,
  BotNoticeBroadcast,
  BotPatch,
  BotPlayTurnResult,
  BotSayPayload,
  BotView,
  KnowledgePreviewResult,
  SocketAck,
} from '@vtt/shared';
import { aiAccessSentence } from '../ai-status.js';
import { animalRefusalText } from '../animal-errors.js';
import { useBotStore } from '../stores/botStore.js';
import { aiErrorText } from './ai.js';
import { emitSceneAck, socket } from './connection.js';
import { CHARACTER_AWAITING_GM_TEXT } from './refusal-texts.js';

/** Boty: edytor, wypowiedzi, propozycje i tury. */

/**
 * A bot could not answer. Shown as a local chat note to whoever called it (and
 * the GM) — the transcript itself stays clean, and the rest of the VTT works.
 */
export function botNoticeText(notice: BotNoticeBroadcast): string {
  switch (notice.code) {
    // 503: gateway żyje, ale model jest zajęty albo się ładuje — inna rada niż
    // martwy gateway (#21).
    case 'AI_UNAVAILABLE': {
      // AI właściciela (44d): „zajęte przez inną sesję” to nie „model się ładuje”.
      const access = aiAccessSentence(notice.detail);
      if (access) return `${notice.botName} nie odpowiada — ${access}`;
      return `${notice.botName} nie odpowiada — model jest zajęty albo jeszcze niegotowy; spróbuj za chwilę.`;
    }
    case 'AI_UNREACHABLE':
      return `${notice.botName} nie odpowiada — model jest niedostępny (AI Gateway offline).`;
    case 'BOT_STOPPED':
      return `Przerwano wypowiedź ${notice.botName}.`;
    case 'BOT_TIMEOUT':
      return `${notice.botName} nie odpowiedział w limicie czasu.`;
    case 'BOT_EMPTY_REPLY':
      return `${notice.botName} nie miał nic do powiedzenia.`;
    default:
      return notice.detail
        ? `${notice.botName}: błąd modelu — ${notice.detail}`
        : `${notice.botName}: błąd modelu (${notice.code}).`;
  }
}

/**
 * Ślad decyzji mechanicznej bota (etap 20a) — notatka wyłącznie u MG.
 *
 * Notatka, a nie wiadomość: karta rzutu, która z tej decyzji wyniknie, jest
 * zwyczajna, a gracze nie mają się dowiedzieć, że rzucał nią model. „Dlaczego
 * bot to zrobił" jest pytaniem MG i zostaje po jego stronie ekranu.
 */
export function botActionTraceText(trace: BotActionTraceBroadcast): string {
  const took = `${trace.decisionMs} ms${trace.retried ? ' · poprawka' : ''}`;
  const why = trace.reason ? ` — „${trace.reason}"` : '';
  // Krok tury bojowej (20b) mówi też, KOGO bot widział. To najczęstsza
  // odpowiedź na „dlaczego nie zaatakował", a z samej decyzji nie da się jej
  // odgadnąć — stąd lista figur w śladzie, a nie tylko wybór.
  const where = trace.combat
    ? ` · ${trace.combat.actorName}, krok ${trace.combat.step}` +
      ` · widzi: ${trace.combat.figures.length > 0 ? trace.combat.figures.join(', ') : 'nikogo'}`
    : '';
  const what = trace.combat?.summary ?? trace.optionLabel ?? '?';
  switch (trace.outcome) {
    case 'executed':
      return `🎲 ${trace.botName} wykonał: ${what} · ${took}${where}${why}`;
    case 'proposed':
      return `🎲 ${trace.botName} proponuje: ${what} · ${took}${where}${why}`;
    case 'talk':
      return `🎲 ${trace.botName} uznał to za rozmowę, nie prośbę o test · ${took}${why}`;
    case 'pass':
      // Pas po odmowie (poprawka) niesie powód, którego serwer nie przyjął.
      return trace.refusal
        ? `🎲 ${trace.botName} pasuje po odmowie („${trace.optionLabel ?? '?'}” — ${trace.refusal}) · ${took}${where}${why}`
        : `🎲 ${trace.botName} pasuje · ${took}${where}${why}`;
    default:
      return `🎲 ${trace.botName}: akcja odrzucona — ${trace.refusal ?? 'nieznany powód'} · ${took}${where}`;
  }
}

/** Polish messages for bot-editor failures (stage 10). */
export function botErrorText(code: string, detail?: string): string {
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'BOT_NOT_FOUND':
      return 'Nie znaleziono bota — odśwież stronę.';
    case 'BOT_EMPTY_MESSAGE':
      return 'Wpisz treść wypowiedzi.';
    case 'BOT_MESSAGE_TOO_LONG':
      return 'Wypowiedź jest za długa.';
    case 'BOT_EMPTY_CORRECTION':
      return 'Wpisz treść korekty.';
    case 'BOT_CORRECTION_TOO_LONG':
      return 'Korekta jest za długa.';
    case 'INVALID_NAME':
      return 'Imię bota musi mieć od 1 do 48 znaków.';
    case 'NAME_TAKEN':
      return 'To imię nosi już gracz albo inny bot — przy stole imiona muszą być unikalne.';
    case 'INVALID_DATA':
      return 'Nieprawidłowe dane profilu.';
    case 'FORBIDDEN':
      return 'Boty może edytować tylko MG.';
    default:
      return animalRefusalText(code) ?? aiErrorText(code, detail);
  }
}

/** Podgląd promptu bota z doklejonymi fragmentami (edytor botów, zakładka „Prompt"). */
export const previewBotPrompt = (botId: string, message: string) =>
  emitSceneAck<KnowledgePreviewResult>('knowledge:preview', { botId, message });

export const createBot = (payload: BotCreatePayload) =>
  emitSceneAck<BotView>('bot:create', payload);

export const deleteBot = (botId: string) => emitSceneAck('bot:delete', { botId });

export const duplicateBot = (botId: string) => emitSceneAck<BotView>('bot:duplicate', { botId });

/** Immediate (non-debounced) profile update — activation, archiving, portraits. */
export const updateBot = (botId: string, patch: BotPatch) =>
  emitSceneAck<BotView>('bot:update', { botId, patch });

/** Turns a GM correction into a lesson stored in the profile. */
export const teachBot = (botId: string, correction: string, quote?: string) =>
  emitSceneAck<{ lesson: BotLesson; bot: BotView }>('bot:teach', {
    botId,
    correction,
    ...(quote ? { quote } : {}),
  });

interface BotSaveBuffer {
  patch: BotPatch;
  timer: number;
}

const botSaveBuffers = new Map<string, BotSaveBuffer>();
const BOT_SAVE_DEBOUNCE_MS = 600;

/**
 * Optimistically applies a profile edit and schedules a debounced
 * `bot:update`. A profile edited mid-session takes effect on the bot's very
 * next line — the prompt is compiled from the stored profile every time.
 */
export function queueBotSave(botId: string, patch: BotPatch): void {
  const store = useBotStore.getState();
  store.localPatch(botId, patch);

  // Ta sama umowa co przy karcie postaci — patrz `queueCharacterSave`.
  const open = botSaveBuffers.get(botId);
  if (!open) store.beginSave(botId);

  const buffer = open ?? { patch: {}, timer: 0 };
  const { data, ...rest } = patch;
  Object.assign(buffer.patch, rest);
  if (data) buffer.patch.data = { ...buffer.patch.data, ...data };
  window.clearTimeout(buffer.timer);
  buffer.timer = window.setTimeout(() => flushBotSave(botId), BOT_SAVE_DEBOUNCE_MS);
  botSaveBuffers.set(botId, buffer);
}

/** Sends the buffered profile patch now (editor close, tab switch). */
export function flushBotSave(botId: string): void {
  const buffer = botSaveBuffers.get(botId);
  if (!buffer) return;
  botSaveBuffers.delete(botId);
  window.clearTimeout(buffer.timer);

  // `beginSave` już poszło przy kolejkowaniu — jeden bufor to jeden zapis.
  const store = useBotStore.getState();
  if (!socket) {
    store.endSave(botId, null, false);
    return;
  }
  socket.emit('bot:update', { botId, patch: buffer.patch }, (ack: SocketAck<BotView>) => {
    useBotStore.getState().endSave(botId, ack.ok ? (ack.data ?? null) : null, ack.ok);
  });
}

/**
 * Sends one turn of the editor's test conversation. The answer streams back as
 * `bot:chunk` and is replaced by the final, sanitized `bot:reply`.
 */
export function sendBotChat(payload: BotChatPayload): void {
  const store = useBotStore.getState();
  const message = payload.message.trim();
  if (!message) return;
  store.addUserTurn(payload.botId, message);
  if (!socket) {
    store.startBotTurn(payload.botId, 'local');
    store.failBotTurn(payload.botId, 'Brak połączenia z serwerem.');
    return;
  }
  socket.emit('bot:chat', payload, (ack: SocketAck<{ requestId: string }>) => {
    const bots = useBotStore.getState();
    if (ack.ok && ack.data) bots.startBotTurn(payload.botId, ack.data.requestId);
    else if (!ack.ok) {
      bots.startBotTurn(payload.botId, 'local');
      bots.failBotTurn(payload.botId, botErrorText(ack.error));
    }
  });
}

/** GM's emergency stop for a generating bot (bot editor). */
export function cancelBotChat(): void {
  socket?.emit('bot:cancel');
}

/** GM types a line in an NPC's name — same result as `/jako` on chat. */
export const sayAsBot = (payload: BotSayPayload) =>
  emitSceneAck<{ messageId: number }>('bot:say', payload);

/** GM's emergency stop for bots speaking on session chat. */
export function stopBots(turnId?: string): void {
  socket?.emit('bot:stop', turnId ? { turnId } : {});
}

/**
 * „Zatwierdź" / „Odrzuć" na karcie propozycji bota (etap 20a). Zatwierdzenie
 * zwraca id wiadomości z rzutem — karta po kliknięciu przestaje oferować przyciski.
 */
export const resolveBotProposal = (messageId: number, approve: boolean) =>
  emitSceneAck<{ rollMessageId: number | null }>('bot:proposal', { messageId, approve });

/** „Poproś o akcję" — MG pyta bota wprost, z pominięciem detektora prośby. */
export const askBotToAct = (botId: string, request: string) =>
  emitSceneAck<{ outcome: string }>('bot:act', { botId, request });

/**
 * „Graj turę" (etap 20b) — MG oddaje turę figury botowi, który ją prowadzi.
 *
 * Zawsze na klik, także w trybie automat (decyzja MG): tempo walki należy do
 * stołu, a nie do wskaźnika tury.
 */
export const playBotTurn = (tokenId: string) =>
  emitSceneAck<BotPlayTurnResult>('bot:play-turn', { tokenId });

/**
 * Zdanie dla MG, gdy „Graj turę" wróciło odmową gniazda (#35, 29.09) — kod
 * w nawiasie („(AI_UNAVAILABLE)") nie mówił, co zrobić. Tura i tak toczy się
 * dalej ręką MG, więc każde zdanie o modelu kończy się tą radą.
 */
export function botTurnErrorText(code: string): string {
  switch (code) {
    case 'AI_UNAVAILABLE': {
      const access = aiAccessSentence();
      if (access)
        return `${access.charAt(0).toLowerCase()}${access.slice(1, -1)} — zagraj tę turę ręką.`;
      return 'model jest niedostępny (AI Gateway nie odpowiada albo model się ładuje) — zagraj tę turę ręką.';
    }
    case 'AI_UNREACHABLE':
      return 'brak połączenia z AI Gateway — zagraj tę turę ręką.';
    case 'TOKEN_NOT_FOUND':
      return 'tej figury już nie ma na scenie.';
    default:
      return 'tura się nie odbyła — coś poszło nie tak po stronie serwera; zagraj ją ręką.';
  }
}
