import { chatFigure, type ChatFigureRef } from './chat-figure.js';
import { withPresentation } from './presentation.js';
import type {
  CheckCallEntry,
  ChatMessageView,
  CharacterRollPayload,
  CpredAmmoProfile,
  CpredCharacterData,
  CpredCareMode,
  CpredCriticalInjuryRow,
  CpredPatchedInjury,
  CpredRollContext,
  CpredRollRequest,
  CpredWoundState,
  RollClockProposal,
  RollBreakdownEntry,
  RollGesture,
  RollResult,
  SessionUser,
} from '@vtt/shared';
import {
  cpredChromeHearingModifiers,
  tokenHiddenFrom,
  CPRED_ACTION_FIELD_REPAIR,
  CPRED_FIELD_CUT_MINUTES,
  CPRED_ACTION_STABILIZE,
  CPRED_CHARISMA_AUDIENCE_LABELS,
  CPRED_CHARISMA_REFUSAL_DAYS,
  CPRED_EVASION_SKILL_ID,
  CPRED_MINUTE_S,
  CPRED_RUMOUR_ROLLS_PER_WEEK,
  CPRED_RUMOUR_TIERS,
  CPRED_MELEE_REACH_M,
  CPRED_STABILIZE_DV,
  DEATH_SAVES_MAX,
  ROLE_GM,
  cpredAudienceBelieves,
  cpredRumourHeard,
  cpredCareOptions,
  cpredCarePermanent,
  cpredCheckOutcome,
  cpredFieldRepairMinutes,
  cpredStatEffectDeadlines,
  CPRED_CARE_MODE_LABELS,
  CPRED_QUICK_FIX_MINUTES,
  CPRED_TREATMENT_MINUTES,
  cpredRepairDv,
  cpredSneakOutcome,
  createDefaultCharacterData,
  hitLocationLabel,
  cpredSheetHpMax,
  isCpredAimPoint,
  mergeCharacterData,
  reachMetresBetweenTokens,
  metresForRules,
  parseCharacterData,
  planCpredRoll,
  resolveCpredDeathSave,
  rollFormula,
  cpredSheetWoundState,
  tokenTableName,
  creatureMemoryKey,
  woundStateFromHp,
  cpredWithMountWeapons,
  isCpredWorkRollKind,
} from '@vtt/shared';
import type { Character, Token } from '../generated/prisma/client.js';
import { emitMapFx, fxCentre } from './fx.js';
import {
  sheetExpiryRound,
  sheetForRoll,
  sheetSituationModifiers,
  SHEET_UNCONSCIOUS_STATUS_ID,
  SHEET_DEAD_STATUS_ID,
  markRoundOnce,
  settleTurnDeathSave,
  turnOwesDeathSave,
} from '../sheets.js';
import { createMixedRng } from './dice-rng.js';
import { CPRED_PERCEPTION_SKILL_ID } from './zone-effects.js';
import { mountRowForDamage } from './vehicle-mounts.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import {
  emitCombatOfScene,
  findCombatantForToken,
  grappleStateForToken,
  type CombatRow,
  type CombatantRow,
} from './combat.js';
import { addTokenStatus } from './grapple-state.js';
import { activeRoundOfScene } from './timed-effects.js';
import { characterFigure, passForfeitedTurnOf, requireTurnSpend } from './combat-actions.js';
import { campaignEntry } from './compendium.js';
import { emitCharacterUpsert, toCharacterView, refuseAwaitingGm } from './character-io.js';
import { effectClockForCharacter } from './stat-effects.js';
import {
  emitTokensById,
  emitTokensOfCharacter,
  requireCampaignToken,
  toTokenView,
} from './tokens.js';
import { toSceneView } from './scenes.js';
import {
  INCLUDE_CHAT_NAMES,
  deliverChatMessageTo,
  deliverRollMessage,
  toChatMessageView,
} from './chat-io.js';
import { emitCheckCallUpdate, resolveAnsweredCall } from './checks.js';
import { settleChaseRaceRoll } from './chase-race.js';
import { revealSighting } from './sighting.js';
import { settleLockTest } from './containers.js';
import { isAnimalOrderAddress, settleAnimalOrder } from './animal-orders.js';
import { animalWasHealed } from './animal-hooks.js';
import { isFieldCutAddress, settleFieldCut } from './field-harvest.js';
import { settleOpeningLockTest } from './opening-locks.js';
import { requireSneakStart, settleSneakTest } from './sneak.js';
import { settleDisarmTest } from './zones.js';
import { sanitizeGesture } from './chat.js';
import { rewriteAttackCard, settleDamageRoll } from './damage.js';
import { requireWorkStart, resolveWorkRequest, settleWork } from './repair-work.js';
import {
  countRumourRoll,
  requireCharismaStart,
  settleCharisma,
  settlePublication,
} from './role-records.js';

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
type RollSource =
  | { kind: 'character'; character: Character; data: CpredCharacterData }
  | { kind: 'statist'; token: Token; data: CpredCharacterData };

/**
 * Name the card names as the actor — the sheet's, or the token's.
 *
 * Only the token arm can carry an alias: a roll made from a sheet points at no
 * figure, so it keeps the sheet's name (decyzja MG z 13.09).
 */
/** Kim lekarz jest dla pamięci psa (88b): karta albo figura statysty. */
function healerOf(source: RollSource): { who: string; label: string } {
  return source.kind === 'character'
    ? {
        who: creatureMemoryKey({ id: '', characterId: source.character.id }),
        label: source.character.name,
      }
    : { who: creatureMemoryKey(source.token), label: source.token.name };
}

/** Czyj avatar stoi na karcie rzutu (etap 89). */
function sourceFigure(source: RollSource): ChatFigureRef {
  return source.kind === 'character'
    ? { characterId: source.character.id }
    : { tokenId: source.token.id };
}

