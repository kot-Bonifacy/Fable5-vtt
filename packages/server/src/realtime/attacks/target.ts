import type { CoverView, ScenePoint, planCpredAttack } from '@vtt/shared';
import {
  ROLE_GM,
  distanceToCover,
  metresBetween,
  metresBetweenTokens,
  metresForRules,
  metresPerPixel,
  nearestPointOfCover,
  parseCharacterData,
  passiveEvasionDv,
  reachMetresBetweenTokens,
  tokenCentre,
  tokenHiddenFrom,
  tokenTableName,
} from '@vtt/shared';
import type { Scene, Token } from '../../generated/prisma/client.js';
import { sheetForRoll } from '../../sheets.js';
import { requireScenePoint } from '../areas.js';
import { toCoverView } from '../covers-io.js';
import { RealtimeError, type RealtimeDeps } from '../registry.js';
import { toSceneView } from '../scene-rows.js';
import {
  fetchSceneTokensFor,
  isContainerToken,
  requireCampaignToken,
  toTokenView,
} from '../token-rows.js';
import { requireTargetVehicle, vehicleAimPoint, vehicleAttackTarget } from '../vehicle-targets.js';
import { requireAttackerScene } from './shooter.js';
import type { AttackAsk, Shot } from './shot.js';

/**
 * W co idzie atak (etap 92j): figura, osłona (16c), pole (16d) albo auto na
 * scenie pościgu i szyba jego burty (65d1). Wszystkie cztery kończą w tym samym
 * planerze — różnią się tylko tym, skąd bierze się nazwa, odległość i obrona.
 */
export type AttackTarget = { scene: Scene } & (
  | { kind: 'token'; token: Token }
  | { kind: 'cover'; cover: CoverView }
  | { kind: 'vehicle'; vehicle: Awaited<ReturnType<typeof requireTargetVehicle>> }
  | { kind: 'point' }
);

/** Name of a target that is a patch of ground rather than somebody (stage 16d). */
const POINT_TARGET_NAME = 'wybrane pole';

export async function resolveTarget(ask: AttackAsk): Promise<AttackTarget> {
  const { deps, campaignId, user, payload } = ask;
  if (payload?.targetPoint !== undefined) {
    // A point has no scene of its own, so the attacker's supplies it.
    const scene = await requireAttackerScene(
      deps,
      campaignId,
      ask.character,
      payload.attackerTokenId,
    );
    return { kind: 'point', scene };
  }
  if (payload?.targetCoverId !== undefined) {
    return {
      kind: 'cover',
      ...(await requireCampaignCover(deps, campaignId, payload.targetCoverId)),
    };
  }
  if (payload?.targetVehicleId !== undefined) {
    const vehicle = await requireTargetVehicle(
      deps,
      campaignId,
      user,
      payload.targetVehicleId,
      payload.targetWindow,
    );
    return { kind: 'vehicle', vehicle, scene: vehicle.placed.scene };
  }

  const found = await requireCampaignToken(deps.ctx.prisma, campaignId, payload?.targetTokenId);
  // Skrzynia nie jest celem (46b): nie ma PW, pancerza ani uniku. Ta sama
  // odpowiedź dla MG i gracza — to pytanie o rodzaj figury, nie o widok.
  if (await isContainerToken(deps.ctx.prisma, found.token)) {
    throw new RealtimeError('NOT_A_TARGET');
  }
  if (user.role !== ROLE_GM) await refuseUnseenTarget(ask, found.token, found.scene);
  return { kind: 'token', ...found };
}

/**
 * A hidden token must not even be targetable by a player: a rejected attack
 * would tell them exactly where it stands. Unrevealed fog conceals a token just
 * as completely (stage 17), so it gets the same answer — unless the player
 * controls the token, in which case they can see it.
 */
async function refuseUnseenTarget(ask: AttackAsk, target: Token, scene: Scene): Promise<void> {
  const { prisma, cpred } = ask.deps.ctx;
  if (tokenHiddenFrom(target, ask.user.id)) throw new RealtimeError('TOKEN_NOT_FOUND');
  const visible = await fetchSceneTokensFor(prisma, cpred, scene, ask.user);
  if (!visible.some((row) => row.id === target.id)) throw new RealtimeError('TOKEN_NOT_FOUND');
}

