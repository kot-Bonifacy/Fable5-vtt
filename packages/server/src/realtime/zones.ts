import type {
  ChatMessageView,
  CombatActionLogEntry,
  CompendiumEntry,
  DefenseZoneClearPayload,
  DefenseZoneCreatePayload,
  DefenseZoneDeletePayload,
  DefenseZoneDisarmPayload,
  DefenseZoneDisarmResult,
  DefenseZoneFigurePayload,
  DefenseZoneFirePayload,
  DefenseZoneUpdatePayload,
  DefenseZoneView,
  ScenePoint,
  SessionUser,
} from '@vtt/shared';
import {
  CHECK_CALL_DV_MAX,
  CHECK_CALL_DV_MIN,
  CPRED_ACTION_NET,
  CPRED_MELEE_REACH_M,
  ROLE_GM,
  ZONE_EXEMPT_MAX,
  ZONE_MAX_PER_SCENE,
  ZONE_NOTES_MAX,
  ZONE_SPOT_RANGE_M,
  cpredTrapDisarmDv,
  cpredTrapDisarmOpening,
  cpredTrapDisarmOutcome,
  cpredTrapDisarmTried,
  distanceToRect,
  isNetDefenseEntry,
  isPointInRect,
  metresPerPixel,
  netDefenseActs,
  netDefenseFigureGlyph,
  netDefenseTrigger,
  netDeviceStateOf,
  netSceneZoneDeviceId,
  NET_SCENE_ZONE_DEVICE_PREFIX,
  snapTokenPosition,
  readNetRuntime,
  sanitizeZoneName,
  sanitizeZoneRect,
  segmentCrossesRect,
  tokenCentre,
  tokenTableName,
  zoneStanding,
  rectSeenAlongPath,
  rectSeenFrom,
  zoneWithinReachOfPath,
} from '@vtt/shared';
import type { NetDefenseKind } from '@vtt/shared';
import type { DefenseZone as ZoneRow, Scene, Token } from '../generated/prisma/client.js';
import { SHEET_SLOWED_STATUS_ID, writeSheetStatusData } from '../sheets.js';
import { chatFigure, type ChatFigureRef } from './chat-figure.js';
import { buildCompendiumSync } from './compendium.js';
import {
  INCLUDE_CHAT_NAMES,
  broadcastChatMessage,
  deliverChatMessageTo,
  toChatMessageView,
} from './chat-io.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { rememberDeletion, scalarRow } from './undo-buffer.js';
import { emitCombatOfScene, loadCombat } from './combat.js';
import { requireCampaignScene, toSceneView } from './scenes.js';
import { fetchSightBlockers } from './walls-io.js';
import { toSnapScene } from './token-rows.js';
import { emitTokenUpsert, emitTokensById } from './tokens/emit.js';
import { adoptSceneDeviceLive, releaseSceneDevice } from './net-scene.js';
import { createCheckCall, type CheckFrame } from './checks.js';
import { campaignGmUser } from './campaign-gm.js';
import { toSessionUser } from '../auth/sessions.js';
import type { HiddenSpot } from './hidden-notice.js';
import { rollSecretPerception } from './rolls/situation.js';
import { campaignInCombat } from './combat-lock.js';
import { netSilencedTokenIds } from './net-control.js';
import { advanceGameTime } from './gametime.js';
import { requireOwnCharacter, tokensOf } from './inventory.js';
import {
  controllerOf,
  emplacementDown,
  fireZone,
  systemHand,
  type ZoneProfile,
} from './zone-effects.js';
import {
  emitZones,
  fetchSceneZones,
  readZoneDisarmTried,
  readZoneExempt,
  readZoneSightings,
  toZoneView,
  writeZoneSightings,
} from './zones-io.js';

/**
 * Defended zones on the map (stage 26f) — storage, switches and the hook that
 * makes one go off.
 *
 * The geometry lives in `@vtt/shared` (`zones.ts`), what a system *does* lives
 * on its compendium row (`CpredNetDefenseEffects`), and applying that is
 * `zone-effects.ts`. What is left here is the part only the server may be
 * trusted with:
 *
 *  - **the numbers come from the catalogue, never from the wire.** A placement
 *    names an entry and a rectangle; body points, Combat Value and the whole
 *    effect are read off the entry, exactly as a cover's body points are read
 *    off its preset in 16c;
 *  - **the trigger hangs on the one hook every walk already lands on.** Stage
 *    26b put the emergency disconnect in `performTokenMove`; a second place
 *    that means „a figure moved" is how the two drift apart;
 *  - **a hidden zone stays hidden by being absent**, and the Perception roll
 *    that reveals it happens here, on the server, once per character.
 */

function requireCampaignId(socketData: { campaign: { id: string } | null }): string {
  if (!socketData.campaign) throw new RealtimeError('NO_CAMPAIGN');
  return socketData.campaign.id;
}

/** Loads a zone row and proves it belongs to this campaign. */
async function requireCampaignZone(deps: RealtimeDeps, campaignId: string, zoneId: unknown) {
  if (typeof zoneId !== 'number' || !Number.isInteger(zoneId)) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const row = await deps.ctx.prisma.defenseZone.findUnique({
    where: { id: zoneId },
    include: { scene: true },
  });
  if (!row || row.scene.campaignId !== campaignId) throw new RealtimeError('ZONE_NOT_FOUND');
  return row;
}

/**
 * A DV the GM typed for one zone (spot or disarm): absent or null = the
 * entry's, anything outside the check-call range is a bad request.
 */
function zoneDvOf(raw: unknown): number | null {
  if (raw === undefined || raw === null) return null;
  if (
    typeof raw !== 'number' ||
    !Number.isInteger(raw) ||
    raw < CHECK_CALL_DV_MIN ||
    raw > CHECK_CALL_DV_MAX
  ) {
    throw new RealtimeError('BAD_REQUEST');
  }
  return raw;
}

/**
 * The catalogue row behind a zone, reduced to what the engine reads.
 *
 * Returns null for an entry that has gone missing — a zone whose row the GM
 * deleted stays on the map as a rectangle and does nothing, which is the same
 * bargain a weapon row with a dangling `compendiumId` has had since stage 07.
 */
export function zoneProfileOf(
  entries: readonly CompendiumEntry[],
  entryId: string,
):
  | (ZoneProfile & {
      defenseKind: NetDefenseKind;
      spotDv: number | undefined;
      hp: number | undefined;
      disableDv: number | undefined;
      disableMinutes: number | undefined;
    })
  | null {
  const entry = entries.find((row) => row.id === entryId);
  if (!entry || !isNetDefenseEntry(entry)) return null;
  return {
    name: entry.name,
    defenseKind: entry.defenseKind,
    effects: entry.effects,
    combatValue: entry.combatValue,
    spotDv: entry.spotDv,
    hp: entry.hp,
    disableDv: entry.disableDv,
    disableMinutes: entry.disableMinutes,
  };
}

// ─────────────────────────────── zdarzenia MG ───────────────────────────────