function rollSourceName(source: RollSource): string {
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
async function resolveRollSource(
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

/** The natural die of a roll — the first die of the first dice term. */
function firstDieRoll(result: RollResult): number {
  for (const term of result.terms) {
    if (term.kind === 'dice' && term.rolls.length > 0) return term.rolls[0]!;
  }
  return 0;
}

/**
 * Books a Death Save on the sheet: the counter makes every later save harder
 * (RAW +1 each), and a failed one marks the character dead — a status the GM
 * can lift, because at the table „umierasz" is still a scene, not a checkbox.
 */
async function recordDeathSave(
  deps: RealtimeDeps,
  campaignId: string,
  character: Character,
  data: CpredCharacterData,
  survived: boolean,
): Promise<void> {
  const updated = mergeCharacterData(data, {
    deathSaves: Math.min(data.deathSaves + 1, DEATH_SAVES_MAX),
  });
  const saved = await deps.ctx.prisma.character.update({
    where: { id: character.id },
    data: { data: JSON.stringify(updated) },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
  await emitTokensOfCharacter(deps, campaignId, saved);
  if (!survived) await markTokensDead(deps, campaignId, saved.id);
}

/** The fight a character's Death Save belongs to, when one is running. */
interface DeathSaveTurn {
  combat: CombatRow;
  combatant: CombatantRow;
}

/**
 * Where this character stands in a running fight (17.10.2026). A sheet may
 * have tokens on several scenes; the one whose turn it is wins, then the one
 * still owing a save, then any — a GM's roll on somebody else's turn still has
 * to stamp the Round it was made in.
 */
async function deathSaveTurnOf(
  deps: RealtimeDeps,
  characterId: string,
): Promise<DeathSaveTurn | null> {
  const tokens = await deps.ctx.prisma.token.findMany({
    where: { characterId },
    select: { id: true, sceneId: true },
  });
  const found: DeathSaveTurn[] = [];
  for (const token of tokens) {
    const hit = await findCombatantForToken(deps.ctx.prisma, token.sceneId, token.id);
    if (hit) found.push(hit);
  }
  return (
    found.find((hit) => hit.combat.activeCombatantId === hit.combatant.id) ??
    found.find((hit) => turnOwesDeathSave(hit.combatant.turnState)) ??
    found[0] ??
    null
  );
}

/**
 * „Gdy jesteś Śmiertelnie Ranny, na początku każdej swojej Tury musisz wykonać
 * Test Przeżywalności" (s. 187) — once, at the start of the turn, and only
 * while Mortally Wounded (17.10.2026, decyzja MG). Judged before the die is
 * thrown, so a refused save never moves the counter.
 *
 * Outside a fight there is no turn to start, so a player may roll whenever the
 * GM asks. The GM is never refused: an NPC's fate is theirs to rule on.
 */
async function requireDeathSaveDue(
  deps: RealtimeDeps,
  user: SessionUser,
  character: Character,
  data: CpredCharacterData,
): Promise<DeathSaveTurn | null> {
  const turn = await deathSaveTurnOf(deps, character.id);
  if (user.role === ROLE_GM) return turn;
  if (cpredSheetWoundState(data) !== 'mortal') throw new RealtimeError('NOT_MORTALLY_WOUNDED');
  if (turn && !turnOwesDeathSave(turn.combatant.turnState)) {
    throw new RealtimeError('DEATH_SAVE_NOT_DUE');
  }
  return turn;
}

/**
 * The save is down: the turn is the participant's to play, and the Round is
 * stamped so stepping the queue back and forward does not ask again.
 */
async function settleDeathSaveTurn(
  deps: RealtimeDeps,
  campaignId: string,
  turn: DeathSaveTurn,
): Promise<void> {
  const { combat, combatant } = turn;
  await deps.ctx.prisma.combatant.update({
    where: { id: combatant.id },
    data: {
      turnState: settleTurnDeathSave(combatant.turnState),
      turnEffects: markRoundOnce(combatant.turnEffects, 'deathSave', combat.round),
    },
  });
  const scene = await deps.ctx.prisma.scene.findUnique({ where: { id: combat.sceneId } });
  if (scene) await emitCombatOfScene(deps, campaignId, scene);
}

/** Puts the „Martwy" badge on every token bound to the character. */
async function markTokensDead(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
): Promise<void> {
  const tokens = await deps.ctx.prisma.token.findMany({
    where: { characterId },
    include: { scene: true },
  });
  const changed: string[] = [];
  for (const row of tokens) {
    if (row.scene.campaignId !== campaignId) continue;
    let statuses: string[];
    try {
      const parsed: unknown = JSON.parse(row.statuses);
      statuses = Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === 'string')
        : [];
    } catch {
      statuses = [];
    }
    if (statuses.includes(SHEET_DEAD_STATUS_ID)) continue;
    await deps.ctx.prisma.token.update({
      where: { id: row.id },
      data: { statuses: JSON.stringify([...statuses, SHEET_DEAD_STATUS_ID]) },
    });
    changed.push(row.id);
  }
  if (changed.length > 0) await emitTokensById(deps, campaignId, changed);
}

/** Status id from `data/public/cpred/statuses.json`. */

/** Charges the Action „Ustabilizowanie" costs to the medic's own token. */
async function spendStabilizeAction(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string | null,
  character: Character,
  user: SessionUser,
): Promise<void> {
  if (!sceneId) return;
  const scene = await deps.ctx.prisma.scene.findUnique({ where: { id: sceneId } });
  if (!scene || scene.campaignId !== campaignId) return;
  const token = await deps.ctx.prisma.token.findFirst({
    where: { characterId: character.id, sceneId },
  });
  if (!token) return;
  await requireTurnSpend(
    deps,
    campaignId,
    scene,
    token.id,
    { kind: 'action', actionId: CPRED_ACTION_STABILIZE },
    user,
    CPRED_ACTION_STABILIZE,
    // The roll card that follows says „Ustabilizowanie → Vex" already.
    { silent: true },
  );
}

/**
 * Fills in the parts of a damage request that follow from an attack (stage 16).
 *
 * The client sends `attackMessageId` and nothing else about the damage; the
 * notation, the autofire multiplier, the hit location and the target all come
 * off the stored attack, so nobody can roll a ×4 burst that never happened.
 */
async function resolveRollRequest(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  payload: CharacterRollPayload<CpredRollRequest> | undefined,
): Promise<CpredRollRequest> {
  const request: CpredRollRequest = { ...(payload?.request ?? ({} as CpredRollRequest)) };
  // Never trust these off the wire — they are server-filled by design.
  delete request.damageNotation;
  delete request.damageMultiplier;
  delete request.targetTokenId;
  delete request.targetCoverId;
  delete request.targetVehicleId;
  delete request.targetWindow;
  delete request.areaTargets;
  delete request.ammo;
  delete request.ignoresArmor;
  delete request.stabilizeDv;
  delete request.stabilizeTargetName;
  delete request.treatDv;
  delete request.treatPermanent;
  delete request.treatInjuryName;
  delete request.treatTargetName;
  delete request.fieldRepairDv;
  delete request.work;
  if (isCpredWorkRollKind(request.kind)) {
    return resolveWorkRequest(deps, campaignId, user, request);
  }
  if (request.kind === 'fieldRepair') {
    return resolveFieldRepairRequest(deps, campaignId, request, payload?.characterId);
  }
  if (request.kind === 'stabilize') {
    return resolveStabilizeRequest(deps, campaignId, user, request);
  }
  if (request.kind === 'treatInjury') {
    return resolveTreatInjuryRequest(deps, campaignId, user, request, payload?.characterId);
  }
  if (request.kind !== 'damage' || request.attackMessageId === undefined) return request;

  if (!Number.isInteger(request.attackMessageId)) throw new RealtimeError('BAD_REQUEST');
  const message = await deps.ctx.prisma.chatMessage.findUnique({
    where: { id: request.attackMessageId },
  });
  if (!message || message.campaignId !== campaignId || !message.payload) {
    throw new RealtimeError('MESSAGE_NOT_FOUND');
  }
  const roll = JSON.parse(message.payload) as RollResult;
  const attack = roll.attack;
  // A charge that missed still went off — it just went off somewhere else
  // (s. 174, stage 16d). „Nie trafiłeś" is about the square that was aimed at,
  // so an area card offers its damage on both branches; everything else still
  // needs a hit before there is anything to roll.
  if (!attack || (attack.hit !== true && !attack.area)) throw new RealtimeError('NOT_A_HIT');
  // One hit, one damage roll (#56, decyzja MG z 03.10). Until then the button
  // on an old card rolled again whenever it was pressed — in somebody else's
  // turn, too — and every roll was a fresh card for „Zastosuj".
  if (attack.damageRollId !== undefined) throw new RealtimeError('DAMAGE_ALREADY_ROLLED');
  // „Unik przed obrażeniami" (03.10): whoever may still dodge or jump clear
  // answers first, because the damage now lands the moment it is rolled.
  if (attack.evasionPending && attack.evasionPending.length > 0) {
    throw new RealtimeError('AWAITING_EVASION');
  }

  const system = attack.system as {
    location?: unknown;
    weaponRowId?: unknown;
    ammo?: CpredAmmoProfile;
    aimedAt?: unknown;
    halvesArmor?: unknown;
    ignoresArmor?: unknown;
    weakSpot?: unknown;
    barrierSp?: unknown;
    attackerTokenId?: unknown;
  };
  // Where the line through a barrier starts, should „Zastosuj" be pointed at
  // somebody this attack never named (stage 42b): the crater of a blast, which
  // stays put, or the shooter of a shot or a cone, wherever they stand by then.
  const barrierFrom =
    attack.area && attack.area.shape !== 'cone'
      ? { sceneId: attack.area.sceneId, x: attack.area.centre.x, y: attack.area.centre.y }
      : typeof system.attackerTokenId === 'string'
        ? { tokenId: system.attackerTokenId }
        : null;
  return {
    ...request,
    ...(typeof system.weaponRowId === 'string' ? { weaponRowId: system.weaponRowId } : {}),
    // The round that was actually fired, off the stored attack — the magazine
    // may hold something else by now, and the shot was fired then (stage 16g).
    ...(system.ammo ? { ammo: system.ammo } : {}),
    ...(system.location === 'head' ? { location: 'head' as const } : { location: 'body' as const }),
    // The Aimed Shot the −8 was paid for (s. 170), from the same stored card:
    // the leg breaks because of the attack that happened, not because of what
    // the client says now.
    ...(isCpredAimPoint(system.aimedAt) ? { aimedAt: system.aimedAt } : {}),
    // „Obrażenia zadane każdym rodzajem broni białej ignorują połowę pancerza"
    // (s. 176) — decided by the attack, carried by its card, applied when the
    // damage lands. A client saying so itself would be halving armour at will.
    ...(system.halvesArmor === true ? { halvesArmor: true as const } : {}),
    ...(system.ignoresArmor === true ? { ignoresArmor: true as const } : {}),
    // „Wykrycie słabości" was earned when the Attack landed, not now: the
    // server booked it against the Round back then and wrote the number onto
    // the card. Here it is only read (stage 30a).
    ...(Number.isInteger(system.weakSpot) && (system.weakSpot as number) > 0
      ? { weakSpot: system.weakSpot as number }
      : {}),
    // The fence the shot went through (stage 42b), measured when it was fired —
    // the same rail as `halvesArmor`, and for the same reason.
    ...(Number.isInteger(system.barrierSp) && (system.barrierSp as number) > 0
      ? { barrierSp: system.barrierSp as number }
      : {}),
    ...(barrierFrom ? { barrierFrom } : {}),
    ...(attack.damageNotation ? { damageNotation: attack.damageNotation } : {}),
    ...(attack.damageMultiplier ? { damageMultiplier: attack.damageMultiplier } : {}),
    ...(attack.targetTokenId ? { targetTokenId: attack.targetTokenId } : {}),
    ...(attack.targetCoverId !== undefined ? { targetCoverId: attack.targetCoverId } : {}),
    ...(attack.targetVehicleId !== undefined ? { targetVehicleId: attack.targetVehicleId } : {}),
    ...(attack.targetVehicleId !== undefined && attack.targetWindow
      ? { targetWindow: attack.targetWindow }
      : {}),
    // Only the ones the blast actually reached: whoever a wall spared, or who
    // jumped clear, is not on the list „Zastosuj wszystkim" works from.
    ...(attack.area
      ? { areaTargets: attack.area.targets.filter((target) => target.spared === undefined) }
      : {}),
  };
}

/**
 * Obrażenia za kartę ataku rzuca ten, kto strzelał (#27, 27.09).
 *
 * `weaponRowId` pochodzi z zapisanej karty, a karta rzucającego musiała mieć
 * tylko wiersz o tym id — i to nie wystarczało: każdy statysta nosi broń
 * `statist-weapon`, więc gracz z pistoletem zdobytym na Zbirze rzucał obrażenia
 * za strzał Cienia. Strzelca wskazuje żeton z karty ataku (`attackerTokenId`,
 * wypełniany na serwerze), a karta rzutu musi być kartą tej figury. Żeton
 * strzelca, którego już nie ma na mapie, zostawia rzut tylko MG.
 */
async function requireAttackShooter(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  request: CpredRollRequest,
  source: RollSource,
): Promise<void> {
  if (request.kind !== 'damage' || request.attackMessageId === undefined) return;
  const message = await deps.ctx.prisma.chatMessage.findUnique({
    where: { id: request.attackMessageId },
  });
  const roll = message?.payload ? (JSON.parse(message.payload) as RollResult) : null;
  const shooterTokenId = (roll?.attack?.system as { attackerTokenId?: unknown } | undefined)
    ?.attackerTokenId;
  if (typeof shooterTokenId !== 'string') return;
  const shooter = await deps.ctx.prisma.token.findUnique({ where: { id: shooterTokenId } });
  if (!shooter) {
    if (user.role === ROLE_GM) return;
    throw new RealtimeError('NOT_THE_SHOOTER');
  }
  const rollingCharacterId =
    source.kind === 'character' ? source.character.id : source.token.characterId;
  const same =
    source.kind === 'statist' && source.token.id === shooter.id
      ? true
      : shooter.characterId !== null && rollingCharacterId === shooter.characterId;
  if (!same) throw new RealtimeError('NOT_THE_SHOOTER');
}

/**
 * Fills in what „Ustabilizowanie” needs from the *target* (stage 14b): the DV
 * follows from their wound threshold, so it is read here rather than taken from
 * the client — otherwise a medic could declare their patient lightly wounded.
 *
 * A hidden token is invisible to a player in every other path, and stabilizing
 * is no exception: they may not even confirm it exists.
 */
async function resolveStabilizeRequest(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  request: CpredRollRequest,
): Promise<CpredRollRequest> {
  const tokenId = request.stabilizeTokenId;
  if (typeof tokenId !== 'string' || tokenId.length === 0) throw new RealtimeError('BAD_REQUEST');
  const { token } = await requireCampaignToken(deps.ctx.prisma, campaignId, tokenId);
  if (user.role !== ROLE_GM && tokenHiddenFrom(token, user.id)) {
    throw new RealtimeError('TOKEN_NOT_FOUND');
  }

  let state: CpredWoundState;
  if (token.characterId) {
    const target = await deps.ctx.prisma.character.findUnique({
      where: { id: token.characterId },
    });
    if (!target) throw new RealtimeError('TOKEN_NOT_FOUND');
    const targetData = parseCharacterData(target.data, deps.ctx.cpred);
    // Próg **karty celu** (etap 38a) — statysta z wydrukowanymi PW ma go z nich.
    state = cpredSheetWoundState(targetData);
  } else if (token.hpCurrent !== null && token.hpMax !== null && token.hpMax > 0) {
    state = woundStateFromHp(token.hpCurrent, token.hpMax);
  } else {
    // A statist with no HP at all has no wound threshold to read; the everyday
    // rung is the honest default and the GM can still modify the roll.
    state = 'light';
  }
  // Pełne PW to nic do stabilizowania (zaległość z 15.11): do 18.11 kubek
  // rzucał na zdrowego, a sukces nie zmieniał niczego.
  if (state === 'healthy') throw new RealtimeError('STABILIZE_NOT_WOUNDED');
  return {
    ...request,
    stabilizeDv: CPRED_STABILIZE_DV[state],
    stabilizeTargetName: tokenTableName(token, token.name),
  };
}

/**
 * „Ustabilizowanie jest Akcją" — a więc czynnością wykonywaną **przy** pacjencie.
 *
 * Podręcznik nie podaje dla niej zasięgu, i przez to VTT nie sprawdzał żadnego:
 * serwer żądał wyłącznie, żeby cel był widocznym żetonem kampanii, więc
 * „ratuję go z drugiego końca ulicy" przechodziło bez słowa. Zasięgiem jest
 * długość ramienia — ta sama, którą mierzy Pochwycenie i atak wręcz — bo
 * czynnością jest dotknięcie rannego, a nie wycelowanie w niego.
 *
 * Mierzone **wszystkim, MG włącznie**, dokładnie jak w Pochwyceniu. To wyjątek
 * od zwyczaju „MG omija blokady" i jest świadomy: MG stabilizuje figurą, która
 * stoi na mapie, więc odległość jest dla niego równie prawdziwa jak dla gracza,
 * a jedyną drogą naokoło i tak zostaje wpisanie PW ręką w karcie.
 *
 * Medyk bez żetonu na scenie pacjenta dostaje odmowę, a nie zwolnienie:
 * karta postaci, która nigdzie nie stoi, nie stoi też przy rannym.
 */
async function requireStabilizeReach(
  deps: RealtimeDeps,
  campaignId: string,
  character: Character,
  targetTokenId: string,
): Promise<void> {
  const { token: target, scene } = await requireCampaignToken(
    deps.ctx.prisma,
    campaignId,
    targetTokenId,
  );
  // Ustabilizowanie samego siebie („w tym siebie", s. 222) — odległość zero,
  // i nie ma sensu szukać drugiego żetonu tej samej postaci.
  if (target.characterId === character.id) return;

  const healer = await deps.ctx.prisma.token.findFirst({
    where: { characterId: character.id, sceneId: target.sceneId },
  });
  if (!healer) throw new RealtimeError('STABILIZE_NOT_ON_SCENE');

  const metres = metresForRules(
    reachMetresBetweenTokens(
      toTokenView(healer, true),
      toTokenView(target, true),
      toSceneView(scene),
    ),
  );
  if (metres > CPRED_MELEE_REACH_M) throw new RealtimeError('STABILIZE_OUT_OF_REACH');
}

/**
 * PT Prowizorki (etap 71c0): „tyle, co PT typowej naprawy takiej rzeczy”
 * (s. 147), a to stoi przy paśmie ceny (s. 140). Pasmo czyta się z wpisu
 * Kompendium, z którego wiersz pochodzi — klient go nie podaje, jak PT
 * Ustabilizowania. Wiersz wpisany ręką dostaje Codzienny szczebel.
 */
async function resolveFieldRepairRequest(
  deps: RealtimeDeps,
  campaignId: string,
  request: CpredRollRequest,
  characterId: string | undefined,
): Promise<CpredRollRequest> {
  if (typeof characterId !== 'string') throw new RealtimeError('BAD_REQUEST');
  const character = await deps.ctx.prisma.character.findUnique({ where: { id: characterId } });
  if (!character || character.campaignId !== campaignId) {
    throw new RealtimeError('CHARACTER_NOT_FOUND');
  }
  const row = parseCharacterData(character.data, deps.ctx.cpred).armor.find(
    (entry) => entry.id === request.fieldRepairArmorRowId,
  );
  if (!row) throw new RealtimeError('UNKNOWN_ARMOR');
  const entry = row.compendiumId
    ? await campaignEntry(deps, campaignId, row.compendiumId)
    : undefined;
  return { ...request, fieldRepairDv: cpredRepairDv(entry?.costCategory ?? null) };
}

/**
 * Udana Prowizorka (etap 71c0): pełne OB na 10 minut za poziom Naprawy,
 * z zapamiętanym stanem sprzed łaty — to, co do 71c0 robił sam guzik.
 */
async function applyFieldRepair(
  deps: RealtimeDeps,
  campaignId: string,
  characterId: string,
  armorRowId: string,
  repairLevel: number,
): Promise<{ from: number; to: number; minutes: number } | null> {
  const character = await deps.ctx.prisma.character.findUnique({ where: { id: characterId } });
  if (!character) return null;
  const data = parseCharacterData(character.data, deps.ctx.cpred);
  const row = data.armor.find((entry) => entry.id === armorRowId);
  if (!row || row.fieldRepair || row.spCurrent >= row.sp) return null;
  const minutes = cpredFieldRepairMinutes(repairLevel);
  // Etap 71d1 (G12): łata puszcza sama — terminy jak efekt czasowy (runda
  // trwającej walki i minuta zegara świata), zdejmują ją te same przemiatania.
  const clock = await effectClockForCharacter(deps, campaignId, characterId, null);
  const deadlines = cpredStatEffectDeadlines(clock, minutes * 60);
  const saved = await deps.ctx.prisma.character.update({
    where: { id: character.id },
    data: {
      data: JSON.stringify(
        mergeCharacterData(data, {
          armor: data.armor.map((entry) =>
            entry.id === row.id
              ? {
                  ...entry,
                  spCurrent: entry.sp,
                  fieldRepair: { restoredFrom: entry.spCurrent, minutes, ...deadlines },
                }
              : entry,
          ),
        }),
      ),
    },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
  // Pasek pancerza na karcie figury czyta kartę.
  await emitTokensOfCharacter(deps, campaignId, saved);
  return { from: row.spCurrent, to: row.sp, minutes };
}

/**
 * Fills in what „Leczenie" needs from the *wound* (stage 30b).
 *
 * The DV is not the client's to name, for exactly the reason `stabilizeDv` is
 * not: it is printed beside the injury the target is carrying, and reading it
 * here is the only way a medic cannot declare a severed arm a PT 13 job. Which
 * branch of the sentence is being rolled *is* the client's choice — the
 * rulebook offers two on half the table — so `treatSkillId` is honoured, and
 * refused when the wound does not offer it.
 */
async function resolveTreatInjuryRequest(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  request: CpredRollRequest,
  healerCharacterId: string | undefined,
): Promise<CpredRollRequest> {
  const tokenId = request.treatTokenId;
  const injuryId = request.treatInjuryId;
  if (typeof tokenId !== 'string' || typeof injuryId !== 'string') {
    throw new RealtimeError('BAD_REQUEST');
  }
  const { token } = await requireCampaignToken(deps.ctx.prisma, campaignId, tokenId);
  if (user.role !== ROLE_GM && tokenHiddenFrom(token, user.id)) {
    throw new RealtimeError('TOKEN_NOT_FOUND');
  }

  const mode: CpredCareMode = request.treatMode === 'quickFix' ? 'quickFix' : 'treatment';
  // „Można łatać samego siebie … Nie można leczyć samego siebie" (s. 223) —
  // the one place the two modes differ before the dice are rolled.
  if (
    mode === 'treatment' &&
    healerCharacterId !== undefined &&
    token.characterId === healerCharacterId
  ) {
    throw new RealtimeError('SELF_TREATMENT');
  }
  const injury = (await treatableInjuries(deps, token)).find((row) => row.id === injuryId);
  if (!injury) throw new RealtimeError('INJURY_NOT_FOUND');
  // A wound whose effects are already talked down has nothing left for the
  // quick fix to do; the treatment that takes it off for good still does.
  if (mode === 'quickFix' && injury.patched) throw new RealtimeError('INJURY_ALREADY_PATCHED');
  const options = cpredCareOptions(injury, mode);
  const option = options.find((entry) => entry.skillId === request.treatSkillId);
  // „Nd." — a severed arm has no quick fix and a wound whose sentence the VTT
  // cannot read has no roll either. Both say the same thing to the table.
  if (!option) throw new RealtimeError('NO_TREATMENT');
  return {
    ...request,
    treatMode: mode,
    treatDv: option.dv,
    treatPermanent: cpredCarePermanent(injury, mode),
    treatInjuryName: injury.name,
    treatTargetName: tokenTableName(token, token.name),
  };
}

/** Wounds this figure carries — a sheet's rows, or a statist's profile ones. */
async function treatableInjuries(
  deps: RealtimeDeps,
  token: Token,
): Promise<CpredCriticalInjuryRow[]> {
  if (token.characterId) {
    const target = await deps.ctx.prisma.character.findUnique({
      where: { id: token.characterId },
    });
    if (!target) throw new RealtimeError('TOKEN_NOT_FOUND');
    return parseCharacterData(target.data, deps.ctx.cpred).criticalInjuries;
  }
  // Figura bez karty nie ma gdzie nosić rany (etap 38a) — nie ma czego leczyć.
  return [];
}

/**
 * Applies a successful care roll, wherever this figure keeps its wounds.
 *
 * A statist has carried Critical Injuries since 29.08, so treating one has to
 * reach the token's `combatProfile` as well as a sheet — otherwise the Medyk
 * could heal the party and not the thug bleeding next to them, which is not a
 * distinction any rule makes.
 *
 * What a success does depends on the mode: „Leczenie" takes the row away,
 * „Łatanie" leaves it and silences it (`patched`). The row itself is rewritten
 * rather than filtered out in the second case, so the sheet keeps saying the
 * arm is broken — which it is.
 */
async function applyTreatment(
  deps: RealtimeDeps,
  campaignId: string,
  targetTokenId: string,
  injuryId: string,
  patch: CpredPatchedInjury | null,
): Promise<boolean> {
  const rewrite = (rows: readonly CpredCriticalInjuryRow[]): CpredCriticalInjuryRow[] =>
    patch === null
      ? rows.filter((row) => row.id !== injuryId)
      : rows.map((row) => (row.id === injuryId ? { ...row, patched: patch } : row));
  // The id came off a plan whose token `resolveTreatInjuryRequest` already
  // proved belongs to this campaign — the same bargain `applyStabilization`
  // makes with its own target.
  const token = await deps.ctx.prisma.token.findUnique({ where: { id: targetTokenId } });
  if (!token) return false;
  if (token.characterId) {
    const character = await deps.ctx.prisma.character.findUnique({
      where: { id: token.characterId },
    });
    if (!character) return false;
    const data = parseCharacterData(character.data, deps.ctx.cpred);
    if (!data.criticalInjuries.some((row) => row.id === injuryId)) return false;
    const merged = mergeCharacterData(data, {
      criticalInjuries: rewrite(data.criticalInjuries),
    });
    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: { data: JSON.stringify(merged) },
    });
    await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
    await emitTokensOfCharacter(deps, campaignId, saved);
    return true;
  }
  // Figura bez karty nie nosi ran, więc nie ma czego zapisać (etap 38a).
  return false;
}

/**
 * Applies a successful „Ustabilizowanie" to the target: a mortally wounded
 * character „natychmiastowo zostaje przywrócona do poziomu 1 PW" (s. 222), and
 * the Death Save counter resets with it (`mergeCharacterData` clears it as soon
 * as HP reach 1 — the same rule stage 15 already encodes).
 *
 * Applied by the server rather than handed to the GM as a button: unlike damage
 * there is nothing to adjudicate here — no armor, no location, no override.
 */
async function applyStabilization(
  deps: RealtimeDeps,
  campaignId: string,
  targetTokenId: string,
): Promise<{ healed: boolean; opened: boolean; token: Token | null; gained: number }> {
  const token = await deps.ctx.prisma.token.findUnique({ where: { id: targetTokenId } });
  if (!token) return { healed: false, opened: false, token: null, gained: 0 };
  if (!token.characterId) {
    // A statist token keeps its own HP pair; lift it off the floor the same way.
    // Procesu leczenia statysta nie zaczyna: dzień odpoczynku pyta o kartę,
    // a figura bez karty nie ma jej gdzie zapisać (patrz `statist.ts`).
    if (token.hpCurrent !== null && token.hpCurrent < 1) {
      const gained = 1 - token.hpCurrent;
      await deps.ctx.prisma.token.update({
        where: { id: token.id },
        data: { hpCurrent: 1 },
      });
      await emitTokensById(deps, campaignId, [token.id]);
      await knockOutStabilized(deps, campaignId, token);
      return { healed: true, opened: false, token, gained };
    }
    return { healed: false, opened: false, token, gained: 0 };
  }
  const character = await deps.ctx.prisma.character.findUnique({
    where: { id: token.characterId },
  });
  if (!character) return { healed: false, opened: false, token, gained: 0 };
  const data = parseCharacterData(character.data, deps.ctx.cpred);
  const max = cpredSheetHpMax(data);

  // „Aby rozpocząć proces naturalnego leczenia, musisz zostać ustabilizowany"
  // (s. 222) — i to jest **cały** skutek udanego rzutu na kimś, kto jeszcze
  // stoi. Do 03.09 taki rzut nie robił nic: kod pytał tylko, czy cel leży
  // poniżej zera, więc PT 10 i PT 13 z tabeli progów były PT donikąd.
  const opens = data.hpCurrent >= 1 && data.hpCurrent < max && !data.recovery.stabilized;
  if (data.hpCurrent >= 1) {
    if (!opens) return { healed: false, opened: false, token, gained: 0 };
    const saved = await deps.ctx.prisma.character.update({
      where: { id: character.id },
      data: {
        data: JSON.stringify(
          mergeCharacterData(data, { recovery: { ...data.recovery, stabilized: true } }),
        ),
      },
    });
    await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
    return { healed: false, opened: true, token, gained: 0 };
  }

  const gained = 1 - data.hpCurrent;
  const saved = await deps.ctx.prisma.character.update({
    where: { id: character.id },
    data: {
      data: JSON.stringify(
        mergeCharacterData(data, {
          hpCurrent: 1,
          // Ten sam rzut, który podnosi z zera, otwiera powrót do zdrowia —
          // podręcznik opisuje obie rzeczy jednym zdaniem o Ustabilizowaniu.
          recovery: { ...data.recovery, stabilized: true },
        }),
      ),
    },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
  await emitTokensOfCharacter(deps, campaignId, saved);
  await knockOutStabilized(deps, campaignId, token);
  return { healed: true, opened: true, token, gained };
}

/**
 * „Jest także Nieprzytomna – w organizmie zabrakło adrenaliny … Ten stan zawsze
 * trwa minutę" (s. 223).
 *
 * The other half of a successful stabilization, and until 02.09 it was simply
 * missing: the target stood up at 1 HP and took its turn. Reached from both
 * branches above rather than from the caller, because it is the *rule* that
 * follows being lifted off the floor — a figure that was not Mortally Wounded
 * never gets here, and neither branch heals one that was not.
 *
 * A minute is twenty rounds (`timed.ts`), and outside a fight nothing counts them:
 * the sticker stays and the GM's card ends it, the same bargain every other
 * timed effect strikes.
 */
async function knockOutStabilized(
  deps: RealtimeDeps,
  campaignId: string,
  token: Token,
): Promise<void> {
  const round = await activeRoundOfScene(deps, token.sceneId);
  const expires = sheetExpiryRound(round, CPRED_MINUTE_S);
  await addTokenStatus(deps, campaignId, token.id, SHEET_UNCONSCIOUS_STATUS_ID, {
    source: 'Ustabilizowanie',
    durationS: CPRED_MINUTE_S,
    ...(expires === null ? {} : { expiresAtRound: expires }),
  });
}

/**
 * What the world adds to this character's roll (stage 14d).
 *
 * Read off the token they are playing on the scene this socket is looking at —
 * the same way reloading finds the token whose Action it charges. A character
 * with no token on that scene is in no Hold, which is the right answer: nobody
 * is grappling a sheet.
 */
async function situationForCharacter(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string | null,
  character: Character,
  data: CpredCharacterData,
): Promise<CpredRollContext> {
  // The wounds travel with the character, map or no map (stage 14e): a
  // concussion is −2 whether or not there is a token standing on a scene.
  const injuries = data.criticalInjuries;
  const grappled = await isCharacterGrappled(deps, campaignId, sceneId, character);
  return { modifiers: sheetSituationModifiers({ grappled, injuries }) };
}

/**
 * To samo dla figury bez karty (31.08).
 *
 * Osobna funkcja, nie gałąź w tamtej, bo źródła są dwa różne — rany statysty
 * siedzą w profilu na żetonie, a nie na karcie — ale **wynik ma być ten sam**.
 * Odkąd statysta nosi Rany Krytyczne (29.08), „Wstrząśnienie mózgu" ma go
 * kosztować −2 w Teście Percepcji dokładnie tak, jak kosztuje postać: profil
 * z ranami, którego rany nikt nie liczy, jest gorszy niż profil bez ran, bo
 * wygląda na policzony.
 *
 * Zwarcie czyta się wprost z żetonu — tu jest nawet prościej niż przy karcie,
 * która musi najpierw swojej figury poszukać.
 */
async function situationForStatist(
  deps: RealtimeDeps,
  token: Token,
  profile: { criticalInjuries?: CpredCriticalInjuryRow[] },
): Promise<CpredRollContext> {
  const grapple = await grappleStateForToken(deps.ctx.prisma, token.sceneId, token.id);
  return {
    modifiers: sheetSituationModifiers({
      grappled: grapple.grappled,
      injuries: profile.criticalInjuries ?? [],
    }),
  };
}

/**
 * Test Percepcji, który serwer rzuca w ukryciu za figurę gracza przy ukrytej
 * rzeczy w drodze (24.10, zlecenie MG — zastępuje wezwanie z kubka z 58a).
 *
 * Ten sam plan co rzut z karty: Umiejętność, rany i Zwarcie, tak że karta,
 * którą gracz zobaczy po sukcesie, niczym nie różni się od Testu z kubka.
 * Figura bez karty rzuca kartą zastępczą zwykłego człowieka, jak przy
 * systemach stref. Bez Szczęścia — gracz nie wie, że rzuca. `null` tylko,
 * gdy rejestr nie zna Percepcji (planer odmawia).
 */
export async function rollSecretPerception(
  deps: RealtimeDeps,
  token: Token,
  dv: number,
  /**
   * Etap 79h1 (G11): nasłuch — skradanie i ukryte figury. Wtedy Ulepszony
   * słuch dokłada +2 wierszem obok Umiejętności (`cpredChromeHearingModifiers`);
   * strefa zauważana wzrokiem (wiązki, siatka) go nie dostaje.
   */
  options: { hearing?: boolean } = {},
): Promise<RollResult | null> {
  return rollServerSkillTest(deps, token, CPRED_PERCEPTION_SKILL_ID, dv, {
    extra: options.hearing ? (data) => cpredChromeHearingModifiers(data) : undefined,
  });
}

/**
 * Test Umiejętności, który serwer rzuca sam za figurę — ukryta Percepcja wyżej
 * i Test zwykłej jazdy kierowcy w pościgu (etap 65c). Ten sam plan co rzut
 * z karty, bez Szczęścia; `null`, gdy planer odmawia.
 */
export async function rollServerSkillTest(
  deps: RealtimeDeps,
  token: Token,
  skillId: string,
  dv: number,
  options: {
    /** Wiersze dokładane do sytuacji z karty rzucającego (etap 79h1: słuch). */
    extra?: ((data: CpredCharacterData) => RollBreakdownEntry[]) | undefined;
  } = {},
): Promise<RollResult | null> {
  const registry = deps.ctx.cpred;
  const character = token.characterId
    ? await deps.ctx.prisma.character.findUnique({ where: { id: token.characterId } })
    : null;
  const data = character
    ? parseCharacterData(character.data, registry)
    : createDefaultCharacterData();
  const situation = character
    ? await situationForCharacter(deps, character.campaignId, token.sceneId, character, data)
    : await situationForStatist(deps, token, {});
  const extra = options.extra?.(data) ?? [];
  const context =
    extra.length > 0
      ? { ...situation, modifiers: [...(situation.modifiers ?? []), ...extra] }
      : situation;
  const planned = planCpredRoll(data, registry, { kind: 'skill', skillId }, context);
  if (!planned.ok) return null;
  const { plan } = planned;
  const result = rollFormula(plan.formula, createMixedRng(), { checkRule: plan.checkRule });
  result.title = plan.title;
  result.actor = character ? character.name : tokenTableName(token, token.name);
  result.breakdown = plan.breakdown;
  result.outcome = cpredCheckOutcome(result.total, { dv });
  return result;
}

/** Is this character's token on the viewed scene in a Hold right now? */
async function isCharacterGrappled(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string | null,
  character: Character,
): Promise<boolean> {
  if (!sceneId) return false;
  const token = await deps.ctx.prisma.token.findFirst({
    where: { characterId: character.id, sceneId },
  });
  if (!token) return false;
  const scene = await deps.ctx.prisma.scene.findUnique({ where: { id: sceneId } });
  if (!scene || scene.campaignId !== campaignId) return false;
  const grapple = await grappleStateForToken(deps.ctx.prisma, sceneId, token.id);
  return grapple.grappled;
}

export const characterRollEvent = defineEvent<
  CharacterRollPayload<CpredRollRequest>,
  { messageId: number }
>({
  name: 'character:roll',
  handler: async ({ deps, socket, user, payload }) => {
    const campaign = socket.data.campaign;
    if (!campaign) throw new RealtimeError('NO_CAMPAIGN');
    const rolled = await performCharacterRoll(deps, {
      campaignId: campaign.id,
      user,
      sceneId: socket.data.viewedSceneId ?? null,
      payload,
    });
    // Dead or still Unconscious after the save, the turn has nothing left to play.
    if (payload?.request?.kind === 'deathSave' && payload.characterId) {
      await passForfeitedTurnOf(deps, campaign.id, payload.characterId, user);
    }
    return rolled;
  },
});

/**
 * Żądanie rzutu odpowiadającego na wezwanie MG (etap 32).
 *
 * Z tego, co przysłał klient, zostają dwie rzeczy: zadeklarowane Szczęście
 * i gest kubka. Reszta — karta, Umiejętność, modyfikator MG i widoczność —
 * przychodzi z zapisanego wezwania, dokładnie tak, jak notacja obrażeń
 * przychodzi z zapisanego ataku (umowa z etapu 16).
 */
function payloadFromCall(
  payload: CharacterRollPayload<CpredRollRequest> | undefined,
  entry: CheckCallEntry,
): CharacterRollPayload<CpredRollRequest> {
  const stored = entry.system as unknown as CpredRollRequest;
  const luckSpent = payload?.request?.luckSpent;
  return {
    characterId: entry.characterId,
    request: {
      ...stored,
      ...(typeof luckSpent === 'number' ? { luckSpent } : {}),
    },
    visibility: entry.visibility,
    ...(payload?.gesture ? { gesture: payload.gesture } : {}),
  };
}

/**
 * The body of `character:roll`, split out of the handler so it can be called
 * without a socket (stage 20a: a bot rolling for its own sheet).
 *
 * Splitting it is the whole point of „bot jest graczem": there is exactly one
 * place where a Check is planned, Luck is spent, the dice fall and the card is
 * delivered — a second, bot-shaped copy of it would drift from this one within
 * two stages.
 */
export async function performCharacterRoll(
  deps: RealtimeDeps,
  options: {
    campaignId: string;
    /** Whose permissions apply — the bot borrows the GM account (stage 11). */
    user: SessionUser;
    /** Scene the roll is made on; decides Holds and situational modifiers. */
    sceneId: string | null;
    payload: CharacterRollPayload<CpredRollRequest> | undefined;
    /**
     * Propozycja przesunięcia zegara na karcie zamiast tej z rzutu (etap 66h2):
     * `null` ją zdejmuje. Wizyta w klinice to „najwyżej 4 godziny” razem
     * (s. 225), a nie cztery godziny za każdą Ranę.
     */
    clock?: RollClockProposal | null;
  },
): Promise<{ messageId: number }> {
  if (!deps.presentation)
    return withPresentation(deps, (scoped) => performCharacterRoll(scoped, options));
  // Two presses of „Obrażenia" at once would both pass the card's check before
  // either marked it (#56) — the same race `appliesInFlight` closes for „Zastosuj".
  const request = options.payload?.request;
  const attackMessageId = request?.kind === 'damage' ? request.attackMessageId : undefined;
  if (typeof attackMessageId !== 'number') return performScopedRoll(deps, options);
  if (damageRollsInFlight.has(attackMessageId)) throw new RealtimeError('DAMAGE_ALREADY_ROLLED');
  damageRollsInFlight.add(attackMessageId);
  try {
    return await performScopedRoll(deps, options);
  } finally {
    damageRollsInFlight.delete(attackMessageId);
  }
}

/**
 * Test Umiejętności albo Cechy gracza pada wyłącznie na wezwanie MG (19.10.2026,
 * decyzja MG): Poziom Trudności ustala MG, więc gracz nie ma jak go ominąć —
 * rzut bez wezwania nie ma przeciw czemu paść. Droga gracza to prośba o Test
 * (etap 40), którą MG zamienia w wezwanie z progiem.
 *
 * Reszta rodzajów ma próg z zasad albo nie jest Testem (obrażenia, Rzut na
 * Śmierć, Ustabilizowanie, Leczenie, Charyzma, Rzetelność). MG i boty (rzucają
 * kontem MG) przechodzą bez zmian.
 */
function requireGmFramedCheck(user: SessionUser, called: boolean, kind: unknown): void {
  if (user.role === ROLE_GM || called) return;
  if (kind === 'skill' || kind === 'stat') throw new RealtimeError('CHECK_NEEDS_GM_DV');
}

/** Attack cards whose damage roll is being made right now (#56). */
const damageRollsInFlight = new Set<number>();

async function performScopedRoll(
  deps: RealtimeDeps,
  options: Parameters<typeof performCharacterRoll>[1],
): Promise<{ messageId: number }> {
  {
    const { user, sceneId, campaignId } = options;

    const registry = deps.ctx.cpred;
    // Wezwanie MG (etap 32) przejmuje żądanie w całości: nazwanie go jest
    // jedyną rzeczą, jaką klient tu wnosi poza Szczęściem i gestem.
    const call =
      options.payload?.callMessageId === undefined
        ? null
        : await resolveAnsweredCall(deps, campaignId, user, options.payload.callMessageId);
    const payload = call ? payloadFromCall(options.payload, call.entry) : options.payload;

    const request = await resolveRollRequest(deps, campaignId, user, payload);
    const source = await resolveRollSource(deps, campaignId, user, payload, request);
    // Po prawie do karty, nie przed nim: cudza karta ma dalej odpowiadać
    // „nie ma takiej", a nie zdradzać, że da się nią rzucić na wezwanie.
    requireGmFramedCheck(user, call !== null, request.kind);
    await requireAttackShooter(deps, campaignId, user, request, source);
    // Obrażenia za strzał z broni pokładowej (65d2): wiersz siedzi w aucie.
    const mountRow =
      request.kind === 'damage'
        ? await mountRowForDamage(deps, campaignId, request.weaponRowId)
        : null;
    const data = mountRow ? cpredWithMountWeapons(source.data, [mountRow]) : source.data;
    // „Obaj walczący ... otrzymują modyfikator −2 do wszystkich Akcji" (s. 176):
    // every Check made from the sheet carries it, named, so the player can see
    // where it came from. A Death Save is not an Action and is exempt — the
    // planner ignores the context for that kind anyway (stage 14d decision).
    //
    // Statysta przychodzi tędy po obrażenia i po Test Umiejętności ze swojego
    // profilu (31.08). Obrażenia kontekstu nie czytają — nie są Testem i omijają
    // `finishCheck` — więc jedno wywołanie obsługuje oba: rany i Zwarcie liczą
    // się tam, gdzie mają znaczenie, i milczą tam, gdzie go nie mają.
    const context =
      source.kind === 'character'
        ? await situationForCharacter(deps, campaignId, sceneId, source.character, data)
        : await situationForStatist(deps, source.token, {
            ...(data.criticalInjuries.length > 0
              ? { criticalInjuries: data.criticalInjuries }
              : {}),
          });
    const planned = planCpredRoll(data, registry, request, context);
    if (!planned.ok) throw new RealtimeError(planned.error);
    const { plan } = planned;

    // Stabilizing is an Action (s. 169) — booked before the dice, so a medic
    // with nothing left in the turn does not roll and then get told no. Zasięg
    // sprawdza się **przed** księgowaniem Akcji z tego samego powodu: odmowa
    // „za daleko" nie ma prawa kosztować tury.
    if (plan.stabilize && source.kind === 'character') {
      await requireStabilizeReach(deps, campaignId, source.character, plan.stabilize.targetTokenId);
      await spendStabilizeAction(deps, campaignId, sceneId, source.character, user);
    }
    // Etap 61: wejście w tryb skradania. Adres figury tylko z zapisanego
    // wezwania (wystawia je zgoda na `sneak:request`); w walce Akcja idzie
    // przed kośćmi, jak przy Ustabilizowaniu.
    const sneakTokenId = call
      ? (call.entry.system as { sneakTokenId?: unknown }).sneakTokenId
      : undefined;
    const raceAddress = call ? (call.entry.system as { chaseRace?: unknown }).chaseRace : undefined;
    // Etap 80: wycięcie chromu w terenie — adres tylko z zapisanego wezwania.
    const cutRaw = call ? (call.entry.system as { fieldCut?: unknown }).fieldCut : undefined;
    const fieldCut = isFieldCutAddress(cutRaw) ? cutRaw : undefined;
    // Etap 83d: rozkaz dla psa — adres tylko z zapisanego wezwania.
    const orderRaw = call
      ? (call.entry.system as { animalOrder?: unknown }).animalOrder
      : undefined;
    const animalOrder = isAnimalOrderAddress(orderRaw) ? orderRaw : undefined;
    if (call && typeof sneakTokenId === 'string') {
      await requireSneakStart(deps, campaignId, user, sneakTokenId);
    }
    // Etap 71c2: zwykła naprawa i montaż Technikiem — nie w walce, surowce
    // w portfelu przed kośćmi (płaci się przy sukcesie).
    if (plan.work) {
      if (source.kind !== 'character') throw new RealtimeError('BAD_REQUEST');
      await requireWorkStart(deps, campaignId, user, plan, source.character);
    }
    // Prowizorka to Akcja (s. 147) — przed kośćmi, jak Ustabilizowanie. Figurę
    // w walce szuka serwer (#84), a PT musiał wpisać `resolveFieldRepairRequest`.
    if (plan.fieldRepair) {
      if (source.kind !== 'character' || plan.fieldRepair.dv === null) {
        throw new RealtimeError('BAD_REQUEST');
      }
      const figure = await characterFigure(
        deps,
        campaignId,
        source.character.id,
        undefined,
        sceneId,
      );
      if (figure) {
        await requireTurnSpend(
          deps,
          campaignId,
          figure.scene,
          figure.token.id,
          { kind: 'action', actionId: CPRED_ACTION_FIELD_REPAIR },
          user,
          CPRED_ACTION_FIELD_REPAIR,
          // Karta rzutu niżej mówi „Prowizorka: Kurtka” sama.
          { silent: true },
        );
      }
    }
    // Etap 71f (G27, P2): nowi fani nie w walce, grupa nie pamięta odmowy.
    if (plan.charisma && source.kind === 'character') {
      await requireCharismaStart(deps, campaignId, user, plan, data);
    }
    // Etap 71d2 (G19): w worku kriopompy nie rzuca się przeciw śmierci (s. 353).
    if (plan.deathSave && data.cryo) throw new RealtimeError('IN_CRYO');
    const deathSaveTurn =
      plan.deathSave && source.kind === 'character'
        ? await requireDeathSaveDue(deps, user, source.character, data)
        : null;

    const visibility: 'public' | 'gm' = payload?.visibility === 'gm' ? 'gm' : 'public';
    const gesture: RollGesture | undefined = sanitizeGesture(payload?.gesture);

    // Luck is spent whether the roll succeeds or not (RAW: declared upfront).
    // A statist never gets here with anything to spend — its synthesised sheet
    // has no Luck at all, and the planner refuses the request long before this.
    if (source.kind === 'character') {
      await spendCharacterLuck(deps, campaignId, source.character.id, plan.luckSpent);
    }

    const rng = createMixedRng(gesture?.entropy);
    const result: RollResult = rollFormula(plan.formula, rng, {
      checkRule: plan.checkRule,
    });
    result.title = plan.title;
    result.actor = rollSourceName(source);
    result.breakdown = plan.breakdown;
    if (gesture && gesture.strength > 0) result.tossStrength = gesture.strength;
    if (gesture?.toss) result.toss = gesture.toss;

    // Damage rolls carry what „Zastosuj na celu" needs; the total itself is
    // read back from this stored message when the GM applies it.
    if (plan.damage) {
      result.damage = {
        location: plan.damage.location,
        locationLabel: hitLocationLabel(plan.damage.location),
        weaponName: plan.damage.weaponName,
        ...(plan.damage.ignoreArmor ? { ignoreArmor: true } : {}),
        ...(plan.damage.multiplier ? { multiplier: plan.damage.multiplier } : {}),
        ...(plan.damage.afterMultiplier ? { afterMultiplier: plan.damage.afterMultiplier } : {}),
        ...(plan.damage.targetTokenId ? { targetTokenId: plan.damage.targetTokenId } : {}),
        ...(plan.damage.targetCoverId !== undefined
          ? { targetCoverId: plan.damage.targetCoverId }
          : {}),
        ...(plan.damage.targetVehicleId !== undefined
          ? { targetVehicleId: plan.damage.targetVehicleId }
          : {}),
        ...(plan.damage.targetVehicleId !== undefined && plan.damage.targetWindow
          ? { targetWindow: plan.damage.targetWindow }
          : {}),
        ...(plan.damage.areaTargets ? { areaTargets: plan.damage.areaTargets } : {}),
        ...(plan.damage.attackMessageId !== undefined
          ? { attackMessageId: plan.damage.attackMessageId }
          : {}),
        // Stage 16g: the round travels with the damage, so „Zastosuj" knows how
        // much armour to wear off and whether the target catches fire; the aim
        // point (s. 170) rides along for the same reason. Opaque to the dice
        // engine (`RollDamageMeta.system`) — CP RED puts it in, CP RED reads it out.
        ...(plan.damage.ammo ||
        plan.damage.aimedAt ||
        plan.damage.halvesArmor ||
        plan.damage.barrierSp ||
        plan.damage.barrierFrom
          ? {
              system: {
                ...(plan.damage.ammo ? { ammo: plan.damage.ammo } : {}),
                ...(plan.damage.aimedAt ? { aimedAt: plan.damage.aimedAt } : {}),
                ...(plan.damage.halvesArmor ? { halvesArmor: true } : {}),
                // Stage 42b: the barrier on the line to the named target, and where
                // that line starts for anybody else „Zastosuj" is pointed at.
                ...(plan.damage.barrierSp ? { barrierSp: plan.damage.barrierSp } : {}),
                ...(plan.damage.barrierFrom ? { barrierFrom: plan.damage.barrierFrom } : {}),
              },
            }
          : {}),
      };
    }

    // A Death Save is judged by the rules, not by the reader: the card shows
    // the verdict, and the sheet's counter makes the next save harder.
    if (plan.deathSave && source.kind === 'character') {
      const natural = firstDieRoll(result);
      const outcome = resolveCpredDeathSave(natural, plan.deathSave);
      result.outcome = {
        success: outcome.survived,
        label: outcome.survived ? 'Przeżywa' : 'Śmierć',
        detail: outcome.automaticFailure
          ? 'Naturalna 10 — automatyczna porażka'
          : outcome.modifier > 0
            ? `${outcome.natural} + ${outcome.modifier} = ${outcome.total} · próg BC ${outcome.target}`
            : `${outcome.natural} · próg BC ${outcome.target}`,
      };
      await recordDeathSave(deps, campaignId, source.character, data, outcome.survived);
      if (deathSaveTurn) await settleDeathSaveTurn(deps, campaignId, deathSaveTurn);
    }

    // „Jeśli wynik Testu jest wyższy od PT, udało ci się" (s. 165) — the same
    // strictly-greater rule attacks use, in the one place it is written down.
    let stabilized: { token: Token; gained: number } | null = null;
    if (plan.stabilize) {
      const success = result.total > plan.stabilize.dv;
      const applied = success
        ? await applyStabilization(deps, campaignId, plan.stabilize.targetTokenId)
        : { healed: false, opened: false, token: null, gained: 0 };
      if (applied.healed && applied.token) {
        stabilized = { token: applied.token, gained: applied.gained };
      }
      // Pies pamięta, kto go opatrzył (88b).
      if (success) {
        await animalWasHealed(deps, campaignId, plan.stabilize.targetTokenId, healerOf(source));
      }
      result.outcome = {
        success,
        label: success ? 'Ustabilizowany' : 'Nie udało się',
        detail:
          `${plan.stabilize.skillName} ${result.total} vs PT ${plan.stabilize.dv}` +
          (applied.healed ? ' · cel wraca do 1 PW' : '') +
          // Zdanie mówi o skutku, którego nie widać na żadnym pasku: od tej
          // chwili dzień odpoczynku coś daje. Bez niego udany rzut na kimś,
          // kto stoi, wyglądałby dokładnie jak rzut w próżnię.
          (applied.opened ? ' · rusza naturalne leczenie' : ''),
      };
    }

    // „Leczenie" (stage 30b) reads exactly like Stabilizing above, down to the
    // strictly-greater comparison — the difference is what a success takes away.
    // „Łatanie" (stage 15) is the same roll against the other sentence, and its
    // success leaves the wound where it is with its effects talked down.
    if (plan.treatInjury) {
      const success = result.total > plan.treatInjury.dv;
      const patch: CpredPatchedInjury | null = plan.treatInjury.permanent
        ? null
        : { skill: plan.treatInjury.skillName, by: rollSourceName(source) };
      const applied = success
        ? await applyTreatment(
            deps,
            campaignId,
            plan.treatInjury.targetTokenId,
            plan.treatInjury.injuryId,
            patch,
          )
        : false;
      if (applied) {
        await animalWasHealed(deps, campaignId, plan.treatInjury.targetTokenId, healerOf(source));
      }
      const quickFix = plan.treatInjury.mode === 'quickFix';
      result.outcome = {
        success,
        label: success ? (patch === null ? 'Wyleczona' : 'Załatana') : 'Nie udało się',
        detail:
          `${plan.treatInjury.skillName} ${result.total} vs PT ${plan.treatInjury.dv}` +
          (applied
            ? patch === null
              ? ` · „${plan.treatInjury.injuryName}" schodzi z karty`
              : ` · efekt rany „${plan.treatInjury.injuryName}" milczy do końca dnia`
            : '') +
          (quickFix && !success ? ' · można próbować dalej, każda próba to minuta' : ''),
      };
      // Etap 71d1 (G18): „każda próba zajmuje minutę” / „cztery godziny”
      // (s. 223) — propozycja przesunięcia zegara dla MG, nie automat.
      result.clock = {
        minutes: quickFix ? CPRED_QUICK_FIX_MINUTES : CPRED_TREATMENT_MINUTES,
        label: `${CPRED_CARE_MODE_LABELS[plan.treatInjury.mode]}: ${plan.treatInjury.injuryName} → ${plan.treatInjury.targetName}`,
      };
    }

    // Stage 30d. Three verdicts a Role owns, and each is read a different way:
    // a Test against a printed PT, a die under a chance out of ten, and one
    // roll measured against four thresholds at once.
    if (plan.charisma) {
      // „Jeśli wynik Testu jest wyższy od PT, udało ci się" (s. 131) — the same
      // strict comparison Stabilizing and Treating use above. Written `>=` in
      // 30d on the ruling of 28.08, corrected 30.08 with the rest of them.
      const success = result.total > plan.charisma.dv;
      const audience =
        plan.charisma.fanGroupName ?? CPRED_CHARISMA_AUDIENCE_LABELS[plan.charisma.audience];
      // Etap 71f (G27): udani nowi fani trafiają na kartę, odmowa zamyka grupę
      // na tydzień kalendarza świata.
      // Dopisek „O co prosisz” (zaległość 71h): stół ma z karty wiedzieć, na co
      // fani się zgodzili. Przy nowych fanach niesie go już nazwa grupy.
      const asked =
        plan.charisma.purpose === 'favour' && plan.charisma.note
          ? ` · prośba: „${plan.charisma.note}”`
          : '';
      const recorded =
        source.kind === 'character'
          ? await settleCharisma(deps, campaignId, source.character.id, plan, success)
          : '';
      result.outcome = {
        success,
        label: success
          ? plan.charisma.purpose === 'fans'
            ? 'Masz nowych fanów'
            : 'Fani to zrobią'
          : plan.charisma.purpose === 'fans'
            ? 'Nie zrobili na nich wrażenia'
            : 'Odmowa',
        detail: success
          ? `${result.total} > PT ${plan.charisma.dv} · ${audience}${asked}${
              plan.charisma.effect ? ` — ${plan.charisma.effect}` : ''
            }${recorded}`
          : `${result.total} ≤ PT ${plan.charisma.dv} · ${audience}${asked}${
              plan.charisma.purpose === 'favour'
                ? ` — o tę samą przysługę nie poprosisz ich przez ${CPRED_CHARISMA_REFUSAL_DAYS} dni${recorded}`
                : ''
            }`,
      };
    }
    // Prowizorka (etap 71c0): ta sama ostra nierówność co Ustabilizowanie.
    if (plan.fieldRepair && plan.fieldRepair.dv !== null && source.kind === 'character') {
      const { dv, armorName, armorRowId, repairLevel } = plan.fieldRepair;
      const success = result.total > dv;
      const applied = success
        ? await applyFieldRepair(deps, campaignId, source.character.id, armorRowId, repairLevel)
        : null;
      result.outcome = {
        success,
        label: success ? 'Załatane' : 'Nie trzyma',
        detail: applied
          ? `${result.total} > PT ${dv} · ${armorName}: OB ${applied.from} → ${applied.to} na ${applied.minutes} min`
          : success
            ? `${result.total} > PT ${dv} · ${armorName} nie potrzebuje już łaty`
            : `${result.total} ≤ PT ${dv} · ${armorName} bez zmian — można spróbować w kolejnej Akcji`,
      };
    }
    if (plan.work && source.kind === 'character') {
      await settleWork(deps, campaignId, user, plan, result, source.character);
    }
    if (plan.reliability) {
      const believed = cpredAudienceBelieves(result.total, plan.reliability.chance);
      const bonus = plan.reliability.chance - plan.reliability.base;
      result.outcome = {
        success: believed,
        label: believed ? 'Uwierzyli' : 'Nie kupili tego',
        detail:
          `${result.total} na 1k10 · szansa ${plan.reliability.chance} na 10` +
          (bonus > 0 ? ` (${plan.reliability.base} + ${bonus} za dowody)` : '') +
          (plan.reliability.again ? ' · temat wraca z nowymi informacjami' : ''),
      };
      // Etap 71f (G30): rejestr publikacji na karcie Media.
      if (source.kind === 'character') {
        await settlePublication(deps, campaignId, source.character.id, plan, believed);
      }
    }
    if (plan.rumour) {
      const heard = cpredRumourHeard(result.total);
      // Etap 71f (G28): licznik rzutów w tygodniu kalendarza świata.
      const rolls =
        source.kind === 'character'
          ? await countRumourRoll(deps, campaignId, source.character.id)
          : 0;
      const counted =
        rolls > 0 ? ` · rzut ${rolls} z ${CPRED_RUMOUR_ROLLS_PER_WEEK} w tym tygodniu` : '';
      result.outcome = {
        success: heard !== null,
        label: heard ? heard.name : 'Cisza na Ulicy',
        detail: heard
          ? `${result.total} > ${heard.passive} · ${heard.description}${counted}`
          : `${result.total} — nie przebija ${CPRED_RUMOUR_TIERS[0]!.passive}, nic nie doszło${counted}`,
      };
    }

    // Werdykt wezwania (etap 32). Dwie drogi z s. 130 i jedna funkcja: przeciw
    // PT albo przeciw rzutowi drugiej strony, którą MG streścił jedną liczbą.
    if (call) {
      const opponentTotal =
        call.entry.opponentBonus === undefined
          ? undefined
          : rollFormula(
              {
                terms: [
                  { kind: 'dice', sign: 1, count: 1, sides: 10 },
                  ...(call.entry.opponentBonus !== 0
                    ? [
                        {
                          kind: 'modifier' as const,
                          sign: 1 as const,
                          value: call.entry.opponentBonus,
                        },
                      ]
                    : []),
                ],
              },
              rng,
              { checkRule: true },
            ).total;
      const outcome = cpredCheckOutcome(result.total, {
        ...(call.entry.dv !== undefined ? { dv: call.entry.dv } : {}),
        ...(opponentTotal !== undefined ? { opponentTotal } : {}),
        ...(call.entry.opponentBonus !== undefined
          ? { opponentBonus: call.entry.opponentBonus }
          : {}),
      });
      result.outcome = outcome;
      result.title = `Wezwanie: ${plan.title}`;
      // Test Skradania nie ma progu — jego wynik jest progiem dla patrzących.
      if (typeof sneakTokenId === 'string') result.outcome = cpredSneakOutcome(result.total);
      // Etap 72c: Wyścig nie ma progu — zryw liczy się z wyników wszystkich
      // kierowców; słaby kierowca rzuca przy tym Test zwykłej jazdy (PT 10).
      if (raceAddress !== undefined) {
        result.outcome =
          call.entry.dv === undefined
            ? {
                success: true,
                label: 'Wyścig',
                detail: `${result.total} — zryw po rzutach wszystkich kierowców`,
              }
            : {
                ...result.outcome!,
                label: result.outcome!.success ? 'Panuje nad autem' : 'Utrata kontroli',
              };
      }
    }

    // Etap 80: wycięcie w terenie — werdykt mówi, co się stało z ciałem, a udane
    // niesie ~30 min pracy jako propozycję zegara dla MG.
    if (call && fieldCut && result.outcome) {
      result.outcome = {
        ...result.outcome,
        label: result.outcome.success ? 'Wycina' : 'Nie daje rady',
      };
      if (result.outcome.success) {
        result.clock = {
          minutes: CPRED_FIELD_CUT_MINUTES,
          label: `Wycięcie chromu: ${fieldCut.name}`,
        };
      }
    }

    if (animalOrder && result.outcome) {
      result.outcome = {
        ...result.outcome,
        label: result.outcome.success ? 'Pies słucha' : 'Pies robi po swojemu',
      };
    }

    if (options.clock === null) delete result.clock;
    else if (options.clock !== undefined) result.clock = options.clock;

    const kind = visibility === 'gm' ? 'gmroll' : 'roll';
    const stored = await deps.ctx.prisma.chatMessage.create({
      data: {
        campaignId,
        authorId: user.id,
        kind,
        text: result.title ?? plan.title,
        payload: JSON.stringify(result),
        figure: await chatFigure(deps, sourceFigure(source)),
        // Karta rzutu na wezwanie ma dojść do właściciela postaci także wtedy,
        // gdy kubkiem potrząsnął MG w jego zastępstwie — a bez adresata
        // wypadłaby z jego historii po przeładowaniu (`visibleTo`).
        ...(call && kind === 'gmroll' ? { recipientId: call.entry.ownerId } : {}),
      },
      include: INCLUDE_CHAT_NAMES,
    });
    const view: ChatMessageView = toChatMessageView(stored);
    if (call && kind === 'gmroll') {
      await deliverChatMessageTo(deps, campaignId, view, [user.id, call.entry.ownerId], true);
    } else {
      await deliverRollMessage(deps, campaignId, user.id, view);
    }
    // The hit has had its damage (#56), and the damage lands by itself on whom
    // the attack named (03.10, decyzja MG po T8b). After the card, so every
    // client already holds the roll the log entry and the new hit points queue
    // behind — they show when the dice stop, not before (`rollPresentation`).
    if (request.kind === 'damage' && request.attackMessageId !== undefined && result.damage) {
      const rollId = view.id;
      await rewriteAttackCard(deps, campaignId, request.attackMessageId, (attack) => ({
        ...attack,
        damageRollId: rollId,
      }));
      await settleDamageRoll(deps, campaignId, user, rollId, result);
    }
    // Wezwanie zamyka się razem z kartą rzutu: przycisk znika, a na karcie
    // zostaje werdykt, więc dziennik czyta się bez skakania po wiadomościach.
    if (call && result.outcome) {
      call.entry.resolved = {
        messageId: view.id,
        // Gracz rzuca postacią — nazwa konta nie trafia do gry (04.11.2026).
        byName: user.role === ROLE_GM ? user.name : call.entry.characterName,
        success: result.outcome.success,
        total: result.total,
      };
      await emitCheckCallUpdate(deps, campaignId, call.messageId, call.entry);
    }
    // Etap 41: zdany Test Percepcji odsłania to, co widać na wskazanej figurze.
    //
    // Osobna karta, a nie dopisek do karty rzutu, i to jest rozstrzygnięcie:
    // rzut bywa jawny („widzę, że mu się udało"), a **treść** oględzin należy do
    // postaci, która ją zdobyła. Doklejona do wyniku pojechałaby całemu stołowi
    // tą samą drogą, co liczba na kości.
    //
    // Warunek `call` nie jest ozdobą — próg ustala MG (decyzja z 10.09.2026),
    // więc rzut bez wezwania nie ma czego zdać i nie ma prawa niczego odsłonić.
    if (call && result.outcome?.success && typeof request.sightingTokenId === 'string') {
      await revealSighting(deps, campaignId, user, request.sightingTokenId, rollSourceName(source));
    }
    // Etap 46b: Test zamka. Adres pojemnika czyta się z **zapisanego wezwania**
    // (wystawia je tylko `container:open`), nigdy z żądania — rzut bez takiego
    // wezwania nie ma czego otworzyć.
    const lockTokenId = call
      ? (call.entry.system as { containerTokenId?: unknown }).containerTokenId
      : undefined;
    if (call && result.outcome && typeof lockTokenId === 'string') {
      await settleLockTest(
        deps,
        campaignId,
        lockTokenId,
        call.entry.characterId,
        result.outcome.success,
      );
    }
    // Etap 80: Test wycięcia chromu — ciało i wiersz z zapisanego wezwania.
    if (call && result.outcome && fieldCut) {
      await settleFieldCut(
        deps,
        campaignId,
        user,
        fieldCut,
        call.entry.characterId,
        result.outcome.success,
      );
    }
    // Etap 83d: Test rozkazu — czy pies posłucha.
    if (call && result.outcome && animalOrder) {
      await settleAnimalOrder(deps, campaignId, animalOrder, result.outcome.success);
    }
    // Etap 58c: Test zamka drzwi, okna albo bramy — adres otworu, jak adres
    // pojemnika, tylko z zapisanego wezwania (wystawia je `opening:pick`).
    const lockWallId = call
      ? (call.entry.system as { lockWallId?: unknown }).lockWallId
      : undefined;
    if (call && result.outcome && typeof lockWallId === 'number') {
      await settleOpeningLockTest(
        deps,
        campaignId,
        lockWallId,
        call.entry.characterId,
        result.outcome.success,
      );
    }
    // Etap 72c: rzut Wyścigu z kubka — adres auta tylko z zapisanego wezwania
    // (wystawia je `startChaseRace`). Po karcie, żeby karta Wyścigu i ruszająca
    // runda szły za kośćmi.
    if (call && raceAddress !== undefined) {
      await settleChaseRaceRoll(deps, campaignId, user, raceAddress, result);
    }
    // Etap 61: wynik Testu Skradania staje się progiem na figurze. Po karcie,
    // żeby rzuty Percepcji, które zaraz padną, szły za nią w dzienniku MG.
    if (call && typeof sneakTokenId === 'string') {
      await settleSneakTest(deps, campaignId, sneakTokenId, result.total, call.entry.modifier ?? 0);
    }
    // Etap 58b: Test rozbrajania strefy. Adres strefy i figury — jak przy
    // zamku — tylko z zapisanego wezwania; PT też z wezwania, bo od niego
    // liczy się porażka o 5+.
    const disarmCall = call
      ? (call.entry.system as { disarmZoneId?: unknown; disarmTokenId?: unknown })
      : undefined;
    if (
      call &&
      result.outcome &&
      call.entry.dv !== undefined &&
      typeof disarmCall?.disarmZoneId === 'number' &&
      typeof disarmCall.disarmTokenId === 'string'
    ) {
      await settleDisarmTest(deps, campaignId, {
        zoneId: disarmCall.disarmZoneId,
        tokenId: disarmCall.disarmTokenId,
        characterId: call.entry.characterId,
        success: result.outcome.success,
        total: result.total,
        dv: call.entry.dv,
      });
    }
    // Somebody coming off the floor is the one green number the map draws
    // (stage 27i). It waits for the card exactly as an attack's does — the
    // Test is still rolling in 3D on everyone's screen.
    if (stabilized) {
      const scene = await deps.ctx.prisma.scene.findUnique({
        where: { id: stabilized.token.sceneId },
      });
      if (scene) {
        await emitMapFx(
          deps,
          campaignId,
          scene,
          [
            {
              kind: 'float',
              at: fxCentre(stabilized.token, scene),
              text: `+${stabilized.gained}`,
              tone: 'heal',
            },
          ],
          view.id,
        );
      }
    }
    return { messageId: view.id };
  }
}
