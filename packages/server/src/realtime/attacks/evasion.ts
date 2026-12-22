import type {
  AttackEvadePayload,
  AttackNoEvadePayload,
  CpredAttackMeta,
  CpredCharacterData,
  CpredRegistry,
  RollAttackMeta,
  RollGesture,
  RollResult,
  SessionUser,
} from '@vtt/shared';
import {
  CPRED_EVADE_AREA_MIN_REF,
  CPRED_EVASION_SKILL_ID,
  ROLE_GM,
  cpredAreaEvasionClears,
  cpredEffectiveStats,
  parseCharacterData,
  planCpredRoll,
  resolveCpredAttack,
  rollFormula,
  tokenTableName,
} from '@vtt/shared';
import { sheetDodgeBlock, sheetForRoll } from '../../sheets.js';
import { autoEvasionHandsOf, type AutoEvasionHand } from '../auto-evasion.js';
import {
  INCLUDE_CHAT_NAMES,
  broadcastRedactedChatMessage,
  inPlaceDice,
  toChatMessageView,
} from '../chat-io.js';
import { grappleStateForToken, readTokenStatuses, requireCampaignId } from '../combat-rows.js';
import { createMixedRng } from '../dice-rng.js';
import { sanitizeGesture } from '../gesture.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from '../registry.js';
import { requireRollableCharacter, spendCharacterLuck } from '../rolls/roller.js';
import { evasionDefenderFor } from '../vehicle-targets.js';
import { settleAutoDamage } from './auto-damage.js';
import { requireFigureSheet } from './shooter.js';

/**
 * Odpowiedź obrońcy (etap 92j): Unik, Odskok z obszaru, „Bez uniku” i to, na kogo
 * czekają obrażenia.
 */

/**
 * Who may still answer this attack with a dodge, so its damage waits for them
 * (03.10, decyzja MG po T8b: „Unik przed obrażeniami”).
 *
 * Damage now lands the moment it is rolled, so the rule's order is the table's
 * order again: the defender decides first. A blast waits for everyone it reached
 * who may jump clear — read off the row (`canEvade`, REF 8+ when it went off).
 * A single target waits only when the dodge is really theirs to take: a figure
 * with a sheet, REF 8+ for a ranged shot (always for melee, s. 169/176), and none
 * of the refusals `attack:evade` would give — Wsparcie under fire, a human
 * shield, a wound that forbids dodging. Anyone else's hit is not held back.
 */
export async function evasionPendingOf(
  deps: RealtimeDeps,
  campaignId: string,
  registry: CpredRegistry,
  attack: RollAttackMeta,
  meta: {
    melee: boolean;
    targetTokenId?: string | null;
    targetVehicleId?: string;
    targetWindow?: string;
  },
): Promise<string[]> {
  if (attack.damageNotation === undefined) return [];
  if (attack.area) {
    return attack.area.targets.flatMap((target) =>
      target.canEvade === true && target.spared === undefined && target.tokenId
        ? [target.tokenId]
        : [],
    );
  }
  if (attack.hit !== true || attack.evaded || attack.noEvade) return [];
  // Etap 65d1: auto nie unika, a na motocyklu z Ulepszonym zespoleniem unika
  // kierowca — za motocykl i za pasażera (s. 165).
  const defenderId = await evasionDefenderFor(deps, campaignId, meta);
  if (!defenderId) return [];
  if (defenderId !== meta.targetTokenId) attack.evasionBy = defenderId;
  const target = await deps.ctx.prisma.token.findUnique({ where: { id: defenderId } });
  if (!target?.characterId) return [];
  let data: CpredCharacterData;
  try {
    data = (await requireFigureSheet(deps, campaignId, registry, target)).data;
  } catch {
    return [];
  }
  if (!meta.melee) {
    if (data.statBlock?.noBulletDodge === true) return [];
    if (cpredEffectiveStats(data).ref < CPRED_EVADE_AREA_MIN_REF) return [];
    const defence = await grappleStateForToken(deps.ctx.prisma, target.sceneId, target.id);
    if (defence.humanShield) return [];
  }
  if (sheetDodgeBlock(readTokenStatuses(target.statuses), data.criticalInjuries)) return [];
  return [target.id];
}

