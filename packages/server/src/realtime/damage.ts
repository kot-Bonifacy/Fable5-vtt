import type {
  ChatMessageView,
  CharacterInjuryPayload,
  CpredAimPoint,
  CpredAmmoProfile,
  CpredBarrierOrigin,
  DamageApplyPayload,
  DamageLogEntry,
  DamageUndoPayload,
  MapFxEffect,
  RollResult,
  ScenePoint,
  SessionUser,
  TokenHp,
} from '@vtt/shared';
import {
  ARMOR_SP_MAX,
  ROLE_GM,
  VEHICLE_WINDOW_LABELS,
  cpredVehicleDerived,
  cpredSpeedMph,
  cpredVehicleHit,
  cpredVehicleTopSpeed,
  CPRED_VEHICLE_WHEEL_HOLD_DV,
  cpredVehicleSkillId,
  cpredVehicleWheelHit,
  cpredVehicleWheelsLeft,
  cpredVehicleWindowHit,
  cpredVehicleWindows,
  damageTotal,
  isVehicleWindowSide,
  readCpredVehicle,
  isCpredAimPoint,
  isCriticalInjuryEntry,
  nearestPointOfCover,
  tokenCentre,
  tokenTableName,
} from '@vtt/shared';
import type { Character, Scene, Token } from '../generated/prisma/client.js';
import {
  applyDamageToCover,
  applyForcedFailureToSheet,
  applyDamageToSheet,
  applyDamageToTokenHp,
  isValidHitLocation,
  readSheetCombatAwareness,
  sheetWoundStatuses,
  undoDamageOnSheet,
  writeSheetStatusTimer,
  type SheetDamageLog,
  type SheetDamageRequest,
} from '../sheets.js';
import { chatFigure } from './chat-figure.js';
import { createMixedRng } from './dice-rng.js';
import { driverCapable } from './chase.js';
import { postServerRoll } from './chase-ram.js';
import { rollServerSkillTest } from './rolls/situation.js';
import { animalFightVoice, animalSeesHurt } from './animal-hooks.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { clearFacedownFear, restoreFacedownFear } from './facedown.js';
import { emitCharacterUpsert, toCharacterView } from './character-io.js';
import { emitCombatOfScene } from './combat-view.js';
import { heatAfterWreck } from './heat.js';
import { claimRoundOnce, releaseRoundOnce, roundOnceSpent } from './round-once.js';
import { emitCovers } from './covers.js';
import { emitVehicleUpsert } from './vehicles.js';
import {
  igniteToken,
  oweCarryToToken,
  restoreStatusValues,
  type AppliedStatusEffect,
} from './turn-effects.js';
import { requireCampaignToken, toTokenView } from './token-rows.js';
import { emitTokensById, emitTokensOfCharacter } from './tokens/emit.js';
import { toSceneView } from './scenes.js';
import { barrierArmorBetween } from './walls-io.js';
import { buildCompendiumSync } from './compendium.js';
import { emitMapFx, fxCentre } from './fx.js';
import { INCLUDE_CHAT_NAMES, broadcastRedactedChatMessage, toChatMessageView } from './chat-io.js';

/**
 * Applying damage (stage 15).
 *
 * The GM presses „Zastosuj" on a damage roll's chat card and names a target;
 * everything that decides the outcome is re-read on the server — the rolled
 * total from the stored message, the armor and HP from the target's sheet — so
 * a client can never type its own numbers. The result is logged as a chat
 * message of kind `damage`, and that log is what „Cofnij" reads to put the
 * sheet back (HP, ablated armor, the drawn Critical Injury).
 *
 * Visibility: the log's absolute HP travel only to the GM and the target's
 * owner (`redactChatMessage`); everyone at the table sees the hit itself.
 */

function requireCampaignId(socketData: { campaign: { id: string } | null }): string {
  if (!socketData.campaign) throw new RealtimeError('NO_CAMPAIGN');
  return socketData.campaign.id;
}

function requireMessageId(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new RealtimeError('BAD_REQUEST');
  }
  return value;
}

/** The stored damage roll a „Zastosuj" refers to. */
async function loadDamageRoll(
  deps: RealtimeDeps,
  campaignId: string,
  messageId: number,
): Promise<RollResult> {
  const message = await deps.ctx.prisma.chatMessage.findUnique({ where: { id: messageId } });
  if (!message || message.campaignId !== campaignId || !message.payload) {
    throw new RealtimeError('MESSAGE_NOT_FOUND');
  }
  if (message.kind !== 'roll' && message.kind !== 'gmroll') {
    throw new RealtimeError('NOT_A_DAMAGE_ROLL');
  }
  const roll = JSON.parse(message.payload) as RollResult;
  if (!roll.damage) throw new RealtimeError('NOT_A_DAMAGE_ROLL');
  return roll;
}

function tokenOwnHp(token: Token): TokenHp | null {
  return token.hpMax === null ? null : { current: token.hpCurrent ?? 0, max: token.hpMax };
}

/** Persists the log entry as a chat message and pushes it to the room. */
export async function logDamage(
  deps: RealtimeDeps,
  campaignId: string,
  authorId: string,
  entry: DamageLogEntry,
): Promise<ChatMessageView> {
  const stored = await deps.ctx.prisma.chatMessage.create({
    data: {
      campaignId,
      authorId,
      kind: 'damage',
      text: `${entry.targetName} — ${entry.locationLabel}`,
      payload: JSON.stringify(entry),
      figure: await chatFigure(deps, { tokenId: entry.targetTokenId }),
    },
    include: INCLUDE_CHAT_NAMES,
  });
  const view = toChatMessageView(stored);
  await broadcastRedactedChatMessage(deps, campaignId, view);
  // Pies pamięta, kto zranił jego albo pana i kto walczył u boku pana (88b).
  await animalSeesHurt(deps, campaignId, entry);
  return view;
}

/**
 * Takes the hit out of a cover's body points and pushes the new list (stage
 * 16c). Wrecking one leaves the row on the map — it is still scenery — and
 * `coverStanding` is what stops it blocking anything from the next shot on.
 */
async function applyDamageToCoverRow(
  deps: RealtimeDeps,
  campaignId: string,
  coverId: unknown,
  roll: RollResult,
): Promise<{ coverId: number; name: string; log: SheetDamageLog }> {
  if (typeof coverId !== 'number' || !Number.isInteger(coverId)) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const row = await deps.ctx.prisma.cover.findUnique({
    where: { id: coverId },
    include: { scene: true },
  });
  if (!row || row.scene.campaignId !== campaignId) throw new RealtimeError('COVER_NOT_FOUND');

  const barrierSp = await barrierSpOfHit(deps, roll, row.scene, { coverId: row.id, cover: row });
  const applied = applyDamageToCover(
    { current: row.hpCurrent, max: row.hpMax },
    { damage: damageTotal(roll), ...(barrierSp > 0 ? { barrierSp } : {}) },
  );
  await deps.ctx.prisma.cover.update({
    where: { id: row.id },
    data: { hpCurrent: applied.hpCurrent },
  });
  await emitCovers(deps, campaignId, row.scene);
  return { coverId: row.id, name: row.name, log: applied.log };
}

/**
 * Trafienie w auto na scenie pościgu (etap 65d1, s. 191): kadłub — obrażenia
 * minus OB kadłuba (×2 po OB w słaby punkt) z PUK, albo szyba kuloodporna
 * jednej burty — jak osłona. PUK 0 to wrak: auto staje i dryfuje w tył,
 * figury zostają w fotelach. Liczby jadą do stołu przez `emitVehicleUpsert`
 * (karta pojazdu i `chase:sync`). Jak przy osłonie — nic tu nie jest tajne.
 */
