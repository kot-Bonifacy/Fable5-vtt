import type {
  CpredCharacterData,
  CpredCriticalInjuryRow,
  CpredRollContext,
  RollBreakdownEntry,
  RollResult,
} from '@vtt/shared';
import {
  CPRED_PERCEPTION_SKILL_ID,
  cpredCheckOutcome,
  cpredChromeHearingModifiers,
  createDefaultCharacterData,
  parseCharacterData,
  planCpredRoll,
  rollFormula,
  tokenTableName,
} from '@vtt/shared';
import type { Character, Token } from '../../generated/prisma/client.js';
import { sheetSituationModifiers } from '../../sheets.js';
import { grappleStateForToken } from '../combat-rows.js';
import { createMixedRng } from '../dice-rng.js';
import type { RealtimeDeps } from '../registry.js';

/**
 * Co do rzutu dokłada świat (rany, Zwarcie) i Testy, które serwer rzuca sam za
 * figurę — tym samym planem co karta (etap 92i).
 */

/**
 * What the world adds to this character's roll (stage 14d).
 *
 * Read off the token they are playing on the scene this socket is looking at —
 * the same way reloading finds the token whose Action it charges. A character
 * with no token on that scene is in no Hold, which is the right answer: nobody
 * is grappling a sheet.
 */
export async function situationForCharacter(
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
export async function situationForStatist(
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