export const zoneCreateEvent = defineEvent<DefenseZoneCreatePayload, DefenseZoneView>({
  name: 'zone:create',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const scene = await requireCampaignScene(deps.ctx.prisma, campaignId, payload?.sceneId);
    const rect = sanitizeZoneRect({
      x: payload?.x,
      y: payload?.y,
      width: payload?.width,
      height: payload?.height,
    });
    if (!rect) throw new RealtimeError('BAD_REQUEST');
    if (typeof payload?.entryId !== 'string') throw new RealtimeError('BAD_REQUEST');

    const { entries } = await buildCompendiumSync(deps, campaignId);
    const profile = zoneProfileOf(entries, payload.entryId);
    if (!profile) throw new RealtimeError('ZONE_UNKNOWN_ENTRY');

    const stored = await deps.ctx.prisma.defenseZone.count({ where: { sceneId: scene.id } });
    if (stored >= ZONE_MAX_PER_SCENE) throw new RealtimeError('ZONE_LIMIT_REACHED');

    // PT od MG przy stawianiu (23.10) — brak pola zostawia PT wpisu.
    const spotDv = zoneDvOf(payload.spotDv);
    const disarmDv = zoneDvOf(payload.disarmDv);

    // Obszar straży figury urządzenia (etap 70d): prostokąt rysuje się z menu
    // wieżyczki albo drona, a strefa od razu strzela z tej figury.
    const guard = await guardFigureOf(deps, scene.id, payload.tokenId);

    // A system with a Perception DV is a trap and starts hidden; a turret bolted
    // to the ceiling is a machine everybody can see. The GM's toggle overrides
    // both, which is why the default is only a default.
    const hidden =
      typeof payload.hidden === 'boolean'
        ? payload.hidden
        : (spotDv ?? profile.spotDv) !== undefined;
    const hp = profile.hp ?? 0;

    const created = await deps.ctx.prisma.defenseZone.create({
      data: {
        sceneId: scene.id,
        entryId: payload.entryId,
        name: sanitizeZoneName(payload.name) ?? profile.name,
        ...rect,
        hidden,
        // PW obszaru straży liczy figura (etap 51) — do niej się strzela.
        hpMax: guard ? 0 : hp,
        hpCurrent: guard ? 0 : hp,
        spotDv,
        disarmDv,
        ...(guard ? { tokenId: guard.id } : {}),
      },
    });
    if (guard) await giveFigureEntryHp(deps, campaignId, scene, guard, hp);
    await emitZones(deps, campaignId, scene.id);
    // System środowiskowy wchodzi do Sieci ze sceny sam (70d) — od razu, gdy
    // na scenie trwa run.
    if (!guard && profile.defenseKind === 'environment') {
      await adoptSceneDeviceLive(deps, campaignId, scene.id);
    }
    return toZoneView(created, true, false);
  },
});

export const zoneUpdateEvent = defineEvent<DefenseZoneUpdatePayload, DefenseZoneView>({
  name: 'zone:update',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const row = await requireCampaignZone(deps, campaignId, payload?.zoneId);
    const patch = payload?.patch;
    if (typeof patch !== 'object' || patch === null) throw new RealtimeError('BAD_REQUEST');

    const data: Record<string, unknown> = {};

    if (
      patch.x !== undefined ||
      patch.y !== undefined ||
      patch.width !== undefined ||
      patch.height !== undefined
    ) {
      const rect = sanitizeZoneRect({
        x: patch.x ?? row.x,
        y: patch.y ?? row.y,
        width: patch.width ?? row.width,
        height: patch.height ?? row.height,
      });
      if (!rect) throw new RealtimeError('BAD_REQUEST');
      Object.assign(data, rect);
    }

    if (patch.name !== undefined) {
      const name = sanitizeZoneName(patch.name);
      if (!name) throw new RealtimeError('BAD_REQUEST');
      data.name = name;
    }
    if (typeof patch.armed === 'boolean') data.armed = patch.armed;
    if (typeof patch.hidden === 'boolean') data.hidden = patch.hidden;
    if (patch.hpCurrent !== undefined) {
      if (typeof patch.hpCurrent !== 'number' || !Number.isInteger(patch.hpCurrent)) {
        throw new RealtimeError('BAD_REQUEST');
      }
      data.hpCurrent = Math.max(0, Math.min(patch.hpCurrent, row.hpMax));
    }
    if (patch.exempt !== undefined) {
      if (!Array.isArray(patch.exempt)) throw new RealtimeError('BAD_REQUEST');
      const ids = patch.exempt
        .filter((id): id is string => typeof id === 'string')
        .slice(0, ZONE_EXEMPT_MAX);
      data.exempt = JSON.stringify([...new Set(ids)]);
    }
    if (patch.tokenId !== undefined) {
      data.tokenId = patch.tokenId || null;
      // Stanowisko z figurą liczy PW na figurze (etap 51) — do niej się
      // strzela, a dwa liczniki jednej wieżyczki rozjeżdżały się przy pierwszym
      // trafieniu. Odpięcie oddaje strefie PW z wpisu.
      const { entries } = await buildCompendiumSync(deps, campaignId);
      const profile = zoneProfileOf(entries, row.entryId);
      if (profile?.effects?.fires) {
        const hp = data.tokenId ? 0 : (profile.hp ?? 0);
        data.hpMax = hp;
        data.hpCurrent = hp;
      }
    }
    if (patch.architectureId !== undefined) data.architectureId = patch.architectureId || null;
    if (patch.floorId !== undefined) data.floorId = patch.floorId || null;
    if (patch.deviceId !== undefined) data.deviceId = patch.deviceId || null;
    if (patch.notes !== undefined) {
      if (typeof patch.notes !== 'string') throw new RealtimeError('BAD_REQUEST');
      data.notes = patch.notes.slice(0, ZONE_NOTES_MAX);
    }
    // Etap 58b: PT rozbrojenia na tej strefie (null — wraca PT wpisu) i „Pozwól
    // spróbować znowu”, które zeruje listę nieudanych prób.
    if (patch.disarmDv !== undefined) data.disarmDv = zoneDvOf(patch.disarmDv);
    // PT Percepcji tej strefy (23.10) — null wraca do PT wpisu.
    if (patch.spotDv !== undefined) data.spotDv = zoneDvOf(patch.spotDv);
    if (patch.resetDisarmTries === true) data.disarmTried = '[]';
    // „Poza Siecią” (etap 70d): strefa schodzi z Sieci ze sceny albo do niej wraca.
    if (patch.netExcluded !== undefined) {
      if (typeof patch.netExcluded !== 'boolean') throw new RealtimeError('BAD_REQUEST');
      data.netExcluded = patch.netExcluded;
    }

    if (Object.keys(data).length === 0) return toZoneView(row, true, false);
    const updated = await deps.ctx.prisma.defenseZone.update({ where: { id: row.id }, data });
    await emitZones(deps, campaignId, row.sceneId);
    // Rozbrojona albo rozstrzelana pułapka nie ma już czym zająć swojej Tury.
    const dead = updated.hpMax > 0 && updated.hpCurrent <= 0;
    if (!updated.armed || dead) await dropZoneFromQueue(deps, campaignId, row.sceneId, row.id);
    if (dead && row.hpCurrent > 0) {
      await releaseDrainOnDestroyed(deps, campaignId, row.sceneId, row.id);
    }
    if (updated.netExcluded && !row.netExcluded) {
      await releaseSceneDevice(
        deps,
        campaignId,
        sceneZoneDevice(row) ?? netSceneZoneDeviceId(row.id),
        row.id,
      );
    } else if (!updated.netExcluded && row.netExcluded) {
      await adoptSceneDeviceLive(deps, campaignId, row.sceneId);
    }
    return toZoneView(updated, true, false);
  },
});

