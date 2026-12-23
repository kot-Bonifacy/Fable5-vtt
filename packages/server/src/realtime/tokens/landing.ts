import {
  clampTokenPosition,
  EMPTY_TOKEN_SIGHTINGS,
  facingFromDelta,
  facingFromPath,
  readTokenSightings,
} from '@vtt/shared';
import type { Scene, Token } from '../../generated/prisma/client.js';
import { chargeGmSeatDrop, movingVehicleExitReason } from '../chase.js';
import { findGrapple, loadCombat } from '../combat-rows.js';
import { createMixedRng } from '../dice-rng.js';
import { runHiddenFiguresAfterMove } from '../hidden-figures.js';
import type { HiddenSpot } from '../hidden-notice.js';
import { validateTokenMove } from '../movement.js';
import { enforceNetRunRange } from '../netice.js';
import { asksBeforeOverspend, OverspendAsk, type RealtimeDeps } from '../registry.js';
import { toSnapScene } from '../token-rows.js';
import { endWalk } from '../walks.js';
import { runZonesAfterMove } from '../zones.js';
import { emitTokensById } from './emit.js';
import type { MoveStep } from './march.js';
import { type MoveAsk, sendFrame } from './hand.js';

/** Co zostało po zapisanym lądowaniu (etap 92k). */
export interface Landing {
  /**
   * Which way walking left the figure looking (stage 27j).
   *
   * Only once the drop has been paid for, and only when the walk was long
   * enough to mean something: a refused move must not turn the figure, and
   * neither must a drop half a pixel from where it started. Null keeps a
   * hand-set facing — „manual holds until the next move" is the GM's decision
   * of 21.08, and a move that never happened is not the next move.
   */
  turnedTo: number | null;
  /** Zdane Testy Percepcji na polu lądowania. */
  spots: HiddenSpot[];
  /** Ukryta figura w nowej kryjówce — zauważający dostaną listy bez niej (58d). */
  lostSpotters: Token | null;
}

/**
 * Lądowanie: osąd, zapis i wszystko, co odpala wejście na pole. Only the drop
 * is judged (stage 14c). Intermediate frames are a hand in motion, not
 * a decision — charging them would bill a player for hovering.
 */
export async function landFigure(ask: MoveAsk, step: MoveStep): Promise<Landing> {
  const { deps, campaignId, user, token, scene } = ask;
  const { x, y } = step;
  try {
    await judgeLanding(ask, step);
  } catch (error) {
    if (step.walk) endWalk(token.id);
    // Everybody watching the drag has the figure standing where it was
    // dropped. The mover snaps it back off the ack; the audience needs to
    // be told, or a refused move would look like it happened to them.
    await sendFrame(ask, { x: token.x, y: token.y }, true);
    throw error;
  }
  if (step.walk) endWalk(token.id);
  // The route the hand actually took decides the facing, not the straight
  // line to the landing square: a figure that walked round a corner is
  // looking down the corridor it came out of, not back at where it started.
  const turnedTo =
    (step.path ? facingFromPath([{ x: token.x, y: token.y }, ...step.path]) : null) ??
    facingFromDelta(x - token.x, y - token.y);
  await deps.ctx.prisma.token.update({
    where: { id: token.id },
    data: { x, y, ...(turnedTo === null ? {} : { facing: turnedTo }) },
  });
  // „Atakujący ciągnie go ze sobą, gdy wykonuje swoją Akcję Ruchu" (s. 176).
  // The metres were already charged to the one doing the dragging — the
  // Held one pays nothing, because they are not the one walking.
  await dragGrappledToken(deps, campaignId, scene, token, { dx: x - token.x, dy: y - token.y });
  // „Wyjście poza zasięg punktu dostępu bez uprzedniego odłączenia się
  // powoduje automatyczne (awaryjne) odłączenie" (s. 198, stage 26b). Asked
  // here rather than in the netrunning module because *walking* is what
  // triggers it, and this is the one place every walk lands.
  const jackedOut = await enforceNetRunRange(
    deps,
    campaignId,
    scene,
    { ...token, x, y },
    user,
    createMixedRng(),
  );
  // The bill an unsafe exit runs up (stage 26c) lands on sheets and on
  // stickers, so whatever it touched has to go back out to the table.
  if (jackedOut.tokenIds.length > 0) await emitTokensById(deps, campaignId, jackedOut.tokenIds);
  const spots = await enterGround(ask, step);
  return { turnedTo, spots, lostSpotters: await leaveHideout(ask, step) };
}

