import { useCallback, useEffect, useRef, useState, type DragEvent as ReactDragEvent } from 'react';
import {
  CPRED_ATTACK_MODE_SHORT,
  CPRED_BLAST_SIDE_M,
  CPRED_RANGE_BANDS,
  GM_OVER_BUDGET,
  ROLE_GM,
  blockingSegments,
  figureBarriers,
  computeVisionPolygon,
  isNetDefenseEntry,
  netDefenseGlyph,
  conditionRegistry,
  coverMovementSegments,
  cpredActionBlock,
  cpredMovementBlock,
  drawingBounds,
  isPointInPolygon,
  chaseBodyContains,
  seatAtPoint,
  fogFloorPassable,
  isPointVisible,
  isSegmentClear,
  metresPerPixel,
  metresToPixels,
  movementSegments,
  sceneObjectAccusative,
  sceneBoundsSegments,
  tokenCentre,
  translateDrawingShape,
  type CombatView,
  type SceneObjectRef,
  type SceneObjectShape,
  type ScenePoint,
  type ChaseObstacleView,
  type SceneView,
  type SceneVehicleView,
  type TokenGlyph,
  type TokenView,
} from '@vtt/shared';
import {
  MapRenderer,
  type LightMarker,
  type MoveAllowance,
  type RangeRing,
  type RenderGlow,
  type RulerLine,
} from '../map/MapRenderer.js';
import { exposeMapToE2E } from '../e2e-hook.js';
import { partyStart } from '../map/camera.js';
import { sightStepTest, walkFloorFor } from '../map/walk-sight.js';
import { isTokenDrag, readTokenDrag } from '../map/token-drag.js';
import { setMapDropTarget } from '../map/map-drop.js';
import { setMapApproacher } from '../map/map-approach.js';
import { CreateCampaignForm } from './CreateCampaignForm.js';
import { loadWelcomeScene } from '../map/welcome-map.js';
import { useSceneStore } from '../stores/sceneStore.js';
import { useAuthStore } from '../stores/authStore.js';
import { ensureStatusesLoaded, useTokenStore } from '../stores/tokenStore.js';
import { ensureCpredDataLoaded, useCharacterStore } from '../stores/characterStore.js';
import { useChatStore } from '../stores/chatStore.js';
import {
  activeCombatantOf,
  activeTokenIdOf,
  myActiveCombatant,
  useCombatStore,
} from '../stores/combatStore.js';
import { usePortraitStore } from '../stores/portraitStore.js';
import {
  clearRuler,
  createContainer,
  createCover,
  createZone,
  createDrawing,
  createLight,
  createToken,
  createWalls,
  duplicateToken,
  deleteCover,
  deleteZone,
  deleteDrawing,
  deleteLight,
  placeNetAccessPoint,
  removeNetAccessPoint,
  deleteNote,
  deleteWall,
  nextCombatTurn,
  undoSceneDelete,
  paintFog,
  sendPing,
  updateScene,
  sendRuler,
  requestTokenWalk,
  sendTokenMove,
  setTokenFacing,
  reportTokenAim,
  toggleOpening,
  updateCover,
  updateDrawing,
  updateLight,
  updateNetAccessPoint,
  updateNote,
  updateWall,
  updateZone,
  inventoryErrorText,
  moveChaseVehicle,
  placeChaseVehicle,
  seatInVehicle,
} from '../socket.js';
import { loadAttackAtToken } from '../attack-targeting.js';
import { bindMapFx } from '../map-fx.js';
import { bindMapPing } from '../map-ping.js';
import { bindMapFrame } from '../map-frame.js';
import { offerLockPick } from '../opening-lock.js';
import { COMBAT_PENDING_NOTE, bindWalkHalt, noteCombatPending } from '../walk-halt.js';
import { bindMapAim } from '../map-aim.js';
import { preloadFxSounds } from '../sfx.js';
import {
  attackWithActiveWeapon,
  hudFocusTokenId,
  hudTurnRefusal,
  nextSteerableToken,
  setSteerHandler,
  setTokenLocator,
  toggleTarget,
  shootCoverAt,
  shootVehicleAt,
  throwAtPoint,
} from '../hud.js';
import { useAttackStore, type AttackTargeting } from '../stores/attackStore.js';
import { useRollStore } from '../stores/rollStore.js';
import { activeWeaponOf, useHudStore, type HudJump } from '../stores/hudStore.js';
import { disarmJump, jumpAtPoint } from '../jump.js';
import {
  dropLostOperated,
  myOperatedTokenIds,
  operatedEntries,
  operatedFigureOf,
  operatedMoveMetresLeft,
  operatedWalkRefusal,
  useDeviceTurnPreview,
} from '../net-operated.js';
import { useRulerStore } from '../stores/rulerStore.js';
import { useExplorationStore } from '../stores/explorationStore.js';
import { useFogStore } from '../stores/fogStore.js';
import { useNoteStore } from '../stores/noteStore.js';
import { sortedDrawings, useDrawingStore } from '../stores/drawingStore.js';
import { clickableOpenings, useWallStore } from '../stores/wallStore.js';
import { useSelectionStore } from '../stores/selectionStore.js';
import {
  gmSteerLocked,
  gmTurnSteer,
  isTurnChangeInFight,
  playerTurnSteer,
} from '../combat-steer.js';
import { useAimMenuStore } from '../stores/aimMenuStore.js';
import { AimMenu } from './AimMenu.js';
import { TargetPickMenu } from './TargetPickMenu.js';
import { ZoneAskMenu } from './ZoneAskMenu.js';
import { zonesOnWalk } from '../zone-ask.js';
import { useZoneAskStore } from '../stores/zoneAskStore.js';
import { useAnimalTurnStore } from '../stores/animalTurnStore.js';
import { useTargetPickStore } from '../stores/targetPickStore.js';
import { giveAnimalCommand } from './HudAnimalOrders.js';
import { sameSceneObject, useSceneSelectionStore } from '../stores/sceneSelectionStore.js';
import { useSceneCardStore } from '../stores/sceneCardStore.js';
import {
  coverErrorText,
  drawingErrorText,
  lightErrorText,
  openingErrorText,
  sceneErrorText,
  tokenErrorText,
  wallErrorText,
} from '../mapErrors.js';
import { useLightStore } from '../stores/lightStore.js';
import { useNetRunStore } from '../stores/netRunStore.js';
import { netErrorText } from '../netErrors.js';
import { useCoverStore } from '../stores/coverStore.js';
import { useZoneStore } from '../stores/zoneStore.js';
import { useCompendiumStore } from '../stores/compendiumStore.js';
import { useSmokeStore } from '../stores/smokeStore.js';
import { useChaseStore } from '../stores/chaseStore.js';
import { ChaseVehicleMenu, chaseErrorText, seatableFigure } from './ChaseVehicleMenu.js';
import { ChaseObstacleMenu, useObstacleNotice } from './ChaseObstacleMenu.js';
import { isVehicleDrag, readVehicleDrag } from '../map/vehicle-drag.js';
import { useTargetStore } from '../stores/targetStore.js';
import { useThermalStore } from '../stores/thermalStore.js';
import { useRadarStore } from '../stores/radarStore.js';
import { liveThermalGhosts, rebaseThermalGhosts } from '../map/thermal-ghosts.js';
import { NoticeColumn, type PinnedNotice } from './NoticeColumn.js';
import { useFoesDefeatedNotice } from '../foes-defeated.js';
import { useSightingNotice } from '../foe-sighting.js';
import { clearNotices, noteAck, notifyChoice, notifyInfo, notifyRefusal } from '../notices.js';
import { dispositionOf } from '../disposition.js';
import { chaseObstacleAhead, chaseRamUsedThisTurn } from '../chase-ram.js';
import { chaseMapNotes, chaseViewerVehicle } from '../chase-map-notes.js';
import { PLAYER_MOVE_PACE_NOTE, PLAYER_MOVE_STOP_NOTE } from '../map/player-move.js';
import { MAP_TOOL_KEYS } from '../shortcuts.js';
import {
  currentDrawingStyle,
  currentPlayerToggle,
  currentWallArmor,
  useMapToolStore,
  type TokenPlacement,
} from '../stores/mapToolStore.js';
import { TokenContextMenu } from './TokenContextMenu.js';
import { ClinicWindow } from './ClinicWindow.js';
import { ChromeClinicWindow } from './ChromeClinicWindow.js';
import { RepairShopWindow } from './RepairShopWindow.js';
import { SightingWindow } from './SightingWindow.js';
import { ExchangeDock } from './exchange/ExchangeDock.js';
import { openExchangeAtToken } from './exchange/open.js';
import { GmAttention } from './GmAttention.js';
import { NoFigurePoster } from './NoFigurePoster.js';
import { isCreatureCard, peopleFirst } from '../creature-cards.js';
import { bindCreatureBubbles } from '../creature-voice.js';
import { TokenGroupBar } from './TokenGroupBar.js';
import { DetectedBar } from './DetectedBar.js';
import { DrawingTextEditor } from './DrawingTextEditor.js';
import { MapTools } from './MapTools.js';
import { MapLoading } from './MapLoading.js';
import type { BackgroundLoad } from '../map/background-load.js';
import { SceneObjectCard } from './SceneObjectCard.js';

export interface TokenMenuState {
  tokenId: string;
  x: number;
  y: number;
}

/**
 * Double-click on a token opens the linked sheet — but only if this viewer
 * may see it: the GM sees every character, a player only their own (the
 * server never sends anyone else's, so `characters` already reflects that).
 */
/**
 * Ile czasu po wejściu na scenę kadr wolno jeszcze przesunąć na figurę gracza,
 * która przyjechała chwilę po samej scenie (`frameStart`). Dwie i pół sekundy
 * to z zapasem jedna wymiana `state:request` → `state:sync` przez internet;
 * po tym czasie widok należy do gracza i nikt mu go nie rusza.
 */
const CAMERA_REANCHOR_MS = 2500;

function openSheetOfToken(tokenId: string): void {
  const token = useTokenStore.getState().tokens[tokenId];
  if (!token) return;
  const characterStore = useCharacterStore.getState();
  if (token.characterId && token.characterId in characterStore.characters) {
    characterStore.openSheet(token.characterId);
    return;
  }
  // Etap 46a: gracz nie ma cudzej karty, więc podwójny klik w handlarza albo
  // ciało otwiera „Wymianę” (decyzja MG z 08.10 — tylko te dwa, żeby klik
  // w kolegę nie wysłał zaproszenia). U MG karta jest zawsze, więc tu nie dochodzi.
  if (useAuthStore.getState().user?.role === ROLE_GM) {
    notifyInfo(`Token „${token.name}” nie ma przypisanej karty postaci.`, { topic: 'token' });
    return;
  }
  void openExchangeAtToken(token, 'activate').then((opened) => {
    if (opened) return;
    notifyInfo(
      `„${token.name}” — podwójny klik otwiera sklep handlarza, Cyborgizacje u ripperdoca i przeszukanie ciała obok ciebie. Wymianę z kimś innym zaczniesz z menu figury (prawy przycisk).`,
      { topic: 'token', title: 'Podpowiedź' },
    );
  });
}

/**
 * Why a drag was refused (stage 14c). The detail — how many metres were
 * missing, which status is holding the token — is on the card the server posts
 * to the GM and to whoever tried; this line is the nudge at the map. Fog and
 * terrain are refused outside a fight too, with no card, so their line is the
 * whole reason (#29).
 */
/**
 * Klik w auto na scenie pościgu (etap 65b). Wolny fotel pod kursorem i figura
 * do posadzenia (prowadzona albo jedyna własna) — siada; reszta auta — menu.
 */
/**
 * Przeszkody na scenie pościgu (etap 65e): klik MG w przeszkodę otwiera jej
 * menu. Wypuszcza się je z okna „Pościg” (72f2, pas i odległość — decyzja MG
 * 21.11: bez klikania w drogę). Gracz przeszkody nie klika — widzi ją i tyle.
 */
function obstacleClickAt(
  worldX: number,
  worldY: number,
  toClient: (point: ScenePoint) => ScenePoint | null,
  obstacleAt: (x: number, y: number) => ChaseObstacleView | null,
): boolean {
  const scene = useSceneStore.getState().scene;
  if (!scene || scene.kind !== 'chase') return false;
  if (useAuthStore.getState().user?.role !== ROLE_GM) return false;
  const obstacle = obstacleAt(worldX, worldY);
  if (!obstacle) return false;
  const client = toClient({ x: worldX, y: worldY });
  if (client) useChaseStore.getState().openObstacleMenu(obstacle.id, client.x, client.y);
  return true;
}

/** Auto pościgu pod punktem mapy (wierzchnie pierwsze) — `null` poza pościgiem. */
function chaseVehicleAt(worldX: number, worldY: number): SceneVehicleView | null {
  const scene = useSceneStore.getState().scene;
  if (!scene || scene.kind !== 'chase') return null;
  const point = { x: worldX, y: worldY };
  const direction = scene.chase.direction;
  const grid = scene.grid.sizePx;
  return (
    [...useChaseStore.getState().vehicles]
      .reverse()
      .find((entry) => chaseBodyContains(entry, entry, direction, grid, point)) ?? null
  );
}

/**
 * Prawy klik w auto (04.11.2026, decyzja MG): zawsze menu auta — u MG i gracza,
 * z bronią w ręku czy bez. Lewy klik z bronią strzela.
 */
function vehicleMenuAt(worldX: number, worldY: number, clientX: number, clientY: number): boolean {
  const vehicle = chaseVehicleAt(worldX, worldY);
  if (!vehicle) return false;
  useChaseStore.getState().openMenu(vehicle.id, clientX, clientY);
  return true;
}

function vehicleClickAt(
  worldX: number,
  worldY: number,
  toClient: (point: ScenePoint) => ScenePoint | null,
): boolean {
  const scene = useSceneStore.getState().scene;
  const vehicle = chaseVehicleAt(worldX, worldY);
  if (!scene || scene.kind !== 'chase' || !vehicle) return false;
  const point = { x: worldX, y: worldY };
  const direction = scene.chase.direction;
  const grid = scene.grid.sizePx;
  const tokens = useTokenStore.getState().tokens;
  const user = useAuthStore.getState().user;
  const isGm = user?.role === ROLE_GM;
  const seat = seatAtPoint(vehicle, vehicle, direction, grid, point);
  const taken = Object.values(tokens).some(
    (token) => token.vehicleSeat?.sceneVehicleId === vehicle.id && token.vehicleSeat.seat === seat,
  );
  const figure = seatableFigure(
    tokens,
    scene.id,
    useSelectionStore.getState().tokenId,
    user?.id ?? null,
    isGm,
  );
  const free = seat !== null && !taken && figure !== null;
  const sit = () => {
    void seatInVehicle({ tokenId: figure!.id, sceneVehicleId: vehicle.id, seat: seat! }).then(
      (ack) => {
        if (ack.ok) clearNotices('chase');
        else notifyRefusal('chase', chaseErrorText(ack.error));
      },
    );
    return true;
  };
  // Pieszy z bronią w ręku klikiem w wolny fotel wsiada, nie strzela (04.11.2026,
  // decyzja MG) — w auto strzela klikiem w kadłub poza wolnym fotelem.
  if (free && !figure.vehicleSeat) return sit();
  // Broń w ręku (65d1): klik w cudze auto to strzał w nie, jak w osłonę.
  const client = toClient(point);
  if (client) useAimMenuStore.getState().placeAt(client.x, client.y);
  if (shootVehicleAt(vehicle.id, point)) return true;
  if (free) return sit();
  // Menu auta tylko z prawego przycisku (`vehicleMenuAt`, decyzja MG 21.11):
  // lewy w figurę w fotelu ją zaznacza, a dwuklik otwiera kartę — jak na każdej
  // scenie. Lewy w kadłub nic nie robi, ale klik jest zużyty, żeby prowadzona
  // figura nie ruszyła marszem na pole auta.
  return true;
}

