import type {
  SessionUser,
  TokenDeleteBroadcast,
  TokenSyncBroadcast,
  TokenUpsertBroadcast,
} from '@vtt/shared';
import { ROLE_GM, isTokenInFog, readTokenSightings } from '@vtt/shared';
import type { Character, Scene, Token } from '../../generated/prisma/client.js';
import type { LinkedSheet } from '../../sheets.js';
import {
  SHEET_EMP_OFF_MARKER,
  SHEET_EMP_STATUS_ID,
  releaseSheetEmpOff,
  toLinkedSheet,
} from '../../sheets.js';
import { emitCharacterUpsert, toCharacterView } from '../character-io.js';
import { nudgeChaseCoast, refreshChaseForDriver } from '../chase-crew.js';
import { seatedOffstage } from '../chase-offstage.js';
import { fetchFogState } from '../fog-io.js';
import { seizedGrantOf } from '../net-control.js';
import { deferView } from '../presentation.js';
import type { RealtimeDeps } from '../registry.js';
import { sightAfterTokenLists } from '../sighting-hook.js';
import { campaignRoom, emitToCampaignUser, gmRoom, sceneRoom } from '../state.js';
import { emitThermalTo, emitThermalToPlayers, thermalViewFor } from '../thermal.js';
import {
  controllerIds,
  fetchSceneTokensFor,
  parseStatuses,
  sharesVision,
  toGridScene,
  toTokenView,
} from '../token-rows.js';
import { emitVisionToPlayers, loadVisionContext, usesDynamicVision } from '../vision.js';
import { syncSheetLight, syncWoundStatuses } from './sheet-marks.js';

/**
 * Rozesłanie figury: kto dostaje jej widok, kto go traci i kto dostaje świeżą
 * listę (etap 92k). Liść — nie importuje walki ani ruchu, więc bierze stąd każdy.
 */

/**
 * Re-sends every player viewing the scene the token list they may now see.
 *
 * Repainting the fog can add and remove tokens for the same viewer in one
 * stroke, and each player's list differs (own tokens stay visible), so a full
 * targeted push is both simpler and safer than reasoning about deltas. Only
 * the active scene has player viewers, so a GM's private preview costs nothing.
 */
export async function emitSceneTokensToPlayers(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
): Promise<void> {
  if (!scene.active) return;
  // The walls are the same for every viewer — only the origins differ — so the
  // segment list is built once and handed to each per-player raycast.
  const context = await loadVisionContext(deps.ctx.prisma, scene);
  const sockets = await deps.io.in(campaignRoom(campaignId)).fetchSockets();
  for (const member of sockets) {
    const data = member.data as { user: SessionUser; viewedSceneId: string | null };
    if (data.user.role === ROLE_GM || data.viewedSceneId !== scene.id) continue;
    const tokens = await fetchSceneTokensFor(
      deps.ctx.prisma,
      deps.ctx.cpred,
      scene,
      data.user,
      context,
    );
    member.emit('token:sync', { sceneId: scene.id, tokens } satisfies TokenSyncBroadcast);
    // Termowizja (etap 75b) idzie za listą figur: sygnatury to figury, których
    // widz nie dostał, więc zmieniają się przy tej samej okazji.
    emitThermalTo(
      member,
      scene.id,
      await thermalViewFor(deps.ctx.prisma, scene, data.user, context),
    );
  }
  // Każda zmiana listy figur graczy (mgła, ściany, światła, lądowanie) może
  // pokazać drużynie wroga (etap 56).
  await sightAfterTokenLists(deps, campaignId, scene);
}

/**
 * Świeża lista figur dla MG oglądającego scenę (etap 86) — po zgaszeniu
 * i zapaleniu świateł: znaczek gogli NPC-a i urządzenia zależy od ciemności
 * sceny, a listy MG nic innego wtedy nie odświeża.
 */
export async function emitSceneTokensToGm(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
): Promise<void> {
  const sockets = await deps.io.in(gmRoom(campaignId)).fetchSockets();
  for (const member of sockets) {
    const data = member.data as { user: SessionUser; viewedSceneId: string | null };
    if (data.user.role !== ROLE_GM || data.viewedSceneId !== scene.id) continue;
    const tokens = await fetchSceneTokensFor(deps.ctx.prisma, deps.ctx.cpred, scene, data.user);
    member.emit('token:sync', { sceneId: scene.id, tokens } satisfies TokenSyncBroadcast);
  }
}

