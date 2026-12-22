import { io, type Socket } from 'socket.io-client';
import type { SocketAck } from '@vtt/shared';
import { cancelDiceAnimations } from '../dice3d.js';
import { notifyInfo } from '../notices.js';
import { rollPresentation } from '../roll-presentation.js';
import { useChatStore } from '../stores/chatStore.js';
import { useConnectionStore } from '../stores/connectionStore.js';
import { useOwnerAiStore } from '../stores/ownerAiStore.js';

/**
 * Samo gniazdo i wysyłka z potwierdzeniem (etap 92b) — najniższy moduł klienta
 * gniazda. Magazyn, który coś wysyła albo rozłącza, sięga tutaj (albo do pliku
 * obszaru w tym katalogu), a nie do `socket.ts`: ten zna wszystkie magazyny,
 * więc każdy taki import zamykałby cykl.
 */

/** Żywe powiązanie: po rozłączeniu `undefined` także u tych, którzy je zaimportowali. */
export let socket: Socket | undefined;
/** User the live socket authenticated as — a different one forces a reconnect. */
export let connectedUserId: string | null = null;

/** Nowe gniazdo tego użytkownika — woła wyłącznie `connectSocket`. */
export function openSocket(userId: string): Socket {
  connectedUserId = userId;
  const live = io();
  socket = live;
  return live;
}

export function disconnectSocket(): void {
  rollPresentation.clear();
  cancelDiceAnimations();
  useOwnerAiStore.getState().reset();
  socket?.disconnect();
  socket = undefined;
  connectedUserId = null;
  useConnectionStore.getState().setDisconnected();
  useChatStore.getState().setDesynced();
}

export function emitSceneAck<T = undefined>(
  event: string,
  payload: unknown,
): Promise<SocketAck<T>> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve({ ok: false, error: 'NOT_CONNECTED' });
      return;
    }
    socket.emit(event, payload, (ack: SocketAck<T>) => {
      if (!ack.ok && ack.error === 'RATE_LIMITED') noteRateLimited();
      rollPresentation.deliver(
        () => resolve(ack),
        () => resolve({ ok: false, error: 'NOT_CONNECTED' }),
      );
    });
  });
}

export const RATE_LIMITED_TEXT = 'Za szybko — odczekaj chwilę i spróbuj ponownie.';
let rateLimitedNotedAt = 0;

/**
 * Limit tempa serwera (#13, 01.10): zwykły klient go nie dotyka (20 zdarzeń na
 * sekundę z zapasem 60), więc odmowa to seria kliknięć albo skrypt. Jedna
 * notka na kilka sekund zamiast tylu, ile było odmów — każda formatka i tak
 * pokaże swój błąd obok siebie.
 */
export function noteRateLimited(): void {
  const now = Date.now();
  if (now - rateLimitedNotedAt < 5_000) return;
  rateLimitedNotedAt = now;
  notifyInfo(RATE_LIMITED_TEXT, { title: 'Za szybko' });
}

/**
 * Zapis i usunięcie tabeli potwierdzają się od razu (#72, decyzja MG z 10.10):
 * do 10.10 szły przez `emitSceneAck`, więc formularz MG stał otwarty, dopóki
 * kości wcześniejszego jawnego losowania się nie dokręciły, i drugi klik
 * „Dodaj tabelę” trafiał w próżnię. Samo losowanie zostaje w kolejce kości.
 */
export function emitTableAck<T = undefined>(
  event: string,
  payload: unknown,
): Promise<SocketAck<T>> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve({ ok: false, error: 'NOT_CONNECTED' });
      return;
    }
    socket.emit(event, payload, (ack: SocketAck<T>) => {
      if (!ack.ok && ack.error === 'RATE_LIMITED') noteRateLimited();
      resolve(ack);
    });
  });
}

/** Wysyłka z odpowiedzią od razu, bez kolejki kości — ustawienia MG i kompendium. */
export function emitDirect<T>(event: string, payload: unknown): Promise<SocketAck<T>> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve({ ok: false, error: 'OFFLINE' });
      return;
    }
    socket.emit(event, payload, (ack: SocketAck<T>) => resolve(ack));
  });
}

/**
 * Pobranie listy albo stanu do magazynu — woła je zakładka przy otwarciu.
 * Oddaje pobrane dane; `null` przy odmowie i bez gniazda.
 */
export function fetchInto<T>(event: string, store: (data: T) => void): Promise<T | null> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve(null);
      return;
    }
    socket.emit(event, (ack: SocketAck<T>) => {
      if (ack.ok && ack.data) store(ack.data);
      resolve(ack.ok ? (ack.data ?? null) : null);
    });
  });
}

/** Portfel, awanse i pojazdy: odpowiedź czeka za kośćmi, brak gniazda to `OFFLINE`. */
export function emitEconomy<T>(event: string, payload: unknown): Promise<SocketAck<T>> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve({ ok: false, error: 'OFFLINE' });
      return;
    }
    socket.emit(event, payload, (ack: SocketAck<T>) =>
      rollPresentation.deliver(
        () => resolve(ack),
        () => resolve({ ok: false, error: 'NOT_CONNECTED' }),
      ),
    );
  });
}
