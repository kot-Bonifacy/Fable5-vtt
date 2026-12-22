import type { Socket } from 'socket.io-client';
import { ROLE_GM } from '@vtt/shared';
import { notifyGame } from '../../game-notifications.js';
import { newGmAttention } from '../../gm-attention.js';
import { rollPresentation } from '../../roll-presentation.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useChatStore } from '../../stores/chatStore.js';
import { gmAttentionNow, useGmAttentionStore } from '../../stores/gmAttentionStore.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import type { TokenViewerCtx } from '../../stores/tokenStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';
import { socket } from '../connection.js';

/** Gniazdo i trzy drogi, którymi zdarzenie dochodzi do widoku (etap 92d). */
export interface Wire {
  /** Od razu — tylko to, co nie zdradza wyniku rzutu. */
  live: Socket;
  /** Domyślna droga: w kolejce za kośćmi. `isRoll` znakuje rzut, na który ktoś czeka (#48). */
  onPresented: <T>(
    event: string,
    listener: (payload: T) => void,
    isRoll?: (payload: T) => boolean,
  ) => void;
  /**
   * Za kośćmi, ze zdarzeniem policzonym w numeracji stołu: po luce klient prosi
   * o pełny stan, a `apply` nie biegnie. Kopia celowana (podgląd MG) idzie bez
   * `seq` i niczego nie liczy.
   */
  onSequenced: <T extends { seq?: number }>(event: string, apply: (payload: T) => void) => void;
  /** Ustawienie MG: od razu i drugi raz na swoim miejscu w kolejce. */
  onDial: <T extends { seq?: number }>(event: string, apply: (payload: T) => void) => void;
}

/**
 * #49: the first `state:sync` of a connection is taken whole (a restored
 * snapshot may hold older sheets); a later resync keeps newer revisions.
 */
export interface Link {
  synced: boolean;
}

export const chat = () => useChatStore.getState();
export const scenes = () => useSceneStore.getState();
export const tokens = () => useTokenStore.getState();
export const viewer = (): TokenViewerCtx => {
  const user = useAuthStore.getState().user;
  return { myUserId: user?.id ?? null, isGm: user?.role === ROLE_GM };
};

/**
 * Token events for other scenes can reach us (campaign-wide broadcasts
 * while the GM previews another scene) — filter by the viewed scene.
 */
export const viewingScene = (sceneId: string) => useSceneStore.getState().scene?.id === sceneId;

/**
 * „Czeka na MG” (25.09): a live push that opens a new matter for the GM
 * pops a card and rings. Only pushes are wrapped — the answers that load
 * state after a sync or F5 are history, not news, and must stay silent.
 */
export const watchGmAttention = <T>(apply: () => T): T => {
  const before = gmAttentionNow();
  const result = apply();
  const fresh = useChatStore.getState().synced ? newGmAttention(before, gmAttentionNow()) : [];
  if (fresh.length > 0) {
    useGmAttentionStore.getState().announce(fresh);
    notifyGame('request');
  }
  return result;
};

/** Liczy `seq` zdarzenia; po luce prosi serwer o pełny stan i oddaje `true`. */
function lostSequence(seq: number | undefined): boolean {
  if (seq === undefined || !chat().applySeq(seq)) return false;
  socket?.emit('state:request');
  return true;
}

export function openWire(live: Socket): Wire {
  // Keep every state broadcast in wire order, including resync and chat updates.
  // A roll pauses presentation, never the network or the authoritative server.
  const onPresented = <T>(
    event: string,
    listener: (payload: T) => void,
    isRoll: (payload: T) => boolean = () => false,
  ) =>
    live.on(event, (payload: T) =>
      rollPresentation.deliver(() => listener(payload), undefined, isRoll(payload)),
    );
  const onSequenced = <T extends { seq?: number }>(event: string, apply: (payload: T) => void) =>
    onPresented(event, (payload: T) => {
      if (!lostSequence(payload.seq)) apply(payload);
    });
  /**
   * A campaign dial the GM turned (16.12): it gives no roll away, so it does
   * not wait for the dice — a crit holds the queue for up to 11 s, and the
   * player went on reading the old shop tier. It still goes through the queue
   * a second time: its `seq` has its place in line, and a `state:sync` already
   * waiting there carries the old value and must not have the last word.
   */
  const onDial = <T extends { seq?: number }>(event: string, apply: (payload: T) => void) =>
    live.on(event, (payload: T) => {
      if (rollPresentation.waiting) apply(payload);
      rollPresentation.deliver(() => {
        if (!lostSequence(payload.seq)) apply(payload);
      });
    });
  return { live, onPresented, onSequenced, onDial };
}
