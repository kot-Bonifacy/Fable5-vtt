import type {
  CpredAttackMeta,
  CpredAttackOutcome,
  RollAreaMeta,
  RollAttackMeta,
  RollForcedCheck,
  RollResult,
  ScenePoint,
} from '@vtt/shared';
import {
  CPRED_STAT_LABELS,
  CPRED_SUPPRESSIVE_RANGE_M,
  ammoDealsDamage,
  ammoOffersSecondRoll,
  cpredEffectiveStats,
  dvForRange,
  formatMetres,
  resolveCpredAttack,
} from '@vtt/shared';
import { resolveAmmoChecks, type AmmoCheckTarget, type AmmoFailureCard } from '../ammo-effects.js';
import {
  areaTargets,
  describeArea,
  scatterBlast,
  toAreaMeta,
  type AreaShape,
  type BlastTarget,
} from '../areas.js';
import { createMixedRng } from '../dice-rng.js';
import { claimRoundOnce } from '../round-once.js';
import { placeSmoke } from '../smoke.js';
import { sceneGeometry } from './line-of-fire.js';
import type { Shot } from './shot.js';
import { resolveSuppression } from './suppression.js';
import { targetToken } from './target.js';

/**
 * Werdykt na karcie ataku (etap 92j): trafienie, obszar i skutek naboju.
 */

/** „24 m (13–25 m) · PT 15" — the card's explanation line. */
function attackDetail(meta: CpredAttackMeta): string {
  const parts: string[] = [];
  if (!meta.melee) {
    parts.push(
      meta.rangeLabel
        ? `${formatMetres(meta.metres)} (${meta.rangeLabel})`
        : formatMetres(meta.metres),
    );
  } else {
    parts.push(`zwarcie · ${formatMetres(meta.metres)}`);
  }
  if (meta.dv !== null) {
    parts.push(
      meta.dvSource === 'evasion'
        ? `PT ${meta.dv} (Unik celu)`
        : meta.dvSource === 'everyday'
          ? `PT ${meta.dv} (bez karty — PT codzienny)`
          : meta.dvSource === 'spread'
            ? `PT ${meta.dv} (śrut)`
            : `PT ${meta.dv}`,
    );
  }
  // What was in the magazine (stage 16g). Ordinary ammunition says nothing,
  // because „Nie ma cech specjalnych" is not worth a line on every card.
  if (meta.ammo) parts.push(`nabój: ${meta.ammo.name}`);
  if (meta.mode !== 'single') parts.push(meta.modeLabel);
  // Stan magazynka celowo NIE trafia na kartę (decyzja MG z 01.09.2026): licznik
  // naboi stoi w panelu postaci przy broni i odświeża się tym samym strzałem, a
  // druga kopia tej samej liczby na końcu każdej linii ataku była szumem.
  // `meta.ammoAfter` i `meta.ammoMax` zostają w metadanych — czyta je serwer
  // (odmowa strzału pustą bronią) i bot planujący turę.
  return parts.join(' · ');
}

