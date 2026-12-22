import type {
  CharacterRollPayload,
  CpredCharacterData,
  CpredRollRequest,
  RollResult,
  SessionUser,
} from '@vtt/shared';
import {
  CPRED_EVASION_SKILL_ID,
  ROLE_GM,
  creatureMemoryKey,
  mergeCharacterData,
  parseCharacterData,
  tokenTableName,
} from '@vtt/shared';
import type { Character, Token } from '../../generated/prisma/client.js';
import { sheetForRoll } from '../../sheets.js';
import { emitCharacterUpsert, refuseAwaitingGm, toCharacterView } from '../character-io.js';
import type { ChatFigureRef } from '../chat-figure.js';
import type { RealtimeDeps } from '../registry.js';
import { RealtimeError } from '../registry.js';
import { emitTokensOfCharacter, requireCampaignToken } from '../tokens.js';

/**
 * Kto rzuca (etap 92i): karta albo figura statysty, prawo do niej i pula
 * Szczęścia, z której płaci.
 */

/**
 * Sheet-driven checks (stage 08). The client only sends an intention — which
 * skill/stat, the situational modifier, how much Luck to spend and whether
 * the result is public. The server re-derives every modifier from the stored
 * sheet (including the automatic wound penalty), spends the Luck, rolls with
 * its own RNG and delivers the result like any other roll:
 * public → campaign broadcast with a seq, GM → targeted to the author and GMs.
 */

/** Rolling a character requires owning it (the GM may roll anything). */
export async function requireRollableCharacter(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  characterId: unknown,
): Promise<Character> {
  if (typeof characterId !== 'string' || characterId.length === 0) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const character = await deps.ctx.prisma.character.findUnique({ where: { id: characterId } });
  // Unknown and foreign characters are indistinguishable to a player — the
  // existence of someone else's sheet must not leak.
  if (!character || character.campaignId !== campaignId) {
    throw new RealtimeError('CHARACTER_NOT_FOUND');
  }
  if (user.role !== ROLE_GM && character.ownerId !== user.id) {
    throw new RealtimeError('CHARACTER_NOT_FOUND');
  }
  refuseAwaitingGm(character, user);
  return character;
}

/**
 * Takes declared Luck off a sheet's pool — the one write every Check that
 * carries a „Szczęście" row shares (sheet Tests, the dodge, both sides of
 * a grapple and a Konfrontacja, the smart round's second roll). Called before
 * the dice: RAW, Luck is gone whether the roll succeeds or not.
 *
 * The sheet is read fresh rather than taken from the caller, so two rolls
 * fired in the same breath cannot both spend the same points — the planner's
 * check ran on a copy that may already be stale.
 */
export async function spendCharacterLuck(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
  luckSpent: number,
): Promise<void> {
  if (luckSpent <= 0) return;
  const registry = deps.ctx.cpred;
  const row = await deps.ctx.prisma.character.findUnique({ where: { id: characterId } });
  if (!row) throw new RealtimeError('CHARACTER_NOT_FOUND');
  const data = parseCharacterData(row.data, registry);
  if (luckSpent > data.luckCurrent) throw new RealtimeError('NOT_ENOUGH_LUCK');
  const spent = mergeCharacterData(data, { luckCurrent: data.luckCurrent - luckSpent });
  const saved = await deps.ctx.prisma.character.update({
    where: { id: characterId },
    data: { data: JSON.stringify(spent) },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, registry));
  await emitTokensOfCharacter(deps, campaignId, saved);
}

/**
 * Who is making this roll: a sheet, or a figure that has none (stage 16b).
 *
 * The same shape `AttackSource` has in `attacks.ts`, and for the same reason —
 * both arms carry a `CpredCharacterData`, so the planner, the breakdown and the
 * chat card never learn that statists exist. What differs is only where the
 * numbers came from and what may be written back afterwards: a synthesised
 * sheet has nowhere to record spent Luck or a Death Save, which is why the two
 * places that write are the only ones that ask which arm this is.
 */
export type RollSource =
  | { kind: 'character'; character: Character; data: CpredCharacterData }
  | { kind: 'statist'; token: Token; data: CpredCharacterData };

/**
 * Name the card names as the actor — the sheet's, or the token's.
 *
 * Only the token arm can carry an alias: a roll made from a sheet points at no
 * figure, so it keeps the sheet's name (decyzja MG z 13.09).
 */
/** Kim lekarz jest dla pamięci psa (88b): karta albo figura statysty. */
export function healerOf(source: RollSource): { who: string; label: string } {
  return source.kind === 'character'
    ? {
        who: creatureMemoryKey({ id: '', characterId: source.character.id }),
        label: source.character.name,
      }
    : { who: creatureMemoryKey(source.token), label: source.token.name };
}

/** Czyj avatar stoi na karcie rzutu (etap 89). */
export function sourceFigure(source: RollSource): ChatFigureRef {
  return source.kind === 'character'
    ? { characterId: source.character.id }
    : { tokenId: source.token.id };
}

export function rollSourceName(source: RollSource): string {
  return source.kind === 'character'
    ? source.character.name
    : tokenTableName(source.token, source.token.name);
}

