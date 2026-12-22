import type {
  CpredAmmoProfile,
  CpredCharacterData,
  ResolvedWeapon,
  SessionUser,
  WeaponReloadPayload,
} from '@vtt/shared';
import {
  CPRED_ACTION_RELOAD,
  ammoFitsWeapon,
  cpredAmmoLoadable,
  cpredReloadSound,
  cpredRowWeapon,
  isWeaponEntry,
  parseCharacterData,
  resolveWeapon,
} from '@vtt/shared';
import type { Character } from '../../generated/prisma/client.js';
import { SHEET_STATIST_WEAPON_ROW_ID } from '../../sheets.js';
import { planStockReload } from '../ammo-stock.js';
import { requireFigureSheet, resolveStatistToken } from '../attacks/shooter.js';
import { requireTurnSpend } from '../combat-actions.js';
import { requireCampaignId } from '../combat-rows.js';
import { buildCompendiumSync } from '../compendium.js';
import { emitMapFx, fxCentre } from '../fx.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from '../registry.js';
import { requireRollableCharacter } from '../rolls/roller.js';
import { emitTokensById } from '../tokens.js';
import { ammoLookup, resolveWeaponRow, saveWeaponRow } from './rows.js';

/**
 * Przeładowanie (etap 92j): broń na karcie, broń podwieszona i figura prowadzona
 * żetonem.
 */

/**
 * Charges an Action to whichever token the character is playing on the scene
 * this socket is looking at. Outside a running fight — and for a character with
 * no token on that scene — there is no budget to charge and nothing happens.
 */
export async function spendCharacterAction(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string | null,
  character: Character,
  user: SessionUser,
  actionId: string = CPRED_ACTION_RELOAD,
  options: { actionName?: string; note?: string } = {},
): Promise<void> {
  if (!sceneId) return;
  const scene = await deps.ctx.prisma.scene.findUnique({ where: { id: sceneId } });
  if (!scene || scene.campaignId !== campaignId) return;
  const token = await deps.ctx.prisma.token.findFirst({
    where: { characterId: character.id, sceneId },
  });
  if (!token) return;
  await requireTurnSpend(
    deps,
    campaignId,
    scene,
    token.id,
    { kind: 'action', actionId },
    user,
    actionId,
    options,
  );
}

/**
 * Reloading: an Action at the table, one click here — and since stage 16g also
 * the one way the round in the magazine changes.
 *
 * Both halves are the same event because at the table they are the same motion:
 * „żeby zmienić nabój, trzeba przeładować". A change therefore costs an Action
 * in a fight even when the magazine was full, and costs nothing outside one,
 * where `spendCharacterAction` finds no budget to charge.
 */
export const weaponReloadEvent = defineEvent<WeaponReloadPayload, { ammo: number }>({
  name: 'weapon:reload',
  handler: async ({ deps, socket, user, payload }) =>
    performWeaponReload(deps, {
      campaignId: requireCampaignId(socket.data),
      user,
      sceneId: socket.data.viewedSceneId,
      payload,
    }),
});

