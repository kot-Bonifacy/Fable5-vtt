import { CPRED_BLAST_SIDE_M } from '../areas.js';
import { rangeBandLabel, type RangeDvTable } from '../compendium.js';
import { cpredSheetCombatAwareness } from '../roleability.js';
import type { CpredStatId } from '../stats.js';
import type { AttackAim } from './aim.js';
import { rangeBandFor, type DvResult } from './dv.js';
import { CPRED_ATTACK_MODE_LABELS } from './modes.js';
import type { AskedAttack } from './request.js';
import type { CpredAttackContext, CpredAttackMeta, CpredPlannedTarget } from './types.js';
import type { FiredWeapon } from './weapon.js';

/** Wszystko, z czego powstaje karta ataku na czacie. */
export interface AttackCardParts {
  asked: AskedAttack;
  fired: FiredWeapon;
  aim: AttackAim;
  target: CpredPlannedTarget;
  context: CpredAttackContext;
  awareness: ReturnType<typeof cpredSheetCombatAwareness>;
  statId: CpredStatId;
  damage: string;
  ammoCost: number;
  dv: DvResult;
  spreadDvTable: RangeDvTable | undefined;
}

/** Karta ataku: wszystko, czego potrzebują „Obrażenia”, „Zastosuj” i sam wiersz czatu. */
export function attackCard(parts: AttackCardParts): CpredAttackMeta {
  const { fired, target, awareness, statId, damage, ammoCost, dv, spreadDvTable } = parts;
  const { mode } = parts.asked;
  const { aimedAt, weakSpot, wheel, aimed, location } = parts.aim;
  const { row, resolved, firedWith, melee, thrown, explosive, ammo, spread } = fired;
  const { halvesArmor, ignoresArmor } = fired;
  const band = melee || mode === 'suppressive' ? null : rangeBandFor(target.metres);
  const barrierSp = barrierSpOnCard(parts);
  return {
    mode,
    modeLabel: CPRED_ATTACK_MODE_LABELS[mode],
    weaponRowId: row.id,
    weaponName: row.name,
    melee,
    damage,
    location,
    aimed,
    ...(aimedAt ? { aimedAt } : {}),
    targetName: target.name,
    ...(target.tokenId ? { targetTokenId: target.tokenId } : {}),
    ...(target.coverId !== undefined ? { targetCoverId: target.coverId } : {}),
    ...(target.vehicleId !== undefined ? { targetVehicleId: target.vehicleId } : {}),
    ...(target.vehicleId !== undefined && target.window ? { targetWindow: target.window } : {}),
    ...(weakSpot ? { vehicleWeakSpot: true as const } : {}),
    ...(wheel ? { vehicleWheel: true as const } : {}),
    metres: target.metres,
    rangeLabel: band ? rangeBandLabel(band) : null,
    dv: dv.dv,
    dvSource: dv.source,
    ...(mode === 'autofire' && resolved?.autofire ? { autofireMax: resolved.autofire.max } : {}),
    ...(thrown ? { thrown: true as const } : {}),
    ...(halvesArmor ? { halvesArmor: true as const } : {}),
    ...(ignoresArmor ? { ignoresArmor: true as const } : {}),
    ...(barrierSp > 0 ? { barrierSp } : {}),
    ...(awareness.ignoresFumble ? { ignoresFumble: true as const } : {}),
    ...(awareness.weakSpot > 0 ? { weakSpot: awareness.weakSpot } : {}),
    ...(explosive ? { blastSideM: CPRED_BLAST_SIDE_M } : {}),
    ...(ammo ? { ammo } : {}),
    ...(spread ? { coneRangeM: spread.coneRangeM } : {}),
    ...(spreadDvTable ? { coneDvTable: spreadDvTable } : {}),
    statId,
    ...(firedWith ? { attachmentId: firedWith.id, attachmentName: firedWith.name } : {}),
    ammoCost,
    ammoBefore: row.ammoCurrent,
    ammoAfter: row.ammoCurrent - ammoCost,
    ...(row.ammoMax > 0 ? { ammoMax: row.ammoMax } : {}),
  };
}

function barrierSpOnCard({ asked, fired, target, context }: AttackCardParts): number {
  // A fence's toll belongs to a shot with one line (stage 42b). A swing never gets
  // through the mesh, suppressive fire deals no damage, and a blast or a cone
  // measures a line per figure it reaches.
  const oneLine =
    !fired.melee &&
    !fired.explosive &&
    !fired.spread &&
    asked.mode !== 'suppressive' &&
    (target.tokenId !== undefined ||
      target.coverId !== undefined ||
      target.vehicleId !== undefined);
  return oneLine ? Math.max(0, Math.round(context.barrierSp ?? 0)) : 0;
}

/** Tytuł karty: „broń → cel” albo „broń → ogień ciągły”. */
export function attackTitle(
  { mode }: AskedAttack,
  { hostRow, row, firedWith }: FiredWeapon,
  target: CpredPlannedTarget,
): string {
  // „Militech »Ronin« · granatnik podwieszany → Bandyta": the host still names
  // the object being held, because that is the row on the sheet and the thing
  // somebody has to reload.
  const weaponLabel = firedWith ? `${hostRow.name} · ${firedWith.name}` : row.name;
  return mode === 'single'
    ? `${weaponLabel} → ${target.name}`
    : `${weaponLabel} → ${CPRED_ATTACK_MODE_LABELS[mode].toLowerCase()}`;
}
