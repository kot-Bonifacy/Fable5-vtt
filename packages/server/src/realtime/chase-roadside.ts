import { chaseRoadsideStep, type CombatActionLogEntry, type SessionUser } from '@vtt/shared';
import type { Scene } from '../generated/prisma/client.js';
import { chaseGeometry } from './chase-rows.js';
import { logGmAction } from './combat-log.js';
import type { CombatRow } from './combat-rows.js';
import { clearGrapplesOf } from './grapple-state.js';
import type { RealtimeDeps } from './registry.js';
import { emitSmoke } from './smoke.js';
import { emitSceneTokensToPlayers, emitTokensById } from './tokens/emit.js';

/**
 * Co stoi na jezdni pościgu, a nie w aucie, zostaje w tyle (28.11.2026,
 * zlecenie MG): figura piesza — także pojemnik, urządzenie, ciało, ktoś, kto
 * wysiadł albo spadł z motocykla — i chmura dymu stoją na asfalcie, więc jadą
 * z nim w tył kadru o tyle samo co przeszkody. Do tego dnia stały w miejscu
 * na mapie, czyli na ekranie jechały razem z autem drużyny.
 *
 * - W walce: raz na początku rundy (`startChaseRound`) — sztywne przesunięcie
 *   kadru plus droga rundy (`chaseObstacleDriftSquares` prędkości pościgu).
 * - Poza walką: co krok zegara (`chase-coast.ts`), tempem bieżni — jak
 *   zatrzymane auta.
 *
 * Auta figura przenika (decyzja MG 28.11 — potrącenia pieszego nie ma).
 * Figura, która cała wyjechała za tylną krawędź, znika graczom (`hidden`),
 * schodzi z kolejki walki, a MG dostaje wiersz „Zostaje w tyle” (tylko on —
 * nazwa ukrytej figury nie może wyciec). Taka figura dalej nie jedzie; MG
 * odkrywa ją i stawia z powrotem ręką. Chmura za tylną krawędzią znika.
 *
 * Zwraca, czy coś się ruszyło, i czy z kolejki zdjęto figury.
 */
export async function driftRoadside(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  /** Kratki ze znakiem jak w `chaseShiftAlong` — ujemne jadą w tył kadru. */
  squares: number,
  user: SessionUser,
  combat: CombatRow | null,
): Promise<{ moved: boolean; leftQueue: boolean }> {
  if (squares === 0) return { moved: false, leftQueue: false };
  const prisma = deps.ctx.prisma;
  const { settings, frame } = chaseGeometry(scene);
  const grid = scene.gridSizePx;

  const tokens = await prisma.token.findMany({
    where: { sceneId: scene.id, sceneVehicleId: null },
    orderBy: { createdAt: 'asc' },
  });
  const moved: string[] = [];
  const behind: { id: string; name: string }[] = [];
  for (const token of tokens) {
    const half = (token.size * grid) / 2;
    const step = chaseRoadsideStep(
      { x: token.x + half, y: token.y + half },
      token.size,
      settings.direction,
      squares,
      frame,
    );
    if (!step) continue;
    await prisma.token.update({
      where: { id: token.id },
      data: {
        x: step.centre.x - half,
        y: step.centre.y - half,
        ...(step.behind ? { hidden: true } : {}),
      },
    });
    moved.push(token.id);
    if (step.behind) behind.push({ id: token.id, name: token.name });
  }

  let smokeMoved = false;
  const clouds = await prisma.smoke.findMany({ where: { sceneId: scene.id } });
  for (const cloud of clouds) {
    const sideSq = cloud.sideM / Math.max(scene.metersPerSquare, 0.01);
    const step = chaseRoadsideStep(cloud, sideSq, settings.direction, squares, frame);
    if (!step) continue;
    smokeMoved = true;
    if (step.behind) await prisma.smoke.delete({ where: { id: cloud.id } });
    else await prisma.smoke.update({ where: { id: cloud.id }, data: step.centre });
  }

  let leftQueue = false;
  if (combat && behind.length > 0) {
    const gone = new Set(behind.map((entry) => entry.id));
    for (const combatant of combat.combatants) {
      if (combatant.tokenId === null || !gone.has(combatant.tokenId)) continue;
      await clearGrapplesOf(deps, campaignId, combat, combatant);
      await prisma.combatant.deleteMany({ where: { id: combatant.id } });
      leftQueue = true;
    }
  }

  await emitTokensById(deps, campaignId, moved, { moved: true });
  // Ukryta figura idzie wyżej tylko do MG — graczom znika z nowej listy.
  if (behind.length > 0) await emitSceneTokensToPlayers(deps, campaignId, scene);
  if (smokeMoved) await emitSmoke(deps, campaignId, scene);
  for (const entry of behind) {
    const line: CombatActionLogEntry = {
      combatantId: '',
      actorName: entry.name,
      actionId: 'chase-behind',
      actionName: 'Zostaje w tyle',
      note: 'zostaje na jezdni — figura ukryta',
    };
    await logGmAction(deps, campaignId, user, line);
  }
  return { moved: moved.length > 0 || smokeMoved, leftQueue };
}
