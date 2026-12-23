import type { TokenAssetDeletePayload, TokenAssetDeleteResult, TokenIdPayload } from '@vtt/shared';
import { ROLE_GM } from '@vtt/shared';
import type { Scene } from '../../generated/prisma/client.js';
import { SHEET_EMP_STATUS_ID } from '../../sheets.js';
import { emitCharacterDelete } from '../character-io.js';
import { requireCampaignId } from '../combat-rows.js';
import { emitCombatOfScene } from '../combat-view.js';
import { forgetPace } from '../pace.js';
import type { RealtimeDeps } from '../registry.js';
import { RealtimeError, defineEvent } from '../registry.js';
import { releaseTokenTargets } from '../target.js';
import { parseStatuses, requireCampaignToken } from '../token-rows.js';
import { emitVisionToPlayers } from '../vision.js';
import {
  deleteAudience,
  emitSceneTokensToPlayers,
  emitTokenDelete,
  emitTokensById,
  releaseEmpOffOfCharacter,
} from './emit.js';

/**
 * Zdjęcie figury z mapy — ręką MG, razem z kartą i z pustym stosem (etap 92k).
 */

/**
 * Zdejmuje kartę bez właściciela razem ze wszystkimi jej figurami — pusty stos
 * z etapu 46b („Pusty stos sam znika”, Item Piles). Ta sama para emisji co
 * `token:delete` z „Skasuj też kartę”, tylko bez pytania: stos nie jest
 * niczyją postacią, a pusta skrzynia stałaby na mapie bez powodu.
 */
export async function removeCardWithFigures(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
): Promise<void> {
  await removeCharacterFigures(deps, campaignId, characterId);
  await deps.ctx.prisma.character.deleteMany({
    where: { id: characterId, campaignId, ownerId: null },
  });
  await emitCharacterDelete(deps, campaignId, characterId, null);
}

/**
 * Kasuje wszystkie figury karty na wszystkich scenach kampanii i odświeża to,
 * co `token:delete` odświeża po jednej: widzenie graczy, listy figur i tracker
 * walki każdej dotkniętej sceny. Woła się **przed** skasowaniem karty — potem
 * baza odpina figury (`SetNull`) i nie da się ich już po karcie znaleźć.
 * Używają: ✕ przy postaci na liście (31.10, decyzja MG: usunięta postać znika
 * też z mapy) i pusty stos (`removeCardWithFigures`).
 */
export async function removeCharacterFigures(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
): Promise<void> {
  const tokens = await deps.ctx.prisma.token.findMany({
    where: { characterId },
    include: { scene: true },
  });
  const scenes = new Map<string, Scene>();
  for (const row of tokens) {
    const { scene, ...token } = row;
    if (scene.campaignId !== campaignId) continue;
    await deps.ctx.prisma.token.delete({ where: { id: token.id } });
    forgetPace(token.id);
    releaseTokenTargets(deps, token.id);
    emitTokenDelete(deps, campaignId, scene, token.id, deleteAudience(token));
    scenes.set(scene.id, scene);
  }
  for (const scene of scenes.values()) {
    await emitVisionToPlayers(deps, campaignId, scene);
    await emitSceneTokensToPlayers(deps, campaignId, scene);
    await emitCombatOfScene(deps, campaignId, scene);
  }
}

