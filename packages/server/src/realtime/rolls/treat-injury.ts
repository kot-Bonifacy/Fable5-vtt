import type {
  CpredCareMode,
  CpredCriticalInjuryRow,
  CpredPatchedInjury,
  CpredRollRequest,
} from '@vtt/shared';
import {
  CPRED_CARE_MODE_LABELS,
  CPRED_QUICK_FIX_MINUTES,
  CPRED_TREATMENT_MINUTES,
  ROLE_GM,
  cpredCareOptions,
  cpredCarePermanent,
  mergeCharacterData,
  parseCharacterData,
  tokenHiddenFrom,
  tokenTableName,
} from '@vtt/shared';
import type { Token } from '../../generated/prisma/client.js';
import { emitCharacterUpsert, toCharacterView } from '../character-io.js';
import type { RealtimeDeps } from '../registry.js';
import { RealtimeError } from '../registry.js';
import { requireCampaignToken } from '../token-rows.js';
import { emitTokensOfCharacter } from '../tokens/emit.js';
import { animalWasHealed } from '../animal-hooks.js';
import { healerOf, rollSourceName } from './roller.js';
import { type RollAsk, type RollKind } from './kind.js';

/** „Leczenie” i „Łatanie” Ran Krytycznych (s. 223) (etap 92i). */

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
async function resolveTreatInjuryRequest({
  deps,
  campaignId,
  user,
  request,
  characterId,
}: RollAsk): Promise<CpredRollRequest> {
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
  if (mode === 'treatment' && characterId !== undefined && token.characterId === characterId) {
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
 * „Leczenie" (stage 30b) reads exactly like Stabilizing, down to the
 * strictly-greater comparison — the difference is what a success takes away.
 * „Łatanie" (stage 15) is the same roll against the other sentence, and its
 * success leaves the wound where it is with its effects talked down.
 */
export const treatInjuryRoll: RollKind = {
  resolve: resolveTreatInjuryRequest,

  async settle({ deps, campaignId, source, plan }, result) {
    const treat = plan.treatInjury;
    if (!treat) return;
    const success = result.total > treat.dv;
    const patch: CpredPatchedInjury | null = treat.permanent
      ? null
      : { skill: treat.skillName, by: rollSourceName(source) };
    const applied =
      success &&
      (await applyTreatment(deps, campaignId, treat.targetTokenId, treat.injuryId, patch));
    if (applied) await animalWasHealed(deps, campaignId, treat.targetTokenId, healerOf(source));

    const quickFix = treat.mode === 'quickFix';
    const effect =
      patch === null
        ? ` · „${treat.injuryName}" schodzi z karty`
        : ` · efekt rany „${treat.injuryName}" milczy do końca dnia`;
    result.outcome = {
      success,
      label: success ? (patch === null ? 'Wyleczona' : 'Załatana') : 'Nie udało się',
      detail:
        `${treat.skillName} ${result.total} vs PT ${treat.dv}` +
        (applied ? effect : '') +
        (quickFix && !success ? ' · można próbować dalej, każda próba to minuta' : ''),
    };
    // Etap 71d1 (G18): „każda próba zajmuje minutę” / „cztery godziny”
    // (s. 223) — propozycja przesunięcia zegara dla MG, nie automat.
    result.clock = {
      minutes: quickFix ? CPRED_QUICK_FIX_MINUTES : CPRED_TREATMENT_MINUTES,
      label: `${CPRED_CARE_MODE_LABELS[treat.mode]}: ${treat.injuryName} → ${treat.targetName}`,
    };
  },
};