/** Odmowy i opłaty lądowania; rzuca, zanim cokolwiek się zapisze. */
async function judgeLanding(ask: MoveAsk, step: MoveStep): Promise<void> {
  const { deps, campaignId, user, payload, token, scene, operated } = ask;
  const to = { x: step.x, y: step.y };
  // Ręka MG jest darmowa (05.11.2026, decyzja MG): przeciągnięcie przez MG
  // — także wysiadka z auta na jezdnię — nie zdejmuje figurze metrów.
  // Wszystkie odmowy `validateTokenMove` i tak MG przepuszczają, więc
  // pominięcie go nie otwiera niczego poza budżetem. Marsz MG klikiem
  // (bez `dragged`) i bot na koncie MG (bez `hand`) płacą jak dotąd.
  const gmHand = ask.isGm && ask.hand && payload.dragged === true;
  // 21.11.2026 (MG): wysiadka z jadącego auta na jezdnię to ręka MG poza
  // zasadami pościgu — ten sam pasek „Poza zasadami”, co przekroczenie
  // budżetu tury, a „Wykonaj mimo to” powtarza lądowanie bez pytania.
  if (gmHand && asksBeforeOverspend(user)) {
    const reason = await movingVehicleExitReason(deps.ctx.prisma, scene, token, to);
    if (reason) throw new OverspendAsk({ actorName: token.name, reason });
  }
  // 24.11.2026 (MG): fotel z ręki MG kosztuje figurę Akcję jak gracza.
  if (ask.isGm && ask.hand) await chargeGmSeatDrop(deps, campaignId, scene, token, to, user);
  if (ask.judged || gmHand) return;
  await validateTokenMove(deps, campaignId, user, {
    scene,
    token,
    from: { x: token.x, y: token.y },
    to,
    path: step.path,
    marched: step.marched,
    ...(!operated && (payload.extra === true || (step.noticeHalt && step.walk?.extra === true))
      ? { extra: true }
      : {}),
    ...(operated ? { operated } : {}),
  });
}

/**
 * „Cel bez odpowiedniej przepustki wchodzi na strzeżony obszar" (s. 213,
 * stage 26f). Asked here for the same reason the disconnect is: this is
 * the one place every walk lands, and a second „a figure moved" would
 * drift from this one the first time somebody changed either.
 */
async function enterGround(ask: MoveAsk, step: MoveStep): Promise<HiddenSpot[]> {
  // Etap 70c: przejęty dron nie odpala stref i nie rzuca Percepcji na
  // ukryte rzeczy po drodze — jest okiem i lufą netrunnera, nie postacią.
  if (ask.operated) return [];
  const { deps, campaignId, user, token, scene } = ask;
  const moved = {
    campaignId,
    user,
    scene,
    token,
    from: { x: token.x, y: token.y },
    to: { x: step.x, y: step.y },
    path: step.path ?? [],
  };
  const { spots } = await runZonesAfterMove(deps, moved);
  // Etap 58d: ukryte figury, obok których przeszła — ta sama droga co strefy.
  return [...spots, ...(await runHiddenFiguresAfterMove(deps, moved))];
}

/**
 * Ukryta figura, która zmieniła miejsce, siedzi w nowej kryjówce (58d):
 * kto ją zauważył, traci ją z mapy, a każda postać dostaje nowy rzut.
 */
async function leaveHideout(ask: MoveAsk, step: MoveStep): Promise<Token | null> {
  const { token } = ask;
  if (
    !token.hidden ||
    (step.x === token.x && step.y === token.y) ||
    token.sightings === EMPTY_TOKEN_SIGHTINGS
  ) {
    return null;
  }
  const reset = await ask.deps.ctx.prisma.token.update({
    where: { id: token.id },
    data: { sightings: EMPTY_TOKEN_SIGHTINGS },
  });
  return readTokenSightings(token.sightings).users.length > 0 ? reset : null;
}

/**
 * Drags whoever this token is Holding (stage 14d).
 *
 * The Held one keeps their offset rather than being teleported on top of the
 * Attacker: a grapple is two people shuffling, not one carrying the other. The
 * position is clamped but deliberately *not* snapped — snapping both would pull
 * them onto the same square whenever the offset is under half a cell.
 *
 * Nothing here is judged: the Attacker's own drag has already been through the
 * budget, and RAW gives the Held one no say in the matter.
 */
async function dragGrappledToken(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  mover: Token,
  delta: { dx: number; dy: number },
): Promise<void> {
  if (delta.dx === 0 && delta.dy === 0) return;
  const combat = await loadCombat(deps.ctx.prisma, scene.id);
  if (!combat) return;
  const combatant = combat.combatants.find((row) => row.tokenId === mover.id);
  if (!combatant) return;
  const pair = findGrapple(combat, combatant);
  // Only the Attacker drags; being Held does not let you tow your captor.
  if (!pair || pair.attacker.id !== combatant.id || !pair.defender.tokenId) return;

  const held = await deps.ctx.prisma.token.findUnique({ where: { id: pair.defender.tokenId } });
  if (!held || held.sceneId !== scene.id) return;
  const snapScene = toSnapScene(scene);
  const { x, y } = clampTokenPosition(held.x + delta.dx, held.y + delta.dy, held.size, snapScene);
  if (x === held.x && y === held.y) return;
  await deps.ctx.prisma.token.update({ where: { id: held.id }, data: { x, y } });
  // An upsert rather than a move frame: the audience for the Held token can
  // differ from the mover's (fog, dynamic vision), and `emitTokensById` already
  // answers that question per viewer. `moved`, because this upsert is the move.
  await emitTokensById(deps, campaignId, [held.id], { moved: true });
}