export const tokenDeleteEvent = defineEvent<TokenIdPayload>({
  name: 'token:delete',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const { token, scene } = await requireCampaignToken(
      deps.ctx.prisma,
      campaignId,
      payload?.tokenId,
    );
    // Karta ginie razem z figurą — ale wyłącznie na wyraźne „tak" i wyłącznie
    // wtedy, gdy naprawdę nie ma po niej kto płakać (etap 38a). Serwer sprawdza
    // oba warunki jeszcze raz, bo klient pyta z tego, co widzi na ekranie:
    // karta z właścicielem jest kartą gracza, a karta stojąca na drugiej scenie
    // przeżyje skasowanie tej figury.
    const doomedCharacterId = payload?.deleteCharacter === true ? token.characterId : null;
    let orphanCharacterId: string | null = null;
    if (doomedCharacterId) {
      const character = await deps.ctx.prisma.character.findUnique({
        where: { id: doomedCharacterId },
        select: { id: true, ownerId: true, campaignId: true },
      });
      const elsewhere = await deps.ctx.prisma.token.count({
        where: { characterId: doomedCharacterId, id: { not: token.id } },
      });
      if (character && character.campaignId === campaignId && !character.ownerId && !elsewhere) {
        orphanCharacterId = character.id;
      }
    }

    await deps.ctx.prisma.token.delete({ where: { id: token.id } });
    forgetPace(token.id);
    releaseTokenTargets(deps, token.id);
    emitTokenDelete(deps, campaignId, scene, token.id, deleteAudience(token));
    if (orphanCharacterId) {
      await deps.ctx.prisma.character.delete({ where: { id: orphanCharacterId } });
      await emitCharacterDelete(deps, campaignId, orphanCharacterId, null);
    } else if (token.characterId && parseStatuses(token.statuses).includes(SHEET_EMP_STATUS_ID)) {
      // Skasowana figura niosła EMP (zaległość z 05.12): bez niej chrom karty
      // zostałby wyłączony do następnej zmiany stanów innej jej figury.
      await releaseEmpOffOfCharacter(deps, campaignId, token.characterId);
    }
    // Removing a token can take a player's eyes off the map with it, and with
    // them everything those eyes were keeping visible.
    await emitVisionToPlayers(deps, campaignId, scene);
    await emitSceneTokensToPlayers(deps, campaignId, scene);
    // The DB cascades the token out of any running fight — push the shorter
    // roster to everyone (killed enemies simply leave the tracker).
    await emitCombatOfScene(deps, campaignId, scene);
  },
});

/**
 * Kosz biblioteki grafik żetonów (zaległość z 22.08, zrobiona 27.08).
 *
 * Wgrana grafika zostawała w zakładce „Tokeny" na zawsze — jedyną drogą było
 * skasowanie wiersza `tokenAsset` wprost w bazie. Wzorem jest kosz puli
 * portretów, ale z **jedną świadomą różnicą**, którą wybrał MG: portret zdjęty
 * z puli zostaje na karcie, a grafika zdjęta z biblioteki **schodzi też
 * z żetonów**, które ją noszą. Powód jest w tym, czym każda z nich jest:
 * portret to obrazek na papierze, a grafika żetonu to figura, którą widać na
 * stole — gdyby plik zniknął spod niej (a `uploads-gc` zabierze go, gdy nikt go
 * już nie wymienia), na mapie zostałby zepsuty obrazek zamiast czegokolwiek.
 *
 * Dlatego to zdarzenie gniazda, a nie trasa REST obok `GET /api/token-assets`:
 * zmiana dotyczy żetonów na scenie, więc musi dojechać do wszystkich ekranów
 * tą samą drogą, co każda inna zmiana żetonu (`emitTokensById` → `token:upsert`).
 */
export const tokenAssetDeleteEvent = defineEvent<TokenAssetDeletePayload, TokenAssetDeleteResult>({
  name: 'token:asset-delete',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const assetId = payload?.assetId;
    if (typeof assetId !== 'string' || assetId.length === 0) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const asset = await deps.ctx.prisma.tokenAsset.findUnique({ where: { id: assetId } });
    if (!asset || asset.campaignId !== campaignId) {
      throw new RealtimeError('ASSET_NOT_FOUND');
    }

    // Żetony tej kampanii, które noszą właśnie ten plik. Adres jest jedyną
    // więzią między biblioteką a żetonem (`Token.imageUrl` trzyma ścieżkę, nie
    // klucz obcy) — dlatego szukamy po nim, a nie po relacji, której nie ma.
    const wearing = await deps.ctx.prisma.token.findMany({
      where: { imageUrl: asset.url, scene: { campaignId } },
      select: { id: true },
    });

    await deps.ctx.prisma.tokenAsset.delete({ where: { id: asset.id } });
    if (wearing.length > 0) {
      await deps.ctx.prisma.token.updateMany({
        where: { id: { in: wearing.map((row) => row.id) } },
        data: { imageUrl: null },
      });
      await emitTokensById(
        deps,
        campaignId,
        wearing.map((row) => row.id),
      );
    }
    return { clearedTokens: wearing.length };
  },
});