async function applyDamageToVehicleRow(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  sceneVehicleId: unknown,
  windowSide: unknown,
  roll: RollResult,
): Promise<VehicleHitView> {
  if (typeof sceneVehicleId !== 'string') throw new RealtimeError('BAD_REQUEST');
  if (windowSide !== undefined && !isVehicleWindowSide(windowSide)) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const placed = await deps.ctx.prisma.sceneVehicle.findUnique({
    where: { id: sceneVehicleId },
    include: { vehicle: true, scene: true },
  });
  if (!placed || placed.scene.campaignId !== campaignId) {
    throw new RealtimeError('VEHICLE_NOT_FOUND');
  }
  const stats = readCpredVehicle(placed.vehicle.system);
  const rolled = Math.max(0, Math.round(damageTotal(roll)));
  const named = roll.damage?.targetVehicleId === placed.id;
  const barrierSp = named
    ? wholeSp((roll.damage?.system as { barrierSp?: unknown } | undefined)?.barrierSp)
    : 0;

  if (windowSide !== undefined) {
    const windows = cpredVehicleWindows(stats);
    if (!windows) throw new RealtimeError('NO_BULLETPROOF_GLASS');
    const pane = windows[windowSide];
    const hit = cpredVehicleWindowHit(pane.hp, rolled, barrierSp);
    const system = { ...stats, windows: { ...stats.windows, [windowSide]: hit.hpAfter } };
    const saved = await deps.ctx.prisma.vehicle.update({
      where: { id: placed.vehicleId },
      data: { system: JSON.stringify(system) },
    });
    await emitVehicleUpsert(deps, campaignId, saved);
    const label = VEHICLE_WINDOW_LABELS[windowSide];
    return {
      sceneVehicleId: placed.id,
      window: windowSide,
      name: `${placed.vehicle.name} — ${label}`,
      log: {
        location: 'body',
        locationLabel: label,
        damageRolled: rolled,
        ...(barrierSp > 0 ? { barrierSp } : {}),
        armorSp: 0,
        damageThrough: Math.max(0, rolled - barrierSp),
        doubled: false,
        bonusDamage: 0,
        hpLost: hit.hpBefore - hit.hpAfter,
        hp: { before: hit.hpBefore, after: hit.hpAfter, max: pane.max },
        ...(hit.hpAfter === 0 && hit.hpBefore > 0 ? { woundLabel: 'Szyba rozbita' } : {}),
      },
    };
  }

  const aimedPart = await rollAimedVehiclePart(deps, roll);
  if (aimedPart === 'wheel') return applyWheelHit(deps, campaignId, user, placed, stats, rolled);
  const weakSpot = aimedPart === 'weakSpot';
  const halvesArmor = readRollHalvesArmor(roll);
  const hit = cpredVehicleHit(stats, {
    damage: rolled,
    ...(weakSpot ? { weakSpot: true } : {}),
    ...(halvesArmor ? { halvesArmor: true } : {}),
    ...(barrierSp > 0 ? { barrierSp } : {}),
  });
  const saved = await deps.ctx.prisma.vehicle.update({
    where: { id: placed.vehicleId },
    data: { system: JSON.stringify({ ...stats, hp: hit.hpAfter }) },
  });
  await emitVehicleUpsert(deps, campaignId, saved);
  const dealt = hit.through * (weakSpot ? 2 : 1);
  return {
    sceneVehicleId: placed.id,
    name: placed.vehicle.name,
    log: {
      location: 'body',
      locationLabel: weakSpot ? 'słaby punkt pojazdu' : 'kadłub',
      damageRolled: rolled,
      ...(barrierSp > 0 ? { barrierSp } : {}),
      armorSp: hit.armorSp,
      ...(halvesArmor && hit.armorSp > 0 ? { armorHalved: true } : {}),
      damageThrough: hit.lost,
      doubled: weakSpot && hit.through > 0,
      bonusDamage: 0,
      hpLost: hit.lost,
      hp: { before: hit.hpBefore, after: hit.hpAfter, max: cpredVehicleDerived(stats).hpMax },
      ...(hit.wrecked && hit.hpBefore > 0
        ? {
            woundLabel:
              dealt > hit.hpBefore
                ? `Pojazd zniszczony — nadwyżka ${dealt - hit.hpBefore} przepada`
                : 'Pojazd zniszczony',
          }
        : {}),
    },
  };
}

/** Rozliczenie trafienia w auto: kadłub, szyba albo koło. */
interface VehicleHitView {
  sceneVehicleId: string;
  window?: string;
  name: string;
  log: SheetDamageLog;
  wheel?: DamageLogEntry['vehicleWheel'];
}

/**
 * Koło auta (zasada domowa 24.11, zlecenie MG): trafienie przestrzeliwuje
 * jedno koło bez względu na OB i kości obrażeń, a serwer rzuca za kierowcę
 * Prowadzenie (Pilotaż — `cpredVehicleSkillId`) PT 15 jawnie, z kośćmi 3D,
 * jak przy kolczatce (27.11). Porażka albo brak kierowcy zdolnego do jazdy —
 * auto zwalnia o 50 mil/h i traci 50 mil/h z prędkości maksymalnej; sukces —
 * tylko 25 mil/h z maksimum (`cpredVehicleWheelHit`). PUK kadłuba zostają. W walce prędkość to `SceneVehicle.speed`, przed walką —
 * prędkość startowa auta (`startSpeed`, bez niej tempo sceny), bo z niej auto
 * jedzie poza walką i wjeżdża do pierwszej rundy. Zapis idzie przed
 * `emitVehicleUpsert`, który rozsyła auta sceny (`refreshVehiclePlacement`).
 */
async function applyWheelHit(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  placed: {
    id: string;
    sceneId: string;
    vehicleId: string;
    speed: number;
    startSpeed: number | null;
    vehicle: { name: string };
    scene: { chasePursuitSpeed: number | null; chaseTempo: number };
  },
  stats: ReturnType<typeof readCpredVehicle>,
  rolled: number,
): Promise<VehicleHitView> {
  const inCombat = placed.scene.chasePursuitSpeed !== null;
  const speedNow = inCombat
    ? placed.speed
    : Math.min(cpredVehicleTopSpeed(stats), placed.startSpeed ?? placed.scene.chaseTempo);
  const held =
    cpredVehicleWheelsLeft(stats) > 0
      ? await rollWheelHold(deps, campaignId, user, placed, stats)
      : false;
  const hit = cpredVehicleWheelHit(stats, speedNow, held);
  const base: SheetDamageLog = {
    location: 'body',
    locationLabel: 'koło',
    damageRolled: rolled,
    armorSp: 0,
    damageThrough: 0,
    doubled: false,
    bonusDamage: 0,
    hpLost: 0,
  };
  if (!hit) {
    return {
      sceneVehicleId: placed.id,
      name: placed.vehicle.name,
      log: { ...base, woundLabel: 'Wszystkie koła już przestrzelone' },
    };
  }
  await deps.ctx.prisma.sceneVehicle.update({
    where: { id: placed.id },
    data: inCombat ? { speed: hit.speedAfter } : { startSpeed: hit.speedAfter },
  });
  const saved = await deps.ctx.prisma.vehicle.update({
    where: { id: placed.vehicleId },
    data: {
      system: JSON.stringify({ ...stats, wheelsShot: hit.wheelsAfter, wheelsHeld: hit.heldAfter }),
    },
  });
  await emitVehicleUpsert(deps, campaignId, saved);
  return {
    sceneVehicleId: placed.id,
    name: placed.vehicle.name,
    wheel: {
      before: hit.wheelsBefore,
      after: hit.wheelsAfter,
      total: hit.wheels,
      ...(hit.held ? { held: true as const } : {}),
      speedBefore: hit.speedBefore,
      ...(inCombat ? {} : { startSpeedBefore: placed.startSpeed }),
    },
    log: {
      ...base,
      woundLabel:
        `Koło przestrzelone (${hit.wheelsAfter} z ${hit.wheels})` +
        (hit.held ? ', kierowca utrzymał auto' : '') +
        ` — ${cpredSpeedMph(hit.speedAfter)} mil/h, maks. ${cpredSpeedMph(hit.topSpeed)} mil/h`,
    },
  };
}