export const zoneDeleteEvent = defineEvent<DefenseZoneDeletePayload>({
  name: 'zone:delete',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const row = await requireCampaignZone(deps, campaignId, payload?.zoneId);
    rememberDeletion({
      campaignId,
      userId: user.id,
      sceneId: row.sceneId,
      kind: 'zone',
      rows: [scalarRow(row)],
    });
    await deps.ctx.prisma.defenseZone.delete({ where: { id: row.id } });
    await emitZones(deps, campaignId, row.sceneId);
    await dropZoneFromQueue(deps, campaignId, row.sceneId, row.id);
    const device = sceneZoneDevice(row);
    if (device) await releaseSceneDevice(deps, campaignId, device);
  },
});

export const zoneClearEvent = defineEvent<DefenseZoneClearPayload>({
  name: 'zone:clear',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const scene = await requireCampaignScene(deps.ctx.prisma, campaignId, payload?.sceneId);
    // Całe wiersze, nie same id: kosz odkłada je jako jedną pozycję cofania
    // (etap 27k), a strefa niesie PW, uzbrojenie i listę zwolnionych z pułapki.
    const doomed = await deps.ctx.prisma.defenseZone.findMany({ where: { sceneId: scene.id } });
    rememberDeletion({
      campaignId,
      userId: user.id,
      sceneId: scene.id,
      kind: 'zone',
      rows: doomed.map(scalarRow),
    });
    await deps.ctx.prisma.defenseZone.deleteMany({ where: { sceneId: scene.id } });
    await emitZones(deps, campaignId, scene.id);
    await dropSceneZonesFromQueue(
      deps,
      campaignId,
      scene,
      doomed.map((z) => z.id),
    );
    for (const zone of doomed) {
      const device = sceneZoneDevice(zone);
      if (device) await releaseSceneDevice(deps, campaignId, device);
    }
  },
});

/**
 * „Postaw figurę urządzenia” (etap 70d) na starej strefie drona albo
 * stanowiska, na której nic nie stoi: figura z ikoną (`netDefenseFigureGlyph`)
 * staje na środku strefy, strefa ją przypina, a PW strefy przechodzą na figurę
 * — od 70d urządzenie to zawsze figura, a prostokąt to jej obszar straży.
 */
export const zoneFigureEvent = defineEvent<DefenseZoneFigurePayload, DefenseZoneView>({
  name: 'zone:figure',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const row = await requireCampaignZone(deps, campaignId, payload?.zoneId);
    if (row.tokenId) throw new RealtimeError('ZONE_HAS_FIGURE');
    const { entries } = await buildCompendiumSync(deps, campaignId);
    const profile = zoneProfileOf(entries, row.entryId);
    if (!profile) throw new RealtimeError('ZONE_UNKNOWN_ENTRY');
    const glyph = netDefenseFigureGlyph({ defenseKind: profile.defenseKind, name: profile.name });
    if (!glyph) throw new RealtimeError('ZONE_NO_FIGURE_KIND');

    const scene = row.scene;
    const hp = row.hpMax > 0 ? { current: row.hpCurrent, max: row.hpMax } : null;
    const entryHp = profile.hp ?? 0;
    const bodyPoints = hp ?? (entryHp > 0 ? { current: entryHp, max: entryHp } : null);
    const { x, y } = snapTokenPosition(
      row.x + row.width / 2 - scene.gridSizePx / 2,
      row.y + row.height / 2 - scene.gridSizePx / 2,
      1,
      toSnapScene(scene),
    );
    const token = await deps.ctx.prisma.token.create({
      data: {
        sceneId: scene.id,
        name: row.name,
        glyph,
        x,
        y,
        size: 1,
        hidden: row.hidden,
        hpCurrent: bodyPoints?.current ?? null,
        hpMax: bodyPoints?.max ?? null,
      },
    });
    const updated = await deps.ctx.prisma.defenseZone.update({
      where: { id: row.id },
      data: { tokenId: token.id, hpMax: 0, hpCurrent: 0 },
    });
    await emitTokenUpsert(deps, campaignId, scene, token, null);
    await emitZones(deps, campaignId, row.sceneId);
    await adoptSceneDeviceLive(deps, campaignId, scene.id, glyph);
    return toZoneView(updated, true, false);
  },
});

/**
 * Urządzenie Sieci ze sceny, które wiąże tę strefę (70d) — id `zone-…`. Po
 * wczytaniu kampanii strefa ma nowy numer, a urządzenie stary, więc liczy się
 * przedrostek, nie równość z `netSceneZoneDeviceId(row.id)`. Urządzenia z edytora
 * MG (#33) mają inne id i zostają w spokoju.
 */
function sceneZoneDevice(row: Pick<ZoneRow, 'deviceId'>): string | null {
  return row.deviceId?.startsWith(NET_SCENE_ZONE_DEVICE_PREFIX) ? row.deviceId : null;
}

/**
 * Figura, której obszar straży MG rysuje (`zone:create` z `tokenId`, 70d) —
 * na tej samej scenie, bez karty pojemnika. Brak pola — zwykła strefa.
 */
async function guardFigureOf(
  deps: RealtimeDeps,
  sceneId: string,
  raw: unknown,
): Promise<Token | null> {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') throw new RealtimeError('BAD_REQUEST');
  const token = await deps.ctx.prisma.token.findUnique({ where: { id: raw } });
  if (!token || token.sceneId !== sceneId) throw new RealtimeError('TOKEN_NOT_FOUND');
  return token;
}

/**
 * Figura obszaru straży bez żadnych PW dostaje PW wpisu (70d) — od 51 to ona
 * jest celem i to jej PW mówią, czy stanowisko stoi. Figura z kartą albo
 * z własnym paskiem zostaje przy swoich.
 */
async function giveFigureEntryHp(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  token: Token,
  hp: number,
): Promise<void> {
  if (hp <= 0 || token.characterId || token.hpMax !== null) return;
  const updated = await deps.ctx.prisma.token.update({
    where: { id: token.id },
    data: { hpCurrent: hp, hpMax: hp },
  });
  await emitTokenUpsert(deps, campaignId, scene, updated, null);
}