/** The verdict block the chat card renders, including suppressive fire's checks. */
export async function judgeAttack(
  shot: Shot,
  meta: CpredAttackMeta,
  result: RollResult,
  /** Karty skutków amunicji z Testem — wysyła je wołający, po karcie ataku (03.11). */
  ammoCards: AmmoFailureCard[],
): Promise<RollAttackMeta> {
  // Who fired, written onto the card (stage 16b): the planner never learns that
  // statists exist, so the token is stamped on here.
  const system: CpredAttackMeta = { ...meta, attackerTokenId: shot.attacker.id };
  if (meta.dv === null) return judgeSuppression(shot, system, result.total);

  const outcome = resolveCpredAttack(result.total, meta.dv, meta.autofireMax);
  // „+1 do obrażeń … zadanych pierwszym udanym Atakiem w Rundzie" (Wykrycie
  // słabości, s. 146). The planner put the Solo's whole allocation on the card;
  // here it is either earned — and booked, so the second hit of the Round does
  // not earn it again — or taken back off. A miss claims nothing.
  if (system.weakSpot !== undefined) {
    const { prisma } = shot.ask.deps.ctx;
    const earned =
      outcome.hit && (await claimRoundOnce(prisma, shot.scene.id, shot.attacker.id, 'weakSpot'));
    if (!earned) delete system.weakSpot;
  }

  const landing = await landingOf(shot, meta, outcome.hit, result.total);
  const { area } = landing;
  const round = await applyRound(shot, meta.ammo, landing, ammoCards);
  // „Ta amunicja nie zadaje obrażeń": no button, no notation, nothing to apply.
  // Checked here rather than in the planner because the planner still needs a
  // valid damage notation on the weapon — what changes is only what is offered.
  const damages = (outcome.hit || area !== undefined) && ammoDealsDamage(meta.ammo);
  const smart = secondRollOffer(meta, outcome);

  return {
    system: {
      ...system,
      margin: outcome.margin,
      ...(outcome.multiplier ? { multiplier: outcome.multiplier } : {}),
    },
    label: `${meta.weaponName} → ${meta.targetName}`,
    detail: [
      outcomeDetail(meta, outcome),
      ...(area ? [describeArea(area)] : []),
      ...round.notes,
    ].join(' · '),
    hit: outcome.hit,
    ...(meta.targetTokenId ? { targetTokenId: meta.targetTokenId } : {}),
    // Stage 16c: „Zastosuj" has to know it is denting a car rather than a
    // person, because the two take damage down different paths.
    ...(meta.targetCoverId !== undefined ? { targetCoverId: meta.targetCoverId } : {}),
    // Etap 65d1: auto (albo jego szyba) — kadłub ma własną drogę obrażeń.
    ...(meta.targetVehicleId !== undefined ? { targetVehicleId: meta.targetVehicleId } : {}),
    ...(meta.targetWindow ? { targetWindow: meta.targetWindow } : {}),
    ...(area ? { area } : {}),
    ...(round.forcedChecks ? { forcedChecks: round.forcedChecks } : {}),
    ...(smart ? { smart } : {}),
    ...(damages ? damageOffer(meta, outcome) : {}),
  };
}

/** Rzut na obrażenia, który karta daje po trafieniu. */
export function damageOffer(
  meta: CpredAttackMeta,
  outcome: CpredAttackOutcome,
): Pick<RollAttackMeta, 'damageNotation' | 'damageMultiplier'> {
  return {
    damageNotation: meta.damage,
    ...(outcome.multiplier && outcome.multiplier > 1
      ? { damageMultiplier: outcome.multiplier }
      : {}),
  };
}

/** Suppressive fire sets the DV instead of beating one. */
async function judgeSuppression(
  shot: Shot,
  system: CpredAttackMeta,
  total: number,
): Promise<RollAttackMeta> {
  const forcedChecks = await resolveSuppression(shot, total);
  return {
    system: { ...system },
    label: `${system.weaponName} → ogień zaporowy`,
    // Deliberately countless (stage 16h). „w zasięgu 25 m: 4" walked straight
    // past the per-viewer filter on the rows below and told the table exactly
    // how many people are standing in the dark room — the same leak 16d closed
    // for the blast card by making `describeArea` countless.
    detail: `${attackDetail(system)} · PT dla celów ${total} · zasięg ${formatMetres(
      CPRED_SUPPRESSIVE_RANGE_M,
    )}`,
    forcedChecks,
  };
}

function outcomeDetail(meta: CpredAttackMeta, outcome: CpredAttackOutcome): string {
  if (!outcome.hit) return `${attackDetail(meta)} · brakło ${missedBy(outcome)}`;
  return outcome.multiplier
    ? `${attackDetail(meta)} · przerzut o ${outcome.margin} → obrażenia ×${outcome.multiplier}`
    : attackDetail(meta);
}

/** Ile zabrakło do trafienia — przy równym rzucie wygrywa obrońca, więc o jeden więcej. */
function missedBy(outcome: CpredAttackOutcome): number {
  return Math.abs(outcome.margin) + 1;
}