/** Loads the sheet a single token is linked to (null when standalone). */
export async function loadLinkedSheet(
  deps: RealtimeDeps,
  token: Token,
): Promise<LinkedSheet | null> {
  if (!token.characterId) return null;
  const character = await deps.ctx.prisma.character.findUnique({
    where: { id: token.characterId },
  });
  return character ? toLinkedSheet(character, deps.ctx.cpred) : null;
}

/**
 * Emits a token upsert to everyone who may see the token.
 *
 * Active scene, visible token: a sequenced campaign-wide broadcast carries the
 * public view (no HP, no sheet link), then targeted no-seq emissions deliver
 * the private view to the GM, the token's owner and the linked character's
 * owner. Hidden tokens go to the GM room only; tokens on non-active scenes go
 * to that scene's viewers (GM previews).
 */
/**
 * Etap 79g2 (G2): zdejmuje z karty stan „wyłączone EMP”, gdy żadna jej figura
 * nie nosi już statusu EMP. Karta bez stanu nie kosztuje nic poza jednym
 * zapytaniem z `contains` — ten sam wzór co `statuses: { contains }` niżej.
 */
async function releaseEmpOffOfToken(
  deps: RealtimeDeps,
  campaignId: string,
  token: Token,
): Promise<void> {
  if (!token.characterId) return;
  if (parseStatuses(token.statuses).includes(SHEET_EMP_STATUS_ID)) return;
  await releaseEmpOffOfCharacter(deps, campaignId, token.characterId);
}

/**
 * Rdzeń `releaseEmpOffOfToken` bez patrzenia na jedną figurę — także dla karty,
 * której figurę z EMP właśnie skasowano (zaległość z 05.12): figury już nie ma
 * w bazie, więc liczenie pozostałych figur z EMP wystarcza.
 */
