import type { SessionUser, TokenMovePayload } from '@vtt/shared';
import { ROLE_GM } from '@vtt/shared';
import { animalHandMoved, animalOwnerMoved } from '../animal-hooks.js';
import { settleSeatAfterGmDrop } from '../chase.js';
import { requireCampaignId } from '../combat-rows.js';
import {
  checkSighting,
  COMBAT_PENDING,
  refuseMoveBeforeSightedFight,
  sightedFightPending,
} from '../foe-sighting.js';
import { emitNoticeHalt, showHiddenSpots } from '../hidden-notice.js';
import { refuseMoveWhileJackedIn } from '../netrun-io.js';
import { markRadarMoved } from '../radar.js';
import type { RealtimeDeps } from '../registry.js';
import { defineEvent, RealtimeError } from '../registry.js';
import { requireCampaignToken } from '../token-rows.js';
import { emitSceneTokensToPlayers, emitTokenUpsert } from './emit.js';
import { marchFacing } from './facing.js';
import type { MoveAsk } from './hand.js';
import { requireFigureInHand, sendFrame } from './hand.js';
import type { Landing } from './landing.js';
import { landFigure } from './landing.js';
import type { MoveStep } from './march.js';
import { placeStep } from './march.js';

export const tokenMoveEvent = defineEvent<TokenMovePayload, { x: number; y: number }>({
  name: 'token:move',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const landed = await performTokenMove(deps, { campaignId, user, payload, hand: true });
    if (payload?.final === true) animalHandMoved(payload.tokenId);
    // Etap 65b: MG upuścił figurę na scenie pościgu — na fotel siada, na jezdnię
    // wysiada. Po zapisanym lądowaniu, żeby fotel liczył się z pola, na którym stanęła.
    if (user.role === ROLE_GM && payload?.final === true) {
      const { scene } = await requireCampaignToken(deps.ctx.prisma, campaignId, payload.tokenId);
      await settleSeatAfterGmDrop(deps, campaignId, scene, payload.tokenId);
    }
    return landed;
  },
});

export interface MoveOptions {
  campaignId: string;
  /** Whose permissions apply; a bot borrows the GM account (stage 11). */
  user: SessionUser;
  payload: TokenMovePayload | undefined;
  /**
   * Lądowanie osądzone i opłacone już przez wołającego (Skok, `jump.ts`,
   * 19.10.2026): bez trasy marszu i bez `validateTokenMove`, które
   * odmówiłoby przeskoczonej bariery i policzyłoby metry drugi raz.
   * Nigdy z drutu.
   */
  judged?: boolean;
  /**
   * Ruch z ręki na mapie (`token:move` z gniazda). Tylko taki ruch MG
   * wyciąga figurę z fotela auta (65b) — bot pożycza konto MG, ale w aucie
   * jest pasażerem i nie chodzi.
   */
  hand?: boolean;
}

/** Bramka: czyja to figura i czy w ogóle wolno jej teraz drgnąć. */
async function askOfMove(deps: RealtimeDeps, options: MoveOptions): Promise<MoveAsk> {
  const { campaignId, user, payload } = options;
  const judged = options.judged === true;
  const hand = options.hand === true;
  const figure = await requireFigureInHand(deps, campaignId, user, payload?.tokenId, { judged });
  const { token, scene, isGm } = figure;
  // Etap 65b: figura w fotelu jedzie z autem — przesiada się `vehicle:seat`,
  // a z auta wyciąga ją tylko ręka MG (wysiadka na jezdnię, decyzja MG 4).
  // 07.11.2026: lądowanie marszu MG też jest „ręką” (`hand`), ale bez
  // `dragged` — klik w jezdnię wyprowadzał NPC-a z fotela mimo poprawki
  // z 04.11 w `token:walk`, o który marsz MG nie pyta.
  const gmDrop = isGm && hand && !judged;
  if (
    token.sceneVehicleId !== null &&
    (!gmDrop || (payload?.final === true && payload.dragged !== true))
  ) {
    throw new RealtimeError('IN_VEHICLE');
  }
  // 02.11.2026 (MG): podłączona figura stoi — każda klatka, nie tylko
  // upuszczenie, bo ruch w zasięgu też jest zakazany. Ręka MG przechodzi
  // (sędzia), a bot pożycza konto MG, ale `hand` ma tylko gniazdo.
  await refuseMoveWhileJackedIn(deps.ctx.prisma, token.id, gmDrop);
  // Etap 56: drużyna zobaczyła wroga — do „Rozpocznij walkę” albo „Odwołaj”
  // gracze stoją, także z klatkami marszu, które były już w drodze.
  await refuseMoveBeforeSightedFight(deps, scene.id, user);
  if (!payload || !Number.isFinite(payload.x) || !Number.isFinite(payload.y)) {
    throw new RealtimeError('BAD_REQUEST');
  }
  return { ...figure, deps, campaignId, user, payload, judged, hand };
}

