import type { TokenEffectPayload } from '@vtt/shared';
import { ROLE_GM } from '@vtt/shared';
import {
  mergeSheetCarry,
  readSheetStatusData,
  sheetPeriodicDamage,
  sheetStatusHasDialableDamage,
  writeSheetStatusData,
  type SheetTurnCarry,
} from '../sheets.js';
import { readTokenStatuses } from './combat-rows.js';
import { RealtimeError, defineEvent, requireCampaignId, type RealtimeDeps } from './registry.js';
import { requireCampaignToken } from './token-rows.js';
import { emitTokenUpsert, emitTokensById } from './tokens/emit.js';

/**
 * Efekty tury zapisane na figurze: ogień, dług na kolejną turę, przyszpilenie
 * i cofnięcie ich wartości. Zadaje je broń, amunicja i strefy; rozlicza je zmiana
 * tury, wyżej, w `turn-advance.ts`.
 */

/** The two moments a turn hands control to the game system. */
export type TurnPhase = 'turn-start' | 'turn-end';

/**
 * A wound that owes the *next* turn its Action, written onto the tracker row of
 * whoever it landed on. Called from the damage path, which is the only place
 * that knows an injury was drawn — and which may well be running on somebody
 * else's turn.
 *
 * A target who is not in the fight simply has nowhere to owe it; the GM plays
 * that out by hand, exactly as they do a statist's Critical Injury.
 */
export async function oweCarryToToken(
  deps: RealtimeDeps,
  sceneId: string,
  tokenId: string,
  carry: SheetTurnCarry,
): Promise<void> {
  const combat = await deps.ctx.prisma.combat.findUnique({
    where: { sceneId },
    include: { combatants: true },
  });
  if (!combat) return;
  const row = combat.combatants.find((entry) => entry.tokenId === tokenId);
  if (!row) return;
  const merged = mergeSheetCarry(
    row.nextTurnState ? (JSON.parse(row.nextTurnState) as SheetTurnCarry) : null,
    carry,
  );
  await deps.ctx.prisma.combatant.update({
    where: { id: row.id },
    data: { nextTurnState: merged ? JSON.stringify(merged) : null },
  });
}

/**
 * The GM sets a periodic status, with its number (stage 14e).
 *
 * A GM event because the *source* of a fire is never in the model: the VTT does
 * not know that the barrel exploded or that the character is under water. What
 * it does know is what a status costs once it is there, which is exactly the
 * division of labour „ruch utrudniony" settled in 14c.
 *
 * Both halves in one call, because at the table it is one sentence — and the
 * dial is refused for a status the rules compute themselves (drowning is BODY,
 * whatever the client sends).
 */
export const tokenEffectEvent = defineEvent<TokenEffectPayload, { statuses: string[] }>({
  name: 'token:effect',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const statusId = payload?.statusId;
    if (typeof statusId !== 'string' || !deps.ctx.statuses.ids.has(statusId)) {
      throw new RealtimeError('BAD_REQUEST');
    }
    if (typeof payload?.active !== 'boolean') throw new RealtimeError('BAD_REQUEST');
    const { token, scene } = await requireCampaignToken(
      deps.ctx.prisma,
      campaignId,
      payload?.tokenId,
    );

    const statuses = readTokenStatuses(token.statuses);
    const next = payload.active
      ? statuses.includes(statusId)
        ? statuses
        : [...statuses, statusId]
      : statuses.filter((id) => id !== statusId);

    // A number only sticks to a status whose damage the rules let anybody set.
    let damage: number | null = null;
    if (payload.active && sheetStatusHasDialableDamage(statusId)) {
      const requested = payload.damage;
      if (requested !== undefined && requested !== null) {
        if (!Number.isInteger(requested) || requested < 0 || requested > EFFECT_DAMAGE_MAX) {
          throw new RealtimeError('BAD_REQUEST');
        }
        damage = requested;
      }
    }

    const saved = await deps.ctx.prisma.token.update({
      where: { id: token.id },
      data: {
        statuses: JSON.stringify(next),
        statusData: writeSheetStatusData(token.statusData, statusId, damage),
      },
    });
    await emitTokenUpsert(deps, campaignId, scene, saved);
    return { statuses: next };
  },
});

