import type { CpredAttackMeta, RollResult } from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import { readCombatSighting, type CombatRow } from './combat.js';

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
