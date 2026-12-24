import type { CharacterStashPayload, CpredCharacterData, SessionUser } from '@vtt/shared';
import {
  CPRED_ACTION_STASH,
  CPRED_STASH_LABELS,
  cpredChromeWeaponRowId,
  cpredCoatBlade,
  cpredDrawnWeapons,
  cpredFangsInject,
  cpredStashKindOf,
  cpredStashPut,
  cpredStashTake,
  cpredStatEffectDeadlines,
  describeCpredStatEffectTimer,
  mergeCharacterData,
  parseCharacterData,
} from '@vtt/shared';
import type { Character } from '../generated/prisma/client.js';
import { characterFigure } from './character-figure.js';
import { emitCharacterUpsert, toCharacterView } from './character-io.js';
import { postPrivateRecoveryCard } from './chems.js';
import { campaignInCombat } from './combat-lock.js';
import { builtInLookupOf } from './cyberware.js';
import { requireOwnCharacter } from './inventory.js';
import { shopCatalogFor } from './merchant.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { effectClockForCharacter } from './stat-effects.js';
import { emitTokensOfCharacter } from './tokens/emit.js';
import { requireTurnSpend } from './turn-spend.js';

/**
 * Schowek w ciele (etap 79h2, G13; zasady w `shared/systems/cpred/chromestash.ts`).
 *
 * Właściciel karty (albo MG) chowa jedną rzecz w Kieszeni podskórnej, Ukrytej
 * kaburze albo w schowku Wampirków, wyjmuje ją i wstrzykuje fiolkę z Wampirków
 * w kły. Schowanie i wyjęcie w walce kosztują Akcję (`CPRED_ACTION_STASH`),
 * „Wstrzyknij” — nic (s. 362). Karta czatu idzie tylko do właściciela i MG:
 * schowek ma być tajemnicą przed stołem.
 */

function newRowId(): string {
  return Math.random().toString(36).slice(2, 10);
}

