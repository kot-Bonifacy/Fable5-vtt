import type {
  AdvancementKind,
  CharacterAdvancePayload,
  CharacterRoleChangePayload,
  CharacterView,
  CharacterXpAwardedPush,
  CharacterXpAwardPayload,
  CharacterXpAwardResult,
  CharacterXpHistoryPayload,
  CharacterXpHistoryResult,
  CharacterXpUndoPayload,
  AdvancementRevert,
  CpredAdvanceRequest,
  CpredCharacterData,
  SessionUser,
  XpAwardNotice,
} from '@vtt/shared';
import {
  ADVANCEMENT_AWARD_MAX,
  ADVANCEMENT_AWARD_LABEL,
  ADVANCEMENT_LABEL_MAX,
  IMPROVEMENT_POINTS_MAX,
  ROLE_GM,
  characterDataIsCreature,
  advancementRevertOf,
  cpredAdvanceSheetPatch,
  cpredRoleState,
  describeAdvancementUndo,
  describeCpredAdvance,
  planAdvancementUndo,
  planCpredAdvances,
  readAdvancementRevert,
  isAdvancementKind,
  cpredRoleChangeSheet,
  describeCpredRoleChange,
  mergeCharacterData,
  parseCharacterData,
  planCpredRoleChange,
  cpredOperatorLanguageReminder,
} from '@vtt/shared';
import type { Character } from '../generated/prisma/client.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { refuseAnimal, refuseAnimalCard } from './animal-guard.js';
import { emitCharacterUpsert, toCharacterView, refuseAwaitingGm } from './character-io.js';
import { emitRuns } from './netrun-io.js';
import { refuseInCombat } from './combat-lock.js';
import { campaignMemberSockets } from './state.js';
import { deliverChatMessageTo, insertChatMessage } from './chat-io.js';
import { emitTokensOfCharacter } from './tokens/emit.js';

/**
 * Punkty Doświadczenia (stage 29a, s. 408–411).
 *
 * The rule this module exists to enforce is the one `economy.ts` wrote down for
 * eddies in 23b, one word changed: **a pool of PD is written by the server or
 * not at all**, and so is every level bought out of it. Until this stage the
 * sheet had a number box and whoever owned the sheet typed into it, which made
 * „skąd wziął się ten poziom Percepcji" unanswerable one session later.
 *
 * Three paths reach the box and each leaves a row naming itself:
 *
 *  - `character:advance` — the player spends, on a ladder the server prices
 *  - `character:xp-award` — the GM hands out the post-session pool
 *  - the GM's own number field on the sheet, which lands here as a correction
 *
 * What the GM keeps beside all three is the *sheet*: levels and the Special
 * Ability rank stay editable for the GM alone (`character:update`), because a
 * referee has to be able to fix a card. What the player loses is exactly the
 * back door — for them the only way up is through the price.
 */

/** Rows the panel asks for; the audit list is short by design, as in 23b. */
const ADVANCEMENT_PAGE_SIZE = 30;

/**
 * A GM correction typed a digit at a time would fill the audit with „500 →
 * 50 → 5". Within this window the same GM's correction of the same sheet is
 * rewritten instead of appended, so the list holds one row per intention.
 */
const ADJUST_MERGE_MS = 60_000;

/** What one write to the PD box has to say for itself. */
export interface AdvancementChange {
  kind: AdvancementKind;
  /** Signed: negative is points leaving the character. */
  amount: number;
  /** Polish one-liner for the audit: „Percepcja 4 → 5", „po sesji". */
  label: string;
  /** What the GM's „Cofnij" restores (24.10.2026); absent on awards. */
  revert?: AdvancementRevert;
}

/** The box may not hold an absurd number, and never a negative one. */
function clampPoints(value: number): number {
  return Math.max(0, Math.min(IMPROVEMENT_POINTS_MAX, Math.round(value)));
}

