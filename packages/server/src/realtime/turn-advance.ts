import {
  tokenTableName,
  type CombatActionLogEntry,
  type DamageLogEntry,
  type SessionUser,
  type TokenHp,
  type TurnPointer,
} from '@vtt/shared';
import type { Character, Scene } from '../generated/prisma/client.js';
import {
  applyPeriodicDamageToSheet,
  applyPeriodicDamageToTokenHp,
  markTurnPhase,
  mergeSheetCarry,
  readSheetBody,
  readSheetInjuries,
  readSheetStatusData,
  sheetExpiringStatuses,
  sheetInjuryTurnEnd,
  sheetPeriodicDamage,
  sheetTurnReminders,
  sheetWoundStatuses,
  turnMetresWalked,
  turnOwesDeathSave,
  turnPhaseAlreadyRan,
  type SheetPeriodicDamage,
  type SheetTurnCarry,
} from '../sheets.js';
import { animalPlaysItself } from './animal-guard.js';
import { animalTurnStarts } from './animal-hooks.js';
import { sweepBackupArrivals } from './backup.js';
import { botActorUser } from './bot-runtime.js';
import { campaignGmUser } from './campaign-gm.js';
import { emitCharacterUpsert, toCharacterView } from './character-io.js';
import { chaseTurnEnd, pointerAfterDrift, startChaseRound } from './chase-drive.js';
import { askChasePlan } from './chase-plan.js';
import { startChaseRace } from './chase-race.js';
import { chatFigure } from './chat-figure.js';
import {
  broadcastChatMessage,
  broadcastRedactedChatMessage,
  INCLUDE_CHAT_NAMES,
  toChatMessageView,
} from './chat-io.js';
import {
  combatantOwnerId,
  hasFigure,
  loadCombatById,
  readTokenStatuses,
  type CombatantRow,
  type CombatRow,
  type FiguredCombatantRow,
} from './combat-rows.js';
import { applyTurnPointer } from './combat.js';
import { removeTokenStatus } from './grapple-state.js';
import { RealtimeError, type RealtimeDeps } from './registry.js';
import { performCharacterRoll } from './rolls/perform.js';
import { sweepTimedEffects } from './timed-effects.js';
import { emitTokensById, emitTokensOfCharacter } from './tokens/emit.js';
import { runZonesAtTurnEnd } from './zones.js';

/**
 * The turn's automatic half (stage 14e).
 *
 * Stage 14b made a turn a budget and 14c made movement cost metres, but both
 * still needed somebody to click. This module is what happens *by itself* when
 * the pointer moves: fire burns, water suffocates, ribs re-open, a pinned NPC
 * stops being pinned, and a turn that owes its Action begins already missing it.
 *
 * Three rules shape it:
 *
 *  - **One doorway.** `advanceTurn` is the only path that ends a turn and starts
 *    the next one, so „what happens at a turn boundary" has exactly one place to
 *    be. The core (`combat.ts`) still knows nothing about fire: it moves the
 *    pointer and hands out fresh budgets, and every CP RED word below reaches it
 *    through `sheets.ts`.
 *  - **Never twice.** Each participant's budget records the round its end-of-turn
 *    effects fired in, so a GM stepping back and forward through the queue cannot
 *    burn the same NPC two rounds' worth. Stepping *back* runs no hooks at all —
 *    it is a correction of the pointer, exactly as it has been since 14b.
 *  - **Damage goes where damage goes.** The periodic hits land as ordinary
 *    `damage` cards, so „Cofnij" works on a fire exactly as it works on a
 *    bullet, and the absolute HP stay redacted to the GM and the target's owner.
 *
 * Its own module for the reason `grapple-state.ts` and `combat-log.ts` are:
 * everything here writes token statuses and HP, which live behind `tokens.ts` —
 * and `tokens.ts` already imports the tracker, so the tracker cannot import this.
 *
 * Od etapu 92p osobno od `turn-effects.ts` (efekty na figurze), bo stoi nad walką,
 * pościgiem i strefami, a tamten plik pod nimi.
 */

/** Damage one status or injury owed, once it has actually been written down. */
interface AppliedPeriodicDamage {
  due: SheetPeriodicDamage;
  log: DamageLogEntry;
}

/**
 * Moves the turn on, running the system's hooks around the pointer.
 *
 * The order matters and is the order a table plays in: the turn that is ending
 * pays what it owes *before* the next one begins, because a character who burns
 * to death on their own turn does not get to act in the next one.
 */