/** „ (Szczęście 2)" after a rewritten card's total — the dice alone do not say it. */
export function luckNote(luckSpent: number): string {
  return luckSpent > 0 ? ` (Szczęście ${luckSpent})` : '';
}

/**
 * The defender contests an attack after the fact (stage 16 decision): the DV
 * from the range table is replaced by a real DEX + Evasion roll and the stored
 * attack card is rewritten. RAW lets a defender with REF 8+ make this choice
 * for ranged attacks and always for melee; the check on REF is deliberately
 * left to the table, because a GM may rule that a target saw the shot coming.
 */
export const attackEvadeEvent = defineEvent<AttackEvadePayload, { total: number; hit: boolean }>({
  name: 'attack:evade',
  handler: async ({ deps, socket, user, payload }) =>
    performEvasion(deps, { campaignId: requireCampaignId(socket.data), user, payload }),
});

/**
 * One dodge or jump clear, from the request to the rewritten card — split out
 * of the handler in stage 63b, because the server now rolls it itself for a
 * player who ticked „Unik i Odskok automatycznie” and for a bot companion
 * (`runAutoEvasions`). Same reason `performAttackRoll` was split out in 20b:
 * one copy of the rule, whoever pulls the trigger.
 */
async function performEvasion(
  deps: RealtimeDeps,
  options: { campaignId: string; user: SessionUser; payload: AttackEvadePayload | undefined },
): Promise<{ total: number; hit: boolean }> {
  {
    const { campaignId, user, payload } = options;
    if (typeof payload?.messageId !== 'number' || !Number.isInteger(payload.messageId)) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const message = await deps.ctx.prisma.chatMessage.findUnique({
      where: { id: payload.messageId },
      include: INCLUDE_CHAT_NAMES,
    });
    if (!message || message.campaignId !== campaignId || !message.payload) {
      throw new RealtimeError('MESSAGE_NOT_FOUND');
    }
    const roll = JSON.parse(message.payload) as RollResult;
    const meta = roll.attack?.system as CpredAttackMeta | undefined;
    if (!roll.attack || !meta || meta.dv === null) throw new RealtimeError('NOT_AN_ATTACK');
    // The damage already landed (03.10: it settles itself), so a dodge now would
    // only rewrite history the sheet has moved past (#56).
    if (roll.attack.damageRollId !== undefined) throw new RealtimeError('DAMAGE_ALREADY_ROLLED');

    // Jumping clear of a blast is the same roll against the same total, but it
    // belongs to one figure out of many rather than to the attack (stage 16d),
    // so it forks before the single-target checks — which all assume there is
    // exactly one defender to talk about.
    if (roll.attack.area && typeof payload.tokenId === 'string') {
      return evadeArea(deps, campaignId, user, message, roll, payload);
    }

    if (roll.attack.evaded || roll.attack.noEvade) throw new RealtimeError('ALREADY_EVADED');
    // A car does not duck (stage 16c) — chyba że to motocykl z Ulepszonym
    // zespoleniem: wtedy unika kierowca, za siebie, pasażera i motocykl (65d1).
    const defenderId = roll.attack.evasionBy ?? meta.targetTokenId;
    if (!defenderId) throw new RealtimeError('NOT_THE_TARGET');

    // Whoever is being shot at may duck — and only their owner or the GM says
    // so. Until the repair session of 22.08 this asked for a **sheet**, which
    // meant a statist could never press the button: their defence DV was read
    // off their combat profile (stage 16b) but the dodge was not.
    const target = await deps.ctx.prisma.token.findUnique({
      where: { id: defenderId },
      include: { scene: true },
    });
    if (!target || target.scene.campaignId !== campaignId) {
      throw new RealtimeError('NOT_THE_TARGET');
    }

    const registry = deps.ctx.cpred;
    let defenderName: string;
    let data: CpredCharacterData;
    /** Sheet that pays for declared Luck; a figure dodging off its token has none. */
    let luckSheetId: string | null = null;
    // Kartą czy żetonem — o tym rozstrzyga **prośba**, a nie to, czy figura ma
    // kartę (etap 38a: ma ją każda ostatystykowana). Gracz uchylający się swoją
    // postacią podaje jej id; MG kliknięciem na figurze nie podaje żadnego,
    // i wtedy uprawnienie płynie z żetonu, tak jak od 22.08.
    if (typeof payload.characterId === 'string') {
      const character = await requireRollableCharacter(deps, campaignId, user, payload.characterId);
      if (target.characterId !== character.id) throw new RealtimeError('NOT_THE_TARGET');
      defenderName = tokenTableName(target, character.name);
      data = parseCharacterData(character.data, registry);
      luckSheetId = character.id;
    } else {
      // Figura prowadzona przez żeton uchyla się swoją kartą — tą samą, z której
      // `attack:roll` liczy jej strzały, więc bierne PT, które pobił strzelec,
      // i czynny rzut nie mają jak się rozjechać.
      if (user.role !== ROLE_GM && target.ownerId !== user.id) {
        throw new RealtimeError('NOT_THE_TARGET');
      }
      const figure = await requireFigureSheet(deps, campaignId, registry, target);
      // „Funkcjonariusze Wsparcia nie mogą Unikać pocisków" (s. 158, stage 30c).
      // Ranged only, exactly as printed — an officer parries a machete with his
      // Wartość bojowa like anybody else. Checked here rather than by zeroing
      // Unik, because a zero would still buy them a 1k10 against the shot.
      if (figure.data.statBlock?.noBulletDodge === true && !meta.melee) {
        throw new RealtimeError('BACKUP_CANNOT_DODGE');
      }
      defenderName = tokenTableName(target, target.name);
      data = sheetForRoll(figure.data, null);
    }

    // „Dopóki ją trzymasz, twoja Ludzka tarcza nie może unikać Ataków
    // dystansowych, nawet jeśli jej REF wynosi 8 lub więcej" (s. 178). Melee is
    // untouched: being a shield does not stop you ducking a machete.
    const defence = await grappleStateForToken(deps.ctx.prisma, target.sceneId, target.id);
    if (defence.humanShield && !meta.melee) throw new RealtimeError('SHIELD_CANNOT_DODGE');
    // A dodge is a reaction, not an Action, so the Hold's −2 stays off it
    // (stage 14d decision) — but the status table still gets a say, and from
    // stage 14e so do the Critical Injuries: „Odcięta noga … nie możesz Unikać
    // ataków" lives on the sheet, not on the token. A statist carries none of
    // the latter, which is the same simplification stage 16b made of their gear.
    const dodgeBlock = sheetDodgeBlock(readTokenStatuses(target.statuses), data.criticalInjuries);
    if (dodgeBlock) throw new RealtimeError('DODGE_BLOCKED');

    // Unik to zwykły Test ZW + Unik, więc Szczęście wolno do niego dorzucić jak
    // do każdego Testu (s. 74). Figura prowadzona żetonem puli nie ma: jej
    // prośba z punktami odbija się od planera (`NOT_ENOUGH_LUCK`).
    const planned = planCpredRoll(data, registry, {
      kind: 'skill',
      skillId: CPRED_EVASION_SKILL_ID,
      ...(payload.luckSpent !== undefined ? { luckSpent: payload.luckSpent } : {}),
    });
    if (!planned.ok) throw new RealtimeError(planned.error);
    if (luckSheetId)
      await spendCharacterLuck(deps, campaignId, luckSheetId, planned.plan.luckSpent);

    const gesture: RollGesture | undefined = sanitizeGesture(payload.gesture);
    const evasion = rollFormula(planned.plan.formula, createMixedRng(gesture?.entropy), {
      checkRule: true,
    });

    // The dodge replaces the DV: the attacker's original total now has to beat
    // the defender's roll, and ties still go to the defender.
    const outcome = resolveCpredAttack(roll.total, evasion.total, meta.autofireMax);
    const updated: RollResult = {
      ...roll,
      attack: {
        ...roll.attack,
        hit: outcome.hit,
        evaded: true,
        // The defender has answered — the damage stops waiting (03.10).
        evasionPending: undefined,
        autoEvasion: undefined,
        // Obie liczby obok siebie (14.10): samo „Unik: 14 → pudło" nie mówiło,
        // z czym 14 przegrało, a „pudło" brzmiało jak chybienie strzelca.
        detail: `${roll.attack.detail} · Unik ${defenderName}: ${evasion.total}${luckNote(
          planned.plan.luckSpent,
        )} vs ${roll.total} → ${outcome.hit ? 'trafienie mimo uniku' : 'unik udany'}`,
        ...(outcome.hit
          ? {
              damageNotation: meta.damage,
              ...(outcome.multiplier && outcome.multiplier > 1
                ? { damageMultiplier: outcome.multiplier }
                : {}),
            }
          : { damageNotation: undefined, damageMultiplier: undefined }),
      },
    };
    const saved = await deps.ctx.prisma.chatMessage.update({
      where: { id: message.id },
      data: { payload: JSON.stringify(updated) },
      include: INCLUDE_CHAT_NAMES,
    });
    await broadcastRedactedChatMessage(
      deps,
      campaignId,
      toChatMessageView(saved),
      'chat:update',
      inPlaceDice(evasion, `Unik: ${defenderName}`, defenderName, user, gesture),
    );
    await settleAutoDamage(deps, campaignId, message.id);
    return { total: evasion.total, hit: outcome.hit };
  }
}

