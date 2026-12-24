import { ROLE_GM, type SessionUser } from '@vtt/shared';
import { toSessionUser } from '../auth/sessions.js';
import type { PrismaClient } from '../db.js';
import type { User } from '../generated/prisma/client.js';
import type { RealtimeDeps } from './registry.js';

/**
 * Konto MG kampanii (etap 44a) — to, którym pisze system: linie NPC-ów botów,
 * ich mechanika, wpisy „Czas” i strefy odpalane przy ruchu gracza.
 *
 * Do 44a było to „pierwsze konto MG w bazie”, co przy jednym MG znaczyło to
 * samo. Przy wielu MG linia bota w kampanii MG-B szłaby kontem właściciela.
 * Kampania bez `gmId` (założona z pominięciem trasy — testy) bierze dawną
 * odpowiedź.
 */
export async function campaignGmUser(
  prisma: PrismaClient,
  campaignId: string,
): Promise<User | null> {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: { gm: true },
  });
  if (campaign?.gm) return campaign.gm;
  return prisma.user.findFirst({ where: { role: ROLE_GM }, orderBy: { createdAt: 'asc' } });
}

/**
 * Czyja ręka stoi za systemem, który odpalił sam (#39, 29.09).
 *
 * Wieżyczka w strefie strzela, bo ktoś w nią wszedł — ale nie jego ręką: karta
 * strzału, kości, karta obrażeń i wiersz dziennika podpisane kontem gracza
 * („Wieżyczka (Marek)") szły mu też do historii rzutów. System należy do MG,
 * więc odpala się kontem MG tej kampanii, jak NPC-e botów (`campaignGmUser`,
 * etap 44a). Ruch MG zostaje przy jego własnym koncie.
 */
export async function systemHand(
  deps: RealtimeDeps,
  campaignId: string,
  mover: SessionUser,
): Promise<SessionUser> {
  if (mover.role === ROLE_GM) return mover;
  const gm = await campaignGmUser(deps.ctx.prisma, campaignId);
  return gm ? toSessionUser(gm) : mover;
}

/** Konto MG kampanii, którym system pisze swoje wiersze — jak strzał strefy (#39). */
export async function campaignGmHand(
  deps: RealtimeDeps,
  campaignId: string,
): Promise<SessionUser | null> {
  const gm = await campaignGmUser(deps.ctx.prisma, campaignId);
  return gm ? toSessionUser(gm) : null;
}