/**
 * Test kierowcy po trafieniu w koło (27.11): karta rzutu do stołu, `true` —
 * zdany. Bez kierowcy albo z kierowcą niezdolnym do jazdy Testu nie ma i koło
 * liczy się jak oblane.
 */
async function rollWheelHold(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  placed: { id: string; sceneId: string; vehicle: { name: string } },
  stats: ReturnType<typeof readCpredVehicle>,
): Promise<boolean> {
  const driver = await deps.ctx.prisma.token.findFirst({
    where: { sceneVehicleId: placed.id, vehicleSeat: 0 },
  });
  if (!driver || !driverCapable(driver)) return false;
  const roll = await rollServerSkillTest(
    deps,
    driver,
    cpredVehicleSkillId(stats.kind),
    CPRED_VEHICLE_WHEEL_HOLD_DV,
  );
  if (!roll) return false;
  roll.title = `Przestrzelone koło (${placed.vehicle.name}): ${roll.title ?? ''}`.trim();
  await postServerRoll(deps, campaignId, user, placed.sceneId, roll, { tokenId: driver.id });
  return roll.outcome?.success === true;
}

/**
 * W co w aucie celowała karta ataku, za którą rzucono te obrażenia: słaby
 * punkt (s. 191), koło (24.11) albo nic — zwykły strzał w kadłub.
 */
async function rollAimedVehiclePart(
  deps: RealtimeDeps,
  roll: RollResult,
): Promise<'weakSpot' | 'wheel' | null> {
  // Kolczatka (65e): kartę bez ataku stawia serwer sam i sam ją znakuje — `system`
  // obrażeń gracza składa serwer z planu, więc tego znacznika tam nie ma.
  if (
    (roll.damage?.system as { vehicleWeakSpot?: unknown } | undefined)?.vehicleWeakSpot === true
  ) {
    return 'weakSpot';
  }
  const attackMessageId = roll.damage?.attackMessageId;
  if (attackMessageId === undefined) return null;
  const message = await deps.ctx.prisma.chatMessage.findUnique({ where: { id: attackMessageId } });
  if (!message?.payload) return null;
  const attack = (JSON.parse(message.payload) as RollResult).attack;
  const system = attack?.system as
    { vehicleWeakSpot?: unknown; vehicleWheel?: unknown } | undefined;
  if (system?.vehicleWheel === true) return 'wheel';
  return system?.vehicleWeakSpot === true ? 'weakSpot' : null;
}

/**
 * „Zastosuj” w toku, po kluczu `karta:cel` — drugie kliknięcie w tę samą kartę,
 * zanim pierwsze zapisze swój wpis, nie przejdzie obok `requireNotApplied`.
 */
const appliesInFlight = new Set<string>();

/**
 * Ta sama karta obrażeń trafia ten sam cel raz (#26, 27.09).
 *
 * Do tej sesji każde `damage:apply` z tym samym `messageId` i celem odejmowało
 * PW od nowa i losowało nową Ranę Krytyczną — a przy stole łatwo o drugie
 * kliknięcie, bo nowa karta pojawia się dopiero po animacji kości i „ostatnia”
 * widoczna jest stara. Wpis rozliczenia (`kind: 'damage'`) zawsze leży po
 * karcie, którą rozlicza, więc szuka się go tylko wśród późniejszych wiadomości.
 * Cofnięte rozliczenie się nie liczy — po „Cofnij” kartę wolno zastosować znowu.
 */
async function requireNotApplied(
  deps: RealtimeDeps,
  campaignId: string,
  sourceMessageId: number,
  target: { tokenId: unknown } | { coverId: unknown } | { vehicleId: unknown; window?: unknown },
): Promise<void> {
  const logs = await deps.ctx.prisma.chatMessage.findMany({
    where: { campaignId, kind: 'damage', id: { gt: sourceMessageId } },
    select: { payload: true },
  });
  for (const log of logs) {
    if (!log.payload) continue;
    const entry = JSON.parse(log.payload) as DamageLogEntry;
    if (entry.sourceMessageId !== sourceMessageId || entry.undone) continue;
    const same =
      'tokenId' in target
        ? entry.targetTokenId === target.tokenId
        : 'vehicleId' in target
          ? entry.targetVehicleId === target.vehicleId &&
            (entry.targetWindow ?? null) === (target.window ?? null)
          : entry.targetCoverId === target.coverId;
    if (same) throw new RealtimeError('DAMAGE_ALREADY_APPLIED');
  }
}

export const damageApplyEvent = defineEvent<DamageApplyPayload, { messageId: number }>({
  name: 'damage:apply',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) =>
    applyDamageRollTo(deps, requireCampaignId(socket.data), user, payload),
});

/**
 * One damage roll settled on one target — the body of „Zastosuj" (stage 15),
 * and since 03.10 also what a damage roll made for an attack card does by
 * itself to the targets that attack named (decyzja MG po T8b: obrażenia bez
 * akceptacji MG). One road for both, so the hand and the automat can never
 * settle the same card twice (`requireNotApplied`, #26).
 */
export async function applyDamageRollTo(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  payload: DamageApplyPayload | undefined,
  /** Set by the automat: the map waits for the damage dice (`applyDamageToFigure`). */
  afterMessageId?: number,
): Promise<{ messageId: number }> {
  const sourceMessageId = requireMessageId(payload?.messageId);
  const target =
    payload?.vehicleId !== undefined
      ? {
          vehicleId: payload.vehicleId,
          ...(payload.window !== undefined ? { window: payload.window } : {}),
        }
      : payload?.coverId !== undefined
        ? { coverId: payload.coverId }
        : { tokenId: payload?.tokenId };
  const key = `${sourceMessageId}:${JSON.stringify(target)}`;
  if (appliesInFlight.has(key)) throw new RealtimeError('DAMAGE_ALREADY_APPLIED');
  appliesInFlight.add(key);
  try {
    await requireNotApplied(deps, campaignId, sourceMessageId, target);
    return await applyDamageCard(deps, user, payload, campaignId, sourceMessageId, afterMessageId);
  } finally {
    appliesInFlight.delete(key);
  }
}

/**
 * Who a damage roll made for an attack lands on by itself (03.10, decyzja MG po
 * T8b) — exactly the targets the attack named and nobody else: the shot's one
 * figure or car, or every figure and car a blast reached and nothing spared.
 * The list on the roll was filtered when the damage was rolled, and nobody may
 * jump clear after that (`evasionPending` held the roll back until they chose).
 */
