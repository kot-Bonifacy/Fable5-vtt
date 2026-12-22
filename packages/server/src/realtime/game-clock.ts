import type { GameTimeState } from '@vtt/shared';
import { GAME_TIME_DEFAULT, isGameTime } from '@vtt/shared';
import type { PrismaClient } from '../db.js';

/** Odczyt zegara świata (etap 92i); przesuwa go `gametime.ts`. */

/**
 * Stan zegara jednej kampanii; brak kampanii daje domyślny start.
 *
 * Wiersz zapisany przed tym etapem — albo ręką — musi dać czytelny zegar tak
 * samo, jak `campaignShopTier` musi dać czytelny poziom sklepu: kalendarz nie
 * ma prawa pokazać roku 1970 przez jedną liczbę spoza zakresu.
 */
export async function campaignGameTime(
  prisma: PrismaClient,
  campaignId: string | null,
): Promise<GameTimeState> {
  if (!campaignId) return { minutes: GAME_TIME_DEFAULT, settledMonth: null };
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: { gameTime: true, settledMonth: true },
  });
  return {
    minutes: isGameTime(campaign?.gameTime) ? campaign.gameTime : GAME_TIME_DEFAULT,
    settledMonth: campaign?.settledMonth ?? null,
  };
}