/**
 * „Odpal system" and „Tura systemu" — the GM's own hand on the trigger.
 *
 * The same button covers both because they are the same act: everybody standing
 * inside takes what the system has to give. The lift full of sleeping gas
 * („Pułapka zajmuje pierwsze miejsce w Kolejce Inicjatywy", s. 216) is exactly
 * this button pressed on the trap's Turn.
 */
export const zoneFireEvent = defineEvent<DefenseZoneFirePayload, { summary: string }>({
  name: 'zone:fire',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const row = await requireCampaignZone(deps, campaignId, payload?.zoneId);
    const scene = row.scene;
    const { entries } = await buildCompendiumSync(deps, campaignId);
    const profile = zoneProfileOf(entries, row.entryId);
    if (!profile) throw new RealtimeError('ZONE_UNKNOWN_ENTRY');
    if (!netDefenseActs(profile.effects)) throw new RealtimeError('ZONE_NO_EFFECT');

    const inside = await tokensInsideZone(deps, scene, row);
    const targets =
      typeof payload?.tokenId === 'string'
        ? inside.filter((token) => token.id === payload.tokenId)
        : inside;
    if (targets.length === 0) throw new RealtimeError('ZONE_NOBODY_INSIDE');

    const fired = await fireZone(deps, {
      campaignId,
      user,
      scene,
      zone: row,
      profile,
      targets,
      cause: 'Tura systemu',
    });
    const summary = fired.lines.join(' · ');
    await logZoneLine(deps, campaignId, user, row.name, 'Tura systemu', summary);
    return { summary };
  },
});

// ─────────────────────────── rozbrajanie (58b) ───────────────────────────────

/**
 * Gracz rozbraja strefę ręką (etap 58b, decyzje MG z 22.10) — wzorem zamka
 * pojemnika (`container:open`): serwer sprawdza, czy postać tę strefę w ogóle
 * zna i czy sięga, a potem wystawia wezwanie do Testu Elektroniki
 * i zabezpieczeń. Werdykt rozlicza `settleDisarmTest` z haka rzutu.
 *
 * Kolejność odmów jest umową: strefy, której gracz nie ma w payloadzie, nie ma
 * (`ZONE_NOT_FOUND`, jak dla nieistniejącej) — dopiero potem zasięg, a na
 * końcu reguła (brak PT, walka, druga próba). Odmowa „za daleko” przy
 * niezauważonej pułapce mówiłaby, że coś tam jest.
 */
export const zoneDisarmEvent = defineEvent<DefenseZoneDisarmPayload, DefenseZoneDisarmResult>({
  name: 'zone:disarm',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const prisma = deps.ctx.prisma;
    const character = await requireOwnCharacter(prisma, campaignId, user, payload?.characterId);
    const row = await requireCampaignZone(deps, campaignId, payload?.zoneId);
    if (
      user.role !== ROLE_GM &&
      row.hidden &&
      !readZoneSightings(row.sightings).users.includes(user.id)
    ) {
      throw new RealtimeError('ZONE_NOT_FOUND');
    }

    // Zasięg ręki od krawędzi strefy: środek figury najwyżej `CPRED_MELEE_REACH_M`
    // od prostokąta — figura na sąsiednim polu (także po skosie) albo na strefie.
    const stands = (await tokensOf(prisma, character.id)).filter(
      (placed) => placed.scene.id === row.sceneId,
    );
    if (stands.length === 0) throw new RealtimeError('NOT_ON_SCENE');
    const perPixel = metresPerPixel(toSceneView(row.scene));
    const nearest = stands
      .map((placed) => {
        const half = tokenHalfPx(placed.token, row.scene);
        const centre = { x: placed.token.x + half, y: placed.token.y + half };
        return { token: placed.token, metres: distanceToRect(centre, row) * perPixel };
      })
      .sort((a, b) => a.metres - b.metres)[0]!;
    if (nearest.metres > CPRED_MELEE_REACH_M + 1e-6) throw new RealtimeError('OUT_OF_REACH');

    const { entries } = await buildCompendiumSync(deps, campaignId);
    const profile = zoneProfileOf(entries, row.entryId);
    const verdict = cpredTrapDisarmOpening({
      dv: cpredTrapDisarmDv(row.disarmDv, profile?.disableDv),
      tried: readZoneDisarmTried(row.disarmTried),
      characterId: character.id,
      inCombat: await campaignInCombat(prisma, campaignId),
    });
    if (verdict.kind === 'refused') throw new RealtimeError(verdict.error);

    const pending = await openDisarmCall(deps, campaignId, character.id, row.id);
    if (pending !== null) return { callMessageId: pending };
    // Wynik widzą MG i rozbrajający (`gm`): nazwę strefy zna tylko ten, kto ją
    // zauważył, a karta wezwania ją nosi.
    const frame: CheckFrame = { dv: verdict.dv, modifier: 0, visibility: 'gm' };
    const created = await createCheckCall(deps, {
      campaignId,
      user,
      characterId: character.id,
      request: { kind: 'skill', skillId: verdict.skillId },
      frame,
      prompt: `Rozbrajanie: ${row.name}`,
      disarmZone: { zoneId: row.id, tokenId: nearest.token.id },
      calledByName: row.name,
    });
    return { callMessageId: created.messageId };
  },
});

/** Otwarte wezwanie tej postaci do rozbrojenia tej strefy — drugi klik go nie dubluje. */
async function openDisarmCall(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
  zoneId: number,
): Promise<number | null> {
  const rows = await deps.ctx.prisma.chatMessage.findMany({
    where: { campaignId, kind: 'check' },
    select: { id: true, payload: true },
    orderBy: { id: 'desc' },
    take: 50,
  });
  for (const row of rows) {
    if (!row.payload) continue;
    const entry = JSON.parse(row.payload) as {
      characterId?: string;
      resolved?: unknown;
      cancelled?: unknown;
      system?: { disarmZoneId?: number };
    };
    if (entry.characterId !== characterId || entry.system?.disarmZoneId !== zoneId) continue;
    if (entry.resolved === undefined && entry.cancelled === undefined) return row.id;
  }
  return null;
}

/**
 * Rozliczenie Testu rozbrajania (58b) — woła je rzut na wezwanie
 * z `disarmZoneId`. Zdany wyłącza system (`armed = false`, jak przełącznik MG),
 * niezdany zapisuje postać na liście prób, a porażka o 5+ dodatkowo odpala
 * system na figurę rozbrajającego tą samą drogą co wejście (`fireZone`).
 * Poza walką Test, udany czy nie, zabiera minuty wpisu z zegara świata.
 *
 * Gracz nie dostaje `armed` (etap 51): o wyniku mówi mu tylko karta rzutu.
 * MG dostaje wiersz `gmaction` z nazwą strefy i werdyktem.
 */
