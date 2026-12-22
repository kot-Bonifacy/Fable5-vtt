import { useEffect, useRef, useState } from 'react';
import { ROLE_GM } from '@vtt/shared';
import { CreateCampaignForm } from './CreateCampaignForm.js';
import { useSceneStore } from '../stores/sceneStore.js';
import { useAuthStore } from '../stores/authStore.js';
import { ensureStatusesLoaded, useTokenStore } from '../stores/tokenStore.js';
import { ensureCpredDataLoaded } from '../stores/characterStore.js';
import { useChatStore } from '../stores/chatStore.js';
import { useAttackStore } from '../stores/attackStore.js';
import { useWallStore } from '../stores/wallStore.js';
import { AimMenu } from './AimMenu.js';
import { TargetPickMenu } from './TargetPickMenu.js';
import { ZoneAskMenu } from './ZoneAskMenu.js';
import { useAnimalTurnStore } from '../stores/animalTurnStore.js';
import { ChaseVehicleMenu } from './ChaseVehicleMenu.js';
import { ChaseObstacleMenu, useObstacleNotice } from './ChaseObstacleMenu.js';
import { NoticeColumn } from './NoticeColumn.js';
import { useFoesDefeatedNotice } from '../foes-defeated.js';
import { useSightingNotice } from '../foe-sighting.js';
import { clearNotices } from '../notices.js';
import { useMapToolStore } from '../stores/mapToolStore.js';
import { TokenContextMenu } from './TokenContextMenu.js';
import { ClinicWindow } from './ClinicWindow.js';
import { ChromeClinicWindow } from './ChromeClinicWindow.js';
import { RepairShopWindow } from './RepairShopWindow.js';
import { SightingWindow } from './SightingWindow.js';
import { ExchangeDock } from './exchange/ExchangeDock.js';
import { GmAttention } from './GmAttention.js';
import { NoFigurePoster } from './NoFigurePoster.js';
import { TokenGroupBar } from './TokenGroupBar.js';
import { DetectedBar } from './DetectedBar.js';
import { DrawingTextEditor } from './DrawingTextEditor.js';
import { MapTools } from './MapTools.js';
import { MapLoading } from './MapLoading.js';
import type { BackgroundLoad } from '../map/background-load.js';
import { SceneObjectCard } from './SceneObjectCard.js';
import type { TokenMenuState } from './map-area/map-ref.js';
import { notePlayerStop } from './map-area/move-notes.js';
import { mapPinnedNotices } from './map-area/pinned-notices.js';
import { removeSceneObject } from './map-area/scene-objects.js';
import { fireAtToken } from './map-area/token-clicks.js';
import { useMapKeys } from './map-area/useMapKeys.js';
import { useDetectedTargets, useMapLinks } from './map-area/useMapLinks.js';
import { useMapOverlays } from './map-area/useMapOverlays.js';
import { useMapRenderer } from './map-area/useMapRenderer.js';
import { useMapTokens, usePushTokens } from './map-area/useMapTokens.js';
import { useMarchStops } from './map-area/useMarchStops.js';
import { useMoveAllowance } from './map-area/useMoveAllowance.js';
import { useSceneLayers } from './map-area/useSceneLayers.js';
import { useSceneView } from './map-area/useSceneView.js';
import { useTokenDrop } from './map-area/useTokenDrop.js';
import { useToolModes } from './map-area/useToolModes.js';
import { useTurnAim } from './map-area/useTurnAim.js';
import { useWalkGround } from './map-area/useWalkGround.js';
import { readWalkLearned } from './map-area/walk-learned.js';

export type { TokenMenuState } from './map-area/map-ref.js';

