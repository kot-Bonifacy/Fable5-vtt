import type { CharacterUpdatePayload, CharacterView } from '@vtt/shared';
import {
  parseCharacterData,
  ROLE_GM,
  sanitizeCharacterName,
  sanitizeTokenImageUrl,
} from '@vtt/shared';
import { requireOwnUploadUrl } from '../../campaign-uploads.js';
import type { Character, Prisma } from '../../generated/prisma/client.js';
import { applyImprovementPoints } from '../advancement.js';
import { requireRollableCharacter, requireValidOwner } from '../character-rows.js';
import { requireCampaignId } from '../combat-rows.js';
import { applyBalance } from '../economy.js';
import { defineEvent, RealtimeError } from '../registry.js';
import { showUpdatedCard } from './after-update.js';
import type { CardUpdate, SheetUpdate } from './patch-sheet.js';
import { sheetUpdate } from './patch-sheet.js';

/**
 * `character:update` — łata karty (etap 92k), po kolei: kolumny wiersza → łata
 * arkusza (`patch-sheet.ts` z odmowami z `patch-guard.ts`) → zapis → korekty
 * księgi → wszystko, co idzie za kartą (`after-update.ts`). Do zapisu nic poza
 * wierszami `Vehicle` nowego Taboru nie zmienia się w bazie.
 */
export const characterUpdateEvent = defineEvent<CharacterUpdatePayload, CharacterView>({
  name: 'character:update',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireRollableCharacter(deps, campaignId, user, payload?.characterId);
    const patch = payload?.patch;
    if (typeof patch !== 'object' || patch === null) throw new RealtimeError('BAD_REQUEST');

    const ask: CardUpdate = {
      deps,
      campaignId,
      user,
      isGm: user.role === ROLE_GM,
      character,
      patch,
    };
    const columns = await cardColumns(ask);
    const sheet = 'data' in patch ? await sheetUpdate(ask) : null;
    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: { ...columns, ...(sheet ? { data: JSON.stringify(sheet.merged) } : {}) },
    });
    const updated = sheet ? await correctLedgers(ask, saved, sheet) : saved;
    return showUpdatedCard(ask, updated, sheet?.fleet ?? null);
  },
});

/** Kolumny wiersza `Character`; wszystko poza imieniem należy do MG. */
async function cardColumns(ask: CardUpdate): Promise<Prisma.CharacterUncheckedUpdateInput> {
  const { deps, campaignId, isGm, character, patch } = ask;
  const data: Prisma.CharacterUncheckedUpdateInput = {};
  if ('name' in patch) {
    const name = sanitizeCharacterName(patch.name);
    if (name === null) throw new RealtimeError('INVALID_NAME');
    data.name = name;
  }
  if ('portraitUrl' in patch) {
    const portraitUrl = sanitizeTokenImageUrl(patch.portraitUrl ?? null);
    if (portraitUrl === undefined) throw new RealtimeError('BAD_REQUEST');
    if (!isGm && portraitUrl !== character.portraitUrl) throw new RealtimeError('FORBIDDEN');
    requireOwnUploadUrl(portraitUrl, campaignId);
    data.portraitUrl = portraitUrl;
  }
  if ('template' in patch) {
    if (!isGm) throw new RealtimeError('FORBIDDEN');
    if (typeof patch.template !== 'boolean') throw new RealtimeError('BAD_REQUEST');
    data.template = patch.template;
  }
  if ('ownerId' in patch) {
    if (!isGm) throw new RealtimeError('FORBIDDEN');
    if (patch.ownerId !== null && typeof patch.ownerId !== 'string') {
      throw new RealtimeError('BAD_REQUEST');
    }
    await requireValidOwner(deps.ctx.prisma, campaignId, patch.ownerId);
    data.ownerId = patch.ownerId;
    // Etap 57a: decyzja MG o właścicielu (także „NPC”) kończy czekanie na gracza.
    data.pendingOwnerName = null;
    data.pendingOwnerId = null;
    // Etap 79d2 (B6): nowy właściciel z ręki MG kończy też „Przejmij”.
    data.heldOwnerId = null;
  }
  return data;
}

/**
 * Stage 23b: eddies leave this path entirely. The GM's own number field is
 * still a number field, but it lands as a correction with a ledger row —
 * an audit with an unlogged back door next to it is decoration. Stage 29a:
 * the PD box goes the same way and for the same reason.
 */
async function correctLedgers(
  ask: CardUpdate,
  saved: Character,
  sheet: SheetUpdate,
): Promise<Character> {
  const { deps, campaignId, user } = ask;
  // `emit: false` — the upsert that follows carries the new balance anyway,
  // and two upserts for one edit is how a sheet flickers.
  const quiet = { merge: true, emit: false };
  const reload = (): Promise<Character> =>
    deps.ctx.prisma.character.findUniqueOrThrow({ where: { id: saved.id } });
  let updated = saved;
  if (sheet.balance !== undefined) {
    const current = parseCharacterData(updated.data, deps.ctx.cpred);
    const amount = sheet.balance - current.eddies;
    if (amount !== 0) {
      // „Korekta MG: ręczna zmiana salda" — the kind already says who, so
      // the label says what, rather than repeating the word twice.
      const row = { kind: 'adjust' as const, amount, label: 'ręczna zmiana salda' };
      await applyBalance(deps, campaignId, updated, current, row, user.id, quiet);
      updated = await reload();
    }
  }
  if (sheet.points !== undefined) {
    const current = parseCharacterData(updated.data, deps.ctx.cpred);
    const amount = sheet.points - current.improvementPoints;
    if (amount !== 0) {
      const row = { kind: 'adjust' as const, amount, label: 'ręczna zmiana licznika' };
      await applyImprovementPoints(deps, campaignId, updated, current, row, user.id, quiet);
      updated = await reload();
    }
  }
  return updated;
}
