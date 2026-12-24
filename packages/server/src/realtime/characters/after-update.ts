import type { CharacterDeleteBroadcast, CharacterView } from '@vtt/shared';
import { characterDataIsCreature } from '@vtt/shared';
import type { Character } from '../../generated/prisma/client.js';
import { syncFleetVehicles } from '../../vehicles.js';
import { syncAnimalBrain } from '../animal-brain.js';
import { emitCharacterUpsert, toCharacterView } from '../character-io.js';
import { emitRuns } from '../netrun-io.js';
import { emitToCampaignUser } from '../state.js';
import { syncTeamMemberName } from '../team.js';
import { emitTokensOfCharacter } from '../tokens/emit.js';
import { emitVehicleGone, reseatCharacterVehicles } from '../vehicles.js';
import { followNewOwner } from './owner.js';
import type { CardUpdate, PreparedFleet } from './patch-sheet.js';

/**
 * Karta jest już w bazie — kolejność tego, co za nią idzie (etap 92k): figury
 * biorą portret i imię, stół dostaje kartę, a potem wszystko, co z niej czyta.
 */
export async function showUpdatedCard(
  ask: CardUpdate,
  updated: Character,
  fleet: PreparedFleet | null,
): Promise<CharacterView> {
  const { deps, campaignId, character, patch } = ask;
  const portraitMoved = 'portraitUrl' in patch && updated.portraitUrl !== character.portraitUrl;
  await dressFigures(ask, updated, portraitMoved);
  const view = toCharacterView(updated, deps.ctx.cpred);
  await emitCharacterUpsert(deps, campaignId, view);
  // Etap 83d: nowe imię psa dochodzi do profilu jego mózgu u MG.
  if (characterDataIsCreature(updated.data)) await syncAnimalBrain(deps, updated);
  if (fleet) await showFleet(ask, updated, fleet);
  // #74: a renamed employee has to reach the Korpo's roster, which is the
  // only place their player can read the name from.
  if ('name' in patch && updated.name !== character.name && updated.ownerId === null) {
    await syncTeamMemberName(deps, campaignId, updated.id, updated.name);
  }
  if ('ownerId' in patch) await followNewOwner(deps, campaignId, character, updated);
  // HP and stats drive the bars of every token bound to this sheet.
  if ('data' in patch || 'ownerId' in patch || 'name' in patch || portraitMoved) {
    await emitTokensOfCharacter(deps, campaignId, updated);
  }
  // The run window paints this sheet's cyberdeck (stage 26c), so a Program
  // put in or taken out has to reach it — otherwise a netrunner mid-run sees
  // a rack that is one save out of date.
  if (
    'data' in patch &&
    (await deps.ctx.prisma.netRun.count({ where: { characterId: character.id } })) > 0
  ) {
    await emitRuns(deps, campaignId);
  }
  // A reassigned character vanishes from the previous owner's list.
  if (character.ownerId && character.ownerId !== updated.ownerId) {
    await emitToCampaignUser(deps.io, campaignId, character.ownerId, 'character:delete', {
      characterId: character.id,
    } satisfies CharacterDeleteBroadcast);
  }
  return view;
}

/** Portret i imię karty na jej figurach — tylko tam, gdzie nikt ich nie zmienił. */
async function dressFigures(
  { deps, character }: CardUpdate,
  updated: Character,
  portraitMoved: boolean,
): Promise<void> {
  // Figury karty idą za jej portretem (decyzja MG z 23.09) — inaczej nowy
  // portret NPC-a dostałaby dopiero figura postawiona od nowa. Tylko te,
  // które nosiły stary portret albo nie miały obrazu: grafika z biblioteki
  // żetonów to wybór MG dla tej jednej figury i zostaje.
  if (portraitMoved) {
    await deps.ctx.prisma.token.updateMany({
      where: {
        characterId: character.id,
        OR: [
          { imageUrl: null },
          ...(character.portraitUrl ? [{ imageUrl: character.portraitUrl }] : []),
        ],
      },
      data: { imageUrl: updated.portraitUrl },
    });
  }
  // Etap 83f: psa przemianowuje gracz na karcie, a figury nie edytuje — bez tego
  // mapa, kolejka i rozkazy zostawały przy starym imieniu. Imię, które MG dał
  // figurze osobno, zostaje.
  if (updated.name !== character.name && characterDataIsCreature(updated.data)) {
    await deps.ctx.prisma.token.updateMany({
      where: { characterId: character.id, name: character.name },
      data: { name: updated.name },
    });
  }
}

/** Pojazdy Taboru po zapisie: nowe, przebudowane i te, które z niego wypadły. */
async function showFleet(
  { deps, campaignId, character }: CardUpdate,
  updated: Character,
  fleet: PreparedFleet,
): Promise<void> {
  const synced = await syncFleetVehicles(deps.ctx.prisma, character.id, fleet.rows);
  const touched = new Set([
    ...fleet.created.map((row) => row.id),
    ...fleet.rebased,
    ...synced.updated.map((row) => row.id),
  ]);
  for (const id of synced.deleted) touched.delete(id);
  await reseatCharacterVehicles(deps, campaignId, [...touched], null);
  for (const id of synced.deleted) {
    await emitVehicleGone(deps, campaignId, id, updated.ownerId);
  }
}
