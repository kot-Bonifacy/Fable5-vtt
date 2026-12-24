import type { FastifyInstance } from 'fastify';
import type { Server as SocketIOServer } from 'socket.io';
import type { CampaignCopyFailedPush, CampaignSummary, SessionUser } from '@vtt/shared';
import { ROLE_ADMIN, createServerHello } from '@vtt/shared';
import type { AppContext } from '../context.js';
import { SESSION_COOKIE, resolveSession } from '../auth/sessions.js';
import { SocketRateLimiter } from '../rate-limit.js';
import { armSessionExpiry, sessionRoom } from './session-guard.js';
import { registerEvents, type RealtimeDeps, type RealtimeEvent } from './registry.js';
import { RoomSequences, gmRoom } from './state.js';
import { broadcastPresence } from './presence.js';
import { releaseSocketAim, tokenAimEvent } from './aim.js';
import { tokenTargetEvent } from './target.js';
import { ADMIN_ROOM } from './admin-room.js';
import { resolveSocketCampaign } from './campaigns.js';
import {
  campaignOpenEvent,
  resumeSessions,
  seatSocket,
  sessionEndEvent,
  sessionStartEvent,
  sweepSessions,
} from './sessions.js';
import { SessionClock } from './session-clock.js';
import { chatClearEvent, chatHistoryEvent, chatSendEvent } from './chat.js';
import { diceSkinEvent } from './dice-skins.js';
import { sceneFromTemplateEvent, sceneResetEvent, sceneTemplatesEvent } from './scene-templates.js';
import {
  sceneActivateEvent,
  sceneCreateEvent,
  sceneDeleteEvent,
  sceneUpdateEvent,
  sceneViewEvent,
} from './scenes.js';
import { tokenJumpEvent, tokenJumpOptionsEvent } from './jump.js';
import {
  combatAddEvent,
  combatOrderEvent,
  combatRerollTieEvent,
  combatRollAllEvent,
  combatRollEvent,
  combatSetInitiativeEvent,
  combatStartEvent,
} from './combat.js';
import {
  combatActionEvent,
  combatAllowEvent,
  combatOverspendEvent,
  combatEndEvent,
  combatHoldEvent,
  combatHoldReleaseEvent,
  combatNextEvent,
  combatPreviousEvent,
  combatRemoveEvent,
  combatResetTurnEvent,
  combatTerrainEvent,
} from './combat-actions.js';
import { grappleActionEvent, grappleAttemptEvent, grappleResistEvent } from './grapple.js';
import {
  facedownAttemptEvent,
  facedownConcedeEvent,
  facedownResistEvent,
  reputationRecogniseEvent,
} from './facedown.js';
import { tokenEffectEvent } from './turn-effects.js';
import { effectExpireEvent } from './timed-effects.js';
import { characterCreateEvent, characterDeleteEvent } from './characters.js';
import {
  creationBuyEvent,
  creationDiscardEvent,
  creationFinishEvent,
  creationLifepathCountEvent,
  creationLifepathRollEvent,
  creationPatchEvent,
  creationAcceptRulesEvent,
  creationDiscardPlayerEvent,
  creationPermitEvent,
  creationPermitStateEvent,
  creationPermitsEvent,
  creationRequestEvent,
  creationRerollEvent,
  creationRandomNpcEvent,
  creationTermsEvent,
  creationRollEvent,
  creationStartEvent,
  creationRanksEvent,
  creationPeekEvent,
  creationSetRankEvent,
} from './creation.js';
import { characterRollEvent } from './character-rolls.js';
import {
  characterCraftPharmaEvent,
  characterPharmaPickEvent,
  characterRestEvent,
  characterUseDoseEvent,
} from './recovery.js';
import { characterCryoEvent } from './cryo.js';
import { characterSandevistanEvent } from './sandevistan.js';
import {
  checkCallEvent,
  checkCancelEvent,
  checkRequestCancelEvent,
  checkRequestEvent,
  checkRequestResolveEvent,
} from './checks.js';
import { inventoryGiveEvent, inventoryRespondEvent, inventoryTakeEvent } from './inventory.js';
import {
  tradeAcceptEvent,
  tradeCancelEvent,
  tradeInviteEvent,
  tradeListEvent,
  tradeOfferEvent,
  tradeRespondEvent,
} from './trade.js';
import { characterCyberwareEvent } from './cyberware.js';
import { cyberwareRespondEvent } from './surgery.js';
import { chromeOfferEvent, chromeOperateEvent } from './chrome-clinic.js';
import { chromeCutEvent } from './field-harvest.js';
import { characterStashEvent } from './chrome-stash.js';
import { clinicOfferEvent, clinicTreatEvent } from './clinic.js';
import { repairShopOfferEvent, repairShopRepairEvent } from './repairshop.js';
import {
  economyAdjustEvent,
  economyBuyEvent,
  economyHistoryEvent,
  economySettleEvent,
  economyTransferEvent,
} from './economy.js';
import { characterInjuryEvent, damageApplyEvent, damageUndoEvent } from './damage.js';
import { characterStatEffectEvent } from './stat-effects.js';
import { characterChemsEvent, characterCoatWeaponEvent } from './chems.js';
import { attackRollEvent } from './attacks.js';
import { attackEvadeEvent, attackNoEvadeEvent } from './attacks/evasion.js';
import { attackSmartEvent } from './attacks/smart-round.js';
import { weaponAttachmentEvent } from './weapons/attachments.js';
import { visionModeEvent, weaponClearJamEvent, weaponDrawEvent } from './weapons/hands.js';
import { weaponReloadEvent } from './weapons/reload.js';
import { sightingLookEvent } from './sighting.js';
import { rulerClearEvent, rulerUpdateEvent } from './ruler.js';
import { mapPingEvent } from './ping.js';
import { fogPaintEvent, fogResetEvent, fogUndoEvent, sceneVisibilityEvent } from './fog.js';
import {
  openingToggleEvent,
  wallClearEvent,
  wallCreateEvent,
  wallDeleteEvent,
  wallUpdateEvent,
} from './walls.js';
import { openingLockConfigEvent, openingPickEvent } from './opening-locks.js';
import { sneakRequestEvent, sneakStopEvent } from './sneak.js';
import { coverClearEvent, coverCreateEvent, coverDeleteEvent, coverUpdateEvent } from './covers.js';
import { smokeClearEvent } from './smoke.js';
import {
  zoneClearEvent,
  zoneCreateEvent,
  zoneDeleteEvent,
  zoneDisarmEvent,
  zoneFireEvent,
  zoneFigureEvent,
  zoneUpdateEvent,
} from './zones.js';
import { backupResolveEvent } from './backup.js';
import { characterTeamHireEvent, characterTeamLoyaltyEvent } from './team.js';
import { characterHaggleEvent } from './haggle.js';
import { characterDebtEvent } from './debts.js';
import { characterFansEvent, characterPublicationEvent } from './role-records.js';
import {
  characterAdvanceEvent,
  characterRoleChangeEvent,
  characterXpAwardEvent,
  characterXpHistoryEvent,
  characterXpUnseenEvent,
  characterXpUndoEvent,
} from './advancement.js';
import {
  lightClearEvent,
  lightCreateEvent,
  lightDeleteEvent,
  lightUpdateEvent,
  sceneLightingEvent,
  tokenLightToggleEvent,
} from './lights.js';
import { explorationForgetEvent, sceneExploreEvent } from './exploration.js';
import { scenePartySightEvent } from './party-sight.js';
import {
  drawingClearEvent,
  drawingCreateEvent,
  drawingDeleteEvent,
  drawingUpdateEvent,
} from './drawings.js';
import { noteCreateEvent, noteDeleteEvent, noteUpdateEvent } from './notes.js';
import { sceneUndoEvent } from './scene-undo.js';
import { compendiumDeleteEvent, compendiumUpsertEvent } from './compendium.js';
import {
  portraitCropEvent,
  portraitVisibilityEvent,
  portraitWantEvent,
  portraitWantedEvent,
} from './portraits.js';
import { shopEntryTierEvent, shopTierEvent } from './shop.js';
import {
  tableDeleteEvent,
  tableListEvent,
  tableRollEvent,
  tableShowEvent,
  tableUpsertEvent,
} from './tables.js';
import {
  vehicleCreateEvent,
  vehicleDeleteEvent,
  vehicleRenameEvent,
  vehicleUpdateEvent,
} from './vehicles.js';
import { vehicleBuyEvent, vehicleRepairEvent, vehicleUpgradeBuyEvent } from './vehicle-shop.js';
// Nos i oczy psa (83e) wpinają się w `checkSighting` szwem `animal-hooks.ts`.
import './animal-alert.js';
import './animal-noise.js';
// Pamięć osób psa (88b) słucha haków obrażeń i leczenia z `animal-hooks.ts`.
import { animalMemoryEvent } from './animal-memory.js';
import { animalCommandEvent, animalModeEvent } from './animal-orders.js';
import { animalTurnEvent } from './animal-turn.js';
import { animalBuyEvent, animalTemperamentEvent, animalVoiceEvent } from './animals.js';
import {
  characterFleetGiftEvent,
  vehicleFamilyRepairEvent,
  vehicleFamilyUpgradeEvent,
  vehicleFleetJoinEvent,
  vehicleFleetUseEvent,
} from './fleet.js';
import { repairTargetsEvent, rollClockEvent } from './repair-work.js';
import {
  chaseMoveEvent,
  chaseRestoreEvent,
  chaseEscapeEvent,
  chaseSetSpeedEvent,
  chaseAnchorEvent,
  vehicleControlEvent,
  vehicleManeuverEvent,
  vehicleManeuverCallEvent,
  vehicleEngineEvent,
  vehicleNitroEvent,
  vehicleRefillEvent,
} from './chase-driving.js';
import { vehicleDriveEvent, vehicleStraightEvent } from './chase-drive.js';
import { chaseAutopilotEvent, chaseIntentEvent } from './chase-autopilot.js';
import { chaseRaceRollEvent, chaseRaceSkipEvent } from './chase-race.js';
import { chasePlanAnswerEvent, chasePlanEvent } from './chase-plan.js';
// Krok zostawania w tyle zatrzymanych aut poza walką — rejestruje się hakiem `emitChase`.
import { stopChaseCoast } from './chase-coast.js';
import { startAnimalIdle } from './animal-idle.js';
import { vehicleMountReloadEvent } from './vehicle-mounts.js';
import {
  chaseObstacleAnswerEvent,
  chaseVehicleAnswerEvent,
  chaseObstacleRemoveEvent,
  chaseObstacleSpawnEvent,
  vehicleSpikesEvent,
} from './chase-obstacles.js';
import {
  chasePlaceEvent,
  chaseRemoveEvent,
  vehicleAllowDriverEvent,
  vehicleExitEvent,
  vehicleSeatEvent,
} from './chase.js';
import { timeSetEvent } from './gametime.js';
import { botCreateEvent, botDeleteEvent, botDuplicateEvent, botUpdateEvent } from './bots.js';
import { botChatEvent, botTeachEvent } from './bot-chat.js';
import { botSayEvent, botStopEvent } from './bot-turns.js';
import { botActEvent, botProposalResolveEvent } from './bot-actions.js';
import { botPlayTurnEvent } from './bot-combat.js';
import { aiAskEvent, aiRefreshEvent, broadcastAiStatus, sendAiStatus } from './ai.js';
import { pushOwnerAiState } from './ai-access.js';
import { characterUpdateEvent } from './characters/update.js';
import { characterGmHoldEvent, characterPlayReadyEvent } from './characters/owner.js';
import {
  armorShieldSwapEvent,
  armorWearEvent,
  characterFieldRepairEvent,
} from './characters/armor.js';
import { characterCombatAwarenessEvent } from './characters/combat-awareness.js';
import { characterBackupCallEvent } from './characters/backup-call.js';
import { rulesAskEvent, rulesIndexEvent, rulesStatusEvent } from './rules.js';
import {
  knowledgeDeleteEvent,
  knowledgeListEvent,
  knowledgePreviewEvent,
  knowledgeReindexEvent,
  knowledgeUpsertEvent,
} from './knowledge.js';
import {
  netArchitectureDeleteEvent,
  netArchitectureGetEvent,
  netArchitectureListEvent,
  netArchitectureRollEvent,
  netArchitectureSaveEvent,
} from './netrunning.js';
import {
  netPointClearEvent,
  netPointPlaceEvent,
  netPointRemoveEvent,
  netPointUpdateEvent,
  netHackResetEvent,
  netForgetSceneEvent,
  netRunAbilityEvent,
  netRunCopyEvent,
  netRunLeaveEvent,
  netRunMoveEvent,
  netRunStartEvent,
  netScanEvent,
} from './netrun.js';
import {
  netAttackEvent,
  netGlueClearEvent,
  netIceDetectEvent,
  netIceTurnEvent,
  netProgramEvent,
} from './netcombat.js';
import { netDeviceEvent, netDeviceSwitchEvent } from './netdevices.js';
import { netDemonDetectEvent, netDemonTurnEvent } from './netdemons.js';
import { netDefensePauseEvent } from './net-defense.js';
import {
  journalDeleteEvent,
  journalListEvent,
  journalReindexEvent,
  journalSummarizeEvent,
  journalUpsertEvent,
} from './journal.js';
import {
  handoutDeleteEvent,
  handoutListEvent,
  handoutShareEvent,
  handoutUpsertEvent,
} from './handouts.js';
import { screamsheetGenerateEvent } from './screamsheets.js';
import { relationDeleteEvent, relationListEvent, relationSetEvent } from './relations.js';
import { sendStateSync, stateRequestEvent } from './sync.js';
import { exchangeCounterpartsEvent } from './exchange.js';
import {
  catalogShoppingEvent,
  merchantConfigEvent,
  merchantDealEvent,
  merchantListEvent,
  merchantAnimalEvent,
  merchantRowEvent,
  merchantViewEvent,
} from './merchant.js';
import { forgetMerchantWatcher } from './merchant-watch.js';
import { characterDeckEvent } from './deck.js';
import {
  containerConfigEvent,
  containerCreateEvent,
  containerOpenEvent,
  containerPutEvent,
  inventoryDropEvent,
} from './containers.js';
import { musicControlEvent, musicStateEvent } from './music.js';
import { netSlideEvent } from './net-slide.js';
import { tokenWalkEvent } from './tokens/walk.js';
import { tokenMoveEvent } from './tokens/move.js';
import { tokenFearedEvent, tokenStatEvent, tokenUpdateEvent } from './tokens/update.js';
import { tokenFacingEvent } from './tokens/facing.js';
import { tokenCreateEvent, tokenDuplicateEvent } from './tokens/create.js';
import { tokenAssetDeleteEvent, tokenDeleteEvent } from './tokens/remove.js';

