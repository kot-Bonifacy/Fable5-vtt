import {
  netCanSlide,
  netFloorAt,
  netSamePosition,
  netSlideDestinations,
  netSlidePlan,
  tokenTableName,
  type NetRunAbilityResult,
  type NetRunSlidePayload,
} from '@vtt/shared';
import { answerNetDefense } from './net-defense.js';
import { raiseTracesAlarm } from './net-encounter.js';
import { requireRun, roundOfScene } from './net-run.js';
import {
  dropNetFoeFromQueue,
  postExchange,
  refuse,
  requireLiveIce,
  rollExchange,
  spawnIceOnFloors,
  spendNetAction,
} from './netcombat.js';
import {
  emitRuns,
  logNetLine,
  netActionsForRun,
  netLeaveFloors,
  saveRunState,
} from './netrun-io.js';
import { defineEvent, RealtimeError, requireCampaignId } from './registry.js';
import { luckOf, requireLuck } from './roll-luck.js';
import { spendCharacterLuck } from './rolls/roller.js';

/**
 * Ślizganie (etap 92p) — osobno od `netcombat.ts`, bo po ucieczce odzywa się automat
 * obrony (`net-defense.ts`), a on sam gra turami LOD-ów z `netcombat.ts`.
 */

export const netSlideEvent = defineEvent<NetRunSlidePayload, NetRunAbilityResult>({
  name: 'netrun:slide',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const { row, architecture, state, scene, token } = await requireRun(
      deps,
      campaignId,
      user,
      payload?.runId,
    );
    // „Demony nie mają Percepcji" (s. 212) — Ślizg is a Check against PER, so
    // there is no number to beat and nothing to shake off. Refused before the
    // Net Action is booked: this is a mistake, not a failed attempt.
    if (typeof payload?.demonId === 'string' && payload.demonId.length > 0) {
      throw new RealtimeError('NET_SLIDE_VS_DEMON');
    }
    const ice = requireLiveIce(state, architecture, payload?.iceId);
    const round = await roundOfScene(deps, scene.id);
    if (!netCanSlide(state, round)) refuse('NET_SLIDE_USED');

    const destinations = netSlideDestinations(architecture, state.position, state.broken);
    if (destinations.length === 0) refuse('NET_SLIDE_NO_ROOM');
    const wanted = payload?.to;
    const target =
      wanted && destinations.some((step) => netSamePosition(step, wanted))
        ? wanted
        : destinations[0]!;

    const { rank } = await netActionsForRun(deps.ctx.prisma, deps.ctx.cpred, row.characterId);
    const luck = luckOf(payload?.luckSpent);
    await requireLuck(deps, row.characterId, luck);
    let next = await spendNetAction(deps, {
      campaignId,
      scene,
      tokenId: token.id,
      user,
      label: 'Ślizg',
      characterId: row.characterId,
      state,
    });

    const actorName = tokenTableName(row.token, row.token.character?.name ?? row.token.name);
    const plan = netSlidePlan({ interfaceRank: rank, marks: next.slideMarks.length, ice });
    await spendCharacterLuck(deps, campaignId, row.characterId, luck);
    const exchange = rollExchange(plan, {
      ...(payload?.gesture ? { gesture: payload.gesture } : {}),
      attackerIsHuman: true,
      detail: 'ucieczka na sąsiednie piętro',
      actor: actorName,
      luck,
    });

    // The Ślizg is spent whether or not it worked: „próbę Ślizgu można podjąć
    // tylko raz na Turę" is about the attempt, not about the success.
    next = { ...next, slideRound: round };

    let summary: string;
    if (exchange.won) {
      const floorId = netFloorAt(architecture, target)?.id;
      const fledFrom = netFloorAt(architecture, state.position)?.id ?? ice.floorId;
      next = {
        ...next,
        position: target,
        ...(floorId ? { entered: [...new Set([...next.entered, floorId])] } : {}),
        // „Zostaje tam, gdzie zakończył się pościg" — the floor it was shaken
        // off on, which is the one being left, not the one being fled to. It
        // also stops having found anybody: a netrunner who comes back walks
        // into it again, and that is a fresh „gdy się na niego natkniesz".
        ice: next.ice.map((entry) =>
          entry.id === ice.id
            ? { ...entry, mode: 'lurking', floorId: fledFrom, detected: false }
            : entry,
        ),
      };
      next = await spawnIceOnFloors(deps, campaignId, architecture, next, floorId ? [floorId] : []);
      await dropNetFoeFromQueue(deps, campaignId, scene, ice.combatantId);
      summary = `Ślizg udany — ucieczka o piętro. ${ice.name} zostaje czyhającym.`;
    } else {
      summary = `Ślizg nieudany — ${ice.name} nie daje się zgubić.`;
    }

    await saveRunState(deps.ctx.prisma, row.id, next);
    let fledCloaks: string[] = [];
    if (exchange.won) {
      // Maskowanie (14.11): the floor fled from loses its Turn of tries, and
      // both floors go to the memory for the red traces mark.
      const landed = netFloorAt(architecture, target)?.id ?? null;
      fledCloaks = await netLeaveFloors(deps, row, {
        sceneId: scene.id,
        stayingOn: landed,
        entered: next.entered,
      });
    }
    const message = await postExchange(deps, {
      campaignId,
      user,
      sceneId: scene.id,
      roll: exchange.roll,
      runnerOwnerId: row.token.character?.ownerId ?? row.token.ownerId,
      figure: { tokenId: row.tokenId },
    });
    await logNetLine(
      deps,
      campaignId,
      user,
      actorName,
      { tokenId: row.tokenId },
      'Ślizg',
      exchange.won ? 'udany' : 'nieudany',
    );
    // Piętro porzucone Ślizgiem w połowie Maskowania — ślady zostały (14.11).
    await raiseTracesAlarm(deps, { campaignId, runId: row.id, floorIds: fledCloaks });
    await emitRuns(deps, campaignId);
    // Etap 70e: piętro, na które Ślizg uciekł, może mieć własnego LOD-a.
    const landedOn = exchange.won ? netFloorAt(architecture, target)?.id : undefined;
    if (landedOn) {
      await answerNetDefense(deps, {
        campaignId,
        user,
        runId: row.id,
        cue: { kind: 'entered', floorIds: [landedOn] },
      });
    }
    return { messageId: message.id, total: exchange.attackTotal, success: exchange.won, summary };
  },
});
