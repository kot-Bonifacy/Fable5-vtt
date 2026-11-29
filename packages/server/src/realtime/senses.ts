import type { FigureSenses } from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { Scene } from '../generated/prisma/client.js';
import { readSheetSenses } from '../sheets.js';

/**
 * Zmysły figur sceny (etap 75) — most między rdzeniem widzenia a systemem gry,
 * tak jak `net-cameras.ts` dla przejętych urządzeń.
 *
 * `vision.ts` zna tylko `FigureSenses` (noktowizja, termowizja); skąd figura je
 * ma, mówi karta (CP RED: chrom „Widzenie w ciemności/podczerwieni/UV”,
 * `readSheetSenses`). Czyta wyłącznie bazę i czyste funkcje, bo woła go
 * `loadVisionContext` przy każdym liczeniu widoku ciemnej sceny.
 *
 * W mapie są tylko figury, które mają cokolwiek — zwykła figura nie zajmuje
 * miejsca, a brak wpisu znaczy „zwykły wzrok”.
 */
export async function loadFigureSenses(
  prisma: PrismaClient,
  scene: Pick<Scene, 'id'>,
): Promise<Map<string, FigureSenses>> {
  const tokens = await prisma.token.findMany({
    where: { sceneId: scene.id, characterId: { not: null } },
    select: { id: true, character: { select: { data: true } } },
  });
  const senses = new Map<string, FigureSenses>();
  for (const token of tokens) {
    if (!token.character) continue;
    const found = readSheetSenses(token.character);
    if (found.night || found.thermal) senses.set(token.id, found);
  }
  return senses;
}
