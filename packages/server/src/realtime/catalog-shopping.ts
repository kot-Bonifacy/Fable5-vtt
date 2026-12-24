import { readCatalogShopping } from '@vtt/shared';
import type { PrismaClient } from '../db.js';

/**
 * Czy gracze kupują wprost z katalogu (etap 92p).
 */

/** Przełącznik kampanii — `economy:buy` gracza pyta o niego przed portfelem. */
export async function campaignCatalogShopping(prisma: PrismaClient, campaignId: string) {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: { catalogShopping: true },
  });
  return readCatalogShopping(campaign?.catalogShopping);
}
