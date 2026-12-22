import type { PortraitWantedRow, StateSyncPayload } from '@vtt/shared';
import { useAiStore } from '../../stores/aiStore.js';
import { useAnimalTurnStore } from '../../stores/animalTurnStore.js';
import { useBotStore } from '../../stores/botStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useChaseStore } from '../../stores/chaseStore.js';
import { useCombatStore } from '../../stores/combatStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { useCoverStore } from '../../stores/coverStore.js';
import { useCreationRankStore } from '../../stores/creationRankStore.js';
import { useCreationStore } from '../../stores/creationStore.js';
import { useDrawingStore } from '../../stores/drawingStore.js';
import { useExchangeStore } from '../../stores/exchangeStore.js';
import { useExplorationStore } from '../../stores/explorationStore.js';
import { useFogStore } from '../../stores/fogStore.js';
import { useGameTimeStore } from '../../stores/gameTimeStore.js';
import { useGmAttentionStore } from '../../stores/gmAttentionStore.js';
import { useLightStore } from '../../stores/lightStore.js';
import { useMusicStore } from '../../stores/musicStore.js';
import { useNetRunStore } from '../../stores/netRunStore.js';
import { useNoteStore } from '../../stores/noteStore.js';
import { usePortraitStore } from '../../stores/portraitStore.js';
import { useSmokeStore } from '../../stores/smokeStore.js';
import { useTargetStore } from '../../stores/targetStore.js';
import { useThermalStore } from '../../stores/thermalStore.js';
import { useVehicleStore } from '../../stores/vehicleStore.js';
import { useWallStore } from '../../stores/wallStore.js';
import { useZoneStore } from '../../stores/zoneStore.js';
import { fetchUnseenXpAwards, showXpAwards } from '../advancement.js';
import { fetchMusic } from '../campaign.js';
import { emitSceneAck } from '../connection.js';
import {
  creationPermitState,
  listCreationPermits,
  listCreationRanks,
  peekCreation,
} from '../creation.js';
import { listTrades, refreshMerchants } from '../exchange.js';
import type { Link, Wire } from './wire.js';
import { chat, scenes, tokens, viewer } from './wire.js';

/** `state:sync` — pełny stan stołu po połączeniu, po luce w `seq` i po zmianie kampanii. */
export function registerStateSync({ onPresented }: Wire, link: Link): void {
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
    useCharacterStore.getState().applySync(payload, !link.synced);
    link.synced = true;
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
}
