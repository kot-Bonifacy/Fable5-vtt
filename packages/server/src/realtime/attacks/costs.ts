import type { CpredAttackMeta, CpredGearRow, RollResult } from '@vtt/shared';
import { CPRED_ACTION_ATTACK, mergeCharacterData } from '@vtt/shared';
import { emitCharacterUpsert, toCharacterView } from '../character-io.js';
import { requireTurnSpend } from '../combat-actions.js';
import type { RealtimeDeps } from '../registry.js';
import { emitTokensOfCharacter } from '../tokens/emit.js';
import { saveMountedAmmo } from '../vehicle-mounts.js';
import { saveWeaponRow } from '../weapons/rows.js';
import type { PlannedShot } from './plan.js';
import type { AttackSource } from './shooter.js';
import type { Shot } from './shot.js';

/**
 * Co atak kosztuje kartę (etap 92j): naboje, Szczęście, zacięta broń.
 */

/**
 * The turn budget is charged *before* anything is spent for real: an attack
 * that has no Action left must not eat ammunition or Luck on its way to the
 * refusal.
 */
export async function payForShot(shot: Shot, plan: PlannedShot): Promise<void> {
  const { deps, campaignId } = shot.ask;
  const meta = plan.attack;
  await billTurn(shot, meta);
  await spendAttackCosts(deps, campaignId, shot.source, meta, plan.luckSpent, plan.thrownGear);
  // Magazynek broni pokładowej mieszka w aucie (65d2), nie na karcie kierowcy.
  if (shot.mounted && meta.ammoCost > 0) {
    await saveMountedAmmo(deps, campaignId, shot.mounted, meta.ammoAfter);
  }
}

/**
 * „Liczba Ataków" decides whether this one fits (stage 14b).
 *
 * A turret fired from a control node is the one exception (stage 26d): the
 * Net Action that bought the shot has already been charged to the
 * netrunner, and the turret is a device, not a combatant with a Turn of
 * its own. Billing it twice would make one Action cost two.
 *
 * Figura przejęta (70b) płaci tutaj — po wszystkich odmowach i po pytaniu
 * o osłonę, jak strzelec przy mapie — ale Akcją Sieciową netrunnera.
 */
async function billTurn(shot: Shot, meta: CpredAttackMeta): Promise<void> {
  const { deps, campaignId, user, device, operated } = shot.ask;
  if (operated) return operated.bill();
  if (device) return;
  await requireTurnSpend(
    deps,
    campaignId,
    shot.scene,
    shot.attacker.id,
    {
      kind: 'attack',
      weaponRowId: meta.weaponRowId,
      weaponName: meta.weaponName,
      rof: shot.weapon.resolved?.rof ?? 1,
      ...(meta.aimed ? { aimed: true } : {}),
    },
    user,
    CPRED_ACTION_ATTACK,
    // The roll card that follows says „Zgrzyt → Kurier" already; a second
    // line reading „Vex — Atak" underneath it is noise.
    { silent: true },
  );
}

/**
 * Spends Luck and ammunition in one write, and re-emits whatever holds them.
 *
 * Jedno miejsce zapisu od etapu 38a: cała `CpredCharacterData` wraca na kartę.
 * Figura ostatystykowana szybkim edytorem nie wydaje Szczęścia — jej karta go
 * nie ma, a planer odmawia takiej prośbie na długo przed tym miejscem.
 */
async function spendAttackCosts(
  deps: RealtimeDeps,
  campaignId: string,
  source: AttackSource,
  meta: CpredAttackMeta,
  luckSpent: number,
  /** Etap 46c: ekwipunek po rzucie granatem z zapasu, gdy rzut go zużył. */
  thrownGear: CpredGearRow[] | null,
): Promise<void> {
  if (luckSpent === 0 && meta.ammoCost === 0 && !thrownGear) return;

  const { character, stored: data } = source;
  // Stage 31: a shot from a bolted-on weapon spends the *attachment's* rounds.
  // The card already carries which weapon fired („attachmentId"), so the write
  // needs no second lookup — and the rifle's magazine is left alone, which is
  // the whole point of the underbarrel having one of its own.
  const weapons = data.weapons.map((row) => {
    if (row.id !== meta.weaponRowId) return row;
    if (!meta.attachmentId) return { ...row, ammoCurrent: meta.ammoAfter };
    return {
      ...row,
      attachmentAmmo: { ...(row.attachmentAmmo ?? {}), [meta.attachmentId]: meta.ammoAfter },
    };
  });
  const updated = mergeCharacterData(data, {
    weapons,
    ...(thrownGear ? { gear: thrownGear } : {}),
    ...(luckSpent > 0 ? { luckCurrent: data.luckCurrent - luckSpent } : {}),
  });
  const saved = await deps.ctx.prisma.character.update({
    where: { id: character.id },
    data: { data: JSON.stringify(updated) },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
  await emitTokensOfCharacter(deps, campaignId, saved);
}

/** What the attack card adds when the shot broke the gun that made it. */
export const CPRED_JAM_DETAIL = 'broń niskiej jakości zacięła się — usuń usterkę (Akcja)';

/**
 * „Broń niskiej jakości zaczyna źle działać zawsze, gdy dojdzie do Krytycznej
 * Porażki (wyrzucisz 1 w Teście ataku). Dopóki w ramach Akcji nie usuniesz
 * usterki, broń nie nadaje się do użytku" (s. 244).
 *
 * Three conditions, and each of them earns its place:
 *
 *  - the die was a **natural 1 that counted**. A Solo who bought Wyjście
 *    z opresji „ignoruje Krytyczne porażki … wyrzucone w Testach ataku"
 *    (s. 146) — an ignored fumble is not a fumble, so their Dai Lung holds;
 *  - the shot came from the **host weapon**, not from something bolted under
 *    it: an attachment's weapon is built from a weapon *type* and has no
 *    quality to be poor;
 * Jakość broni czyta się z wpisu kompendium, więc figura, której broń nie ma
 * wpisu (gołe pięści, broń wklepana ręcznie), po prostu nie dostaje tego
 * pytania — i tak było, gdy ta broń mieszkała w profilu bojowym.
 *
 * Returns whether the gun jammed, so the card can say so.
 */
export async function jamPoorWeapon(
  shot: Shot,
  meta: CpredAttackMeta,
  result: RollResult,
): Promise<boolean> {
  if (meta.attachmentId) return false;
  if (shot.weapon.resolved?.quality !== 'poor') return false;
  const critical = result.critical;
  if (!critical || critical.type !== 'fumble' || critical.ignored === true) return false;
  const { character, stored: data } = shot.source;
  const row = data.weapons.find((weapon) => weapon.id === meta.weaponRowId);
  if (!row || row.jammed === true) return false;
  const { deps, campaignId } = shot.ask;
  await saveWeaponRow(deps, campaignId, character, data, row.id, { jammed: true });
  return true;
}
