import type {
  CombatUpdateBroadcast,
  TokenDeleteBroadcast,
  TokenMoveBroadcast,
  TokenPaceBroadcast,
  TokenUpsertBroadcast,
} from '@vtt/shared';
import { notifyGame, startsOwnTurn, turnPassed } from '../../game-notifications.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useCombatStore } from '../../stores/combatStore.js';
import { useNoticeStore } from '../../stores/noticeStore.js';
import { usePaceStore } from '../../stores/paceStore.js';
import { useTargetStore } from '../../stores/targetStore.js';
import { noteMoveFrame } from '../../stores/tokenStore.js';
import { socket } from '../connection.js';
import type { Wire } from './wire.js';
import { chat, tokens, viewer, viewingScene } from './wire.js';

/** Figury na oglądanej scenie i kolejka tury. */
export function registerTokenEvents({ onPresented }: Wire): void {
  onPresented('token:upsert', (broadcast: TokenUpsertBroadcast) => {
    if (chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.token.sceneId)) {
      tokens().upsert(broadcast.token, viewer(), broadcast.moved === true);
    }
  });
  onPresented('token:delete', (broadcast: TokenDeleteBroadcast) => {
    if (chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.sceneId)) {
      tokens().remove(broadcast.tokenId);
      useTargetStore.getState().forget(broadcast.tokenId);
    }
  });
  // The tracker arrives as a whole: the public view campaign-wide (with a
  // seq), the GM's full view targeted right after it (no seq, like whispers).
  onPresented('combat:update', (broadcast: CombatUpdateBroadcast) => {
    if (broadcast.seq !== undefined && chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.sceneId)) {
      const user = useAuthStore.getState().user;
      if (
        chat().synced &&
        user &&
        startsOwnTurn(useCombatStore.getState().combat, broadcast.combat, user.id)
      )
        notifyGame('turn');
      // „Cel za szybą” / „Cel za osłoną” bez odpowiedzi nie przechodzi na
      // następną turę (16.12) — wybór załadowałby atak z cudzej tury.
      if (turnPassed(useCombatStore.getState().combat, broadcast.combat)) {
        useNoticeStore.getState().settleTopic('attack');
      }
      useCombatStore.getState().setCombat(broadcast.combat);
    }
  });

  onPresented('token:move', (broadcast: TokenMoveBroadcast) => {
    // Intermediate frames carry no seq on purpose — never gap-check them.
    if (broadcast.seq !== undefined && chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.sceneId)) {
      noteMoveFrame(broadcast.tokenId, broadcast.final);
      tokens().applyMove(broadcast.tokenId, broadcast.x, broadcast.y, broadcast.facing);
    }
  });

  // Pula Eksploracji (etap 45) — prywatna, bez seq: stan chwili, nie historia.
  onPresented('token:pace', (broadcast: TokenPaceBroadcast) =>
    usePaceStore.getState().receive(broadcast),
  );
}