export async function advanceTurn(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  combat: CombatRow,
  pointer: TurnPointer,
  user: SessionUser,
): Promise<void> {
  const leaving = combat.combatants.find((row) => row.id === combat.activeCombatantId) ?? null;
  // Etap 72: kierowca, który skończył turę bez „Jedź”, jedzie sam — przed
  // ogniem i strefami, bo te pytają, gdzie figura stoi na końcu tury.
  if (leaving && (pointer.activeCombatantId !== leaving.id || pointer.round !== combat.round)) {
    await chaseTurnEnd(deps, campaignId, scene, leaving, combat.round, user);
  }
  if (leaving) await runTurnEnd(deps, campaignId, scene, combat, leaving, user);

  // The roster is re-read: the end-of-turn hook may have written a carry, and
  // `applyTurnPointer` is what spends it into the fresh budget.
  let refreshed = await loadCombatById(deps.ctx.prisma, combat.id);
  // Etap 72: początek rundy na scenie pościgu — prędkość pościgu, sztywne
  // przesunięcie kadru, auta bez tury i przeszkody; auta, które wyjechały
  // z kadru, zabierają swoje figury z kolejki.
  if (pointer.round > combat.round && pointer.round >= 1) {
    const dropped = await startChaseRound(deps, campaignId, scene, refreshed, pointer.round, user);
    if (dropped) {
      refreshed = await loadCombatById(deps.ctx.prisma, combat.id);
      pointer = pointerAfterDrift(refreshed, pointer);
    }
    // Etap 72f3: plan rund pyta MG o zdarzenia tej rundy (panel decyzji) —
    // runda przy tym nie stoi (decyzja MG z 21.11).
    await askChasePlan(deps, campaignId, scene.id, pointer.round);
    // Etap 72c: Wyścig rundy. Gdy czeka na kubki kierowców-graczy, runda stoi
    // bez tury — rusza `resumeAfterChaseRace` po ostatnim rzucie albo „Pomiń”.
    if (await startChaseRace(deps, campaignId, scene, refreshed, pointer.round, user)) {
      pointer = { round: pointer.round, activeCombatantId: null };
    }
  }
  await applyTurnPointer(deps, refreshed, pointer, true);

  // Stage 16h: a minute is twenty rounds, and this is where they are counted. Swept
  // over the whole scene rather than the queue — a bystander blinded by tear gas
  // has no turn to hang a hook on, and „the civilian never recovers" would be a
  // bug nobody would think to look for.
  await sweepTimedEffects(deps, campaignId, scene, pointer.round);
  // Stage 30c: and whoever the radio promised. Swept over the scene for the
  // same reason the timers are — arrival is a fact about the fight, not about
  // anybody's turn, and a group whose caller has since died still turns up.
  await sweepBackupArrivals(deps, campaignId, scene, pointer.round, user);

  if (pointer.activeCombatantId === null) return;
  const started = await loadCombatById(deps.ctx.prisma, combat.id);
  const starting = started.combatants.find((row) => row.id === pointer.activeCombatantId);
  if (starting) await runTurnStart(deps, campaignId, scene, started, starting, user);
}

/**
 * End of one participant's turn: what the round cost them for simply being on
 * fire, poisoned, or wounded in a way that punishes walking.
 */