/**
 * „Jeśli chybisz o 4 lub mniej … dostajesz drugi rzut" (s. 347). Offered, not
 * taken: Luck may be spent on it, and spending Luck is never the server's
 * decision. `missedBy` is the number the card already prints.
 */
function secondRollOffer(
  meta: CpredAttackMeta,
  outcome: CpredAttackOutcome,
): RollAttackMeta['smart'] {
  const smart = meta.ammo?.smart;
  const short = missedBy(outcome);
  if (outcome.hit || meta.mode !== 'single' || !smart) return undefined;
  if (!ammoOffersSecondRoll(meta.ammo, short)) return undefined;
  return {
    missedBy: short,
    bonus: smart.bonus,
    ...(smart.requires ? { requires: smart.requires } : {}),
  };
}

/** Gdzie poszedł nabój i kogo sięgnął. */
interface Landing {
  /** The area this attack covers, when it covers one — one bullet, one person has none. */
  area?: RollAreaMeta;
  /** Whoever the round reached, for the check it forces on them (stage 16h). */
  reached: AmmoCheckTarget[];
  /** Where the round went off — where a cloud of smoke would settle. */
  at: ScenePoint | null;
}

/**
 * An explosion is judged where it went off, so the blast needs the aim point and
 * the stat that threw — the one the scatter is measured against when the throw
 * misses. A spread of shot is judged from the muzzle instead, and the target only
 * sets the direction (stage 16g). An ordinary shot at one person reaches exactly
 * that person, and only on a hit.
 */
async function landingOf(
  shot: Shot,
  meta: CpredAttackMeta,
  hit: boolean,
  total: number,
): Promise<Landing> {
  if (meta.blastSideM !== undefined) return blastLanding(shot, meta, meta.blastSideM, hit);
  if (meta.coneRangeM !== undefined) return coneLanding(shot, meta, meta.coneRangeM, hit, total);
  const token = targetToken(shot.target);
  return { reached: hit && token ? [{ token, metres: meta.metres }] : [], at: null };
}

/**
 * A charge that missed still goes off — it just goes off somewhere else
 * (s. 174). That is why the blast is resolved on both branches and why the
 * damage roll is offered even on a miss: „nie trafiłeś" is about the square
 * that was aimed at, not about whether anything exploded. And a gas grenade that
 * lands short still gasses the wrong square.
 */
async function blastLanding(
  shot: Shot,
  meta: CpredAttackMeta,
  sideM: number,
  hit: boolean,
): Promise<Landing> {
  const { ask, scene, aimPoint } = shot;
  const context = await sceneGeometry(ask.deps, scene, shot.fire);
  const stat = cpredEffectiveStats(shot.source.data)[meta.statId];
  const statLabel = CPRED_STAT_LABELS[meta.statId].abbr;
  const scattered = hit ? null : scatterBlast(aimPoint, scene, stat, statLabel, createMixedRng());
  const centre = scattered ? scattered.centre : aimPoint;
  const shape: AreaShape = { kind: 'blast', centre, sideM };
  const targets = await areaTargets(ask.deps, scene, ask.deps.ctx.cpred, shape, context);
  return {
    area: toAreaMeta(scene, shape, targets, scattered?.scatter ?? null),
    reached: checkTargetsIn(targets),
    at: centre,
  };
}

/**
 * A spread of shot is the opposite case and the rule says so plainly: „Jeśli
 * rzut się uda, każdy cel … otrzymuje 3k6" (s. 174). Since 28.11.2026 (house
 * rule) „się uda" is asked once per figure in the cone — the same roll against
 * the DV of that figure's distance — so a shot that falls short of the man at
 * 20 m can still take the one at 5. Nobody hit, and there is nothing to list.
 */