export async function settleDisarmTest(
  deps: RealtimeDeps,
  campaignId: string,
  input: {
    zoneId: number;
    tokenId: string;
    characterId: string;
    success: boolean;
    total: number;
    dv: number;
  },
): Promise<void> {
  const row = await deps.ctx.prisma.defenseZone.findUnique({
    where: { id: input.zoneId },
    include: { scene: true },
  });
  if (!row || row.scene.campaignId !== campaignId) return;
  const outcome = cpredTrapDisarmOutcome(input.success, input.total, input.dv);
  const hand = await campaignGmHand(deps, campaignId);
  const token = await deps.ctx.prisma.token.findUnique({ where: { id: input.tokenId } });
  const owner = await deps.ctx.prisma.character.findUnique({
    where: { id: input.characterId },
    select: { name: true },
  });
  const actorName = token ? tokenTableName(token, token.name) : (owner?.name ?? '');

  if (outcome === 'disarmed') {
    await deps.ctx.prisma.defenseZone.update({ where: { id: row.id }, data: { armed: false } });
    await dropZoneFromQueue(deps, campaignId, row.sceneId, row.id);
  } else {
    const tried = cpredTrapDisarmTried(readZoneDisarmTried(row.disarmTried), input.characterId);
    await deps.ctx.prisma.defenseZone.update({
      where: { id: row.id },
      data: { disarmTried: JSON.stringify(tried) },
    });
  }
  await emitZones(deps, campaignId, row.sceneId);

  const { entries } = await buildCompendiumSync(deps, campaignId);
  const profile = zoneProfileOf(entries, row.entryId);
  const inCombat = await campaignInCombat(deps.ctx.prisma, campaignId);
  const minutes = inCombat ? 0 : (profile?.disableMinutes ?? 0);

  if (hand) {
    const verdict =
      outcome === 'disarmed'
        ? 'rozbrojona'
        : outcome === 'kept'
          ? 'nie rozbraja, system dalej uzbrojony'
          : `porażka o ${input.dv - input.total} — system odpala`;
    await logGmZoneLine(
      deps,
      campaignId,
      hand,
      actorName,
      { tokenId: token?.id, characterId: input.characterId },
      'Rozbrajanie pułapki',
      `wynik ${input.total} vs PT ${input.dv} — ${verdict}: ${row.name}` +
        (minutes > 0 ? ` · ${minutes} min` : ''),
    );
  }

  // Porażka o 5+ (zasada domowa, decyzja MG 2) — system, który dalej działa,
  // bije w rozbrajającego. Rozbrojony przez MG, rozstrzelany, wyłączony węzłem
  // albo bez efektu nie ma czym odpalić.
  if (outcome === 'backfire' && hand && token && token.sceneId === row.sceneId && profile) {
    const live =
      row.armed &&
      zoneStanding(row) &&
      netDefenseActs(profile.effects) &&
      !(await zoneDisarmedByNetrunner(deps, row)) &&
      !(profile.effects?.fires && (await emplacementDown(deps, row)));
    if (live) {
      const fired = await fireZone(deps, {
        campaignId,
        user: hand,
        scene: row.scene,
        zone: row,
        profile,
        targets: [token],
        cause: 'nieudane rozbrajanie',
      });
      if (fired.lines.length > 0) {
        await logZoneLine(
          deps,
          campaignId,
          hand,
          row.name,
          'Nieudane rozbrajanie',
          fired.lines.join(' · '),
        );
      }
    }
  }

  if (minutes > 0) await advanceGameTime(deps, campaignId, minutes);
}

// ─────────────────────────── hak ruchu i hak tury ───────────────────────────

/**
 * Everything a walk owes the defence systems of a scene (stage 26f).
 *
 * Called from `performTokenMove` after the drop is judged and persisted — the
 * one place every walk lands, and the same hook the emergency disconnect of 26b
 * hangs on. Three things happen here, in this order and for a reason:
 *
 *  1. **the drain lifts.** „dopóki cel … nie opuści bronionego obszaru" (s. 216)
 *     — the sticky floor lets go the moment somebody steps off it, and a player
 *     who walked out and is still slowed would have to ask the GM;
 *  2. **Perception is rolled** (hidden, by the server) for the hidden zones
 *     this figure has come near.
 *     Before the trigger, so that stepping onto a trap you spotted at four
 *     metres reads as „I saw it and stepped on it anyway", not as a surprise;
 *  3. **the systems go off** at whoever the walk touched.
 */
export async function runZonesAfterMove(
  deps: RealtimeDeps,
  input: {
    campaignId: string;
    user: SessionUser;
    scene: Scene;
    token: Token;
    from: ScenePoint;
    to: ScenePoint;
    path: readonly ScenePoint[];
  },
): Promise<{ spots: HiddenSpot[] }> {
  const { campaignId, user, scene, token } = input;
  const rows = await fetchSceneZones(deps.ctx.prisma, scene.id);
  if (rows.length === 0) return { spots: [] };

  const { entries } = await buildCompendiumSync(deps, campaignId);
  const half = tokenHalfPx(token, scene);

  // 1 — spotting, and 2 — the drain lifting, both need „where is this figure now".
  const now: ScenePoint = { x: input.to.x + half, y: input.to.y + half };
  const before: ScenePoint = { x: input.from.x + half, y: input.from.y + half };

  const live = rows.map((row) => ({ row, profile: zoneProfileOf(entries, row.entryId) }));

  // ── the drain lifts when the last sticky floor is behind you ──
  if (!stuckOnAny(live, now)) await liftMoveDrain(deps, campaignId, token);

  // ── Perception, once per character per zone ──
  // Z całej drogi, nie z samego pola lądowania (58a): kto przeszedł obok
  // pułapki, był przy niej — a marsz gracza rzuca już w klatce na skraju
  // zasięgu (`rollHiddenNotice`), więc tu trafia głównie lądowanie bez trasy
  // (MG, skok).
  const walked = [
    before,
    ...input.path.map((point) => ({ x: point.x + half, y: point.y + half })),
    now,
  ];
  const spots = await spotHiddenZones(deps, { campaignId, user, scene, token, walked });

  // ── the systems themselves ──
  // Decyzja MG z 07.11 (66e pkt 4): system odpala **wyłącznie** marsz gracza
  // jego własną figurą. Ochrona zna swój budynek, a przestawienie figury ręką
  // MG to poprawka planszy, nie krok w świecie — dotąd jedyne drzwi do kuchni
  // „Pod Neonem” leżały w strefie i ochrona nie mogła tamtędy przejść.
  if ((await controllerOf(deps, token)) !== user.id) return { spots };
  // Strzał i obrażenia idą kontem MG, nie gracza, który wszedł w strefę (#39).
  let hand: SessionUser | null = null;
  // Obszar straży figury przejętej w Sieci nie strzela sam (etap 70b) — jej
  // spust trzyma netrunner; figury wyłączonej w Sieci (70c) — wcale. Jedno
  // zapytanie na ruch, tylko gdy scena ma strefy.
  const silenced = await netSilencedTokenIds(deps.ctx.prisma, campaignId);
  for (const { row, profile } of live) {
    if (!profile || !netDefenseActs(profile.effects)) continue;
    if (!row.armed) continue;
    if (row.tokenId && silenced.has(row.tokenId)) continue;
    if (row.hpMax > 0 && row.hpCurrent <= 0) continue;
    if (readZoneExempt(row.exempt).includes(token.id)) continue;
    if (await zoneDisarmedByNetrunner(deps, row)) continue;
    // Rozstrzelana wieżyczka nie odzywa się na każdy krok — „Odpal system"
    // u MG dalej powie wprost, że jest zniszczona (etap 51).
    if (profile.effects?.fires && (await emplacementDown(deps, row))) continue;

    const trigger = netDefenseTrigger(profile.effects);
    // „W Turze pułapki" (s. 216) — a trap with its own place in the queue never
    // answers a footstep. What the footstep DOES do is wake it: the trap takes
    // „pierwsze miejsce w Kolejce Inicjatywy", and from there the GM's button
    // fires it in its own Turn. Firing stays a click (the line 26c/26e drew);
    // only the tracker row stopped being the GM's paperwork.
    if (trigger === 'turn') {
      if (pathTouchesZone(row, before, now, input.path, half)) {
        await pushZoneIntoQueue(deps, campaignId, user, scene, row);
      }
      continue;
    }

    const touched = pathTouchesZone(row, before, now, input.path, half);
    if (!touched) continue;
    // „Cel WCHODZI na broniony obszar": a figure that was already standing on
    // the electric floor does not step onto it again. „Każdy, kto wykona Akcję
    // Ruchu na tym obszarze" (Ślizgawka) is the other reading, and it is the one
    // `move` selects.
    if (trigger === 'enter' && isPointInRect(row, before)) continue;

    hand ??= await systemHand(deps, campaignId, user);
    // Efekt obszarowy (etap 51) łapie każdego na obszarze — wchodzący odpala
    // system, ale czerwona mgła nie wybiera, kogo dusi.
    const targets = profile.effects?.area
      ? [token, ...(await tokensInsideZone(deps, scene, row)).filter((t) => t.id !== token.id)]
      : [token];
    const fired = await fireZone(deps, {
      campaignId,
      user: hand,
      scene,
      zone: row,
      profile,
      targets,
      cause: trigger === 'move' ? 'ruch na obszarze' : 'wejście na obszar',
    });
    if (fired.lines.length > 0) {
      await logZoneLine(
        deps,
        campaignId,
        hand,
        row.name,
        trigger === 'move' ? 'Ruch na bronionym obszarze' : 'Wejście na broniony obszar',
        fired.lines.join(' · '),
      );
    }
  }
  return { spots };
}

