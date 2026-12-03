import type {
  CyberwareRespondPayload,
  SurgeryRequestEntry,
  SurgeryResolutionKind,
} from '@vtt/shared';
import { ROLE_GM, isSurgeryOpen, mayPatientAnswer, maySurgeonAnswer } from '@vtt/shared';
import { INCLUDE_CHAT_NAMES, deliverChatMessageTo, toChatMessageView } from './chat-io.js';
import { operateRequest } from './chrome-clinic.js';
import { requireCampaignId } from './combat.js';
import { refuseInCombat } from './combat-lock.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';

/**
 * Karta zamówienia u Medyka gracza (etap 77, decyzja MG z 03.12.2026; do 03.12
 * prośba o operację z negocjacją ceny, #41) — zasady w `shared/src/surgery.ts`.
 *
 * Zamówienie składa pacjent w oknie „🦾 Cyborgizacje…” przy figurze Medyka
 * (`chrome:operate`, `chrome-clinic.ts`); tu zapada tylko decyzja: Medyk
 * „Operuję” albo „Odmawiam”, pacjent „Wycofaj”, MG — każde. Stan żyje na
 * karcie czatu, tak samo jak propozycja przekazania z 38b. Karta sprzed etapu
 * 77 (bez pozycji oferty) nie da się już zoperować, tylko zamknąć.
 */

/** Karta w trakcie wykonania — drugie „Operuję" nie zoperuje dwa razy (wzór #20). */
const inFlight = new Set<number>();

async function emitSurgeryUpdate(
  deps: RealtimeDeps,
  campaignId: string,
  messageId: number,
  entry: SurgeryRequestEntry,
  audience: (string | null)[],
): Promise<void> {
  const stored = await deps.ctx.prisma.chatMessage.update({
    where: { id: messageId },
    data: { payload: JSON.stringify(entry) },
    include: INCLUDE_CHAT_NAMES,
  });
  await deliverChatMessageTo(
    deps,
    campaignId,
    toChatMessageView(stored),
    audience,
    true,
    'chat:update',
  );
}

export const cyberwareRespondEvent = defineEvent<CyberwareRespondPayload, { pending: boolean }>({
  name: 'cyberware:respond',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const messageId = payload?.messageId;
    if (typeof messageId !== 'number' || !Number.isInteger(messageId)) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const action = payload?.action;
    if (action !== 'operate' && action !== 'decline' && action !== 'cancel') {
      throw new RealtimeError('BAD_REQUEST');
    }
    if (inFlight.has(messageId)) throw new RealtimeError('SURGERY_CLOSED');
    // Odmowa i wycofanie przechodzą — w walce nie operuje się tylko.
    if (action === 'operate') await refuseInCombat(deps.ctx.prisma, campaignId, user);
    inFlight.add(messageId);
    try {
      const stored = await deps.ctx.prisma.chatMessage.findUnique({ where: { id: messageId } });
      if (
        !stored ||
        stored.campaignId !== campaignId ||
        stored.kind !== 'surgery' ||
        !stored.payload
      ) {
        throw new RealtimeError('SURGERY_NOT_FOUND');
      }
      const entry = JSON.parse(stored.payload) as SurgeryRequestEntry;
      if (!isSurgeryOpen(entry)) throw new RealtimeError('SURGERY_CLOSED');

      const isGm = user.role === ROLE_GM;
      const audience = [entry.patientOwnerId, entry.surgeonOwnerId, stored.authorId];
      const close = async (kind: SurgeryResolutionKind, price?: number) => {
        entry.resolution = { kind, byName: user.name, ...(price === undefined ? {} : { price }) };
        delete entry.quote;
        await emitSurgeryUpdate(deps, campaignId, messageId, entry, audience);
      };

      switch (action) {
        case 'operate': {
          if (!maySurgeonAnswer(entry, user.id, isGm)) throw new RealtimeError('SURGERY_NOT_YOURS');
          await close(await operateRequest(deps, campaignId, user, entry), entry.price);
          return { pending: false };
        }
        case 'decline': {
          if (!maySurgeonAnswer(entry, user.id, isGm)) throw new RealtimeError('SURGERY_NOT_YOURS');
          await close('declined');
          return { pending: false };
        }
        case 'cancel': {
          if (!mayPatientAnswer(entry, user.id, isGm)) throw new RealtimeError('SURGERY_NOT_YOURS');
          await close('cancelled');
          return { pending: false };
        }
      }
    } finally {
      inFlight.delete(messageId);
    }
  },
});