async function coneLanding(
  shot: Shot,
  meta: CpredAttackMeta,
  rangeM: number,
  hit: boolean,
  total: number,
): Promise<Landing> {
  const { ask, scene, origin, aimPoint } = shot;
  const context = await sceneGeometry(ask.deps, scene, shot.fire);
  const shape: AreaShape = { kind: 'cone', origin, towards: aimPoint, rangeM };
  // The shooter is standing at the muzzle and is not shot by their own gun —
  // everybody else in the wedge is, friend or foe.
  const inside = await areaTargets(ask.deps, scene, ask.deps.ctx.cpred, shape, context, {
    excludeTokenId: shot.attacker.id,
  });
  const targets = judgeCone(inside, meta, total);
  if (!hit && targets.every((entry) => entry.view.spared !== undefined)) {
    return { reached: [], at: null };
  }
  return {
    area: toAreaMeta(scene, shape, targets, null),
    reached: checkTargetsIn(targets),
    at: aimPoint,
  };
}

/**
 * Stage 16h: the round that hurts nobody directly — the check it forces on
 * whoever it reached and the smoke it leaves behind, with a line of the card each.
 */
async function applyRound(
  shot: Shot,
  ammo: CpredAttackMeta['ammo'],
  landing: Landing,
  ammoCards: AmmoFailureCard[],
): Promise<{ forcedChecks?: RollForcedCheck[]; notes: string[] }> {
  const { ask, scene } = shot;
  const { deps, campaignId } = ask;
  const registry = deps.ctx.cpred;
  const notes: string[] = [];
  let forcedChecks: RollForcedCheck[] | undefined;
  if (ammo?.check) {
    const { check } = ammo;
    if (landing.reached.length > 0) {
      forcedChecks = await resolveAmmoChecks(
        deps,
        campaignId,
        registry,
        scene,
        ammo,
        landing.reached,
        ammoCards,
        { viaArea: landing.area !== undefined },
      );
    }
    const skill = registry.skills.find((entry) => entry.id === check.skillId);
    notes.push(`test ${skill?.name ?? check.skillLabel ?? check.skillId} PT ${check.dv}`);
  }
  // „Zasnuwa kwadrat 10 m × 10 m gęstym dymem" (s. 347). Laid down where the
  // round went off, which on a miss is the square the scatter chose — smoke does
  // not care whether the throw was good.
  if (ammo?.smoke && landing.at) {
    const { sideM, penalty } = ammo.smoke;
    const cloud = await placeSmoke(deps, campaignId, scene, landing.at, {
      sideM,
      penalty,
      name: 'Dym',
    });
    if (cloud) notes.push(`dym ${cloud.sideM}×${cloud.sideM} m (${cloud.penalty} do testów)`);
  }
  return { ...(forcedChecks ? { forcedChecks } : {}), notes };
}

/**
 * Who the shot in the cone actually hit (house rule 28.11.2026): one attack
 * roll, held against the DV of each target's own distance off `coneDvTable`.
 * A target the roll does not beat is `spared: 'missed'` — out of the damage,
 * out of the ammunition's check and with nothing to dodge. The DV goes on the
 * row so the card can say why.
 */
export function judgeCone(
  targets: BlastTarget[],
  meta: CpredAttackMeta,
  total: number,
): BlastTarget[] {
  return targets.map((entry) => {
    const dv = dvForRange(meta.coneDvTable, entry.view.metres) ?? meta.dv;
    if (dv === null) return entry;
    if (entry.view.spared !== undefined) return { ...entry, view: { ...entry.view, dv } };
    if (resolveCpredAttack(total, dv).hit) return { ...entry, view: { ...entry.view, dv } };
    const { canEvade: _canEvade, ...view } = entry.view;
    return { ...entry, view: { ...view, dv, spared: 'missed' as const } };
  });
}

/**
 * Figures an area actually reached — the ones a wall or a car did not spare.
 *
 * A cover in the list is dropped rather than checked: „Test Odporności na
 * tortury" means nothing to a parked car, and gas does not care about it either.
 */
function checkTargetsIn(targets: readonly BlastTarget[]): AmmoCheckTarget[] {
  return targets
    .filter((entry) => entry.token !== undefined && entry.view.spared === undefined)
    .map((entry) => ({ token: entry.token!, metres: entry.view.metres }));
}
