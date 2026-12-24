import type { SessionUser, TokenMovePayload } from '@vtt/shared';
import { ROLE_GM } from '@vtt/shared';
import type { Scene, Token } from '../../generated/prisma/client.js';
import { operatedMoveFor, type OperatedMove } from '../net-operated.js';
import { type RealtimeDeps, RealtimeError } from '../registry.js';
import { requireCampaignToken } from '../token-rows.js';
import { emitTokenMoveFrame } from './move-frame.js';

/** Figura, którą ten użytkownik właśnie prowadzi (etap 92k). */
export interface FigureInHand {
  token: Token;
  scene: Scene;
  isGm: boolean;
  /** Etap 70c: dron przejęty w Sieci — metry płaci aktywacja urządzenia. */
  operated: OperatedMove | null;
}

/**
 * Czy wolno mu ruszyć tę figurę — wspólna bramka trasy (`token:walk`) i każdej
 * klatki (`performTokenMove`).
 */
export async function requireFigureInHand(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  tokenId: string | undefined,
  options: { judged?: boolean } = {},
): Promise<FigureInHand> {
  const { token, scene } = await requireCampaignToken(deps.ctx.prisma, campaignId, tokenId);
  const isGm = user.role === ROLE_GM;
  // Etap 70c: dron przejęty w Sieci jeździ ręką netrunnera — prawo daje węzeł
  // (`operatorOf`), choć `ownerId` się nie zmienia; także ukryty, bo operator go
  // widzi. Bot na koncie MG i ręka MG idą zwykłą drogą.
  const operated =
    !isGm && options.judged !== true && token.ownerId !== user.id
      ? await operatedMoveFor(deps, campaignId, user, token.id)
      : null;
  // Non-owners get NOT_FOUND-style rejection semantics only for hidden
  // tokens (existence must not leak); owning a visible token is required.
  if (!isGm && token.hidden && !operated) throw new RealtimeError('TOKEN_NOT_FOUND');
  if (!isGm && token.ownerId !== user.id && !operated) throw new RealtimeError('FORBIDDEN');
  // „Ruch graczy: Stop" (etap 45; blokada mapy z 12.09): drużyna, która
  // dostanie planszę przed rozpoczęciem gry, obejdzie ją własną figurą i pozna
  // zanim MG cokolwiek powie. Stop to Pauza z Foundry — zatrzymuje także
  // uczestnika walki w jego turze. Sprawdzane **tu**, a nie
  // w `validateTokenMove`: tamto pyta o Turę, pulę i ściany, więc odpowiada
  // dopiero na upuszczeniu (`final`), a Stop ma odrzucić także pojedynczą
  // klatkę ciągnięcia. MG nie jest nim związany nigdy (jak budżetem Tury, 14b).
  if (!isGm && scene.playerMove === 'stop') throw new RealtimeError('MOVE_LOCKED');
  return { token, scene, isGm, operated };
}

/** Ruch figury, o który ktoś prosi — już po bramce (etap 92k). */
export interface MoveAsk extends FigureInHand {
  deps: RealtimeDeps;
  campaignId: string;
  user: SessionUser;
  payload: TokenMovePayload;
  judged: boolean;
  hand: boolean;
}

/** Sends one frame of this token's movement to everyone entitled to it. */
export function sendFrame(
  ask: MoveAsk,
  position: { x: number; y: number },
  final: boolean,
  facing: number | null = null,
): Promise<void> {
  return emitTokenMoveFrame(ask.deps, ask.campaignId, ask.scene, ask.token, {
    sceneId: ask.scene.id,
    tokenId: ask.token.id,
    x: position.x,
    y: position.y,
    final,
    byUserId: ask.user.id,
    ...(facing === null ? {} : { facing }),
  });
}