/**
 * „Cel otrzymuje ponownie 6k6 obrażeń na koniec swojej kolejnej Tury oraz na
 * koniec każdej kolejnej Tury, chyba że zejdzie z podłogi" (s. 216).
 *
 * Called from `runTurnEnd`, next to the fire and the poison of 14e — which is
 * where it belongs: it is the same sentence with a different source.
 */
export async function runZonesAtTurnEnd(
  deps: RealtimeDeps,
  input: { campaignId: string; user: SessionUser; scene: Scene; token: Token },
): Promise<string[]> {
  const { campaignId, user, scene, token } = input;
  const rows = await fetchSceneZones(deps.ctx.prisma, scene.id);
  if (rows.length === 0) return [];
  // Tylko figury graczy (decyzja MG z 07.11, 66e pkt 4) — tak jak wejście.
  if ((await controllerOf(deps, token)) === null) return [];
  const { entries } = await buildCompendiumSync(deps, campaignId);
  const half = tokenHalfPx(token, scene);
  const centre: ScenePoint = { x: token.x + half, y: token.y + half };

  const lines: string[] = [];
  for (const row of rows) {
    if (!row.armed) continue;
    if (row.hpMax > 0 && row.hpCurrent <= 0) continue;
    if (readZoneExempt(row.exempt).includes(token.id)) continue;
    const profile = zoneProfileOf(entries, row.entryId);
    if (!profile?.effects?.repeats) continue;
    if (!isPointInRect(row, centre)) continue;
    if (await zoneDisarmedByNetrunner(deps, row)) continue;
    if (row.tokenId && (await netSilencedTokenIds(deps.ctx.prisma, campaignId)).has(row.tokenId)) {
      continue;
    }

    const fired = await fireZone(deps, {
      campaignId,
      user: await systemHand(deps, campaignId, user),
      scene,
      zone: row,
      profile,
      targets: [token],
      cause: 'koniec Tury na obszarze',
    });
    lines.push(...fired.lines);
  }
  return lines;
}

/**
 * Has a netrunner switched this system off from the other end of the cable?
 *
 * The bridge to 26d, and it is one lookup rather than a copy: the device's state
 * lives in `NetArchitecture.runtime`, which is exactly where „a camera switched
 * off stays off" was put, so a zone wired to a control node reads the same
 * switch the run window flips.
 */
async function zoneDisarmedByNetrunner(deps: RealtimeDeps, row: ZoneRow): Promise<boolean> {
  if (!row.architectureId || !row.deviceId) return false;
  const architecture = await deps.ctx.prisma.netArchitecture.findUnique({
    where: { id: row.architectureId },
    select: { runtime: true },
  });
  if (!architecture) return false;
  const runtime = readNetRuntime(architecture.runtime);
  return netDeviceStateOf(runtime.devices, row.deviceId).on === false;
}

/** Did this walk touch the zone at all — by its path, or by its endpoints? */
function pathTouchesZone(
  zone: ZoneRow,
  from: ScenePoint,
  to: ScenePoint,
  path: readonly ScenePoint[],
  half: number,
): boolean {
  if (path.length >= 2) {
    for (let i = 1; i < path.length; i++) {
      const a = { x: path[i - 1]!.x + half, y: path[i - 1]!.y + half };
      const b = { x: path[i]!.x + half, y: path[i]!.y + half };
      if (segmentCrossesRect(zone, a, b)) return true;
    }
    return false;
  }
  return segmentCrossesRect(zone, from, to);
}

/**
 * Ukryte strefy w zasięgu Percepcji tej drogi (`walked` — środki figury) —
 * każda raz na postać, rzutem serwera w ukryciu (24.10, zlecenie MG).
 */