/**
 * Moves the PD box and records why, in that order and never one without the
 * other — the twin of `applyBalance`. Returns the sheet as saved, so callers
 * read the new total without a second query.
 *
 * `sheet` carries whatever else the same write changes (the new skill level,
 * the new rank): a purchase is one save, so an advance and its price can never
 * be half-applied.
 */
export async function applyImprovementPoints(
  deps: RealtimeDeps,
  campaignId: string,
  character: Character,
  data: CpredCharacterData,
  change: AdvancementChange,
  actorId: string,
  options: { merge?: boolean; emit?: boolean; sheet?: Partial<CpredCharacterData> } = {},
): Promise<CpredCharacterData> {
  const balance = clampPoints(data.improvementPoints + change.amount);
  const updated = mergeCharacterData(data, {
    ...options.sheet,
    improvementPoints: balance,
  });
  const saved = await deps.ctx.prisma.character.update({
    where: { id: character.id },
    data: { data: JSON.stringify(updated) },
  });

  const previous = options.merge ? await lastMergeableAdjust(deps, character.id, actorId) : null;
  if (previous) {
    await deps.ctx.prisma.advancementEntry.update({
      where: { id: previous.id },
      data: {
        // The merged row keeps its original „before", so the amount stays the
        // truth of the whole edit rather than of its last keystroke.
        amount: balance - (previous.balance - previous.amount),
        balance,
        label: change.label,
      },
    });
  } else {
    await deps.ctx.prisma.advancementEntry.create({
      data: {
        campaignId,
        characterId: character.id,
        kind: change.kind,
        amount: change.amount,
        balance,
        label: change.label,
        actorId,
        revert: change.revert ? JSON.stringify(change.revert) : null,
      },
    });
  }

  if (options.emit !== false) {
    await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
    // The sheet is the token's source of truth (stage 08), and a raised Skill
    // changes what its owner rolls — the refresh costs one query and a missed
    // one has bitten this project before.
    await emitTokensOfCharacter(deps, campaignId, saved);
  }
  return updated;
}

async function lastMergeableAdjust(
  deps: RealtimeDeps,
  characterId: string,
  actorId: string,
): Promise<{ id: number; amount: number; balance: number } | null> {
  const row = await deps.ctx.prisma.advancementEntry.findFirst({
    where: { characterId },
    orderBy: { id: 'desc' },
    select: {
      id: true,
      kind: true,
      amount: true,
      balance: true,
      actorId: true,
      createdAt: true,
      undoneAt: true,
    },
  });
  if (!row || row.kind !== 'adjust' || row.actorId !== actorId || row.undoneAt) return null;
  if (Date.now() - row.createdAt.getTime() > ADJUST_MERGE_MS) return null;
  return { id: row.id, amount: row.amount, balance: row.balance };
}

/** The character, refused unless the caller may spend from its pool. */
async function requireSheet(
  deps: RealtimeDeps,
  campaignId: string,
  user: { id: string; role: string },
  characterId: unknown,
): Promise<Character> {
  const character = await deps.ctx.prisma.character.findUnique({
    where: { id: typeof characterId === 'string' ? characterId : '' },
  });
  if (!character || character.campaignId !== campaignId) {
    throw new RealtimeError('CHARACTER_NOT_FOUND');
  }
  // Non-owners must not learn the character exists (stage 08).
  if (user.role !== ROLE_GM && character.ownerId !== user.id) {
    throw new RealtimeError('CHARACTER_NOT_FOUND');
  }
  return character;
}

