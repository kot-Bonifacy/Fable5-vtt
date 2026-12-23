import type { Scene } from '../../generated/prisma/client.js';
import { toLinkedSheet } from '../../sheets.js';
import { emitCombatOfScene } from '../combat-view.js';
import { forgetPace } from '../pace.js';
import type { RealtimeDeps } from '../registry.js';
import { releaseTokenTargets } from '../target.js';
import { emitVisionToPlayers } from '../vision.js';
import {
  deleteAudience,
  emitSceneTokensToPlayers,
  emitTokenDelete,
  emitTokenUpsert,
} from './emit.js';
import { syncSheetLight, syncWoundStatuses } from './sheet-marks.js';
import { freeSpot } from './spawn.js';

/**
 * Drużyna idzie za aktywną sceną (29.11, zlecenie MG): figury postaci graczy
 * z poprzednio aktywnej sceny przechodzą na nową i stają przy miejscu startu
 * (bez niego — na środku mapy, przed czym ostrzega „Aktywuj”).
 *
 * Postać, która ma już figurę na nowej scenie, zostaje tam, gdzie postawił ją
 * MG (np. w fotelu auta pościgu), a jej figura na starej scenie też zostaje.
 * Nowa figura to nowy wiersz z wyglądem starej (grafika, rozmiar, światło,
 * stany); wszystko, co należało do sceny — fotel auta, skradanie, kto zauważył,
 * miejsce w walce, obrót — zostaje ze starą figurą i znika razem z nią.
 */
export async function bringPartyToScene(
  deps: RealtimeDeps,
  campaignId: string,
  from: Scene,
  to: Scene,
): Promise<void> {
  if (from.id === to.id) return;
  const prisma = deps.ctx.prisma;
  const figures = await prisma.token.findMany({
    where: { sceneId: from.id, character: { campaignId, ownerId: { not: null } } },
    include: { character: true },
    orderBy: { createdAt: 'asc' },
  });
  if (figures.length === 0) return;
  const standing = await prisma.token.findMany({
    where: { sceneId: to.id, characterId: { in: figures.map((figure) => figure.characterId!) } },
    select: { characterId: true },
  });
  const skip = new Set(standing.map((row) => row.characterId));
  let moved = false;
  for (const { character, ...figure } of figures) {
    if (!character || skip.has(character.id)) continue;
    // Dwie figury tej samej postaci na starej scenie: przechodzi pierwsza.
    skip.add(character.id);
    const spot = await freeSpot(prisma, to);
    const created = await prisma.$transaction(async (tx) => {
      const token = await tx.token.create({
        data: {
          sceneId: to.id,
          name: figure.name,
          publicName: figure.publicName,
          imageUrl: figure.imageUrl,
          glyph: figure.glyph,
          x: spot.x,
          y: spot.y,
          size: figure.size,
          ownerId: character.ownerId,
          characterId: character.id,
          hpCurrent: null,
          hpMax: null,
          statuses: figure.statuses,
          statusData: figure.statusData,
          visionRange: figure.visionRange,
          lightBrightM: figure.lightBrightM,
          lightDimM: figure.lightDimM,
          lightColor: figure.lightColor,
          lightFlicker: figure.lightFlicker,
          lightOn: figure.lightOn,
          sharedVision: figure.sharedVision,
          disposition: figure.disposition,
          heat: figure.heat,
        },
      });
      await tx.token.delete({ where: { id: figure.id } });
      return token;
    });
    moved = true;
    forgetPace(figure.id);
    releaseTokenTargets(deps, figure.id);
    emitTokenDelete(deps, campaignId, from, figure.id, deleteAudience(figure));
    const linked = toLinkedSheet(character, deps.ctx.cpred);
    const wounded = await syncWoundStatuses(deps, created, linked.hp);
    const placed = await syncSheetLight(deps, wounded, linked.light);
    await emitTokenUpsert(deps, campaignId, to, placed, linked);
  }
  if (!moved) return;
  for (const scene of [from, to]) {
    await emitVisionToPlayers(deps, campaignId, scene);
    await emitSceneTokensToPlayers(deps, campaignId, scene);
  }
  await emitCombatOfScene(deps, campaignId, from);
}
