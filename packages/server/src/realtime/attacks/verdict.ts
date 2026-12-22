import type {
  CpredAttackMeta,
  CpredRegistry,
  RollAreaMeta,
  RollAttackMeta,
  RollResult,
  ScenePoint,
} from '@vtt/shared';
import {
  CPRED_SUPPRESSIVE_RANGE_M,
  ammoDealsDamage,
  ammoOffersSecondRoll,
  dvForRange,
  formatMetres,
  resolveCpredAttack,
} from '@vtt/shared';
import type { Scene, Token } from '../../generated/prisma/client.js';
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
import type { RealtimeDeps } from '../registry.js';
import { claimRoundOnce } from '../round-once.js';
import { placeSmoke } from '../smoke.js';
import { loadVisionContext } from '../vision.js';
import type { FireContext } from './line-of-fire.js';
import { resolveSuppression, suppressionTargets } from './suppression.js';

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

/**
 * The area this attack covers, when it covers one. Absent for every ordinary
 * attack — one bullet, one person.
 *
 * A blast carries where it was aimed and whose steadiness the scatter is
 * measured against (stage 16d); a cone carries where the shooter stands and
 * which way they pointed (stage 16g). Neither carries a target list: who is
 * standing in it is measured when the dice have already fallen.
 */
type AreaRequest =
  | { kind: 'blast'; aim: ScenePoint; sideM: number; stat: number; statLabel: string }
  | { kind: 'cone'; origin: ScenePoint; towards: ScenePoint; rangeM: number };

