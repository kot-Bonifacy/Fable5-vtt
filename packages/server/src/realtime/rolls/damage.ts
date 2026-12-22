import type {
  CpredAmmoProfile,
  CpredCharacterData,
  CpredDamagePlan,
  CpredRollRequest,
  RollDamageMeta,
  RollResult,
  SessionUser,
} from '@vtt/shared';
import { ROLE_GM, cpredWithMountWeapons, hitLocationLabel, isCpredAimPoint } from '@vtt/shared';
import type { RealtimeDeps } from '../registry.js';
import { RealtimeError } from '../registry.js';
import type { RollSource } from './roller.js';
import { rewriteAttackCard, settleDamageRoll } from '../damage.js';
import { mountRowForDamage } from '../vehicle-mounts.js';
import type { RollAsk, RollKind } from './kind.js';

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
async function requireAttackShooter(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  request: CpredRollRequest,
  source: RollSource,
): Promise<void> {
  if (request.attackMessageId === undefined) return;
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
const damageRollsInFlight = new Set<number>();

/**
 * Fills in the parts of a damage request that follow from an attack (stage 16).
 *
 * The client sends `attackMessageId` and nothing else about the damage; the
 * notation, the autofire multiplier, the hit location and the target all come
 * off the stored attack, so nobody can roll a ×4 burst that never happened.
 */
async function resolveDamageRequest({
  deps,
  campaignId,
  request,
}: RollAsk): Promise<CpredRollRequest> {
  if (request.attackMessageId === undefined) return request;

  if (!Number.isInteger(request.attackMessageId)) throw new RealtimeError('BAD_REQUEST');
  const message = await deps.ctx.prisma.chatMessage.findUnique({
    where: { id: request.attackMessageId },
  });
  if (!message || message.campaignId !== campaignId || !message.payload) {
    throw new RealtimeError('MESSAGE_NOT_FOUND');
  }
  const roll = JSON.parse(message.payload) as RollResult;
  const attack = roll.attack;
  // A charge that missed still went off — it just went off somewhere else
  // (s. 174, stage 16d). „Nie trafiłeś" is about the square that was aimed at,
  // so an area card offers its damage on both branches; everything else still
  // needs a hit before there is anything to roll.
  if (!attack || (attack.hit !== true && !attack.area)) throw new RealtimeError('NOT_A_HIT');
  // One hit, one damage roll (#56, decyzja MG z 03.10). Until then the button
  // on an old card rolled again whenever it was pressed — in somebody else's
  // turn, too — and every roll was a fresh card for „Zastosuj".
  if (attack.damageRollId !== undefined) throw new RealtimeError('DAMAGE_ALREADY_ROLLED');
  // „Unik przed obrażeniami" (03.10): whoever may still dodge or jump clear
  // answers first, because the damage now lands the moment it is rolled.
  if (attack.evasionPending && attack.evasionPending.length > 0) {
    throw new RealtimeError('AWAITING_EVASION');
  }

  const system = attack.system as {
    location?: unknown;
    weaponRowId?: unknown;
    ammo?: CpredAmmoProfile;
    aimedAt?: unknown;
    halvesArmor?: unknown;
    ignoresArmor?: unknown;
    weakSpot?: unknown;
    barrierSp?: unknown;
    attackerTokenId?: unknown;
  };
  // Where the line through a barrier starts, should „Zastosuj" be pointed at
  // somebody this attack never named (stage 42b): the crater of a blast, which
  // stays put, or the shooter of a shot or a cone, wherever they stand by then.
  const barrierFrom =
    attack.area && attack.area.shape !== 'cone'
      ? { sceneId: attack.area.sceneId, x: attack.area.centre.x, y: attack.area.centre.y }
      : typeof system.attackerTokenId === 'string'
        ? { tokenId: system.attackerTokenId }
        : null;
  return {
    ...request,
    ...(typeof system.weaponRowId === 'string' ? { weaponRowId: system.weaponRowId } : {}),
    // The round that was actually fired, off the stored attack — the magazine
    // may hold something else by now, and the shot was fired then (stage 16g).
    ...(system.ammo ? { ammo: system.ammo } : {}),
    ...(system.location === 'head' ? { location: 'head' as const } : { location: 'body' as const }),
    // The Aimed Shot the −8 was paid for (s. 170), from the same stored card:
    // the leg breaks because of the attack that happened, not because of what
    // the client says now.
    ...(isCpredAimPoint(system.aimedAt) ? { aimedAt: system.aimedAt } : {}),
    // „Obrażenia zadane każdym rodzajem broni białej ignorują połowę pancerza"
    // (s. 176) — decided by the attack, carried by its card, applied when the
    // damage lands. A client saying so itself would be halving armour at will.
    ...(system.halvesArmor === true ? { halvesArmor: true as const } : {}),
    ...(system.ignoresArmor === true ? { ignoresArmor: true as const } : {}),
    // „Wykrycie słabości" was earned when the Attack landed, not now: the
    // server booked it against the Round back then and wrote the number onto
    // the card. Here it is only read (stage 30a).
    ...(Number.isInteger(system.weakSpot) && (system.weakSpot as number) > 0
      ? { weakSpot: system.weakSpot as number }
      : {}),
    // The fence the shot went through (stage 42b), measured when it was fired —
    // the same rail as `halvesArmor`, and for the same reason.
    ...(Number.isInteger(system.barrierSp) && (system.barrierSp as number) > 0
      ? { barrierSp: system.barrierSp as number }
      : {}),
    ...(barrierFrom ? { barrierFrom } : {}),
    ...(attack.damageNotation ? { damageNotation: attack.damageNotation } : {}),
    ...(attack.damageMultiplier ? { damageMultiplier: attack.damageMultiplier } : {}),
    ...(attack.targetTokenId ? { targetTokenId: attack.targetTokenId } : {}),
    ...(attack.targetCoverId !== undefined ? { targetCoverId: attack.targetCoverId } : {}),
    ...(attack.targetVehicleId !== undefined ? { targetVehicleId: attack.targetVehicleId } : {}),
    ...(attack.targetVehicleId !== undefined && attack.targetWindow
      ? { targetWindow: attack.targetWindow }
      : {}),
    // Only the ones the blast actually reached: whoever a wall spared, or who
    // jumped clear, is not on the list „Zastosuj wszystkim" works from.
    ...(attack.area
      ? { areaTargets: attack.area.targets.filter((target) => target.spared === undefined) }
      : {}),
  };
}

/**
 * Damage rolls carry what „Zastosuj na celu" needs; the total itself is read
 * back from this stored message when the GM applies it.
 */
function damageMeta(damage: CpredDamagePlan): RollDamageMeta {
  return {
    location: damage.location,
    locationLabel: hitLocationLabel(damage.location),
    weaponName: damage.weaponName,
    ...(damage.ignoreArmor ? { ignoreArmor: true } : {}),
    ...(damage.multiplier ? { multiplier: damage.multiplier } : {}),
    ...(damage.afterMultiplier ? { afterMultiplier: damage.afterMultiplier } : {}),
    ...(damage.targetTokenId ? { targetTokenId: damage.targetTokenId } : {}),
    ...(damage.targetCoverId !== undefined ? { targetCoverId: damage.targetCoverId } : {}),
    ...(damage.targetVehicleId !== undefined ? { targetVehicleId: damage.targetVehicleId } : {}),
    ...(damage.targetVehicleId !== undefined && damage.targetWindow
      ? { targetWindow: damage.targetWindow }
      : {}),
    ...(damage.areaTargets ? { areaTargets: damage.areaTargets } : {}),
    ...(damage.attackMessageId !== undefined ? { attackMessageId: damage.attackMessageId } : {}),
    // Stage 16g: the round travels with the damage, so „Zastosuj" knows how
    // much armour to wear off and whether the target catches fire; the aim
    // point (s. 170) rides along for the same reason. Opaque to the dice
    // engine (`RollDamageMeta.system`) — CP RED puts it in, CP RED reads it out.
    ...(damage.ammo ||
    damage.aimedAt ||
    damage.halvesArmor ||
    damage.barrierSp ||
    damage.barrierFrom
      ? {
          system: {
            ...(damage.ammo ? { ammo: damage.ammo } : {}),
            ...(damage.aimedAt ? { aimedAt: damage.aimedAt } : {}),
            ...(damage.halvesArmor ? { halvesArmor: true } : {}),
            // Stage 42b: the barrier on the line to the named target, and where
            // that line starts for anybody else „Zastosuj" is pointed at.
            ...(damage.barrierSp ? { barrierSp: damage.barrierSp } : {}),
            ...(damage.barrierFrom ? { barrierFrom: damage.barrierFrom } : {}),
          },
        }
      : {}),
  };
}

/**
 * Dwa naciśnięcia „Obrażenia” naraz przeszłyby oba przez kartę, zanim któreś ją
 * oznaczy (#56) — ten sam wyścig, który `appliesInFlight` zamyka dla „Zastosuj”.
 */
export async function onePerAttack<T>(
  request: CpredRollRequest | undefined,
  run: () => Promise<T>,
): Promise<T> {
  const attackMessageId = request?.kind === 'damage' ? request.attackMessageId : undefined;
  if (typeof attackMessageId !== 'number') return run();
  if (damageRollsInFlight.has(attackMessageId)) throw new RealtimeError('DAMAGE_ALREADY_ROLLED');
  damageRollsInFlight.add(attackMessageId);
  try {
    return await run();
  } finally {
    damageRollsInFlight.delete(attackMessageId);
  }
}

/** Karta, z której idą obrażenia: strzelca, a przy broni pokładowej (65d2) z jej wierszem. */
export async function sheetForDamage(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  request: CpredRollRequest,
  source: RollSource,
): Promise<CpredCharacterData> {
  await requireAttackShooter(deps, campaignId, user, request, source);
  const mountRow = await mountRowForDamage(deps, campaignId, request.weaponRowId);
  return mountRow ? cpredWithMountWeapons(source.data, [mountRow]) : source.data;
}

export const damageRoll: RollKind = {
  resolve: resolveDamageRequest,

  async settle({ plan }, result) {
    if (plan.damage) result.damage = damageMeta(plan.damage);
  },

  // The hit has had its damage (#56), and the damage lands by itself on whom
  // the attack named (03.10, decyzja MG po T8b). After the card, so every
  // client already holds the roll the log entry and the new hit points queue
  // behind — they show when the dice stop, not before (`rollPresentation`).
  async afterCard({ deps, campaignId, user, request }, result, messageId) {
    if (request.attackMessageId === undefined || !result.damage) return;
    await rewriteAttackCard(deps, campaignId, request.attackMessageId, (attack) => ({
      ...attack,
      damageRollId: messageId,
    }));
    await settleDamageRoll(deps, campaignId, user, messageId, result);
  },
};