export const characterAdvanceEvent = defineEvent<CharacterAdvancePayload, CharacterView>({
  name: 'character:advance',
  handler: async ({ deps, socket, user, payload }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    const character = await requireSheet(deps, campaign.id, user, payload?.characterId);
    refuseAwaitingGm(character, user);
    await refuseInCombat(deps.ctx.prisma, campaign.id, user);
    let data = parseCharacterData(character.data, deps.ctx.cpred);
    // Etap 83c1: pies nie awansuje za PD.
    refuseAnimal(data, 'advance');

    // 24.10.2026: the panel sends the whole basket at „Zatwierdź zmiany"; a
    // payload without `steps` is still the old single click.
    const requests: CpredAdvanceRequest[] = Array.isArray(payload?.steps)
      ? payload.steps
      : [
          {
            kind: payload?.kind as CpredAdvanceRequest['kind'],
            ...(payload?.skillId !== undefined ? { skillId: payload.skillId } : {}),
            ...(payload?.roleId !== undefined ? { roleId: payload.roleId } : {}),
            to: payload?.to as number,
          },
        ];
    if (requests.length === 0) throw new RealtimeError('BAD_REQUEST');

    // The same function the panel greys its buttons with, so a lit button and a
    // refused event can never disagree about what a level costs — and the whole
    // basket is judged before anything is written, so it lands whole or not.
    const result = planCpredAdvances(data, deps.ctx.cpred, requests);
    if (!result.ok) throw new RealtimeError(result.problem);

    // One save per step: the level and its price, or neither. A raised Skill
    // with the points still in the box is the bug this stage exists to make
    // impossible. A row per step, so the GM can take each back on its own.
    let rankBought = false;
    for (const plan of result.plans) {
      data = await applyImprovementPoints(
        deps,
        campaign.id,
        character,
        data,
        {
          kind: 'spend',
          amount: -plan.cost,
          label: describeCpredAdvance(plan),
          revert: advancementRevertOf(plan),
        },
        user.id,
        { sheet: cpredAdvanceSheetPatch(plan, data), emit: false },
      );
      if (plan.kind === 'ability') rankBought = true;
    }
    const updated = data;

    const saved = await deps.ctx.prisma.character.findUniqueOrThrow({
      where: { id: character.id },
    });
    const view = toCharacterView(saved, deps.ctx.cpred);
    await emitCharacterUpsert(deps, campaign.id, view);
    await emitTokensOfCharacter(deps, campaign.id, saved);
    // Etap 71g1 (G36): Znajomości na 3 / 5 / 7 — przypomnienie o nowym języku
    // dla kupującego i MG; język dopisuje się ręką (jeden wiersz Języka).
    for (const plan of result.plans) {
      const reminder =
        plan.kind === 'ability' ? cpredOperatorLanguageReminder(plan.name, plan.to) : null;
      if (!reminder) continue;
      const message = await insertChatMessage(deps.ctx.prisma, {
        campaignId: campaign.id,
        authorId: user.id,
        kind: 'gmaction',
        text: `${character.name}: ${reminder}`,
      });
      await deliverChatMessageTo(deps, campaign.id, message, [user.id], true);
    }
    // Interfejs is the one Special Ability with machinery older than stage 30
    // (`netrun.ts`): a rank bought mid-run has to reach the run window, or the
    // netrunner sees a budget one save out of date.
    if (
      rankBought &&
      updated.cyberdeck !== null &&
      (await deps.ctx.prisma.netRun.count({ where: { characterId: character.id } })) > 0
    ) {
      await emitRuns(deps, campaign.id);
    }
    return view;
  },
});

/**
 * `character:role-change` (stage 29b, s. 143) — the sheet takes up another Role.
 *
 * Its own event for the reason `character:advance` is one: the change is gated
 * on a rank and, when the Role is new, costs 60 PD. Both are prices, and a
 * price reachable through `character:update` is not a price. The sheet fields
 * and the ledger row go down in one write, exactly as a bought level does.
 */
