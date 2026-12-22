import type { CpredAttackMeta, RollGesture, RollResult, SessionUser } from '@vtt/shared';
import {
  INCLUDE_CHAT_NAMES,
  broadcastRedactedChatMessage,
  inPlaceDice,
  toChatMessageView,
} from '../chat-io.js';
import { RealtimeError, type RealtimeDeps } from '../registry.js';

/**
 * Karta ataku już zapisana na czacie (etap 92j) — odczyt i przepisanie w miejscu.
 * Tą drogą idzie Unik, Odskok, „Bez uniku” i poprawka naboju.
 */

/** Rzut z karty, o którą pyta klient; wiersz spoza kampanii nie istnieje. */
export async function requireRollCard(
  deps: RealtimeDeps,
  campaignId: string,
  messageId: unknown,
): Promise<{ messageId: number; roll: RollResult; meta: CpredAttackMeta | undefined }> {
  if (typeof messageId !== 'number' || !Number.isInteger(messageId)) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const message = await deps.ctx.prisma.chatMessage.findUnique({ where: { id: messageId } });
  if (!message || message.campaignId !== campaignId || !message.payload) {
    throw new RealtimeError('MESSAGE_NOT_FOUND');
  }
  const roll = JSON.parse(message.payload) as RollResult;
  return { messageId, roll, meta: roll.attack?.system as CpredAttackMeta | undefined };
}

/** Kości, które toczą się przy przepisaniu karty — bez własnego wiersza czatu. */
export interface CardDice {
  roll: RollResult;
  label: string;
  actor: string;
  user: SessionUser;
  gesture: RollGesture | undefined;
}

export async function rewriteRollCard(
  deps: RealtimeDeps,
  campaignId: string,
  messageId: number,
  roll: RollResult,
  dice?: CardDice,
): Promise<void> {
  const saved = await deps.ctx.prisma.chatMessage.update({
    where: { id: messageId },
    data: { payload: JSON.stringify(roll) },
    include: INCLUDE_CHAT_NAMES,
  });
  await broadcastRedactedChatMessage(
    deps,
    campaignId,
    toChatMessageView(saved),
    'chat:update',
    dice && inPlaceDice(dice.roll, dice.label, dice.actor, dice.user, dice.gesture),
  );
}
