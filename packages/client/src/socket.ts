import type { Socket } from 'socket.io-client';
import type {
  AiAccessView,
  AiChunkBroadcast,
  AiDoneBroadcast,
  AiErrorBroadcast,
  AiQueueBroadcast,
  AiStatusBroadcast,
  AnimalBubblePush,
  AnimalTurnState,
  AuthEndedPush,
  BlockerSyncBroadcast,
  BotActionTraceBroadcast,
  BotActivityBroadcast,
  BotChunkBroadcast,
  BotDeleteBroadcast,
  BotErrorBroadcast,
  BotNoticeBroadcast,
  BotReplyBroadcast,
  BotTraceBroadcast,
  BotUpsertBroadcast,
  CampaignCopyFailedPush,
  CampaignSwitchBroadcast,
  CatalogShoppingBroadcast,
  CharacterDeleteBroadcast,
  CharacterUpsertBroadcast,
  CharacterXpAwardedPush,
  ChaseSyncBroadcast,
  ChatMessageBroadcast,
  ChatRecolorPush,
  CombatJoinedBroadcast,
  CombatOverspendAsk,
  CombatUpdateBroadcast,
  CompendiumDeleteBroadcast,
  CompendiumUpsertBroadcast,
  CoverSyncBroadcast,
  CpredStatId,
  CreationPermitRow,
  CreationPermitState,
  CreationRankDraft,
  CreationRerolledPush,
  DefenseZoneSyncBroadcast,
  DrawingClearBroadcast,
  DrawingDeleteBroadcast,
  DrawingUpsertBroadcast,
  ExplorationSyncBroadcast,
  FogPaintBroadcast,
  FogSyncBroadcast,
  GameTimeBroadcast,
  HandoutDeleteBroadcast,
  HandoutOpenBroadcast,
  HandoutUpsertBroadcast,
  HiddenSpottedBroadcast,
  JournalDeleteBroadcast,
  JournalDraftBroadcast,
  JournalErrorBroadcast,
  JournalPendingPush,
  JournalPlayerUpsertBroadcast,
  JournalProgressBroadcast,
  JournalUpsertBroadcast,
  KnowledgeDeleteBroadcast,
  KnowledgeUpsertBroadcast,
  LightSyncBroadcast,
  MapFxBroadcast,
  MapPingBroadcast,
  MerchantGoneBroadcast,
  MerchantShopsBroadcast,
  MerchantUpdateBroadcast,
  MusicState,
  NetAccessPointSyncBroadcast,
  NetArchitectureDeleteBroadcast,
  NetArchitectureListPayload,
  NetRunSyncBroadcast,
  NoteDeleteBroadcast,
  NoteUpsertBroadcast,
  OpeningSyncBroadcast,
  PortraitCropBroadcast,
  PortraitWantedRow,
  PresenceBroadcast,
  RadarPingBroadcast,
  RandomTableDeleteBroadcast,
  RandomTableUpsertBroadcast,
  RelationDeleteBroadcast,
  RelationUpsertBroadcast,
  RulerBroadcast,
  RulerClearBroadcast,
  RulesChunkBroadcast,
  RulesDoneBroadcast,
  RulesErrorBroadcast,
  RulesSourcesBroadcast,
  SceneActivateBroadcast,
  SceneListBroadcast,
  SceneUpdateBroadcast,
  SceneViewBroadcast,
  ScreamsheetDraftBroadcast,
  ScreamsheetErrorBroadcast,
  ServerHello,
  SessionChangedPush,
  ShopEntryTierBroadcast,
  ShopTierBroadcast,
  SightNoticedBroadcast,
  SmokeSyncBroadcast,
  SneakEndedBroadcast,
  SneakNoticedBroadcast,
  StateSyncPayload,
  ThermalSyncBroadcast,
  TokenAimBroadcast,
  TokenDeleteBroadcast,
  TokenHaltBroadcast,
  TokenMoveBroadcast,
  TokenPaceBroadcast,
  TokenSyncBroadcast,
  TokenTargetBroadcast,
  TokenUpsertBroadcast,
  TradeUpdateBroadcast,
  VehicleDeleteBroadcast,
  VehicleUpsertBroadcast,
  VisionSyncBroadcast,
  WallSyncBroadcast,
} from '@vtt/shared';
import { ROLE_GM, isTradeActive, screamsheetErrorText } from '@vtt/shared';
import { announceReflex } from './animal-notices.js';
import { receiveCreatureBubble, receiveCreatureVoice } from './creature-voice.js';
import { cancelDiceAnimations, playRollAnimation, toAnimationNotation } from './dice3d.js';
import { chatNotification, notifyGame, startsOwnTurn, turnPassed } from './game-notifications.js';
import { newGmAttention } from './gm-attention.js';
import { receiveTokenAim } from './map-aim.js';
import { receiveMapFx, releaseMapFx } from './map-fx.js';
import { receiveMapPing } from './map-ping.js';
import { notifyChoice, notifyInfo, notifyRefusal } from './notices.js';
import { rollPresentation } from './roll-presentation.js';
import { fetchUnseenXpAwards, showXpAwards } from './socket/advancement.js';
import { aiErrorText, rulesErrorText } from './socket/ai.js';
import { botActionTraceText, botErrorText, botNoticeText } from './socket/bots.js';
import { campaignCopyListeners, fetchMusic } from './socket/campaign.js';
import { applyPortraitBroadcast } from './socket/characters.js';
import { confirmOverspend } from './socket/combat.js';
import {
  connectedUserId,
  disconnectSocket,
  emitSceneAck,
  openSocket,
  socket,
} from './socket/connection.js';
import {
  creationPermitState,
  listCreationPermits,
  listCreationRanks,
  peekCreation,
} from './socket/creation.js';
import { listTrades, refreshMerchants, tradeClosedText } from './socket/exchange.js';
import { journalErrorText } from './socket/journal.js';
import { resetTokenAim } from './socket/tokens.js';
import { useAiStore } from './stores/aiStore.js';
import { useAnimalTurnStore } from './stores/animalTurnStore.js';
import { useAuthStore } from './stores/authStore.js';
import { useBotStore } from './stores/botStore.js';
import { useCharacterStore } from './stores/characterStore.js';
import { useChaseStore } from './stores/chaseStore.js';
import { useChatStore } from './stores/chatStore.js';
import { useCombatStore } from './stores/combatStore.js';
import { useCompendiumStore } from './stores/compendiumStore.js';
import { useConnectionStore } from './stores/connectionStore.js';
import { useCoverStore } from './stores/coverStore.js';
import { useCreationRankStore } from './stores/creationRankStore.js';
import { useCreationStore } from './stores/creationStore.js';
import { useDrawingStore } from './stores/drawingStore.js';
import { useExchangeStore } from './stores/exchangeStore.js';
import { useExplorationStore } from './stores/explorationStore.js';
import { useFogStore } from './stores/fogStore.js';
import { useGameTimeStore } from './stores/gameTimeStore.js';
import { gmAttentionNow, useGmAttentionStore } from './stores/gmAttentionStore.js';
import { useHandoutStore } from './stores/handoutStore.js';
import { useHudStore } from './stores/hudStore.js';
import { useJournalStore } from './stores/journalStore.js';
import { useKnowledgeStore } from './stores/knowledgeStore.js';
import { useLightStore } from './stores/lightStore.js';
import { useMusicStore } from './stores/musicStore.js';
import { useNetRunStore } from './stores/netRunStore.js';
import { useNetStore } from './stores/netStore.js';
import { useNoteStore } from './stores/noteStore.js';
import { useNoticeStore } from './stores/noticeStore.js';
import { useOwnerAiStore } from './stores/ownerAiStore.js';
import { usePaceStore } from './stores/paceStore.js';
import { usePortraitStore } from './stores/portraitStore.js';
import { useRadarStore } from './stores/radarStore.js';
import { useRelationStore } from './stores/relationStore.js';
import { useRulerStore } from './stores/rulerStore.js';
import { useRulesStore } from './stores/rulesStore.js';
import { useSceneStore } from './stores/sceneStore.js';
import { useScreamsheetStore } from './stores/screamsheetStore.js';
import { useSelectionStore } from './stores/selectionStore.js';
import { useSmokeStore } from './stores/smokeStore.js';
import { useTableStore } from './stores/tableStore.js';
import { useTargetStore } from './stores/targetStore.js';
import { useThermalStore } from './stores/thermalStore.js';
import type { TokenViewerCtx } from './stores/tokenStore.js';
import { noteMoveFrame, useTokenStore } from './stores/tokenStore.js';
import { useVehicleStore } from './stores/vehicleStore.js';
import { useWallStore } from './stores/wallStore.js';
import { useZoneStore } from './stores/zoneStore.js';
import { shouldTypeOut, typeOutMessage } from './typewriter.js';
import { receiveHiddenSpotted, receiveWalkHalt } from './walk-halt.js';

