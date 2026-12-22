import type { CpredAttackMeta, RollResult } from '@vtt/shared';
import { toSessionUser } from '../../auth/sessions.js';
import { performCharacterRoll } from '../character-rolls.js';
import { rewriteAttackCard } from '../damage.js';
import { RealtimeError, type RealtimeDeps } from '../registry.js';

/**
 * Obrażenia za trafienie, których nie rzuca niczyj kubek (`attack.autoDamage`,
 * etap 83d). Woła to każde miejsce, w którym karta przestaje czekać na obrońcę:
 * świeży atak, Unik i „Bez uniku”. Rzut, którego serwer nie wykona, zdejmuje
 * znacznik — wtedy woła kubek właściciela, jak za każdą jego figurę.
 */
export async function settleAutoDamage(
  deps: RealtimeDeps,
  campaignId: string,
  messageId: number,
): Promise<void> {
  const message = await deps.ctx.prisma.chatMessage.findUnique({
    where: { id: messageId },
    include: { author: true },
  });
  if (!message?.payload || message.campaignId !== campaignId) return;
  const attack = (JSON.parse(message.payload) as RollResult).attack;
  if (!attack?.autoDamage || attack.damageNotation === undefined) return;
  if (attack.damageRollId !== undefined || (attack.evasionPending ?? []).length > 0) return;
  const meta = attack.system as unknown as CpredAttackMeta;
  const attacker = meta.attackerTokenId
    ? await deps.ctx.prisma.token.findUnique({ where: { id: meta.attackerTokenId } })
    : null;
  try {
    if (!attacker?.characterId) throw new RealtimeError('CHARACTER_NOT_FOUND');
    await performCharacterRoll(deps, {
      campaignId,
      user: toSessionUser(message.author),
      sceneId: attacker.sceneId,
      payload: {
        characterId: attacker.characterId,
        request: { kind: 'damage', weaponRowId: meta.weaponRowId, attackMessageId: messageId },
        visibility: 'public',
      },
    });
  } catch (error) {
    deps.log.warn({ err: error, messageId }, 'auto damage refused');
    await rewriteAttackCard(deps, campaignId, messageId, ({ autoDamage: _auto, ...rest }) => rest);
  }
}
