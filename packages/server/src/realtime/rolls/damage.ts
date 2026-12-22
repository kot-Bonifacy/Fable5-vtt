import type { CpredRollRequest, RollResult, SessionUser } from '@vtt/shared';
import { ROLE_GM } from '@vtt/shared';
import type { RealtimeDeps } from '../registry.js';
import { RealtimeError } from '../registry.js';
import type { RollSource } from './roller.js';

/** Rzut obrażeń: bierze się z zapisanej karty ataku, nie z żądania (etap 92i). */

/**
 * Obrażenia za kartę ataku rzuca ten, kto strzelał (#27, 27.09).
 *
 * `weaponRowId` pochodzi z zapisanej karty, a karta rzucającego musiała mieć
 * tylko wiersz o tym id — i to nie wystarczało: każdy statysta nosi broń
 * `statist-weapon`, więc gracz z pistoletem zdobytym na Zbirze rzucał obrażenia
 * za strzał Cienia. Strzelca wskazuje żeton z karty ataku (`attackerTokenId`,
 * wypełniany na serwerze), a karta rzutu musi być kartą tej figury. Żeton
 * strzelca, którego już nie ma na mapie, zostawia rzut tylko MG.
 */
export async function requireAttackShooter(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  request: CpredRollRequest,
  source: RollSource,
): Promise<void> {
  if (request.kind !== 'damage' || request.attackMessageId === undefined) return;
  const message = await deps.ctx.prisma.chatMessage.findUnique({
    where: { id: request.attackMessageId },
  });
  const roll = message?.payload ? (JSON.parse(message.payload) as RollResult) : null;
  const shooterTokenId = (roll?.attack?.system as { attackerTokenId?: unknown } | undefined)
    ?.attackerTokenId;
  if (typeof shooterTokenId !== 'string') return;
  const shooter = await deps.ctx.prisma.token.findUnique({ where: { id: shooterTokenId } });
  if (!shooter) {
    if (user.role === ROLE_GM) return;
    throw new RealtimeError('NOT_THE_SHOOTER');
  }
  const rollingCharacterId =
    source.kind === 'character' ? source.character.id : source.token.characterId;
  const same =
    source.kind === 'statist' && source.token.id === shooter.id
      ? true
      : shooter.characterId !== null && rollingCharacterId === shooter.characterId;
  if (!same) throw new RealtimeError('NOT_THE_SHOOTER');
}

/** Attack cards whose damage roll is being made right now (#56). */
export const damageRollsInFlight = new Set<number>();