export const characterRoleChangeEvent = defineEvent<CharacterRoleChangePayload, CharacterView>({
  name: 'character:role-change',
  handler: async ({ deps, socket, user, payload }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    const character = await requireSheet(deps, campaign.id, user, payload?.characterId);
    refuseAwaitingGm(character, user);
    await refuseInCombat(deps.ctx.prisma, campaign.id, user);
    const data = parseCharacterData(character.data, deps.ctx.cpred);
    refuseAnimal(data, 'advance');

    // Etap 71g1 (G35): zamiana ręką MG to poprawka karty — bez bramki i PD.
    const gmSwap = payload?.gmSwap === true;
    if (gmSwap && user.role !== ROLE_GM) throw new RealtimeError('FORBIDDEN');
    // The same function the panel greys its button with.
    const result = planCpredRoleChange(data, deps.ctx.cpred, payload?.roleId, { gmSwap });
    if (!result.ok) throw new RealtimeError(result.problem);
    const { plan } = result;

    const sheet = cpredRoleChangeSheet(data, plan);
    const updated = await applyImprovementPoints(
      deps,
      campaign.id,
      character,
      data,
      {
        kind: 'role',
        amount: -plan.cost,
        label: describeCpredRoleChange(plan),
        revert: { type: 'role', before: cpredRoleState(data), after: cpredRoleState(sheet) },
      },
      user.id,
      { sheet, emit: false },
    );

    const saved = await deps.ctx.prisma.character.findUniqueOrThrow({
      where: { id: character.id },
    });
    const view = toCharacterView(saved, deps.ctx.cpred);
    await emitCharacterUpsert(deps, campaign.id, view);
    await emitTokensOfCharacter(deps, campaign.id, saved);
    // Interfejs is the one Special Ability with machinery older than stage 30,
    // and a change of Role moves it in both directions: a Netrunner taking up
    // another Role keeps the deck, and somebody becoming a Netrunner mid-run
    // is not a case, but a rank read one save late is.
    if (
      updated.cyberdeck !== null &&
      (await deps.ctx.prisma.netRun.count({ where: { characterId: character.id } })) > 0
    ) {
      await emitRuns(deps, campaign.id);
    }
    return view;
  },
});

export const characterXpAwardEvent = defineEvent<CharacterXpAwardPayload, CharacterXpAwardResult>({
  name: 'character:xp-award',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    const amount = payload?.amount;
    if (
      typeof amount !== 'number' ||
      !Number.isInteger(amount) ||
      amount === 0 ||
      Math.abs(amount) > ADVANCEMENT_AWARD_MAX
    ) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const label =
      (typeof payload?.label === 'string' ? payload.label.trim() : '').slice(
        0,
        ADVANCEMENT_LABEL_MAX,
      ) || ADVANCEMENT_AWARD_LABEL;

    // „Po każdej sesji gry MG przyznaje wszystkim graczom" — the whole table at
    // once is the ordinary case, so it is one round trip rather than five.
    // Etap 83c1: pies gracza ma właściciela, ale PD „wszystkim” go omijają,
    // a przyznanie wprost psu odmawia.
    const characters = payload?.everyone
      ? (
          await deps.ctx.prisma.character.findMany({
            where: { campaignId: campaign.id, ownerId: { not: null } },
            orderBy: { name: 'asc' },
          })
        ).filter((card) => !characterDataIsCreature(card.data))
      : [await requireSheet(deps, campaign.id, user, payload?.characterId)];
    if (!payload?.everyone) refuseAnimalCard(deps.ctx.cpred, characters[0], 'advance');

    for (const character of characters) {
      const data = parseCharacterData(character.data, deps.ctx.cpred);
      await applyImprovementPoints(
        deps,
        campaign.id,
        character,
        data,
        { kind: 'award', amount, label },
        user.id,
      );
    }
    if (amount > 0) {
      const owners = new Set(
        characters.flatMap(({ ownerId }) => (ownerId && ownerId !== user.id ? [ownerId] : [])),
      );
      await deliverXpAwards(deps, campaign.id, owners);
    }
    return { awarded: characters.length };
  },
});

/**
 * How long a pushed notice waits for the player's browser to say „got it".
 * A tab whose Wi-Fi dropped stays „connected" until Socket.IO's ping gives up,
 * and a notice marked shown on such a socket would be lost for good.
 */
const XP_NOTICE_ACK_MS = 10_000;