declare module 'socket.io' {
  interface SocketData {
    user: SessionUser;
    /** Session that opened this socket — logout disconnects its room (#11). */
    sessionId: string;
    /** Epoch ms after which the session (and this socket) is over (#11). */
    sessionExpiresAt: number;
    /** Campaign of this socket's account (GM: the open one); null when none. */
    campaign: CampaignSummary | null;
    /**
     * Seated at the campaign's table (stage 44c): the GM always, a player only
     * while a session runs. False — a player between sessions (`lobbyRoom`).
     */
    atTable: boolean;
    /** Scene this socket currently views (scene room joined); null when none. */
    viewedSceneId: string | null;
  }
}

/**
 * Every event a socket can emit. Exported for the E2E role matrix
 * (`packages/e2e`, `testy.md` 6.2): the test reads this list rather than a copy,
 * so an event added later is probed without anyone editing the test.
 */
export const EVENTS: RealtimeEvent<never, unknown>[] = [
  musicControlEvent,
  musicStateEvent,
  campaignOpenEvent,
  sessionStartEvent,
  sessionEndEvent,
  stateRequestEvent,
  chatSendEvent,
  chatHistoryEvent,
  chatClearEvent,
  diceSkinEvent,
  sceneCreateEvent,
  sceneTemplatesEvent,
  sceneFromTemplateEvent,
  sceneResetEvent,
  sceneUpdateEvent,
  sceneDeleteEvent,
  sceneActivateEvent,
  sceneViewEvent,
  tokenCreateEvent,
  tokenStatEvent,
  tokenUpdateEvent,
  tokenDeleteEvent,
  tokenDuplicateEvent,
  tokenAssetDeleteEvent,
  tokenMoveEvent,
  tokenWalkEvent,
  tokenJumpOptionsEvent,
  tokenJumpEvent,
  tokenFacingEvent,
  tokenAimEvent,
  tokenTargetEvent,
  tokenFearedEvent,
  combatStartEvent,
  combatAddEvent,
  combatRemoveEvent,
  combatRollAllEvent,
  combatRerollTieEvent,
  combatRollEvent,
  combatSetInitiativeEvent,
  combatOrderEvent,
  combatNextEvent,
  combatPreviousEvent,
  combatEndEvent,
  combatActionEvent,
  combatAllowEvent,
  combatOverspendEvent,
  combatHoldEvent,
  combatHoldReleaseEvent,
  combatResetTurnEvent,
  combatTerrainEvent,
  grappleAttemptEvent,
  grappleResistEvent,
  grappleActionEvent,
  facedownAttemptEvent,
  facedownResistEvent,
  facedownConcedeEvent,
  reputationRecogniseEvent,
  tokenEffectEvent,
  effectExpireEvent,
  compendiumUpsertEvent,
  compendiumDeleteEvent,
  portraitCropEvent,
  portraitVisibilityEvent,
  portraitWantEvent,
  portraitWantedEvent,
  shopTierEvent,
  shopEntryTierEvent,
  timeSetEvent,
  tableListEvent,
  tableUpsertEvent,
  tableDeleteEvent,
  tableRollEvent,
  tableShowEvent,
  vehicleCreateEvent,
  vehicleUpdateEvent,
  vehicleDeleteEvent,
  vehicleRenameEvent,
  vehicleBuyEvent,
  animalBuyEvent,
  animalVoiceEvent,
  animalTemperamentEvent,
  animalMemoryEvent,
  animalModeEvent,
  animalCommandEvent,
  animalTurnEvent,
  vehicleUpgradeBuyEvent,
  vehicleRepairEvent,
  vehicleFleetUseEvent,
  vehicleFamilyRepairEvent,
  vehicleFleetJoinEvent,
  vehicleFamilyUpgradeEvent,
  characterFleetGiftEvent,
  repairTargetsEvent,
  rollClockEvent,
  chasePlaceEvent,
  chaseMoveEvent,
  vehicleDriveEvent,
  vehicleStraightEvent,
  chaseIntentEvent,
  chaseAutopilotEvent,
  chaseRaceRollEvent,
  chaseRaceSkipEvent,
  chasePlanEvent,
  chasePlanAnswerEvent,
  chaseRestoreEvent,
  chaseEscapeEvent,
  chaseSetSpeedEvent,
  chaseAnchorEvent,
  vehicleControlEvent,
  vehicleManeuverEvent,
  vehicleManeuverCallEvent,
  vehicleMountReloadEvent,
  chaseObstacleSpawnEvent,
  chaseObstacleRemoveEvent,
  chaseObstacleAnswerEvent,
  chaseVehicleAnswerEvent,
  vehicleSpikesEvent,
  vehicleEngineEvent,
  vehicleNitroEvent,
  vehicleRefillEvent,
  chaseRemoveEvent,
  vehicleSeatEvent,
  vehicleExitEvent,
  vehicleAllowDriverEvent,
  characterCreateEvent,
  characterUpdateEvent,
  characterBackupCallEvent,
  backupResolveEvent,
  characterTeamHireEvent,
  characterTeamLoyaltyEvent,
  characterHaggleEvent,
  characterDebtEvent,
  characterFansEvent,
  characterPublicationEvent,
  characterCombatAwarenessEvent,
  characterFieldRepairEvent,
  armorWearEvent,
  armorShieldSwapEvent,
  characterDeleteEvent,
  characterPlayReadyEvent,
  characterGmHoldEvent,
  creationStartEvent,
  creationRanksEvent,
  creationPeekEvent,
  creationSetRankEvent,
  creationPatchEvent,
  creationAcceptRulesEvent,
  creationDiscardPlayerEvent,
  creationPermitEvent,
  creationPermitStateEvent,
  creationPermitsEvent,
  creationRequestEvent,
  creationRerollEvent,
  creationRandomNpcEvent,
  creationTermsEvent,
  creationRollEvent,
  creationLifepathRollEvent,
  creationLifepathCountEvent,
  creationBuyEvent,
  creationFinishEvent,
  creationDiscardEvent,
  characterRollEvent,
  characterRestEvent,
  characterCraftPharmaEvent,
  characterPharmaPickEvent,
  characterUseDoseEvent,
  characterCryoEvent,
  characterSandevistanEvent,
  checkCallEvent,
  checkCancelEvent,
  checkRequestEvent,
  checkRequestCancelEvent,
  checkRequestResolveEvent,
  exchangeCounterpartsEvent,
  merchantListEvent,
  merchantViewEvent,
  merchantDealEvent,
  merchantConfigEvent,
  merchantAnimalEvent,
  merchantRowEvent,
  catalogShoppingEvent,
  inventoryGiveEvent,
  inventoryTakeEvent,
  inventoryRespondEvent,
  containerCreateEvent,
  containerConfigEvent,
  containerOpenEvent,
  containerPutEvent,
  inventoryDropEvent,
  chromeCutEvent,
  characterDeckEvent,
  tradeInviteEvent,
  tradeRespondEvent,
  tradeOfferEvent,
  tradeAcceptEvent,
  tradeCancelEvent,
  tradeListEvent,
  characterCyberwareEvent,
  clinicOfferEvent,
  clinicTreatEvent,
  repairShopOfferEvent,
  repairShopRepairEvent,
  chromeOfferEvent,
  chromeOperateEvent,
  characterStashEvent,
  cyberwareRespondEvent,
  economyBuyEvent,
  economyTransferEvent,
  economyAdjustEvent,
  economySettleEvent,
  economyHistoryEvent,
  characterAdvanceEvent,
  characterRoleChangeEvent,
  characterXpAwardEvent,
  characterXpHistoryEvent,
  characterXpUnseenEvent,
  characterXpUndoEvent,
  damageApplyEvent,
  damageUndoEvent,
  characterInjuryEvent,
  characterStatEffectEvent,
  characterChemsEvent,
  characterCoatWeaponEvent,
  attackRollEvent,
  attackEvadeEvent,
  attackNoEvadeEvent,
  attackSmartEvent,
  weaponAttachmentEvent,
  weaponClearJamEvent,
  weaponDrawEvent,
  visionModeEvent,
  weaponReloadEvent,
  sightingLookEvent,
  rulerUpdateEvent,
  mapPingEvent,
  rulerClearEvent,
  fogPaintEvent,
  fogResetEvent,
  fogUndoEvent,
  sceneVisibilityEvent,
  wallCreateEvent,
  wallUpdateEvent,
  wallDeleteEvent,
  wallClearEvent,
  openingToggleEvent,
  openingPickEvent,
  openingLockConfigEvent,
  sneakRequestEvent,
  sneakStopEvent,
  coverCreateEvent,
  coverUpdateEvent,
  coverDeleteEvent,
  coverClearEvent,
  smokeClearEvent,
  zoneCreateEvent,
  zoneUpdateEvent,
  zoneDeleteEvent,
  zoneClearEvent,
  zoneFireEvent,
  zoneFigureEvent,
  zoneDisarmEvent,
  lightCreateEvent,
  lightUpdateEvent,
  lightDeleteEvent,
  lightClearEvent,
  tokenLightToggleEvent,
  sceneLightingEvent,
  sceneExploreEvent,
  scenePartySightEvent,
  explorationForgetEvent,
  drawingCreateEvent,
  drawingUpdateEvent,
  drawingDeleteEvent,
  drawingClearEvent,
  noteCreateEvent,
  noteUpdateEvent,
  noteDeleteEvent,
  sceneUndoEvent,
  aiAskEvent,
  aiRefreshEvent,
  rulesAskEvent,
  rulesIndexEvent,
  rulesStatusEvent,
  knowledgeListEvent,
  knowledgeUpsertEvent,
  knowledgeDeleteEvent,
  knowledgeReindexEvent,
  knowledgePreviewEvent,
  netArchitectureListEvent,
  netArchitectureGetEvent,
  netArchitectureSaveEvent,
  netArchitectureDeleteEvent,
  netArchitectureRollEvent,
  netPointPlaceEvent,
  netPointUpdateEvent,
  netPointRemoveEvent,
  netPointClearEvent,
  netRunStartEvent,
  netRunLeaveEvent,
  netRunMoveEvent,
  netRunCopyEvent,
  netRunAbilityEvent,
  netHackResetEvent,
  netForgetSceneEvent,
  netScanEvent,
  netProgramEvent,
  netAttackEvent,
  netSlideEvent,
  netIceDetectEvent,
  netIceTurnEvent,
  netGlueClearEvent,
  netDeviceEvent,
  netDeviceSwitchEvent,
  netDemonDetectEvent,
  netDemonTurnEvent,
  netDefensePauseEvent,
  journalListEvent,
  journalUpsertEvent,
  journalDeleteEvent,
  journalReindexEvent,
  journalSummarizeEvent,
  handoutListEvent,
  handoutUpsertEvent,
  handoutDeleteEvent,
  handoutShareEvent,
  screamsheetGenerateEvent,
  relationListEvent,
  relationSetEvent,
  relationDeleteEvent,
  botCreateEvent,
  botUpdateEvent,
  botDeleteEvent,
  botDuplicateEvent,
  botChatEvent,
  botTeachEvent,
  botSayEvent,
  botStopEvent,
  botActEvent,
  botProposalResolveEvent,
  botPlayTurnEvent,
] as RealtimeEvent<never, unknown>[];

