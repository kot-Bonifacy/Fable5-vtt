import type {
  CharacterView,
  CpredCombatAwarenessProblem,
  CpredHaggleMoneyProblem,
  CpredHaggleProblem,
  CpredTeamProblem,
  RollGesture,
} from '@vtt/shared';
import {
  CPRED_COMBAT_AWARENESS_PROBLEMS,
  CPRED_FANS_PROBLEMS,
  CPRED_FLEET_PROBLEMS,
  CPRED_HAGGLE_MONEY_PROBLEMS,
  CPRED_HAGGLE_PROBLEMS,
  CPRED_PUBLICATION_PROBLEMS,
  CPRED_TEAM_PROBLEMS,
} from '@vtt/shared';
import { noteAck } from '../notices.js';
import { combatErrorText } from './combat.js';
import { emitSceneAck } from './connection.js';
import { merchantErrorText } from './exchange.js';
import { CHARACTER_AWAITING_GM_TEXT, COMBAT_LOCKED_TEXT } from './refusal-texts.js';

/** Zdolności Specjalne Ról: Wsparcie, zespół Korpo, targowanie Fixera, fani i publikacje. */

/**
 * Wezwanie Wsparcia (etap 30c, s. 158).
 *
 * `tokenId` to figura, która płaci Akcję i przy której staną funkcjonariusze;
 * bez niej wezwanie jest samym rzutem na czacie. Gest kubka jedzie jak przy
 * każdym innym rzucie, bo to rzut jak każdy inny — tyle że o cudzą pomoc.
 */
export async function callBackup(
  characterId: string,
  level: number,
  tokenId?: string,
  gesture?: RollGesture,
): Promise<{ ok: boolean; answered?: boolean; rounds?: number | null; secondGroup?: boolean }> {
  const ack = await emitSceneAck<{
    answered: boolean;
    rounds: number | null;
    tierId: string | null;
    secondGroup: boolean;
  }>('character:backup-call', {
    characterId,
    level,
    ...(tokenId ? { tokenId } : {}),
    ...(gesture ? { gesture } : {}),
  });
  if (!noteAck('action', ack, combatErrorText)) {
    return { ok: false };
  }
  return {
    ok: true,
    answered: ack.data?.answered ?? false,
    rounds: ack.data?.rounds ?? null,
    secondGroup: ack.data?.secondGroup ?? false,
  };
}

/** MG rozstrzyga los grupy w drodze: nazywa drugą, stawia teraz albo odwołuje. */
export async function resolveBackup(
  pendingId: string,
  action: 'second' | 'place' | 'cancel',
  tierId?: string,
): Promise<void> {
  const ack = await emitSceneAck<{ placed: boolean }>('backup:resolve', {
    pendingId,
    action,
    ...(tierId ? { tierId } : {}),
  });
  noteAck('action', ack, combatErrorText);
}

/** HR przysyła nowego pracownika: losuje wiersz Cech i Lojalność (etap 30c). */
export async function hireTeamMember(
  characterId: string,
  professionId: string,
  name: string,
  replacement?: boolean,
): Promise<boolean> {
  const ack = await emitSceneAck<CharacterView>('character:team-hire', {
    characterId,
    professionId,
    name,
    ...(replacement ? { replacement: true } : {}),
  });
  if (!noteAck('action', ack, teamErrorText)) {
    return false;
  }
  return true;
}

/** Wszystko, co dzieje się z Lojalnością potem: Test, tabela, propozycja −1, zwolnienie. */
export async function changeTeamLoyalty(
  characterId: string,
  memberId: string,
  what: { changeId?: string; test?: boolean; dismissNeglect?: boolean; dismiss?: boolean },
): Promise<void> {
  const ack = await emitSceneAck<CharacterView>('character:team-loyalty', {
    characterId,
    memberId,
    ...what,
  });
  noteAck('action', ack, teamErrorText);
}

/** Polskie zdania dla odmów zespołu — te same, którymi silnik wyszarza guziki. */
export function teamErrorText(code: string): string {
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  if (code in CPRED_TEAM_PROBLEMS) return CPRED_TEAM_PROBLEMS[code as CpredTeamProblem];
  switch (code) {
    case 'TEAM_MEMBER_NOT_FOUND':
      return 'Tej osoby nie ma w zespole.';
    case 'INVALID_NAME':
      return 'Pracownik potrzebuje imienia.';
    // #75 — jedyna odmowa FORBIDDEN zespołu to Lojalność, którą prowadzi MG;
    // `combatErrorText` powiedziałby o turze.
    case 'FORBIDDEN':
      return 'Lojalność zespołu prowadzi MG.';
    default:
      return combatErrorText(code);
  }
}

/**
 * Targowanie się (etap 30d, s. 159; etap 71e, G20).
 *
 * Gracz nie podaje sumy drugiej strony: przy ladzie liczy ją serwer z karty
 * handlarza (`merchantId`), poza sklepem bierze ją z karty Fixera, gdzie
 * wpisał ją MG (`setHaggleOpponent`). `opponentBonus` przyjmuje serwer tylko
 * od MG, który rzuca za Fixera z karty.
 */
