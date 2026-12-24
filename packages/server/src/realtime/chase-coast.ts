import {
  CHASE_COAST_TICK_MS,
  CHASE_MOVE_PER_SQUARE,
  CHASE_ROUND_SECONDS,
  chaseFrameTempo,
  chaseOffscreen,
  chaseShiftAlong,
  type CombatActionLogEntry,
  type SceneVehicleStatus,
} from '@vtt/shared';
import { toSessionUser } from '../auth/sessions.js';
import { campaignGmUser } from './campaign-gm.js';
import { carryPassengers } from './chase.js';
import { provideChaseAfterEmit } from './chase-crew.js';
import { driftRoadside } from './chase-roadside.js';
import { placedOnScene, chaseBodyOf, chaseGeometry, seatedOnScene } from './chase-rows.js';
import { emitChase, sceneMotion } from './chase-view.js';
import { logSpentAction } from './combat-log.js';
import { loadCombat } from './combat-rows.js';
import type { RealtimeDeps } from './registry.js';
import { emitSceneTokensToPlayers, emitTokensById } from './tokens/emit.js';

/**
 * Zatrzymane auto poza walką zostaje w tyle za autem drużyny (24.11.2026,
 * decyzja MG): póki droga jedzie (`chaseFrameTempo` > 0 — jedzie auto graczy),
 * auto o prędkości 0 (zgaszony silnik, bez kierowcy, wrak) stoi na asfalcie,
 * więc jedzie z nim w tył kadru tempem bieżni, a za tylną krawędzią odpada
 * jako „Zostaje w tyle”. Tym samym krokiem jadą figury piesze i dym na jezdni
 * (`driftRoadside`, 28.11). W walce tę robotę robi początek rundy
 * (`startChaseRound`), więc tu walka niczego nie rusza.
 *
 * Serwer nie ma zegara pościgu — krok co `CHASE_COAST_TICK_MS` planuje hak po
 * każdym `emitChase` (zmiana silnika, fotela, prędkości). Krok, który nie ma
 * czego przesunąć, niczego nie rozsyła i sam się nie ponawia.
 */

const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** Planuje jeden krok zostawania w tyle tej sceny (kolejne planuje rozesłanie aut). */
export function scheduleChaseCoast(deps: RealtimeDeps, campaignId: string, sceneId: string): void {
  if (timers.has(sceneId)) return;
  const timer = setTimeout(() => {
    timers.delete(sceneId);
    coastStoppedVehicles(deps, campaignId, sceneId).catch((error: unknown) => {
      deps.log.error({ err: error, sceneId }, 'chase coast tick failed');
    });
  }, CHASE_COAST_TICK_MS);
  timer.unref?.();
  timers.set(sceneId, timer);
}

/** Zatrzymuje kroki wszystkich scen (zamknięcie serwera, testy). */
export function stopChaseCoast(): void {
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
}

/**
 * Jeden krok: zatrzymane auta, figury piesze i dym w kadrze jadą w tył o drogę
 * bieżni z tego kroku.
 * Zwraca, czy coś się ruszyło.
 */
export async function coastStoppedVehicles(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string,
  seconds = CHASE_COAST_TICK_MS / 1000,
): Promise<boolean> {
  const prisma = deps.ctx.prisma;
  const scene = await prisma.scene.findUnique({ where: { id: sceneId } });
  if (!scene || scene.kind !== 'chase' || scene.campaignId !== campaignId) return false;
  if (scene.chasePursuitSpeed !== null || (await loadCombat(prisma, sceneId))) return false;
  const { settings, frame } = chaseGeometry(scene);
  if (!settings.running) return false;
  const rows = (await placedOnScene(prisma, sceneId)).filter(
    (row) => row.status === 'racing' || row.status === 'wrecked',
  );
  if (rows.length === 0) return false;
  const motions = sceneMotion(rows, await seatedOnScene(prisma, rows), scene);
  const tempo = chaseFrameTempo(
    settings.tempo,
    rows.map((row) => ({
      status: row.status as SceneVehicleStatus,
      ...motions.get(row.id)!,
    })),
  );
  if (tempo <= 0) return false;
  const stopped = rows.filter((row) => motions.get(row.id)!.speed <= 0);

  // Droga bieżni w tym kroku — ta sama miara co `chaseScrollSpeed` u klienta.
  const squares = (tempo / CHASE_MOVE_PER_SQUARE) * (seconds / CHASE_ROUND_SECONDS);
  // Figury piesze i dym na jezdni jadą z nią tak samo (28.11.2026, MG).
  const gm = await campaignGmUser(prisma, campaignId);
  const roadside = gm
    ? await driftRoadside(deps, campaignId, scene, -squares, toSessionUser(gm), null)
    : { moved: false };
  if (stopped.length === 0) {
    // Nic z aut się nie ruszyło, ale krok trzeba ponowić, póki ktoś stoi na drodze.
    if (roadside.moved) scheduleChaseCoast(deps, campaignId, sceneId);
    return roadside.moved;
  }
  const tokensMoved: string[] = [];
  const dropped: { id: string; name: string }[] = [];
  for (const row of stopped) {
    const to = chaseShiftAlong(row, settings.direction, -squares, scene.gridSizePx);
    const off = chaseOffscreen(to, chaseBodyOf(row.vehicle), settings.direction, frame);
    const updated = await prisma.sceneVehicle.update({
      where: { id: row.id },
      data: {
        x: to.x,
        y: to.y,
        ...(off === 'behind' ? { status: 'behind', blockingId: null, lostControl: false } : {}),
      },
    });
    if (off === 'behind') {
      await prisma.sceneVehicle.updateMany({
        where: { sceneId, blockingId: row.id },
        data: { blockingId: null },
      });
      dropped.push({ id: row.id, name: row.vehicle.name });
    }
    tokensMoved.push(
      ...(await carryPassengers(prisma, scene, { ...updated, vehicle: row.vehicle })),
    );
  }
  await emitTokensById(deps, campaignId, tokensMoved, { moved: true });
  if (dropped.length > 0) {
    // Załoga auta, które odpadło, znika graczom razem z autem (66c).
    await emitSceneTokensToPlayers(deps, campaignId, scene);
    if (gm) {
      for (const entry of dropped) {
        const line: CombatActionLogEntry = {
          combatantId: '',
          actorName: entry.name,
          actionId: 'chase-behind',
          actionName: 'Zostaje w tyle',
          note: 'odpada z pościgu',
        };
        await logSpentAction(deps, campaignId, toSessionUser(gm), line);
      }
    }
  }
  await emitChase(deps, campaignId, sceneId);
  return true;
}

provideChaseAfterEmit(scheduleChaseCoast);