/**
 * Unik i Odskok rzucane przez serwer (etap 63b) — po kolei, bo każdy przepisuje
 * tę samą kartę. Rzut, który się nie uda (blokada, która przyszła w międzyczasie,
 * karta „czeka na gracza”), zdejmuje figurę z `autoEvasion`: wtedy kubek obrońcy
 * woła o Unik jak przed etapem, zamiast zostawić obrażenia czekające bez końca.
 */
export async function runAutoEvasions(
  deps: RealtimeDeps,
  campaignId: string,
  messageId: number,
  hands: readonly AutoEvasionHand[],
): Promise<void> {
  for (const hand of hands) {
    try {
      await performEvasion(deps, {
        campaignId,
        user: hand.user,
        payload: { messageId, characterId: hand.characterId, tokenId: hand.tokenId },
      });
    } catch (error) {
      deps.log.warn({ err: error, tokenId: hand.tokenId }, 'auto evasion refused');
      await dropAutoEvasion(deps, campaignId, messageId, hand.tokenId);
    }
  }
}

/** Figura wraca do zwykłego wezwania: serwer jej Uniku nie rzucił. */
async function dropAutoEvasion(
  deps: RealtimeDeps,
  campaignId: string,
  messageId: number,
  tokenId: string,
): Promise<void> {
  const message = await deps.ctx.prisma.chatMessage.findUnique({ where: { id: messageId } });
  if (!message?.payload || message.campaignId !== campaignId) return;
  const roll = JSON.parse(message.payload) as RollResult;
  if (!roll.attack?.autoEvasion?.includes(tokenId)) return;
  const attack = { ...roll.attack, autoEvasion: withoutPending(roll.attack.autoEvasion, tokenId) };
  const saved = await deps.ctx.prisma.chatMessage.update({
    where: { id: message.id },
    data: { payload: JSON.stringify({ ...roll, attack }) },
    include: INCLUDE_CHAT_NAMES,
  });
  await broadcastRedactedChatMessage(deps, campaignId, toChatMessageView(saved), 'chat:update');
}