/** The verdict block the chat card renders, including suppressive fire's checks. */
export async function buildAttackMeta(
  deps: RealtimeDeps,
  campaignId: string,
  registry: CpredRegistry,
  result: RollResult,
  meta: CpredAttackMeta,
  scene: Scene,
  attacker: Token,
  fire: FireContext,
  /** The figure being shot at, when the target is one (stage 16h needs the row). */
  target: Token | null,
  /** Karty skutków amunicji z Testem — wysyła je wołający, po karcie ataku (03.11). */
  ammoCards: AmmoFailureCard[],
  blast?: AreaRequest,
): Promise<RollAttackMeta> {
  const label = `${meta.weaponName} → ${meta.targetName}`;
  // Who fired, written onto the card (stage 16b). The planner never learns that
  // statists exist, so the token is stamped on here — and from here, because
  // both arms below return the same `system` and a shooter must not be on only
  // one of them.
  const system: CpredAttackMeta = { ...meta, attackerTokenId: attacker.id };

  if (meta.dv === null) {
    // Suppressive fire sets the DV instead of beating one.
    const targets = await suppressionTargets(deps, scene, attacker, fire);
    const checks = await resolveSuppression(deps, campaignId, registry, targets, result.total);
    return {
      system: { ...system },
      label: `${meta.weaponName} → ogień zaporowy`,
      // Deliberately countless (stage 16h). „w zasięgu 25 m: 4" walked straight
      // past the per-viewer filter on the rows below and told the table exactly
      // how many people are standing in the dark room — the same leak 16d closed
      // for the blast card by making `describeArea` countless.
      detail: `${attackDetail(meta)} · PT dla celów ${result.total} · zasięg ${formatMetres(
        CPRED_SUPPRESSIVE_RANGE_M,
      )}`,
      forcedChecks: checks,
    };
  }

  const outcome = resolveCpredAttack(result.total, meta.dv, meta.autofireMax);
  // „+1 do obrażeń … zadanych pierwszym udanym Atakiem w Rundzie" (Wykrycie
  // słabości, s. 146). The planner put the Solo's whole allocation on the card;
  // here it is either earned — and booked, so the second hit of the Round does
  // not earn it again — or taken back off. A miss claims nothing.
  if (system.weakSpot !== undefined) {
    const earned =
      outcome.hit && (await claimRoundOnce(deps.ctx.prisma, scene.id, attacker.id, 'weakSpot'));
    if (!earned) delete system.weakSpot;
  }
  let detail = outcome.hit
    ? `${attackDetail(meta)}${
        outcome.multiplier
          ? ` · przerzut o ${outcome.margin} → obrażenia ×${outcome.multiplier}`
          : ''
      }`
    : `${attackDetail(meta)} · brakło ${Math.abs(outcome.margin) + 1}`;

  // A charge that missed still goes off — it just goes off somewhere else
  // (s. 174). That is why the blast is resolved on both branches and why the
  // damage roll is offered even on a miss: „nie trafiłeś" is about the square
  // that was aimed at, not about whether anything exploded.
  //
  // A spread of shot is the opposite case and the rule says so plainly: „Jeśli
  // rzut się uda, każdy cel … otrzymuje 3k6" (s. 174). Since 28.11.2026 (house
  // rule) „się uda" is asked once per figure in the cone — the same roll against
  // the DV of that figure's distance — so a shot that falls short of the man at
  // 20 m can still take the one at 5. Nobody hit, and there is nothing to list.
  let area: RollAreaMeta | undefined;
  /** Whoever the round reached, for the check it forces on them (stage 16h). */
  let reached: AmmoCheckTarget[] = [];
  /** Where the round went off — where a cloud of smoke would settle. */
  let landedAt: ScenePoint | null = null;
  if (blast?.kind === 'blast') {
    const context = fire.loaded ?? (await loadVisionContext(deps.ctx.prisma, scene));
    fire.loaded = context;
    const scattered = outcome.hit
      ? null
      : scatterBlast(blast.aim, scene, blast.stat, blast.statLabel, createMixedRng());
    const centre = scattered ? scattered.centre : blast.aim;
    const shape: AreaShape = { kind: 'blast', centre, sideM: blast.sideM };
    const targets = await areaTargets(deps, scene, registry, shape, context);
    area = toAreaMeta(scene, shape, targets, scattered?.scatter ?? null);
    detail = `${detail} · ${describeArea(area)}`;
    landedAt = centre;
    reached = checkTargetsIn(targets);
  } else if (blast?.kind === 'cone') {
    const context = fire.loaded ?? (await loadVisionContext(deps.ctx.prisma, scene));
    fire.loaded = context;
    const shape: AreaShape = {
      kind: 'cone',
      origin: blast.origin,
      towards: blast.towards,
      rangeM: blast.rangeM,
    };
    // The shooter is standing at the muzzle and is not shot by their own gun —
    // everybody else in the wedge is, friend or foe.
    const targets = judgeCone(
      await areaTargets(deps, scene, registry, shape, context, {
        excludeTokenId: attacker.id,
      }),
      meta,
      result.total,
    );
    if (outcome.hit || targets.some((entry) => entry.view.spared === undefined)) {
      area = toAreaMeta(scene, shape, targets, null);
      detail = `${detail} · ${describeArea(area)}`;
      landedAt = blast.towards;
      reached = checkTargetsIn(targets);
    }
  }

  /* --- Stage 16h: the round that hurts nobody directly --------------- */

  const ammo = meta.ammo;
  // An ordinary shot at one person reaches exactly that person, and only on a
  // hit. An area reached whoever the geometry said it did, hit or miss — a gas
  // grenade that lands short still gasses the wrong square.
  if (!area && outcome.hit && target && ammo?.check) {
    reached = [{ token: target, metres: meta.metres }];
  }
  const forcedChecks =
    ammo?.check && reached.length > 0
      ? await resolveAmmoChecks(deps, campaignId, registry, scene, ammo, reached, ammoCards, {
          viaArea: area !== undefined,
        })
      : undefined;
  if (ammo?.check) {
    const skill = registry.skills.find((entry) => entry.id === ammo.check!.skillId);
    const checkLabel = skill?.name ?? ammo.check.skillLabel ?? ammo.check.skillId;
    detail = `${detail} · test ${checkLabel} PT ${ammo.check.dv}`;
  }

  // „Zasnuwa kwadrat 10 m × 10 m gęstym dymem" (s. 347). Laid down where the
  // round went off, which on a miss is the square the scatter chose — smoke does
  // not care whether the throw was good.
  if (ammo?.smoke && landedAt) {
    const cloud = await placeSmoke(deps, campaignId, scene, landedAt, {
      sideM: ammo.smoke.sideM,
      penalty: ammo.smoke.penalty,
      name: 'Dym',
    });
    if (cloud) {
      detail = `${detail} · dym ${cloud.sideM}×${cloud.sideM} m (${cloud.penalty} do testów)`;
    }
  }

  // „Ta amunicja nie zadaje obrażeń": no button, no notation, nothing to apply.
  // Checked here rather than in the planner because the planner still needs a
  // valid damage notation on the weapon — what changes is only what is offered.
  const damages = (outcome.hit || area !== undefined) && ammoDealsDamage(ammo);

  // „Jeśli chybisz o 4 lub mniej … dostajesz drugi rzut" (s. 347). Offered, not
  // taken: Luck may be spent on it, and spending Luck is never the server's
  // decision. `missedBy` is the number the card already prints.
  const missedBy = Math.abs(outcome.margin) + 1;
  const smart =
    !outcome.hit && meta.mode === 'single' && ammoOffersSecondRoll(ammo, missedBy)
      ? {
          missedBy,
          bonus: ammo!.smart!.bonus,
          ...(ammo!.smart!.requires ? { requires: ammo!.smart!.requires } : {}),
        }
      : undefined;

  return {
    system: {
      ...system,
      margin: outcome.margin,
      ...(outcome.multiplier ? { multiplier: outcome.multiplier } : {}),
    },
    label,
    detail,
    hit: outcome.hit,
    ...(meta.targetTokenId ? { targetTokenId: meta.targetTokenId } : {}),
    // Stage 16c: „Zastosuj" has to know it is denting a car rather than a
    // person, because the two take damage down different paths.
    ...(meta.targetCoverId !== undefined ? { targetCoverId: meta.targetCoverId } : {}),
    // Etap 65d1: auto (albo jego szyba) — kadłub ma własną drogę obrażeń.
    ...(meta.targetVehicleId !== undefined ? { targetVehicleId: meta.targetVehicleId } : {}),
    ...(meta.targetWindow ? { targetWindow: meta.targetWindow } : {}),
    ...(area ? { area } : {}),
    ...(forcedChecks ? { forcedChecks } : {}),
    ...(smart ? { smart } : {}),
    ...(damages
      ? {
          damageNotation: meta.damage,
          ...(outcome.multiplier && outcome.multiplier > 1
            ? { damageMultiplier: outcome.multiplier }
            : {}),
        }
      : {}),
  };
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