export async function spotHiddenZones(
  deps: RealtimeDeps,
  input: {
    campaignId: string;
    user: SessionUser;
    scene: Scene;
    token: Token;
    walked: readonly ScenePoint[];
  },
): Promise<HiddenSpot[]> {
  const { campaignId, user, scene, token } = input;
  const rows = await fetchSceneZones(deps.ctx.prisma, scene.id);
  const spotRangePx = zoneSpotRangePx(scene);
  const reach = rows.filter(
    (row) => row.hidden && zoneWithinReachOfPath(row, input.walked, spotRangePx),
  );
  if (reach.length === 0) return [];
  // Four metres through a wall is not „in reach of Perception" (66e pkt 2).
  const blockers = await fetchSightBlockers(deps.ctx.prisma, scene.id);
  const near = reach.filter((row) => rectSeenAlongPath(row, input.walked, spotRangePx, blockers));
  if (near.length === 0) return [];
  const { entries } = await buildCompendiumSync(deps, campaignId);
  const spots: HiddenSpot[] = [];
  for (const row of near) {
    const profile = zoneProfileOf(entries, row.entryId);
    const spotDv = profile ? (row.spotDv ?? profile.spotDv) : undefined;
    if (!spotDv) continue;
    const spot = await trySpotZone(deps, campaignId, row, token, spotDv, user);
    if (spot) spots.push(spot);
  }
  return spots;
}

/**
 * One Perception Check against one hidden zone, at most once per character.
 *
 * The GM's own figures never roll: a guard knows where the building's floor
 * traps are, and asking the GM to roll against their own architecture would be
 * theatre. A player's success reveals the zone to *that account* — which is what
 * makes „gracz nie dostaje strefy, której nie zauważył" a fact about the payload
 * rather than a hope about the client.
 *
 * **Rzut jest ukryty (24.10, zlecenie MG):** serwer rzuca z karty postaci
 * (`rollSecretPerception`), gracz o nim nie wie. Pełny wiersz dostaje tylko MG,
 * pisany ręką MG. Sukces wraca jako `HiddenSpot` — jego kartę i odsłonięcie
 * rozsyła `showHiddenSpots`, gdy figura już stoi; porażka nie wraca wcale.
 */
async function trySpotZone(
  deps: RealtimeDeps,
  campaignId: string,
  row: ZoneRow,
  token: Token,
  spotDv: number,
  user: SessionUser,
): Promise<HiddenSpot | null> {
  const ownerId = await controllerOf(deps, token);
  if (!ownerId) return null;
  const sightings = readZoneSightings(row.sightings);
  if (sightings.users.includes(ownerId)) return null;
  const key = token.characterId ?? token.id;
  if (sightings.tried.includes(key)) return null;

  const roll = await rollSecretPerception(deps, token, spotDv);
  const success = roll?.outcome?.success === true;
  const next = success
    ? { users: [...sightings.users, ownerId], tried: [...sightings.tried, key] }
    : { users: sightings.users, tried: [...sightings.tried, key] };
  await deps.ctx.prisma.defenseZone.update({
    where: { id: row.id },
    data: { sightings: writeZoneSightings(next) },
  });
  const verdict = roll ? `wynik ${roll.total} vs PT ${spotDv}` : `PT ${spotDv}`;
  await logGmZoneLine(
    deps,
    campaignId,
    await systemHand(deps, campaignId, user),
    tokenTableName(token, token.name),
    { tokenId: token.id },
    'Percepcja — ukryta rzecz w pobliżu',
    `${verdict} — ${success ? 'zauważa' : 'nie zauważa'}: ${row.name}`,
  );
  if (!success || !roll) {
    await emitZones(deps, campaignId, row.sceneId);
    return null;
  }
  return {
    name: row.name,
    ownerId,
    roll,
    reveal: () => emitZones(deps, campaignId, row.sceneId),
  };
}

/** Konto MG kampanii, którym system pisze swoje wiersze — jak strzał strefy (#39). */
export async function campaignGmHand(
  deps: RealtimeDeps,
  campaignId: string,
): Promise<SessionUser | null> {
  const gm = await campaignGmUser(deps.ctx.prisma, campaignId);
  return gm ? toSessionUser(gm) : null;
}

/**
 * Is a Perception roll owed at this square (stage 58a)? Asked on every frame of
 * a player's march, so it is cheap first: a scene without a hidden zone answers
 * from one query, and the catalogue is read only for a zone actually in reach.
 *
 * Mirrors `trySpotZone`'s own skips exactly — a frame that asks for a roll
 * which then does not happen only costs a query, but a skip missing here would
 * roll again on every frame.
 */
export async function zonesNoticeDue(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  token: Token,
  stand: ScenePoint,
): Promise<boolean> {
  const hidden = await deps.ctx.prisma.defenseZone.findMany({
    where: { sceneId: scene.id, hidden: true },
  });
  if (hidden.length === 0) return false;
  const half = tokenHalfPx(token, scene);
  const centre = { x: stand.x + half, y: stand.y + half };
  const rangePx = zoneSpotRangePx(scene);
  const reach = hidden.filter((row) => distanceToRect(centre, row) <= rangePx);
  if (reach.length === 0) return false;
  // Mirrors `spotHiddenZones`: a zone behind a wall owes no roll (66e pkt 2).
  const blockers = await fetchSightBlockers(deps.ctx.prisma, scene.id);
  const near = reach.filter((row) => rectSeenFrom(centre, row, blockers));
  if (near.length === 0) return false;
  const ownerId = await controllerOf(deps, token);
  if (!ownerId) return false;
  const key = token.characterId ?? token.id;
  const untried = near.filter((row) => {
    const sightings = readZoneSightings(row.sightings);
    return !sightings.users.includes(ownerId) && !sightings.tried.includes(key);
  });
  if (untried.length === 0) return false;
  const { entries } = await buildCompendiumSync(deps, campaignId);
  return untried.some((row) => {
    const profile = zoneProfileOf(entries, row.entryId);
    return profile !== null && Boolean(row.spotDv ?? profile.spotDv);
  });
}

/** „Percepcja … by zauważyć” sięga tyle pikseli tej sceny (`ZONE_SPOT_RANGE_M`). */
function zoneSpotRangePx(scene: Scene): number {
  const perPixel = metresPerPixel(toSceneView(scene));
  return perPixel > 0 ? ZONE_SPOT_RANGE_M / perPixel : 0;
}

/**
 * Is this point still on a floor that holds its victims?
 *
 * A destroyed system lets go only when its row says so (stage 51): „lub ktoś
 * nie zniszczy dywanu" for the carpet, while the goo of „Maź" stays on the
 * boots after the sprinklers are shot.
 */
function stuckOnAny(
  live: readonly { row: ZoneRow; profile: ZoneProfile | null }[],
  point: ScenePoint,
): boolean {
  return live.some(({ row, profile }) => {
    const effects = profile?.effects;
    if (effects?.moveDrain === undefined) return false;
    if (!isPointInRect(row, point)) return false;
    const destroyed = row.hpMax > 0 && row.hpCurrent <= 0;
    return !(destroyed && effects.drainEndsWithSystem);
  });
}

/**
 * Somebody destroyed a carpet that holds people (stage 51) — everybody standing
 * on it whom no other sticky floor still holds walks free at once, rather than
 * at their next step.
 */
