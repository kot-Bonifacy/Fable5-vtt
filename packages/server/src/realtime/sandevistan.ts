import type {
  CharacterSandevistanAck,
  CharacterSandevistanPayload,
  CpredCharacterData,
} from '@vtt/shared';
import {
  CPRED_ACTION_SANDEVISTAN,
  CPRED_SANDEVISTAN_BONUS,
  ROLE_GM,
  cpredSandevistanOn,
  cpredSandevistanRefusal,
  mergeCharacterData,
  parseCharacterData,
} from '@vtt/shared';
import type { Character } from '../generated/prisma/client.js';
import { withCampaignLock } from './campaign-lock.js';
import { characterFigure } from './character-figure.js';
import { emitCharacterUpsert, toCharacterView } from './character-io.js';
import { requireRollableCharacter } from './rolls/roller.js';
import { campaignInCombat } from './combat-lock.js';
import { findCombatantForToken } from './combat-rows.js';
import { postRecoveryCard } from './recovery.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { effectClockForCharacter } from './stat-effects.js';
import { requireTurnSpend } from './turn-spend.js';

/**
 * Sandevistan (etap 79f, G5; s. 359). „Włącz” zapisuje na karcie stan
 * z terminami (`cpredSandevistanOn`) — +3 do rzutów na Inicjatywę liczy potem
 * `cpredSheetInitiative`, a gaśnie przemiatanie zegarów
 * (`expireSheetStatEffects`).
 *
 * Koszt (decyzja MG z 05.12): poza walką nic; w walce nic, dopóki figura
 * karty nie ma Inicjatywy (runda 0, spóźniony rzut) — wtedy +3 wchodzi do tego
 * rzutu; po rzucie — Akcja w swojej turze (`requireTurnSpend`), a premia
 * działa od następnego rzutu Inicjatywy.
 *
 * Stan statysty (karta bez właściciela) widzi tylko MG — karta czatu nie
 * idzie, a linia Akcji jest cicha (ta sama zasada co UC statysty, 79d1 B7).
 */

async function saveSheet(
  deps: RealtimeDeps,
  campaignId: string,
  card: Character,
  data: CpredCharacterData,
): Promise<void> {
  const saved = await deps.ctx.prisma.character.update({
    where: { id: card.id },
    data: { data: JSON.stringify(data) },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
}

function isPublicCard(card: Character): boolean {
  return card.ownerId !== null || card.heldOwnerId !== null;
}

export const characterSandevistanEvent = defineEvent<
  CharacterSandevistanPayload,
  CharacterSandevistanAck
>({
  name: 'character:sandevistan',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = socket.data.campaign?.id;
    if (!campaignId) throw new RealtimeError('NO_CAMPAIGN');
    const card = await requireRollableCharacter(deps, campaignId, user, payload?.characterId);
    const sceneId = socket.data.viewedSceneId ?? null;

    if (payload?.action === 'reset') {
      if (user.role !== ROLE_GM) throw new RealtimeError('FORBIDDEN');
      return withCampaignLock(campaignId, async () => {
        const fresh = await deps.ctx.prisma.character.findUniqueOrThrow({ where: { id: card.id } });
        const data = parseCharacterData(fresh.data, deps.ctx.cpred);
        if (data.sandevistan !== null) {
          await saveSheet(deps, campaignId, fresh, mergeCharacterData(data, { sandevistan: null }));
        }
        return { spentAction: false, countsNow: false };
      });
    }
    if (payload?.action !== undefined && payload.action !== 'on') {
      throw new RealtimeError('BAD_REQUEST');
    }

    const clock = await effectClockForCharacter(deps, campaignId, card.id, sceneId);
    const data = parseCharacterData(card.data, deps.ctx.cpred);
    const refusal = cpredSandevistanRefusal(data, clock.minutes);
    if (refusal) throw new RealtimeError(refusal);

    // Czy figura karty ma już Inicjatywę w trwającej walce — od tego zależy koszt.
    let rolled = false;
    let figure: Awaited<ReturnType<typeof characterFigure>> = null;
    if (await campaignInCombat(deps.ctx.prisma, campaignId)) {
      figure = await characterFigure(deps, campaignId, card.id, undefined, sceneId);
      if (figure) {
        const combatant = await findCombatantForToken(
          deps.ctx.prisma,
          figure.scene.id,
          figure.token.id,
        );
        rolled = combatant !== null && combatant.combatant.initiative !== null;
      }
    }
    if (rolled && figure) {
      await requireTurnSpend(
        deps,
        campaignId,
        figure.scene,
        figure.token.id,
        { kind: 'action', actionId: CPRED_ACTION_SANDEVISTAN },
        user,
        CPRED_ACTION_SANDEVISTAN,
        { silent: !isPublicCard(card) },
      );
    }

    await withCampaignLock(campaignId, async () => {
      const fresh = await deps.ctx.prisma.character.findUniqueOrThrow({ where: { id: card.id } });
      const now = parseCharacterData(fresh.data, deps.ctx.cpred);
      await saveSheet(
        deps,
        campaignId,
        fresh,
        mergeCharacterData(now, { sandevistan: cpredSandevistanOn(clock) }),
      );
    });

    if (isPublicCard(card)) {
      await postRecoveryCard(
        deps,
        campaignId,
        user,
        {
          actor: card.name,
          title: 'Sandevistan',
          hp: 0,
          lines: [
            rolled
              ? `Włącza Sandevistan — +${CPRED_SANDEVISTAN_BONUS} do rzutów na Inicjatywę przez minutę, od następnego rzutu.`
              : `Włącza Sandevistan — +${CPRED_SANDEVISTAN_BONUS} do rzutów na Inicjatywę przez minutę.`,
          ],
          note: 'Potem godzina przerwy (s. 359).',
          tone: 'success',
        },
        sceneId,
        { characterId: card.id },
      );
    }
    return { spentAction: rolled, countsNow: !rolled };
  },
});