/** Loads a cover row and proves it belongs to this campaign. */
async function requireCampaignCover(
  deps: RealtimeDeps,
  campaignId: string,
  coverId: unknown,
): Promise<{ cover: CoverView; scene: Scene }> {
  if (typeof coverId !== 'number' || !Number.isInteger(coverId)) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const row = await deps.ctx.prisma.cover.findUnique({
    where: { id: coverId },
    include: { scene: true },
  });
  if (!row || row.scene.campaignId !== campaignId) throw new RealtimeError('COVER_NOT_FOUND');
  return { cover: toCoverView(row), scene: row.scene };
}

/** The figure being shot at, when the target is one. */
export function targetToken(target: AttackTarget): Token | null {
  return target.kind === 'token' ? target.token : null;
}

/** Skąd i w który punkt idzie atak, i ile to metrów według zasad. */
export interface AimLine {
  origin: ScenePoint;
  aimPoint: ScenePoint;
  metres: number;
}

/**
 * Where this attack is pointed. A token is aimed at its middle, a cover and a
 * vehicle at the point nearest the shooter — „aim at the middle of the car"
 * would send the line through the near half of the bodywork and let the car
 * block a shot at itself (16c) — and a patch of ground at the middle of its
 * square: the point the client clicked, snapped by the server and never trusted.
 */
export function aimLine(target: AttackTarget, attacker: Token, targetPoint: unknown): AimLine {
  const view = toSceneView(target.scene);
  const shooter = toTokenView(attacker, true);
  const origin = tokenCentre(shooter, view);
  if (target.kind === 'token') {
    const figure = toTokenView(target.token, true);
    const metres = metresForRules(metresBetweenTokens(shooter, figure, view));
    return { origin, aimPoint: tokenCentre(figure, view), metres };
  }
  if (target.kind === 'cover') {
    const metres = metresForRules(distanceToCover(origin, target.cover) * metresPerPixel(view));
    return { origin, aimPoint: nearestPointOfCover(origin, target.cover), metres };
  }
  const aimPoint =
    target.kind === 'vehicle'
      ? vehicleAimPoint(target.vehicle.placed, origin)
      : requireScenePoint(targetPoint, target.scene);
  return { origin, aimPoint, metres: metresForRules(metresBetween(origin, aimPoint, view)) };
}

/** Cel tak, jak opisuje go planerowi serwer. */
export async function plannerTarget(shot: Shot): Promise<Parameters<typeof planCpredAttack>[4]> {
  const { target, attacker, metres, weapon } = shot;
  switch (target.kind) {
    case 'token': {
      const reach = reachMetresBetweenTokens(
        toTokenView(attacker, true),
        toTokenView(target.token, true),
        toSceneView(target.scene),
      );
      return {
        name: tokenTableName(target.token, target.token.name),
        tokenId: target.token.id,
        metres,
        reachMetres: metresForRules(reach),
        ...(weapon.resolved?.melee
          ? { evasionDv: await targetEvasionDv(shot.ask.deps, target.token) }
          : {}),
      };
    }
    case 'cover':
      return { name: target.cover.name, coverId: target.cover.id, metres, cover: true };
    case 'vehicle': {
      const { placed, window, moving } = target.vehicle;
      return vehicleAttackTarget(placed, window, metres, moving);
    }
    case 'point':
      return { name: POINT_TARGET_NAME, metres, point: true };
  }
}

/**
 * Stand-in evasion DV of the defender.
 *
 * Jedno źródło od etapu 38a: karta figury. Figura bez karty wraca `undefined`
 * i spada na codzienne PT — przed 16b robił tak **każdy** statysta, cokolwiek
 * MG dla niego wymyślił. Wartość bojowa wchodzi tu przez `sheetForRoll`, więc
 * funkcjonariusz Wsparcia broni się czternastką, a nie Unikiem 0.
 */
async function targetEvasionDv(deps: RealtimeDeps, token: Token): Promise<number | undefined> {
  if (!token.characterId) return undefined;
  const registry = deps.ctx.cpred;
  const character = await deps.ctx.prisma.character.findUnique({
    where: { id: token.characterId },
  });
  if (!character) return undefined;
  const data = sheetForRoll(parseCharacterData(character.data, registry), null);
  return passiveEvasionDv(data, registry);
}