async function authenticateHandshake(
  app: FastifyInstance,
  ctx: AppContext,
  cookieHeader: string | undefined,
): Promise<{ user: SessionUser; sessionId: string; expiresAt: Date } | null> {
  if (!cookieHeader) return null;
  const cookies = app.parseCookie(cookieHeader);
  const raw = cookies[SESSION_COOKIE];
  if (!raw) return null;
  const unsigned = app.unsignCookie(raw);
  if (!unsigned.valid || !unsigned.value) return null;
  const session = await resolveSession(ctx.prisma, unsigned.value);
  return session ? { ...session, sessionId: unsigned.value } : null;
}

export interface RealtimeHandle {
  deps: RealtimeDeps;
  /** Sesje zastane w bazie już wczytane do zegara (test restartu na to czeka). */
  ready: Promise<void>;
  /** Jeden obrót zegara sesji (44c) — testy wołają go po przesunięciu zegara. */
  sweepSessions: () => Promise<string[]>;
}

/** Co ile zegar sesji sprawdza progi bezczynności (rozpiska 44c: co minutę). */
const SESSION_SWEEP_MS = 60_000;

export function setupRealtime(
  io: SocketIOServer,
  app: FastifyInstance,
  ctx: AppContext,
  clock: () => number = Date.now,
): RealtimeHandle {
  const deps: RealtimeDeps = {
    io,
    log: app.log,
    ctx,
    seqs: new RoomSequences(),
    ...(ctx.config.rateLimits ? { rateLimiter: new SocketRateLimiter() } : {}),
    sessions: new SessionClock(ctx.config.sessions, clock),
  };

  // Etap 44c: sesje zastane w bazie przeżywają restart, ich liczniki ruszają
  // od teraz. Zegar tylko tam, gdzie są progi — testy dymne (bez sekcji
  // `sessions`) obracają go same.
  const ready = resumeSessions(deps).catch((error: unknown) => {
    app.log.error({ err: error }, 'resuming sessions failed');
  });
  if (ctx.config.sessions) {
    const timer = setInterval(() => {
      void sweepSessions(deps).catch((error: unknown) => {
        app.log.error({ err: error }, 'session sweep failed');
      });
    }, SESSION_SWEEP_MS);
    timer.unref();
    app.addHook('onClose', async () => clearInterval(timer));
  }
  app.addHook('onClose', async () => stopChaseCoast());
  // Etap 88c: samodzielny pies po kilku minutach spokoju sam coś robi.
  const stopAnimalIdle = startAnimalIdle(deps);
  app.addHook('onClose', async () => stopAnimalIdle());

  // Nieudana kopia kampanii (57b) idzie do MG tej kampanii — graczy nie dotyczy.
  if (ctx.copies) {
    ctx.copies.onFailure = (campaignId, text) => {
      const push: CampaignCopyFailedPush = { text };
      io.to(gmRoom(campaignId)).emit('archive:copy-failed', push);
    };
    ctx.copies.onWritten = (campaignId) => {
      io.to(gmRoom(campaignId)).emit('archive:copies');
    };
  }

  // Gateway coming back or going down flips bot availability for everyone;
  // so does the owner's AI changing hands (stage 44d: consent, switch,
  // presence, lease) — each socket gets the status of its own campaign.
  ctx.ai.gateway.onStatusChange(() => broadcastAiStatus(deps));
  ctx.ai.onChange(() => {
    broadcastAiStatus(deps);
    void pushOwnerAiState(deps).catch((error: unknown) => {
      app.log.error({ err: error }, 'owner AI state push failed');
    });
  });

  io.use((socket, next) => {
    authenticateHandshake(app, ctx, socket.handshake.headers.cookie)
      .then((session) => {
        if (!session) {
          next(new Error('UNAUTHORIZED'));
          return;
        }
        // Hasło tymczasowe (etap 53): najpierw własne hasło, potem gniazdo.
        if (session.user.mustChangePassword) {
          next(new Error('PASSWORD_CHANGE_REQUIRED'));
          return;
        }
        socket.data.user = session.user;
        socket.data.sessionId = session.sessionId;
        socket.data.sessionExpiresAt = session.expiresAt.getTime();
        next();
      })
      .catch(() => next(new Error('UNAUTHORIZED')));
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    app.log.info({ socketId: socket.id, userId: user.id, role: user.role }, 'socket connected');
    // „Ostatnie wejście” w panelu właściciela (44a) — sesja żyje rok, więc samo
    // logowanie mówiłoby o tym niewiele.
    void ctx.prisma.user
      .update({ where: { id: user.id }, data: { lastSeenAt: new Date() } })
      .catch(() => undefined);

    socket.emit('server:hello', createServerHello());
    // #11: gniazdo żyje tyle, co jego sesja — wylogowanie rozłącza pokój sesji,
    // a wygaśnięcie — zegar.
    void socket.join(sessionRoom(socket.data.sessionId));
    armSessionExpiry(socket);

    // Administrator (etap 53) nie siada przy żadnym stole i nie woła zdarzeń
    // gry: jego gniazdo niesie tylko sygnały panelu (`admin:changed`,
    // `ai-access:owner`).
    if (user.role === ROLE_ADMIN) {
      socket.data.campaign = null;
      socket.data.atTable = false;
      void socket.join(ADMIN_ROOM);
      sendAiStatus(deps, socket);
      socket.on('disconnect', (reason) => {
        app.log.info({ socketId: socket.id, reason }, 'admin socket disconnected');
      });
      return;
    }

    registerEvents(deps, socket, EVENTS);
    sendAiStatus(deps, socket);

    void (async () => {
      try {
        const campaign = await resolveSocketCampaign(ctx.prisma, user);
        socket.data.viewedSceneId = null;
        // Stół albo — gracz między sesjami — poczekalnia (etap 44c).
        await seatSocket(deps, socket, campaign);
        if (campaign) await broadcastPresence(deps, campaign.id);
        await sendStateSync(deps, socket, user);
      } catch (error) {
        app.log.error({ err: error, socketId: socket.id }, 'socket room setup failed');
      }
    })();

    socket.on('disconnect', (reason) => {
      app.log.info({ socketId: socket.id, reason }, 'socket disconnected');
      // Grot zostałby u reszty stołu obrócony na zawsze (`token:aim`).
      releaseSocketAim(deps, socket.id);
      // Półki oglądane przez to gniazdo (etap 46a) — nie ma już komu ich odświeżać.
      forgetMerchantWatcher(socket.id);
      const campaign = socket.data.campaign;
      if (campaign) {
        // The socket already left its rooms — recompute presence for the rest.
        void broadcastPresence(deps, campaign.id).catch((error: unknown) => {
          app.log.error({ err: error }, 'presence broadcast after disconnect failed');
        });
      }
    });
  });

  return { deps, ready, sweepSessions: () => sweepSessions(deps) };
}
