import { chatFigure } from './chat-figure.js';
import { withPresentation } from './presentation.js';
import type {
  ChatMessageView,
  CharacterRollPayload,
  CpredAmmoProfile,
  CpredPatchedInjury,
  CpredRollRequest,
  RollClockProposal,
  RollGesture,
  RollResult,
  SessionUser,
} from '@vtt/shared';
import {
  CPRED_ACTION_FIELD_REPAIR,
  CPRED_FIELD_CUT_MINUTES,
  CPRED_CHARISMA_AUDIENCE_LABELS,
  CPRED_CHARISMA_REFUSAL_DAYS,
  CPRED_RUMOUR_ROLLS_PER_WEEK,
  CPRED_RUMOUR_TIERS,
  ROLE_GM,
  cpredAudienceBelieves,
  cpredRumourHeard,
  cpredCheckOutcome,
  CPRED_CARE_MODE_LABELS,
  CPRED_QUICK_FIX_MINUTES,
  CPRED_TREATMENT_MINUTES,
  cpredSneakOutcome,
  hitLocationLabel,
  isCpredAimPoint,
  planCpredRoll,
  resolveCpredDeathSave,
  rollFormula,
  cpredWithMountWeapons,
  isCpredWorkRollKind,
} from '@vtt/shared';
import type { Token } from '../generated/prisma/client.js';
import { emitMapFx, fxCentre } from './fx.js';
import { createMixedRng } from './dice-rng.js';
import { mountRowForDamage } from './vehicle-mounts.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { characterFigure, passForfeitedTurnOf, requireTurnSpend } from './combat-actions.js';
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
import { payloadFromCall, requireGmFramedCheck } from './rolls/called.js';
import { damageRollsInFlight, requireAttackShooter } from './rolls/damage.js';
import {
  firstDieRoll,
  recordDeathSave,
  requireDeathSaveDue,
  settleDeathSaveTurn,
} from './rolls/death-save.js';
import { applyFieldRepair, resolveFieldRepairRequest } from './rolls/field-repair.js';
import {
  healerOf,
  resolveRollSource,
  rollSourceName,
  sourceFigure,
  spendCharacterLuck,
} from './rolls/roller.js';
import { situationForCharacter, situationForStatist } from './rolls/situation.js';
import {
  applyStabilization,
  requireStabilizeReach,
  resolveStabilizeRequest,
  spendStabilizeAction,
} from './rolls/stabilize.js';
import { applyTreatment, resolveTreatInjuryRequest } from './rolls/treat-injury.js';

// Stary adres: treść stoi w osobnych plikach (etap 92i).
export { requireRollableCharacter, spendCharacterLuck } from './rolls/roller.js';
export { rollSecretPerception, rollServerSkillTest } from './rolls/situation.js';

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
