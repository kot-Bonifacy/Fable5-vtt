import type {
  CpredAttackContext,
  CpredAttackPlan,
  CpredGearRow,
  RollBreakdownEntry,
} from '@vtt/shared';
import {
  barrierArmorAlong,
  barrierConcealPenaltyAlong,
  cpredBarrierModifiers,
  cpredDarknessModifiers,
  cpredSmokeIgnoredBy,
  cpredSmokeModifiers,
  cpredThrowsFromStock,
  cpredWorkingCyberware,
  planCpredAttack,
} from '@vtt/shared';
import type { Token } from '../../generated/prisma/client.js';
import { sheetFacedownPenalty, sheetSituationModifiers } from '../../sheets.js';
import { planThrowFromStock } from '../ammo-stock.js';
import { drivesMovingByHand } from '../chase-budget.js';
import { readTokenStatuses } from '../combat-rows.js';
import { RealtimeError } from '../registry.js';
import { smokeModifiersAt } from '../smoke.js';
import { lightLevelForRules } from '../vision.js';
import { isBodyBlocked } from '../walls-io.js';
import { outsideHandsOf, throwProfileOf } from '../weapons/rows.js';
import { attackerSightUser } from './shooter.js';
import type { Shot } from './shot.js';
import { plannerTarget, targetToken } from './target.js';

/**
 * Plan strzału (etap 92j): planer z `shared` dostaje wszystko, co serwer zmierzył
 * na scenie, i odmawia albo oddaje rzut. Niczego tu jeszcze nie zapłacono.
 */

export interface PlannedShot extends CpredAttackPlan {
  /** Ekwipunek po rzucie granatem z zapasu (etap 46c); `null` — nie z zapasu. */
  thrownGear: CpredGearRow[] | null;
}

export async function planShot(shot: Shot): Promise<PlannedShot> {
  const { ask, source, weapon } = shot;
  const { deps, campaignId } = ask;
  const context = await attackContext(shot);
  const planned = planCpredAttack(
    source.data,
    deps.ctx.cpred,
    ask.request,
    // The row, its catalogue entry and the round in the magazine — the three
    // things that decide what leaves the barrel (stage 16g) — plus which rows
    // are grenades, which stand outside the one-weapon limit (29.10.2026).
    { ...weapon, outsideHands: await outsideHandsOf(deps, campaignId, source.data) },
    await plannerTarget(shot),
    context,
  );
  if (!planned.ok) throw new RealtimeError(planned.error);
  // Etap 46c: granat ręczny bez magazynka bierze sztukę z zapasu. Odmowa
  // `NO_AMMO` stoi przed budżetem tury, jak pusty magazynek w planerze.
  const thrownGear =
    !planned.plan.attack.attachmentId && cpredThrowsFromStock(weapon.row, weapon.resolved)
      ? await planThrowFromStock(deps, campaignId, source.stored, weapon.row, weapon.resolved)
      : null;
  return { ...planned.plan, thrownGear };
}

/** Co scena i stan strzelca zmieniają w tym ataku. */
async function attackContext(shot: Shot): Promise<CpredAttackContext> {
  const { ask, target, scene, attacker, source, weapon, origin, aimPoint } = shot;
  const { deps, campaignId, request } = ask;
  // A fence stops an arm and not a round (stage 42a), so a swing asks its own
  // question of whatever stops a body. Asked of every melee weapon; the
  // planner ignores the answer for one that is being thrown.
  const reachBlocked =
    weapon.resolved?.melee === true &&
    (await isBodyBlocked(deps.ctx.prisma, scene.id, origin, aimPoint));
  // What the mesh takes off the round (stage 42b), on the very line the round
  // flies — to the middle of a figure, to the near edge of a car. Measured for
  // every shot with a target and left unread by the planner wherever it means
  // nothing: a swing, a blast, a cone, suppressive fire.
  const walls = shot.fire.loaded?.walls ?? [];
  const barrierSp =
    target.kind !== 'point' && walls.length > 0 ? barrierArmorAlong(walls, origin, aimPoint) : 0;
  return {
    modifiers: await situationRows(shot),
    ...(shot.grappled ? { grappled: true } : {}),
    // Kierowca jadącego auta płaci karę za strzał i rzut (zasada domowa
    // 21.11.2026); broń pokładowa siedzi na aucie, więc jej nie płaci.
    ...(!shot.mounted &&
    (await drivesMovingByHand(
      deps.ctx.prisma,
      attacker,
      cpredWorkingCyberware(source.data).map((piece) => piece.name),
    ))
      ? { drivingMoving: true }
      : {}),
    // NPC i urządzenie na ciemnej scenie patrzą optyką same (etap 86).
    sight: attackerSightUser(scene, attacker, ask.character),
    lineOfFire: shot.lineOfFire,
    ...(reachBlocked ? { reachBlocked: true } : {}),
    ...(barrierSp > 0 ? { barrierSp } : {}),
    // „PT określasz, używając wiersza Granatnika w tabeli PT zasięgów"
    // (s. 177) — the line lives in the catalogue, so the planner is handed
    // it rather than allowed to go looking.
    ...(request.thrown === true ? { throwProfile: await throwProfileOf(deps, campaignId) } : {}),
  };
}

/** Kary z sytuacji — każda jako nazwany wiersz rozbicia, nigdy cicha poprawka sumy. */
async function situationRows(shot: Shot): Promise<RollBreakdownEntry[]> {
  const { ask, scene, attacker, source, origin, aimPoint } = shot;
  const { deps } = ask;
  const target = targetToken(shot.target);
  const walls = shot.fire.loaded?.walls ?? [];
  return [
    ...sheetSituationModifiers({
      grappled: shot.grappled,
      injuries: source.data.criticalInjuries,
    }),
    // „−2 do wszystkich Akcji wymierzonych w tego przeciwnika" (s. 194,
    // stage 23c). Charged here rather than inside `sheetSituationModifiers`
    // because it is the only modifier in this project that depends on
    // *who* is being shot at — a shooter who backed down from this one
    // is steady as a rock aiming at anybody else.
    ...facedownPenaltyRows(attacker, target?.id),
    ...cpredBarrierModifiers(target ? barrierConcealPenaltyAlong(walls, origin, aimPoint) : 0),
    // Standing in smoke is −4 to everything the shooter does (s. 347, stage 16h).
    // Etap 79h1 (G12, zasada domowa): Filtry nosowe i Niezależny zapas
    // powietrza — dym nie daje kary temu, kto nim nie oddycha.
    ...(cpredSmokeIgnoredBy(source.data)
      ? []
      : cpredSmokeModifiers(await smokeModifiersAt(deps, scene, origin))),
    // Cel w ciemności −4, w półmroku −1 (s. 130, 29.11.2026) — światło
    // w punkcie, w który idzie atak; noktowizor zeruje oba w planerze.
    ...cpredDarknessModifiers(await lightLevelForRules(deps.ctx.prisma, scene, aimPoint)),
  ];
}

/**
 * The −2 this shooter owes a Konfrontacja they lost to this particular target
 * (stage 23c), as zero or one breakdown row. Empty for a shot at a cover or at
 * bare ground: fear is of a person, and neither of those is one.
 */
function facedownPenaltyRows(
  attacker: Token,
  targetTokenId: string | undefined,
): RollBreakdownEntry[] {
  const row = sheetFacedownPenalty(
    { statuses: readTokenStatuses(attacker.statuses), statusData: attacker.statusData },
    targetTokenId,
  );
  return row ? [row] : [];
}