function moveErrorText(code: string | undefined): string {
  switch (code) {
    case 'MOVE_REFUSED':
      return 'Ruch odrzucony — sprawdź kartę odmowy na czacie.';
    // #29: te dwie odmowy padają także poza walką, gdzie karty nie ma, więc
    // notka mówi powód sama (to samo zdanie, co karta w walce).
    case 'MOVE_INTO_FOG':
      return 'Tam jeszcze nic nie widać — idź po odsłoniętym terenie albo poproś MG o jego odsłonięcie.';
    case 'MOVE_BLOCKED_BY_TERRAIN':
      return 'Coś stoi na drodze — tędy nie przejdziesz. Obejdź przeszkodę albo poproś MG.';
    // Etap 52: figury na drodze i marsz bez zatwierdzonej trasy.
    case 'MOVE_BLOCKED_BY_FIGURE':
      return 'Ktoś stoi na drodze — przez wroga nie przejdziesz, a na zajętym polu nie staniesz.';
    case 'MOVE_NOT_PLANNED':
      return 'Marsz się rozjechał z trasą — kliknij cel jeszcze raz.';
    // Etap 58a: postać przystanęła przy czymś, a marsz zdążył dobiec do celu.
    case 'MOVE_HALTED':
      return 'Postać przystanęła po drodze — kliknij cel jeszcze raz.';
    case 'FORBIDDEN':
      return 'Nie możesz ruszać tym tokenem.';
    case 'MOVE_LOCKED':
      return PLAYER_MOVE_STOP_NOTE;
    case 'MOVE_PACE':
      return PLAYER_MOVE_PACE_NOTE;
    // Etap 56: drużyna zobaczyła wroga — do startu walki gracze stoją.
    case 'COMBAT_PENDING':
      return COMBAT_PENDING_NOTE;
    case 'TOKEN_NOT_FOUND':
      return 'Nie znaleziono tokenu — odśwież stronę.';
    // Etap 65b: figura w fotelu jedzie z autem.
    // Marsz MG też odmawia (04.11.2026) — z auta wysadza go tylko przeciągnięcie.
    case 'IN_VEHICLE':
      return useAuthStore.getState().user?.role === ROLE_GM
        ? 'Postać siedzi w aucie i jedzie razem z nim — żeby wysiadła, przeciągnij ją na jezdnię.'
        : chaseErrorText(code);
    // 02.11.2026 (MG): podłączony netrunner stoi, dopóki się nie odłączy.
    case 'NET_JACKED_IN_MOVE':
      return netErrorText(code);
    default:
      return `Nie udało się przesunąć tokenu: ${code ?? 'nieznany błąd'}.`;
  }
}

/** Odmowa `scene:undo` — bufor jest w pamięci serwera, więc bywa po prostu pusty. */
function undoErrorText(code: string | undefined): string {
  switch (code) {
    case 'NOTHING_TO_UNDO':
      return 'Nie ma czego cofnąć na tej scenie.';
    case 'UNDO_FAILED':
      return 'Nie udało się przywrócić — obiekt nie mieści się już na tej scenie.';
    case 'SCENE_NOT_VIEWED':
      return 'Cofać można tylko na oglądanej scenie.';
    default:
      return `Nie udało się cofnąć: ${code ?? 'nieznany błąd'}.`;
  }
}

/**
 * Kasowanie zaznaczonego obiektu scenerii (etap 27k) — jedna droga na siedem
 * rodzajów naraz.
 *
 * Do 27k każdy rodzaj miał własną gramatykę i własne miejsce w kodzie; ta
 * funkcja jest tym, co je zastąpiło. **Każda ścieżka sprawdza `ack`** i mówi
 * zdaniem, gdy się nie udało — trzy gumki (`deleteWall`, `deleteLight`,
 * `removeNetAccessPoint`) tego nie robiły i chybiony klik nie tłumaczył
 * niczego, co było jednym z trzech błędów zamykanych w tym etapie.
 */
async function deleteSceneObject(ref: SceneObjectRef): Promise<boolean> {
  const numeric = Number(ref.id);
  // `switch` zamiast drabinki warunków, bo TypeScript wymusza na nim komplet:
  // ósmy rodzaj dopisany do `SCENE_OBJECT_KINDS` nie skompiluje się, dopóki nie
  // dostanie tutaj swojej drogi. To jest cały mechanizm „jedna gramatyka".
  const request = ((): Promise<{ ok: boolean; error?: string }> => {
    switch (ref.kind) {
      case 'wall':
        return deleteWall(numeric);
      case 'cover':
        return deleteCover(numeric);
      case 'zone':
        return deleteZone(numeric);
      case 'light':
        return deleteLight(numeric);
      case 'netpoint':
        return removeNetAccessPoint(numeric);
      case 'note':
        return deleteNote(String(ref.id));
      case 'drawing':
        return deleteDrawing(numeric);
    }
  })();
  const ack = await request;
  if (ack.ok) {
    notifyInfo(`Usunięto ${sceneObjectAccusative(ref.kind)} — Ctrl+Z cofa.`, { topic: 'scene' });
    return true;
  }
  notifyRefusal('scene', sceneDeleteErrorText(ref.kind, ack.error));
  return false;
}

/**
 * Zapis przesunięcia albo przeskalowania obiektu (etap 27l).
 *
 * `switch` po rodzaju, jak przy kasowaniu, i z tego samego powodu: kompilator
 * pilnuje kompletu, więc ósmy rodzaj obiektu nie skompiluje się, dopóki nie
 * dostanie tu swojej drogi. Niedopasowany kształt (prostokąt tam, gdzie
 * powinien być odcinek) jest błędem programu, nie danych — dlatego kończy się
 * cichym `return`, a nie zdaniem do gracza.
 */
async function moveSceneObject(ref: SceneObjectRef, shape: SceneObjectShape): Promise<void> {
  const numeric = Number(ref.id);
  const request = ((): Promise<{ ok: boolean; error?: string }> | null => {
    switch (ref.kind) {
      case 'wall':
        return shape.form === 'segment'
          ? updateWall(numeric, { x1: shape.x1, y1: shape.y1, x2: shape.x2, y2: shape.y2 })
          : null;
      case 'cover':
        return shape.form === 'rect'
          ? updateCover(numeric, {
              x: shape.x,
              y: shape.y,
              width: shape.width,
              height: shape.height,
            })
          : null;
      case 'zone':
        return shape.form === 'rect'
          ? updateZone(numeric, {
              x: shape.x,
              y: shape.y,
              width: shape.width,
              height: shape.height,
            })
          : null;
      case 'light':
        return shape.form === 'point' ? updateLight(numeric, { x: shape.x, y: shape.y }) : null;
      case 'netpoint':
        return shape.form === 'point'
          ? updateNetAccessPoint({ id: numeric, x: shape.x, y: shape.y })
          : null;
      case 'note':
        return shape.form === 'point'
          ? updateNote(String(ref.id), { x: shape.x, y: shape.y })
          : null;
      case 'drawing': {
        // Rysunek przesuwa się **cały**, punkt po punkcie: renderer zna tylko
        // prostokąt, w który kreska jest wpisana, więc przesunięcie liczy się
        // z różnicy jego narożnika (patrz `translateDrawingShape`).
        const drawing = useDrawingStore.getState().drawings[numeric];
        if (!drawing || shape.form !== 'rect') return null;
        const box = drawingBounds(drawing.shape);
        return updateDrawing(numeric, {
          shape: translateDrawingShape(drawing.shape, shape.x - box.x, shape.y - box.y),
        });
      }
    }
  })();
  if (!request) return;
  const ack = await request;
  if (ack.ok) clearNotices('scene');
  else notifyRefusal('scene', sceneDeleteErrorText(ref.kind, ack.error));
}

/**
 * Kasowanie obiektu i sprzątanie po nim (etap 27l): `Delete` i kosz na karcie
 * wchodzą tędy, więc jedno i drugie zostawia dokładnie ten sam stan — bez
 * obrysu nad pustym miejscem i bez karty bez obiektu.
 */
async function removeSceneObject(ref: SceneObjectRef): Promise<void> {
  const removed = await deleteSceneObject(ref);
  if (!removed) return;
  const selection = useSceneSelectionStore.getState();
  if (sameSceneObject(selection.selected, ref)) selection.select(null);
  // Karta otwarta klikiem bez narzędzia nie ma zaznaczenia, którego zdjęcie
  // zamknęłoby ją przez subskrypcję — trzeba ją zamknąć wprost.
  if (sameSceneObject(useSceneCardStore.getState().open, ref)) useSceneCardStore.getState().close();
}

/** Odmowa serwera przy kasowaniu — po rodzaju, bo każdy ma własny słownik. */
function sceneDeleteErrorText(kind: SceneObjectRef['kind'], code: string | undefined): string {
  switch (kind) {
    case 'wall':
      return wallErrorText(code);
    case 'cover':
      return coverErrorText(code);
    case 'light':
      return lightErrorText(code);
    case 'drawing':
      return drawingErrorText(code);
    case 'zone':
    case 'netpoint':
      return netErrorText(code);
    case 'note':
      return code === 'NOTE_NOT_FOUND'
        ? 'Ta notatka już nie istnieje — odśwież stronę.'
        : `Nie udało się usunąć notatki: ${code ?? 'nieznany błąd'}.`;
  }
}

/**
 * Czy gracz może ciągnąć to auto (65c, od etapu 72 tylko poza walką) — to samo
 * pytanie, które zada serwer, żeby kursor nie obiecywał jazdy, której nie
 * będzie: figura gracza za kierownicą, auto w kadrze, silnik i kontrola. W walce
 * auto prowadzi się gazem, hamulcem i pasem (`vehicle:drive`), nie myszą.
 */
function driverDragLimit(
  vehicle: SceneVehicleView,
  tokens: Record<string, TokenView>,
  combat: CombatView | null,
  userId: string | null,
  scene: SceneView | null,
): number | null | false {
  const driver = Object.values(tokens).find(
    (token) => token.vehicleSeat?.sceneVehicleId === vehicle.id && token.vehicleSeat?.seat === 0,
  );
  if (!driver || !userId || driver.ownerId !== userId || !scene) return false;
  if (vehicle.status !== 'racing' || !vehicle.started || vehicle.control !== 'driver') return false;
  return combat ? false : null;
}

/**
 * What is left of the acting participant's movement, as the reach circle needs
 * it. Only drawn for a token this user may actually drag: the GM sees it for
 * whoever is acting, a player only for their own.
 */
function moveAllowanceOf(
  combat: CombatView | null,
  userId: string | null,
  isGm: boolean,
  selectedTokenId: string | null = null,
): MoveAllowance | null {
  // Etap 70c: zaznaczony przejęty dron jedzie z metrów aktywacji urządzenia,
  // a nie z budżetu tury aktywnego uczestnika (to tura netrunnera).
  const operated = isGm ? null : operatedFigureOf(selectedTokenId);
  if (operated && combat && combat.round >= 1) {
    const metresLeft = operatedMoveMetresLeft(operated);
    if (metresLeft === null || operatedWalkRefusal(operated, combat)) return null;
    return { tokenId: operated.figure.tokenId, metresLeft, costFactor: 1, enforced: true };
  }
  const active = activeCombatantOf(combat);
  const distance = active?.turn?.distance;
  // Uczestnik bez figury (Czarny LOD z 26c) nie chodzi po mapie.
  if (!active || !distance || !active.tokenId) return null;
  if (!isGm && active.ownerId !== userId) return null;
  return {
    tokenId: active.tokenId,
    metresLeft: Math.max(0, distance.max - distance.used),
    costFactor: distance.hard ? 2 : 1,
    // The GM is never refused a move — going past the budget is logged as
    // „poza budżetem" and happens (stage 14b) — so their route is drawn against
    // the budget but never cut by it. Since 19.10.2026 the server asks before
    // an NPC's drop goes past it (`combat:overspend-ask`).
    enforced: !isGm,
    // The second reach band: how much further this turn goes if the trade the
    // system offers is taken (CP RED: the Action spent on „Bieg"). The name
    // comes with the number, because the core has no business knowing it.
    ...(distance.extra && distance.extra.max > 0
      ? {
          extraMetres: distance.extra.max,
          extraLabel: distance.extra.label,
          ...(distance.extra.hint ? { extraHint: distance.extra.hint } : {}),
        }
      : {}),
  };
}

/**
 * Why the steered token may not walk at all right now (stage 16e), as a
 * sentence, or null when it may.
 *
 * The client asks the same two questions the server asks in this order, and
 * asking them here is not a second rulebook: it is the difference between a
 * cursor that says „no" before the click and a figure that walks two metres and
 * snaps back with a card. The server still decides.
 */
function walkRefusalFor(
  tokenId: string | null,
  combat: CombatView | null,
  token: TokenView | undefined,
  isGm: boolean,
  scene: SceneView | null,
): string | null {
  if (!tokenId || isGm) return null;
  // „Ruch graczy: Stop" (etap 45; mapa zamknięta od 12.09) wyprzedza wszystko
  // inne: dopóki MG nie puści drużyny, ani Tura, ani stan figury nie mają nic
  // do rzeczy.
  if (scene?.playerMove === 'stop') return PLAYER_MOVE_STOP_NOTE;
  // Przejęte urządzenie (etap 70b): wieżyczka i kamera stoją, dron jedzie
  // w turze netrunnera z metrów aktywacji (70c) — nie z budżetu własnej tury.
  const operated = operatedFigureOf(tokenId);
  if (operated) return operatedWalkRefusal(operated, combat);
  const blocked = token ? cpredMovementBlock(token.statuses) : null;
  if (blocked) return blocked;
  // Pusta pula Eksploracji marszu już nie zatrzymuje (24.10) — płaci z niej
  // tylko Skok, który pyta o nią sam.
  // „Not your turn" is asked in exactly one place (stage 16f): the action bar
  // greys itself out with the same sentence, and two answers to „may this
  // figure act" would eventually disagree.
  return hudTurnRefusal(combat, tokenId, isGm);
}

const WALK_LEARNED_KEY = 'vtt.walkPreviewLearned';

/** Czy ta przeglądarka widziała już marsz — wygoda jednego widza, nie stan gry. */
function readWalkLearned(): boolean {
  try {
    return localStorage.getItem(WALK_LEARNED_KEY) === '1';
  } catch {
    return false;
  }
}

function rememberWalkLearned(): void {
  try {
    localStorage.setItem(WALK_LEARNED_KEY, '1');
  } catch {
    // Prywatne okno albo zablokowana pamięć — legenda wróci przy następnym wejściu.
  }
}

const NO_COMBAT_TOKENS: ReadonlySet<string> = new Set();

/** Figury w kolejce inicjatywy, które dostają znaczek „⚔” — wyłącznie u MG (etap 50a). */
/**
 * Figury w fotelach nad środkiem swojego auta (zaległość z 04.11) — ich podpis
 * staje nad figurą, żeby nie wchodził na fotel obok albo rząd za nią.
 */
function seatCaptionsAbove(tokens: readonly TokenView[], gridSizePx: number): ReadonlySet<string> {
  const vehicles = useChaseStore.getState().vehicles;
  if (vehicles.length === 0) return EMPTY_IDS;
  const centreOf = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle.y]));
  const above = new Set<string>();
  for (const token of tokens) {
    if (!token.vehicleSeat) continue;
    const carY = centreOf.get(token.vehicleSeat.sceneVehicleId);
    if (carY === undefined) continue;
    const half = (Math.max(1, token.size) * gridSizePx) / 2;
    if (token.y + half < carY - 1) above.add(token.id);
  }
  return above;
}

const EMPTY_IDS: ReadonlySet<string> = new Set();

function combatTokenIdsFor(combat: CombatView | null, isGm: boolean): ReadonlySet<string> {
  if (!isGm || !combat) return NO_COMBAT_TOKENS;
  return new Set(combat.combatants.flatMap((c) => (c.tokenId ? [c.tokenId] : [])));
}

/** Runda i czyja tura — zmiana któregokolwiek to nowa tura przy stole. */
function turnKeyOf(combat: CombatView | null): string {
  return combat ? `${combat.round}:${combat.activeCombatantId ?? ''}` : '';
}

/**
 * Zmiana tury u MG (etap 50b): w turze NPC-a MG dostaje jego figurę —
 * zaznaczenie, pasek akcji i kadr kamery (zawsze środek, decyzja MG z 10.10);
 * w turze gracza nie prowadzi nic, a pasek pokazuje figurę gracza
 * w podglądzie. Regułę rozstrzyga `gmTurnSteer`.
 */
