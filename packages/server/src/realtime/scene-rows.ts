import type { ChaseSettings, SceneView } from '@vtt/shared';
import {
  chaseEffectiveLanes,
  chaseRoadByUrl,
  isAmbiencePreset,
  isChaseDirection,
  isChaseRole,
  isPlayerMoveMode,
  isSceneKind,
  isSceneVisibility,
} from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { Scene } from '../generated/prisma/client.js';
import { chaseRaceWaitView } from './chase-offstage.js';
import { RealtimeError } from './registry.js';

/**
 * Wiersz sceny i jego widok (etap 92i) — samo czytanie, bez rozsyłania i bez
 * importów z reszty stołu, więc sięga tu każdy moduł. Zmiany sceny i rozgłoszenia
 * stoją w `scenes.ts`.
 */

export function toSceneView(scene: Scene): SceneView {
  return {
    id: scene.id,
    name: scene.name,
    active: scene.active,
    background:
      scene.backgroundUrl && scene.backgroundWidth && scene.backgroundHeight
        ? {
            url: scene.backgroundUrl,
            width: scene.backgroundWidth,
            height: scene.backgroundHeight,
          }
        : null,
    width: scene.width,
    height: scene.height,
    gridMode: scene.gridMode === 'gridless' ? 'gridless' : 'grid',
    grid: {
      sizePx: scene.gridSizePx,
      offsetX: scene.gridOffsetX,
      offsetY: scene.gridOffsetY,
      color: scene.gridColor,
      alpha: scene.gridAlpha,
      visible: scene.gridVisible,
      players: scene.gridPlayers,
    },
    metersPerSquare: scene.metersPerSquare,
    // A row written before stage 18a, or edited by hand, must never fall
    // through to „open" — an unreadable mode is treated as hand-painted fog,
    // the setting that hides rather than reveals.
    visibility: isSceneVisibility(scene.visibility) ? scene.visibility : 'fog',
    dark: scene.dark,
    darkSightM: scene.darkSightM,
    explore: scene.explore,
    partySight: scene.partySight,
    // Ruch graczy (etap 45) — jedzie też do graczy, bo to ich klient ma nie
    // podnosić figury, liczyć pulę i umieć powiedzieć, dlaczego. Nieczytelna
    // wartość to „stop": zatrzymuje, zamiast puszczać.
    playerMove: isPlayerMoveMode(scene.playerMove) ? scene.playerMove : 'stop',
    ambience: isAmbiencePreset(scene.ambience) ? scene.ambience : 'none',
    // Miejsce startu drużyny (11.09): para kolumn albo nic. Jedzie też do
    // graczy — to ich kamera je czyta, gdy nie mają jeszcze figury na mapie.
    spawn:
      scene.spawnX !== null && scene.spawnY !== null ? { x: scene.spawnX, y: scene.spawnY } : null,
    kind: isSceneKind(scene.kind) ? scene.kind : 'map',
    chase: chaseSettingsOf(scene),
  };
}

/** Ustawienia pościgu z wiersza sceny (etap 65b); nieczytelne pola — domyślne. */
export function chaseSettingsOf(scene: Scene): ChaseSettings {
  const direction = isChaseDirection(scene.chaseDirection) ? scene.chaseDirection : 'right';
  const road =
    scene.chaseRoadFrom !== null &&
    scene.chaseRoadTo !== null &&
    scene.chaseRoadTo > scene.chaseRoadFrom
      ? { from: scene.chaseRoadFrom, to: scene.chaseRoadTo }
      : null;
  // Etap 72: liczba pasów wpisana przez MG albo z drogi (wbudowana niesie
  // własną, własna mapa — z szerokości jezdni). Wbudowana droga ma pasy
  // namalowane, więc liczba MG jej nie zmienia (72f1).
  const lanesFromRoad = scene.chaseLanes === null;
  const lanes = chaseEffectiveLanes(
    scene.backgroundUrl,
    { direction, road, lanes: scene.chaseLanes ?? 1, lanesFromRoad },
    scene,
  );
  return {
    direction,
    tempo: scene.chaseTempo,
    running: scene.chaseRunning,
    road,
    lanes,
    lanesFromRoad: lanesFromRoad || chaseRoadByUrl(scene.backgroundUrl) !== null,
    role: isChaseRole(scene.chaseRole) ? scene.chaseRole : 'pursue',
    anchorId: scene.chaseAnchorId,
    pursuitSpeed: scene.chasePursuitSpeed,
    shiftSq: scene.chaseShiftSq,
    race: chaseRaceWaitView(scene),
    autopilot: scene.chaseAutopilot,
  };
}

export async function getActiveScene(
  prisma: PrismaClient,
  campaignId: string,
): Promise<Scene | null> {
  return prisma.scene.findFirst({ where: { campaignId, active: true } });
}

export async function getSceneById(prisma: PrismaClient, sceneId: string): Promise<Scene | null> {
  return prisma.scene.findUnique({ where: { id: sceneId } });
}

export async function requireCampaignScene(
  prisma: PrismaClient,
  campaignId: string,
  sceneId: unknown,
): Promise<Scene> {
  if (typeof sceneId !== 'string' || sceneId.length === 0) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const scene = await getSceneById(prisma, sceneId);
  if (!scene || scene.campaignId !== campaignId) throw new RealtimeError('SCENE_NOT_FOUND');
  return scene;
}