/**
 * The figure this roll is made with.
 *
 * Naming no character means „the token itself is rolling", exactly as it does
 * for `attack:roll` — and the refusals reuse the codes the character path
 * already speaks, so the client's error table did not have to grow a second
 * vocabulary for the same two answers.
 *
 * Dwa rodzaje rzutu przychodzą tędy. **Obrażenia** — od 16b, bo strzał figury
 * bez karty musi mieć czym zranić. I **Test Umiejętności**, od 31.08, ale
 * wyłącznie takiej, którą ta figura ma wpisaną w profilu
 * (`combatProfileRollableSkills`): agent federalny rzuca Wartością bojową
 * w piętnastu Umiejętnościach z s. 159, a ganger, któremu nikt niczego nie
 * wpisał, dalej nie rzuca niczym poza bronią i Unikiem. Bez tego warunku jedna
 * liczba `skillLevel` uczyniłaby każdego statystę biegłym w Kryptografii.
 *
 * Reszta ma własne zdarzenia (`attack:roll` strzela, `attack:evade` uskakuje),
 * a dwie rzeczy, których ta droga nie uniesie — wydanie Szczęścia i zapis Rzutu
 * na Śmierć — potrzebują karty, na której da się je zapisać.
 */
export async function resolveRollSource(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  payload: CharacterRollPayload<CpredRollRequest> | undefined,
  request: CpredRollRequest,
): Promise<RollSource> {
  const registry = deps.ctx.cpred;
  if (typeof payload?.characterId === 'string' && payload.characterId.length > 0) {
    const character = await requireRollableCharacter(deps, campaignId, user, payload.characterId);
    return { kind: 'character', character, data: parseCharacterData(character.data, registry) };
  }

  const skillRoll = request.kind === 'skill';
  if (request.kind !== 'damage' && !skillRoll) {
    throw new RealtimeError('STATIST_CANNOT_ROLL_THIS');
  }
  if (typeof payload?.attackerTokenId !== 'string' || payload.attackerTokenId.length === 0) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const { token } = await requireCampaignToken(
    deps.ctx.prisma,
    campaignId,
    payload.attackerTokenId,
  );
  // A statist has no owner in the sheet sense, so control follows the token —
  // albo węzeł: netrunner, który strzelił z wieżyczki, rzuca jej obrażenia (#38).
  if (
    user.role !== ROLE_GM &&
    token.ownerId !== user.id &&
    !(await operatedThisShot(deps, campaignId, user, token.id, request))
  ) {
    throw new RealtimeError('CHARACTER_NOT_FOUND');
  }
  if (!token.characterId) throw new RealtimeError('TOKEN_HAS_NO_PROFILE');
  const character = await deps.ctx.prisma.character.findUnique({
    where: { id: token.characterId },
  });
  if (!character || character.campaignId !== campaignId) {
    throw new RealtimeError('TOKEN_HAS_NO_PROFILE');
  }
  const data = parseCharacterData(character.data, deps.ctx.cpred);
  // Ta sama odmowa co przy rzucie, którego figura nie umie zrobić w ogóle:
  // Umiejętność spoza jej listy nie istnieje dla niej, a nie „istnieje na
  // poziomie broni". Kod odmowy jest ten sam, bo z miejsca gracza to jedno
  // zdanie — „ta figura tak nie rzuca". Dotyczy wyłącznie figur bez właściciela:
  // karta gracza rzuca każdą Umiejętnością, jak zawsze.
  const skillId = typeof request.skillId === 'string' ? request.skillId : '';
  // Unik wypada z tej listy zawsze: to nie jest Test, który się „robi" — to
  // obrona, i idzie własnym zdarzeniem (`attack:evade`).
  if (
    skillRoll &&
    character.ownerId === null &&
    (skillId === CPRED_EVASION_SKILL_ID || data.skills[skillId] === undefined)
  ) {
    throw new RealtimeError('STATIST_CANNOT_ROLL_THIS');
  }
  // Ta sama karta, z której poleciał sam strzał, więc broń, która wystrzeliła,
  // i broń, która rani, nie mają jak się rozjechać.
  return {
    kind: 'statist',
    token,
    data: sheetForRoll(data, skillRoll ? skillId : null),
  };
}

/**
 * Czy ten gracz prowadził figurę, która oddała strzał z karty ataku (#38)?
 *
 * Tylko rzut obrażeń za wskazaną kartę, tylko za strzał tej właśnie figury
 * i tylko konto zapisane na karcie przez serwer (`operatorUserId`) — przejęty
 * węzeł nie daje prawa do innych rzutów wieżyczki ani do cudzych kart.
 */
async function operatedThisShot(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  tokenId: string,
  request: CpredRollRequest,
): Promise<boolean> {
  if (request.kind !== 'damage' || !Number.isInteger(request.attackMessageId)) return false;
  const message = await deps.ctx.prisma.chatMessage.findUnique({
    where: { id: request.attackMessageId },
  });
  if (!message || message.campaignId !== campaignId || !message.payload) return false;
  const system = (JSON.parse(message.payload) as RollResult).attack?.system as
    { attackerTokenId?: unknown; operatorUserId?: unknown } | undefined;
  return system?.attackerTokenId === tokenId && system.operatorUserId === user.id;
}
