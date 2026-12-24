import type { CpredRollRequest } from '@vtt/shared';
import {
  CPRED_ACTION_FIELD_REPAIR,
  cpredFieldRepairMinutes,
  cpredRepairDv,
  cpredStatEffectDeadlines,
  mergeCharacterData,
  parseCharacterData,
} from '@vtt/shared';
import { characterFigure } from '../character-figure.js';
import { emitCharacterUpsert, toCharacterView } from '../character-io.js';
import { campaignEntry } from '../compendium.js';
import type { RealtimeDeps } from '../registry.js';
import { RealtimeError } from '../registry.js';
import { effectClockForCharacter } from '../stat-effects.js';
import { emitTokensOfCharacter } from '../tokens/emit.js';
import { requireTurnSpend } from '../turn-spend.js';
import { rollingCharacter, type RollAsk, type RollKind } from './kind.js';

/** Prowizorka Technika (s. 147): łata na pancerzu (etap 92i). */

/**
 * PT Prowizorki (etap 71c0): „tyle, co PT typowej naprawy takiej rzeczy”
 * (s. 147), a to stoi przy paśmie ceny (s. 140). Pasmo czyta się z wpisu
 * Kompendium, z którego wiersz pochodzi — klient go nie podaje, jak PT
 * Ustabilizowania. Wiersz wpisany ręką dostaje Codzienny szczebel.
 */
async function resolveFieldRepairRequest({
  deps,
  campaignId,
  request,
  characterId,
}: RollAsk): Promise<CpredRollRequest> {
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

export const fieldRepairRoll: RollKind = {
  resolve: resolveFieldRepairRequest,

  // Prowizorka to Akcja (s. 147) — przed kośćmi, jak Ustabilizowanie. Figurę
  // w walce szuka serwer (#84), a PT musiał wpisać `resolveFieldRepairRequest`.
  async start(roll) {
    const { deps, campaignId, sceneId, user, plan } = roll;
    const { id } = rollingCharacter(roll);
    if (!plan.fieldRepair || plan.fieldRepair.dv === null) throw new RealtimeError('BAD_REQUEST');
    const figure = await characterFigure(deps, campaignId, id, undefined, sceneId);
    if (!figure) return;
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
  },

  // Ta sama ostra nierówność co Ustabilizowanie.
  async settle(roll, result) {
    const { deps, campaignId, plan } = roll;
    if (!plan.fieldRepair || plan.fieldRepair.dv === null) return;
    const { dv, armorName, armorRowId, repairLevel } = plan.fieldRepair;
    const { id } = rollingCharacter(roll);
    const success = result.total > dv;
    const applied = success
      ? await applyFieldRepair(deps, campaignId, id, armorRowId, repairLevel)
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
  },
};
