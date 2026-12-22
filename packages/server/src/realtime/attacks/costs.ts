import type { CpredAttackMeta, CpredGearRow, ResolvedWeapon, RollResult } from '@vtt/shared';
import { mergeCharacterData } from '@vtt/shared';
import { emitCharacterUpsert, toCharacterView } from '../character-io.js';
import type { RealtimeDeps } from '../registry.js';
import { emitTokensOfCharacter } from '../tokens.js';
import { saveWeaponRow } from '../weapons/rows.js';
import type { AttackSource } from './shooter.js';

/**
 * Co atak kosztuje kartę (etap 92j): naboje, Szczęście, zacięta broń.
 */

/**
 * Spends Luck and ammunition in one write, and re-emits whatever holds them.
 *
 * Jedno miejsce zapisu od etapu 38a: cała `CpredCharacterData` wraca na kartę.
 * Figura ostatystykowana szybkim edytorem nie wydaje Szczęścia — jej karta go
 * nie ma, a planer odmawia takiej prośbie na długo przed tym miejscem.
 */
export async function spendAttackCosts(
  deps: RealtimeDeps,
  campaignId: string,
  source: AttackSource,
  meta: CpredAttackMeta,
  luckSpent: number,
  /** Etap 46c: ekwipunek po rzucie granatem z zapasu, gdy rzut go zużył. */
  thrownGear: CpredGearRow[] | null = null,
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
  deps: RealtimeDeps,
  campaignId: string,
  source: AttackSource,
  meta: CpredAttackMeta,
  resolved: ResolvedWeapon | null | undefined,
  result: RollResult,
): Promise<boolean> {
  if (meta.attachmentId) return false;
  if (resolved?.quality !== 'poor') return false;
  const critical = result.critical;
  if (!critical || critical.type !== 'fumble' || critical.ignored === true) return false;
  const { character, stored: data } = source;
  const row = data.weapons.find((weapon) => weapon.id === meta.weaponRowId);
  if (!row || row.jammed === true) return false;
  await saveWeaponRow(deps, campaignId, character, data, row.id, { jammed: true });
  return true;
}
