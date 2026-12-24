import {
  cpredDebtsFallingDue,
  formatEddies,
  mergeCharacterData,
  parseCharacterData,
  type CpredDebt,
} from '@vtt/shared';
import type { Character } from '../generated/prisma/client.js';
import { campaignGmUser } from './campaign-gm.js';
import { emitCharacterUpsert, toCharacterView } from './character-io.js';
import { deliverChatMessageTo, insertChatMessage } from './chat-io.js';
import type { RealtimeDeps } from './registry.js';

/**
 * Dług po terminie (etap 92p) — osobno od `debts.ts`, bo termin mija razem z innymi
 * efektami w `stat-effects.ts`, a spłata idzie przez portfel z `economy.ts`.
 */

/**
 * Przemiatanie zegara świata: raty, którym minął termin. Oznacza je jako
 * zaległe, zamyka targ i pisze MG jeden wiersz na kartę — gracz widzi ratę
 * „po terminie” na swojej karcie, bez wiersza czatu.
 */
export async function markDebtsOverdue(
  deps: RealtimeDeps,
  campaignId: string,
  character: Character,
  minutes: number | null,
): Promise<Character> {
  const data = parseCharacterData(character.data, deps.ctx.cpred);
  const due = cpredDebtsFallingDue(data.debts, minutes);
  if (due.length === 0) return character;
  const debts: CpredDebt[] = data.debts.map((row) =>
    due.includes(row) ? { ...row, overdue: true as const } : row,
  );
  const saved = await deps.ctx.prisma.character.update({
    where: { id: character.id },
    data: { data: JSON.stringify(mergeCharacterData(data, { debts, halfLaterClosed: true })) },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));

  const gm = await campaignGmUser(deps.ctx.prisma, campaignId);
  if (gm) {
    const list = due
      .map((row) => `${formatEddies(row.amount)} ed u: ${row.creditor || 'sprzedawca'}`)
      .join('; ');
    const message = await insertChatMessage(deps.ctx.prisma, {
      campaignId,
      authorId: gm.id,
      kind: 'gmaction',
      text:
        `${character.name}: minął termin raty „pół teraz, pół za miesiąc” (${list}). ` +
        'Targ zamknięty na zawsze; co zrobi wierzyciel — decyzja MG (Spłać / Umorz na karcie Fixera).',
    });
    await deliverChatMessageTo(deps, campaignId, message, [], true);
  }
  return saved;
}