export async function runTurnEnd(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  combat: CombatRow,
  combatant: CombatantRow,
  user: SessionUser,
): Promise<void> {
  // The guard. Without it „cofnij turę" followed by „następna tura" is a second
  // helping of fire for a participant who only lived through the round once.
  if (turnPhaseAlreadyRan(combatant.turnEffects, 'turn-end', combat.round)) return;
  // Nothing here means anything without a body: fire, poison and broken ribs
  // are what a figure carries. A Black ICE (stage 26c) has none of that.
  if (!hasFigure(combatant)) return;

  const statuses = readTokenStatuses(combatant.token.statuses);
  const sheet = await sheetOf(deps, combatant);
  const injuries = sheet ? readSheetInjuries(sheet, deps.ctx.cpred) : [];

  const due: SheetPeriodicDamage[] = [
    ...sheetPeriodicDamage(statuses, 'turn-end', {
      values: readSheetStatusData(combatant.token.statusData),
      ...(sheet ? { body: readSheetBody(sheet, deps.ctx.cpred) } : {}),
    }),
  ];

  // „Na koniec każdej Tury, w której przemieściłeś się ponad 4 m na piechotę…"
  // — the metres of *path*, which is why 14e keeps them apart from the budget.
  const walked = turnMetresWalked(combatant.turnState);
  const fromInjuries = sheetInjuryTurnEnd(injuries, walked);
  due.push(...fromInjuries.damage);

  const applied = await applyPeriodicDamage(deps, campaignId, combatant, due);

  // „Cel otrzymuje ponownie 6k6 obrażeń na koniec swojej kolejnej Tury … chyba
  // że zejdzie z podłogi" (s. 216, stage 26f). Next to the fire and the poison
  // because it is the same sentence with a different source — the difference is
  // only that this one asks where the figure is standing.
  await runZonesAtTurnEnd(deps, { campaignId, user, scene, token: combatant.token });

  // „Przygwożdżony" is a one-round state: it goes away with the turn it cost.
  for (const statusId of sheetExpiringStatuses(statuses)) {
    await removeTokenStatus(deps, campaignId, combatant.tokenId, statusId);
  }

  const carry = mergeSheetCarry(readCarry(combatant), fromInjuries.carry);
  await deps.ctx.prisma.combatant.update({
    where: { id: combatant.id },
    data: {
      turnEffects: markTurnPhase(combatant.turnEffects, 'turn-end', combat.round),
      nextTurnState: carry ? JSON.stringify(carry) : null,
    },
  });

  if (applied.length > 0 || fromInjuries.carry) {
    await logTurnEffects(deps, campaignId, user, combatant, applied, fromInjuries.carry, walked);
  }
}

/**
 * Start of one participant's turn: what is owed before they may do anything,
 * plus the nudges that are not rules.
 *
 * The Death Save is half here (17.10.2026, decyzja MG). A player still throws
 * it with the dice cup — the budget opened owing it (`sheetTurnOpening`), so
 * nothing else in the turn is spendable until they do. Nobody holds the cup
 * for a participant nobody owns (the GM's NPCs, statists with a card, bots),
 * so the server throws it for them here, before the bot is asked what to do.
 */
export async function runTurnStart(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  combat: CombatRow,
  combatant: CombatantRow,
  user: SessionUser,
): Promise<void> {
  // The same guard on the other side, and the reason the ledger lives in its
  // own column: stepping the pointer back and forward hands this participant a
  // *fresh* budget, so a marker inside the budget would already be gone.
  if (turnPhaseAlreadyRan(combatant.turnEffects, 'turn-start', combat.round)) return;
  if (!hasFigure(combatant)) return;
  await deps.ctx.prisma.combatant.update({
    where: { id: combatant.id },
    data: { turnEffects: markTurnPhase(combatant.turnEffects, 'turn-start', combat.round) },
  });

  const statuses = readTokenStatuses(combatant.token.statuses);
  const sheet = await sheetOf(deps, combatant);
  const due = sheetPeriodicDamage(statuses, 'turn-start', {
    values: readSheetStatusData(combatant.token.statusData),
    ...(sheet ? { body: readSheetBody(sheet, deps.ctx.cpred) } : {}),
  });
  const applied = await applyPeriodicDamage(deps, campaignId, combatant, due);

  // 79z: nazwy zgaszonego chromu tylko z karty gracza — wiersz czatu jest jawny.
  const reminders = sheetTurnReminders(statuses, sheet?.ownerId ? sheet : null, deps.ctx.cpred);
  if (applied.length > 0 || reminders.length > 0) {
    await logTurnStart(deps, campaignId, user, combatant, applied, reminders);
  }

  await rollOwedDeathSave(deps, campaignId, scene, combatant, sheet);
  // Etap 83d: pies w trybie „Samodzielnie” zaczyna odliczać do swojego ruchu.
  if (sheet) await animalTurnStarts(deps, campaignId, scene, combat, combatant);
}

/**
 * The Death Save of an unowned participant, thrown by the server through the
 * very path the dice cup uses — the counter, the verdict, „Martwy" and the
 * settled budget all come from `performCharacterRoll`.
 *
 * A bot is a member of the party and rolls in front of everybody; any other
 * NPC rolls behind the screen, because the card prints the BODY it was judged
 * against. The map says the rest: a failed save puts „Martwy" on the figure.
 */