/** One reload, socket-free — see `performAttackRoll` for why it is split out. */
export async function performWeaponReload(
  deps: RealtimeDeps,
  options: {
    campaignId: string;
    user: SessionUser;
    /** Scene the Action is booked on; decides which fight charges for it. */
    sceneId: string | null;
    payload: WeaponReloadPayload | undefined;
  },
): Promise<{ ammo: number }> {
  {
    const { campaignId, user, sceneId, payload } = options;
    // A statist reloads too (29.08). Its magazine lives in the profile column
    // rather than in a sheet row, which is the whole of the difference — the
    // Action is booked the same way, the sound plays the same way, and „żeby
    // zmienić nabój, trzeba przeładować" is enforced the same way.
    if (!payload?.characterId) {
      return performFigureReload(deps, { campaignId, user, sceneId, payload });
    }
    const character = await requireRollableCharacter(deps, campaignId, user, payload?.characterId);
    const registry = deps.ctx.cpred;
    const data = parseCharacterData(character.data, registry);
    const row = data.weapons.find((weapon) => weapon.id === payload?.weaponRowId);
    if (!row) throw new RealtimeError('UNKNOWN_WEAPON');

    // Stage 31: refilling what is bolted on rather than the gun. Its own
    // magazine, its own Action — and since 02.09 its own choice of round, for
    // the reason the host row has one: „Amunicja dymna" is fired from a Grenade
    // Launcher, and the launcher on this sheet is usually the underbarrel.
    if (typeof payload?.attachmentId === 'string') {
      return reloadAttachment(deps, {
        campaignId,
        user,
        sceneId,
        character,
        data,
        row,
        attachmentId: payload.attachmentId,
        ammoId: payload?.ammoId,
      });
    }

    // What is being loaded: an id, „ordinary" (null), or „leave it alone".
    const requested = await requireLoadableAmmo(deps, campaignId, row, payload?.ammoId);
    // Zwykłe przeładowanie niepełnego magazynka broni egzotycznej: niestandardowe
    // naboje sprzed 16.12 wolno dostrzelać, ale nowych już nie ma (s. 347).
    const spent =
      requested === undefined && row.ammoCurrent < row.ammoMax
        ? await resolveWeaponRow(deps, campaignId, data, row.id)
        : null;
    const runOut =
      spent?.resolved?.exotic === true &&
      spent.ammo !== null &&
      !cpredAmmoLoadable(spent.ammo, spent.resolved);
    const kept = runOut ? undefined : row.ammoId;
    const nextAmmoId = requested === undefined ? kept : (requested?.id ?? undefined);
    const changing = nextAmmoId !== row.ammoId;

    if (row.ammoMax <= 0) {
      // Nothing to refill. A weapon whose rounds the rules do not count (a bow)
      // still gets to swap what it shoots — that is a choice of arrow, not a
      // magazine change, so it is free and needs no Action.
      if (!changing) throw new RealtimeError('WEAPON_HAS_NO_MAGAZINE');
      await saveWeaponRow(deps, campaignId, character, data, row.id, {
        ...(nextAmmoId ? { ammoId: nextAmmoId } : { ammoId: undefined }),
      });
      return { ammo: row.ammoCurrent };
    }
    // A full magazine costs nothing: the click was a misfire, not an Action.
    // Unless the round is changing — then the full magazine comes out.
    if (row.ammoCurrent >= row.ammoMax && !changing) return { ammo: row.ammoCurrent };

    // Etap 46c: granatnik i wyrzutnia ładują z zapasu — tyle, ile jest, a przy
    // zmianie rodzaju stare sztuki wracają do ekwipunku. Bez nich `NO_AMMO`
    // pada tutaj, przed Akcją. Broń „bez dna” (kule, śrut, strzały — 23.10)
    // dostaje `null` i pełny magazynek.
    const { resolved } = await resolveWeaponRow(deps, campaignId, data, row.id);
    const stock = await planStockReload(deps, campaignId, data, {
      weapon: resolved,
      printedCalibre: row.ammoType,
      capacity: row.ammoMax,
      loaded: { count: row.ammoCurrent, ...(row.ammoId ? { ammoId: row.ammoId } : {}) },
      ...(nextAmmoId ? { nextAmmoId } : {}),
    });
    const loaded = stock ? stock.count : row.ammoMax;

    // „Przeładowanie — Załadowujesz magazynek do pełna" is an Action (s. 169).
    // Unlike an attack it produces no card of its own, so the chat line is the
    // only trace the table gets — hence not silent.
    await spendCharacterAction(deps, campaignId, sceneId, character, user);

    await saveWeaponRow(
      deps,
      campaignId,
      character,
      data,
      row.id,
      {
        ammoCurrent: loaded,
        ...(changing ? (nextAmmoId ? { ammoId: nextAmmoId } : { ammoId: undefined }) : {}),
      },
      stock ? { gear: stock.gear } : undefined,
    );
    // A magazine going in is the one non-attack sound the map plays, and it
    // earns it: „he is reloading" is the whole reason the other side breaks
    // cover. No card to wait for — a reload writes a plain chat line, not a
    // roll — so it goes off at once.
    await emitReloadMapFx(deps, campaignId, sceneId, character, data, row.id);
    return { ammo: loaded };
  }
}

/**
 * Refilling the weapon somebody bolted under the barrel (stage 31).
 *
 * The host's magazine is not touched, which is the whole reason the underbarrel
 * carries one of its own — and an attachment that holds nothing (a bayonet)
 * refuses with the same code a bow gets, because the answer is the same: there
 * is no magazine here to fill.
 *
 * Which round goes in is chosen here too (02.09), by the same bargain the host
 * row strikes: „żeby zmienić nabój, trzeba przeładować", so a swap books the
 * Action even when the launcher was already loaded. Without it the underbarrel
 * was wired to ordinary ammunition and the smoke round had no barrel to leave.
 */
