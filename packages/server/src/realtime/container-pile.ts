import { cpredContainerEmpty, parseCharacterData } from '@vtt/shared';
import { sheetIsContainer } from '../sheets.js';
import type { RealtimeDeps } from './registry.js';
import { removeCardWithFigures } from './tokens/remove.js';

/**
 * Pusta sterta znika z mapy (etap 92p) — wołają ją pojemniki i plecak.
 */

/**
 * Pusty stos znika razem z kartą (Item Piles: „delete when empty”). Skrzynia,
 * bagażnik i schowek zostają — stawia je MG i to on je zabiera.
 *
 * Woła to każda droga, która coś z karty wyjmuje (łup, przekazanie MG, przyjęta
 * propozycja), bo z punktu widzenia stosu to ta sama czynność.
 */
export async function sweepEmptyPile(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
): Promise<void> {
  const card = await deps.ctx.prisma.character.findUnique({ where: { id: characterId } });
  if (!card || card.campaignId !== campaignId || card.ownerId !== null) return;
  if (!sheetIsContainer(card)) return;
  const data = parseCharacterData(card.data, deps.ctx.cpred);
  if (!data.container?.pile || !cpredContainerEmpty(data)) return;
  await removeCardWithFigures(deps, campaignId, card.id);
}