/**
 * Awards of one owner's characters not shown yet (decision of the GM,
 * 20.10.2026), with the rows they came from — the caller marks those shown
 * once the notice has reached a browser.
 *
 * Only positive `award` rows — „tylko przyznanie": a correction or points
 * taken back are in the sheet's ledger and nowhere else.
 */
async function unseenAwards(
  deps: RealtimeDeps,
  campaignId: string,
  ownerId: string,
): Promise<{ rowIds: number[]; awards: XpAwardNotice[] }> {
  const rows = await deps.ctx.prisma.advancementEntry.findMany({
    where: {
      campaignId,
      kind: 'award',
      amount: { gt: 0 },
      seenAt: null,
      character: { ownerId },
    },
    orderBy: { id: 'asc' },
    include: { character: { select: { id: true, name: true, data: true } } },
  });
  const notices = new Map<string, XpAwardNotice>();
  for (const row of rows) {
    let notice = notices.get(row.characterId);
    if (!notice) {
      notice = {
        characterId: row.characterId,
        characterName: row.character.name,
        amount: 0,
        labels: [],
        available: parseCharacterData(row.character.data, deps.ctx.cpred).improvementPoints,
      };
      notices.set(row.characterId, notice);
    }
    notice.amount += row.amount;
    if (!notice.labels.includes(row.label)) notice.labels.push(row.label);
  }
  return { rowIds: rows.map((row) => row.id), awards: [...notices.values()] };
}

async function markAwardsSeen(deps: RealtimeDeps, rowIds: number[]): Promise<void> {
  if (rowIds.length === 0) return;
  await deps.ctx.prisma.advancementEntry.updateMany({
    where: { id: { in: rowIds }, seenAt: null },
    data: { seenAt: new Date() },
  });
}

/**
 * Pushes `character:xp-awarded` to every connected socket of each owner and
 * marks the rows shown when at least one browser acknowledges it. The
 * acknowledgement is not awaited: the GM's answer does not wait on a player's
 * tab.
 * Without an acknowledgement the rows stay unseen, and `character:xp-unseen`
 * hands them over on the owner's next `state:sync`.
 */
async function deliverXpAwards(
  deps: RealtimeDeps,
  campaignId: string,
  ownerIds: ReadonlySet<string>,
): Promise<void> {
  if (ownerIds.size === 0) return;
  const sockets = await campaignMemberSockets(deps.io, campaignId);
  for (const ownerId of ownerIds) {
    const own = sockets
      .filter((socket) => (socket.data as { user: SessionUser }).user.id === ownerId)
      .map((socket) => socket.id);
    if (own.length === 0) continue;
    const { rowIds, awards } = await unseenAwards(deps, campaignId, ownerId);
    if (awards.length === 0) continue;
    const push: CharacterXpAwardedPush = { awards };
    // One emit per socket, so the first tab to answer marks the rows — a
    // broadcast would wait for the silent one until the timeout.
    for (const socketId of own) {
      deps.io
        .to(socketId)
        .timeout(XP_NOTICE_ACK_MS)
        .emit('character:xp-awarded', push, (_err: Error | null, responses: unknown[]) => {
          if (responses.length === 0) return;
          markAwardsSeen(deps, rowIds).catch((error: unknown) =>
            deps.log.warn({ err: error }, 'xp notice: could not mark awards seen'),
          );
        });
    }
  }
}

/**
 * `character:xp-unseen` — a player's client asks after every `state:sync` for
 * the awards handed out while it was away. The GM hands them out and is told
 * nothing.
 */
export const characterXpUnseenEvent = defineEvent<undefined, CharacterXpAwardedPush>({
  name: 'character:xp-unseen',
  handler: async ({ deps, socket, user }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    if (user.role === ROLE_GM) return { awards: [] };
    // The answer is the delivery: the client asked for these a moment ago.
    const { rowIds, awards } = await unseenAwards(deps, campaign.id, user.id);
    await markAwardsSeen(deps, rowIds);
    return { awards };
  },
});

export const characterXpHistoryEvent = defineEvent<
  CharacterXpHistoryPayload,
  CharacterXpHistoryResult