async function releaseDrainOnDestroyed(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string,
  zoneId: number,
): Promise<void> {
  const scene = await deps.ctx.prisma.scene.findUnique({ where: { id: sceneId } });
  if (!scene) return;
  const rows = await fetchSceneZones(deps.ctx.prisma, sceneId);
  const zone = rows.find((row) => row.id === zoneId);
  if (!zone) return;
  const { entries } = await buildCompendiumSync(deps, campaignId);
  const live = rows.map((row) => ({ row, profile: zoneProfileOf(entries, row.entryId) }));
  for (const token of await tokensInsideZone(deps, scene, zone)) {
    const half = tokenHalfPx(token, scene);
    if (!stuckOnAny(live, { x: token.x + half, y: token.y + half })) {
      await liftMoveDrain(deps, campaignId, token);
    }
  }
}

/** The sticky floor lets go — the sticker and its number come off together. */
async function liftMoveDrain(deps: RealtimeDeps, campaignId: string, token: Token): Promise<void> {
  const statuses = readTokenStatuses(token.statuses);
  if (!statuses.includes(SHEET_SLOWED_STATUS_ID)) return;
  await deps.ctx.prisma.token.update({
    where: { id: token.id },
    data: {
      statuses: JSON.stringify(statuses.filter((id) => id !== SHEET_SLOWED_STATUS_ID)),
      statusData: writeSheetStatusData(token.statusData, SHEET_SLOWED_STATUS_ID, null),
    },
  });
  await emitTokensById(deps, campaignId, [token.id]);
}

/** Figures standing inside a zone right now. */
async function tokensInsideZone(deps: RealtimeDeps, scene: Scene, row: ZoneRow): Promise<Token[]> {
  const tokens = await deps.ctx.prisma.token.findMany({ where: { sceneId: scene.id } });
  const view = toSceneView(scene);
  return tokens.filter((token) => {
    if (token.id === row.tokenId) return false;
    return isPointInRect(row, tokenCentre({ x: token.x, y: token.y, size: token.size }, view));
  });
}

/** Half a token's footprint, in scene pixels — its centre offset. */
function tokenHalfPx(token: Pick<Token, 'size'>, scene: Scene): number {
  return (token.size * scene.gridSizePx) / 2;
}

function readTokenStatuses(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** One line on the chat, in the `action` shape the tracker and the run use. */
/**
 * „Pułapka zajmuje pierwsze miejsce w Kolejce Inicjatywy" (s. 216) — wprost.
 *
 * Wzorowane na `pushNetFoeIntoQueue` z 26c i celowo tak samo skromne: wiersz
 * bez figury (`tokenId: null`, nazwa z `label`), inicjatywa o punkt wyżej od
 * najwyższej w kolejce, `order: -1`, żeby przy remisie stanął na górze. Nic
 * poza wierszem — pułapkę odpala MG przyciskiem „Odpal system" w jej Turze.
 *
 * Cisza w trzech przypadkach, bo w każdym z nich wiersz byłby kłamstwem:
 * walka nie trwa (nie ma kolejki), pułapka już w niej stoi, albo tryb turowy
 * stoi na „PRZED WALKĄ" — wtedy kolejka istnieje, ale rund jeszcze nie ma.
 */
async function pushZoneIntoQueue(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  scene: Scene,
  zone: ZoneRow,
): Promise<void> {
  const combat = await loadCombat(deps.ctx.prisma, scene.id);
  if (!combat) return;
  // Runda 0 = „PRZED WALKĄ": inicjatywy są jeszcze nierzucone, więc „o punkt
  // wyżej od najwyższej" dałoby pułapce 1 — czyli po rzutach OSTATNIE miejsce
  // zamiast pierwszego. Wiersz poczeka na następne wejście na obszar.
  if (combat.round < 1) return;
  if (combat.combatants.some((entry) => entry.zoneId === zone.id)) return;
  const top = combat.combatants.reduce((best, entry) => Math.max(best, entry.initiative ?? 0), 0);
  await deps.ctx.prisma.combatant.create({
    data: {
      combatId: combat.id,
      label: zone.name,
      zoneId: zone.id,
      initiative: top + 1,
      order: -1,
    },
  });
  await emitCombatOfScene(deps, campaignId, scene);
  await logZoneLine(
    deps,
    campaignId,
    user,
    zone.name,
    'Pułapka wchodzi do Kolejki Inicjatywy',
    `pierwsze miejsce, inicjatywa ${top + 1} — odpal ją w jej Turze`,
  );
}

/**
 * Wiersz pułapki znika razem z powodem, dla którego stał w kolejce: rozbrojeniem,
 * zniszczeniem albo usunięciem strefy. Bez tego kolejka trzymałaby Turę czegoś,
 * co nie ma już jak zadziałać, a MG klikałby „dalej" przez martwy wiersz.
 */
async function dropZoneFromQueue(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string,
  zoneId: number,
): Promise<void> {
  const removed = await deps.ctx.prisma.combatant.deleteMany({ where: { zoneId } });
  if (removed.count === 0) return;
  const scene = await deps.ctx.prisma.scene.findUnique({ where: { id: sceneId } });
  if (scene) await emitCombatOfScene(deps, campaignId, scene);
}

/** Wszystkie wiersze pułapek sceny naraz — dla „wyczyść strefy". */
async function dropSceneZonesFromQueue(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  zoneIds: number[],
): Promise<void> {
  if (zoneIds.length === 0) return;
  const removed = await deps.ctx.prisma.combatant.deleteMany({
    where: { zoneId: { in: zoneIds } },
  });
  if (removed.count > 0) await emitCombatOfScene(deps, campaignId, scene);
}

async function logZoneLine(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  actorName: string,
  actionName: string,
  note?: string,
): Promise<ChatMessageView> {
  const entry: CombatActionLogEntry = {
    combatantId: '',
    actorName,
    actionId: CPRED_ACTION_NET,
    actionName,
    ...(note ? { note } : {}),
  };
  const stored = await deps.ctx.prisma.chatMessage.create({
    data: {
      campaignId,
      authorId: user.id,
      kind: 'action',
      text: actionName,
      payload: JSON.stringify(entry),
    },
    include: INCLUDE_CHAT_NAMES,
  });
  const view = toChatMessageView(stored);
  broadcastChatMessage(deps, campaignId, view);
  return view;
}

/** `logZoneLine`, ale tylko dla MG (`gmaction`) — rzut ukryty z 58a, figura z 58d. */
export async function logGmZoneLine(
  deps: RealtimeDeps,
  campaignId: string,
  hand: SessionUser,
  actorName: string,
  figure: ChatFigureRef,
  actionName: string,
  note: string,
): Promise<void> {
  const entry: CombatActionLogEntry = {
    combatantId: '',
    actorName,
    actionId: CPRED_ACTION_NET,
    actionName,
    note,
  };
  const stored = await deps.ctx.prisma.chatMessage.create({
    data: {
      campaignId,
      authorId: hand.id,
      kind: 'gmaction',
      text: actionName,
      payload: JSON.stringify(entry),
      figure: await chatFigure(deps, figure),
    },
    include: INCLUDE_CHAT_NAMES,
  });
  await deliverChatMessageTo(deps, campaignId, toChatMessageView(stored), [], true);
}