function steerTurnForGm(combat: CombatView | null, renderer: MapRenderer): void {
  const steer = gmTurnSteer(combat, useTokenStore.getState().tokens);
  if (!steer) return;
  if (steer.kind === 'steer') {
    renderer.setSelection(steer.tokenId);
    renderer.frameToken(steer.tokenId);
    return;
  }
  const selection = useSelectionStore.getState();
  selection.clearGroup();
  renderer.setSelection(null);
  if (steer.tokenId) selection.focus(steer.tokenId);
}

/**
 * Whether sighting `spotted` should stop `marcher`'s march (MG 25.11.2026):
 * only the other side — a Hostile figure for a Friendly marcher and the other
 * way round. Neutral figures never stop anybody. GM only: a player's march is
 * stopped by the server (`foe-sighting.ts` → `token:halt`).
 */
function opposedSides(
  marcher: Pick<TokenView, 'disposition' | 'ownerId'>,
  spotted: Pick<TokenView, 'disposition' | 'ownerId'>,
): boolean {
  const a = dispositionOf(marcher);
  const b = dispositionOf(spotted);
  return (a === 'friendly' && b === 'hostile') || (a === 'hostile' && b === 'friendly');
}

/**
 * Which other tokens the marching figure can see from a given spot — the GM's
 * half of „ktoś nowy w polu widzenia".
 *
 * A player never needs this: a token they could not see is not in their store
 * at all, so „somebody appeared" is literally a new key. The GM holds every
 * token from the start, so for them the question has to be asked of the
 * geometry — with the same raycast the server runs, off the walls they already
 * have for the light layer.
 */
function tokensSeenFrom(
  marcher: TokenView,
  origin: ScenePoint,
  tokens: readonly TokenView[],
  scene: Parameters<typeof tokenCentre>[1] & Parameters<typeof metresToPixels>[1],
  segments: ReturnType<typeof blockingSegments>,
): Set<string> {
  const radiusPx =
    marcher.visionRange === null || marcher.visionRange === undefined
      ? null
      : metresToPixels(marcher.visionRange, scene);
  const figurePolygon = computeVisionPolygon(
    origin,
    [...segments, ...figureBarriers(useWallStore.getState().walls)],
    radiusPx,
  );
  const seen = new Set<string>();
  for (const token of tokens) {
    if (token.id === marcher.id) continue;
    if (isPointInPolygon(tokenCentre(token, scene), figurePolygon)) seen.add(token.id);
  }
  return seen;
}

/**
 * Stawia żeton z ręki MG na punkcie świata — wspólne dla kliknięcia w mapę
 * i dla przeciągnięcia z panelu (26.09).
 */
function createPlacedToken(pending: TokenPlacement, worldX: number, worldY: number): boolean {
  const current = useSceneStore.getState().effectiveScene;
  if (!current) return false;
  const extent = current.grid.sizePx;
  // Etap 46b2: skrzynia z paska mapy to karta z figurą — stawia ją serwer
  // jednym zdarzeniem, a MG od razu dostaje kartę, żeby ustawić zamek.
  if (pending.container) {
    void createContainer({
      sceneId: current.id,
      preset: pending.container,
      name: pending.name,
      x: worldX - extent / 2,
      y: worldY - extent / 2,
    }).then((ack) => {
      if (noteAck('exchange', ack, inventoryErrorText) && ack.data) {
        useCharacterStore.getState().openSheet(ack.data.characterId);
      }
    });
    useMapToolStore.getState().setTokenPlacement(null);
    return true;
  }
  void createToken({
    sceneId: current.id,
    name: pending.name,
    imageUrl: pending.imageUrl,
    ...(pending.glyph ? { glyph: pending.glyph } : {}),
    // Center the new token on the clicked point; the server snaps it.
    x: worldX - extent / 2,
    y: worldY - extent / 2,
    // Żeton postaci (28.08): wiązanie z kartą i właściciel przepisany z niej,
    // dokładnie tak, jak stawia figurę kreator (`createCharacterToken`).
    // Bez `characterId` powstaje pusty żeton z biblioteki — i to jest różnica
    // między „dorobiłem żeton Kolca" a „postawiłem krążek o tej samej nazwie".
    ...(pending.characterId
      ? { characterId: pending.characterId, ownerId: pending.ownerId ?? null }
      : {}),
  }).then((ack) => {
    noteAck('token', ack, tokenErrorText);
  });
  useMapToolStore.getState().setTokenPlacement(null);
  return true;
}

/**
 * „Ruch graczy: Stop” (etap 45) jako komunikat, który znika sam (MG, 18.10):
 * do 18.10 przypięty pasek stał nad mapą przez cały postój i nie dało się go
 * zamknąć. Pada przy włączeniu Stopu i przy każdej próbie ruchu w czasie postoju.
 */
function notePlayerStop(): void {
  notifyRefusal('player-move', PLAYER_MOVE_STOP_NOTE, {
    tone: 'warn',
    title: 'Ruch graczy: Stop',
    fades: true,
  });
}

/** Zdanie o ruchu w kanale (etap 55). */
function noteMove(text: string, tone?: 'warn', fades?: boolean): void {
  if (text === PLAYER_MOVE_STOP_NOTE) {
    notePlayerStop();
    return;
  }
  if (text === COMBAT_PENDING_NOTE) {
    noteCombatPending();
    return;
  }
  notifyRefusal('move', text, { ...(tone ? { tone } : {}), ...(fades ? { fades } : {}) });
}

/**
 * Stany nad mapą jako przypięte wiersze kanału komunikatów (etap 55; do 55
 * osobne `.map-placement-hint`). Stawianie i celowanie zasłaniają resztę —
 * gracz robi wtedy jedno i tylko o tym czyta.
 */
function mapPinnedNotices(state: {
  placement: string | null;
  targeting: Pick<AttackTargeting, 'characterName' | 'weaponName' | 'mode'> | null;
  animalOrder: { name: string } | null;
  walkLegendFor: string | null;
}): PinnedNotice[] {
  const { placement, targeting, animalOrder, walkLegendFor } = state;
  if (placement) {
    return [
      {
        key: 'placement',
        tone: 'info',
        title: 'Stawianie figury',
        text: `Kliknij na mapie, aby postawić „${placement}” (Esc anuluje).`,
      },
    ];
  }
  if (animalOrder) {
    return [
      {
        key: 'animal-order',
        tone: 'danger',
        title: `${animalOrder.name}: bierz go!`,
        text: 'Kliknij na mapie figurę, na którą rusza pies (Esc anuluje).',
      },
    ];
  }
  if (targeting) {
    const mode = CPRED_ATTACK_MODE_SHORT[targeting.mode];
    return [
      {
        key: 'targeting',
        tone: 'danger',
        title: `${targeting.characterName} celuje`,
        text: `„${targeting.weaponName}”${mode ? ` — ${mode}` : ''} — kliknij cel na mapie (Esc anuluje).`,
      },
    ];
  }
  const pinned: PinnedNotice[] = [];
  // Legenda śladów stóp (#69, T8b): nowy gracz wziął podgląd własnej trasy
  // za ruch cudzej figury. Same ślady zostają bez podpisu (MG, 23.08), a ta
  // linijka znika po pierwszym marszu i nie wraca w tej przeglądarce.
  if (walkLegendFor) {
    pinned.push({
      key: 'walk-legend',
      tone: 'info',
      title: 'Ślady stóp',
      text: `To trasa „${walkLegendFor}” w tej turze — klik w zielone rusza, w bursztyn (Bieg) i dalej trzeba kliknąć drugi raz w to samo miejsce (Esc odwołuje cel).`,
    });
  }
  return pinned;
}

/**
 * Klik celownika w figurę — albo wybór z menu „W kogo strzelasz?” (03.11).
 *
 * Two doors into one attack (stage 16f). A crosshair armed from a sheet or
 * from the „Walka" tab already named its weapon, so it wins; otherwise the
 * shot is fired with whatever the action bar has in hand.
 */
function fireAtToken(tokenId: string, clientX: number, clientY: number): void {
  // Adres dla okna Celowania (31.08): ładowanie kubka nie wie nic o ekranie,
  // więc pozycję kliknięcia zostawia ten, kto ją zna.
  // Etap 83d: „Bierz go” z belki psa czeka na tę figurę — to rozkaz, nie strzał.
  const order = useAnimalTurnStore.getState().picking;
  if (order) {
    useAnimalTurnStore.getState().stopPicking();
    void giveAnimalCommand(order.characterId, 'attack', tokenId);
    return;
  }
  useAimMenuStore.getState().placeAt(clientX, clientY);
  if (useAttackStore.getState().targeting) {
    loadAttackAtToken(tokenId);
    return;
  }
  attackWithActiveWeapon(tokenId);
}

