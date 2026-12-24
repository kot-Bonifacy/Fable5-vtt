import type { CpredAttackMeta, DamageLogEntry, RollResult } from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { CombatRow } from './combat-rows.js';
import { readCombatSighting } from './combat-view.js';

/** Jeden atak tej walki: kto i w kogo (wybuch — w kilku naraz). */
export interface FightAttack {
  attackerTokenId: string;
  targetTokenIds: string[];
}

/** Karta ataku, który założył walkę, jest starsza od niej o chwilę obsługi. */
const FOUNDING_ATTACK_MS = 5_000;

/**
 * Kto kogo zaatakował w tej walce, w kolejności (etap 83d) — z kart ataku na
 * czacie, więc przeżywa restart serwera i nie jest drugim dziennikiem. Atak,
 * który walkę założył (etap 82), padł przed nią, więc dokłada go `sighting`.
 *
 * Czyta to pies: napastnik jego albo pana wolno mu ugryźć z własnej woli,
 * a ostatni cel pana jest celem „Bierz go!” z czatu.
 */
export async function fightAttacks(
  prisma: PrismaClient,
  campaignId: string,
  combat: CombatRow,
): Promise<FightAttack[]> {
  const attacks: FightAttack[] = (readCombatSighting(combat.sighting)?.attacks ?? []).flatMap(
    (row) =>
      row.attackerId
        ? [{ attackerTokenId: row.attackerId, targetTokenIds: [...row.targetIds] }]
        : [],
  );
  const rows = await prisma.chatMessage.findMany({
    where: {
      campaignId,
      createdAt: { gte: new Date(combat.createdAt.getTime() - FOUNDING_ATTACK_MS) },
      payload: { contains: '"attackerTokenId"' },
    },
    orderBy: { id: 'asc' },
    select: { payload: true },
  });
  for (const row of rows) {
    let attack: RollResult['attack'];
    try {
      attack = (JSON.parse(row.payload ?? '') as RollResult).attack;
    } catch {
      continue;
    }
    const meta = attack?.system as Partial<CpredAttackMeta> | undefined;
    if (!attack || !meta?.attackerTokenId) continue;
    attacks.push({
      attackerTokenId: meta.attackerTokenId,
      targetTokenIds: [
        ...(meta.targetTokenId ? [meta.targetTokenId] : []),
        ...(attack.area?.targets ?? []).flatMap((target) =>
          target.tokenId ? [target.tokenId] : [],
        ),
      ],
    });
  }
  return attacks;
}

function parsed<T>(payload: string | null): T | null {
  try {
    return JSON.parse(payload ?? '') as T;
  } catch {
    return null;
  }
}

/**
 * Kto w tej walce zabrał tej figurze PW (etap 88a, decyzja MG z 20.12.2026:
 * pies rusza na tego, kto zranił pana). Z czatu, jak `fightAttacks`: wpis
 * obrażeń → rzut obrażeń (`damage.attackMessageId`) albo wprost karta ataku
 * (gaz, EMP) → `attackerTokenId`. Pudło i obrażenia, które zjadł pancerz, się
 * nie liczą; obrażenia bez karty ataku (strefa, ogień) nie mają sprawcy.
 */
export async function fightWounders(
  prisma: PrismaClient,
  campaignId: string,
  combat: CombatRow,
  tokenId: string,
): Promise<Set<string>> {
  const hurts = await prisma.chatMessage.findMany({
    where: {
      campaignId,
      kind: 'damage',
      createdAt: { gte: new Date(combat.createdAt.getTime() - FOUNDING_ATTACK_MS) },
      payload: { contains: JSON.stringify({ targetTokenId: tokenId }).slice(1, -1) },
    },
    select: { payload: true },
  });
  const rollIds = new Set<number>();
  const attackIds = new Set<number>();
  for (const row of hurts) {
    const entry = parsed<DamageLogEntry>(row.payload);
    if (!entry || entry.targetTokenId !== tokenId || !(entry.hpLost > 0)) continue;
    if (entry.attackMessageId !== undefined) attackIds.add(entry.attackMessageId);
    else if (entry.sourceMessageId !== undefined) rollIds.add(entry.sourceMessageId);
  }
  if (rollIds.size > 0) {
    const rolls = await prisma.chatMessage.findMany({
      where: { campaignId, id: { in: [...rollIds] } },
      select: { payload: true },
    });
    for (const row of rolls) {
      const id = parsed<RollResult>(row.payload)?.damage?.attackMessageId;
      if (id !== undefined) attackIds.add(id);
    }
  }
  const wounders = new Set<string>();
  if (attackIds.size === 0) return wounders;
  const cards = await prisma.chatMessage.findMany({
    where: { campaignId, id: { in: [...attackIds] } },
    select: { payload: true },
  });
  for (const row of cards) {
    const meta = parsed<RollResult>(row.payload)?.attack?.system as
      Partial<CpredAttackMeta> | undefined;
    if (meta?.attackerTokenId) wounders.add(meta.attackerTokenId);
  }
  return wounders;
}

/**
 * Kto zadał ten jeden cios (etap 88b) — ta sama droga co `fightWounders`: wpis
 * obrażeń → rzut obrażeń albo wprost karta ataku → `attackerTokenId`. `null` —
 * cios bez sprawcy (strefa, ogień, ręka MG na pasku).
 */
export async function damageAttacker(
  prisma: PrismaClient,
  campaignId: string,
  entry: Pick<DamageLogEntry, 'attackMessageId' | 'sourceMessageId'>,
): Promise<string | null> {
  let attackId = entry.attackMessageId;
  if (attackId === undefined && entry.sourceMessageId !== undefined) {
    const roll = await prisma.chatMessage.findFirst({
      where: { campaignId, id: entry.sourceMessageId },
      select: { payload: true },
    });
    attackId = parsed<RollResult>(roll?.payload ?? null)?.damage?.attackMessageId;
  }
  if (attackId === undefined) return null;
  const card = await prisma.chatMessage.findFirst({
    where: { campaignId, id: attackId },
    select: { payload: true },
  });
  const meta = parsed<RollResult>(card?.payload ?? null)?.attack?.system as
    Partial<CpredAttackMeta> | undefined;
  return meta?.attackerTokenId ?? null;
}
