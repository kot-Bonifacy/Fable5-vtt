import type { FigureSenses } from '@vtt/shared';
import { DEVICE_SENSE_CONE_DEG, TOKEN_GLYPHS, glyphHasNightSight } from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { Scene } from '../generated/prisma/client.js';
import { scopeCatalogOf } from '../scope-sights.js';
import { isNpcSheet, readSheetSenses } from '../sheets.js';
import { fetchCustomEntries } from './compendium.js';

/**
 * Zmysły figur sceny (etap 75) — most między rdzeniem widzenia a systemem gry,
 * tak jak `net-cameras.ts` dla przejętych urządzeń.
 *
 * `vision.ts` zna tylko `FigureSenses` (noktowizja, termowizja); skąd figura je
 * ma, mówi karta (CP RED: chrom „Widzenie w ciemności/podczerwieni/UV”,
 * `readSheetSenses`). Czyta wyłącznie bazę i czyste funkcje, bo woła go
 * `loadVisionContext` przy każdym liczeniu widoku ciemnej sceny.
 *
 * Od etapu 86 także NPC-e i urządzenia: NPC włącza optykę sam, a kamera,
 * wieżyczka i dron mają noktowizję z góry (także bez karty), w stożku 90°.
 *
 * W mapie są tylko figury, które mają cokolwiek — zwykła figura nie zajmuje
 * miejsca, a brak wpisu znaczy „zwykły wzrok”. Woła się **wyłącznie dla
 * ciemnej sceny**, więc samoczynne włączanie nie pyta tu o światło.
 */
export async function loadFigureSenses(
  prisma: PrismaClient,
  scene: Pick<Scene, 'id' | 'campaignId'>,
): Promise<Map<string, FigureSenses>> {
  const tokens = await prisma.token.findMany({
    where: {
      sceneId: scene.id,
      OR: [
        { characterId: { not: null } },
        { glyph: { in: TOKEN_GLYPHS.filter(glyphHasNightSight) } },
      ],
    },
    select: {
      id: true,
      glyph: true,
      character: { select: { data: true, ownerId: true, heldOwnerId: true } },
    },
  });
  const senses = new Map<string, FigureSenses>();
  const scopes = scopeCatalogOf(prisma);
  // Wpisy własne MG czyta się raz i tylko, gdy ktoś włącza optykę sam.
  if (scopes && tokens.some((token) => token.character && isNpcSheet(token.character))) {
    scopes.remember(scene.campaignId, await fetchCustomEntries(prisma, scene.campaignId));
  }
  for (const token of tokens) {
    const device = glyphHasNightSight(token.glyph);
    const card = token.character;
    const npc = card !== null && isNpcSheet(card);
    const found = card
      ? readSheetSenses(
          card,
          { device, auto: device || npc },
          npc && !device ? scopes?.sightsOf(scene.campaignId, card.data) : [],
        )
      : { night: device, thermal: false };
    if (!found.night && !found.thermal) continue;
    senses.set(token.id, device ? { ...found, coneDeg: DEVICE_SENSE_CONE_DEG } : found);
  }
  return senses;
}
