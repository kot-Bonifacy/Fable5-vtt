/**
 * CP RED attacks (stage 16) — pure logic, no IO.
 *
 * The rulebook resolves an attack as one roll against a Difficulty Value:
 *
 *  - ranged: REF + weapon skill + 1d10 against a DV read off the range table
 *    for that weapon type and the measured distance (s. 173);
 *  - autofire: REF + „Ogień ciągły" + 1d10 against the *autofire* table, and
 *    the damage is 2d6 multiplied by how far the roll beat the DV, capped per
 *    weapon type (s. 173–174);
 *  - suppressive fire: the attacker's REF + „Ogień ciągły" + 1d10 becomes the
 *    DV every target has to beat with WILL + „Koncentracja" + 1d10 (s. 174);
 *  - melee: DEX + melee skill + 1d10 against the defender's DEX + „Unik" +
 *    1d10 (s. 176).
 *
 * Ties always go to the defender, so a hit needs a total strictly above the DV
 * („W przypadku remisu Broniący zawsze wygrywa", s. 169).
 *
 * Melee — and a ranged attack the defender chooses to dodge — is an opposed
 * roll in the rules, which would mean waiting for a second player before the
 * attack can resolve. Instead the plan carries a *stand-in* DV built from the
 * defender's sheet (DEX + Evasion + `CPRED_PASSIVE_DIE`), and the defender may
 * replace it with a real roll from the chat card afterwards. The maths of the
 * stand-in matches the opposed roll closely: swapping a d10 for its average
 * shifts the odds by a couple of percent, not by a category.
 */

import { parseRollNotation, type RollFormula, type RollTerm } from '../../../dice.js';
import { cpredWorkingCyberware } from '../chromeemp.js';
import { hasCyberarm } from '../cyberware.js';
import { cpredSheetCombatAwareness } from '../roleability.js';
import { cpredSheetWoundCondition } from '../rolls.js';
import type { CpredCharacterData } from '../sheet/data.js';
import type { CpredRegistry } from '../sheet/registry.js';
import { cpredEffectiveStats } from '../stateffects.js';
import { settleAim } from './aim.js';
import { attackCard, attackTitle } from './card.js';
import { attackDv, cpredSpreadDvTable } from './dv.js';
import { CPRED_AUTOFIRE_DAMAGE } from './modes.js';
import { attackBreakdown } from './modifiers.js';
import {
  fireModeProblem,
  heldWeaponProblem,
  lineProblem,
  loadedAmmoProblem,
  rangeProblem,
} from './refusals.js';
import { readAttackRequest, type AskedAttack } from './request.js';
import type {
  CpredAttackContext,
  CpredAttackPlan,
  CpredAttackProblem,
  CpredAttackRequest,
  CpredAttackWeapon,
  CpredPlannedTarget,
} from './types.js';
import {
  attackAmmoCost,
  attackDamageNotation,
  attackSkillId,
  pickFiredWeapon,
  type FiredWeapon,
} from './weapon.js';

/** Notacja obrażeń tego trafienia: seria, śrut albo sama broń. */
function hitDamage(
  data: CpredCharacterData,
  { mode }: AskedAttack,
  { row, spread, weaponTypeId }: FiredWeapon,
): string {
  if (mode === 'autofire') return CPRED_AUTOFIRE_DAMAGE;
  // „każdy … otrzymuje 3k6 obrażeń" — a shell's damage is the shell's, not the
  // gun's, and it does not care what the sheet's row says the shotgun does.
  if (spread) return spread.damage;
  return attackDamageNotation(
    row,
    // Etap 39: BC **jak teraz** — obrażenia wręcz idą z tabeli BC
    // (s. 176), więc obniżona Budowa Ciała bije słabiej.
    cpredEffectiveStats(data),
    weaponTypeId,
    // Etap 79g2: cyberręka wyłączona EMP nie podnosi szczebla pięści.
    hasCyberarm(cpredWorkingCyberware(data)),
  );
}

function rollsDice(notation: string): boolean {
  const parsed = parseRollNotation(notation);
  return parsed.ok && parsed.formula.terms.some((term) => term.kind === 'dice');
}