/**
 * Who of the figures the damage waits on gets the dodge from the server, put on
 * the card before it is stored (etap 63b) — so no client calls them for the
 * second the dice of the dodge are still in the air.
 */
export async function markAutoEvasions(
  deps: RealtimeDeps,
  campaignId: string,
  attack: RollAttackMeta,
): Promise<AutoEvasionHand[]> {
  const hands = await autoEvasionHandsOf(deps, campaignId, attack.evasionPending ?? []);
  attack.autoEvasion = hands.length > 0 ? hands.map((hand) => hand.tokenId) : undefined;
  return hands;
}

/** The figure taken off the list the damage waits on; an empty list goes away. */
function withoutPending(pending: string[] | undefined, tokenId: string): string[] | undefined {
  const rest = (pending ?? []).filter((id) => id !== tokenId);
  return rest.length > 0 ? rest : undefined;
}

/**
 * „Bez uniku" — the defender lets the hit land (03.10, decyzja MG po T8b).
 *
 * The other half of „Unik przed obrażeniami": the damage waits for whoever may
 * still dodge, so somebody who will not has to be able to say so, or the shooter
 * waits forever. For a blast it is one row, like a jump clear.
 *
 * Only the GM says it (17.10, decyzja MG): a dodge after a known hit costs the
 * defender nothing, so a player always rolls it — their prompt offers no way
 * out, and the GM's „Bez uniku" stays for an NPC, a bot, or a player who has
 * stepped away from the table.
 */