/** Highest per-turn damage the GM may dial in — a sanity rail, not a rule. */
const EFFECT_DAMAGE_MAX = 100;

/**
 * Pins a token that lost its WILL check against suppressive fire (stage 16's
 * forced check, stage 14e's consequence). Soft by design: the map has no cover
 * model, so the status nags rather than refuses, and it lifts by itself at the
 * end of the pinned token's own turn.
 */
export async function pinToken(
  deps: RealtimeDeps,
  campaignId: string,
  tokenId: string,
  statusId: string,
): Promise<void> {
  const token = await deps.ctx.prisma.token.findUnique({ where: { id: tokenId } });
  if (!token) return;
  const statuses = readTokenStatuses(token.statuses);
  if (statuses.includes(statusId)) return;
  await deps.ctx.prisma.token.update({
    where: { id: tokenId },
    data: { statuses: JSON.stringify([...statuses, statusId]) },
  });
  await emitTokensById(deps, campaignId, [tokenId]);
}

/** What setting a periodic status did, so „Cofnij" can put it back. */
export interface AppliedStatusEffect {
  statusId: string;
  /** True when the token was not carrying the status before. */
  added: boolean;
  /** The number it carried before, or null when it had none. */
  damageBefore: number | null;
}

/**
 * Sets a burning (or otherwise periodic) status with the number the *source*
 * dictates — a round of incendiary ammunition burns for 2, a flamethrower for 4
 * (stages 16g, s. 346 and 348).
 *
 * „Efekty tego ataku z kilku źródeł nie kumulują się" (s. 346), and the
 * flamethrower says how they combine instead: „ten efekt zastępuje efekt
 * podpalenia zadający mniejsze obrażenia". So two fires are not two fires — the
 * fiercer one wins, and a weaker one changes nothing at all.
 */
export async function igniteToken(
  deps: RealtimeDeps,
  campaignId: string,
  tokenId: string,
  effect: { statusId: string; damage: number },
): Promise<AppliedStatusEffect | null> {
  const token = await deps.ctx.prisma.token.findUnique({ where: { id: tokenId } });
  if (!token) return null;
  const statuses = readTokenStatuses(token.statuses);
  const values = readSheetStatusData(token.statusData);
  const before = values[effect.statusId];
  const carried = statuses.includes(effect.statusId);
  const current = carried ? (before ?? defaultPeriodicDamage(effect.statusId)) : 0;
  if (carried && current >= effect.damage) return null;

  await deps.ctx.prisma.token.update({
    where: { id: tokenId },
    data: {
      statuses: JSON.stringify(carried ? statuses : [...statuses, effect.statusId]),
      statusData: writeSheetStatusData(token.statusData, effect.statusId, effect.damage),
    },
  });
  await emitTokensById(deps, campaignId, [tokenId]);
  return {
    statusId: effect.statusId,
    added: !carried,
    damageBefore: before === undefined ? null : before,
  };
}

/** Puts a status's number back where it was; used by „Cofnij" (stage 16g). */
export async function restoreStatusValues(
  deps: RealtimeDeps,
  campaignId: string,
  tokenId: string,
  values: Readonly<Record<string, number | null>>,
): Promise<void> {
  const entries = Object.entries(values);
  if (entries.length === 0) return;
  const token = await deps.ctx.prisma.token.findUnique({ where: { id: tokenId } });
  if (!token) return;
  let statusData = token.statusData;
  for (const [statusId, damage] of entries) {
    statusData = writeSheetStatusData(statusData, statusId, damage);
  }
  await deps.ctx.prisma.token.update({ where: { id: tokenId }, data: { statusData } });
  await emitTokensById(deps, campaignId, [tokenId]);
}

/** How hard this status burns when nobody set a number — the table's own value. */
function defaultPeriodicDamage(statusId: string): number {
  const due = [
    ...sheetPeriodicDamage([statusId], 'turn-end'),
    ...sheetPeriodicDamage([statusId], 'turn-start'),
  ];
  return due[0]?.damage ?? 0;
}
