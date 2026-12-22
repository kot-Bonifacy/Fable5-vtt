import type { RollResult } from '@vtt/shared';
import {
  CPRED_CHARISMA_AUDIENCE_LABELS,
  CPRED_CHARISMA_REFUSAL_DAYS,
  CPRED_RUMOUR_ROLLS_PER_WEEK,
  CPRED_RUMOUR_TIERS,
  cpredAudienceBelieves,
  cpredRumourHeard,
} from '@vtt/shared';
import {
  countRumourRoll,
  requireCharismaStart,
  settleCharisma,
  settlePublication,
} from '../role-records.js';
import { rollingCharacter, type ActiveRoll, type RollKind } from './kind.js';

/**
 * Stage 30d. Three verdicts a Role owns, and each is read a different way:
 * a Test against a printed PT, a die under a chance out of ten, and one roll
 * measured against four thresholds at once.
 */

/** Charyzma Rockera: nowi fani albo przysługa. */
export const charismaRoll: RollKind = {
  // Etap 71f (G27, P2): nowi fani nie w walce, grupa nie pamięta odmowy.
  start: ({ deps, campaignId, user, plan, data }) =>
    requireCharismaStart(deps, campaignId, user, plan, data),
  settle: settleCharismaRoll,
};

async function settleCharismaRoll(roll: ActiveRoll, result: RollResult): Promise<void> {
  const { charisma } = roll.plan;
  if (!charisma) return;
  // „Jeśli wynik Testu jest wyższy od PT, udało ci się" (s. 131) — the same
  // strict comparison Stabilizing and Treating use. Written `>=` in 30d on the
  // ruling of 28.08, corrected 30.08 with the rest of them.
  const success = result.total > charisma.dv;
  const fans = charisma.purpose === 'fans';
  const audience = charisma.fanGroupName ?? CPRED_CHARISMA_AUDIENCE_LABELS[charisma.audience];
  // Dopisek „O co prosisz” (zaległość 71h): stół ma z karty wiedzieć, na co
  // fani się zgodzili. Przy nowych fanach niesie go już nazwa grupy.
  const asked = !fans && charisma.note ? ` · prośba: „${charisma.note}”` : '';
  // Etap 71f (G27): udani nowi fani trafiają na kartę, odmowa zamyka grupę
  // na tydzień kalendarza świata.
  const recorded = await settleCharisma(
    roll.deps,
    roll.campaignId,
    rollingCharacter(roll).id,
    roll.plan,
    success,
  );
  if (success) {
    const effect = charisma.effect ? ` — ${charisma.effect}` : '';
    result.outcome = {
      success,
      label: fans ? 'Masz nowych fanów' : 'Fani to zrobią',
      detail: `${result.total} > PT ${charisma.dv} · ${audience}${asked}${effect}${recorded}`,
    };
    return;
  }
  const refused = fans
    ? ''
    : ` — o tę samą przysługę nie poprosisz ich przez ${CPRED_CHARISMA_REFUSAL_DAYS} dni${recorded}`;
  result.outcome = {
    success,
    label: fans ? 'Nie zrobili na nich wrażenia' : 'Odmowa',
    detail: `${result.total} ≤ PT ${charisma.dv} · ${audience}${asked}${refused}`,
  };
}

/** Rzetelność Media: czy publiczność uwierzy w publikację. */
export const reliabilityRoll: RollKind = {
  async settle(roll, result) {
    const { reliability } = roll.plan;
    if (!reliability) return;
    const believed = cpredAudienceBelieves(result.total, reliability.chance);
    const bonus = reliability.chance - reliability.base;
    result.outcome = {
      success: believed,
      label: believed ? 'Uwierzyli' : 'Nie kupili tego',
      detail:
        `${result.total} na 1k10 · szansa ${reliability.chance} na 10` +
        (bonus > 0 ? ` (${reliability.base} + ${bonus} za dowody)` : '') +
        (reliability.again ? ' · temat wraca z nowymi informacjami' : ''),
    };
    // Etap 71f (G30): rejestr publikacji na karcie Media.
    const { id } = rollingCharacter(roll);
    await settlePublication(roll.deps, roll.campaignId, id, roll.plan, believed);
  },
};

/** Pogłoski Media: jeden rzut przeciw czterem progom. */
export const rumourRoll: RollKind = {
  async settle(roll, result) {
    if (!roll.plan.rumour) return;
    const heard = cpredRumourHeard(result.total);
    // Etap 71f (G28): licznik rzutów w tygodniu kalendarza świata.
    const rolls = await countRumourRoll(roll.deps, roll.campaignId, rollingCharacter(roll).id);
    const counted =
      rolls > 0 ? ` · rzut ${rolls} z ${CPRED_RUMOUR_ROLLS_PER_WEEK} w tym tygodniu` : '';
    result.outcome = {
      success: heard !== null,
      label: heard ? heard.name : 'Cisza na Ulicy',
      detail: heard
        ? `${result.total} > ${heard.passive} · ${heard.description}${counted}`
        : `${result.total} — nie przebija ${CPRED_RUMOUR_TIERS[0]!.passive}, nic nie doszło${counted}`,
    };
  },
};