async function reloadAttachment(
  deps: RealtimeDeps,
  options: {
    campaignId: string;
    user: SessionUser;
    sceneId: string | null;
    character: Character;
    data: CpredCharacterData;
    row: CpredCharacterData['weapons'][number];
    attachmentId: string;
    /** Round to load; `null` is ordinary, `undefined` leaves it alone. */
    ammoId?: unknown;
  },
): Promise<{ ammo: number }> {
  const { campaignId, user, sceneId, character, data, row, attachmentId } = options;
  const weapon = await resolveWeaponRow(deps, campaignId, data, row.id, attachmentId);
  const fitted = weapon.attachments.find((entry) => entry.id === attachmentId);
  if (!fitted || !weapon.secondary) throw new RealtimeError('UNKNOWN_ATTACHMENT');
  const capacity = weapon.secondary.magazine ?? 0;
  if (capacity <= 0) throw new RealtimeError('WEAPON_HAS_NO_MAGAZINE');

  // Judged against the *bolted-on* weapon, not the gun holding it: a rifle round
  // does not fit the launcher under it, and neither does the launcher's grenade
  // fit the rifle.
  const requested = await requireLoadableAmmo(deps, campaignId, row, options.ammoId, {
    resolved: weapon.secondary,
  });
  const current = row.attachmentAmmoId?.[attachmentId];
  const nextAmmoId = requested === undefined ? current : (requested?.id ?? undefined);
  const changing = nextAmmoId !== current;

  const loaded = row.attachmentAmmo?.[attachmentId] ?? capacity;
  // A full magazine costs nothing — unless the round is changing, and then the
  // full magazine comes out, exactly as it does on the host row.
  if (loaded >= capacity && !changing) return { ammo: loaded };

  // Etap 46c: granatnik podwieszany bierze granaty z tego samego zapasu, co
  // granat rzucany i granatnik — kaliber jest broni doczepionej, nie nosiciela.
  const stock = await planStockReload(deps, campaignId, data, {
    weapon: weapon.secondary,
    capacity,
    loaded: { count: loaded, ...(current ? { ammoId: current } : {}) },
    ...(nextAmmoId ? { nextAmmoId } : {}),
  });
  const filled = stock ? stock.count : capacity;

  const attachmentAmmoId = { ...(row.attachmentAmmoId ?? {}) };
  if (nextAmmoId) attachmentAmmoId[attachmentId] = nextAmmoId;
  else delete attachmentAmmoId[attachmentId];

  await spendCharacterAction(deps, campaignId, sceneId, character, user);
  await saveWeaponRow(
    deps,
    campaignId,
    character,
    data,
    row.id,
    {
      attachmentAmmo: { ...(row.attachmentAmmo ?? {}), [attachmentId]: filled },
      attachmentAmmoId,
    },
    stock ? { gear: stock.gear } : undefined,
  );
  await emitReloadMapFx(deps, campaignId, sceneId, character, data, row.id);
  return { ammo: filled };
}

/**
 * Przeładowanie figury prowadzonej przez żeton (29.08, przepisane w 38a).
 *
 * Do 38a magazynek statysty był dwiema liczbami w kolumnie JSON żetonu, więc
 * zapis szedł przez `token.update`; od 38a to zwykły wiersz broni na karcie
 * i zapis jest ten sam, co u gracza. Zostaje jedna różnica, i jest nią
 * uprawnienie: tę figurę prowadzi się żetonem, nie kartą.
 *
 * Zmiany rodzaju amunicji nadal się tu nie oferuje: broń wpisana szybkim
 * edytorem nie niesie `ammoId`, więc nie ma na co zmieniać.
 */