function namedTargetsOf(roll: RollResult): Omit<DamageApplyPayload, 'messageId'>[] {
  const damage = roll.damage;
  if (!damage) return [];
  if (damage.areaTargets && damage.areaTargets.length > 0) {
    return damage.areaTargets.flatMap((target): Omit<DamageApplyPayload, 'messageId'>[] =>
      target.spared !== undefined
        ? []
        : target.coverId !== undefined
          ? [{ coverId: target.coverId }]
          : target.tokenId
            ? [{ tokenId: target.tokenId, location: 'body' }]
            : [],
    );
  }
  if (damage.targetCoverId !== undefined) return [{ coverId: damage.targetCoverId }];
  if (damage.targetVehicleId !== undefined) {
    return [
      {
        vehicleId: damage.targetVehicleId,
        ...(damage.targetWindow ? { window: damage.targetWindow } : {}),
      },
    ];
  }
  if (damage.targetTokenId) return [{ tokenId: damage.targetTokenId }];
  return [];
}

/**
 * Damage rolled for an attack settles itself (03.10, decyzja MG po T8b: „dodaj
 * poprawkę, żeby nie potrzebowały tej akceptacji”). Until then the hit waited
 * for the GM's „Zastosuj", and the card that said what it did arrived long
 * after the dice — on the GM's time, not the shooter's.
 *
 * The same road as the button (`applyDamageRollTo`), one call per target, so
 * „Cofnij" still takes the grenade back off one person at a time. A target that
 * is gone by now (a token deleted mid-fight) is skipped rather than failing the
 * roll: the dice already fell, and the GM can still point „Zastosuj" elsewhere.
 */
export async function settleDamageRoll(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  rollMessageId: number,
  roll: RollResult,
): Promise<void> {
  if (roll.damage?.attackMessageId === undefined) return;
  for (const target of namedTargetsOf(roll)) {
    try {
      await applyDamageRollTo(
        deps,
        campaignId,
        user,
        { messageId: rollMessageId, ...target },
        rollMessageId,
      );
    } catch (error) {
      if (!(error instanceof RealtimeError)) throw error;
    }
  }
}

/** Rewrites an attack card in place and pushes it to the table (the dodge's road). */
export async function rewriteAttackCard(
  deps: RealtimeDeps,
  campaignId: string,
  attackMessageId: number,
  rewrite: (attack: NonNullable<RollResult['attack']>) => NonNullable<RollResult['attack']> | null,
): Promise<void> {
  const message = await deps.ctx.prisma.chatMessage.findUnique({ where: { id: attackMessageId } });
  if (!message || message.campaignId !== campaignId || !message.payload) return;
  const roll = JSON.parse(message.payload) as RollResult;
  if (!roll.attack) return;
  const attack = rewrite(roll.attack);
  if (!attack) return;
  const saved = await deps.ctx.prisma.chatMessage.update({
    where: { id: message.id },
    data: { payload: JSON.stringify({ ...roll, attack }) },
    include: INCLUDE_CHAT_NAMES,
  });
  await broadcastRedactedChatMessage(deps, campaignId, toChatMessageView(saved), 'chat:update');
}

/**
 * Every application of this damage roll was taken back — the hit is open again
 * and may be rolled anew (#56: „Przerzut tylko po »Cofnij« MG”). A roll that
 * was never settled anywhere stays rolled: nothing about it was undone.
 */
async function reopenAttackAfterUndo(
  deps: RealtimeDeps,
  campaignId: string,
  rollMessageId: number,
): Promise<void> {
  const rollMessage = await deps.ctx.prisma.chatMessage.findUnique({
    where: { id: rollMessageId },
  });
  if (!rollMessage?.payload) return;
  const attackMessageId = (JSON.parse(rollMessage.payload) as RollResult).damage?.attackMessageId;
  if (attackMessageId === undefined) return;
  const logs = await deps.ctx.prisma.chatMessage.findMany({
    where: { campaignId, kind: 'damage', id: { gt: rollMessageId } },
    select: { payload: true },
  });
  const live = logs.some((log) => {
    if (!log.payload) return false;
    const entry = JSON.parse(log.payload) as DamageLogEntry;
    return entry.sourceMessageId === rollMessageId && !entry.undone;
  });
  if (live) return;
  await rewriteAttackCard(deps, campaignId, attackMessageId, (attack) => {
    if (attack.damageRollId !== rollMessageId) return null;
    const { damageRollId: _rolled, ...open } = attack;
    return open;
  });
}

async function applyDamageCard(
  deps: RealtimeDeps,
  user: SessionUser,
  payload: DamageApplyPayload | undefined,
  campaignId: string,
  sourceMessageId: number,
  afterMessageId?: number,
): Promise<{ messageId: number }> {
  const roll = await loadDamageRoll(deps, campaignId, sourceMessageId);

  // Stage 16c: the thing taking the hit may be a cover. Its whole path is
  // three lines long and shares nothing with the sheet — no armour, no
  // injury table, no Death Save — so it forks here rather than growing
  // branches inside `applyDamageToSheet`.
  // Etap 65d1: auto albo jego szyba — droga jak osłony, z OB kadłuba.
  if (payload?.vehicleId !== undefined) {
    const view = await applyDamageToVehicleRow(
      deps,
      campaignId,
      user,
      payload.vehicleId,
      payload.window,
      roll,
    );
    const entry: DamageLogEntry = {
      ...view.log,
      sourceMessageId,
      targetVehicleId: view.sceneVehicleId,
      ...(view.window ? { targetWindow: view.window } : {}),
      ...(view.wheel ? { vehicleWheel: view.wheel } : {}),
      targetName: view.name,
      characterId: null,
      targetOwnerId: null,
    };
    const logged = await logDamage(deps, campaignId, user.id, entry);
    return { messageId: logged.id };
  }
  if (payload?.coverId !== undefined) {
    const view = await applyDamageToCoverRow(deps, campaignId, payload.coverId, roll);
    const entry: DamageLogEntry = {
      ...view.log,
      sourceMessageId,
      targetCoverId: view.coverId,
      targetName: view.name,
      characterId: null,
      // A car has no owner to keep its numbers from: everybody at the table
      // can see the bonnet coming apart.
      targetOwnerId: null,
    };
    const logged = await logDamage(deps, campaignId, user.id, entry);
    return { messageId: logged.id };
  }

  const { token, scene } = await requireCampaignToken(
    deps.ctx.prisma,
    campaignId,
    payload?.tokenId,
  );

  const location = isValidHitLocation(payload?.location)
    ? payload.location
    : isValidHitLocation(roll.damage?.location)
      ? roll.damage.location
      : 'body';
  if (payload?.armorSp !== undefined) {
    if (
      typeof payload.armorSp !== 'number' ||
      !Number.isInteger(payload.armorSp) ||
      payload.armorSp < 0 ||
      payload.armorSp > ARMOR_SP_MAX
    ) {
      throw new RealtimeError('BAD_REQUEST');
    }
  }

  // Stage 16g: the round that was fired, carried by the damage roll itself.
  // Read from the stored message like every other number here — a client
  // naming its own ammunition would be a client choosing its own armour
  // penetration.
  const ammo = readRollAmmo(roll);
  // Same rule, same reason (s. 170): the aim point rides on the stored roll,
  // so the leg breaks because of the shot that was aimed, not because of what
  // the client puts in the payload now.
  const aimedAt = readRollAimPoint(roll);
  // „to była maczeta" — a fact about the swing, read where the swing was
  // stored (s. 176). Same reasoning as the two above.
  const halvesArmor = readRollHalvesArmor(roll);
  // The fence between the shot and this figure (stage 42b) — off the card when
  // the attack named them, measured on the map when it did not.
  const barrierSp = await barrierSpOfHit(deps, roll, scene, {
    tokenId: token.id,
    at: tokenCentre(toTokenView(token, true), toSceneView(scene)),
  });

  const request: SheetDamageRequest = {
    // Autofire rolls 2d6 and multiplies the sum (stage 16); the factor is
    // read off the stored roll, never off the client's request.
    damage: damageTotal(roll),
    criticalInjury: roll.criticalDamage === true,
    // Every damage card is a weapon's — a melee or ranged attack (s. 187).
    fromAttack: true,
    location,
    ...(payload?.armorSp !== undefined ? { armorSp: payload.armorSp } : {}),
    ...(payload?.ignoreArmor === true || roll.damage?.ignoreArmor ? { ignoreArmor: true } : {}),
    ...(ammo ? { ammo } : {}),
    // Only while „Zastosuj" still points where the shot did: the GM may move
    // the damage onto somebody else, and a leg aimed at one person must not
    // break another's (the head keeps working because it is `location`).
    ...(aimedAt && roll.damage?.targetTokenId === token.id ? { aimedAt } : {}),
    ...(halvesArmor ? { halvesArmor: true } : {}),
    ...(barrierSp > 0 ? { barrierSp } : {}),
  };

  const landed = await applyDamageToFigure(deps, campaignId, scene, token, request, afterMessageId);
  const log = landed.log;
  const character = landed.character;

  // „Gdy ten typ amunicji po przejściu przez zbroję celu zadaje mu obrażenia,
  // cel zostaje także podpalony" (s. 346) — through the armour and *hurting*,
  // so a round the vest stopped sets nobody alight. The status then burns on
  // the ordinary end-of-turn path from 14e.
  const ignited =
    ammo?.ignites && log.damageThrough > 0
      ? await igniteToken(deps, campaignId, token.id, ammo.ignites)
      : null;

  // „Modyfikator ... znika, gdy tylko uda ci się pokonać wroga" (s. 194,
  // stage 23c). Zero Hit Points is where this project already draws „pokonany"
  // — it is the line that makes somebody Mortally Wounded — so everybody who
  // backed down from this one stops being afraid of them here.
  //
  // Whom it freed is written into the card, because „Cofnij" has to be able to
  // put the fear back: re-ticking the sticker by hand restores half a penalty
  // and no one can tell (the address in `statusData` is the other half).
  const fearCleared =
    log.hp && log.hp.after <= 0
      ? await clearFacedownFear(deps, campaignId, token.sceneId, token.id)
      : [];

  const entry: DamageLogEntry = {
    ...log,
    ...(ignited ? describeIgnition(log, ammo!.ignites!, ignited) : {}),
    ...(fearCleared.length > 0 ? { fearCleared } : {}),
    sourceMessageId,
    targetTokenId: token.id,
    targetName: tokenTableName(token, token.name),
    characterId: character?.id ?? null,
    targetOwnerId: character?.ownerId ?? token.ownerId,
  };
  const view = await logDamage(deps, campaignId, user.id, entry);
  return { messageId: view.id };
}

