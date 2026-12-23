import type {
  TokenFearedPayload,
  TokenPatch,
  TokenStatPayload,
  TokenUpdatePayload,
  TokenUpsertBroadcast,
  TokenView,
} from '@vtt/shared';
import {
  EMPTY_TOKEN_SIGHTINGS,
  ROLE_GM,
  sanitizeTokenPatch,
  snapTokenPosition,
  TOKEN_FEARED_MAX,
} from '@vtt/shared';
import { requireOwnUploadUrl } from '../../campaign-uploads.js';
import type { Character, Scene, Token, Prisma } from '../../generated/prisma/client.js';
import type { LinkedSheet } from '../../sheets.js';
import {
  sheetFromQuickStats,
  sheetQuickStats,
  toLinkedSheet,
  writeSheetFearedTokens,
  writeSheetHp,
  writeSheetQuickStats,
} from '../../sheets.js';
import { emitCharacterUpsert, toCharacterView } from '../character-io.js';
import { findLinkedCharacter, requireValidOwner } from '../character-rows.js';
import { requireCampaignId } from '../combat-rows.js';
import { emitCombatOfScene } from '../combat.js';
import { checkSighting } from '../foe-sighting.js';
import { adoptSceneDeviceLive } from '../net-scene.js';
import type { RealtimeDeps } from '../registry.js';
import { defineEvent, RealtimeError } from '../registry.js';
import { gmRoom, sceneRoom } from '../state.js';
import { requireCampaignToken, toSnapScene, toTokenView } from '../token-rows.js';
import { emitVisionToPlayers } from '../vision.js';
import { emitSceneTokensToPlayers, emitTokenDelete, emitTokenUpsert } from './emit.js';
import { syncWoundStatuses } from './sheet-marks.js';

/**
 * Zmiana figury z menu MG (etap 92k).
 */

export const tokenUpdateEvent = defineEvent<TokenUpdatePayload, TokenView>({
  name: 'token:update',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const { token, scene } = await requireCampaignToken(
      deps.ctx.prisma,
      campaignId,
      payload?.tokenId,
    );
    const patch: TokenPatch | null = sanitizeTokenPatch(payload?.patch, deps.ctx.statuses.ids);
    if (patch === null) throw new RealtimeError('BAD_REQUEST');
    if ('ownerId' in patch) {
      await requireValidOwner(deps.ctx.prisma, campaignId, patch.ownerId);
    }
    // The link after this update decides where HP are written.
    const characterId = patch.characterId !== undefined ? patch.characterId : token.characterId;
    const character = await findLinkedCharacter(deps.ctx.prisma, campaignId, characterId);

    const data = tokenColumns(patch, token, character, campaignId);
    // A linked token has no HP of its own: the value is written through to
    // the sheet (single source of truth) and echoed back to sheet viewers.
    let linked: LinkedSheet | null = character ? toLinkedSheet(character, deps.ctx.cpred) : null;
    if (patch.hp !== undefined && character) {
      if (patch.hp !== null) {
        const written = writeSheetHp(character, patch.hp.current, deps.ctx.cpred);
        const savedCharacter = await deps.ctx.prisma.character.update({
          where: { id: character.id },
          data: { data: written.data },
        });
        linked = toLinkedSheet(savedCharacter, deps.ctx.cpred);
        await emitCharacterUpsert(
          deps,
          campaignId,
          toCharacterView(savedCharacter, deps.ctx.cpred),
        );
      }
    } else if (patch.hp !== undefined) {
      data.hpCurrent = patch.hp?.current ?? null;
      data.hpMax = patch.hp?.max ?? null;
    }
    if (patch.size !== undefined && patch.size !== token.size) {
      data.size = patch.size;
      // Re-snap so a grown token still sits on the grid inside the scene.
      const snapped = snapTokenPosition(token.x, token.y, patch.size, toSnapScene(scene));
      data.x = snapped.x;
      data.y = snapped.y;
    }

    let updated = await deps.ctx.prisma.token.update({ where: { id: token.id }, data });
    // Crossing a wound threshold from the token menu (−5 PW) must move the
    // badges too — the same automation the damage flow relies on (stage 15).
    // Przepięcie na inną kartę też: figura bierze naklejki ran z PW tej karty.
    if (patch.hp !== undefined || updated.characterId !== token.characterId) {
      const hp = linked
        ? linked.hp
        : updated.hpMax === null
          ? null
          : { current: updated.hpCurrent ?? 0, max: updated.hpMax };
      updated = await syncWoundStatuses(deps, updated, hp);
    }

    await showUpdatedToken({ deps, campaignId, scene, patch, token, updated, linked });
    return toTokenView(updated, true, linked, scene);
  },
});