export async function releaseEmpOffOfCharacter(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
): Promise<void> {
  const character = await deps.ctx.prisma.character.findFirst({
    where: { id: characterId, data: { contains: SHEET_EMP_OFF_MARKER } },
  });
  if (!character) return;
  const stillHit = await deps.ctx.prisma.token.count({
    where: { characterId: character.id, statuses: { contains: `"${SHEET_EMP_STATUS_ID}"` } },
  });
  if (stillHit > 0) return;
  const data = releaseSheetEmpOff(character, deps.ctx.cpred);
  if (data === null) return;
  const saved = await deps.ctx.prisma.character.update({
    where: { id: character.id },
    data: { data },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
  // Figury karty: pasek, PW i ręce liczą się od nowa (to nie wraca tu ponownie —
  // karta nie ma już stanu, więc `findFirst` wyżej nic nie znajdzie).
  await emitTokensOfCharacter(deps, campaignId, saved);
}

export async function emitTokenUpsert(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  token: Token,
  linkedSheet?: LinkedSheet | null,
  options: { moved?: boolean } = {},
): Promise<void> {
  if (
    deferView(deps, (ready) =>
      emitTokenUpsert(ready, campaignId, scene, token, linkedSheet, options),
    )
  )
    return;
  // Kierowca w fotelu (05.11): jego stany decydują, czy auto jedzie i czy
  // stoi rama pościgu — odświeżenie aut idzie stąd, bo tu kończy się każda
  // zmiana stanów. Przesunięcie stanów nie zmienia, a dryf rozsyła auta sam.
  if (!options.moved) await refreshChaseForDriver(deps, campaignId, scene, token);
  // Etap 79g2 (G2): status EMP zszedł (termin, „Minęła minuta”, „Cofnij”, ręka
  // MG) — chrom karty wraca. Tu, bo tu kończy się każda zmiana stanów figury.
  if (!options.moved) await releaseEmpOffOfToken(deps, campaignId, token);
  // Figura piesza na jezdni pościgu zostaje w tyle krokami zegara (28.11).
  if (scene.kind === 'chase' && token.sceneVehicleId === null) {
    nudgeChaseCoast(deps, campaignId, scene.id);
  }
  const linked = linkedSheet !== undefined ? linkedSheet : await loadLinkedSheet(deps, token);
  // Only an upsert that moved the token may move it at the clients (#47).
  const moved = options.moved ? { moved: true as const } : {};
  const privatePayload: TokenUpsertBroadcast = {
    token: toTokenView(token, true, linked, scene),
    ...moved,
  };

  if (!scene.active) {
    deps.io.to(sceneRoom(scene.id)).emit('token:upsert', privatePayload);
    return;
  }
  if (token.hidden) {
    deps.io.to(gmRoom(campaignId)).emit('token:upsert', privatePayload);
    // Zauważona (58d): każdy z tych, którzy ją widzą, dostaje własną listę —
    // mgła i ściany dalej mogą ją przed nim chować.
    // Przejęta w Sieci (70b): operator też dostaje własną listę.
    if (
      readTokenSightings(token.sightings).users.length > 0 ||
      ((await seizedGrantOf(deps.ctx.prisma, campaignId, token.id))?.operatorIds.size ?? 0) > 0
    ) {
      await emitSceneTokensToPlayers(deps, campaignId, scene);
    }
    return;
  }

  // Both owners see the private view; a player owning the sheet but not the
  // token (or the other way round) still gets exactly one copy.
  const privateUserIds = controllerIds(token, linked);

  // Fotel auta poza pościgiem (66c): jak figura w mgle — MG i ci, którzy ją
  // prowadzą. Przejście auta w ten stan i z powrotem odświeża listy graczy
  // (`driftChaseRound`, `chase:restore`).
  if (scene.kind === 'chase' && (await seatedOffstage(deps.ctx.prisma, token))) {
    deps.io.to(gmRoom(campaignId)).emit('token:upsert', privatePayload);
    for (const userId of privateUserIds) {
      await emitToCampaignUser(deps.io, campaignId, userId, 'token:upsert', privatePayload);
    }
    return;
  }

  // On a dynamic scene the audience cannot be a room at all: every player has
  // a different field of view, so „who may see this token?" has a different
  // answer per socket. The GM and the controllers get the token directly and
  // everybody else gets their own filtered list — which is the one code path
  // that already knows how to answer that question per viewer.
  if (
    usesDynamicVision(scene) ||
    (await deps.ctx.prisma.wall.count({
      where: { sceneId: scene.id, hidesFigures: true, kind: { in: ['barrier', 'gate'] } },
    })) > 0
  ) {
    deps.io.to(gmRoom(campaignId)).emit('token:upsert', privatePayload);
    // Any of these can change what somebody *sees*, not just what they see of
    // this token: a new owner, a different sight range, a token appearing at
    // all. Recomputing every viewer is a raycast apiece and removes a whole
    // class of „the map went dark and stayed dark" bugs.
    await emitVisionToPlayers(deps, campaignId, scene);
    await emitSceneTokensToPlayers(deps, campaignId, scene);
    return;
  }

  // Standing in unrevealed fog is the same kind of secret as `hidden`, except
  // the people controlling the token keep it (stage 17). „Oczy drużyny" (etap
  // 45) zostają przy całej drużynie — jak w `concealedFrom`.
  const fog = await fetchFogState(deps.ctx.prisma, scene);
  if (
    fog.enabled &&
    isTokenInFog(token, toGridScene(scene), fog) &&
    !sharesVision(token, linked, scene)
  ) {
    deps.io.to(gmRoom(campaignId)).emit('token:upsert', privatePayload);
    for (const userId of privateUserIds) {
      await emitToCampaignUser(deps.io, campaignId, userId, 'token:upsert', privatePayload);
    }
    return;
  }

  const room = campaignRoom(campaignId);
  const publicPayload: TokenUpsertBroadcast = {
    seq: deps.seqs.next(room),
    token: toTokenView(token, false, linked, scene),
    ...moved,
  };
  deps.io.to(room).emit('token:upsert', publicPayload);
  deps.io.to(gmRoom(campaignId)).emit('token:upsert', privatePayload);
  for (const userId of privateUserIds) {
    await emitToCampaignUser(deps.io, campaignId, userId, 'token:upsert', privatePayload);
  }
}

/**
 * Figury karty idą za jej nowym właścicielem (etap 45, błąd z diagnozy 08.10).
 *
 * `token:move` pyta `Token.ownerId`, a widok i wzrok pytają także właściciela
 * karty — więc figura postawiona przed przypisaniem karty graczowi (albo karta
 * przekazana innemu) była „jego" do patrzenia, a nie do chodzenia. Przepisuje
 * tylko figury bez właściciela albo z poprzednim właścicielem karty: figura,
 * którą MG ręcznie dał komuś trzeciemu, zostaje przy nim. Potem listy figur
 * i wzrok graczy na scenach tych figur.
 */
export async function moveCharacterTokensToOwner(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
  previousOwnerId: string | null,
  nextOwnerId: string | null,
): Promise<void> {
  if (previousOwnerId === nextOwnerId) return;
  const tokens = await deps.ctx.prisma.token.findMany({
    where: {
      characterId,
      scene: { campaignId },
      OR: [{ ownerId: null }, ...(previousOwnerId ? [{ ownerId: previousOwnerId }] : [])],
    },
    include: { scene: true },
  });
  if (tokens.length === 0) return;
  await deps.ctx.prisma.token.updateMany({
    where: { id: { in: tokens.map((token) => token.id) } },
    data: { ownerId: nextOwnerId },
  });
  const scenes = new Map(tokens.map((token) => [token.scene.id, token.scene]));
  for (const scene of scenes.values()) {
    await emitSceneTokensToPlayers(deps, campaignId, scene);
    await emitVisionToPlayers(deps, campaignId, scene);
  }
}

/**
 * Refreshes every token bound to a character — called after a sheet change so
 * the map's HP bars follow the sheet (stage 08: the sheet is the source of
 * truth). Cheap: one query, then the usual per-token emissions.
 *
 * It also keeps the wound statuses in step with the HP (stage 15). Doing it
 * here means every path that changes a sheet — damage, the token menu's ±5,
 * a manual edit — ends with the right badges on the map, without each caller
 * remembering to ask.
 */
export async function emitTokensOfCharacter(
  deps: RealtimeDeps,
  campaignId: string,
  character: Character,
): Promise<void> {
  const tokens = await deps.ctx.prisma.token.findMany({
    where: { characterId: character.id },
    include: { scene: true },
  });
  const linked = toLinkedSheet(character, deps.ctx.cpred);
  for (const row of tokens) {
    const { scene, ...token } = row;
    if (scene.campaignId !== campaignId) continue;
    const wounded = await syncWoundStatuses(deps, token as Token, linked.hp);
    const synced = await syncSheetLight(deps, wounded, linked.light);
    await emitTokenUpsert(deps, campaignId, scene, synced, linked);
  }
}

/**
 * Re-emits the given tokens as they are now — used after a character is
 * deleted, when the DB has already unlinked them (SetNull) and their bars
 * fall back to the token's own HP.
 */
export async function emitTokensById(
  deps: RealtimeDeps,
  campaignId: string,
  tokenIds: string[],
  options: { moved?: boolean } = {},
): Promise<void> {
  if (tokenIds.length === 0) return;
  const tokens = await deps.ctx.prisma.token.findMany({
    where: { id: { in: tokenIds } },
    include: { scene: true },
  });
  for (const row of tokens) {
    const { scene, ...token } = row;
    if (scene.campaignId !== campaignId) continue;
    await emitTokenUpsert(deps, campaignId, scene, token as Token, undefined, options);
  }
}

/** Emits a token removal — also used to pull a freshly hidden token from players. */
export function emitTokenDelete(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  tokenId: string,
  /** `true` — cały stół; lista — MG i te konta (ukryta figura zauważona, 58d). */
  wasVisibleToPlayers: boolean | readonly string[],
): void {
  if (!scene.active) {
    const payload: TokenDeleteBroadcast = { sceneId: scene.id, tokenId };
    deps.io.to(sceneRoom(scene.id)).emit('token:delete', payload);
    return;
  }
  if (wasVisibleToPlayers === true) {
    const room = campaignRoom(campaignId);
    const payload: TokenDeleteBroadcast = { seq: deps.seqs.next(room), sceneId: scene.id, tokenId };
    deps.io.to(room).emit('token:delete', payload);
  } else {
    const payload: TokenDeleteBroadcast = { sceneId: scene.id, tokenId };
    deps.io.to(gmRoom(campaignId)).emit('token:delete', payload);
    for (const userId of wasVisibleToPlayers || []) {
      void emitToCampaignUser(deps.io, campaignId, userId, 'token:delete', payload);
    }
  }
  // Figura skasowana albo schowana przez MG znika też z termowizji (etap 75b):
  // jej plama nie jechała w liście figur, więc `token:delete` jej nie zabierze.
  void emitThermalToPlayers(deps, campaignId, scene).catch((error: unknown) => {
    deps.log.warn({ err: error, sceneId: scene.id }, 'thermal refresh after token delete failed');
  });
}

/** Komu znika kasowana figura: całemu stołowi albo tym, którzy ją zauważyli (58d). */
export function deleteAudience(token: Pick<Token, 'hidden' | 'sightings'>): true | string[] {
  return token.hidden ? readTokenSightings(token.sightings).users : true;
}