>({
  name: 'character:xp-history',
  handler: async ({ deps, socket, user, payload }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    const character = await requireSheet(deps, campaign.id, user, payload?.characterId);
    const rows = await deps.ctx.prisma.advancementEntry.findMany({
      where: { characterId: character.id },
      orderBy: { id: 'desc' },
      take: ADVANCEMENT_PAGE_SIZE,
    });
    // The GM sees, row by row, whether „Cofnij" would go through — judged by
    // the same function the undo itself goes through.
    const data = user.role === ROLE_GM ? parseCharacterData(character.data, deps.ctx.cpred) : null;
    return {
      entries: rows.map((row) => {
        const undo = data
          ? planAdvancementUndo(data, {
              kind: row.kind,
              amount: row.amount,
              revert: readAdvancementRevert(row.revert),
              undone: row.undoneAt !== null,
            })
          : null;
        return {
          id: row.id,
          // A row written by a future stage under a kind this build does not know
          // still belongs in the list; it just reads as a correction.
          kind: isAdvancementKind(row.kind) ? row.kind : 'adjust',
          amount: row.amount,
          balance: row.balance,
          label: row.label,
          createdAt: row.createdAt.toISOString(),
          undone: row.undoneAt !== null,
          ...(undo ? { undo: undo.ok ? ('ok' as const) : undo.problem } : {}),
        };
      }),
    };
  },
});

/**
 * GM only: `character:xp-undo` — takes one ledger row back (zlecenie MG
 * z 24.10.2026). A bought level drops back and its price returns to the pool;
 * an award or a correction moves the points the other way.
 *
 * The row stays, marked undone, and a new `undo` row says what happened — the
 * ledger is an audit, and „skąd te PD" must survive the GM changing their mind.
 */
export const characterXpUndoEvent = defineEvent<CharacterXpUndoPayload, CharacterView>({
  name: 'character:xp-undo',
  role: ROLE_GM,
  handler: async ({ deps, socket, user, payload }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    const character = await requireSheet(deps, campaign.id, user, payload?.characterId);
    const entry = await deps.ctx.prisma.advancementEntry.findUnique({
      where: { id: typeof payload?.entryId === 'number' ? payload.entryId : -1 },
    });
    if (!entry || entry.characterId !== character.id) {
      throw new RealtimeError('ENTRY_NOT_FOUND');
    }
    const data = parseCharacterData(character.data, deps.ctx.cpred);
    const result = planAdvancementUndo(data, {
      kind: entry.kind,
      amount: entry.amount,
      revert: readAdvancementRevert(entry.revert),
      undone: entry.undoneAt !== null,
    });
    if (!result.ok) throw new RealtimeError(result.problem);

    // Marked first and conditionally, so two clicks racing each other cannot
    // both refund the same row.
    const marked = await deps.ctx.prisma.advancementEntry.updateMany({
      where: { id: entry.id, undoneAt: null },
      data: { undoneAt: new Date() },
    });
    if (marked.count === 0) throw new RealtimeError('UNDO_DONE');

    const updated = await applyImprovementPoints(
      deps,
      campaign.id,
      character,
      data,
      { kind: 'undo', amount: result.plan.amount, label: describeAdvancementUndo(entry.label) },
      user.id,
      { sheet: result.plan.sheet, emit: false },
    );

    const saved = await deps.ctx.prisma.character.findUniqueOrThrow({
      where: { id: character.id },
    });
    const view = toCharacterView(saved, deps.ctx.cpred);
    await emitCharacterUpsert(deps, campaign.id, view);
    await emitTokensOfCharacter(deps, campaign.id, saved);
    if (
      (entry.kind === 'spend' || entry.kind === 'role') &&
      updated.cyberdeck !== null &&
      (await deps.ctx.prisma.netRun.count({ where: { characterId: character.id } })) > 0
    ) {
      await emitRuns(deps, campaign.id);
    }
    return view;
  },
});