/**
 * One move, socket-free (stage 20b) — the bot walking its figure goes through
 * this, so „a bot is a player, not a second set of rules" stays literally true:
 * the same clamp, the same snap, the same `validateTokenMove`, the same audience.
 *
 * Kolejność (etap 92k): bramka → gdzie klatka stawia figurę (`march.ts`) →
 * lądowanie (`landing.ts`) → klatka do stołu → to, co po niej.
 */
export async function performTokenMove(
  deps: RealtimeDeps,
  options: MoveOptions,
): Promise<{ x: number; y: number }> {
  const ask = await askOfMove(deps, options);
  const step = await placeStep(ask);
  const landing = step.final ? await landFigure(ask, step) : null;
  await sendFrame(ask, step, step.final, landing?.turnedTo);
  return afterFrame(ask, step, landing);
}

/** Klatka jest już u stołu — teraz odsłonięcia, Radar, zauważenie i pies. */
async function afterFrame(
  ask: MoveAsk,
  step: MoveStep,
  landing: Landing | null,
): Promise<{ x: number; y: number }> {
  const { deps, campaignId, token, scene } = ask;
  const { x, y, final } = step;
  if (landing?.lostSpotters) {
    // MG — świeży widok bez „zauważona”, gracze — listy bez figury.
    await emitTokenUpsert(deps, campaignId, scene, landing.lostSpotters);
    await emitSceneTokensToPlayers(deps, campaignId, scene);
  }
  // Etap 58a: najpierw „przystaje”, potem rzut i „zauważa” — w tej
  // kolejności gracz ma to przeczytać, a lądowanie leży już w jego magazynie.
  if (step.noticeHalt) await emitNoticeHalt(deps, campaignId, scene, token);
  const spots = [...step.spots, ...(landing?.spots ?? [])];
  await showHiddenSpots(deps, campaignId, scene, token, spots);
  // Etap 79h1 (G10): Radar/Sonar liczy ruch od tej figury, nawet gdy jej
  // poprzedniej pozycji jeszcze nie znał.
  markRadarMoved(scene.id, token.id);
  // Etap 56: czy ten krok (albo ruch wroga) pokazał drużynie wroga. Klatka
  // marszu jeszcze nie leży w bazie, więc jedzie jako pozycja na żywo.
  const halted = await checkSighting(
    deps,
    campaignId,
    scene,
    final
      ? undefined
      : { tokenId: token.id, x, y, ...marchFacing(scene, token, step.walk, { x, y }) },
  );
  const stopped = halted.get(token.id);
  if (stopped) return stopped;
  // Etap 83e: samodzielny pies rusza za panem, jeszcze zanim ten dojdzie.
  await animalOwnerMoved(deps, campaignId, scene, token, final);
  // Klatka gracza, która przeszła bramkę, zanim równoległa klatka zauważenia
  // założyła starcie, rozesłała pozycję za polem zatrzymania — stół dostaje
  // z powrotem pole z bazy, a gracz odmowę.
  if (!ask.isGm && !final && (await sightedFightPending(deps, scene.id))) {
    const standing = await deps.ctx.prisma.token.findUnique({ where: { id: token.id } });
    if (standing) await sendFrame(ask, standing, true);
    throw new RealtimeError(COMBAT_PENDING);
  }
  return { x, y };
}