/** Łata → kolumny żetonu; PW i rozmiar liczy wołający, bo piszą też gdzie indziej. */
function tokenColumns(
  patch: TokenPatch,
  token: Token,
  character: Character | null,
  campaignId: string,
): Prisma.TokenUncheckedUpdateInput {
  const data: Prisma.TokenUncheckedUpdateInput = {};
  if (patch.name !== undefined) data.name = patch.name;
  if (patch.publicName !== undefined) data.publicName = patch.publicName;
  if (patch.imageUrl !== undefined) {
    requireOwnUploadUrl(patch.imageUrl, campaignId);
    data.imageUrl = patch.imageUrl;
  }
  if (patch.glyph !== undefined) data.glyph = patch.glyph;
  if (patch.ownerId !== undefined) data.ownerId = patch.ownerId;
  if (patch.hidden !== undefined) data.hidden = patch.hidden;
  if (patch.statuses !== undefined) data.statuses = JSON.stringify(patch.statuses);
  if (patch.visionRange !== undefined) data.visionRange = patch.visionRange;
  if (patch.facing !== undefined) data.facing = patch.facing;
  if (patch.light !== undefined) {
    // Null takes the lamp away by zeroing its reach: „carries nothing" and
    // „carries a lamp of radius zero" must not be two states (see the schema).
    data.lightBrightM = patch.light?.brightM ?? 0;
    data.lightDimM = patch.light?.dimM ?? 0;
    if (patch.light) {
      data.lightColor = patch.light.color;
      data.lightFlicker = patch.light.flicker;
      data.lightOn = patch.light.on;
    }
  }
  if (patch.characterId !== undefined) data.characterId = patch.characterId;
  // Figura bez właściciela podpięta pod kartę gracza bierze jego rękę (etap 45):
  // inaczej gracz patrzył jej oczami i widział ją jako swoją, a ruszyć jej nie
  // mógł (`token:move` pyta `ownerId`). Jawny `ownerId` w łacie wygrywa.
  if (
    patch.characterId &&
    character?.ownerId &&
    patch.ownerId === undefined &&
    token.ownerId === null
  ) {
    data.ownerId = character.ownerId;
  }
  if (patch.sharedVision !== undefined) data.sharedVision = patch.sharedVision;
  if (patch.disposition !== undefined) data.disposition = patch.disposition;
  if (patch.heat !== undefined) data.heat = patch.heat;
  if (patch.spotDv !== undefined) data.spotDv = patch.spotDv;
  // Ukrycie i odsłonięcie ręką MG zaczyna zauważanie od nowa (58d): figura
  // schowana drugi raz to nowa kryjówka, a jawna nie potrzebuje listy.
  if (patch.hidden !== undefined && patch.hidden !== token.hidden) {
    data.sightings = EMPTY_TOKEN_SIGHTINGS;
  }
  return data;
}

interface TokenChange {
  deps: RealtimeDeps;
  campaignId: string;
  scene: Scene;
  patch: TokenPatch;
  /** Figura sprzed zmiany. */
  token: Token;
  updated: Token;
  linked: LinkedSheet | null;
}

/** Zmieniona figura u stołu, a za nią wszystko, na co ta zmiana wpływa. */
async function showUpdatedToken(change: TokenChange): Promise<void> {
  const { deps, campaignId, scene, patch, token, updated, linked } = change;
  if (!token.hidden && updated.hidden) {
    // Vanish from players first, then refresh the GM's semi-transparent view.
    emitTokenDelete(deps, campaignId, scene, updated.id, true);
    deps.io.to(gmRoom(campaignId)).emit('token:upsert', {
      token: toTokenView(updated, true, linked, scene),
    } satisfies TokenUpsertBroadcast);
    if (!scene.active) {
      deps.io.to(sceneRoom(scene.id)).emit('token:upsert', {
        token: toTokenView(updated, true, linked, scene),
      } satisfies TokenUpsertBroadcast);
    }
  } else {
    await emitTokenUpsert(deps, campaignId, scene, updated, linked);
  }
  // Growing a token re-snaps it, which moves its centre and can therefore
  // push it across the fog boundary — reconcile the players' lists.
  if (
    (patch.size !== undefined && patch.size !== token.size) ||
    // Ciepło (etap 75b) zmienia sygnatury termowizji, które jadą za listą figur.
    (patch.heat !== undefined && patch.heat !== token.heat)
  ) {
    await emitSceneTokensToPlayers(deps, campaignId, scene);
  }
  // Kto patrzy tą figurą i komu ona znika z oczu (etap 45): „oczy drużyny",
  // właściciel i karta zmieniają listy figur i wzrok wszystkich graczy.
  if (
    updated.sharedVision !== token.sharedVision ||
    updated.ownerId !== token.ownerId ||
    updated.characterId !== token.characterId
  ) {
    await emitSceneTokensToPlayers(deps, campaignId, scene);
    await emitVisionToPlayers(deps, campaignId, scene);
  }
  // The tracker mirrors the token: a rename shows up in the initiative list,
  // and hiding a token must pull its row from the players' tracker too.
  if (patch.name !== undefined || patch.imageUrl !== undefined || patch.hidden !== undefined) {
    await emitCombatOfScene(deps, campaignId, scene);
  }
  // Etap 56: wróg odsłonięty albo oznaczony drużynie na oczach zaczyna walkę.
  if (
    patch.disposition !== undefined ||
    patch.hidden !== undefined ||
    patch.statuses !== undefined
  ) {
    await checkSighting(deps, campaignId, scene);
  }
  // Ikona urządzenia nadana w trakcie runu dopina figurę do Sieci od razu (29.10).
  if (updated.glyph !== token.glyph) {
    await adoptSceneDeviceLive(deps, campaignId, scene.id, updated.glyph);
  }
}