export const attackNoEvadeEvent = defineEvent<AttackNoEvadePayload, void>({
  name: 'attack:no-evade',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    if (typeof payload?.messageId !== 'number' || !Number.isInteger(payload.messageId)) {
      throw new RealtimeError('BAD_REQUEST');
    }
    if (payload.tokenId !== undefined && typeof payload.tokenId !== 'string') {
      throw new RealtimeError('BAD_REQUEST');
    }
    const message = await deps.ctx.prisma.chatMessage.findUnique({
      where: { id: payload.messageId },
      include: INCLUDE_CHAT_NAMES,
    });
    if (!message || message.campaignId !== campaignId || !message.payload) {
      throw new RealtimeError('MESSAGE_NOT_FOUND');
    }
    const roll = JSON.parse(message.payload) as RollResult;
    const meta = roll.attack?.system as CpredAttackMeta | undefined;
    if (!roll.attack || !meta) throw new RealtimeError('NOT_AN_ATTACK');
    const tokenId = roll.attack.area
      ? payload.tokenId
      : (roll.attack.evasionBy ?? meta.targetTokenId);
    if (!tokenId || !(roll.attack.evasionPending ?? []).includes(tokenId)) {
      throw new RealtimeError('NOT_THE_TARGET');
    }
    if (user.role !== ROLE_GM) throw new RealtimeError('FORBIDDEN');
    const target = await deps.ctx.prisma.token.findUnique({ where: { id: tokenId } });
    if (!target) throw new RealtimeError('NOT_THE_TARGET');
    const name = tokenTableName(target, target.name);
    const attack: RollAttackMeta = roll.attack.area
      ? {
          ...roll.attack,
          area: {
            ...roll.attack.area,
            targets: roll.attack.area.targets.map((row) =>
              row.tokenId === tokenId ? { ...row, canEvade: false } : row,
            ),
          },
          evasionPending: withoutPending(roll.attack.evasionPending, tokenId),
          autoEvasion: withoutPending(roll.attack.autoEvasion, tokenId),
          detail: `${roll.attack.detail} · ${name}: bez uniku`,
        }
      : {
          ...roll.attack,
          noEvade: true,
          evasionPending: undefined,
          autoEvasion: undefined,
          detail: `${roll.attack.detail} · ${name}: bez uniku`,
        };
    const saved = await deps.ctx.prisma.chatMessage.update({
      where: { id: message.id },
      data: { payload: JSON.stringify({ ...roll, attack }) },
      include: INCLUDE_CHAT_NAMES,
    });
    await broadcastRedactedChatMessage(deps, campaignId, toChatMessageView(saved), 'chat:update');
    await settleAutoDamage(deps, campaignId, message.id);
  },
});

/**
 * One figure jumps clear of a blast (stage 16d).
 *
 * „Osoba z REF 8 lub wyższym może zdecydować się na odskoczenie poza obszar
 * wybuchu. W tym celu musi rzucić więcej niż twój rzut na atak ładunkiem
 * wybuchowym" (s. 174) — so the roll is the ordinary Evasion roll and the DV is
 * the attacker's own total, exactly as in a dodge. What differs is the bookkeeping:
 * the verdict lands on **this target's row**, not on the attack, because the
 * other three people in the square are still standing in it.
 */
