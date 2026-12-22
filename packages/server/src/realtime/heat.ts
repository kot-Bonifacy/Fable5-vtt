import {
  hotUntilAfterShot,
  hotUntilAfterWreck,
  isMachineGlyph,
  raiseHotUntil,
  sanitizeTokenGlyph,
} from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { Scene, Token } from '../generated/prisma/client.js';
import type { RealtimeDeps } from './registry.js';
import { emitThermalToPlayers } from './thermal.js';

/**
 * Gorące ślady termowizji (etap 75c) — rdzeń, bez systemu gry: runda walki
 * i PW figury. Strzał z broni palnej podgrzewa strzelca do końca następnej
 * rundy, a maszyna zniszczona do 0 PW zostaje gorącym wrakiem
 * (`Token.hotUntilRound`; jak długo i co potem — `heatOfToken` w `shared`).
 * Czy broń grzeje, mówi system (`cpredShotHeatsShooter`) i woła stąd
 * `heatAfterShot`.
 *
 * Ślad żyje w rundach jednej walki: poza walką nic nie zapisuje, a początek
 * i koniec walki czyszczą go na scenie (`clearSceneHeat`). Każda zmiana idzie
 * do posiadaczy termowizji tą samą drogą, co reszta jej obrazu.
 */

/** Runda walki na scenie albo `null`, gdy walki nie ma. */
async function sceneRound(prisma: PrismaClient, sceneId: string): Promise<number | null> {
  const combat = await prisma.combat.findUnique({ where: { sceneId }, select: { round: true } });
  return combat?.round ?? null;
}

async function raiseHeat(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  token: Pick<Token, 'id' | 'hotUntilRound'>,
  until: (round: number) => number,
): Promise<void> {
  const round = await sceneRound(deps.ctx.prisma, scene.id);
  if (round === null) return;
  const next = raiseHotUntil(token.hotUntilRound, until(round));
  if (next === token.hotUntilRound) return;
  await deps.ctx.prisma.token.update({ where: { id: token.id }, data: { hotUntilRound: next } });
  await emitThermalToPlayers(deps, campaignId, scene);
}

/** Strzał z broni, która grzeje (system już to rozstrzygnął): strzelec gorący. */
export async function heatAfterShot(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  shooter: Pick<Token, 'id' | 'hotUntilRound'>,
): Promise<void> {
  // Wiersz z bazy, nie z początku ataku — wieżyczka mogła paść w tym samym rzucie.
  const fresh = await deps.ctx.prisma.token.findUnique({
    where: { id: shooter.id },
    select: { id: true, hotUntilRound: true },
  });
  if (!fresh) return;
  await raiseHeat(deps, campaignId, scene, fresh, hotUntilAfterShot);
}

/**
 * Trafienie zeszło z PW: maszyna, która właśnie spadła do zera, jest świeżym
 * wrakiem. Woła to jedyne ujście obrażeń figury (`landDamageOnFigure`), więc
 * wrakiem robi ją kula, granat, ogień i strefa — a nie ręka MG w polu PW.
 */
export async function heatAfterWreck(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  token: Pick<Token, 'id' | 'glyph'>,
  hp: { before: number; after: number } | undefined,
): Promise<void> {
  if (!hp || hp.before <= 0 || hp.after > 0) return;
  if (!isMachineGlyph(sanitizeTokenGlyph(token.glyph))) return;
  const fresh = await deps.ctx.prisma.token.findUnique({
    where: { id: token.id },
    select: { id: true, hotUntilRound: true },
  });
  if (!fresh) return;
  await raiseHeat(deps, campaignId, scene, fresh, hotUntilAfterWreck);
}

/**
 * Początek albo koniec walki: ślady z poprzedniej liczyły jej rundy, więc
 * gasną wszystkie naraz. Zwraca, czy coś zgasło — wtedy wołający odświeża
 * termowizję (`emitThermalToPlayers`).
 */
export async function clearSceneHeat(prisma: PrismaClient, sceneId: string): Promise<boolean> {
  const { count } = await prisma.token.updateMany({
    where: { sceneId, hotUntilRound: { not: null } },
    data: { hotUntilRound: null },
  });
  return count > 0;
}

/** `clearSceneHeat` z odświeżeniem obrazu termowizji graczy. */
export async function clearSceneHeatAndEmit(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
): Promise<void> {
  if (await clearSceneHeat(deps.ctx.prisma, scene.id)) {
    await emitThermalToPlayers(deps, campaignId, scene);
  }
}

/**
 * Nowa runda: ślady stygną o stopień. Liczy się tylko na scenie, na której
 * jakaś figura ma ślad — reszta walk nie płaci za nic poza jednym zapytaniem.
 */
export async function refreshHeatOnRoundChange(deps: RealtimeDeps, sceneId: string): Promise<void> {
  const traced = await deps.ctx.prisma.token.count({
    where: { sceneId, hotUntilRound: { not: null } },
  });
  if (traced === 0) return;
  const scene = await deps.ctx.prisma.scene.findUnique({ where: { id: sceneId } });
  if (!scene) return;
  await emitThermalToPlayers(deps, scene.campaignId, scene);
}