async function rollOwedDeathSave(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  combatant: FiguredCombatantRow,
  sheet: Character | null,
): Promise<void> {
  // Pies w trybie „Samodzielnie” (83d) rzuca jak NPC — serwerem; w trybie
  // „Ręcznie” kubkiem właściciela, jak każda figura gracza.
  const animal = sheet !== null && animalPlaysItself(sheet.data);
  if (combatantOwnerId(combatant) !== null && !animal) return;
  const characterId = combatant.token.character?.id;
  if (!characterId || !turnOwesDeathSave(combatant.turnState)) return;
  const gm = await campaignGmUser(deps.ctx.prisma, campaignId);
  if (!gm) return;
  const bot = await deps.ctx.prisma.botProfile.findFirst({
    where: { campaignId, archived: false, characterId },
    select: { id: true },
  });
  try {
    await performCharacterRoll(deps, {
      campaignId,
      user: await botActorUser(deps, gm.id),
      sceneId: scene.id,
      payload: {
        characterId,
        request: { kind: 'deathSave' },
        visibility: bot ? 'public' : 'gm',
      },
    });
  } catch (error) {
    // A refused roll must not stop the queue: the budget still owes the save,
    // and the GM's banner offers the cup for it.
    if (!(error instanceof RealtimeError)) throw error;
  }
}

/** The sheet behind a participant, when they have one. */
async function sheetOf(deps: RealtimeDeps, combatant: FiguredCombatantRow) {
  const characterId = combatant.token.character?.id;
  if (!characterId) return null;
  return deps.ctx.prisma.character.findUnique({ where: { id: characterId } });
}