export { disconnectSocket } from './socket/connection.js';
export * from './socket/advancement.js';
export * from './socket/ai.js';
export * from './socket/animals.js';
export * from './socket/attacks.js';
export * from './socket/bots.js';
export * from './socket/campaign.js';
export * from './socket/characters.js';
export * from './socket/chase.js';
export * from './socket/chat.js';
export * from './socket/checks.js';
export * from './socket/chrome.js';
export * from './socket/combat.js';
export * from './socket/creation.js';
export * from './socket/economy.js';
export * from './socket/exchange.js';
export * from './socket/journal.js';
export * from './socket/map.js';
export * from './socket/netrun.js';
export * from './socket/npc-services.js';
export * from './socket/recovery.js';
export * from './socket/role-abilities.js';
export * from './socket/scenes.js';
export * from './socket/tables.js';
export * from './socket/tokens.js';
export * from './socket/vehicle-trade.js';
export { CHARACTER_AWAITING_GM_TEXT, COMBAT_LOCKED_TEXT } from './socket/refusal-texts.js';

/** Extra time after the dice settle before the chat card spoils the total. */
const CARD_REVEAL_DELAY_MS = 2500;
/**
 * #48 (T7b, 02.10): a live roll that waited behind the dice longer than this
 * shows as a card at once, without its animation. Rolls play one at a time
 * (~6 s each) and the whole socket waits behind them, so a busy table fell
 * minutes behind the server; this keeps it a few seconds behind at most.
 */
const CATCH_UP_LAG_MS = 3000;

/**
 * Connects to the server on the same origin (Vite proxy in dev). Passing a
 * different `userId` (someone else joined in the same browser) drops the old
 * connection first — otherwise the previous user's socket would keep feeding
 * their state into the stores.
 */