async function evadeArea(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  message: { id: number },
  roll: RollResult,
  payload: AttackEvadePayload,
): Promise<{ total: number; hit: boolean }> {
  const area = roll.attack!.area!;
  const index = area.targets.findIndex((entry) => entry.tokenId === payload.tokenId);
  const entry = index === -1 ? undefined : area.targets[index]!;
  if (!entry) throw new RealtimeError('NOT_THE_TARGET');
  // Somebody a wall already saved has nothing to jump out of, and nobody jumps
  // twice out of the same explosion.
  if (entry.spared) throw new RealtimeError('ALREADY_EVADED');
  // REF 8+ is the price of admission, and it was read off the sheet when the
  // blast was resolved — never off this request.
  if (entry.canEvade !== true) throw new RealtimeError('DODGE_BLOCKED');

  const character = await requireRollableCharacter(deps, campaignId, user, payload.characterId);
  const target = await deps.ctx.prisma.token.findUnique({ where: { id: entry.tokenId } });
  if (!target || target.characterId !== character.id) throw new RealtimeError('NOT_THE_TARGET');

  const registry = deps.ctx.cpred;
  const data = parseCharacterData(character.data, registry);
  const dodgeBlock = sheetDodgeBlock(readTokenStatuses(target.statuses), data.criticalInjuries);
  if (dodgeBlock) throw new RealtimeError('DODGE_BLOCKED');

  const planned = planCpredRoll(data, registry, {
    kind: 'skill',
    skillId: CPRED_EVASION_SKILL_ID,
    ...(payload.luckSpent !== undefined ? { luckSpent: payload.luckSpent } : {}),
  });
  if (!planned.ok) throw new RealtimeError(planned.error);
  await spendCharacterLuck(deps, campaignId, character.id, planned.plan.luckSpent);

  const gesture: RollGesture | undefined = sanitizeGesture(payload.gesture);
  const evasion = rollFormula(planned.plan.formula, createMixedRng(gesture?.entropy), {
    checkRule: true,
  });
  // Ties: a blast keeps them, a dodge of shot wins them (`cpredAreaEvasionClears`).
  const cone = area.shape === 'cone';
  const cleared = cpredAreaEvasionClears(cone ? 'cone' : 'blast', evasion.total, roll.total);
  const dodgerName = tokenTableName(target, character.name);

  const targets = area.targets.map((candidate, position) =>
    position === index
      ? {
          ...candidate,
          ...(cleared ? { spared: 'evaded' as const, sparedBy: dodgerName } : {}),
          canEvade: false,
        }
      : candidate,
  );
  const updated: RollResult = {
    ...roll,
    attack: {
      ...roll.attack!,
      area: { ...area, targets },
      // One answer fewer for the grenade's damage to wait on (03.10).
      evasionPending: withoutPending(roll.attack!.evasionPending, entry.tokenId!),
      autoEvasion: withoutPending(roll.attack!.autoEvasion, entry.tokenId!),
      detail: `${roll.attack!.detail} · ${cone ? 'Unik' : 'Odskok'} ${dodgerName}: ${
        evasion.total
      }${luckNote(planned.plan.luckSpent)} vs ${roll.total} → ${
        cleared ? (cone ? 'uniknął' : 'poza obszarem') : cone ? 'trafiony' : 'nie zdążył'
      }`,
    },
  };
  const saved = await deps.ctx.prisma.chatMessage.update({
    where: { id: message.id },
    data: { payload: JSON.stringify(updated) },
    include: INCLUDE_CHAT_NAMES,
  });
  await broadcastRedactedChatMessage(
    deps,
    campaignId,
    toChatMessageView(saved),
    'chat:update',
    inPlaceDice(evasion, `Odskok: ${dodgerName}`, dodgerName, user, gesture),
  );
  return { total: evasion.total, hit: !cleared };
}