async function saveSheet(
  deps: RealtimeDeps,
  campaignId: string,
  character: Character,
  data: CpredCharacterData,
): Promise<void> {
  const saved = await deps.ctx.prisma.character.update({
    where: { id: character.id },
    data: { data: JSON.stringify(data) },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
  await emitTokensOfCharacter(deps, campaignId, saved);
}

/** Akcja za schowek — tylko gdy kampania walczy, a karta ma figurę w starciu. */
async function spendStashAction(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  character: Character,
  sceneId: string | null | undefined,
  note: string,
): Promise<void> {
  if (!(await campaignInCombat(deps.ctx.prisma, campaignId))) return;
  const found = await characterFigure(deps, campaignId, character.id, undefined, sceneId);
  if (!found) return;
  await requireTurnSpend(
    deps,
    campaignId,
    found.scene,
    found.token.id,
    { kind: 'action', actionId: CPRED_ACTION_STASH },
    user,
    CPRED_ACTION_STASH,
    { silent: true, note },
  );
}

export const characterStashEvent = defineEvent<CharacterStashPayload, { ok: true }>({
  name: 'character:stash',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = socket.data.campaign?.id;
    if (!campaignId) throw new RealtimeError('NO_CAMPAIGN');
    const character = await requireOwnCharacter(
      deps.ctx.prisma,
      campaignId,
      user,
      payload?.characterId,
    );
    const stashRowId = payload?.stashRowId;
    if (typeof stashRowId !== 'string' || stashRowId.length === 0) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const data = parseCharacterData(character.data, deps.ctx.cpred);
    const piece = data.cyberware.find((row) => row.id === stashRowId);
    const kind = piece ? cpredStashKindOf(piece) : null;
    if (!piece || !kind) throw new RealtimeError('NOT_A_STASH');
    const sceneId = socket.data.viewedSceneId;
    const where = CPRED_STASH_LABELS[kind];

    switch (payload?.action) {
      case 'put': {
        const item = payload.item;
        if (
          !item ||
          (item.list !== 'gear' && item.list !== 'weapons') ||
          typeof item.rowId !== 'string'
        ) {
          throw new RealtimeError('BAD_REQUEST');
        }
        const catalog = await shopCatalogFor(deps, campaignId);
        const { resolveWeaponRow } = builtInLookupOf(deps, catalog.entryOf);
        const put = cpredStashPut(data, stashRowId, item, {
          concealable: (row) => resolveWeaponRow(row)?.concealable === true,
          makeId: newRowId,
        });
        if (!put.ok) throw new RealtimeError(put.error);
        await spendStashAction(
          deps,
          campaignId,
          user,
          character,
          sceneId,
          `${put.name} → ${where}`,
        );
        let next = put.data;
        // Broń wchodzi do Kabury z ręki — zostaje w rękach to, co trzymała druga.
        if (item.list === 'weapons') {
          next = mergeCharacterData(next, {
            drawnWeaponRowIds: cpredDrawnWeapons(data)
              .map((row) => row.id)
              .filter((id) => id !== item.rowId),
          });
        }
        await saveSheet(deps, campaignId, character, next);
        await postPrivateRecoveryCard(
          deps,
          campaignId,
          user.id,
          character.ownerId,
          {
            actor: character.name,
            title: `${put.name} → ${where}`,
            hp: 0,
            lines: ['Przeszukanie tego nie znajdzie; MG widzi schowek na karcie.'],
            tone: 'success',
          },
          sceneId,
          { characterId: character.id },
        );
        return { ok: true };
      }
      case 'take': {
        const taken = cpredStashTake(data, stashRowId);
        if (!taken.ok) throw new RealtimeError(taken.error);
        await spendStashAction(
          deps,
          campaignId,
          user,
          character,
          sceneId,
          `${where} → ${taken.name}`,
        );
        await saveSheet(deps, campaignId, character, taken.data);
        await postPrivateRecoveryCard(
          deps,
          campaignId,
          user.id,
          character.ownerId,
          {
            actor: character.name,
            title: `${where} → ${taken.name}`,
            hp: 0,
            lines: ['Rzecz leży w zwykłym Wyposażeniu.'],
            tone: 'success',
          },
          sceneId,
          { characterId: character.id },
        );
        return { ok: true };
      }
      case 'inject': {
        const injected = cpredFangsInject(data, stashRowId);
        if (!injected.ok) throw new RealtimeError(injected.error);
        const weaponRowId = cpredChromeWeaponRowId(stashRowId);
        if (!data.weapons.some((row) => row.id === weaponRowId)) {
          throw new RealtimeError('UNKNOWN_WEAPON');
        }
        const clock = await effectClockForCharacter(deps, campaignId, character.id, sceneId);
        const coated = cpredCoatBlade(
          data.chems,
          weaponRowId,
          injected.toxin,
          cpredStatEffectDeadlines(clock, injected.toxin.durationS),
          newRowId,
        );
        await saveSheet(
          deps,
          campaignId,
          character,
          mergeCharacterData(injected.data, { chems: coated.chems }),
        );
        await postPrivateRecoveryCard(
          deps,
          campaignId,
          user.id,
          character.ownerId,
          {
            actor: character.name,
            title: `${injected.vialName} → ${piece.name}`,
            hp: 0,
            lines: [
              `Bez Akcji (s. 362). Ugryzienie to Test Odporności na tortury/narkotyki ` +
                `PT ${injected.toxin.check.dv} zamiast obrażeń; porażka — ` +
                `${injected.toxin.check.failure.damage} bezpośrednich.`,
            ],
            note: `Działa: ${describeCpredStatEffectTimer(coated.coating, clock)}.`,
            tone: 'success',
          },
          sceneId,
          { characterId: character.id },
        );
        return { ok: true };
      }
      default:
        throw new RealtimeError('BAD_REQUEST');
    }
  },
});