/** The debt already written on a participant's row, if any. */
function readCarry(combatant: CombatantRow): SheetTurnCarry | null {
  if (!combatant.nextTurnState) return null;
  try {
    const parsed: unknown = JSON.parse(combatant.nextTurnState);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const value = parsed as { noAction?: unknown; noMove?: unknown };
    return {
      ...(typeof value.noAction === 'string' ? { noAction: value.noAction } : {}),
      ...(typeof value.noMove === 'string' ? { noMove: value.noMove } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * Writes every line of periodic damage to whichever of the two places holds the
 * target's HP, one at a time so each lands as its own undoable card.
 *
 * A target already at zero is skipped rather than hit for nothing: „ogień pali
 * trupa" is not a rule, and an endless run of 0-damage cards would bury chat.
 */
async function applyPeriodicDamage(
  deps: RealtimeDeps,
  campaignId: string,
  combatant: FiguredCombatantRow,
  due: readonly SheetPeriodicDamage[],
): Promise<AppliedPeriodicDamage[]> {
  const applied: AppliedPeriodicDamage[] = [];
  for (const entry of due) {
    const log = await applyOnePeriodicHit(deps, campaignId, combatant, entry);
    if (log) applied.push({ due: entry, log });
  }
  return applied;
}

async function applyOnePeriodicHit(
  deps: RealtimeDeps,
  campaignId: string,
  combatant: FiguredCombatantRow,
  entry: SheetPeriodicDamage,
): Promise<DamageLogEntry | null> {
  const characterId = combatant.token.character?.id ?? null;
  if (characterId) {
    const character = await deps.ctx.prisma.character.findUnique({ where: { id: characterId } });
    if (!character) return null;
    const applied = applyPeriodicDamageToSheet(character, deps.ctx.cpred, entry.damage);
    if (applied.log.hpLost === 0) return null;
    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: { data: applied.data },
    });
    await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
    await emitTokensOfCharacter(deps, campaignId, saved);
    return logEntryFor(combatant, entry, applied.log, characterId);
  }

  const hp: TokenHp | null =
    combatant.token.hpMax === null
      ? null
      : { current: combatant.token.hpCurrent ?? 0, max: combatant.token.hpMax };
  // A statist with no HP at all cannot burn: there is nothing to subtract from,
  // and inventing a pool for them would be worse than the GM's judgement.
  if (!hp) return null;
  const applied = applyPeriodicDamageToTokenHp(hp, entry.damage);
  if (applied.log.hpLost === 0) return null;
  await deps.ctx.prisma.token.update({
    where: { id: combatant.tokenId },
    data: {
      hpCurrent: applied.hp.current,
      statuses: JSON.stringify(
        sheetWoundStatuses(readTokenStatuses(combatant.token.statuses), applied.hp),
      ),
    },
  });
  await emitTokensById(deps, campaignId, [combatant.tokenId]);
  return logEntryFor(combatant, entry, applied.log, null);
}

function logEntryFor(
  combatant: FiguredCombatantRow,
  entry: SheetPeriodicDamage,
  log: Omit<DamageLogEntry, 'targetTokenId' | 'targetName' | 'characterId' | 'targetOwnerId'>,
  characterId: string | null,
): DamageLogEntry {
  return {
    ...log,
    targetTokenId: combatant.tokenId,
    targetName: tokenTableName(combatant.token, combatant.token.name),
    characterId,
    targetOwnerId: combatant.token.character?.ownerId ?? combatant.token.ownerId,
    injuryNote: `${entry.label} — obrażenia okresowe, bez pancerza`,
  };
}

/** Posts one damage card per hit, in the stage 15 shape „Cofnij" understands. */
async function postDamageCards(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  applied: readonly AppliedPeriodicDamage[],
): Promise<void> {
  for (const { due, log } of applied) {
    const stored = await deps.ctx.prisma.chatMessage.create({
      data: {
        campaignId,
        authorId: user.id,
        kind: 'damage',
        text: `${log.targetName} — ${due.label}`,
        payload: JSON.stringify(log),
        figure: await chatFigure(deps, { tokenId: log.targetTokenId }),
      },
      include: INCLUDE_CHAT_NAMES,
    });
    await broadcastRedactedChatMessage(deps, campaignId, toChatMessageView(stored));
  }
}

/**
 * The public line for what the end of a turn did, next to the damage cards.
 *
 * Two audiences want different things here: the damage card carries the numbers
 * (redacted), and this line carries the *reason* — „Vex — koniec tury: Podpalony
 * · Złamane żebra (przeszedł 9 m)". It is the same `action` card the rest of the
 * tracker writes, so stage 19's bots read the fight from one kind of message.
 */
async function logTurnEffects(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  combatant: FiguredCombatantRow,
  applied: readonly AppliedPeriodicDamage[],
  carry: SheetTurnCarry | null,
  walked: number,
): Promise<void> {
  await postDamageCards(deps, campaignId, user, applied);
  const parts = applied.map(({ due }) => due.label);
  if (carry?.noMove) parts.push(carry.noMove);
  if (parts.length === 0) return;
  const entry: CombatActionLogEntry = {
    combatantId: combatant.id,
    actorName: tokenTableName(combatant.token, combatant.token.name),
    actionId: 'turn-end',
    actionName: 'Koniec tury',
    note: `${parts.join(' · ')}${walked > 0 ? ` · przeszedł ${formatWalked(walked)}` : ''}`,
  };
  const stored = await deps.ctx.prisma.chatMessage.create({
    data: {
      campaignId,
      authorId: user.id,
      kind: 'action',
      text: entry.actionName,
      payload: JSON.stringify(entry),
      figure: await chatFigure(deps, { tokenId: combatant.tokenId }),
    },
    include: INCLUDE_CHAT_NAMES,
  });
  broadcastChatMessage(deps, campaignId, toChatMessageView(stored));
}

/** The same, for the start of a turn — drowning, and the nudges. */
async function logTurnStart(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  combatant: FiguredCombatantRow,
  applied: readonly AppliedPeriodicDamage[],
  reminders: readonly string[],
): Promise<void> {
  await postDamageCards(deps, campaignId, user, applied);
  const parts = [...applied.map(({ due }) => due.label), ...reminders];
  if (parts.length === 0) return;
  const entry: CombatActionLogEntry = {
    combatantId: combatant.id,
    actorName: tokenTableName(combatant.token, combatant.token.name),
    actionId: 'turn-start',
    actionName: 'Początek tury',
    note: parts.join(' · '),
  };
  const stored = await deps.ctx.prisma.chatMessage.create({
    data: {
      campaignId,
      authorId: user.id,
      kind: 'action',
      text: entry.actionName,
      payload: JSON.stringify(entry),
      figure: await chatFigure(deps, { tokenId: combatant.tokenId }),
    },
    include: INCLUDE_CHAT_NAMES,
  });
  broadcastChatMessage(deps, campaignId, toChatMessageView(stored));
}

function formatWalked(metres: number): string {
  const rounded = Math.round(metres * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1).replace('.', ',')} m`;
}
