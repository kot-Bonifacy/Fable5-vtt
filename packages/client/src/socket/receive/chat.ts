import type { ChatMessageBroadcast, ChatRecolorPush, PresenceBroadcast } from '@vtt/shared';
import { receiveCreatureVoice } from '../../creature-voice.js';
import { playRollAnimation, toAnimationNotation } from '../../dice3d.js';
import { chatNotification, notifyGame } from '../../game-notifications.js';
import { releaseMapFx } from '../../map-fx.js';
import { rollPresentation } from '../../roll-presentation.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useChatStore } from '../../stores/chatStore.js';
import { shouldTypeOut, typeOutMessage } from '../../typewriter.js';
import { socket } from '../connection.js';
import type { Wire } from './wire.js';
import { chat, watchGmAttention } from './wire.js';

/** Extra time after the dice settle before the chat card spoils the total. */
const CARD_REVEAL_DELAY_MS = 2500;
/**
 * #48 (T7b, 02.10): a live roll that waited behind the dice longer than this
 * shows as a card at once, without its animation. Rolls play one at a time
 * (~6 s each) and the whole socket waits behind them, so a busy table fell
 * minutes behind the server; this keeps it a few seconds behind at most.
 */
const CATCH_UP_LAG_MS = 3000;

/** Kanał czatu — jedyne miejsce, które zatrzymuje kolejkę prezentacji na czas kości. */
export function registerChatEvents({ onPresented }: Wire): void {
  onPresented(
    'chat:message',
    (broadcast: ChatMessageBroadcast) => {
      const fresh =
        chat().synced &&
        !chat().items.some(
          (item) => item.type === 'message' && item.message.id === broadcast.message.id,
        ) &&
        !chat().held.some((message) => message.id === broadcast.message.id);
      // Losowanie z tabeli (34) tumbla **pierwszą** kością łańcucha: patrzy się
      // na nią tak samo, jak na każdy inny rzut, a podrzuty zostają liczbami na
      // karcie — dwie animacje z jednego kliknięcia nikomu nic nie mówią.
      const roll = broadcast.message.roll ?? broadcast.message.rolltable?.steps[0]?.roll;
      // Live rolls (never history/resync) replay the server's results in 3D;
      // their chat card is held back so the table reads the dice first. A roll
      // that already waited too long behind other dice catches up instead (#48).
      const hold =
        fresh &&
        roll !== undefined &&
        toAnimationNotation(roll) !== null &&
        rollPresentation.lagMs() <= CATCH_UP_LAG_MS;
      if (watchGmAttention(() => chat().applyMessage(broadcast, hold))) {
        socket?.emit('state:request');
        return;
      }
      const listener = useAuthStore.getState().user;
      const notification = fresh && listener ? chatNotification(broadcast.message, listener) : null;
      if (notification) notifyGame(notification);
      // Etap 83c2: świeże szczeknięcie wisi chwilę dymkiem nad figurą psa.
      if (fresh) receiveCreatureVoice(broadcast.message);
      // Świeża wypowiedź NPC-a dopisuje się słowo po słowie — linia jest już
      // w kanale, odsłania się tylko stopniowo (efekt czysto kliencki).
      if (shouldTypeOut(broadcast.message)) {
        typeOutMessage(broadcast.message);
        return;
      }
      if (hold && roll) {
        const reveal = () => {
          useChatStore.getState().revealMessage(broadcast.message.id);
          // …and with the card, whatever the map was holding behind it (27i).
          releaseMapFx(broadcast.message.id);
        };
        const presentation = playRollAnimation(roll).then(async (played) => {
          // The pause is for reading the dice — cut short when the next roll is
          // already waiting for the table (#48).
          if (played)
            await Promise.race([
              new Promise((resolve) => window.setTimeout(resolve, CARD_REVEAL_DELAY_MS)),
              rollPresentation.untilRollWaiting(),
            ]);
        });
        rollPresentation.hold(presentation, reveal);
        return;
      }
      // No dice to wait for — an ordinary message, or a table with the animation
      // switched off. The card is already on screen, so the map may fire at once.
      releaseMapFx(broadcast.message.id);
    },
    (broadcast) => {
      const roll = broadcast.message.roll ?? broadcast.message.rolltable?.steps[0]?.roll;
      return roll !== undefined && toAnimationNotation(roll) !== null;
    },
  );
  // A message that changed after the fact (stage 15: the GM took an applied
  // damage entry back) — replaced in place, never appended again.
  // A dodge (or a smart round's second go) rides one along as `dice` (17.10):
  // the table watches it fall first, and only then the card changes its verdict.
  onPresented(
    'chat:update',
    (broadcast: ChatMessageBroadcast) => {
      const apply = () => {
        if (chat().updateMessage(broadcast)) socket?.emit('state:request');
      };
      const dice = broadcast.dice;
      if (
        !dice ||
        !chat().synced ||
        toAnimationNotation(dice) === null ||
        rollPresentation.lagMs() > CATCH_UP_LAG_MS
      ) {
        apply();
        return;
      }
      const presentation = playRollAnimation(dice).then(async (played) => {
        if (played)
          await Promise.race([
            new Promise((resolve) => window.setTimeout(resolve, CARD_REVEAL_DELAY_MS)),
            rollPresentation.untilRollWaiting(),
          ]);
      });
      rollPresentation.hold(presentation, apply);
    },
    (broadcast) => broadcast.dice !== undefined && toAnimationNotation(broadcast.dice) !== null,
  );
  // Etap 60c: MG zmienił kolor gracza — pokazane karty przemalowują się w miejscu.
  onPresented('chat:recolor', (push: ChatRecolorPush) => chat().recolorAuthor(push));
  // MG wyczyścił czat (24.10) — kanał pustoszeje u wszystkich naraz.
  onPresented('chat:clear', () => chat().clearFeed());
  onPresented('presence:update', (broadcast: PresenceBroadcast) => {
    if (chat().applyPresence(broadcast)) socket?.emit('state:request');
  });
}
