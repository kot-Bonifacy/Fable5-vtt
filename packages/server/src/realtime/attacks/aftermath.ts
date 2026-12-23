import type { CpredAttackMeta, RollAttackMeta } from '@vtt/shared';
import { cpredShotHeatsShooter } from '@vtt/shared';
import { animalFightVoice, animalHearsNoise } from '../animal-hooks.js';
import { bringAttackIntoFight } from '../attack-encounter.js';
import type { AutoEvasionHand } from '../auto-evasion.js';
import { alertCruisingVehicles } from '../chase-autopilot.js';
import { emitMapFx } from '../fx.js';
import { heatAfterShot } from '../heat.js';
import { attackFromSneak, endSneak } from '../sneak.js';
import { turnTokenToward } from '../tokens/facing.js';
import { settleAutoDamage } from './auto-damage.js';
import { runAutoEvasions } from './evasion.js';
import { attackMapFx } from './map-fx.js';
import type { Shot } from './shot.js';
import { targetToken } from './target.js';

/**
 * Co dzieje się po karcie ataku (etap 92j).
 *
 * Wszystko stąd idzie **po** karcie z jednego powodu: atak, którego nie było, nie
 * może zostawić śladu na mapie, a kości jeszcze się toczą i nic nie ma zdradzić
 * wyniku przed nimi. Kolejność wywołań jest kolejnością, w jakiej widzi je stół.
 */
export async function showAttack(
  shot: Shot,
  meta: CpredAttackMeta,
  attack: RollAttackMeta,
  messageId: number,
  answers: { autoDamage: boolean; autoEvasions: readonly AutoEvasionHand[] },
): Promise<void> {
  const { ask, scene, attacker, source, weapon, origin, aimPoint } = shot;
  const { deps, campaignId } = ask;
  const struck = struckTokenIds(shot, attack);
  // Lufa grzeje (etap 75c): strzelec świeci w termowizji do końca następnej rundy.
  const gunshot = cpredShotHeatsShooter(weapon.secondary ?? weapon.resolved);

  // The shooter turns to look at what they shot at (stage 27j).
  await turnTokenToward(deps, campaignId, scene, attacker, aimPoint);
  if (gunshot) await heatAfterShot(deps, campaignId, scene, attacker);
  // The map holds the bang until the card is revealed (stage 27i): every client
  // already has the message the batch is waiting for.
  const effects = attackMapFx(meta, attack, weapon.resolved, origin, aimPoint);
  await emitMapFx(deps, campaignId, scene, effects, messageId);
  // Huk słyszą psy „Samodzielnie” w pobliżu (etap 88a): palna albo wybuch.
  if (gunshot || attack.area) {
    await animalHearsNoise(deps, campaignId, scene, {
      attacker,
      origin,
      aim: aimPoint,
      blast: attack.area !== undefined,
      targetTokenIds: struck,
    });
  }
  // Pies prowadzony ręką warczy przy ugryzieniu sam (13.12); ten, który
  // gra turę modelem, odezwał się już przed ruchem.
  if (ask.character && !answers.autoDamage) {
    await animalFightVoice(deps, attacker, source.character, 'bite');
  }
  // Atak zdradza skradającego się (decyzja MG 5) — jak huk.
  if (attackFromSneak(attacker)) await endSneak(deps, campaignId, scene, attacker, 'attack');
  // Auto, które „Jechało spokojnie”, po ataku ucieka (MG 21.11).
  if (scene.kind === 'chase') {
    await alertCruisingVehicles(deps, campaignId, scene.id, {
      vehicleIds: shot.target.kind === 'vehicle' ? [shot.target.vehicle.placed.id] : [],
      tokenIds: struck,
      attackerVehicleId: attacker.sceneVehicleId,
    });
  }
  // Unik obrońcy po huku — kości lecą, gdy kości ataku już leżą (etap 63b).
  await runAutoEvasions(deps, campaignId, messageId, answers.autoEvasions);
  await settleAutoDamage(deps, campaignId, messageId);
  // Atak poza walką zakłada starcie (etap 82) — Test Przeżywalności
  // przychodzi w Turze, a bez starcia Tur nie ma.
  await bringAttackIntoFight(deps, {
    campaignId,
    scene,
    attackerTokenId: ask.device || ask.operated ? null : attacker.id,
    targetTokenIds: struck,
  });
}

/** Figury, w które poszedł atak: cel i każdy, kto stał w obszarze. */
function struckTokenIds(shot: Shot, attack: RollAttackMeta): string[] {
  const target = targetToken(shot.target);
  const inside = attack.area?.targets ?? [];
  return [
    ...(target ? [target.id] : []),
    ...inside.flatMap((row) => (row.tokenId ? [row.tokenId] : [])),
  ];
}