/**
 * One hit landing on one figure — the whole of stage 15, socket-free.
 *
 * Split out of `damage:apply` in stage 26f, when a defended zone needed to hurt
 * somebody without a chat card to press „Zastosuj" on. Everything the GM's
 * button did stays here: a sheet takes it through `applyDamageToSheet` (armour,
 * ablation, the Critical Injury table, the spine wound's debt against the next
 * turn), a statist takes it on its token with its own Stopping Power, and both
 * push what changed back out to the table.
 *
 * What it deliberately does *not* do is write the chat card: the two callers
 * carry different things on theirs (a source message id here, the system's name
 * on the zone's), and a card is the one part of a hit that is not arithmetic.
 */
export async function applyDamageToFigure(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  token: Token,
  request: SheetDamageRequest,
  /**
   * The damage roll the hit belongs to, when it settles itself (03.10): the
   * spark and the number then wait for those dice like the shot's bang does.
   */
  afterMessageId?: number,
): Promise<{ log: SheetDamageLog; character: Character | null }> {
  const landed = await landDamageOnFigure(deps, campaignId, scene, token, request);
  // Maszyna, która właśnie padła, jest gorącym wrakiem (etap 75c).
  await heatAfterWreck(deps, campaignId, scene, token, landed.log.hp);
  await emitMapFx(deps, campaignId, scene, damageMapFx(landed.log, token, scene), afterMessageId);
  // Pies, który stał na nogach, skowyczy z bólu; leżący już milczy.
  if (landed.character && landed.log.hpLost > 0 && (landed.log.hp?.before ?? 0) > 0) {
    await animalFightVoice(deps, token, landed.character, 'pain');
  }
  return landed;
}

/**
 * What a hit leaves on the map (stage 27i): a flash where it landed and the
 * number that came out of it.
 *
 * The number is `hpLost` rather than `damageRolled`, because the map shows what
 * the figure *lost*, not what the dice showed — a vest that ate all of it is
 * the more interesting fact, and it gets said in a word instead of a „−0" the
 * table would read as a bug. The Critical Injury rides along as its own label,
 * staggered by the renderer, for the same reason the card lists it separately:
 * it is a second thing that happened, not a bigger version of the first.
 *
 * Deliberately **not** gated on who may see the Hit Points. The chat card is
 * already public down to the damage number (only the absolute HP is redacted,
 * stage 15), and the effect channel gates on something stricter anyway: whether
 * the figure is visible at all.
 */
function damageMapFx(
  log: SheetDamageLog,
  token: Token,
  scene: Pick<Scene, 'gridSizePx'>,
): MapFxEffect[] {
  const at = fxCentre(token, scene);
  // A fence that ate the whole round gets the credit rather than a vest that
  // never felt it (stage 42b).
  const barrierAteIt = log.barrierSp !== undefined && log.barrierSp >= log.damageRolled;
  // The picture on the figure (17.10) grows with what the hit cost — a graze
  // and a round that took half the figure must not look the same.
  const max = log.hp?.max ?? 0;
  const weight = log.injury ? 'crit' : log.hpLost > 0 ? 'wound' : 'armor';
  const effects: MapFxEffect[] = [
    {
      kind: 'hit',
      at,
      size: token.size,
      weight,
      strength: max > 0 ? Math.min(1, log.hpLost / max) : 0,
      // The table hears whether it *hurt* (04.11, zlecenie MG): a round the vest
      // ate is a dull thud, one that took Hit Points is a wet, painful one.
      sound: weight === 'armor' ? 'impact' : 'wound',
    },
  ];
  effects.push(
    log.hpLost > 0
      ? { kind: 'float', at, text: `−${log.hpLost}`, tone: 'damage' }
      : { kind: 'float', at, text: barrierAteIt ? 'BARIERA' : 'PANCERZ', tone: 'note' },
  );
  if (log.injury) effects.push({ kind: 'float', at, text: 'KRYTYK', tone: 'crit' });
  return effects;
}

