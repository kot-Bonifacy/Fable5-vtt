import {
  CPRED_ACTION_NET,
  type ChatMessageView,
  type CombatActionLogEntry,
  type SessionUser,
} from '@vtt/shared';
import { chatFigure, type ChatFigureRef } from './chat-figure.js';
import {
  broadcastChatMessage,
  deliverChatMessageTo,
  INCLUDE_CHAT_NAMES,
  toChatMessageView,
} from './chat-io.js';
import type { RealtimeDeps } from './registry.js';

/**
 * Wiersze systemów obrony na czacie (etap 92p): jawny i tylko dla MG.
 */

export async function logZoneLine(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  actorName: string,
  actionName: string,
  note?: string,
): Promise<ChatMessageView> {
  const entry: CombatActionLogEntry = {
    combatantId: '',
    actorName,
    actionId: CPRED_ACTION_NET,
    actionName,
    ...(note ? { note } : {}),
  };
  const stored = await deps.ctx.prisma.chatMessage.create({
    data: {
      campaignId,
      authorId: user.id,
      kind: 'action',
      text: actionName,
      payload: JSON.stringify(entry),
    },
    include: INCLUDE_CHAT_NAMES,
  });
  const view = toChatMessageView(stored);
  broadcastChatMessage(deps, campaignId, view);
  return view;
}

/** `logZoneLine`, ale tylko dla MG (`gmaction`) — rzut ukryty z 58a, figura z 58d. */
export async function logGmZoneLine(
  deps: RealtimeDeps,
  campaignId: string,
  hand: SessionUser,
  actorName: string,
  figure: ChatFigureRef,
  actionName: string,
  note: string,
): Promise<void> {
  const entry: CombatActionLogEntry = {
    combatantId: '',
    actorName,
    actionId: CPRED_ACTION_NET,
    actionName,
    note,
  };
  const stored = await deps.ctx.prisma.chatMessage.create({
    data: {
      campaignId,
      authorId: hand.id,
      kind: 'gmaction',
      text: actionName,
      payload: JSON.stringify(entry),
      figure: await chatFigure(deps, figure),
    },
    include: INCLUDE_CHAT_NAMES,
  });
  await deliverChatMessageTo(deps, campaignId, toChatMessageView(stored), [], true);
}
