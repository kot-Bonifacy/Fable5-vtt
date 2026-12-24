import type { RollResult, SessionUser } from '@vtt/shared';
import { chatFigure, type ChatFigureRef } from './chat-figure.js';
import { deliverRollMessage, INCLUDE_CHAT_NAMES, toChatMessageView } from './chat-io.js';
import type { RealtimeDeps } from './registry.js';

/**
 * Karta rzutu, który wykonał serwer (etap 92p): taran, kolce, trzymanie koła.
 */

/**
 * Karta rzutu serwera do stołu z kośćmi 3D — Test zwykłej jazdy, Manewr, Unik
 * pieszego przed taranowaniem i kości obrażeń wypadku.
 */
export async function postServerRoll(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  sceneId: string,
  roll: RollResult,
  /** Kto rzucał; kości wypadku nie mają figury. */
  figure: ChatFigureRef = {},
): Promise<number> {
  const stored = await deps.ctx.prisma.chatMessage.create({
    data: {
      campaignId,
      authorId: user.id,
      kind: 'roll',
      text: roll.title ?? '',
      payload: JSON.stringify(roll),
      figure: await chatFigure(deps, figure),
      sceneId,
    },
    include: INCLUDE_CHAT_NAMES,
  });
  await deliverRollMessage(deps, campaignId, user.id, toChatMessageView(stored));
  return stored.id;
}