/** The arithmetic of one hit, with nothing drawn — see `applyDamageToFigure`. */
async function landDamageOnFigure(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  token: Token,
  request: SheetDamageRequest,
): Promise<{ log: SheetDamageLog; character: Character | null }> {
  let character: Character | null = null;
  if (token.characterId) {
    character = await deps.ctx.prisma.character.findUnique({ where: { id: token.characterId } });
  }

  if (character) {
    // The injury table is campaign data: imported files plus whatever the GM
    // typed in (the head table has no free source — see tools/import).
    const compendium = await buildCompendiumSync(deps, campaignId);
    // „Za 2 punkty zmniejsz o 1 pierwsze obrażenia otrzymane w tej Rundzie"
    // (Redukcja obrażeń, s. 146). Claimed here rather than at the attack,
    // because the rule counts damage *received* from anything at all — a
    // grenade, a burning floor, a fall — and every one of those arrives down
    // this one function. Only a figure in a running fight has a Round to be
    // first in; see `round-once.ts`.
    const reduction = readSheetCombatAwareness(character, deps.ctx.cpred).damageReduction;
    const reduced =
      reduction > 0 &&
      (await claimRoundOnce(deps.ctx.prisma, token.sceneId, token.id, 'damageReduction'));
    const applied = applyDamageToSheet(
      character,
      deps.ctx.cpred,
      reduced ? { ...request, damageReduction: reduction } : request,
      compendium.entries,
      createMixedRng(),
    );
    if (reduced && !applied.log.damageReduced && applied.log.hpLost === 0) {
      // Cios, który nie przebił pancerza, nie jest „pierwszymi obrażeniami
      // otrzymanymi” — Redukcja liczy się od tego, co doszło do PW (30a).
      await releaseRoundOnce(deps.ctx.prisma, token.id, 'damageReduction');
    } else if (
      !reduced &&
      reduction > 0 &&
      applied.log.hpLost > 0 &&
      (await roundOnceSpent(deps.ctx.prisma, token.sceneId, token.id, 'damageReduction'))
    ) {
      applied.log.reductionSpent = true;
    }
    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: { data: applied.data },
    });
    await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
    // Refreshes HP bars and, since stage 15, the wound status badges.
    await emitTokensOfCharacter(deps, campaignId, saved);
    // „Uraz kręgosłupa: w swojej kolejnej Turze nie możesz wykonać Akcji"
    // (stage 14e). The debt is against a turn that has not begun — and this
    // hit may well have landed on somebody else's turn — so it is written on
    // the tracker row and spent when the victim's own turn starts.
    if (applied.carry) {
      await oweCarryToToken(deps, token.sceneId, token.id, applied.carry);
      await emitCombatOfScene(deps, campaignId, scene);
    }
    return { log: applied.log, character: saved };
  }

  const hp = tokenOwnHp(token);
  if (!hp) throw new RealtimeError('TOKEN_HAS_NO_HP');
  // Kółko na mapie bez karty: same PW, żadnego pancerza i żadnych ran — nie ma
  // ich gdzie zapisać. Figura ostatystykowana jedzie od 38a gałęzią karty wyżej,
  // więc jej OB ściera się i jej rany zapisują dokładnie tak, jak graczowi.
  const applied = applyDamageToTokenHp(hp, request);
  await deps.ctx.prisma.token.update({
    where: { id: token.id },
    data: {
      hpCurrent: applied.hp.current,
      statuses: JSON.stringify(sheetWoundStatuses(parseTokenStatuses(token), applied.hp)),
    },
  });
  await emitTokensById(deps, campaignId, [token.id]);
  return { log: applied.log, character: null };
}

/**
 * The round carried by a damage roll (stage 16g).
 *
 * Stored under `RollDamageMeta.system`, which the dice engine treats as opaque —
 * so this is where CP RED reads it back. A message written before the stage
 * simply has none, and every flag is then absent, which is exactly „ordinary
 * ammunition".
 */
function readRollAmmo(roll: RollResult): CpredAmmoProfile | null {
  const system = roll.damage?.system;
  if (!system || typeof system !== 'object') return null;
  const ammo = (system as { ammo?: unknown }).ammo;
  if (!ammo || typeof ammo !== 'object') return null;
  const candidate = ammo as Partial<CpredAmmoProfile>;
  if (typeof candidate.id !== 'string' || typeof candidate.name !== 'string') return null;
  return { ...(candidate as CpredAmmoProfile), patterns: candidate.patterns ?? [] };
}

/**
 * SP of the barriers a hit came through on its way to this target (stage 42b).
 *
 * Three answers, in the order they are trusted:
 *
 *  - an **area** measured a line to every figure and car it reached when it went
 *    off, and wrote the number into that target's row;
 *  - a **shot** measured the line to the target it named, and wrote it on the card
 *    — it is used only while „Zastosuj" still points there, exactly as the aimed
 *    leg is;
 *  - **anybody else** (the GM moved the damage onto a figure the attack never
 *    named): measured again now, from where the line starts — the crater of a
 *    blast, or wherever the shooter stands by now (decision of the GM, 13.09.2026).
 *    A shooter gone from this scene leaves no line to measure, and no barrier.
 *
 * Every number is read off the stored messages or the map; the client names only
 * the target, as it always has.
 */
async function barrierSpOfHit(
  deps: RealtimeDeps,
  roll: RollResult,
  scene: Scene,
  target:
    | { tokenId: string; at: ScenePoint }
    | { coverId: number; cover: { x: number; y: number; width: number; height: number } },
): Promise<number> {
  const damage = roll.damage;
  if (!damage) return 0;
  const named = (row: { tokenId?: string; coverId?: number }) =>
    'tokenId' in target ? row.tokenId === target.tokenId : row.coverId === target.coverId;

  if (damage.areaTargets) {
    const entry = damage.areaTargets.find(named);
    if (entry) return wholeSp(entry.barrierArmor);
  } else if (named({ tokenId: damage.targetTokenId, coverId: damage.targetCoverId })) {
    return wholeSp((damage.system as { barrierSp?: unknown } | undefined)?.barrierSp);
  }

  const from = await barrierOriginPoint(deps, readRollBarrierFrom(roll), scene);
  if (!from) return 0;
  const to = 'tokenId' in target ? target.at : nearestPointOfCover(from, target.cover);
  return barrierArmorBetween(deps.ctx.prisma, scene.id, from, to);
}

/** A stored SP, trusted only as a whole non-negative number. */
function wholeSp(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0;
}

/** Where a hit's line started (stage 42b), off the stored roll. */
function readRollBarrierFrom(roll: RollResult): CpredBarrierOrigin | null {
  const system = roll.damage?.system;
  if (!system || typeof system !== 'object') return null;
  const from = (system as { barrierFrom?: unknown }).barrierFrom;
  if (!from || typeof from !== 'object') return null;
  const candidate = from as Record<string, unknown>;
  if (typeof candidate.tokenId === 'string') return { tokenId: candidate.tokenId };
  if (
    typeof candidate.sceneId === 'string' &&
    typeof candidate.x === 'number' &&
    Number.isFinite(candidate.x) &&
    typeof candidate.y === 'number' &&
    Number.isFinite(candidate.y)
  ) {
    return { sceneId: candidate.sceneId, x: candidate.x, y: candidate.y };
  }
  return null;
}

/** That origin as a point on this scene, or null when it is not on it. */
async function barrierOriginPoint(
  deps: RealtimeDeps,
  origin: CpredBarrierOrigin | null,
  scene: Scene,
): Promise<ScenePoint | null> {
  if (!origin) return null;
  if ('tokenId' in origin) {
    const shooter = await deps.ctx.prisma.token.findUnique({ where: { id: origin.tokenId } });
    if (!shooter || shooter.sceneId !== scene.id) return null;
    return tokenCentre(toTokenView(shooter, true), toSceneView(scene));
  }
  return origin.sceneId === scene.id ? { x: origin.x, y: origin.y } : null;
}

/** Whether the hit only meets half the armour (s. 176), off the stored roll. */
function readRollHalvesArmor(roll: RollResult): boolean {
  const system = roll.damage?.system;
  if (!system || typeof system !== 'object') return false;
  return (system as { halvesArmor?: unknown }).halvesArmor === true;
}

