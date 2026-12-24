import type { CpredNetArchitecture, SessionUser } from '@vtt/shared';
import type { Scene, Token } from '../generated/prisma/client.js';
import type { FullRunState } from './netice.js';
import { architectureOf, controlsRun, loadRunRow, readFullRun } from './netrun-io.js';
import { RealtimeError, type RealtimeDeps } from './registry.js';
import { requireCampaignToken } from './token-rows.js';

/**
 * Włam wczytany do jednego zdarzenia Sieci (etap 92p): kto, w której Architekturze,
 * na którym piętrze. Pod walką w Sieci, Demonami i urządzeniami.
 */

export interface LoadedRun {
  row: NonNullable<Awaited<ReturnType<typeof loadRunRow>>>;
  architecture: CpredNetArchitecture;
  state: FullRunState;
  scene: Scene;
  token: Token;
}

export async function requireRun(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  runId: unknown,
): Promise<LoadedRun> {
  if (typeof runId !== 'string' || runId.length === 0) throw new RealtimeError('BAD_REQUEST');
  const row = await loadRunRow(deps.ctx.prisma, campaignId, runId);
  if (!row) throw new RealtimeError('NET_NOT_JACKED');
  if (!controlsRun(row, user)) throw new RealtimeError('FORBIDDEN');
  return loadedRunOf(deps, campaignId, row);
}

/**
 * The same run with nobody's hand on it — the defence's automat (stage 70e)
 * acts on a run because something happened in it, not because somebody asked.
 * Null when the run is gone (an emergency jack-out a step earlier).
 */
export async function loadRun(
  deps: RealtimeDeps,
  campaignId: string,
  runId: string,
): Promise<LoadedRun | null> {
  const row = await loadRunRow(deps.ctx.prisma, campaignId, runId);
  return row ? loadedRunOf(deps, campaignId, row) : null;
}

async function loadedRunOf(
  deps: RealtimeDeps,
  campaignId: string,
  row: LoadedRun['row'],
): Promise<LoadedRun> {
  const architecture = architectureOf(row.architecture);
  const state = readFullRun(row.data);
  if (!architecture || !state) throw new RealtimeError('ARCHITECTURE_NOT_FOUND');
  const { scene, token } = await requireCampaignToken(deps.ctx.prisma, campaignId, row.tokenId);
  return { row, architecture, state, scene, token };
}

/** The round a fight is in, or null when nobody started one. */
export async function roundOfScene(deps: RealtimeDeps, sceneId: string): Promise<number | null> {
  const combat = await deps.ctx.prisma.combat.findUnique({
    where: { sceneId },
    select: { round: true },
  });
  return combat && combat.round > 0 ? combat.round : null;
}