export async function strikeHaggle(
  characterId: string,
  dealId: string | null,
  options: {
    opponentBonus?: number;
    merchantId?: string;
    gesture?: RollGesture;
    luck?: number;
  } = {},
): Promise<{ ok: boolean; won?: boolean }> {
  const ack = await emitSceneAck<{ won: boolean; dealId: string | null }>('character:haggle', {
    characterId,
    ...(dealId !== null ? { dealId } : {}),
    ...(options.opponentBonus !== undefined ? { opponentBonus: options.opponentBonus } : {}),
    ...(options.merchantId ? { merchantId: options.merchantId } : {}),
    ...(options.luck ? { luckSpent: options.luck } : {}),
    ...(options.gesture ? { gesture: options.gesture } : {}),
  });
  if (!noteAck('exchange', ack, haggleErrorText)) {
    return { ok: false };
  }
  return { ok: true, won: ack.data?.won ?? false };
}

/** Fixer zdejmuje dobity targ z karty — bez rzutu i bez karty na czacie. */
export async function dropHaggle(characterId: string): Promise<void> {
  const ack = await emitSceneAck<unknown>('character:haggle', { characterId, clear: true });
  noteAck('exchange', ack, haggleErrorText);
}

/** MG wpisuje (albo zdejmuje) sumę drugiej strony targu poza sklepem (71e, G20). */
export async function setHaggleOpponent(
  characterId: string,
  opponent: { bonus: number; label: string } | null,
): Promise<boolean> {
  const ack = await emitSceneAck<unknown>('character:haggle', { characterId, opponent });
  return noteAck('exchange', ack, haggleErrorText);
}

/** Spłata albo umorzenie raty „pół teraz, pół za miesiąc” (71e, G23). */
export async function settleDebt(
  characterId: string,
  debtId: string,
  action: 'pay' | 'forgive',
): Promise<boolean> {
  const ack = await emitSceneAck<unknown>('character:debt', { characterId, debtId, action });
  return noteAck('exchange', ack, haggleErrorText);
}

/** Ręka MG (i właściciela — zmiana nazwy) na liście fanów Rockera (71f, G27). */
export async function manageFans(
  characterId: string,
  change:
    | { action: 'add'; name: string; audience: string }
    | { action: 'rename'; groupId: string; name: string }
    | { action: 'remove' | 'unblock'; groupId: string },
): Promise<boolean> {
  const ack = await emitSceneAck<unknown>('character:fans', { characterId, ...change });
  return noteAck('check', ack, roleRecordErrorText);
}

/** MG usuwa wpis z rejestru publikacji Media (71f, G30). */
export async function removePublication(
  characterId: string,
  publicationId: string,
): Promise<boolean> {
  const ack = await emitSceneAck<unknown>('character:publication', {
    characterId,
    publicationId,
    action: 'remove',
  });
  return noteAck('check', ack, roleRecordErrorText);
}

export function roleRecordErrorText(code: string): string {
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  if (code in CPRED_FANS_PROBLEMS) {
    return CPRED_FANS_PROBLEMS[code as keyof typeof CPRED_FANS_PROBLEMS];
  }
  if (code in CPRED_PUBLICATION_PROBLEMS) {
    return CPRED_PUBLICATION_PROBLEMS[code as keyof typeof CPRED_PUBLICATION_PROBLEMS];
  }
  if (code === 'FORBIDDEN') return 'To rozstrzyga MG.';
  return `Błąd: ${code}`;
}

/** Polskie zdania dla odmów Targowania się i Taboru — te same, co w silniku. */
export function haggleErrorText(code: string): string {
  if (code === 'COMBAT_LOCKED') return COMBAT_LOCKED_TEXT;
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  if (code in CPRED_HAGGLE_PROBLEMS) return CPRED_HAGGLE_PROBLEMS[code as CpredHaggleProblem];
  if (code in CPRED_HAGGLE_MONEY_PROBLEMS) {
    return CPRED_HAGGLE_MONEY_PROBLEMS[code as CpredHaggleMoneyProblem];
  }
  if (code in CPRED_FLEET_PROBLEMS) {
    return CPRED_FLEET_PROBLEMS[code as keyof typeof CPRED_FLEET_PROBLEMS];
  }
  if (code.startsWith('MERCHANT_') || code === 'OUT_OF_REACH' || code === 'NOT_ENOUGH_EDDIES') {
    return merchantErrorText(code);
  }
  return combatErrorText(code);
}

/** Polish sentences for the refusals `character:combat-awareness` can return. */
export function combatAwarenessErrorText(code: string): string {
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  if (code in CPRED_COMBAT_AWARENESS_PROBLEMS) {
    return CPRED_COMBAT_AWARENESS_PROBLEMS[code as CpredCombatAwarenessProblem];
  }
  return combatErrorText(code);
}
