import type { AttackSmartPayload, CpredAttackMeta, RollGesture, RollResult } from '@vtt/shared';
import { parseCharacterData, resolveCpredAttack, rollFormula } from '@vtt/shared';
import {
  INCLUDE_CHAT_NAMES,
  broadcastRedactedChatMessage,
  inPlaceDice,
  toChatMessageView,
} from '../chat-io.js';
import { requireCampaignId } from '../combat-rows.js';
import { createMixedRng } from '../dice-rng.js';
import { sanitizeGesture } from '../gesture.js';
import { RealtimeError, defineEvent } from '../registry.js';
import { requireRollableCharacter, spendCharacterLuck } from '../rolls/roller.js';
import { evasionPendingOf, luckNote, markAutoEvasions, runAutoEvasions } from './evasion.js';

/**
 * The round corrects a near miss (stage 16h, „Amunicja inteligentna").
 *
 * „Jeśli chybisz o 4 lub mniej, dostajesz drugi rzut na trafienie: 1k10 + 10
 * (możesz też wydać Szczęście)" (s. 347). Three things make this its own event
 * rather than a second `attack:roll`:
 *
 *  - the DV is the *original* one, read off the stored card, so nothing about
 *    the shot may drift between the two rolls — not the range, not the cover,
 *    not the ammunition;
 *  - it costs no Action and no round of ammunition. The bullet is already in
 *    the air; this is the bullet steering;
 *  - „cel mogący Unikać dalej może Unikać" — so the dodge is deliberately *not*
 *    marked as spent, and a defender who was going to duck still may.
 *
 * The card is rewritten in place, exactly as a dodge rewrites it.
 */
export const attackSmartEvent = defineEvent<AttackSmartPayload, { total: number; hit: boolean }>({
  name: 'attack:smart',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    if (typeof payload?.messageId !== 'number' || !Number.isInteger(payload.messageId)) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const message = await deps.ctx.prisma.chatMessage.findUnique({
      where: { id: payload.messageId },
      include: INCLUDE_CHAT_NAMES,
    });
    if (!message || message.campaignId !== campaignId || !message.payload) {
      throw new RealtimeError('MESSAGE_NOT_FOUND');
    }
    const roll = JSON.parse(message.payload) as RollResult;
    const meta = roll.attack?.system as CpredAttackMeta | undefined;
    const smart = roll.attack?.smart;
    if (!roll.attack || !meta || meta.dv === null) throw new RealtimeError('NOT_AN_ATTACK');
    // Offered once. The offer is taken off the card below, so a second press
    // finds nothing to take — which is also what a reloaded page will see.
    if (!smart) throw new RealtimeError('NO_SECOND_ROLL');
    // Only the shooter may steer their own bullet.
    const character = await requireRollableCharacter(deps, campaignId, user, payload.characterId);
    const registry = deps.ctx.cpred;
    const data = parseCharacterData(character.data, registry);
    if (!data.weapons.some((weapon) => weapon.id === meta.weaponRowId)) {
      throw new RealtimeError('NOT_THE_SHOOTER');
    }

    const luckSpent = payload.luckSpent ?? 0;
    if (!Number.isInteger(luckSpent) || luckSpent < 0) throw new RealtimeError('BAD_REQUEST');
    if (luckSpent > data.luckCurrent) throw new RealtimeError('NOT_ENOUGH_LUCK');

    const modifier = smart.bonus + luckSpent;
    const gesture: RollGesture | undefined = sanitizeGesture(payload.gesture);
    const second = rollFormula(
      {
        terms: [
          { kind: 'dice', sign: 1, count: 1, sides: 10 },
          { kind: 'modifier', sign: 1, value: modifier },
        ],
      },
      createMixedRng(gesture?.entropy),
      { checkRule: true },
    );
    await spendCharacterLuck(deps, campaignId, character.id, luckSpent);

    const outcome = resolveCpredAttack(second.total, meta.dv, meta.autofireMax);
    const { smart: _offered, ...rest } = roll.attack;
    const updated: RollResult = {
      ...roll,
      // The stored roll *becomes* the corrected one — total and dice together.
      //
      // The total has to change because everything downstream measures against
      // it: a dodge beats `roll.total`, and leaving the old miss there would
      // have the defender ducking a shot that never came. The terms have to
      // change with it, or the card would print one die and a total that does
      // not follow from it.
      total: second.total,
      terms: second.terms,
      criticalDamage: second.criticalDamage,
      ...(second.critical ? { critical: second.critical } : { critical: undefined }),
      attack: {
        ...rest,
        hit: outcome.hit,
        detail: `${roll.attack.detail} · poprawka naboju: 1k10+${modifier} = ${second.total}${luckNote(
          luckSpent,
        )} → ${outcome.hit ? 'trafienie' : 'znowu pudło'}`,
        ...(outcome.hit
          ? {
              damageNotation: meta.damage,
              ...(outcome.multiplier && outcome.multiplier > 1
                ? { damageMultiplier: outcome.multiplier }
                : {}),
            }
          : { damageNotation: undefined, damageMultiplier: undefined }),
      },
    };
    // A miss had nobody to wait for; a corrected hit may (03.10) — „cel mogący
    // Unikać dalej może Unikać", and now the damage holds still while they do.
    const pending = await evasionPendingOf(deps, campaignId, registry, updated.attack!, meta);
    updated.attack!.evasionPending = pending.length > 0 ? pending : undefined;
    const autoEvasions = await markAutoEvasions(deps, campaignId, updated.attack!);
    const saved = await deps.ctx.prisma.chatMessage.update({
      where: { id: message.id },
      data: { payload: JSON.stringify(updated) },
      include: INCLUDE_CHAT_NAMES,
    });
    await broadcastRedactedChatMessage(
      deps,
      campaignId,
      toChatMessageView(saved),
      'chat:update',
      inPlaceDice(second, 'Poprawka naboju', character.name, user, gesture),
    );
    await runAutoEvasions(deps, campaignId, message.id, autoEvasions);
    return { total: second.total, hit: outcome.hit };
  },
});
