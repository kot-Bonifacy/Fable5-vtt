import type { RollForcedCheck } from '@vtt/shared';
import {
  CPRED_SUPPRESSIVE_RANGE_M,
  concentrationBase,
  formatMetres,
  metresBetweenTokens,
  metresForRules,
  parseCharacterData,
  tokenTableName,
} from '@vtt/shared';
import type { Scene, Token } from '../../generated/prisma/client.js';
import { SHEET_SUPPRESSED_STATUS_ID } from '../../sheets.js';
import { containerTokenIds, toTokenView } from '../token-rows.js';
import { createMixedRng } from '../dice-rng.js';
import type { RealtimeDeps } from '../registry.js';
import { toSceneView } from '../scene-rows.js';
import { pinToken } from '../turn-effects.js';
import { clearShotBetween, type FireContext } from './line-of-fire.js';
import type { Shot } from './shot.js';

/**
 * Ogień zaporowy (etap 92j): kogo sięga i kto się przed nim chowa.
 */

/**
 * Everyone the suppressing volley can reach: tokens within 25 m that the
 * shooter has a line to.
 *
 * The line of fire is stage 16b closing a hole the rule always had. RAW is
 * explicit — „wszystkie … osoby w zasięgu 25 m, **które widzisz**" (s. 174) —
 * and until now the radius was the whole of it, so a burst down a corridor
 * pinned everyone in the neighbouring flat.
 */
async function suppressionTargets(
  deps: RealtimeDeps,
  scene: Scene,
  attacker: Token,
  fire: FireContext,
): Promise<{ token: Token; metres: number }[]> {
  const tokens = await deps.ctx.prisma.token.findMany({ where: { sceneId: scene.id } });
  const containers = await containerTokenIds(deps.ctx.prisma, tokens);
  const view = toSceneView(scene);
  const found: { token: Token; metres: number }[] = [];
  for (const token of tokens) {
    if (token.id === attacker.id || containers.has(token.id)) continue;
    const metres = metresForRules(
      metresBetweenTokens(toTokenView(attacker, true), toTokenView(token, true), view),
    );
    if (metres > CPRED_SUPPRESSIVE_RANGE_M) continue;
    if (!(await clearShotBetween(deps, scene, attacker, token, fire))) continue;
    found.push({ token, metres });
  }
  return found.sort((a, b) => a.metres - b.metres);
}

/**
 * Rolls each target's forced WILL + Concentration check against the volley.
 *
 * The rules make this check mandatory, so the server rolls it rather than
 * waiting for every target to pick up a cup — the criterion of the stage is
 * that suppressive fire *forces* the checks and logs them. Targets with no
 * sheet use their bare WILL of 5, the statist default.
 */
export async function resolveSuppression(shot: Shot, dv: number): Promise<RollForcedCheck[]> {
  const { deps, campaignId } = shot.ask;
  const registry = deps.ctx.cpred;
  const targets = await suppressionTargets(deps, shot.scene, shot.attacker, shot.fire);
  const rng = createMixedRng();
  const checks: RollForcedCheck[] = [];
  for (const { token, metres } of targets) {
    let modifier = 5;
    if (token.characterId) {
      const character = await deps.ctx.prisma.character.findUnique({
        where: { id: token.characterId },
      });
      if (character)
        modifier = concentrationBase(parseCharacterData(character.data, registry), registry);
    }
    const die = rng(10);
    const total = die + modifier;
    // Ties go to the defender here too: the target has to *fail* to be pinned.
    const resisted = total > dv;
    checks.push({
      name: tokenTableName(token, token.name),
      detail: `${formatMetres(metres)} · SW+Koncentracja ${die}+${modifier} = ${total} vs ${dv}${
        resisted ? '' : ' — do osłony'
      }`,
      success: resisted,
      // Stage 16h closes the leak this list has had since 16: the card goes to
      // the whole table, and it names every figure within 25 m — hidden ones and
      // ones standing in unrevealed fog included.
      ownerId: await controllerOfToken(deps, token),
    });
    // Stage 14e closes the loop the card opened: whoever failed the check is
    // marked „Przygwożdżony" until the end of their own next turn. Soft by
    // design — the map has no cover model, so the status nags rather than
    // refuses, which is exactly what the POMYSLY entry from 28.07 asked for.
    if (!resisted) await pinToken(deps, campaignId, token.id, SHEET_SUPPRESSED_STATUS_ID);
  }
  return checks;
}

/** Who may read a card row naming this figure — its owner, or its sheet's. */
async function controllerOfToken(deps: RealtimeDeps, token: Token): Promise<string | null> {
  if (token.ownerId) return token.ownerId;
  if (!token.characterId) return null;
  const character = await deps.ctx.prisma.character.findUnique({
    where: { id: token.characterId },
    select: { ownerId: true },
  });
  return character?.ownerId ?? null;
}
