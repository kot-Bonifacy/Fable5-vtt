import type { Scene, Token } from '../generated/prisma/client.js';
import { findCombatantForToken } from './combat-rows.js';
import { RealtimeError, type RealtimeDeps } from './registry.js';
import { requireCampaignToken } from './token-rows.js';

/**
 * Figura karty na scenie (etap 92p) — liść: kto wydaje Akcję, gdy zdarzenie zna
 * tylko kartę postaci.
 */

/**
 * Figura, przez którą karta działa na stole (etap 71c0, #84).
 *
 * Zdolności wołane z karty postaci (Zmysł Walki, Prowizorka, Wsparcie) płacą
 * Akcję figurą w trwającej walce. Dotąd płaciły tylko wtedy, gdy klient sam
 * podał `tokenId` — panel karty go nie wysyłał, a podrobione zdarzenie bez
 * niego szło za darmo. Teraz serwer szuka sam: najpierw figura tej karty
 * grająca w walce od rundy 1, potem figura na scenie, którą gniazdo ogląda.
 * `tokenId` z ładunku dalej wskazuje figurę wprost (musi należeć do karty).
 *
 * `null` = karta nie stoi na żadnej scenie, którą da się wskazać — działa
 * „w fikcji”, bez Akcji (poza walką i tak nic nie kosztuje).
 */
export async function characterFigure(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
  tokenId: unknown,
  viewedSceneId: string | null | undefined,
): Promise<{ token: Token; scene: Scene } | null> {
  if (tokenId !== undefined) {
    const found = await requireCampaignToken(deps.ctx.prisma, campaignId, tokenId);
    if (found.token.characterId !== characterId) throw new RealtimeError('BAD_REQUEST');
    return found;
  }
  const tokens = await deps.ctx.prisma.token.findMany({
    where: { characterId, scene: { campaignId } },
    include: { scene: true },
    orderBy: { id: 'asc' },
  });
  const split = tokens.map(({ scene, ...token }) => ({ token: token as Token, scene }));
  for (const candidate of split) {
    if (await findCombatantForToken(deps.ctx.prisma, candidate.scene.id, candidate.token.id)) {
      return candidate;
    }
  }
  return split.find((candidate) => candidate.scene.id === viewedSceneId) ?? null;
}