export function MapArea() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<MapRenderer | null>(null);
  const [ready, setReady] = useState(false);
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
  /**
   * Mapa powitalna gracza w trzech stanach: `undefined` — sonda jeszcze
   * w drodze, `null` — pliku nie ma, scena — jest co postawić. Trzy, a nie dwa,
   * bo inaczej przez czas wczytywania obrazu mrugałby komunikat „Brak aktywnej
   * sceny", czyli dokładnie to, co ta mapa ma z ekranu zdjąć.
   */
  const [welcome, setWelcome] = useState<SceneView | null | undefined>(undefined);
  const scene = useSceneStore((s) => s.effectiveScene);
  const placement = useMapToolStore((s) => s.tokenPlacement);
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  // #6 (26.09): scena należy do kampanii, więc MG bez kampanii dostaje radę
  // o kampanii — „Sceny" są wtedy pustą zakładką bez przycisku „Nowa".
  const noCampaign = useChatStore((s) => s.synced && s.campaign === null);
  const tool = useMapToolStore((s) => s.tool);
  const fogMode = useMapToolStore((s) => s.fogMode);
  const fogShape = useMapToolStore((s) => s.fogShape);
  const fogRadius = useMapToolStore((s) => s.fogRadius);
  const drawTool = useMapToolStore((s) => s.drawTool);
  const drawColor = useMapToolStore((s) => s.drawColor);
  const drawWidth = useMapToolStore((s) => s.drawWidth);
  const drawFilled = useMapToolStore((s) => s.drawFilled);
  const drawFontSize = useMapToolStore((s) => s.drawFontSize);
  const drawGmOnly = useMapToolStore((s) => s.drawGmOnly);
  const wallKind = useMapToolStore((s) => s.wallKind);
  const wallSnapGrid = useMapToolStore((s) => s.wallSnapGrid);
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

  const placeToken = useCallback((worldX: number, worldY: number): boolean => {
    const pending = useMapToolStore.getState().tokenPlacement;
    if (!pending) return false;
    return createPlacedToken(pending, worldX, worldY);
  }, []);

  /**
   * Żeton przeciągnięty z panelu (26.09): nad mapą obrys pola lądowania,
   * po upuszczeniu ten sam `token:create` co z kliknięcia. Tylko MG — panele,
   * z których da się żeton wyciągnąć, i tak widzi tylko on.
   */
  const onTokenDragOver = useCallback(
    (event: ReactDragEvent<HTMLElement>) => {
      // Etap 65b: auto z okna „Pojazdy” — na scenę pościgu, bez obrysu kratki.
      if (isGm && isVehicleDrag(event) && useSceneStore.getState().scene?.kind === 'chase') {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        return;
      }
      if (!isGm || !isTokenDrag(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      const renderer = rendererRef.current;
      renderer?.showDropGhost(renderer.clientToWorld(event.clientX, event.clientY));
    },
    [isGm],
  );

  const onTokenDragLeave = useCallback((event: ReactDragEvent<HTMLElement>) => {
    // `dragleave` przychodzi także przy przejściu nad dziecko sekcji (podpowiedź,
    // spinner) — obrys gaśnie dopiero, gdy kursor naprawdę opuścił mapę.
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    rendererRef.current?.showDropGhost(null);
  }, []);

  const onTokenDrop = useCallback(
    (event: ReactDragEvent<HTMLElement>) => {
      if (isGm && isVehicleDrag(event)) {
        event.preventDefault();
        const scene = useSceneStore.getState().scene;
        const vehicleId = readVehicleDrag(event);
        const world = rendererRef.current?.clientToWorld(event.clientX, event.clientY);
        if (!scene || scene.kind !== 'chase' || !vehicleId || !world) return;
        void placeChaseVehicle({ sceneId: scene.id, vehicleId, x: world.x, y: world.y }).then(
          (ack) => {
            if (!ack.ok) notifyRefusal('chase', chaseErrorText(ack.error));
          },
        );
        return;
      }
      if (!isGm || !isTokenDrag(event)) return;
      event.preventDefault();
      const renderer = rendererRef.current;
      renderer?.showDropGhost(null);
      const pending = readTokenDrag(event);
      const world = renderer?.clientToWorld(event.clientX, event.clientY);
      if (!pending || !world) return;
      // Odkłada też żeton wzięty wcześniej kliknięciem — po upuszczeniu ręka
      // ma być pusta, a nie czekać na drugi klik w mapę.
      createPlacedToken(pending, world.x, world.y);
    },
    [isGm],
  );

  /**
   * What a bare click on the map means, in the order the answers outrank each
   * other: putting a token down, shooting the car under the pointer, and —
   * handled by the renderer once this returns false — walking.
   *
   * Cover sits in the middle for a reason (stage 16c). A car is scenery to
   * anybody with empty hands, so it must not swallow the click that would have
   * started a walk; with a weapon in hand it is a target, and „ostrzelaj
   * samochód" has to be reachable without a menu.
   */
  const handleMapClick = useCallback(
    (worldX: number, worldY: number): boolean => {
      if (placeToken(worldX, worldY)) return true;
      // „Bierz go!” czeka na figurę (`fireAtToken`): klik obok niej — w mebel,
      // w podłogę — nie gryzie kanapy i nie rusza psa marszem (12.12.2026).
      if (useAnimalTurnStore.getState().picking) return true;
      if (
        obstacleClickAt(
          worldX,
          worldY,
          (point) => rendererRef.current?.worldToClient(point) ?? null,
          (x, y) => rendererRef.current?.obstacleAt(x, y) ?? null,
        )
      ) {
        return true;
      }
      // Auto na scenie pościgu (65b): klik w wolny fotel sadza w nim figurę,
      // w resztę auta nic nie robi (menu auta — prawy przycisk, 21.11). Przed
      // granatem i skokiem nie — to one rozbrajają się klikiem obok, a auto jest
      // dużym celem.
      if (
        vehicleClickAt(worldX, worldY, (point) => rendererRef.current?.worldToClient(point) ?? null)
      ) {
        return true;
      }
      // Skok w ręku (19.10.2026) bierze klik przed granatem: to on był ostatnim
      // wyborem z paska, a klik obok pól go odkłada, zamiast rzucać.
      if (jumpAtPoint(worldX, worldY)) return true;
      // A grenade in hand outranks the car: the charge is aimed at the square,
      // and that square may well be the one the car is standing on (stage 16d).
      if (throwAtPoint(worldX, worldY)) return true;
      return shootCoverAt(worldX, worldY);
    },
    [placeToken],
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const renderer = new MapRenderer();
    renderer.onBackgroundLoad = setBackgroundLoad;
    renderer.onMapClick = handleMapClick;
    // Kreator pościgu (03.11): puszczona krawędź pasa trafia do szkicu sceny,
    // jak każde pole Edycji — „Zapisz” (albo krok kreatora) ją utrwala.
    renderer.onRoadBandChange = (road) => {
      useSceneStore.getState().patchDraft({ chase: { road } });
    };
    renderer.onVehicleMove = (sceneVehicleId, x, y) => {
      const send = (ram: boolean) =>
        void moveChaseVehicle(sceneVehicleId, x, y, ram).then((ack) => {
          if (ack.ok) return;
          notifyRefusal('chase', chaseErrorText(ack.error));
          // Odmowa (65c: budżet, kontrola): auto wraca tam, gdzie trzyma je serwer.
          useChaseStore.setState((state) => ({ vehicles: [...state.vehicles] }));
        });
      // Etap 65d2: w walce droga przez auto albo pieszego to pytanie o taranowanie.
      const vehicle = useChaseStore.getState().vehicles.find((row) => row.id === sceneVehicleId);
      const obstacle = vehicle ? chaseObstacleAhead(vehicle, { x, y }) : null;
      if (!obstacle) {
        send(false);
        return;
      }
      // Do odpowiedzi auto stoi tam, gdzie trzyma je serwer.
      useChaseStore.setState((state) => ({ vehicles: [...state.vehicles] }));
      // Jeden taran na turę (06.11.2026): po taranie zostaje tylko postój przed przeszkodą.
      if (vehicle && chaseRamUsedThisTurn(vehicle)) {
        notifyChoice(
          'chase',
          `Na drodze: ${obstacle.name}. Taranowanie było już w tej turze — jeden taran na turę.`,
          [{ label: 'Zatrzymaj się przed', run: () => send(false) }],
          { title: 'Zderzenie' },
        );
        return;
      }
      notifyChoice(
        'chase',
        `Na drodze: ${obstacle.name}. ${obstacle.text}`,
        [
          { label: 'Taranuj', run: () => send(true) },
          { label: 'Zatrzymaj się przed', run: () => send(false) },
        ],
        { title: 'Zderzenie' },
      );
    };
    renderer.vehicleDragRule = (vehicle) =>
      driverDragLimit(
        vehicle,
        useTokenStore.getState().tokens,
        useCombatStore.getState().combat,
        useAuthStore.getState().user?.id ?? null,
        useSceneStore.getState().scene,
      );
    renderer.onTokenMove = (tokenId, x, y, final, path, extra, dragged) => {
      const ack = sendTokenMove(tokenId, x, y, final, path, extra, dragged);
      void ack?.then((result) => {
        // „Podejdź sam” (20.12.2026): drzwi, handlarz, lekarz… dopiero po
        // lądowaniu, które serwer już ma — on mierzy zasięg od swojej pozycji.
        const landingAction = renderer.takeLandingAction(tokenId);
        if (result.ok) {
          const landed = result.data;
          if (landed) useTokenStore.getState().applyMove(tokenId, landed.x, landed.y);
          landingAction?.();
          return;
        }
        // Refused (stage 14c): the token goes back where the server still has
        // it, and the reason is said out loud — a figure sliding home on its
        // own would read as a bug rather than as a rule.
        // A refusal is also one of the four things that stop a march (16e):
        // walking on after the rules said no would be walking on a lie.
        renderer.interruptWalk(null);
        // „Where the server still has it" has to be read *after* the refusal,
        // not before the emit: intermediate drag frames are broadcast back to
        // the mover as well, so a position captured on the drop is the last
        // frame of the hand in motion, not the square the figure stands on.
        // Snapping to it left the sprite metres away from the store on every
        // refused drag longer than one throttle tick (found in the 14c
        // walkthrough); the refusal broadcast that precedes the ack has
        // already put the true position in the store.
        const settled = useTokenStore.getState().tokens[tokenId];
        if (settled) renderer.snapTokenBack(tokenId, settled.x, settled.y);
        // MG poza budżetem: pytanie stoi już nad mapą (`overspend`), a „Wykonaj”
        // powtórzy ten ruch na serwerze.
        if (result.error === GM_OVER_BUDGET) return;
        noteMove(moveErrorText(result.error));
      });
    };
    // Steering and „what the left rail is describing" are two pointers, and the
    // reason is what tells them apart: a right click drops both, a scene swap
    // sends the rail back to what it remembered on the new map, and everything
    // else leaves the rail where it was — that is the whole of „remember the
    // last figure I clicked".
    // Figura, której ten gracz nie prowadzi: pasek ją opisuje, nikt jej nie bierze.
    renderer.onTokenPreview = (tokenId) => useSelectionStore.getState().focus(tokenId);
    renderer.onSelectionChange = (tokenId, reason) => {
      const selection = useSelectionStore.getState();
      if (reason === 'dismiss') selection.dismiss();
      else if (reason === 'scene') selection.resetFocus();
      else selection.select(tokenId);
    };
    // The rail's buttons take control of the figure they belong to; the ring
    // and the walk preview live in the renderer, so the request goes there.
    setSteerHandler((tokenId, frame) => {
      renderer.setSelection(tokenId);
      if (frame) renderer.frameToken(tokenId);
    });
    // Strzał w trwały cel (etap 50c) pyta mapę, gdzie cel stoi.
    setTokenLocator((tokenId) => {
      const world = renderer.tokenCentre(tokenId);
      return world ? { world, client: renderer.worldToClient(world) } : null;
    });
    // Turning a figure by hand (stage 27j). Reported on release, not on every
    // degree: the nose already followed the knob locally, and the server's job
    // is to remember the angle, not to animate it.
    renderer.onTokenFacing = (tokenId, facing) => {
      void setTokenFacing(tokenId, facing).then((result) => {
        // The accepted angle comes back as a `token:upsert` to everyone, this
        // client included — there is nothing to apply here on success.
        if (result.ok) return;
        // Refused: the nose goes back to what the store still holds. The local
        // angle outranks the store's by design (see `TokenNode`), so a
        // rejection has to be said out loud rather than waited out.
        const settled = useTokenStore.getState().tokens[tokenId];
        renderer.showTokenFacing(tokenId, settled?.facing ?? null);
        notifyRefusal('move', 'Nie udało się obrócić figury.');
      });
    };
    // Etap 55: zdania marszu to temat `move` w kanale — nowe podmienia stare,
    // `null` (figura ruszyła, cel odwołany) zamyka.
    renderer.onWalkNote = (text, tone, fades) => {
      if (text === null) clearNotices('move');
      else noteMove(text, tone, fades);
    };
    // Klik w klamkę z daleka (20.12.2026): zaznaczony pies do niej nie idzie.
    renderer.isAnimalToken = (token) => isCreatureCard(token.characterId);
    // Etap 52: przez wroga nie przejdziesz, przez kompana i leżącego bez
    // przytomności tak — ta sama reguła co `refuseWalkThroughFigures`.
    renderer.figureBlocksPassage = (token) =>
      token.ownerId === null &&
      token.partyVision !== true &&
      cpredActionBlock(token.statuses) === null;
    // Etap 52: trasa gracza idzie do serwera przed pierwszym krokiem.
    renderer.onWalkApprove = async (tokenId, route, extra) => {
      const result = await requestTokenWalk(tokenId, route, extra);
      return result.ok ? null : moveErrorText(result.error);
    };
    // Okienko strefy (etap 70d, 66e pkt 3): klik albo marsz gracza w zauważoną
    // strefę pyta przy kursorze. Tylko własna figura gracza — MG przestawia
    // planszę, a przejęty dron stref nie odpala (70c).
    renderer.onWalkZoneAsk = ({ tokenId, goal, route, screen }) => {
      if (useAuthStore.getState().user?.role === ROLE_GM) return false;
      const token = useTokenStore.getState().tokens[tokenId];
      const current = useSceneStore.getState().effectiveScene;
      const me = useAuthStore.getState().user?.id ?? null;
      if (!token || !current || !me || token.ownerId !== me) return false;
      if (operatedFigureOf(tokenId)) return false;
      const hit = zonesOnWalk({
        zones: useZoneStore.getState().zones,
        scene: current,
        token,
        goal,
        route,
      });
      if (hit.length === 0) return false;
      const at = screen ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      useZoneAskStore.getState().open({
        zoneIds: hit.map((zone) => zone.id),
        tokenId,
        goal,
        x: at.x,
        y: at.y,
      });
      return true;
    };
    renderer.onWalkStateChange = (tokenId, previewed) => {
      setMarchingTokenId(tokenId);
      // Pierwszy marsz z narysowanej trasy to dowód, że ślady stóp są już
      // zrozumiane (#69). Od etapu 54 trasa jest tylko w turze figury, więc
      // marsz poza walką legendy nie uczy.
      if (tokenId && previewed) {
        rememberWalkLearned();
        setWalkLearned(true);
      }
    };
    renderer.onWalkPreview = setWalkPreviewFor;
    // Etap 41: menu figury otwiera się **także graczowi**, w wersji okrojonej do
    // jednej pozycji — oględzin. Do 41 był to wyłącznie panel MG, więc gracz nie
    // miał żadnego wejścia w cudzą figurę poza celownikiem; co w menu widzi kto,
    // rozstrzyga `TokenContextMenu`, nie ten warunek.
    renderer.onMapContextMenu = vehicleMenuAt;
    renderer.onTokenMenu = (tokenId, clientX, clientY) => {
      setMenu({ tokenId, x: clientX, y: clientY });
    };
    renderer.onTokenActivate = (tokenId) => openSheetOfToken(tokenId);
    renderer.onTokenTarget = fireAtToken;
    // Kilka celów na jednym polu (03.11, zlecenie MG): pytanie przy kursorze,
    // wybór wraca przez `fireAtToken` jak klik w pojedynczą figurę.
    renderer.onTokenTargetChoice = (tokenIds, clientX, clientY) => {
      useTargetPickStore.getState().open({ tokenIds, x: clientX, y: clientY });
    };
    // Grot celowania widzi cały stół (03.10) — dławi go `reportTokenAim`.
    renderer.onAimFacing = reportTokenAim;
    renderer.onFogPreview = (shape) => {
      // The preview is local only: the server hears about the stroke once,
      // when the GM lets go, rather than at pointer speed.
      useFogStore.getState().setPending(shape ? { ...shape, id: -1 } : null);
    };
    renderer.onFogPaint = (shape) => {
      const current = useSceneStore.getState().effectiveScene;
      if (!current) return;
      void paintFog(current.id, shape).then((ack) => {
        // A rejected stroke (limit reached, lost GM role) must not linger as
        // a preview that suggests it worked.
        if (!ack.ok) useFogStore.getState().setPending(null);
      });
    };
    renderer.onNotePlace = (x, y) => useSceneCardStore.getState().startNoteDraft({ x, y });
    // Miejsce startu drużyny (11.09) jedzie zwykłą łatką sceny — to jedno pole
    // sceny, a nie obiekt na niej, więc nie potrzebuje własnego zdarzenia.
    renderer.onSpawnPlace = (x, y) => {
      const current = useSceneStore.getState().effectiveScene;
      if (!current) return;
      void updateScene(current.id, { spawn: { x, y } }).then((ack) => {
        noteAck('scene', ack, sceneErrorText);
      });
    };
    renderer.onNoteActivate = (noteId) =>
      useSceneCardStore.getState().openCard({ kind: 'note', id: noteId });
    renderer.onDrawingCreate = (shape) => {
      const current = useSceneStore.getState().effectiveScene;
      // Podgląd kreski żyje do odpowiedzi serwera — a gdy sceny nie ma, żadna
      // odpowiedź nie przyjdzie i szkic zostałby na ekranie na zawsze. Skrótem
      // `R` narzędzie da się uzbroić mimo wyłączonego guzika w pasku.
      if (!current) {
        renderer.clearDrawingPreview();
        return;
      }
      const tools = useMapToolStore.getState();
      const gmOnly = useAuthStore.getState().user?.role === ROLE_GM && tools.drawGmOnly;
      void createDrawing(current.id, shape, currentDrawingStyle(tools), gmOnly).then((ack) => {
        // The preview lives on until the server answers — either the real
        // drawing has arrived by broadcast, or the attempt failed and the
        // sketch must not linger as if it had worked.
        renderer.clearDrawingPreview();
        noteAck('scene', ack, drawingErrorText);
      });
    };
    renderer.onDrawingTextPlace = (x, y) => useDrawingStore.getState().setTextDraft({ x, y });
    renderer.onWallChain = (points) => {
      const current = useSceneStore.getState().effectiveScene;
      if (!current) return;
      const tools = useMapToolStore.getState();
      void createWalls(
        current.id,
        points,
        tools.wallKind,
        currentPlayerToggle(tools),
        currentWallArmor(tools),
        tools.wallHidesFigures,
        tools.wallConcealPenalty,
      ).then((ack) => {
        noteAck('scene', ack, wallErrorText);
      });
    };
    renderer.onOpeningToggle = (wallId) => toggleOpeningAt(wallId);
    function toggleOpeningAt(wallId: number): void {
      const state = useWallStore.getState();
      const kind = [...state.walls, ...state.openings].find((wall) => wall.id === wallId)?.kind;
      void toggleOpening(wallId).then((ack) => {
        // Zaryglowane przy klamce (58c): zamiast samej odmowy — wytrych. MG tej
        // odmowy nie dostaje nigdy.
        if (!ack.ok && ack.error === 'OPENING_LOCKED') {
          offerLockPick(wallId, kind);
          return;
        }
        noteAck('scene', ack, (code) => openingErrorText(code, kind));
      });
    }
    // Cover (stage 16c). The rectangle is the whole gesture; the body points
    // and the visibility are what the palette is set to (21.10.2026).
    renderer.onCoverRect = (rect) => {
      const current = useSceneStore.getState().effectiveScene;
      if (!current) return;
      const tools = useMapToolStore.getState();
      void createCover(current.id, tools.coverHp, tools.coverHidden, rect).then((ack) => {
        noteAck('scene', ack, coverErrorText);
      });
    };
    // Strefa broniona (26f) — jak osłona: klient wysyła sam prostokąt i wpis,
    // a PW, Wartość bojową i efekt czyta serwer z kompendium.
    renderer.onZoneRect = (rect) => {
      const current = useSceneStore.getState().effectiveScene;
      if (!current) return;
      const tools = useMapToolStore.getState();
      // Obszar straży figury urządzenia (etap 70d) — jeden prostokąt z menu
      // figury, potem narzędzie wraca do ręki.
      const guard = tools.zoneGuard;
      if (guard) {
        tools.setTool('pointer');
        void createZone(current.id, guard.entryId, rect, {
          tokenId: guard.tokenId,
          hidden: true,
          ...(guard.spotDv !== null ? { spotDv: guard.spotDv } : {}),
        }).then((ack) => {
          noteAck('scene', ack, netErrorText);
        });
        return;
      }
      if (!tools.zoneEntryId) {
        notifyRefusal('scene', 'Wybierz system obronny w pasku narzędzi.', { tone: 'warn' });
        return;
      }
      void createZone(current.id, tools.zoneEntryId, rect, {
        hidden: tools.zoneHidden,
        ...(tools.zoneSpotDv !== null ? { spotDv: tools.zoneSpotDv } : {}),
        ...(tools.zoneDisarmDv !== null ? { disarmDv: tools.zoneDisarmDv } : {}),
      }).then((ack) => {
        noteAck('scene', ack, netErrorText);
      });
    };
    renderer.onLightPlace = (x, y) => {
      const current = useSceneStore.getState().effectiveScene;
      if (!current) return;
      const tools = useMapToolStore.getState();
      const spec = {
        brightM: tools.lightBrightM,
        dimM: tools.lightDimM,
        color: tools.lightColor,
        flicker: tools.lightFlicker,
      };
      // „Light this room" (stage 18c): the radii are worked out on the server,
      // because that is where the walls are. The colour and the flicker still
      // come from the panel — those are taste, not measurement.
      //
      // Zawsze **nowa** lampa: od 27k renderer woła to dopiero wtedy, gdy pod
      // kursorem nic nie było. Klik w istniejącą lampę ją zaznacza, a
      // przestrojenie do ustawień z paska przeszło na dwuklik
      // (`onSceneActivate`).
      void createLight(current.id, x, y, { ...spec, fitRoom: tools.lightFitRoom }).then((ack) => {
        noteAck('scene', ack, lightErrorText);
      });
    };
    renderer.onLightToggle = (lightId) => {
      const light = useLightStore.getState().lights.find((entry) => entry.id === lightId);
      if (!light) return;
      void updateLight(lightId, { enabled: !light.enabled }).then((ack) => {
        noteAck('scene', ack, lightErrorText);
      });
    };
    // Punkty dostępu do Sieci (26b). Stawia i kasuje wyłącznie MG; klik bez
    // uzbrojonego narzędzia otwiera panel gniazda — u MG edytor, u gracza
    // „Podłącz się", jeśli stoi w zasięgu.
    renderer.onAccessPointPlace = (x, y) => {
      const current = useSceneStore.getState().effectiveScene;
      if (!current) return;
      const tools = useMapToolStore.getState();
      void placeNetAccessPoint({
        sceneId: current.id,
        x,
        y,
        hidden: tools.netPointHidden,
        architectureId: tools.netPointArchitectureId || null,
      }).then((ack) => {
        noteAck('scene', ack, netErrorText);
      });
    };
    renderer.onAccessPointOpen = (id) => {
      // Klik w gniazdo **bez** uzbrojonego narzędzia — jedyna karta obiektu,
      // którą otwiera także gracz („podłączyć się?"). Zaznaczenia nie stawia,
      // bo obrys i `Delete` należą do warstwy (27k).
      useSceneCardStore.getState().openCard({ kind: 'netpoint', id });
    };
    // ── sceneria: zaznaczenie i karta pod dwuklikiem (etap 27k) ──────────────
    renderer.onSceneSelect = (ref) => useSceneSelectionStore.getState().select(ref);
    renderer.onSceneHover = (ref) => useSceneSelectionStore.getState().setHovered(ref);
    // Dwuklik otwiera kartę — **tę samą** dla wszystkich siedmiu rodzajów
    // (etap 27l). Do 27l dwuklik w ścianę, osłonę i rysunek nie robił nic,
    // a w lampę przestrajał ją do ustawień z paska; jedno i drugie zniknęło
    // razem z powodem, dla którego istniało.
    renderer.onSceneActivate = (ref) => useSceneCardStore.getState().openCard(ref);
    // Uchwyt puszczony (27l): jedno zdarzenie na rodzaj, ta sama droga, którą
    // idą pozostałe zmiany obiektu. Renderer podaje **kształt**, nie payload —
    // to tutaj wie się, którym zdarzeniem obiekt tego rodzaju się zapisuje.
    renderer.onSceneTransform = (ref, shape) => void moveSceneObject(ref, shape);
    // ── Zaznaczanie wielu figur, ping i kopia (etap 35) ─────────────────────
    // Renderer zgłasza gest, store rozstrzyga: ramka i `Ctrl+A` dochodzą do
    // `setGroup` jedną drogą, więc reguła „grupa wyklucza się ze scenerią"
    // stoi w jednym miejscu (`sceneSelectionStore`), a nie w każdym geście.
    renderer.onGroupSelect = (tokenIds) => useSelectionStore.getState().setGroup(tokenIds);
    renderer.onGroupToggle = (tokenId) => useSelectionStore.getState().toggleInGroup(tokenId);
    renderer.onPing = (x, y, pull) => {
      const current = useSceneStore.getState().effectiveScene;
      if (!current) return;
      sendPing(current.id, x, y, pull);
    };
    renderer.onTokenDuplicate = (tokenId, x, y) => {
      void duplicateToken(tokenId, x, y).then((ack) => {
        noteAck('token', ack, tokenErrorText);
      });
    };
    renderer.onRulerChange = (points) => {
      const current = useSceneStore.getState().effectiveScene;
      useRulerStore.getState().setLocal(points);
      if (!current) return;
      if (points) sendRuler(current.id, points, useRulerStore.getState().privateMode);
      else clearRuler(current.id);
    };
    rendererRef.current = renderer;
    exposeMapToE2E(renderer);
    // Etap 46b2: wiersz ekwipunku upuszczony na płótno pyta tędy o punkt sceny.
    setMapDropTarget(renderer);
    // „Podejdź sam” (20.12.2026): menu, okna i karta proszą tędy o marsz.
    setMapApproacher(renderer);
    let cancelled = false;
    void renderer.init(host).then(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
      setReady(false);
      setSteerHandler(null);
      setTokenLocator(null);
      exposeMapToE2E(null);
      setMapDropTarget(null);
      setMapApproacher(null);
      renderer.destroy();
      rendererRef.current = null;
    };
  }, [placeToken]);

  // The token layer bypasses React: the renderer diffs store snapshots
  // directly, so 20 Hz drag updates never re-render the component tree.
  const pushTokens = useCallback(() => {
    const tokenState = useTokenStore.getState();
    const current = useSceneStore.getState().effectiveScene;
    // Portret NPC (23.09) dochodzi do gracza, dopiero gdy coś go nosi — figura
    // z nieznanym plikiem dociąga pulę raz, po kadr.
    usePortraitStore.getState().notice(Object.values(tokenState.tokens).map((t) => t.imageUrl));
    const user = useAuthStore.getState().user;
    rendererRef.current?.setTokens(current ? Object.values(tokenState.tokens) : [], {
      gridSizePx: current?.grid.sizePx ?? 100,
      myUserId: user?.id ?? null,
      isGm: user?.role === ROLE_GM,
      statusIcons: new Map(tokenState.statuses.map((s) => [s.id, s.icon])),
      // What a sticker does to the figure comes from the same registry the
      // icon does (stage 27j) — the map never learns what „unconscious" means.
      conditions: conditionRegistry(tokenState.statuses),
      // Etap 70c: „Wyłączony” z Sieci szarzy figurę — rejestr mówi które.
      dimmedStatuses: new Set(
        tokenState.statuses.filter((status) => status.dims).map((status) => status.id),
      ),
      activeTokenId: activeTokenIdOf(useCombatStore.getState().combat),
      // Znaczek „⚔ W starciu” (etap 50a) — tylko u MG.
      combatTokenIds: combatTokenIdsFor(useCombatStore.getState().combat, user?.role === ROLE_GM),
      // Kadr portretu (12.09) jest cechą obrazka, więc jedzie tu jako
      // odwzorowanie adres → ujęcie, a nie polem figury: ten sam plik na dwóch
      // żetonach ma być ujęty tak samo.
      portraitCrops: usePortraitStore.getState().crops,
      captionAbove: seatCaptionsAbove(
        Object.values(tokenState.tokens),
        current?.grid.sizePx ?? 100,
      ),
      operatedTokenIds: myOperatedTokenIds(useNetRunStore.getState().runs),
    });
  }, []);

  // Mapa powitalna gracza (11.09): gdy MG nie aktywował niczego, gracz dostaje
  // zwykłą mapę zamiast czarnego pola z komunikatem. Sonda rusza dopiero, gdy
  // naprawdę nie ma czego pokazać — MG nie pyta o nią nigdy, bo swoją pustkę ma
  // widzieć. Wynik siedzi w `welcome` i **nie wchodzi do `sceneStore`**:
  // wszystko poza rendererem ma dalej wiedzieć, że sceny nie ma.
  useEffect(() => {
    if (isGm || scene) return;
    let cancelled = false;
    void loadWelcomeScene().then((backdrop) => {
      if (!cancelled) setWelcome(backdrop);
    });
    return () => {
      cancelled = true;
    };
  }, [isGm, scene]);

  /** Co widzi renderer: scena serwera, a pod jej nieobecność tło powitalne. */
  const displayScene = scene ?? (isGm ? null : (welcome ?? null));

  /**
   * Kadr startowy gracza (11.09): przybliżenie na osiem kratek wokół **jego**
   * figury, a gdy jej tu nie ma — wokół miejsca startu wyznaczonego przez MG
   * albo środka dolnej krawędzi mapy.
   *
   * Ref, a nie stan, bo to jest pamięć „tę scenę już kadrowałem": efekt niżej
   * rusza też przy każdej edycji sceny przez MG (zmiana kratki, nazwy, tła),
   * a kamera odrzucona wtedy do punktu startu byłaby dla gracza wyrwaniem
   * widoku z ręki w środku walki.
   */
  const framedRef = useRef<{ sceneId: string; onOwnToken: boolean; at: number } | null>(null);

  const frameStart = useCallback((displayed: SceneView | null) => {
    const renderer = rendererRef.current;
    if (!renderer || !displayed) return;
    const user = useAuthStore.getState().user;
    // MG zostaje z `fitScene`: on ogląda całą mapę, bo ma nią zarządzać.
    if (!user || user.role === ROLE_GM) return;
    // Etap 83c2: kadr staje na postaci, nie na jej psie.
    const mine = peopleFirst(
      Object.values(useTokenStore.getState().tokens).filter(
        (token) => token.sceneId === displayed.id && token.ownerId === user.id,
      ),
    )[0];
    const framed = framedRef.current;
    if (framed?.sceneId === displayed.id) {
      // Już kadrowana. Wolno poprawić kadr **raz**: po `scene:activate` figury
      // przyjeżdżają osobnym `state:sync` chwilę po samej scenie, więc pierwszy
      // kadr może trafić na „nie masz tu figury". Po paru sekundach widok
      // należy już do gracza i nikt mu go nie przesuwa.
      if (framed.onOwnToken || !mine) return;
      // Pierwsza własna figura przychodzi też dużo później — nowy gracz dostaje
      // ją dopiero po „Przyjmij do gry” (#70, T8b). Wtedy kadr idzie na nią,
      // chyba że gracz ma ją już dobrze w widoku: niczego mu nie zabieramy,
      // bo do tej pory nie miał na mapie nic swojego.
      if (
        Date.now() - framed.at > CAMERA_REANCHOR_MS &&
        renderer.showsWell(tokenCentre(mine, displayed))
      ) {
        framedRef.current = { ...framed, onOwnToken: true };
        return;
      }
    }
    renderer.frameAround(
      mine ? tokenCentre(mine, displayed) : partyStart(displayed, displayed.spawn),
    );
    framedRef.current = { sceneId: displayed.id, onOwnToken: mine !== undefined, at: Date.now() };
  }, []);

  // Kontrastowa siatka przy otwartym edytorze sceny (12.09) — stan tej karty,
  // włączany przez `SceneEditor`; renderer przerysowuje tylko siatkę.
  const gridContrast = useSceneStore((s) => s.gridContrast);
  useEffect(() => {
    if (!ready) return;
    rendererRef.current?.setGridContrast(gridContrast);
  }, [ready, gridContrast]);

  // Uchwyty pasa jezdni (kreator pościgu, 03.11) — włącza je zakładka „Pościg”
  // albo krok „Droga” kreatora.
  const frameRequest = useSceneStore((s) => s.frameRequest);
  useEffect(() => {
    if (!ready || !frameRequest) return;
    rendererRef.current?.frameScene(frameRequest.inset, frameRequest.refit);
  }, [ready, frameRequest]);

  // Obrót przejętej kamery przytrzymanym przyciskiem belki (10.12): grot
  // kręci się co klatkę, zanim serwer potwierdzi krok.
  useEffect(() => {
    if (!ready) return;
    return useDeviceTurnPreview.subscribe((state, previous) => {
      const renderer = rendererRef.current;
      if (!renderer) return;
      if (previous.tokenId && previous.tokenId !== state.tokenId) {
        renderer.holdTokenFacing(previous.tokenId, null);
      }
      if (state.tokenId) renderer.holdTokenFacing(state.tokenId, state.facing);
    });
  }, [ready]);

  const chaseBandEdit = useSceneStore((s) => s.chaseBandEdit);
  useEffect(() => {
    if (!ready) return;
    rendererRef.current?.setChaseBandEdit(chaseBandEdit);
  }, [ready, chaseBandEdit]);

  useEffect(() => {
    if (!ready) return;
    const renderer = rendererRef.current;
    renderer?.setScene(displayScene);
    // Kamera gracza nie wyjeżdża poza mapę (decyzja MG, 11.09); MG zostaje
    // z marginesem, bo ścianę na krawędzi rysuje się, mając dokąd wyjechać.
    renderer?.setCameraLocked(!isGm);
    // Chorągiewkę miejsca startu widzi wyłącznie MG — gracz ma z niej tylko
    // kadr, w którym się budzi.
    renderer?.setSpawn(isGm ? (displayScene?.spawn ?? null) : null);
    // A scene change wipes the token layer, and the store subscription below
    // may have already delivered this scene's tokens (state:sync fills the
    // stores before React runs this effect) — re-push, or the map stays empty
    // until the next token event.
    pushTokens();
    frameStart(displayScene);
    // Figury bywają o krok za sceną (patrz `frameStart`), więc kadr dostaje
    // jeszcze jedną szansę, gdy przyjadą.
    return useTokenStore.subscribe(() => frameStart(displayScene));
  }, [ready, displayScene, isGm, pushTokens, frameStart]);

  // Where a shot arriving over the socket ends up (stage 27i). Bound to the
  // scene id as well as to the renderer, so a batch that overtakes a scene
  // switch is dropped rather than drawn on the wrong map.
  useEffect(() => {
    if (!ready || !scene) {
      bindMapFx(null, null);
      return;
    }
    preloadFxSounds();
    bindMapFx(scene.id, (effects) => rendererRef.current?.playFx(effects));
    return () => bindMapFx(null, null);
  }, [ready, scene]);

  // Dymek psa (etap 83c2) — świeży wiersz `animal` nad figurą, jeśli ją widać.
  useEffect(() => {
    if (!ready) return;
    bindCreatureBubbles(
      (tokenId, line) => rendererRef.current?.showCreatureBubble(tokenId, line) ?? false,
    );
    return () => bindCreatureBubbles(null);
  }, [ready]);

  // Pingi (etap 35) tą samą drogą co efekty walki i z tego samego powodu:
  // ping nie jest stanem, tylko czymś, co się stało na tej jednej mapie.
  useEffect(() => {
    if (!ready || !scene) {
      bindMapPing(null, null, null);
      return;
    }
    bindMapPing(
      scene.id,
      (ping) => rendererRef.current?.addPing(ping.x, ping.y, ping.userName),
      (x, y) => rendererRef.current?.pullViewTo(x, y),
    );
    return () => bindMapPing(null, null, null);
  }, [ready, scene]);

  // Pasek wykrytych (etap 75c): klik — kadr na celu, najechanie — narożniki.
  const frameDetected = useCallback(
    (x: number, y: number) => rendererRef.current?.framePoint(x, y),
    [],
  );
  const markDetected = useCallback(
    (target: { x: number; y: number; extent: number } | null) =>
      rendererRef.current?.setDetectedMark(target),
    [],
  );

  // Kadr na urządzeniu przejętym w Sieci (20.10) — okno Sieci mówi, gdzie.
  useEffect(() => {
    if (!ready || !scene) {
      bindMapFrame(null, null);
      return;
    }
    bindMapFrame(scene.id, {
      framePoint: (x, y, offset, insets) => rendererRef.current?.framePoint(x, y, offset, insets),
      releaseInsets: () => rendererRef.current?.setSideInsets({ left: 0, right: 0 }),
      tokenCentre: (tokenId) => rendererRef.current?.tokenCentre(tokenId) ?? null,
      viewCentre: () => rendererRef.current?.viewCentre() ?? null,
      mark: (x, y, label) => rendererRef.current?.addPing(x, y, label),
    });
    return () => bindMapFrame(null, null);
  }, [ready, scene]);

  // Etap 56: serwer zatrzymał marsz — drużyna zobaczyła wroga. Pole zatrzymania
  // jest już w magazynie (upsert przyszedł przed zatrzymaniem).
  useEffect(() => {
    if (!ready || !scene) {
      bindWalkHalt(null, null);
      return;
    }
    bindWalkHalt(scene.id, (tokenIds) => {
      const renderer = rendererRef.current;
      if (!renderer) return;
      renderer.haltWalk(tokenIds);
      for (const tokenId of tokenIds) {
        const settled = useTokenStore.getState().tokens[tokenId];
        if (settled) renderer.snapTokenBack(tokenId, settled.x, settled.y);
      }
    });
    return () => bindWalkHalt(null, null);
  }, [ready, scene]);

  // Cudze groty celowania (03.10) — tą samą drogą co pingi.
  useEffect(() => {
    if (!ready || !scene) {
      bindMapAim(null, null);
      return;
    }
    bindMapAim(scene.id, (tokenId, facing) => rendererRef.current?.showRemoteAim(tokenId, facing));
    return () => bindMapAim(null, null);
  }, [ready, scene]);

  /**
   * Zaznaczenie grupowe do renderera (etap 35) — obwódki na mapie.
   *
   * Bez React state: obwódki rysuje Pixi, a lista zmienia się przy każdym
   * `Shift`+kliknięciu. Ta sama umowa, co przy żetonach kilkaset linijek wyżej.
   */
  useEffect(() => {
    if (!ready) return;
    const push = () => {
      const selection = useSelectionStore.getState();
      const renderer = rendererRef.current;
      renderer?.setGroupSelection(selection.groupIds);
      // Kotwicę grupy wybiera **store** (tylko on wie, co wyszło z `Shift`
      // +kliknięcia), więc mapa musi się do niej wyrównać — i musi to zrobić
      // drogą, która nie odsyła zmiany z powrotem, bo zwykły wybór figury
      // świadomie zeruje grupę.
      if (selection.groupIds.length > 0) renderer?.syncSteering(selection.tokenId);
    };
    push();
    return useSelectionStore.subscribe(push);
  }, [ready]);

  /**
   * Czy wolno teraz ciągnąć całą grupę naraz (rozstrzygnięcie MG z 05.09).
   *
   * Poza walką tak, w walce nie: budżet metrów z 14c jest per figura, a grupowy
   * chwyt byłby jedyną drogą, która go nie widzi. Bramka stoi u klienta, bo to
   * jest **gest**, a nie reguła — serwer i tak sądzi każdy `token:move` osobno,
   * więc żadna dziura w zasadach się tu nie otwiera.
   */
  useEffect(() => {
    if (!ready) return;
    const push = () =>
      rendererRef.current?.setGroupDragAllowed(useCombatStore.getState().combat === null);
    push();
    return useCombatStore.subscribe(push);
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    pushTokens();
    const unsubTokens = useTokenStore.subscribe(pushTokens);
    const unsubScene = useSceneStore.subscribe(pushTokens);
    const unsubCombat = useCombatStore.subscribe(pushTokens);
    // MG przestawia kadr w oknie puli — figury mają zmienić ujęcie od razu,
    // a nie po przeładowaniu strony.
    const unsubPortraits = usePortraitStore.subscribe(pushTokens);
    // Podpisy figur w fotelach (04.11) zależą od położenia auta.
    const unsubChase = useChaseStore.subscribe(pushTokens);
    // Etap 70b: przejęte figury jadą z runem — nowa kontrola daje zaznaczanie,
    // utracona zdejmuje je i oddaje belkę netrunnerowi.
    let operatedBefore = myOperatedTokenIds(useNetRunStore.getState().runs);
    let runnerOf = new Map(
      operatedEntries(useNetRunStore.getState().runs).map((entry) => [
        entry.figure.tokenId,
        entry.run.tokenId,
      ]),
    );
    const unsubRuns = useNetRunStore.subscribe((state, previous) => {
      if (state.runs === previous.runs) return;
      const now = myOperatedTokenIds(state.runs);
      const lostRunner = runnerOf;
      dropLostOperated(
        operatedBefore,
        now,
        (tokenId) => lostRunner.get(tokenId) ?? null,
        (tokenId) => rendererRef.current?.setSelection(tokenId),
      );
      operatedBefore = now;
      runnerOf = new Map(
        operatedEntries(state.runs).map((entry) => [entry.figure.tokenId, entry.run.tokenId]),
      );
      pushTokens();
    });
    // Pula jest publiczna dla każdego zalogowanego, więc gracz czyta kadry tą
    // samą drogą co MG. Nieudane pobranie nie psuje mapy: bez wpisu figura
    // dostaje kadr domyślny.
    void usePortraitStore.getState().load();
    return () => {
      unsubTokens();
      unsubScene();
      unsubCombat();
      unsubPortraits();
      unsubChase();
      unsubRuns();
    };
  }, [ready, pushTokens]);

  /**
   * Hands the renderer what counts as walkable ground (stage 16e) — the whole of
   * the difference between what the GM knows and what a player knows, in one
   * place.
   *
   * **GM:** real geometry. Walls are lines, so the answer is an edge test:
   * anywhere is standable, and a step is legal when nothing blocks the straight
   * line between the two cells. That routes through rooms nobody has entered,
   * which is what planning a scene needs.
   *
   * **Player:** the field of view their own tokens describe, and nothing else.
   * The polygon ends exactly where a wall stands, so a route confined to it goes
   * round walls the client was never sent — the identity the whole stage rests
   * on. The party's *memory* (18c) is deliberately **not** in here: a remembered
   * corridor remembers the floor and not the walls (both sides of a wall were
   * seen, so both sides are remembered), and planning through it would send
   * figures straight through masonry. „Nie dalej, niż widzisz" — a click into a
   * remembered but unlit room walks to the edge of sight and waits for the next
   * one.
   *
   * A fogged map confines a route to its revealed floor instead (GM decision of
   * 13.09.2026), plus the cells the selected figure stands on, so one put down
   * in the black can still step out. The server refuses a step into the black on
   * the drop as well, which is why the same predicate also guards the landings
   * the renderer snaps off a route (`enforcedFloor`).
   *
   * An open map, and a dynamic one before its first field of view, confine
   * nothing: every point is walkable, and what stands in the way — walls on
   * revealed floor included, since 13.09.2026 — arrives as bare segments
   * (`blocker:sync`).
   */
  const pushWalkPassable = useCallback(() => {
    const renderer = rendererRef.current;
    const current = useSceneStore.getState().effectiveScene;
    if (!renderer) return;
    if (!current) {
      renderer.setWalkPassable(null);
      return;
    }
    // Cover blocks legs whatever else does (stage 16c, GM decision): the car is
    // in the way of a body even where it is not in the way of an eye, and it is
    // in everybody's list because everybody can see it. A **wreck** stops
    // blocking, exactly as it stops stopping bullets.
    const coverEdges = coverMovementSegments(useCoverStore.getState().covers);
    if (useAuthStore.getState().user?.role === ROLE_GM) {
      const segments = [
        ...movementSegments(useWallStore.getState().walls),
        ...coverEdges,
        ...sceneBoundsSegments(current),
      ];
      renderer.setWalkPassable(
        () => true,
        (from, to) => isSegmentClear(from, to, segments),
      );
      return;
    }
    const wallState = useWallStore.getState();
    // A barrier is looked through and not walked through (stage 42a). The field
    // of view says nothing about it, so the server hands a player the ones in
    // sight as bare segments, and they stop a step exactly as a car does. A map
    // without dynamic vision has no field of view at all, so there the same list
    // carries the walls on revealed floor too (13.09.2026).
    const stepEdges = [...coverEdges, ...wallState.blockers];
    const canStep =
      stepEdges.length > 0
        ? (from: ScenePoint, to: ScenePoint) => isSegmentClear(from, to, stepEdges)
        : undefined;
    const floor = walkFloorFor(current.visibility, wallState.hasVision);
    if (floor === 'sight') {
      const polygons = wallState.polygons;
      // Kilka oczu naraz (przejęta kamera, wspólny widok drużyny): krok musi
      // zmieścić się w jednym z nich, inaczej trasa szła przez ścianę (66e, pkt 16).
      const inOneEye = sightStepTest(polygons, current.grid.sizePx / 2);
      const sightStep =
        inOneEye && canStep
          ? (from: ScenePoint, to: ScenePoint) => canStep(from, to) && inOneEye(from, to)
          : (inOneEye ?? canStep);
      renderer.setWalkPassable((point) => isPointVisible(point, polygons), sightStep);
      return;
    }
    // A mask that has not arrived yet, or still describes the previous map,
    // confines nothing: the server judges the drop either way.
    const fog = useFogStore.getState().fog;
    if (floor === 'revealed' && fog?.sceneId === current.id) {
      const cell = current.grid.sizePx;
      // Read on every call: the closure outlives any one selection or step.
      const standing = () => {
        const id = useSelectionStore.getState().tokenId;
        const token = id ? useTokenStore.getState().tokens[id] : undefined;
        return token ? { x: token.x, y: token.y, extent: token.size * cell } : null;
      };
      const onFloor = fogFloorPassable(fog, standing);
      renderer.setWalkPassable(onFloor, canStep, onFloor);
      return;
    }
    renderer.setWalkPassable(() => true, canStep);
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushWalkPassable();
    const unsubWalls = useWallStore.subscribe(pushWalkPassable);
    const unsubScene = useSceneStore.subscribe(pushWalkPassable);
    const unsubCovers = useCoverStore.subscribe(pushWalkPassable);
    // A reveal widens the floor a player may plan on (13.09.2026). Only the
    // stored mask counts: the GM's brush preview changes the store on every
    // pointer move and would flood the reach shading for nothing.
    const unsubFog = useFogStore.subscribe((state, previous) => {
      if (state.fog !== previous.fog) pushWalkPassable();
    });
    return () => {
      unsubWalls();
      unsubScene();
      unsubCovers();
      unsubFog();
    };
  }, [ready, pushWalkPassable]);

  /** „Powalony", „nie twoja tura" — the cursor says no before the click does. */
  const pushWalkRefusal = useCallback(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const selected = useSelectionStore.getState().tokenId;
    renderer.setWalkRefusal(
      walkRefusalFor(
        selected,
        useCombatStore.getState().combat,
        selected ? useTokenStore.getState().tokens[selected] : undefined,
        useAuthStore.getState().user?.role === ROLE_GM,
        useSceneStore.getState().scene,
      ),
    );
  }, []);

  useEffect(() => {
    if (!ready) return;
    const pushCupHeld = () => rendererRef.current?.setCupHeld(useRollStore.getState().cupHeld);
    pushCupHeld();
    return useRollStore.subscribe(pushCupHeld);
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    pushWalkRefusal();
    const unsubSelection = useSelectionStore.subscribe(pushWalkRefusal);
    const unsubCombat = useCombatStore.subscribe(pushWalkRefusal);
    const unsubTokens = useTokenStore.subscribe(pushWalkRefusal);
    // Blokada ruchu jest cechą sceny (12.09), więc przekręcenie jej przez MG
    // musi dojść tą samą drogą, co powalenie figury — inaczej gracz miałby
    // kursor „nie wolno" jeszcze długo po otwarciu mapy.
    const unsubScene = useSceneStore.subscribe(pushWalkRefusal);
    const unsubNetRuns = useNetRunStore.subscribe(pushWalkRefusal);
    return () => {
      unsubSelection();
      unsubCombat();
      unsubTokens();
      unsubScene();
      unsubNetRuns();
    };
  }, [ready, pushWalkRefusal]);

  /**
   * The three automatic reasons a march stops (stage 16e). The fourth — a hand
   * on Escape or the mouse — lives in the renderer, where the pointer is.
   *
   * All of them are watched only *while* somebody is walking: outside a march
   * this effect does not exist, so the subscriptions cost nothing at rest.
   */
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!ready || !renderer || !marchingTokenId) return;
    const isGm = useAuthStore.getState().user?.role === ROLE_GM;
    const startTokens = useTokenStore.getState().tokens;
    const known = new Set(Object.keys(startTokens));
    const startHp = startTokens[marchingTokenId]?.hp?.current ?? null;
    const startActive = activeTokenIdOf(useCombatStore.getState().combat);

    const sceneOf = () => useSceneStore.getState().effectiveScene;
    /** Who the walking figure could see when it set off (GM only). */
    const seenAtStart = (() => {
      const current = sceneOf();
      const marcher = startTokens[marchingTokenId];
      if (!isGm || !current || !marcher) return null;
      const segments = [
        ...blockingSegments(useWallStore.getState().walls),
        ...sceneBoundsSegments(current),
      ];
      return tokensSeenFrom(
        marcher,
        tokenCentre(marcher, current),
        Object.values(startTokens),
        current,
        segments,
      );
    })();

    const unsubTokens = useTokenStore.subscribe(() => {
      const state = useTokenStore.getState();
      for (const id of Object.keys(state.tokens)) {
        if (known.has(id)) continue;
        known.add(id);
        // Only a foe stops a march (MG 25.11, found on the 66g run: the shop's
        // neutral cameras and merchant cut the walk to the counter into four).
        // A player's march is stopped by the server instead
        // (`foe-sighting.ts` → `token:halt`), so a new key alone says nothing.
        // The GM knows it: a newly created figure of the other side stops the
        // march. „ahead": a figure that spots somebody mid-step lands on the
        // square it was stepping into (13.09.2026, 42c inspection).
        const marcher = state.tokens[marchingTokenId];
        const spotted = state.tokens[id];
        if (isGm && marcher && spotted && opposedSides(marcher, spotted)) {
          renderer.interruptWalk('Ktoś pojawił się w polu widzenia — marsz przerwany.', 'ahead');
          return;
        }
      }
      const hp = state.tokens[marchingTokenId]?.hp?.current ?? null;
      if (startHp !== null && hp !== null && hp < startHp) {
        renderer.interruptWalk('Obrażenia — marsz przerwany.');
      }
    });

    const unsubCombat = useCombatStore.subscribe(() => {
      if (activeTokenIdOf(useCombatStore.getState().combat) !== startActive) {
        renderer.interruptWalk('Zmiana tury — marsz przerwany.');
      }
    });

    // The GM's own check runs on a timer rather than on a store event: nothing
    // in any store changes when a figure walks round a corner and finds
    // somebody standing there. Four times a second is well under the pace a
    // token moves at three metres a second, and the raycast is the one the
    // light layer already runs on every lamp.
    const timer = seenAtStart
      ? window.setInterval(() => {
          const current = sceneOf();
          const state = useTokenStore.getState();
          const marcher = state.tokens[marchingTokenId];
          const position = renderer.marchPosition();
          if (!current || !marcher || !position) return;
          const segments = [
            ...blockingSegments(useWallStore.getState().walls),
            ...sceneBoundsSegments(current),
          ];
          const half = (marcher.size * current.grid.sizePx) / 2;
          const seen = tokensSeenFrom(
            marcher,
            { x: position.x + half, y: position.y + half },
            Object.values(state.tokens),
            current,
            segments,
          );
          for (const id of seen) {
            if (seenAtStart.has(id)) continue;
            const spotted = state.tokens[id];
            // Neutral figures (a merchant, a camera) never stop a march (MG 25.11).
            if (!spotted || !opposedSides(marcher, spotted)) continue;
            renderer.interruptWalk(
              `${spotted ? `„${spotted.name}"` : 'Ktoś'} w polu widzenia — marsz przerwany.`,
              'ahead',
            );
            return;
          }
        }, 250)
      : null;

    return () => {
      unsubTokens();
      unsubCombat();
      if (timer !== null) window.clearInterval(timer);
    };
  }, [ready, marchingTokenId]);

  // The reach circle follows the tracker: every spent metre comes back as a
  // fresh budget, so the ring shrinks as the token walks (stage 14c).
  const pushMoveAllowance = useCallback(() => {
    const state = useCombatStore.getState();
    const user = useAuthStore.getState().user;
    const isGm = user?.role === ROLE_GM;
    const allowance = moveAllowanceOf(
      state.combat,
      user?.id ?? null,
      isGm,
      useSelectionStore.getState().tokenId,
    );
    rendererRef.current?.setMoveAllowance(allowance && { ...allowance, showReach: isGm });
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushMoveAllowance();
    const unsubCombat = useCombatStore.subscribe(pushMoveAllowance);
    // Etap 70c: zasięg przejętego drona zależy od zaznaczenia i od księgi runu.
    const unsubSelection = useSelectionStore.subscribe((state, previous) => {
      if (state.tokenId !== previous.tokenId) pushMoveAllowance();
    });
    const unsubRuns = useNetRunStore.subscribe((state, previous) => {
      if (state.runs !== previous.runs) pushMoveAllowance();
    });
    return () => {
      unsubCombat();
      unsubSelection();
      unsubRuns();
    };
  }, [ready, pushMoveAllowance]);

  useEffect(() => {
    if (!placement) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') useMapToolStore.getState().setTokenPlacement(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [placement]);

  // Tools are renderer modes, not React state — push the flags.
  useEffect(() => {
    if (!ready) return;
    rendererRef.current?.setRulerMode(tool === 'ruler');
    rendererRef.current?.setNotePlacing(tool === 'note' && isGm);
    rendererRef.current?.setSpawnPlacing(tool === 'spawn' && isGm);
    rendererRef.current?.setFogBrush({
      armed: tool === 'fog' && isGm,
      mode: fogMode,
      shape: fogShape,
      radius: fogRadius,
    });
    rendererRef.current?.setDrawMode({
      armed: tool === 'draw',
      tool: drawTool,
      style: { color: drawColor, width: drawWidth, filled: drawFilled },
      gmOnly: isGm && drawGmOnly,
      fontSize: drawFontSize,
    });
    rendererRef.current?.setWallTool({
      armed: tool === 'wall' && isGm,
      kind: wallKind,
      snapGrid: wallSnapGrid,
    });
    rendererRef.current?.setCoverTool({ armed: tool === 'cover' && isGm });
    rendererRef.current?.setZoneTool({ armed: tool === 'zone' && isGm });
    rendererRef.current?.setLightTool({ armed: tool === 'light' && isGm });
    rendererRef.current?.setAccessPointTool({ armed: tool === 'netpoint' && isGm });
  }, [
    ready,
    tool,
    isGm,
    fogMode,
    fogShape,
    fogRadius,
    drawTool,
    drawColor,
    drawWidth,
    drawFilled,
    drawFontSize,
    drawGmOnly,
    wallKind,
    wallSnapGrid,
  ]);

  useEffect(() => {
    if (!ready) return;
    rendererRef.current?.setTargeting(targeting !== null || animalOrder !== null);
  }, [ready, targeting, animalOrder]);

  /**
   * Zaznaczenie obiektu należy do warstwy (27k): odłożenie narzędzia albo
   * przejście na inne zdejmuje obrys. Inaczej po przejściu ze ścian na światła
   * `Delete` skasowałby ścianę, której nikt już nie widzi jako wybranej.
   */
  useEffect(() => {
    useSceneSelectionStore.getState().clear();
  }, [tool]);

  // Store jest źródłem prawdy, renderer maluje. Esc i klik w figurę zmieniają
  // zaznaczenie z pominięciem renderera, więc obrys musi iść za store'em.
  useEffect(() => {
    if (!ready) return;
    const push = () =>
      rendererRef.current?.setSceneSelection(useSceneSelectionStore.getState().selected);
    push();
    return useSceneSelectionStore.subscribe(push);
  }, [ready]);

  /**
   * Does the steered figure have a weapon in hand (stage 16f)? That single flag
   * is the whole of what turns the pointer into a crosshair over an enemy —
   * which weapon it is stays in the action bar, where the rules are.
   */
  const pushAimReady = useCallback(() => {
    const selected = useSelectionStore.getState().tokenId;
    const weapon = activeWeaponOf(useHudStore.getState().activeWeapon, selected);
    rendererRef.current?.setAimReady(weapon !== null);
    // A charge in hand asks for a square instead of a figure (stage 16d), so
    // the renderer draws the blast under the cursor rather than a crosshair.
    // A shell is an ordinary shot at a figure — no wedge under the cursor (17.10).
    rendererRef.current?.setAreaPreview(
      weapon?.pointTarget ? { kind: 'blast', sideM: CPRED_BLAST_SIDE_M } : null,
    );
  }, []);

  // Nowa tura zdejmuje celownik (#64): stary dymek nad celem mówiłby o turze,
  // która już minęła. U MG (etap 50b) zmienia też prowadzoną figurę, a gracz
  // w turze swojej postaci dostaje ją zaznaczoną i w kadrze.
  useEffect(() => {
    if (!ready) return;
    let previous = useCombatStore.getState().combat;
    return useCombatStore.subscribe((state) => {
      if (turnKeyOf(state.combat) === turnKeyOf(previous)) return;
      const turnPassed = isTurnChangeInFight(previous, state.combat);
      previous = state.combat;
      const renderer = rendererRef.current;
      if (!renderer) return;
      renderer.dropAim();
      // Pola skoku liczono z budżetu tamtej tury.
      disarmJump();
      if (!turnPassed) return;
      const user = useAuthStore.getState().user;
      if (user?.role === ROLE_GM) {
        steerTurnForGm(state.combat, renderer);
        return;
      }
      // Tura postaci gracza: jej figura w zaznaczeniu i w kadrze (17.10).
      const own = playerTurnSteer(state.combat, useTokenStore.getState().tokens, user?.id ?? null);
      if (own) {
        useSelectionStore.getState().clearGroup();
        renderer.setSelection(own);
        renderer.frameToken(own);
      }
    });
  }, [ready]);

  /**
   * Skok w ręku (19.10.2026): pola lądowania na mapie, póki prowadzi się tę
   * figurę i póki stoi tam, skąd o nie pytała — serwer liczył je z tamtego
   * miejsca. Inna figura, jej ruch, zmiana sceny i marsz odkładają skok.
   */
  useEffect(() => {
    if (!ready) return;
    let armed: { jump: HudJump; x: number; y: number } | null = null;
    const push = () => {
      const renderer = rendererRef.current;
      const jump = useHudStore.getState().jump;
      if (!jump) {
        armed = null;
        renderer?.setJumpTargets(null);
        return;
      }
      const token = useTokenStore.getState().tokens[jump.tokenId];
      if (!token || useSelectionStore.getState().tokenId !== jump.tokenId) {
        disarmJump();
        return;
      }
      if (renderer?.isMarching()) {
        disarmJump();
        notifyRefusal('action', 'Najpierw dokończ marsz — skacze się z miejsca.');
        return;
      }
      if (armed?.jump !== jump) armed = { jump, x: token.x, y: token.y };
      else if (armed.x !== token.x || armed.y !== token.y) {
        disarmJump();
        return;
      }
      renderer?.setJumpTargets({ tokenId: jump.tokenId, cells: jump.options });
    };
    push();
    const stops = [
      useHudStore.subscribe(push),
      useSelectionStore.subscribe(push),
      useTokenStore.subscribe(push),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, [ready]);

  // MG w trwającej walce prowadzi jedną figurę (etap 50b) — od rundy 1, bo
  // w „Przed walką” MG układa starcie i zaznacza klikiem jak zawsze.
  useEffect(() => {
    if (!ready) return;
    const push = () =>
      rendererRef.current?.setSteerLock(gmSteerLocked(isGm, useCombatStore.getState().combat));
    push();
    return useCombatStore.subscribe(push);
  }, [ready, isGm]);

  useEffect(() => {
    if (!ready) return;
    pushAimReady();
    const unsubHud = useHudStore.subscribe(pushAimReady);
    const unsubSelection = useSelectionStore.subscribe(pushAimReady);
    return () => {
      unsubHud();
      unsubSelection();
    };
  }, [ready, pushAimReady]);

  // Redraws every measurement: the local line plus the other viewers'. The
  // sweep drops lines from clients that navigated away without a `ruler:clear`.
  const pushRulers = useCallback(() => {
    const state = useRulerStore.getState();
    const myId = useAuthStore.getState().user?.id ?? '';
    const lines: RulerLine[] = [];
    if (state.local) lines.push({ points: state.local, color: 0xfacc15 });
    for (const ruler of Object.values(state.remote)) {
      if (ruler.userId === myId) continue;
      lines.push({ points: ruler.points, userName: ruler.userName, color: 0x60a5fa });
    }
    rendererRef.current?.setRulers(lines);
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushRulers();
    const unsub = useRulerStore.subscribe(pushRulers);
    const timer = window.setInterval(() => useRulerStore.getState().sweep(), 2000);
    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, [ready, pushRulers]);

  // Range rings follow the overlay toggle and the token it was armed on.
  const pushRangeRings = useCallback(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const overlay = useAttackStore.getState().overlay;
    const current = useSceneStore.getState().effectiveScene;
    const token = overlay ? useTokenStore.getState().tokens[overlay.tokenId] : undefined;
    if (!overlay || !current || !token) {
      renderer.setRangeRings(null, []);
      return;
    }
    const perPixel = metresPerPixel(current);
    if (perPixel <= 0) {
      renderer.setRangeRings(null, []);
      return;
    }
    const rings: RangeRing[] = [];
    CPRED_RANGE_BANDS.forEach((band, index) => {
      const dv = overlay.rangeDv[index];
      if (dv === null || dv === undefined) return;
      rings.push({ radiusPx: band.max / perPixel, label: `PT ${dv}` });
    });
    renderer.setRangeRings(tokenCentre(token, current), rings);
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushRangeRings();
    const unsubAttack = useAttackStore.subscribe(pushRangeRings);
    const unsubTokens = useTokenStore.subscribe(pushRangeRings);
    const unsubScene = useSceneStore.subscribe(pushRangeRings);
    return () => {
      unsubAttack();
      unsubTokens();
      unsubScene();
    };
  }, [ready, pushRangeRings]);

  // The fog mask is pushed straight to the renderer like the token layer —
  // recompositing a texture must not wait for a React render.
  const pushFog = useCallback(() => {
    const { fog, pending } = useFogStore.getState();
    rendererRef.current?.setFog(fog, pending, useAuthStore.getState().user?.role === ROLE_GM);
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushFog();
    const unsubFog = useFogStore.subscribe(pushFog);
    const unsubScene = useSceneStore.subscribe(pushFog);
    return () => {
      unsubFog();
      unsubScene();
    };
  }, [ready, scene, pushFog]);

  // Walls, doors and the field of view bypass React like the tokens do — a
  // recomposited cover must not wait for a render.
  const pushWalls = useCallback(() => {
    const state = useWallStore.getState();
    const isGmNow = useAuthStore.getState().user?.role === ROLE_GM;
    rendererRef.current?.setWalls(state.walls, clickableOpenings(state, isGmNow));
    const current = useSceneStore.getState().effectiveScene;
    // Only a player is covered: the GM sees the whole map and the walls on it.
    const active = !isGmNow && current?.visibility === 'dynamic';
    rendererRef.current?.setVision(state.polygons, active === true, useLightStore.getState().mask);
    rendererRef.current?.setFigureVision(isGmNow ? null : state.figurePolygons);
    // The memory of the map and the GM's overrides go into the same sheet, and
    // only a player has that sheet: for the GM the first is nothing to draw and
    // the second is drawn by the fog layer instead.
    rendererRef.current?.setExploration(isGmNow ? null : useExplorationStore.getState().mask);
    rendererRef.current?.setVisionOverrides(
      isGmNow ? [] : (useFogStore.getState().fog?.overrides ?? []),
    );
  }, []);

  // Cover goes to the renderer the same way and for the same reason (stage
  // 16c) — a car that has just been wrecked has to stop looking solid without
  // waiting for a React render.
  const pushCovers = useCallback(() => {
    rendererRef.current?.setCovers(useCoverStore.getState().covers);
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushCovers();
    return useCoverStore.subscribe(pushCovers);
  }, [ready, pushCovers]);

  // Auta na scenie pościgu (65b) z zajętymi fotelami — fotel zajmuje figura,
  // więc lista jedzie od nowa także po każdej zmianie figur. Od 65c kamera
  // gracza jedzie za autem, w którym siedzi jego figura — od 72d2 klatka po
  // klatce za autem takim, jakie widać (`setFollowedVehicle`). Od 72d2 także
  // dopiski pod podpisami (prędkość aut, prognoza przeszkód) i duch auta.
  useEffect(() => {
    if (!ready) return;
    const pushNotes = () => {
      const user = useAuthStore.getState().user;
      const scene = useSceneStore.getState().scene;
      const { vehicles, obstacles } = useChaseStore.getState();
      const tokens = Object.values(useTokenStore.getState().tokens);
      const viewer = chaseViewerVehicle(vehicles, tokens, user, scene?.chase.anchorId ?? null);
      rendererRef.current?.setChaseNotes(chaseMapNotes(scene, vehicles, obstacles, viewer));
    };
    const push = () => {
      const occupied = new Map<string, Set<number>>();
      const tokens = Object.values(useTokenStore.getState().tokens);
      for (const token of tokens) {
        const seat = token.vehicleSeat;
        if (!seat) continue;
        const taken = occupied.get(seat.sceneVehicleId) ?? new Set<number>();
        taken.add(seat.seat);
        occupied.set(seat.sceneVehicleId, taken);
      }
      const user = useAuthStore.getState().user;
      const vehicles = useChaseStore.getState().vehicles;
      rendererRef.current?.setChaseVehicles(vehicles, occupied, user?.role === ROLE_GM);
      const ridden =
        user && user.role !== ROLE_GM
          ? vehicles.find((vehicle) =>
              tokens.some(
                (token) =>
                  token.ownerId === user.id && token.vehicleSeat?.sceneVehicleId === vehicle.id,
              ),
            )
          : undefined;
      rendererRef.current?.setFollowedVehicle(ridden?.id ?? null);
      pushNotes();
    };
    push();
    rendererRef.current?.setChaseObstacles(useChaseStore.getState().obstacles);
    rendererRef.current?.setChaseGhost(useChaseStore.getState().ghost);
    const offChase = useChaseStore.subscribe((state, previous) => {
      if (state.ghost !== previous.ghost) rendererRef.current?.setChaseGhost(state.ghost);
      if (state.obstacles !== previous.obstacles) {
        rendererRef.current?.setChaseObstacles(state.obstacles);
        if (state.vehicles === previous.vehicles) pushNotes();
      }
      if (state.vehicles === previous.vehicles) return;
      push();
    });
    const offTokens = useTokenStore.subscribe((state, previous) => {
      if (state.tokens !== previous.tokens) push();
    });
    const offScene = useSceneStore.subscribe((state, previous) => {
      if (state.scene !== previous.scene) pushNotes();
    });
    return () => {
      offChase();
      offTokens();
      offScene();
    };
  }, [ready]);

  // Strefy bronione (26f) jadą tą samą drogą co osłony: rozbrojenie systemu ma
  // zgasić szrafirunek od razu, a nie po najbliższym renderze Reacta.
  // Ikona strefy (29.10) bierze się z wpisu kompendium, więc strefy jadą
  // ponownie także wtedy, gdy kompendium dojdzie po nich.
  const pushZones = useCallback(() => {
    const { zones } = useZoneStore.getState();
    const { entries } = useCompendiumStore.getState();
    const glyphs = new Map<number, TokenGlyph>();
    for (const zone of zones) {
      const entry = entries[zone.entryId];
      const glyph = entry && isNetDefenseEntry(entry) ? netDefenseGlyph(entry) : null;
      if (glyph) glyphs.set(zone.id, glyph);
    }
    rendererRef.current?.setZones(zones, glyphs);
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushZones();
    const offZones = useZoneStore.subscribe(pushZones);
    const offEntries = useCompendiumStore.subscribe((state, previous) => {
      if (state.entries !== previous.entries) pushZones();
    });
    return () => {
      offZones();
      offEntries();
    };
  }, [ready, pushZones]);

  // Smoke rides with the covers (stage 16h): a cloud the GM has just cleared
  // must stop shading the square before anybody rolls in it. The scene is a
  // dependency too — the square is measured in metres, so a grid change moves
  // its edges.
  const pushSmoke = useCallback(() => {
    rendererRef.current?.setSmoke(useSmokeStore.getState().smoke);
  }, []);

  // Termowizja (etap 75b): sygnatury, „?” po zgubionych i obwódki ciepła.
  // „?” gaśnie samo (koniec następnej rundy, poza walką 10 s), więc obok
  // subskrypcji chodzi sekundowy zegar — tylko gdy jakieś „?” wisi.
  useEffect(() => {
    if (!ready) return;
    const push = () => {
      const renderer = rendererRef.current;
      const current = useSceneStore.getState().effectiveScene;
      if (!renderer) return;
      const thermal = useThermalStore.getState();
      if (!current) {
        renderer.setThermal({ blips: [], ghosts: [], heat: [] });
        return;
      }
      const clock = {
        round: useCombatStore.getState().combat?.round ?? null,
        now: Date.now(),
      };
      const seen = Object.values(useTokenStore.getState().tokens)
        .filter((token) => token.sceneId === current.id)
        .map((token) => tokenCentre(token, current));
      const ghosts = liveThermalGhosts(thermal.ghosts, clock, seen, current.grid.sizePx);
      if (ghosts.length !== thermal.ghosts.length) {
        // Zgaszone „?” wypadają ze store — `setGhosts` wróci tu z krótszą listą.
        useThermalStore.getState().setGhosts(ghosts);
        return;
      }
      renderer.setThermal({ blips: thermal.blips, ghosts, heat: thermal.heat });
    };
    push();
    let inCombat = useCombatStore.getState().combat !== null;
    const offThermal = useThermalStore.subscribe(push);
    const offTokens = useTokenStore.subscribe(push);
    const offScene = useSceneStore.subscribe(push);
    const offCombat = useCombatStore.subscribe((state) => {
      const now = state.combat !== null;
      if (now !== inCombat) {
        inCombat = now;
        const thermal = useThermalStore.getState();
        if (thermal.ghosts.length > 0) {
          thermal.setGhosts(
            rebaseThermalGhosts(thermal.ghosts, {
              round: state.combat?.round ?? null,
              now: Date.now(),
            }),
          );
          return;
        }
      }
      push();
    });
    const timer = window.setInterval(() => {
      if (useThermalStore.getState().ghosts.length > 0) push();
    }, 1000);
    return () => {
      offThermal();
      offTokens();
      offScene();
      offCombat();
      window.clearInterval(timer);
    };
  }, [ready]);

  // Radar/Sonar (etap 79h1, G10): każdy nowy pik staje strzałką przy figurze;
  // gaśnie sam w warstwie mapy, magazyn tylko podaje nowe.
  useEffect(() => {
    if (!ready) return;
    const push = () => {
      const renderer = rendererRef.current;
      const current = useSceneStore.getState().effectiveScene;
      if (!renderer || !current) return;
      renderer.addRadarPings(
        useRadarStore.getState().pings.filter((ping) => ping.sceneId === current.id),
      );
    };
    push();
    return useRadarStore.subscribe(push);
  }, [ready]);

  // Trwałe cele (etap 50c): grot strzelca na cel i narożniki na celu
  // prowadzonej figury.
  useEffect(() => {
    if (!ready) return;
    const pushTargets = () => rendererRef.current?.setTargets(useTargetStore.getState().targets);
    pushTargets();
    return useTargetStore.subscribe(pushTargets);
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    pushSmoke();
    const unsubSmoke = useSmokeStore.subscribe(pushSmoke);
    const unsubScene = useSceneStore.subscribe(pushSmoke);
    return () => {
      unsubSmoke();
      unsubScene();
    };
  }, [ready, pushSmoke]);

  useEffect(() => {
    if (!ready) return;
    pushWalls();
    const unsubWalls = useWallStore.subscribe(pushWalls);
    const unsubScene = useSceneStore.subscribe(pushWalls);
    const unsubLight = useLightStore.subscribe(pushWalls);
    const unsubExploration = useExplorationStore.subscribe(pushWalls);
    const unsubFog = useFogStore.subscribe(pushWalls);
    return () => {
      unsubWalls();
      unsubScene();
      unsubLight();
      unsubExploration();
      unsubFog();
    };
  }, [ready, scene, pushWalls]);

  /**
   * Lamp handles (GM) and the coloured glow (everyone).
   *
   * The GM's glow is derived locally from the lamp list and the tokens' own
   * lights, because the GM never gets a `vision:sync` — they see everything, so
   * the server never runs a raycast for them. A player's glow comes off the wire
   * already filtered to the lamps they can see.
   */
  const pushLights = useCallback(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const current = useSceneStore.getState().effectiveScene;
    const state = useLightStore.getState();
    const isGmNow = useAuthStore.getState().user?.role === ROLE_GM;
    if (!current) {
      renderer.setLights([]);
      renderer.setGlows([]);
      return;
    }
    const reachPx = (light: { brightM: number; dimM: number }) =>
      metresToPixels(Math.max(light.brightM, light.dimM), current);

    const markers: LightMarker[] = isGmNow
      ? state.lights.map((light) => ({
          id: light.id,
          x: light.x,
          y: light.y,
          radiusPx: reachPx(light),
          color: light.color,
          enabled: light.enabled,
        }))
      : [];
    renderer.setLights(markers);

    if (!isGmNow) {
      renderer.setGlows(state.glows);
      return;
    }
    // The GM's own preview of the lighting: the lamps plus every torch that is
    // switched on. Only meaningful on a dark scene — on a lit one it would be a
    // wash of colour over a map that needs none.
    if (!current.dark || current.visibility !== 'dynamic') {
      renderer.setGlows([]);
      return;
    }
    // Walls clip the GM's glow the way the darkness cover clips a player's: a
    // lamp inside a sealed room must not pour light through its walls. The GM
    // holds the wall list, so the same raycast the server runs is available
    // here — and windows are not in the blocker set, so light goes through them
    // exactly as it does on the server.
    const segments = [
      ...blockingSegments(useWallStore.getState().walls),
      ...sceneBoundsSegments(current),
    ];
    const clipOf = (x: number, y: number, reach: number) =>
      reach > 0 ? computeVisionPolygon({ x, y }, segments, reach) : undefined;

    const glows: RenderGlow[] = [];
    for (const light of state.lights) {
      if (!light.enabled) continue;
      const reach = reachPx(light);
      glows.push({
        x: light.x,
        y: light.y,
        brightPx: metresToPixels(light.brightM, current),
        dimPx: metresToPixels(light.dimM, current),
        color: light.color,
        flicker: light.flicker,
        clip: clipOf(light.x, light.y, reach),
      });
    }
    for (const token of Object.values(useTokenStore.getState().tokens)) {
      const carried = token.light;
      if (!carried || !carried.on || token.sceneId !== current.id) continue;
      const centre = tokenCentre(token, current);
      glows.push({
        x: centre.x,
        y: centre.y,
        brightPx: metresToPixels(carried.brightM, current),
        dimPx: metresToPixels(carried.dimM, current),
        color: carried.color,
        flicker: carried.flicker,
        clip: clipOf(centre.x, centre.y, reachPx(carried)),
      });
    }
    renderer.setGlows(glows);
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushLights();
    const unsubLight = useLightStore.subscribe(pushLights);
    const unsubScene = useSceneStore.subscribe(pushLights);
    const unsubTokens = useTokenStore.subscribe(pushLights);
    return () => {
      unsubLight();
      unsubScene();
      unsubTokens();
    };
  }, [ready, scene, pushLights]);

  /**
   * Gniazda dostępowe (26b). Rysowane każdemu — serwer przysłał tylko te, które
   * ten widz może zobaczyć — a filtr po scenie jest tu dlatego, że store trzyma
   * listę oglądanej sceny, a MG bywa na podglądzie innej.
   */
  const pushAccessPoints = useCallback(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const current = useSceneStore.getState().effectiveScene;
    const points = useNetRunStore.getState().accessPoints;
    renderer.setAccessPoints(
      current
        ? points
            .filter((point) => point.sceneId === current.id)
            .map((point) => ({
              id: point.id,
              x: point.x,
              y: point.y,
              name: point.name,
              hidden: point.hidden,
              scanned: point.scanned === true,
            }))
        : [],
    );
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushAccessPoints();
    const unsubPoints = useNetRunStore.subscribe(pushAccessPoints);
    const unsubScene = useSceneStore.subscribe(pushAccessPoints);
    return () => {
      unsubPoints();
      unsubScene();
    };
  }, [ready, scene, pushAccessPoints]);

  const pushNotes = useCallback(() => {
    rendererRef.current?.setNotes(Object.values(useNoteStore.getState().notes));
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushNotes();
    return useNoteStore.subscribe(pushNotes);
  }, [ready, pushNotes]);

  // Drawings bypass React like the tokens do: the renderer diffs the store by
  // id, so a busy scene never re-renders the component tree.
  const pushDrawings = useCallback(() => {
    const current = useSceneStore.getState().effectiveScene;
    const all = sortedDrawings(useDrawingStore.getState().drawings);
    rendererRef.current?.setDrawings(
      current ? all.filter((drawing) => drawing.sceneId === current.id) : [],
    );
  }, []);

  useEffect(() => {
    if (!ready) return;
    pushDrawings();
    const unsubDrawings = useDrawingStore.subscribe(pushDrawings);
    const unsubScene = useSceneStore.subscribe(pushDrawings);
    return () => {
      unsubDrawings();
      unsubScene();
    };
  }, [ready, scene, pushDrawings]);

  // Keyboard: M ruler, R draw, G eraser, F fog, N note; Space drops a waypoint
  // mid-measurement, Esc puts the armed tool and the attack crosshair away.
  // Stage 16f added the combat keys — Tab for the next figure, E for the end
  // of a turn — to *this* listener rather than to one of
  // its own, so the order in which two keys claim the same press stays written
  // down in a single place.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      // A window marked `data-owns-keys` (creator and sheet, naprawa 2b) keeps
      // what is pressed on its buttons: Tab walks the window instead of cycling
      // figures, Delete does not remove the selected lamp. The mark is about
      // where the focus is, not whether a window is open — a click on the map
      // gives every key back.
      if (target?.closest('[data-owns-keys]')) return;
      const tools = useMapToolStore.getState();
      // A one-letter shortcut must not fire while a map dialog is waiting for
      // words. Focus alone is not a reliable guard: a click anywhere outside
      // the field puts it back on the body, and the next keystroke would then
      // change tools under an open editor instead of typing into it.
      // Wyłącznie karta **notatki**, nie każda karta obiektu. Otwarta karta
      // ściany czy lampy nie może zabierać klawiszy narzędzi — MG stawia lampy
      // seriami i przełącza się między warstwami z kartą na wierzchu (błąd
      // znaleziony przy oględzinach 24.08: po otwarciu karty `O` przestawało
      // przełączać na osłony i dorysowywało ścianę).
      const card = useSceneCardStore.getState();
      const typing =
        useDrawingStore.getState().textDraft !== null ||
        card.noteDraft !== null ||
        card.open?.kind === 'note';
      if (typing && event.key !== 'Escape') return;
      // Combat keys first: Tab and E are pressed every round, and neither
      // collides with a map tool. Cyfry `1`–`9` paska akcji zniknęły 11.11.2026
      // (decyzja MG: nikt ich nie używał) — broń i akcje bierze się klikiem.
      if (event.key === 'Tab') {
        // The browser's own focus ring would otherwise walk the side panel.
        event.preventDefault();
        // Cycling starts from the figure on screen, not from the steered one:
        // with the rail defaulting to the player's own token, the first Tab has
        // to move on from what they are already looking at rather than restart
        // the list from its beginning.
        const next = nextSteerableToken(hudFocusTokenId());
        rendererRef.current?.setSelection(next);
        return;
      }
      // `T` nad figurą — trwały cel prowadzonej figury (etap 50c, wzorem
      // Foundry). Litera była wolna: żadne narzędzie mapy jej nie bierze.
      if ((event.key === 't' || event.key === 'T') && !event.ctrlKey && !event.metaKey) {
        const hovered = rendererRef.current?.tokenUnderPointer() ?? null;
        if (hovered) toggleTarget(hovered);
        return;
      }
      if (event.key === 'e' || event.key === 'E') {
        // The server re-checks whose turn it is; this only refuses the press
        // that obviously belongs to somebody else, so the key is not a way to
        // step a stranger's turn.
        const combat = useCombatStore.getState().combat;
        const user = useAuthStore.getState().user;
        if (!combat) return;
        if (isGm || myActiveCombatant(combat, user?.id ?? null)) void nextCombatTurn();
        return;
      }
      // Cofanie usunięcia (27k). Przed tabelą narzędzi, bo `Ctrl+Z` nie może
      // przejść przez wyszukiwanie po samej literze — a i tak żaden klawisz
      // narzędzia nie chce modyfikatora.
      if ((event.ctrlKey || event.metaKey) && (event.key === 'z' || event.key === 'Z')) {
        const current = useSceneStore.getState().effectiveScene;
        if (!current) return;
        event.preventDefault();
        void undoSceneDelete(current.id).then((ack) => {
          if (ack.ok && ack.data) notifyInfo(ack.data.note, { topic: 'scene' });
          else notifyRefusal('scene', undoErrorText(ack.ok ? undefined : ack.error));
        });
        return;
      }
      // `Ctrl+A` — wszystkie figury, którymi ten widz może sterować (etap 35).
      // U MG jest to cała scena, u gracza wyłącznie jego własne: filtr siedzi
      // w rendererze, bo to on ma `movableTokens`, i jest dokładnie ten sam,
      // którym sieje ramka.
      if ((event.ctrlKey || event.metaKey) && (event.key === 'a' || event.key === 'A')) {
        event.preventDefault();
        rendererRef.current?.selectAllSteerable();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // Kasowanie zaznaczonego obiektu scenerii (27k). `Backspace` obok
      // `Delete`, bo na laptopie bez bloku numerycznego to ten sam gest.
      // Figur to **nie** dotyczy — świadome odstępstwo od Foundry: id żetonu
      // noszą inicjatywa i runy Sieci, a klik obok niego jest rozkazem marszu.
      if (event.key === 'Delete' || event.key === 'Backspace') {
        const selected = useSceneSelectionStore.getState().selected;
        if (!selected) return;
        event.preventDefault();
        void removeSceneObject(selected);
        return;
      }
      // Narzędzia mapy idą z `MAP_TOOL_KEYS` (27f), a nie z drabinki `if`-ów:
      // tę samą tabelę czyta okno pomocy `?`, więc lista skrótów nie ma jak
      // rozjechać się z tym, co klawisze naprawdę robią.
      const binding = MAP_TOOL_KEYS.find((entry) => entry.key === event.key.toLowerCase());
      if (binding) {
        if (!binding.gmOnly || isGm) tools.toggleTool(binding.tool);
        return;
      }
      // Enter closes the wall chain being traced, the way it ends a polygon in
      // any drawing program; the last corner clicked twice does the same.
      if (event.key === 'Enter' && tools.tool === 'wall') {
        rendererRef.current?.finishWallChain();
        return;
      }
      if (event.key === ' ' && useRulerStore.getState().local) {
        event.preventDefault();
        rendererRef.current?.addRulerWaypoint();
        return;
      }
      // Escape is a ladder, not a switch (stage 16f): one rung per press, most
      // recent commitment first. „Never mind" should undo the last thing you
      // did, and a key that dropped everything at once would cost the selection
      // every time somebody meant to lower a weapon.
      if (event.key === 'Escape') {
        const renderer = rendererRef.current;
        const hud = useHudStore.getState();
        if (renderer?.isMarching()) {
          renderer.interruptWalk('Marsz przerwany.');
          return;
        }
        // Etap 52: wskazany, niepotwierdzony cel marszu schodzi pierwszy.
        if (renderer?.cancelWalkTarget()) return;
        if (useAnimalTurnStore.getState().picking) {
          useAnimalTurnStore.getState().stopPicking();
          return;
        }
        if (useAttackStore.getState().targeting) {
          useAttackStore.getState().disarm();
          return;
        }
        if (hud.form) {
          hud.setForm(null);
          return;
        }
        // Skok w ręku schodzi przed bronią: wzięło się go później.
        if (hud.jump) {
          disarmJump();
          return;
        }
        if (hud.activeWeapon) {
          hud.setActiveWeapon(null);
          return;
        }
        if (useDrawingStore.getState().textDraft) {
          useDrawingStore.getState().setTextDraft(null);
          return;
        }
        // The first Esc drops the chain being traced, the second puts the tool
        // away — otherwise one mis-click would cost the whole floor plan, and
        // an Esc that only ever cancelled would leave no way out of the tool.
        if (tools.tool === 'wall' && renderer?.cancelWallChain()) return;
        // The cover tool gets the same two-step treatment (stage 16c): the
        // first Esc drops the rectangle being dragged out, the second the tool.
        if (tools.tool === 'cover' && renderer?.cancelCoverRect()) return;
        // Szczebel z 27l: otwarta karta schodzi **przed** zaznaczeniem. Karta
        // jest ostatnią rzeczą, którą się otworzyło, a `Esc` znaczy „cofnij to,
        // co przed chwilą" — zdjęcie razem z nią obrysu kosztowałoby drugie
        // kliknięcie w ten sam kamień.
        if (useSceneCardStore.getState().open || useSceneCardStore.getState().noteDraft) {
          useSceneCardStore.getState().close();
          return;
        }
        // Szczebel z 27k: zaznaczony obiekt schodzi **przed** narzędziem.
        // Odwrotna kolejność zabierałaby warstwę razem z zaznaczeniem, więc
        // „nie ten kamień" kosztowałoby ponowne wciśnięcie klawisza narzędzia.
        if (useSceneSelectionStore.getState().selected) {
          useSceneSelectionStore.getState().select(null);
          return;
        }
        // Szczebel z 35: zaznaczenie grupowe schodzi **przed** narzędziem i
        // przed pojedynczą figurą. Sześć obwódek jest najświeższą rzeczą, którą
        // się zrobiło, a `Esc` cofa najświeższą — i zdejmowanie ich razem
        // z narzędziem kosztowałoby ponowne wejście w warstwę.
        if (useSelectionStore.getState().groupIds.length > 0) {
          useSelectionStore.getState().clearGroup();
          return;
        }
        if (tools.tool !== 'pointer') {
          tools.setTool('pointer');
          return;
        }
        // The last rung empties the rail too — same „never mind" as a right
        // click on bare map, and the only way to a blank panel on purpose.
        renderer?.setSelection(null, 'dismiss');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isGm]);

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