export function MapArea() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [backgroundLoad, setBackgroundLoad] = useState<BackgroundLoad | null>(null);
  // Etap 65e: pasek „Przeszkoda na drodze” u kierowcy (u MG — za NPC-a).
  useObstacleNotice();
  const [menu, setMenu] = useState<TokenMenuState | null>(null);
  /** Token walking a planned route right now (stage 16e); null when none is. */
  const [marchingTokenId, setMarchingTokenId] = useState<string | null>(null);
  const [walkPreviewFor, setWalkPreviewFor] = useState<string | null>(null);
  const [walkLearned, setWalkLearned] = useState(readWalkLearned);
  const walkPreviewName = useTokenStore((s) =>
    walkPreviewFor ? (s.tokens[walkPreviewFor]?.name ?? null) : null,
  );
  const scene = useSceneStore((s) => s.effectiveScene);
  const placement = useMapToolStore((s) => s.tokenPlacement);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  // #6 (26.09): scena należy do kampanii, więc MG bez kampanii dostaje radę
  // o kampanii — „Sceny" są wtedy pustą zakładką bez przycisku „Nowa".
  const noCampaign = useChatStore((s) => s.synced && s.campaign === null);
  const targeting = useAttackStore((s) => s.targeting);
  const animalOrder = useAnimalTurnStore((s) => s.picking);
  const hasVision = useWallStore((s) => s.hasVision);
  const seesNothing = useWallStore((s) => s.polygons.length === 0);
  const selfId = useAuthStore((s) => s.user?.id);
  const hasOwnFigure = useTokenStore((s) =>
    Object.values(s.tokens).some(
      (token) => token.sceneId === scene?.id && token.ownerId === selfId,
    ),
  );

  useEffect(() => {
    ensureStatusesLoaded();
    // The skill registry too, and that is not tidiness (stage 16f). Until now
    // it was fetched by the „Postacie" tab and by an open character sheet,
    // which was enough while every attack started from one of them. The HUD's
    // whole point is that none of them is opened any more — and without the
    // registry `planCpredAttack` cannot name the skill, so every shot from the
    // map came back „Nie wiem, jaką umiejętnością strzelać z tej broni".
    ensureCpredDataLoaded();
  }, []);

  const { rendererRef, ready } = useMapRenderer(hostRef, {
    setBackgroundLoad,
    setMenu,
    setMarchingTokenId,
    setWalkPreviewFor,
    setWalkLearned,
  });
  const { onTokenDragOver, onTokenDragLeave, onTokenDrop } = useTokenDrop(rendererRef, isGm);
  // Kolejność haków jest kolejnością efektów: scena przed figurami, figury przed
  // regułami ruchu, warstwy obiektów na końcu. `setScene` czyści warstwy figur,
  // więc nic, co je zapełnia, nie może stanąć przed `useSceneView`.
  const pushTokens = usePushTokens(rendererRef);
  const welcome = useSceneView(rendererRef, ready, scene, isGm, pushTokens);
  useMapLinks(rendererRef, ready, scene);
  const { frameDetected, markDetected } = useDetectedTargets(rendererRef);
  useMapTokens(rendererRef, ready, pushTokens);
  useWalkGround(rendererRef, ready);
  useMarchStops(rendererRef, ready, marchingTokenId);
  useMoveAllowance(rendererRef, ready);
  useToolModes(rendererRef, ready, isGm);
  useTurnAim(rendererRef, ready, isGm);
  useMapOverlays(rendererRef, ready, scene);
  useSceneLayers(rendererRef, ready, scene);
  useMapKeys(rendererRef, isGm);

  // Stop mówi raz, przy włączeniu i przy wejściu na zatrzymaną scenę (także
  // z innej zatrzymanej), a zdjęty zabiera swoje zdanie, jeśli jeszcze stoi.
  const playerStopped = !isGm && scene?.playerMove === 'stop';
  const stoppedSceneId = playerStopped ? scene.id : null;
  useEffect(() => {
    if (playerStopped) {
      notePlayerStop();
      return;
    }
    clearNotices('player-move');
  }, [playerStopped, stoppedSceneId]);

  const foesDefeatedNotice = useFoesDefeatedNotice();
  const sightingNotice = useSightingNotice();
  const pinned = mapPinnedNotices({
    placement: placement?.name ?? null,
    targeting,
    animalOrder,
    walkLegendFor:
      !isGm && !walkLearned && walkPreviewFor ? (walkPreviewName ?? 'twojej figury') : null,
  });
  if (foesDefeatedNotice) pinned.unshift(foesDefeatedNotice);
  if (sightingNotice) pinned.unshift(sightingNotice);

  // Gracz nigdy nie widzi kratki stołu spod mapy (decyzja MG, 18.09): kamera
  // i tak nie wyjeżdża poza mapę, ale gdyby kiedyś wyjechała — pod spodem ma
  // być sam ciemny stół, tak jak pod mapą powitalną.
  return (
    <section
      className={`map-area${!isGm ? ' map-area--plain' : ''}`}
      onDragOver={onTokenDragOver}
      onDragLeave={onTokenDragLeave}
      onDrop={onTokenDrop}
    >
      <div
        ref={hostRef}
        className={`map-canvas-host ${placement ? 'map-canvas-host--placing' : ''}`}
        onContextMenu={(e) => e.preventDefault()}
      />
      {/* Gracz pod mapą powitalną nie dostaje żadnego napisu (decyzja MG,
          11.09) — to ma być świat, a nie komunikat. Zdanie wraca, gdy tła nie
          ma czym zastąpić pustki: na świeżym klonie bez pliku w `uploads/`. */}
      {/* MG bez kampanii (świeże konto z rejestracji, 44a) zakłada ją od razu
          tutaj, a nie szuka drogi do Panelu MG. */}
      {!scene && isGm && noCampaign && (
        <div className="map-overlay map-overlay--form">
          <p className="placeholder-text">
            Nie masz aktywnej kampanii — załóż nową albo aktywuj którąś w „Panel MG” (u góry po
            prawej).
          </p>
          <CreateCampaignForm />
        </div>
      )}
      {!scene && (isGm || welcome === null) && !(isGm && noCampaign) && (
        <div className="map-overlay">
          <p className="placeholder-text">
            {!isGm
              ? 'Brak aktywnej sceny — MG musi ją aktywować.'
              : 'Brak sceny — utwórz i aktywuj ją w zakładce „Sceny”.'}
          </p>
        </div>
      )}
      {backgroundLoad && <MapLoading load={backgroundLoad} />}
      {/* Etap 55: stany nad mapą to przypięte wiersze kanału komunikatów,
          a pod nimi stoją komunikaty z `noticeStore`. */}
      <NoticeColumn pinned={pinned} />
      {/* Visibility comes from tokens alone, so „no token" means „no map".
          Zamiast czerni z napisem — plakat (15.10, zlecenie MG): gracz bez
          figury nie ogląda pustki. Oczy drużyny (etap 45) dają wielokąty, więc
          kto patrzy cudzymi oczami, plakatu nie dostaje. */}
      {!isGm &&
        scene?.visibility === 'dynamic' &&
        hasVision &&
        seesNothing &&
        !hasOwnFigure &&
        !backgroundLoad && <NoFigurePoster />}
      <MapTools />
      <TokenGroupBar />
      {/* Pasek wykrytych (etap 75c) — tylko u posiadacza termowizji na ciemnej scenie. */}
      <DetectedBar onFrame={frameDetected} onMark={markDetected} />
      {/* Prawy górny róg to jedna kolumna (25.09): „Czeka na MG” nad dokiem
          wymiany (46a: handle i „Sklepy (N)”), żeby dwie nakładki nie malowały
          się jedna na drugiej. */}
      <div className="map-corner">
        <GmAttention />
        <ExchangeDock />
      </div>
      <AimMenu />
      <TargetPickMenu onPick={fireAtToken} />
      <ZoneAskMenu
        onProceed={(tokenId, goal) => rendererRef.current?.walkToWaived(tokenId, goal.x, goal.y)}
      />
      <ChaseVehicleMenu />
      <ChaseObstacleMenu />
      <DrawingTextEditor />
      <SceneObjectCard onDelete={(ref) => void removeSceneObject(ref)} />
      {menu && <TokenContextMenu menu={menu} onClose={() => setMenu(null)} />}
      <SightingWindow />
      <ClinicWindow />
      <ChromeClinicWindow />
      <RepairShopWindow />
    </section>
  );
}
