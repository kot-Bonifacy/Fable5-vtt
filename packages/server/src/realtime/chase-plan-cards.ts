import { parseChasePlan, type ChasePlanEntry, type ChasePlanLogEntry } from '@vtt/shared';
import type { Scene } from '../generated/prisma/client.js';
import { deliverChatMessageTo, INCLUDE_CHAT_NAMES, toChatMessageView } from './chat-io.js';
import type { RealtimeDeps } from './registry.js';

/**
 * Karty „Zaplanuj pościg” (etap 92p): odczyt planu sceny, wysyłka do MG
 * i odwołanie, gdy walka rusza albo się kończy. Sam plan prowadzi `chase-plan.ts`.
 */

export function readScenePlan(scene: Pick<Scene, 'chasePlan'>): ChasePlanEntry[] {
  return parseChasePlan(scene.chasePlan);
}

export async function deliverToGms(
  deps: RealtimeDeps,
  campaignId: string,
  stored: Parameters<typeof toChatMessageView>[0],
  event: 'chat:message' | 'chat:update',
): Promise<void> {
  await deliverChatMessageTo(deps, campaignId, toChatMessageView(stored), [], true, event);
}

export async function updateCard(
  deps: RealtimeDeps,
  campaignId: string,
  messageId: number,
  entry: ChasePlanLogEntry,
): Promise<void> {
  const stored = await deps.ctx.prisma.chatMessage.update({
    where: { id: messageId },
    data: { payload: JSON.stringify(entry) },
    include: INCLUDE_CHAT_NAMES,
  });
  await deliverToGms(deps, campaignId, stored, 'chat:update');
}

/**
 * Walka się skończyła albo zaczęła od nowa: otwarte karty planu gasną jako
 * przerwane. Stan planu zeruje potem `resetChaseCombat`.
 */
export async function cancelChasePlanCards(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string,
): Promise<void> {
  const prisma = deps.ctx.prisma;
  const scene = await prisma.scene.findUnique({ where: { id: sceneId } });
  if (!scene || scene.kind !== 'chase') return;
  for (const entry of readScenePlan(scene)) {
    if (entry.status !== 'asked' || entry.messageId === null) continue;
    const stored = await prisma.chatMessage.findUnique({ where: { id: entry.messageId } });
    if (!stored || stored.kind !== 'chaseplan' || !stored.payload) continue;
    const card = JSON.parse(stored.payload) as ChasePlanLogEntry;
    if (card.status !== 'waiting') continue;
    await updateCard(deps, campaignId, stored.id, { ...card, status: 'cancelled' });
  }
}