export function connectSocket(userId: string): Socket {
  if (socket && connectedUserId === userId) return socket;
  if (socket) disconnectSocket();
  const live = openSocket(userId);
  const { setConnected, setDisconnected, setServerHello } = useConnectionStore.getState();
  const chat = () => useChatStore.getState();

  // Keep every state broadcast in wire order, including resync and chat updates.
  // A roll pauses presentation, never the network or the authoritative server.
  const onPresented = <T>(
    event: string,
    listener: (payload: T) => void,
    isRoll: (payload: T) => boolean = () => false,
  ) =>
    live.on(event, (payload: T) =>
      rollPresentation.deliver(() => listener(payload), undefined, isRoll(payload)),
    );
  /**
   * A campaign dial the GM turned (16.12): it gives no roll away, so it does
   * not wait for the dice — a crit holds the queue for up to 11 s, and the
   * player went on reading the old shop tier. It still goes through the queue
   * a second time: its `seq` has its place in line, and a `state:sync` already
   * waiting there carries the old value and must not have the last word.
   */
  const onDial = <T extends { seq?: number }>(event: string, apply: (payload: T) => void) =>
    live.on(event, (payload: T) => {
      if (rollPresentation.waiting) apply(payload);
      rollPresentation.deliver(() => {
        if (chat().applySeq(payload.seq)) {
          socket?.emit('state:request');
          return;
        }
        apply(payload);
      });
    });
  /**
   * „Czeka na MG” (25.09): a live push that opens a new matter for the GM
   * pops a card and rings. Only pushes are wrapped — the answers that load
   * state after a sync or F5 are history, not news, and must stay silent.
   */
  const watchGmAttention = <T>(apply: () => T): T => {
    const before = gmAttentionNow();
    const result = apply();
    const fresh = useChatStore.getState().synced ? newGmAttention(before, gmAttentionNow()) : [];
    if (fresh.length > 0) {
      useGmAttentionStore.getState().announce(fresh);
      notifyGame('request');
    }
    return result;
  };

  // #49: the first `state:sync` of a connection is taken whole (a restored
  // snapshot may hold older sheets); a later resync keeps newer revisions.
  let syncedSinceConnect = false;
  live.on('connect', () => {
    syncedSinceConnect = false;
    setConnected();
  });
  onPresented('creation:rank', (rank: { draftId: string; statRankId: string }) => {
    const store = useCreationStore.getState();
    if (store.draftId === rank.draftId && store.draft) {
      useCreationStore.setState({
        draft: { ...store.draft, statRankId: rank.statRankId },
        rankApproved: true,
      });
    }
  });
  // Decyzja MG z 24.09: the GM let this draft throw some stats again.
  onPresented('creation:rerolled', (push: CreationRerolledPush) => {
    const store = useCreationStore.getState();
    if (store.draftId !== push.draftId || !store.draft) return;
    const stats = { ...store.draft.stats };
    const statRolls = { ...store.draft.statRolls };
    for (const id of push.statIds) {
      if (store.draft.method === 'edgerunner') delete stats[id as CpredStatId];
      delete statRolls[id as CpredStatId];
    }
    useCreationStore.setState({ draft: { ...store.draft, stats, statRolls } });
  });
  // 24.09: the GM's answer to my request, or a consent spent or taken back.
  onPresented('creation:permit-state', (state: CreationPermitState) => {
    const before = useCreationStore.getState().permit?.status;
    useCreationStore.getState().setPermit(state);
    // #57 (T8b): zgoda przychodziła po cichu — w „Postaciach” pojawiał się
    // kreator, a gracz patrzący na czat nie wiedział, że może zaczynać.
    if (before === 'requested' && state.status === 'granted') {
      notifyGame('handout');
      // Pytanie traci sens, gdy kreator jest otwarty — a otwarty inną drogą
      // (zakładka „Postacie”) zasłaniałby mu kroki (18.10, T3a).
      if (useCreationStore.getState().open) return;
      const noticeId = notifyChoice(
        'character',
        'Masz zgodę MG na postać — kreator czeka w zakładce „Postacie”.',
        [{ label: 'Otwórz kreator', run: () => void useCreationStore.getState().openCreator() }],
        { tone: 'info', title: 'Postać', silent: true },
      );
      const stop = useCreationStore.subscribe((creation) => {
        if (!creation.open) return;
        useNoticeStore.getState().dismiss(noticeId);
        stop();
      });
    }
  });
  onPresented('creation:permits-sync', (rows: CreationPermitRow[]) =>
    watchGmAttention(() => useCreationRankStore.getState().replacePermits(rows)),
  );
  // #68: gracz poprosił o portret, a pula graczy jest wyczerpana.
  live.on('portrait:wanted-sync', (rows: PortraitWantedRow[]) =>
    watchGmAttention(() => usePortraitStore.getState().setWanted(rows)),
  );
  // 24.09: the GM changed the terms of my draft — read it again from the server.
  onPresented('creation:terms-changed', (push: { draftId: string }) => {
    const store = useCreationStore.getState();
    if (store.draftId === push.draftId && store.open) void store.reload();
  });
  // 24.09: the GM threw my draft away — the wizard has nothing left to show.
  onPresented('creation:discarded', (push: { draftId: string }) =>
    useCreationStore.getState().dropDiscarded(push.draftId),
  );
  // Naprawa 2b: the GM's rank list lives off the server's pushes.
  onPresented('creation:ranks-sync', (rows: CreationRankDraft[]) =>
    watchGmAttention(() => useCreationRankStore.getState().replace(rows)),
  );
  live.on('disconnect', () => {
    // Serwer zdejmuje grot rozłączonego gniazda sam; po powrocie nie ma czego zdejmować.
    resetTokenAim();
    rollPresentation.clear();
    cancelDiceAnimations();
    setDisconnected();
    chat().setDesynced();
  });
  live.on('connect_error', (error: Error) => {
    setDisconnected();
    // Sesja skończyła się, gdy gniazdo było rozłączone (uśpiony laptop, #11):
    // ponowne połączenie odbija się od `io.use`, a „rozłączono" wisiałoby
    // w nieskończoność. Ekran logowania mówi, co zrobić.
    if (error.message === 'UNAUTHORIZED') useAuthStore.getState().sessionEnded('expired');
  });
  // #11: serwer kończy sesję tego gniazda (wylogowanie w innej karcie, wygaśnięcie)
  // i zaraz je rozłączy — klient wraca na ekran logowania z notką.
  live.on('auth:ended', (push: AuthEndedPush) => useAuthStore.getState().sessionEnded(push.reason));
  live.on('server:hello', (hello: ServerHello) => setServerHello(hello));
  live.on('music:state', (state: MusicState) => useMusicStore.getState().apply(state));

  const scenes = () => useSceneStore.getState();
  const tokens = () => useTokenStore.getState();
  const viewer = (): TokenViewerCtx => {
    const user = useAuthStore.getState().user;
    return { myUserId: user?.id ?? null, isGm: user?.role === ROLE_GM };
  };

  onPresented('state:sync', (payload: StateSyncPayload) => {
    // Another campaign, or the same one after a gap: old cards are history.
    useGmAttentionStore.getState().clear();
    chat().applySync(payload);
    // Gracz między sesjami (44c) nie słyszy stołu — ani podkładu MG z przygotowań.
    const seated =
      payload.campaign !== null && (payload.campaign.sessionStartedAt !== null || viewer().isGm);
    if (useMusicStore.getState().state?.campaignId !== payload.campaign?.id || !seated)
      useMusicStore.setState({ state: null, error: null, blocked: false });
    if (seated) void fetchMusic();
    scenes().applySync(payload);
    tokens().applySync(payload, viewer());
    useCharacterStore.getState().applySync(payload, !syncedSinceConnect);
    syncedSinceConnect = true;
    useBotStore.getState().applySync(payload);
    useVehicleStore.getState().applySync(payload);
    useChaseStore.getState().applySync(payload);
    useCompendiumStore.getState().applySync(payload);
    useCombatStore.getState().applySync(payload);
    useFogStore.getState().applySync(payload);
    useDrawingStore.getState().applySync(payload);
    useNoteStore.getState().applySync(payload);
    useWallStore.getState().applySync(payload);
    useCoverStore.getState().applySync(payload);
    useSmokeStore.getState().applySync(payload);
    useTargetStore.getState().applySync(payload);
    useAnimalTurnStore.getState().applySync(payload);
    useZoneStore.getState().applySync(payload);
    useLightStore.getState().applySync(payload);
    useThermalStore.getState().applySync(payload);
    useExplorationStore.getState().applySync(payload);
    // Punkty dostępu i runy (26b) przychodzą już pocięte per widz — store
    // nie ma tu czego filtrować.
    useNetRunStore.getState().replacePoints(payload.accessPoints ?? []);
    useNetRunStore.getState().replaceRuns(payload.netRuns ?? []);
    if (payload.ai) useAiStore.getState().setStatus(payload.ai);
    useGameTimeStore.getState().applySync(payload);
    // The sync lands once the socket sits in the GM room. The answer is made
    // in the server's creation queue and rides the same connection as the
    // pushes, so they arrive in the order they were made. A campaign switch
    // syncs again.
    // Naprawa 3d: my own draft's header rides the same queue, for everyone —
    // after F5 the „Postacie" tab says „Wznów szkic…" instead of pretending
    // there is nothing to resume.
    void peekCreation().then((ack) =>
      useCreationStore.getState().setPeek(ack.ok ? (ack.data ?? null) : null),
    );
    // 20.10: PD, które MG przyznał pod nieobecność gracza. Serwer oddaje je
    // raz — kolejny sync (F5, druga karta) dostaje pustą listę.
    if (!viewer().isGm) {
      void fetchUnseenXpAwards().then((ack) => {
        if (ack.ok && ack.data) showXpAwards(ack.data);
      });
    }
    // 24.09: a player's next character starts with the GM's consent.
    void creationPermitState().then((ack) =>
      useCreationStore.getState().setPermit(ack.ok ? (ack.data ?? null) : null),
    );
    if (viewer().isGm) {
      void listCreationRanks().then((ack) =>
        useCreationRankStore.getState().replace(ack.ok ? (ack.data ?? []) : []),
      );
      void listCreationPermits().then((ack) =>
        useCreationRankStore.getState().replacePermits(ack.ok ? (ack.data ?? []) : []),
      );
      void emitSceneAck<PortraitWantedRow[]>('portrait:wanted', undefined).then((ack) =>
        usePortraitStore.getState().setWanted(ack.ok ? (ack.data ?? []) : []),
      );
    } else {
      useCreationRankStore.getState().replace([]);
      useCreationRankStore.getState().replacePermits([]);
    }
    // Etap 38c: otwarte handle żyją w pamięci serwera, nie w `state:sync` —
    // po przeładowaniu i po przełączeniu kampanii dociąga się je osobno.
    void listTrades().then((ack) =>
      useExchangeStore.getState().replaceTrades(ack.ok ? (ack.data?.trades ?? []) : []),
    );
    refreshMerchants();
  });

  // Etap 38c: każdy widz dostaje własny, przycięty widok handlu. Zaproszenie
  // do handlu dzwoni tym samym dźwiękiem, co przedmiot czekający na przyjęcie.
  onPresented('trade:update', (broadcast: TradeUpdateBroadcast) => {
    const trade = broadcast.trade;
    const known = useExchangeStore.getState().trades[trade.id];
    if (trade.status === 'invited' && !known && trade.sides[1].mine) notifyGame('inventory');
    useExchangeStore.getState().applyTrade(trade);
    // Ślad po handlu, który właśnie się skończył (etap 55b: z doku do kanału).
    if (!isTradeActive(trade))
      notifyInfo(tradeClosedText(trade), { title: 'Wymiana', topic: 'exchange' });
  });

  // Etap 46a: sklepy. Półkę dostaje tylko ten, kto ją ogląda (`merchant:view`
  // zapisuje widza), każdy w swoim przycięciu; dok — każdy swoją listę.
  onPresented('merchant:update', (broadcast: MerchantUpdateBroadcast) => {
    useExchangeStore.getState().applyShelf(broadcast.merchant);
  });
  onPresented('merchant:gone', (broadcast: MerchantGoneBroadcast) => {
    useExchangeStore.getState().dropShelf(broadcast.merchantId);
  });
  onPresented('merchant:shops', (broadcast: MerchantShopsBroadcast) => {
    useExchangeStore.getState().setShops(broadcast.merchants);
  });

  /**
   * MG przełączył aktywną kampanię (błąd #1 z sesji testów walki 08.08).
   *
   * Świat przyszedł już w `state:sync`, który leci tuż przed tym zdarzeniem —
   * tu zostaje to, czego tamten ładunek nie niesie: nazwa w górnym pasku
   * (mieszka w sklepie logowania, karmionym RESTem) i wskaźniki tego widza,
   * które pokazują na figury z poprzedniej kampanii.
   */
  /**
   * Sesja kampanii ruszyła albo się skończyła (etap 44c). Gracza przesadzonego
   * na stół albo z niego niesie już `state:sync` sprzed tego zdarzenia — tu
   * zostaje nagłówek, stan sesji w obu magazynach i jedno zdanie na czacie.
   */
  /** Stan sesji mówi pasek z własnym nagłówkiem — to nie „informacja” byle jaka. */
  const SESSION = { title: 'Sesja' };
  onPresented('session:changed', (push: SessionChangedPush) => {
    useAuthStore.setState({ activeCampaign: push.campaign });
    useChatStore.setState({ campaign: push.campaign });
    const isGm = useAuthStore.getState().user?.role === ROLE_GM;
    if (push.campaign.sessionStartedAt) {
      notifyInfo(
        isGm ? 'Sesja rozpoczęta — gracze są przy stole.' : 'MG rozpoczął sesję.',
        SESSION,
      );
    } else if (push.reason === 'gm') {
      notifyInfo(
        isGm
          ? 'Sesja zakończona — miejsce na sesję jest wolne, a Ty przygotowujesz dalej.'
          : 'MG zakończył sesję. Do zobaczenia przy następnej.',
        SESSION,
      );
    } else if (!isGm) {
      notifyInfo('Sesja zakończyła się sama — przy stole długo nic się nie działo.', SESSION);
    }
    // Podkład grany przy stole milknie u gracza, który od niego odchodzi.
    if (!isGm && !push.campaign.sessionStartedAt) {
      useMusicStore.setState({ state: null, error: null, blocked: false });
    }
    // Etap 46a: przy stole dok ma sklepy zdalne, między sesjami — oznaczone.
    refreshMerchants();
  });

  // Kopie kampanii (57b): zapis w tle skończony — lista w „Kopiach” do odświeżenia;
  // błąd kopii — pasek dla MG (gracze tego zdarzenia nie dostają).
  live.on('archive:copies', () => {
    for (const listener of campaignCopyListeners) listener();
  });
  live.on('archive:copy-failed', (push: CampaignCopyFailedPush) => {
    notifyRefusal('archive', push.text, { title: 'Kopie', tone: 'warn' });
  });

  onPresented('campaign:switch', (broadcast: CampaignSwitchBroadcast) => {
    useAuthStore.setState({ activeCampaign: broadcast.campaign });
    usePortraitStore.getState().reset();
    if (broadcast.campaign) void usePortraitStore.getState().load(true);
    void useAuthStore.getState().initialize();
    useSelectionStore.getState().resetFocus();
    useHudStore.getState().setActiveWeapon(null);
    useHudStore.getState().setForm(null);
    // Komunikaty starej kampanii nie dotyczą nowej.
    useNoticeStore.getState().reset();
    notifyInfo(
      broadcast.campaign
        ? `Otwarta kampania: ${broadcast.campaign.name}.`
        : 'Twoje konto nie należy już do żadnej kampanii.',
      { title: 'Kampania' },
    );
  });

  // Bot profiles are GM-only and targeted at the GM room — no seq, like whispers.
  const bots = () => useBotStore.getState();
  onPresented('bot:upsert', (broadcast: BotUpsertBroadcast) => bots().applyUpsert(broadcast.bot));
  onPresented('bot:delete', (broadcast: BotDeleteBroadcast) => bots().applyDelete(broadcast.botId));
  onPresented('bot:chunk', (broadcast: BotChunkBroadcast) =>
    bots().appendChunk(broadcast.botId, broadcast.text, broadcast.reset === true),
  );
  onPresented('bot:reply', (broadcast: BotReplyBroadcast) => bots().finishBotTurn(broadcast));
  onPresented('bot:error', (broadcast: BotErrorBroadcast) =>
    bots().failBotTurn(broadcast.botId, botErrorText(broadcast.code, broadcast.detail)),
  );

  // Session chat: turns in flight („Vex pisze…" + queue) are ephemeral state,
  // broadcast without a seq; failures arrive targeted as a local chat note.
  onPresented('bot:activity', (broadcast: BotActivityBroadcast) =>
    chat().setBotActivity(broadcast.entries ?? []),
  );
  onPresented('bot:trace', (broadcast: BotTraceBroadcast) => chat().addBotTrace(broadcast));
  onPresented('bot:action-trace', (broadcast: BotActionTraceBroadcast) =>
    chat().addNote(botActionTraceText(broadcast)),
  );
  onPresented('bot:notice', (broadcast: BotNoticeBroadcast) =>
    chat().addNote(botNoticeText(broadcast)),
  );

  // Etap 83d: tura psa w trybie „Samodzielnie” — odliczanie, wstrzymanie, odruch.
  onPresented('animal:turn', (state: AnimalTurnState) => {
    useAnimalTurnStore.getState().apply(state);
    if (state.phase === 'done' && state.reflex) announceReflex(state.name, state.detail);
  });

  // AI status/streams are targeted, carry no seq and are never persisted —
  // the gateway is an external service, not game state.
  const ai = () => useAiStore.getState();
  onPresented('ai:status', (broadcast: AiStatusBroadcast) => {
    ai().setStatus(broadcast.status);
    // Gateway wrócił — zdejmij zdanie, które właśnie przestało być prawdą.
    // Dziennik trzyma swój błąd u siebie (nie w statusie z serwera), więc bez
    // tego „Brak połączenia z AI Gateway" wisiał w panelu do następnej akcji MG.
    if (broadcast.status.available) useJournalStore.getState().clearAiError();
  });
  // Prośba MG o AI właściciela (44d) — poza `seq`, jak status AI. Panel AI
  // (`ai-access:owner`) od etapu 53 słyszy tylko gniazdo administratora.
  live.on('ai-access:mine', (mine: AiAccessView) => useOwnerAiStore.getState().setMine(mine));
  onPresented('ai:queue', (broadcast: AiQueueBroadcast) =>
    ai().setQueuePosition(broadcast.requestId, broadcast.position),
  );
  onPresented('ai:chunk', (broadcast: AiChunkBroadcast) =>
    ai().appendChunk(broadcast.requestId, broadcast.kind, broadcast.text),
  );
  onPresented('ai:done', (broadcast: AiDoneBroadcast) =>
    ai().finishExchange(broadcast.requestId, broadcast.usage),
  );
  onPresented('ai:error', (broadcast: AiErrorBroadcast) =>
    ai().failExchange(broadcast.requestId, aiErrorText(broadcast.code, broadcast.detail)),
  );

  // Asystent zasad (etap 19a): fragmenty przychodzą PRZED odpowiedzią, więc MG
  // widzi źródła nawet wtedy, gdy generacja się urwie.
  const rules = () => useRulesStore.getState();
  onPresented('rules:sources', (broadcast: RulesSourcesBroadcast) =>
    rules().setSources(broadcast.requestId, broadcast.passages, broadcast.searchMs),
  );
  onPresented('rules:chunk', (broadcast: RulesChunkBroadcast) =>
    rules().appendChunk(broadcast.requestId, broadcast.kind, broadcast.text),
  );
  onPresented('rules:done', (broadcast: RulesDoneBroadcast) =>
    rules().finish(
      broadcast.requestId,
      broadcast.totalMs,
      broadcast.completionTokens,
      broadcast.retriedWithoutReasoning ?? false,
    ),
  );
  onPresented('rules:error', (broadcast: RulesErrorBroadcast) =>
    rules().fail(broadcast.requestId, rulesErrorText(broadcast.code, broadcast.detail)),
  );

  // Baza wiedzy kampanii (etap 19b) — emisje celowane w pokój MG, bez seq:
  // wpisy niosą sekrety fabuły i nie mają prawa dotrzeć do gracza.
  onPresented('knowledge:upsert', (broadcast: KnowledgeUpsertBroadcast) =>
    useKnowledgeStore.getState().upsert(broadcast.entry, broadcast.index),
  );
  onPresented('knowledge:delete', (broadcast: KnowledgeDeleteBroadcast) =>
    useKnowledgeStore.getState().remove(broadcast.id, broadcast.index),
  );

  // Tabele losowe (34) — jak wyżej, wyłącznie do pokoju MG: tabela jest
  // narzędziem MG, a jej wiersze zdradzają, co jeszcze może się wydarzyć.
  // Bez kolejki kości (#72, 10.10): lista tabel nie zdradza żadnego wyniku,
  // więc nie ma po co czekać, aż stół dokręci jawne losowanie.
  live.on('table:upsert', (broadcast: RandomTableUpsertBroadcast) =>
    useTableStore.getState().upsert(broadcast.table),
  );
  live.on('table:delete', (broadcast: RandomTableDeleteBroadcast) =>
    useTableStore.getState().remove(broadcast.id),
  );

  // Biblioteka Architektur Sieciowych (26a) — ta sama zasada co wyżej: PT,
  // Czarne LOD-y i notatki MG lecą wyłącznie do pokoju MG.
  onPresented('net:architectures', (payload: NetArchitectureListPayload) =>
    useNetStore.getState().replaceAll(payload.architectures),
  );
  onPresented('netpoint:sync', (broadcast: NetAccessPointSyncBroadcast) =>
    useNetRunStore.getState().replacePoints(broadcast.points),
  );
  onPresented('netrun:sync', (broadcast: NetRunSyncBroadcast) =>
    useNetRunStore.getState().replaceRuns(broadcast.runs),
  );
  onPresented('net:deleted', (broadcast: NetArchitectureDeleteBroadcast) =>
    useNetStore.getState().remove(broadcast.id),
  );

  // Dziennik kampanii (19c) i jego wyjście do stołu (24b). Serwer wysyła MG
  // i graczowi **dwa różne kształty** pod tą samą nazwą zdarzenia — gniazdo
  // należy do jednego konta, więc rozstrzyga o tym rola, a nie zgadywanie po
  // polach payloadu.
  onPresented(
    'journal:upsert',
    (broadcast: JournalUpsertBroadcast | JournalPlayerUpsertBroadcast) => {
      const store = useJournalStore.getState();
      if (useAuthStore.getState().user?.role === ROLE_GM) {
        const gm = broadcast as JournalUpsertBroadcast;
        store.upsert(gm.entry, gm.index);
      } else {
        store.upsertShared(broadcast.entry);
      }
    },
  );
  onPresented('journal:delete', (broadcast: JournalDeleteBroadcast) => {
    const store = useJournalStore.getState();
    if (useAuthStore.getState().user?.role === ROLE_GM) store.remove(broadcast.id, broadcast.index);
    else store.removeShared(broadcast.id);
  });
  onPresented('journal:pending', (push: JournalPendingPush) =>
    useJournalStore.getState().setPending(push.pendingLines),
  );
  onPresented('journal:progress', (broadcast: JournalProgressBroadcast) =>
    useJournalStore.getState().setProgress(broadcast),
  );
  onPresented('journal:draft', (broadcast: JournalDraftBroadcast) =>
    useJournalStore.getState().setDraft(broadcast.draft, broadcast.proposals, broadcast.batches),
  );
  onPresented('journal:error', (broadcast: JournalErrorBroadcast) =>
    useJournalStore
      .getState()
      .fail(journalErrorText(broadcast.code, broadcast.detail), broadcast.code),
  );
  // Handouty (etap 24a) — jedyna lista MG z wyjściem do gracza. Serwer wysyła
  // je celowanym emitem do kont z udostępnieniem, więc klient nic nie odsiewa.
  onPresented('handout:upsert', (broadcast: HandoutUpsertBroadcast) =>
    useHandoutStore.getState().upsert(broadcast.handout),
  );
  onPresented('handout:delete', (broadcast: HandoutDeleteBroadcast) =>
    useHandoutStore.getState().remove(broadcast.id),
  );
  // „Masz to w ręku" — okno wyskakuje samo, ale tylko świeżo dopisanym odbiorcom.
  onPresented('handout:open', (broadcast: HandoutOpenBroadcast) => {
    const store = useHandoutStore.getState();
    store.upsert(broadcast.handout);
    store.openHandout(broadcast.handout.id);
    if (chat().synced && useAuthStore.getState().user?.role !== ROLE_GM) notifyGame('handout');
  });

  // Generator screamsheetów (24c) — artykuł przychodzi osobnym zdarzeniem,
  // bo model pisze go kilkanaście sekund. Nic tu nie ląduje w bazie: szkic
  // czeka w formularzu MG.
  onPresented('screamsheet:draft', (broadcast: ScreamsheetDraftBroadcast) =>
    useScreamsheetStore
      .getState()
      .complete(broadcast.requestId, broadcast.draft, broadcast.totalMs),
  );
  onPresented('screamsheet:error', (broadcast: ScreamsheetErrorBroadcast) =>
    useScreamsheetStore
      .getState()
      .fail(broadcast.requestId, screamsheetErrorText(broadcast.code, broadcast.detail)),
  );

  onPresented('relation:upsert', (broadcast: RelationUpsertBroadcast) =>
    useRelationStore.getState().upsert(broadcast.relation),
  );
  onPresented('relation:delete', (broadcast: RelationDeleteBroadcast) =>
    useRelationStore.getState().remove(broadcast.botId, broadcast.characterId),
  );

  // The compendium is shared data: room broadcasts with a seq, like chat.
  //
  // Rozgłoszenie, które **rysuje** `seq` na serwerze, musi go u klienta
  // **skonsumować** — inaczej następna wiadomość czatu wygląda jak luka i cały
  // stół idzie w zbędny `state:request` (znalezione 05.09 przy etapie 37,
  // dotyczyło czterech zdarzeń naraz: obu kompendium, sklepu i zegara).
  onDial('compendium:upsert', (broadcast: CompendiumUpsertBroadcast) =>
    useCompendiumStore.getState().applyUpsert(broadcast.entry),
  );
  onDial('compendium:delete', (broadcast: CompendiumDeleteBroadcast) =>
    useCompendiumStore.getState().applyDelete(broadcast.id),
  );
  // The GM's shop dial (stage 25c): a room broadcast, because a catalogue that
  // opened up only after a reload is a catalogue the table argues about.
  onDial('shop:tier', (broadcast: ShopTierBroadcast) =>
    useCompendiumStore.getState().applyShopTier(broadcast.tier),
  );
  // „Zakupy z katalogu” (etap 46a) — ta sama droga co próg sklepu: „Kup”
  // znika graczowi w chwili, gdy MG przestawi dźwignię.
  onDial('campaign:catalog-shopping', (broadcast: CatalogShoppingBroadcast) =>
    useCompendiumStore.getState().applyCatalogShopping(broadcast.mode),
  );
  // One entry moved by the GM for this campaign (naprawa 3b) — same reasoning.
  onDial('shop:entry-tier', (broadcast: ShopEntryTierBroadcast) =>
    useCompendiumStore.getState().applyShopEntryTier(broadcast.entryId, broadcast.tier),
  );
  // Kadr portretu na mapie (12.09). Rozgłoszenie do całego stołu, bo kadr jest
  // cechą obrazka: poprawione ujęcie ma trafić na każdą figurę, która ten plik
  // nosi, u wszystkich naraz.
  onDial('portrait:crop', (broadcast: PortraitCropBroadcast) => applyPortraitBroadcast(broadcast));
  // MG przeniósł portret między pulą graczy a portretami NPC (23.09).
  onDial('portrait:visibility', (broadcast: PortraitCropBroadcast) =>
    applyPortraitBroadcast(broadcast),
  );
  // Zegar świata (etap 37): rozgłoszenie, nie resynchronizacja — data w pasku
  // ma zmienić się u wszystkich w chwili, w której MG kliknął „+1 dzień".
  onPresented('time:set', (broadcast: GameTimeBroadcast) => {
    if (chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    useGameTimeStore.getState().applyTime(broadcast.time);
  });

  // Character emissions are always targeted (owner + GM) and carry no seq.
  onPresented('character:upsert', (broadcast: CharacterUpsertBroadcast) => {
    const known = useCharacterStore.getState().characters[broadcast.character.id];
    watchGmAttention(() => useCharacterStore.getState().applyUpsert(broadcast.character));
    // #57: „Przyjmij do gry” też szło po cichu — zmianę widać było tylko po
    // figurze na mapie. Notka idzie do właściciela karty, nie do MG.
    const me = useAuthStore.getState().user;
    if (
      known &&
      !known.playReady &&
      broadcast.character.playReady &&
      me &&
      me.role !== ROLE_GM &&
      broadcast.character.ownerId === me.id
    ) {
      const id = broadcast.character.id;
      notifyChoice(
        'character',
        `Postać „${broadcast.character.name}” przyjęta do gry — karta jest odblokowana, a figura stoi na mapie.`,
        [{ label: 'Otwórz kartę', run: () => useCharacterStore.getState().openSheet(id) }],
        { tone: 'info', title: 'Postać', silent: true },
      );
      notifyGame('handout');
    }
    // Etap 79d2 (B6): „Przejmij” i „Oddaj” przy cyberpsychozie — gracz musi
    // wiedzieć od razu, czemu jego figura przestała słuchać i kiedy wraca.
    if (known && me && me.role !== ROLE_GM) {
      const name = broadcast.character.name;
      const wasHeld = known.heldOwnerId === me.id;
      const isHeld = broadcast.character.heldOwnerId === me.id;
      if (!wasHeld && isHeld) {
        notifyChoice(
          'character',
          `MG przejmuje „${name}” — ostra cyberpsychoza (s. 232). Kartę dalej oglądasz, ale postacią steruje MG, dopóki Ci jej nie odda.`,
          [],
          { tone: 'warn', title: 'Cyberpsychoza' },
        );
      } else if (wasHeld && !isHeld && broadcast.character.ownerId === me.id) {
        notifyChoice('character', `MG oddaje Ci „${name}” — znów sterujesz postacią.`, [], {
          tone: 'info',
          title: 'Cyberpsychoza',
        });
      }
    }
  });
  onPresented('character:delete', (broadcast: CharacterDeleteBroadcast) => {
    useCharacterStore.getState().applyDelete(broadcast.characterId);
  });
  // Etap 65a: pojazdy — celowane jak karty (MG i gracz karty-właściciela).
  live.on('vehicle:upsert', (broadcast: VehicleUpsertBroadcast) =>
    useVehicleStore.getState().upsert(broadcast.vehicle),
  );
  live.on('vehicle:delete', (broadcast: VehicleDeleteBroadcast) =>
    useVehicleStore.getState().remove(broadcast.vehicleId),
  );
  // Etap 88c: pies w spokoju — sam dymek, bez wiersza czatu.
  live.on('animal:bubble', (push: AnimalBubblePush) => receiveCreatureBubble(push));
  onPresented(
    'chat:message',
    (broadcast: ChatMessageBroadcast) => {
      const fresh =
        chat().synced &&
        !chat().items.some(
          (item) => item.type === 'message' && item.message.id === broadcast.message.id,
        ) &&
        !chat().held.some((message) => message.id === broadcast.message.id);
      // Losowanie z tabeli (34) tumbla **pierwszą** kością łańcucha: patrzy się
      // na nią tak samo, jak na każdy inny rzut, a podrzuty zostają liczbami na
      // karcie — dwie animacje z jednego kliknięcia nikomu nic nie mówią.
      const roll = broadcast.message.roll ?? broadcast.message.rolltable?.steps[0]?.roll;
      // Live rolls (never history/resync) replay the server's results in 3D;
      // their chat card is held back so the table reads the dice first. A roll
      // that already waited too long behind other dice catches up instead (#48).
      const hold =
        fresh &&
        roll !== undefined &&
        toAnimationNotation(roll) !== null &&
        rollPresentation.lagMs() <= CATCH_UP_LAG_MS;
      if (watchGmAttention(() => chat().applyMessage(broadcast, hold))) {
        socket?.emit('state:request');
        return;
      }
      const listener = useAuthStore.getState().user;
      const notification = fresh && listener ? chatNotification(broadcast.message, listener) : null;
      if (notification) notifyGame(notification);
      // Etap 83c2: świeże szczeknięcie wisi chwilę dymkiem nad figurą psa.
      if (fresh) receiveCreatureVoice(broadcast.message);
      // Świeża wypowiedź NPC-a dopisuje się słowo po słowie — linia jest już
      // w kanale, odsłania się tylko stopniowo (efekt czysto kliencki).
      if (shouldTypeOut(broadcast.message)) {
        typeOutMessage(broadcast.message);
        return;
      }
      if (hold && roll) {
        const reveal = () => {
          useChatStore.getState().revealMessage(broadcast.message.id);
          // …and with the card, whatever the map was holding behind it (27i).
          releaseMapFx(broadcast.message.id);
        };
        const presentation = playRollAnimation(roll).then(async (played) => {
          // The pause is for reading the dice — cut short when the next roll is
          // already waiting for the table (#48).
          if (played)
            await Promise.race([
              new Promise((resolve) => window.setTimeout(resolve, CARD_REVEAL_DELAY_MS)),
              rollPresentation.untilRollWaiting(),
            ]);
        });
        rollPresentation.hold(presentation, reveal);
        return;
      }
      // No dice to wait for — an ordinary message, or a table with the animation
      // switched off. The card is already on screen, so the map may fire at once.
      releaseMapFx(broadcast.message.id);
    },
    (broadcast) => {
      const roll = broadcast.message.roll ?? broadcast.message.rolltable?.steps[0]?.roll;
      return roll !== undefined && toAnimationNotation(roll) !== null;
    },
  );
  // A message that changed after the fact (stage 15: the GM took an applied
  // damage entry back) — replaced in place, never appended again.
  // A dodge (or a smart round's second go) rides one along as `dice` (17.10):
  // the table watches it fall first, and only then the card changes its verdict.
  onPresented(
    'chat:update',
    (broadcast: ChatMessageBroadcast) => {
      const apply = () => {
        if (chat().updateMessage(broadcast)) socket?.emit('state:request');
      };
      const dice = broadcast.dice;
      if (
        !dice ||
        !chat().synced ||
        toAnimationNotation(dice) === null ||
        rollPresentation.lagMs() > CATCH_UP_LAG_MS
      ) {
        apply();
        return;
      }
      const presentation = playRollAnimation(dice).then(async (played) => {
        if (played)
          await Promise.race([
            new Promise((resolve) => window.setTimeout(resolve, CARD_REVEAL_DELAY_MS)),
            rollPresentation.untilRollWaiting(),
          ]);
      });
      rollPresentation.hold(presentation, apply);
    },
    (broadcast) => broadcast.dice !== undefined && toAnimationNotation(broadcast.dice) !== null,
  );
  // Etap 60c: MG zmienił kolor gracza — pokazane karty przemalowują się w miejscu.
  onPresented('chat:recolor', (push: ChatRecolorPush) => chat().recolorAuthor(push));
  // MG wyczyścił czat (24.10) — kanał pustoszeje u wszystkich naraz.
  onPresented('chat:clear', () => chat().clearFeed());
  onPresented('presence:update', (broadcast: PresenceBroadcast) => {
    if (chat().applyPresence(broadcast)) socket?.emit('state:request');
  });

  onPresented('scene:update', (broadcast: SceneUpdateBroadcast) => {
    if (chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    scenes().applyScene(broadcast.scene);
  });
  onPresented('scene:activate', (broadcast: SceneActivateBroadcast) => {
    if (chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    // Who follows the activation is decided by the store (`followActivation`);
    // a scene switch means a new token set — refetch the filtered state.
    const isGm = useAuthStore.getState().user?.role === ROLE_GM;
    if (scenes().followActivation(broadcast.scene, isGm)) socket?.emit('state:request');
  });
  onPresented('scene:list', (broadcast: SceneListBroadcast) =>
    scenes().setScenes(broadcast.scenes),
  );
  onPresented('scene:view', (broadcast: SceneViewBroadcast) => {
    scenes().setScene(broadcast.scene);
    socket?.emit('state:request');
  });

  // Token events for other scenes can reach us (campaign-wide broadcasts
  // while the GM previews another scene) — filter by the viewed scene.
  const viewingScene = (sceneId: string) => useSceneStore.getState().scene?.id === sceneId;

  onPresented('token:upsert', (broadcast: TokenUpsertBroadcast) => {
    if (chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.token.sceneId)) {
      tokens().upsert(broadcast.token, viewer(), broadcast.moved === true);
    }
  });
  onPresented('token:delete', (broadcast: TokenDeleteBroadcast) => {
    if (chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.sceneId)) {
      tokens().remove(broadcast.tokenId);
      useTargetStore.getState().forget(broadcast.tokenId);
    }
  });
  // The tracker arrives as a whole: the public view campaign-wide (with a
  // seq), the GM's full view targeted right after it (no seq, like whispers).
  onPresented('combat:update', (broadcast: CombatUpdateBroadcast) => {
    if (broadcast.seq !== undefined && chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.sceneId)) {
      const user = useAuthStore.getState().user;
      if (
        chat().synced &&
        user &&
        startsOwnTurn(useCombatStore.getState().combat, broadcast.combat, user.id)
      )
        notifyGame('turn');
      // „Cel za szybą” / „Cel za osłoną” bez odpowiedzi nie przechodzi na
      // następną turę (16.12) — wybór załadowałby atak z cudzej tury.
      if (turnPassed(useCombatStore.getState().combat, broadcast.combat)) {
        useNoticeStore.getState().settleTopic('attack');
      }
      useCombatStore.getState().setCombat(broadcast.combat);
    }
  });

  onPresented('token:move', (broadcast: TokenMoveBroadcast) => {
    // Intermediate frames carry no seq on purpose — never gap-check them.
    if (broadcast.seq !== undefined && chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.sceneId)) {
      noteMoveFrame(broadcast.tokenId, broadcast.final);
      tokens().applyMove(broadcast.tokenId, broadcast.x, broadcast.y, broadcast.facing);
    }
  });

  // Pula Eksploracji (etap 45) — prywatna, bez seq: stan chwili, nie historia.
  onPresented('token:pace', (broadcast: TokenPaceBroadcast) =>
    usePaceStore.getState().receive(broadcast),
  );

  // Rulers are ephemeral like intermediate drags: no seq, never resynced.
  // Map effects (stage 27i) — never sequenced and never replayed on a resync,
  // exactly like the ruler below: an effect is something that happened, not
  // something that is.
  onPresented('fx:play', (broadcast: MapFxBroadcast) => receiveMapFx(broadcast));
  onPresented('ruler:update', (broadcast: RulerBroadcast) => {
    if (!viewingScene(broadcast.sceneId)) return;
    useRulerStore.getState().receive(broadcast);
  });

  onPresented('ruler:clear', (broadcast: RulerClearBroadcast) => {
    useRulerStore.getState().drop(broadcast.userId);
  });

  // Ping (etap 35) — efemeryczny jak linijka wyżej: bez `seq`, bez zapisu, bez
  // powtórki. Idzie prosto do mapy przez `map-ping.js`, tą samą drogą co efekty
  // walki: to nie jest stan, z którego cokolwiek się renderuje.
  onPresented('map:ping', (broadcast: MapPingBroadcast) => receiveMapPing(broadcast));
  // Grot celowania (03.10) — ulotny jak ping: bez `seq`, bez zapisu, bez powtórki.
  onPresented('token:aim', (broadcast: TokenAimBroadcast) => receiveTokenAim(broadcast));
  // Etap 56: drużyna zobaczyła wroga — marsz staje (tylko u prowadzącego).
  onPresented('token:halt', (broadcast: TokenHaltBroadcast) => receiveWalkHalt(broadcast));
  // Etap 58a: udany rzut na Percepcję przy ukrytej rzeczy (tylko u właściciela).
  onPresented('hidden:spotted', (spotted: HiddenSpottedBroadcast) => receiveHiddenSpotted(spotted));
  // Etap 61: tryb skradania skończył się nie ręką gracza (u właściciela figury)
  // i Neutralny NPC zauważył skradającego się (u MG).
  onPresented('sneak:ended', (ended: SneakEndedBroadcast) =>
    notifyInfo(ended.text, { title: 'Skradanie', topic: 'sneak' }),
  );
  // Zauważenie u MG to alarm (kamera, strażnik), nie informacja: czarny pasek
  // gasł po kilku sekundach i przy kilku kamerach zostawał tylko poufny wiersz
  // czatu (66e pkt 11, 14.11). Bursztyn z dzwonkiem stoi do „Rozumiem”.
  onPresented('sneak:noticed', (noticed: SneakNoticedBroadcast) =>
    notifyChoice('sneak', noticed.text, [{ label: 'Rozumiem', run: () => undefined }], {
      title: 'Skradanie — zauważony',
    }),
  );
  // Etap 86: wróg z noktowizją albo termowizją widzi drużynę w ciemności,
  // a ona jego nie — tylko u MG, który sam decyduje o starciu.
  onPresented('sight:noticed', (noticed: SightNoticedBroadcast) =>
    notifyChoice('sight', noticed.text, [{ label: 'Rozumiem', run: () => undefined }], {
      title: 'Wróg widzi w ciemności',
    }),
  );
  // Etap 56: wróg zauważony w trwającej walce dołączył sam (tylko MG).
  // Ręka MG poza zasadami czeka na potwierdzenie — jeden pasek dla budżetu
  // tury (19.10.2026), działania poza turą i wysiadki z jadącego auta (21.11).
  onPresented('combat:overspend-ask', (ask: CombatOverspendAsk) => {
    notifyChoice(
      'overspend',
      `${ask.actorName}: ${ask.reason} Wykonać mimo to?`,
      [
        {
          label: 'Wykonaj mimo to',
          title:
            'MG nie jest związany zasadami — to tylko ostrzeżenie przed przypadkowym kliknięciem',
          run: () => confirmOverspend(ask.askId),
        },
        { label: 'Anuluj', run: () => undefined },
      ],
      { title: 'Poza zasadami' },
    );
  });
  // 20.10: MG przyznał PD postaci tego gracza, a gracz jest przy stole.
  // Potwierdzenie od razu, przed kolejką prezentacji: serwer uznaje komunikat
  // za pokazany dopiero po nim, a bez niego odda go po następnym `state:sync`.
  live.on('character:xp-awarded', (push: CharacterXpAwardedPush, ack?: () => void) => {
    ack?.();
    rollPresentation.deliver(() => showXpAwards(push));
  });
  onPresented('combat:joined', (broadcast: CombatJoinedBroadcast) => {
    if (!viewingScene(broadcast.sceneId)) return;
    const names = broadcast.tokenIds
      .map((id) => tokens().tokens[id]?.name)
      .filter((name): name is string => Boolean(name));
    if (names.length === 0) return;
    notifyInfo(`Do walki dołącza: ${names.join(', ')} — inicjatywę rzucił serwer.`, {
      title: 'Drużyna widzi wroga',
    });
  });
  // Trwały cel (etap 50c) — już przefiltrowany do tych, którzy widzą obie figury.
  onPresented('token:target', (broadcast: TokenTargetBroadcast) => {
    if (viewingScene(broadcast.sceneId)) useTargetStore.getState().apply(broadcast);
  });

  // Fog of war (stage 17). The mask is campaign-wide state on the active
  // scene, so it is sequenced like tokens; a GM previewing another map gets
  // targeted, seq-less copies which must not be gap-checked.
  const fog = () => useFogStore.getState();
  onPresented('fog:paint', (broadcast: FogPaintBroadcast) => {
    if (broadcast.seq !== undefined && chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.sceneId)) {
      fog().append(broadcast.sceneId, broadcast.shape, broadcast.override === true);
    }
  });
  onPresented('fog:sync', (broadcast: FogSyncBroadcast) => {
    if (broadcast.seq !== undefined && chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.fog.sceneId)) fog().setFog(broadcast.fog);
  });

  // Repainting the fog can both add and remove tokens for one viewer, so the
  // server sends the whole filtered list instead of a stream of deltas.
  onPresented('token:sync', (broadcast: TokenSyncBroadcast) => {
    if (viewingScene(broadcast.sceneId)) tokens().applyTokens(broadcast.tokens, viewer());
  });

  // Map drawings (stage 17b). Public ones are campaign-wide state and carry a
  // seq; the GM layer arrives targeted at the GM room, so — like whispers and
  // note pins — those must never be gap-checked.
  const drawings = () => useDrawingStore.getState();
  onPresented('drawing:upsert', (broadcast: DrawingUpsertBroadcast) => {
    if (broadcast.seq !== undefined && chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.drawing.sceneId)) drawings().upsert(broadcast.drawing);
  });
  onPresented('drawing:delete', (broadcast: DrawingDeleteBroadcast) => {
    if (broadcast.seq !== undefined && chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.sceneId)) drawings().remove(broadcast.drawingId);
  });
  onPresented('drawing:clear', (broadcast: DrawingClearBroadcast) => {
    if (broadcast.seq !== undefined && chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    // The sweep carries a rule, not a list: „drop this author's drawings" (or
    // all of them) lands correctly on every client, each of which already
    // holds only what it may see.
    drawings().clear(broadcast.sceneId, broadcast.authorId);
  });

  // Walls, openings and the field of view (stage 18a). All three are targeted —
  // walls at the GM room, vision and openings at one player's socket — so none of
  // them carries a seq and none may be gap-checked.
  onPresented('wall:sync', (broadcast: WallSyncBroadcast) => {
    if (viewingScene(broadcast.sceneId)) {
      useWallStore.getState().setWalls(broadcast.sceneId, broadcast.walls);
    }
  });
  onPresented('vision:sync', (broadcast: VisionSyncBroadcast) => {
    if (!viewingScene(broadcast.sceneId)) return;
    // One event, two stores: the server computes the field of view and the light
    // inside it in a single pass, and splitting the payload here would only mean
    // two chances for the map to draw a mask that belongs to another position.
    useWallStore.getState().setVision(broadcast.polygons, broadcast.figurePolygons);
    useLightStore.getState().setVisionLight(broadcast.light ?? null, broadcast.glows ?? []);
  });
  // Termowizja (etap 75b) — celowana w gniazdo posiadacza, bez seq jak wzrok.
  onPresented('thermal:sync', (broadcast: ThermalSyncBroadcast) => {
    if (!viewingScene(broadcast.sceneId)) return;
    const round = useCombatStore.getState().combat?.round ?? null;
    useThermalStore.getState().setThermal(broadcast, { round, now: Date.now() });
  });
  // Radar/Sonar (etap 79h1, G10) — pik celowany w gniazda posiadacza, bez seq.
  onPresented('radar:ping', (broadcast: RadarPingBroadcast) => {
    if (!viewingScene(broadcast.sceneId)) return;
    useRadarStore.getState().addPing(broadcast, Date.now());
  });
  // Lamp rows are GM-only and targeted at the GM room — no seq, like walls.
  onPresented('light:sync', (broadcast: LightSyncBroadcast) => {
    if (viewingScene(broadcast.sceneId)) {
      useLightStore.getState().setLights(broadcast.sceneId, broadcast.lights);
    }
  });
  // Cover is the one scene object every viewer receives (stage 16c), so unlike
  // `wall:sync` this one goes to the room and carries a seq on the active
  // scene — a missed edit would leave somebody planning a route through a car
  // that is no longer there.
  onPresented('cover:sync', (broadcast: CoverSyncBroadcast & { seq?: number }) => {
    if (chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    // The players' copy with the GM's full list behind it (10.12.2026): the
    // GM keeps the seq and waits for the list that has the hidden covers.
    if (broadcast.gmCopyFollows && useAuthStore.getState().user?.role === ROLE_GM) return;
    if (viewingScene(broadcast.sceneId)) {
      useCoverStore.getState().setCovers(broadcast.sceneId, broadcast.covers);
    }
  });
  // Smoke rides with the covers (stage 16h) and for the same reason: everybody
  // sees the cloud, and a missed edit would leave a player rolling -4 for a
  // square that has been clear for a round.
  // Auta na scenie pościgu (65b) — celowane per widz (gracz nie widzi aut,
  // które odpadły z pościgu), więc bez seq, jak `zone:sync`.
  onPresented('chase:sync', (broadcast: ChaseSyncBroadcast) => {
    if (viewingScene(broadcast.sceneId)) {
      useChaseStore
        .getState()
        .setVehicles(broadcast.sceneId, broadcast.vehicles, broadcast.obstacles, broadcast.plan);
    }
  });
  onPresented('smoke:sync', (broadcast: SmokeSyncBroadcast & { seq?: number }) => {
    if (chat().applySeq(broadcast.seq)) {
      socket?.emit('state:request');
      return;
    }
    if (viewingScene(broadcast.sceneId)) {
      useSmokeStore.getState().setSmoke(broadcast.sceneId, broadcast.smoke);
    }
  });
  // Strefy bronione (26f) jadą per gniazdo, nie do pokoju: to, czy gracz ma
  // pułapkę w payloadzie, zależy od tego, czy jego postać ją zauważyła — więc
  // jeden broadcast dla wszystkich byłby wyciekiem. Bez `seq` z tego samego
  // powodu, dla którego nie ma go `vision:sync`.
  onPresented('zone:sync', (broadcast: DefenseZoneSyncBroadcast) => {
    if (viewingScene(broadcast.sceneId)) {
      useZoneStore.getState().setZones(broadcast.sceneId, broadcast.zones);
    }
  });
  onPresented('opening:sync', (broadcast: OpeningSyncBroadcast) => {
    if (viewingScene(broadcast.sceneId)) useWallStore.getState().setOpenings(broadcast.openings);
  });
  // What the route planner walks round although the player sees past it (stage
  // 42a) — per socket like the openings, and never the walls themselves.
  onPresented('blocker:sync', (broadcast: BlockerSyncBroadcast) => {
    if (viewingScene(broadcast.sceneId)) useWallStore.getState().setBlockers(broadcast.segments);
  });
  // The party's memory of the map (stage 18c). One broadcast for everybody —
  // exploration is shared, so unlike `vision:sync` it is not composed per
  // socket — and no seq, because a missed one is corrected by the next
  // discovery rather than by a resync.
  onPresented('explore:sync', (broadcast: ExplorationSyncBroadcast) => {
    if (viewingScene(broadcast.sceneId)) {
      useExplorationStore.getState().setExploration(broadcast.mask);
    }
  });

  // GM layer notes are targeted at the GM room — no seq, like whispers.
  onPresented('note:upsert', (broadcast: NoteUpsertBroadcast) => {
    if (viewingScene(broadcast.note.sceneId)) useNoteStore.getState().upsert(broadcast.note);
  });
  onPresented('note:delete', (broadcast: NoteDeleteBroadcast) => {
    useNoteStore.getState().remove(broadcast.noteId);
  });

  return live;
}