async function performFigureReload(
  deps: RealtimeDeps,
  options: {
    campaignId: string;
    user: SessionUser;
    sceneId: string | null;
    payload: WeaponReloadPayload | undefined;
  },
): Promise<{ ammo: number }> {
  const { campaignId, user, sceneId, payload } = options;
  if (!sceneId) throw new RealtimeError('NO_SCENE');
  const token = await resolveStatistToken(
    deps,
    campaignId,
    user,
    sceneId,
    payload?.attackerTokenId,
  );
  const { character, data } = await requireFigureSheet(deps, campaignId, deps.ctx.cpred, token);
  if (payload?.weaponRowId !== SHEET_STATIST_WEAPON_ROW_ID) {
    throw new RealtimeError('UNKNOWN_WEAPON');
  }
  const row = data.weapons.find((weapon) => weapon.id === SHEET_STATIST_WEAPON_ROW_ID);
  if (!row) throw new RealtimeError('UNKNOWN_WEAPON');
  if (row.ammoMax <= 0) throw new RealtimeError('WEAPON_HAS_NO_MAGAZINE');
  // A full magazine costs nothing: the click was a misfire, not an Action.
  if (row.ammoCurrent >= row.ammoMax) return { ammo: row.ammoCurrent };

  const scene = await deps.ctx.prisma.scene.findUnique({ where: { id: sceneId } });
  if (!scene || scene.campaignId !== campaignId) throw new RealtimeError('SCENE_NOT_FOUND');
  await requireTurnSpend(
    deps,
    campaignId,
    scene,
    token.id,
    { kind: 'action', actionId: CPRED_ACTION_RELOAD },
    user,
    CPRED_ACTION_RELOAD,
  );

  await saveWeaponRow(deps, campaignId, character, data, row.id, { ammoCurrent: row.ammoMax });
  await emitTokensById(deps, campaignId, [token.id]);

  // The same two beats or four the sheet path plays — which one depends on the
  // weapon, so the catalogue is opened for exactly that question.
  const { resolved } = await resolveWeaponRow(deps, campaignId, data, SHEET_STATIST_WEAPON_ROW_ID);
  await emitMapFx(deps, campaignId, scene, [
    { kind: 'spark', at: fxCentre(token, scene), sound: cpredReloadSound(resolved) },
  ]);
  return { ammo: row.ammoMax };
}

/**
 * The click of a fresh magazine, over whichever token this character is playing.
 *
 * Silent off the map on purpose: a reload done from the sheet with no token on
 * the viewed scene has nowhere to sound from, exactly as it has no Action to be
 * charged (`spendCharacterAction` takes the same way out).
 */
async function emitReloadMapFx(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string | null,
  character: Character,
  data: CpredCharacterData,
  weaponRowId: string,
): Promise<void> {
  if (!sceneId) return;
  const scene = await deps.ctx.prisma.scene.findUnique({ where: { id: sceneId } });
  if (!scene || scene.campaignId !== campaignId) return;
  const token = await deps.ctx.prisma.token.findFirst({
    where: { characterId: character.id, sceneId },
  });
  if (!token) return;
  // Which magazine went in: a handgun's two beats or a long arm's four. The
  // catalogue is only opened once there is a token to sound from — a reload
  // done off the map costs nothing and looks nothing up.
  const { resolved } = await resolveWeaponRow(deps, campaignId, data, weaponRowId);
  await emitMapFx(deps, campaignId, scene, [
    { kind: 'spark', at: fxCentre(token, scene), sound: cpredReloadSound(resolved) },
  ]);
}

/**
 * The round the client asked for, proven to exist and to fit this weapon.
 *
 * `undefined` means the request said nothing about ammunition (a plain reload);
 * `null` means ordinary ammunition, which has no catalogue row.
 */
async function requireLoadableAmmo(
  deps: RealtimeDeps,
  campaignId: string,
  row: CpredCharacterData['weapons'][number],
  ammoId: unknown,
  /**
   * Weapon the round has to fit, when it is not the row's own (02.09): reloading
   * the underbarrel judges the round against the launcher, never against the
   * rifle carrying it.
   */
  against?: { resolved: ResolvedWeapon | null },
): Promise<CpredAmmoProfile | null | undefined> {
  if (ammoId === undefined) return undefined;
  if (ammoId === null || ammoId === '') return null;
  if (typeof ammoId !== 'string') throw new RealtimeError('BAD_REQUEST');

  const compendium = await buildCompendiumSync(deps, campaignId);
  const ammo = ammoLookup(compendium.entries)(ammoId);
  if (!ammo) throw new RealtimeError('UNKNOWN_AMMO');

  let resolved: ResolvedWeapon | null;
  if (against) {
    resolved = against.resolved;
  } else {
    const entry = row.compendiumId
      ? compendium.entries.find((candidate) => candidate.id === row.compendiumId)
      : undefined;
    const weaponTypeById = new Map(compendium.weaponTypes.map((type) => [type.id, type]));
    resolved =
      entry && isWeaponEntry(entry)
        ? cpredRowWeapon(resolveWeapon(entry, { weaponTypeById }), row)
        : null;
  }
  // The same test the planner would apply — said now, so nobody discovers it
  // with a target already picked out.
  if (!ammoFitsWeapon(ammo, resolved)) throw new RealtimeError('AMMO_MISMATCH');
  if (!cpredAmmoLoadable(ammo, resolved)) throw new RealtimeError('EXOTIC_AMMO_ONLY');
  return ammo;
}