/** The Aimed Shot this damage follows (s. 170), off the stored roll. */
function readRollAimPoint(roll: RollResult): CpredAimPoint | null {
  const system = roll.damage?.system;
  if (!system || typeof system !== 'object') return null;
  const aimedAt = (system as { aimedAt?: unknown }).aimedAt;
  return isCpredAimPoint(aimedAt) ? aimedAt : null;
}

/** The fire this hit started, written into the log the card renders. */
function describeIgnition(
  log: SheetDamageLog,
  ignites: { statusId: string; damage: number },
  applied: AppliedStatusEffect,
): Pick<DamageLogEntry, 'ammo' | 'statusesAdded' | 'statusValuesBefore'> {
  const note = `Podpalony — ${ignites.damage} obr./turę`;
  return {
    ...(log.ammo
      ? { ammo: { ...log.ammo, notes: [...(log.ammo.notes ?? []), note] } }
      : { ammo: { name: 'Amunicja zapalająca', notes: [note] } }),
    // Only a status this hit actually put on comes off again: raising an
    // existing fire from 2 to 4 must not let „Cofnij" extinguish it.
    ...(applied.added ? { statusesAdded: [ignites.statusId] } : {}),
    statusValuesBefore: { [ignites.statusId]: applied.damageBefore },
  };
}

