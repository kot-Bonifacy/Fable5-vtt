import type {
  CpredAttachmentProfile,
  CpredCharacterData,
  WeaponAttachmentPayload,
  WeaponAttachmentResult,
} from '@vtt/shared';
import {
  attachmentMountProblem,
  attachmentProfilesOf,
  attachmentSlotsFree,
  cpredReturnAttachmentToGear,
  cpredRowId,
  cpredRowWeapon,
  cpredScopeFlagFor,
  cpredTakeAttachmentFromGear,
  fittedAttachmentsFor,
  isWeaponEntry,
  parseCharacterData,
  resolveAttachmentWeapon,
  resolveWeapon,
  weaponMagazineWith,
} from '@vtt/shared';
import { requireCampaignId } from '../combat-rows.js';
import { buildCompendiumSync } from '../compendium.js';
import { RealtimeError, defineEvent } from '../registry.js';
import { requireRollableCharacter } from '../rolls/roller.js';
import { emitTokensOfCharacter } from '../tokens.js';
import { saveWeaponRow } from './rows.js';

/**
 * Bolting something onto a weapon, and taking it off again (stage 31, s. 342).
 *
 * Its own event rather than a sheet patch, and for the reason `eddies` got one
 * in 23b: the change has consequences the sheet cannot compute from the field
 * being written. Mounting a drum grows the magazine off a table that lives in
 * the catalogue; taking one off shrinks it and has to clamp the rounds still in
 * it; and „Efekty dwóch jednakowych dodatków nie kumulują się" is a refusal, not
 * a value. All three are decided here, once, on the merged sheet.
 */
export const weaponAttachmentEvent = defineEvent<WeaponAttachmentPayload, WeaponAttachmentResult>({
  name: 'weapon:attachment',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const character = await requireRollableCharacter(deps, campaignId, user, payload?.characterId);
    const registry = deps.ctx.cpred;
    const data = parseCharacterData(character.data, registry);
    const row = data.weapons.find((weapon) => weapon.id === payload?.weaponRowId);
    if (!row) throw new RealtimeError('UNKNOWN_WEAPON');
    if (typeof payload?.attachmentId !== 'string') throw new RealtimeError('BAD_REQUEST');
    const mounting = payload.action !== 'unmount';

    const compendium = await buildCompendiumSync(deps, campaignId);
    const weaponTypeById = new Map(compendium.weaponTypes.map((type) => [type.id, type]));
    const entry = row.compendiumId
      ? compendium.entries.find((candidate) => candidate.id === row.compendiumId)
      : undefined;
    // The same refusal a hand-typed row gets when it tries to shoot: without a
    // catalogue entry there is no weapon to bolt anything to.
    if (!entry || !isWeaponEntry(entry)) throw new RealtimeError('UNKNOWN_WEAPON');
    // Etap 71d1: „Dodatkowe gniazdo” Technika to czwarte gniazdo tej broni.
    const resolved = cpredRowWeapon(resolveWeapon(entry, { weaponTypeById }), row);
    // Etap 79e2: broń wbudowana w cyberrękę niesie dodatki na stałe (s. 364).
    if (resolved.attachmentsFixed) throw new RealtimeError('ATTACHMENT_FIXED');
    const catalogue = attachmentProfilesOf(compendium.entries);
    const fitted = fittedAttachmentsFor(row.attachmentIds, catalogue, resolved);

    // Etap 48c (decyzja MG z 10.10): dodatek jest towarem — montuje się go
    // z wiersza Wyposażenia, a zdjęty wraca do Wyposażenia, tym samym zapisem
    // co broń. Także u MG: on daje dodatek „Dodaj za darmo” i montuje jak gracz.
    let next: CpredAttachmentProfile[];
    let gear: CpredCharacterData['gear'];
    if (mounting) {
      const attachment = catalogue.find((candidate) => candidate.id === payload.attachmentId);
      if (!attachment) throw new RealtimeError('UNKNOWN_ATTACHMENT');
      const problem = attachmentMountProblem(attachment, resolved, fitted);
      if (problem) throw new RealtimeError(problem);
      const taken = cpredTakeAttachmentFromGear(data, attachment.id);
      if (!taken) throw new RealtimeError('ATTACHMENT_NOT_IN_GEAR');
      gear = taken.gear;
      next = [...fitted, attachment];
    } else {
      const attachment = fitted.find((candidate) => candidate.id === payload.attachmentId);
      if (!attachment) throw new RealtimeError('UNKNOWN_ATTACHMENT');
      // 29.11.2026: the factory's attachment is part of the gun.
      if (attachment.builtIn) throw new RealtimeError('ATTACHMENT_BUILT_IN');
      const returned = cpredReturnAttachmentToGear(data, attachment, cpredRowId);
      if (!returned) throw new RealtimeError('TOO_MANY_ROWS');
      gear = returned.gear;
      next = fitted.filter((candidate) => candidate.id !== payload.attachmentId);
    }

    // „Broń może wystrzelić tyle pocisków, ile wyszczególniono w tabeli"
    // (s. 344). The magazine follows what is bolted on, and the rounds in it are
    // clamped rather than kept: taking a drum off a rifle holding forty leaves
    // twenty-five, because the other fifteen went with the drum.
    const ammoMax = weaponMagazineWith(resolved, next) ?? row.ammoMax;
    const ammoCurrent = Math.min(row.ammoCurrent, ammoMax);
    // An attachment coming off takes its own magazine with it, so the sheet does
    // not carry a count for a launcher that is no longer there.
    const attachmentAmmo = Object.fromEntries(
      Object.entries(row.attachmentAmmo ?? {}).filter(([id]) =>
        next.some((candidate) => candidate.id === id),
      ),
    );
    // And with it the round it was holding (02.09) — a load without a magazine
    // to sit in would come back the moment the same launcher was bolted on again.
    const attachmentAmmoId = Object.fromEntries(
      Object.entries(row.attachmentAmmoId ?? {}).filter(([id]) =>
        next.some((candidate) => candidate.id === id),
      ),
    );
    // A bolted-on weapon arrives loaded: nobody buys an empty underbarrel, and
    // the alternative is a launcher that needs an Action before it can ever fire.
    if (mounting) {
      const secondary = resolveAttachmentWeapon(next[next.length - 1] as CpredAttachmentProfile, {
        weaponTypeById,
      });
      if (secondary && (secondary.magazine ?? 0) > 0) {
        attachmentAmmo[payload.attachmentId] = secondary.magazine as number;
      }
    }

    // Built-ins come from the catalogue on every read, never from the row.
    const attachmentIds = next
      .filter((candidate) => !candidate.builtIn)
      .map((candidate) => candidate.id);
    // Zdjęty celownik zabiera flagę swojego trybu ze sobą (29.11.2026).
    const sightLost =
      row.sightOn !== undefined && cpredScopeFlagFor(row.sightOn, next) === undefined;
    await saveWeaponRow(
      deps,
      campaignId,
      character,
      data,
      row.id,
      {
        attachmentIds,
        attachmentAmmo,
        attachmentAmmoId,
        ammoMax,
        ammoCurrent,
        ...(sightLost ? { sightOn: undefined } : {}),
      },
      { gear },
    );
    if (sightLost) {
      const saved = await deps.ctx.prisma.character.findUnique({ where: { id: character.id } });
      if (saved) await emitTokensOfCharacter(deps, campaignId, saved);
    }
    return {
      attachmentIds,
      slotsFree: attachmentSlotsFree(resolved, next),
      ammoMax,
      ammoCurrent,
    };
  },
});