function attackFormula(modifierTotal: number): RollFormula {
  const terms: RollTerm[] = [{ kind: 'dice', sign: 1, count: 1, sides: 10 }];
  if (modifierTotal !== 0) {
    terms.push({
      kind: 'modifier',
      sign: modifierTotal < 0 ? -1 : 1,
      value: Math.abs(modifierTotal),
    });
  }
  return { terms };
}

type PlannedAttack = { ok: true; plan: CpredAttackPlan } | { ok: false; error: CpredAttackProblem };

function refused(error: CpredAttackProblem): PlannedAttack {
  return { ok: false, error };
}

/**
 * Validates an attack against the attacker's sheet, the weapon's catalogue
 * entry and the measured distance, then builds the roll and its breakdown.
 * Runs unchanged on the client (preview) and the server (authoritative).
 *
 * Sama kolejność (etap 92l), a ona jest kolejnością odmów: liczby z prośby →
 * broń, która strzela → bramki (`refusals.ts`) → naboje → Umiejętność →
 * Celowanie → obrażenia → PT → rozbicie (`modifiers.ts`) → karta (`card.ts`).
 *
 * `context` to modyfikatory, które narzuca świat — wypełnia je serwer, klient
 * nie może zadeklarować własnych (`CpredRollContext`).
 */
export function planCpredAttack(
  data: CpredCharacterData,
  registry: CpredRegistry,
  request: CpredAttackRequest,
  weapon: CpredAttackWeapon,
  target: CpredPlannedTarget,
  context: CpredAttackContext = {},
): PlannedAttack {
  const asked = readAttackRequest(data, request, target);
  if (typeof asked === 'string') return refused(asked);
  const { mode } = asked;
  const fired = pickFiredWeapon(request, weapon, context);
  if (typeof fired === 'string') return refused(fired);
  // Etap 79g2 (G2): Złącze smartguna wyłączone EMP nie prowadzi pocisku ani dodatku.
  const installedCyberware = cpredWorkingCyberware(data).map((piece) => piece.name);

  const problem =
    heldWeaponProblem(data, weapon, fired, context) ??
    loadedAmmoProblem(fired, installedCyberware) ??
    lineProblem(asked, fired, target, context) ??
    rangeProblem(asked, fired, target) ??
    fireModeProblem(asked, fired);
  if (problem) return refused(problem);

  const ammoCost = attackAmmoCost(mode, fired.row);
  if (ammoCost > 0 && fired.row.ammoCurrent < ammoCost) return refused('NOT_ENOUGH_AMMO');

  // Which skill fires this attack: bursts always use „Ogień ciągły", anything
  // else uses the weapon type's skill (the sheet's row may name its own).
  const skillId = attackSkillId(mode, fired.thrown, fired.resolved, request, context);
  const skill = skillId ? registry.skills.find((entry) => entry.id === skillId) : undefined;
  if (!skill) return refused('UNKNOWN_SKILL');

  const aim = settleAim(asked, fired.ammo, target);
  const damage = hitDamage(data, asked, fired);
  if (mode !== 'suppressive' && !rollsDice(damage)) return refused('BAD_DAMAGE');

  const spreadDvTable = fired.spread ? cpredSpreadDvTable(fired.spread, fired.rangeDv) : undefined;
  const dv = attackDv(
    mode,
    fired.melee,
    { rangeDv: fired.rangeDv, autofire: fired.resolved?.autofire, spreadDvTable },
    target,
  );
  if (dv === 'OUT_OF_RANGE') return refused(dv);

  const wound = cpredSheetWoundCondition(data);
  const awareness = cpredSheetCombatAwareness(data, registry);
  const shot = { asked, fired, aim, target, context, awareness };
  const breakdown = attackBreakdown({ ...shot, data, skill, wound, installedCyberware });
  const modifierTotal = breakdown.reduce((sum, entry) => sum + entry.value, 0);

  return {
    ok: true,
    plan: {
      title: attackTitle(asked, fired, target),
      formula: attackFormula(modifierTotal),
      breakdown,
      modifierTotal,
      woundState: wound.state,
      luckSpent: asked.luckSpent,
      attack: attackCard({ ...shot, statId: skill.stat, damage, ammoCost, dv, spreadDvTable }),
    },
  };
}