function parseTokenStatuses(token: Token): string[] {
  try {
    const parsed: unknown = JSON.parse(token.statuses);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * MG nadaje ranę krytyczną z ręki (sesja naprawcza 22.08).
 *
 * Do tej pory rana wchodziła na kartę **wyłącznie** z rzutu obrażeń z dwiema
 * szóstkami (1/36) albo z nietrafionego testu amunicji z 16h — a karta postaci
 * potrafiła rany tylko usuwać. MG, który chciał komuś złamać rękę fabularnie
 * („spadasz z drabiny"), nie miał czym; RAW zresztą pozwala mu ją przypisać.
 * To blokowało też oględziny trzech ścieżek naraz (odmowa Akcji przy Urazie
 * kręgosłupa z 14e, wiersz rany w panelu z 27b).
 *
 * Rana wchodzi **tą samą** funkcją co rzut (`applyForcedFailureToSheet`), więc
 * niesie wszystko, co niosłaby wylosowana: karę do RUCH-u, dopłatę do Testu
 * Przeżywalności, flagi tur z 14e i wpis w liczniku „na minutę". Karta na
 * czacie jest zwykłą kartą obrażeń, dzięki czemu „Cofnij" zdejmuje ranę bez
 * jednej nowej linii kodu.
 */
/**
 * Ranę nadaną figurze wskazanej **żetonem** przekłada na jej kartę (31.08, 38a).
 *
 * Do 38a była to osobna gałąź zapisu: figura bez karty trzymała rany w profilu
 * bojowym żetonu. Od 38a każda ostatystykowana figura ma kartę, więc zostaje
 * z tego samo tłumaczenie „ten żeton → ta karta" i zdarzenie kończy bieg
 * w tej samej gałęzi, co rana gracza.
 *
 * Żeton bez karty jest odmawiany, a nie obsługiwany zdaniem na czacie: krążek,
 * który nie ma gdzie zapisać rany, dostałby kartę mówiącą o ranie, której nikt
 * potem nie znajdzie ani nie załata.
 */
async function characterIdOfFigure(
  deps: RealtimeDeps,
  campaignId: string,
  tokenId: unknown,
): Promise<string> {
  if (typeof tokenId !== 'string' || tokenId.length === 0) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const { token } = await requireCampaignToken(deps.ctx.prisma, campaignId, tokenId);
  if (!token.characterId) throw new RealtimeError('TOKEN_HAS_NO_PROFILE');
  return token.characterId;
}

export const characterInjuryEvent = defineEvent<CharacterInjuryPayload>({
  name: 'character:injury',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const characterId = payload?.characterId;
    const injuryId = payload?.injuryId;
    if (typeof injuryId !== 'string') throw new RealtimeError('BAD_REQUEST');
    // Figurę można wskazać żetonem zamiast kartą (31.08) — to jedna czynność
    // MG, „ta figura łamie rękę", a od 38a także jedna gałąź zapisu.
    const targetId =
      typeof characterId === 'string'
        ? characterId
        : await characterIdOfFigure(deps, campaignId, payload?.tokenId);
    const character = await deps.ctx.prisma.character.findUnique({ where: { id: targetId } });
    if (!character || character.campaignId !== campaignId) {
      throw new RealtimeError('CHARACTER_NOT_FOUND');
    }

    const compendium = await buildCompendiumSync(deps, campaignId);
    const entry = compendium.entries.find(
      (row) => row.id === injuryId && isCriticalInjuryEntry(row),
    );
    if (!entry) throw new RealtimeError('UNKNOWN_INJURY');
    const given = await giveCriticalInjury(
      deps,
      campaignId,
      user.id,
      character,
      injuryId,
      'Ranę nadał MG — bez rzutu na obrażenia.',
    );
    // Rana, którą postać już ma, nie dubluje się (ta sama reguła co przy
    // drugim granacie w tej samej minucie) — i wtedy nie ma czego zapisywać.
    if (!given) throw new RealtimeError('INJURY_ALREADY_THERE');
  },
});

/**
 * Rana Krytyczna bez rzutu na obrażenia — z ręki MG (`character:injury`) albo
 * z taranowania (65d2, „Odgięciowy uraz kręgosłupa szyjnego”). Zapis karty,
 * dług rany w walce (14e) i wpis na czacie. `false`, gdy postać już ją ma.
 */
export async function giveCriticalInjury(
  deps: RealtimeDeps,
  campaignId: string,
  authorId: string,
  character: Character,
  injuryId: string,
  note: string,
): Promise<boolean> {
  const compendium = await buildCompendiumSync(deps, campaignId);
  const applied = applyForcedFailureToSheet(
    character,
    deps.ctx.cpred,
    { damage: 0, injuryIds: [injuryId] },
    compendium.entries,
  );
  if (!applied.log.injury) return false;

  const saved = await deps.ctx.prisma.character.update({
    where: { id: character.id },
    data: { data: applied.data },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
  await emitTokensOfCharacter(deps, campaignId, saved);

  // Rana nadana w środku walki zabiera to, co zabrałaby wylosowana (14e).
  if (applied.carry) {
    const tokens = await deps.ctx.prisma.token.findMany({
      where: { characterId: character.id },
      include: { scene: true },
    });
    for (const token of tokens) {
      if (token.scene.campaignId !== campaignId) continue;
      await oweCarryToToken(deps, token.sceneId, token.id, applied.carry);
      await emitCombatOfScene(deps, campaignId, token.scene);
    }
  }

  const log: DamageLogEntry = {
    ...applied.log,
    targetName: character.name,
    characterId: character.id,
    targetOwnerId: character.ownerId,
    injuryNote: note,
  };
  await logDamage(deps, campaignId, authorId, log);
  return true;
}

export const damageUndoEvent = defineEvent<DamageUndoPayload, void>({
  name: 'damage:undo',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const messageId = requireMessageId(payload?.messageId);
    const message = await deps.ctx.prisma.chatMessage.findUnique({
      where: { id: messageId },
      include: INCLUDE_CHAT_NAMES,
    });
    if (
      !message ||
      message.campaignId !== campaignId ||
      message.kind !== 'damage' ||
      !message.payload
    ) {
      throw new RealtimeError('MESSAGE_NOT_FOUND');
    }
    const entry = JSON.parse(message.payload) as DamageLogEntry;
    if (entry.undone) throw new RealtimeError('ALREADY_UNDONE');

    // A wrecked car welds itself back together (stage 16c). Cheap and complete:
    // a cover's whole state is one number, so there is nothing else to restore
    // — and it is the reason a destroyed cover stays on the map as a wreck
    // instead of being deleted, which „Cofnij" could not undo.
    if (entry.targetCoverId !== undefined && entry.hp) {
      const cover = await deps.ctx.prisma.cover.findUnique({
        where: { id: entry.targetCoverId },
        include: { scene: true },
      });
      if (cover && cover.scene.campaignId === campaignId) {
        await deps.ctx.prisma.cover.update({
          where: { id: cover.id },
          data: { hpCurrent: Math.max(0, Math.min(entry.hp.before, cover.hpMax)) },
        });
        await emitCovers(deps, campaignId, cover.scene);
      }
    }

    // Koło (24.11): wraca liczba przestrzelonych (i utrzymanych, 27.11) kół
    // i prędkość sprzed trafienia (najwyżej prędkość maksymalna po cofnięciu).
    if (entry.targetVehicleId !== undefined && entry.vehicleWheel) {
      const placed = await deps.ctx.prisma.sceneVehicle.findUnique({
        where: { id: entry.targetVehicleId },
        include: { vehicle: true, scene: true },
      });
      if (placed && placed.scene.campaignId === campaignId) {
        const stats = readCpredVehicle(placed.vehicle.system);
        const shotByThisHit = entry.vehicleWheel.after - entry.vehicleWheel.before;
        const restored = readCpredVehicle({
          ...stats,
          wheelsShot: Math.max(0, stats.wheelsShot - shotByThisHit),
          wheelsHeld: Math.max(0, stats.wheelsHeld - (entry.vehicleWheel.held ? 1 : 0)),
        });
        const wheel = entry.vehicleWheel;
        await deps.ctx.prisma.sceneVehicle.update({
          where: { id: placed.id },
          data:
            wheel.startSpeedBefore !== undefined
              ? { startSpeed: wheel.startSpeedBefore }
              : {
                  speed: Math.min(cpredVehicleTopSpeed(restored), Math.max(0, wheel.speedBefore)),
                },
        });
        const saved = await deps.ctx.prisma.vehicle.update({
          where: { id: placed.vehicleId },
          data: { system: JSON.stringify(restored) },
        });
        await emitVehicleUpsert(deps, campaignId, saved);
      }
    }

    // Auto (65d1): PUK albo szyba burty wracają do stanu sprzed trafienia —
    // wrak „się skleja” i wraca do jazdy (status liczy się z PUK).
    if (entry.targetVehicleId !== undefined && entry.hp) {
      const placed = await deps.ctx.prisma.sceneVehicle.findUnique({
        where: { id: entry.targetVehicleId },
        include: { vehicle: true, scene: true },
      });
      if (placed && placed.scene.campaignId === campaignId) {
        const stats = readCpredVehicle(placed.vehicle.system);
        const system =
          entry.targetWindow && isVehicleWindowSide(entry.targetWindow)
            ? { ...stats, windows: { ...stats.windows, [entry.targetWindow]: entry.hp.before } }
            : { ...stats, hp: entry.hp.before };
        const saved = await deps.ctx.prisma.vehicle.update({
          where: { id: placed.vehicleId },
          data: { system: JSON.stringify(system) },
        });
        await emitVehicleUpsert(deps, campaignId, saved);
      }
    }

    // Statuses the hit put on come off first: a restored sheet that stays
    // „Nieprzytomny" looks like the undo half-worked (stage 14d).
    if (entry.targetTokenId && entry.statusesAdded && entry.statusesAdded.length > 0) {
      const token = await deps.ctx.prisma.token.findUnique({ where: { id: entry.targetTokenId } });
      if (token) {
        const statuses = parseTokenStatuses(token).filter(
          (id) => !entry.statusesAdded!.includes(id),
        );
        // Razem z naklejką schodzi to, co przy niej wisiało: zegar „na minutę"
        // i lista cyborgizacji wyłączonych Impulsem (04.09.2026). Do tej sesji
        // zostawały w `statusData` po cofniętym trafieniu, więc następna walka
        // zgłaszała „Minęła minuta" dla statusu, którego już nie było.
        let statusData = token.statusData;
        for (const id of entry.statusesAdded) {
          statusData = writeSheetStatusTimer(statusData, id, null);
        }
        await deps.ctx.prisma.token.update({
          where: { id: token.id },
          data: { statuses: JSON.stringify(statuses), statusData },
        });
      }
    }
    // A fire this hit only made *fiercer* goes back to what it was (stage 16g).
    if (entry.targetTokenId && entry.statusValuesBefore) {
      await restoreStatusValues(deps, campaignId, entry.targetTokenId, entry.statusValuesBefore);
    }
    // The enemy never went down after all, so the Konfrontacja they lost is
    // unwon again and the −2 comes back to everybody it left (stage 23c).
    if (entry.targetTokenId && entry.fearCleared && entry.fearCleared.length > 0) {
      await restoreFacedownFear(deps, campaignId, entry.fearCleared, entry.targetTokenId);
    }
    // The hit unhappened, so the Round's first damage has not happened either
    // (stage 30a) — otherwise a Solo would spend their Redukcja obrażeń on a
    // card the GM took straight back.
    if (entry.damageReduced && entry.targetTokenId) {
      await releaseRoundOnce(deps.ctx.prisma, entry.targetTokenId, 'damageReduction');
    }

    if (entry.characterId) {
      const character = await deps.ctx.prisma.character.findUnique({
        where: { id: entry.characterId },
      });
      // A deleted sheet leaves nothing to restore — the entry is still marked
      // as taken back, so the card stops offering a button that cannot work.
      if (character && character.campaignId === campaignId) {
        const restored = undoDamageOnSheet(character, deps.ctx.cpred, entry);
        const saved = await deps.ctx.prisma.character.update({
          where: { id: character.id },
          data: { data: restored.data },
        });
        await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
        await emitTokensOfCharacter(deps, campaignId, saved);
      }
    } else if (entry.hp && entry.targetTokenId) {
      const tokenId = entry.targetTokenId;
      const token = await deps.ctx.prisma.token.findUnique({ where: { id: tokenId } });
      if (token) {
        const hp: TokenHp = { current: entry.hp.before, max: entry.hp.max };
        // Pancerz cofa się razem z PW na gałęzi karty wyżej (etap 38a): figura,
        // która ma OB, ma też kartę, a ta idzie przez `restoreSheetDamage`.
        // Tu zostaje kółko bez karty, które pancerza nie nosi.
        await deps.ctx.prisma.token.update({
          where: { id: token.id },
          data: {
            hpCurrent: hp.current,
            statuses: JSON.stringify(sheetWoundStatuses(parseTokenStatuses(token), hp)),
          },
        });
        await emitTokensById(deps, campaignId, [token.id]);
      }
    }

    const undoneEntry: DamageLogEntry = { ...entry, undone: true, undoneByName: user.name };
    const updated = await deps.ctx.prisma.chatMessage.update({
      where: { id: message.id },
      data: { payload: JSON.stringify(undoneEntry) },
      include: INCLUDE_CHAT_NAMES,
    });
    await broadcastRedactedChatMessage(deps, campaignId, toChatMessageView(updated), 'chat:update');
    if (entry.sourceMessageId !== undefined) {
      await reopenAttackAfterUndo(deps, campaignId, entry.sourceMessageId);
    }
  },
});