/**
 * Szybkie statystyki figury z menu żetonu (etap 38a) — sześć pól, jedno
 * zdarzenie.
 *
 * Zastępuje `token:update { combatProfile }` z etapu 16b, i różnica jest cała:
 * tamto pisało kilkanaście liczb w kolumnę JSON żetonu, to zakłada figurze
 * **kartę postaci** (albo poprawia tę, którą już ma). Jedno zdarzenie zamiast
 * „utwórz kartę, potem podepnij, potem zapisz", bo trzy kroki z trzema
 * okazjami do zerwania to jest dokładnie ten rodzaj rzeczy, który zostawia
 * figurę bez karty i kartę bez figury.
 *
 * Szybkość z 16b zostaje: MG nadal wpisuje sześć liczb, a nie wypełnia karty.
 */
export const tokenStatEvent = defineEvent<TokenStatPayload, TokenView>({
  name: 'token:stat',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const { token, scene } = await requireCampaignToken(
      deps.ctx.prisma,
      campaignId,
      payload?.tokenId,
    );
    if (typeof payload?.quick !== 'object' || payload.quick === null) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const quick = sheetQuickStats(payload.quick);

    let character = token.characterId
      ? await deps.ctx.prisma.character.findUnique({ where: { id: token.characterId } })
      : null;
    if (character && character.campaignId !== campaignId) throw new RealtimeError('NOT_FOUND');

    let updated = token;
    if (character) {
      character = await deps.ctx.prisma.character.update({
        where: { id: character.id },
        data: { data: writeSheetQuickStats(character, quick, deps.ctx.cpred) },
      });
    } else {
      character = await deps.ctx.prisma.character.create({
        data: {
          campaignId,
          // Karta nosi imię figury: „Ganger 2" na mapie i „Ganger 2" w rosterze.
          name: token.name,
          ownerId: null,
          data: sheetFromQuickStats(quick),
        },
      });
      // Własne PW żetonu schodzą razem z podpięciem — dwa domy dla jednej
      // liczby to jest to, jak się rozjeżdżają (umowa z 05).
      updated = await deps.ctx.prisma.token.update({
        where: { id: token.id },
        data: { characterId: character.id, hpCurrent: null, hpMax: null },
      });
    }
    await emitCharacterUpsert(deps, campaignId, toCharacterView(character, deps.ctx.cpred));
    const linked = toLinkedSheet(character, deps.ctx.cpred);
    // Przekroczenie progu ran ma przestawić naklejki — tak samo jak przy
    // każdej innej zmianie PW (etap 15).
    updated = await syncWoundStatuses(deps, updated, linked.hp);
    await emitTokenUpsert(deps, campaignId, scene, updated, linked);
    return toTokenView(updated, true, linked, scene);
  },
});

/**
 * „Kogo się boisz?" (stage 23c) — the GM naming the winner of a Konfrontacja
 * that happened at the table instead of through the app.
 *
 * Exists because the −2 needs **two** things at once: the „Onieśmielony"
 * sticker and this list. Ticking the status by hand supplied only the first, so
 * until 22.08 a GM could tick it, watch nothing happen to the dice, and have no
 * way to find out why. `token:update` is the wrong door — it writes the columns
 * a figure *is*, and never `statusData`, which is what the rules hang on.
 *
 * GM only. The loser of a stare-down does not get to decide whom they are
 * afraid of, and the winner even less.
 */
export const tokenFearedEvent = defineEvent<TokenFearedPayload, TokenView>({
  name: 'token:feared',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const { token, scene } = await requireCampaignToken(
      deps.ctx.prisma,
      campaignId,
      payload?.tokenId,
    );
    const raw = payload?.fearedTokenIds;
    if (!Array.isArray(raw)) throw new RealtimeError('BAD_REQUEST');
    const ids = raw.filter((id): id is string => typeof id === 'string' && id.length > 0);
    if (ids.length > TOKEN_FEARED_MAX) throw new RealtimeError('BAD_REQUEST');

    // Somebody who is not on this scene cannot be staring anyone down on it,
    // and an id nobody owns would be a penalty that can never be paid off.
    const present = await deps.ctx.prisma.token.findMany({
      where: { id: { in: ids }, sceneId: scene.id },
      select: { id: true },
    });
    const valid = present.map((row) => row.id).filter((id) => id !== token.id);

    const updated = await deps.ctx.prisma.token.update({
      where: { id: token.id },
      data: { statusData: writeSheetFearedTokens(token.statusData, valid) },
    });
    await emitTokenUpsert(deps, campaignId, scene, updated);
    return toTokenView(updated, true);
  },
});
