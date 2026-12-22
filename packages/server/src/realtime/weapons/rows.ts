import type {
  CompendiumEntry,
  CpredAmmoProfile,
  CpredAttachmentProfile,
  CpredAttackRequest,
  CpredCharacterData,
  CpredOutsideHands,
  RangeDvTable,
  ResolvedWeapon,
} from '@vtt/shared';
import {
  CPRED_AUTOFIRE_SKILL_ID,
  ammoProfilesOf,
  attachmentProfilesOf,
  cpredCoatingAmmoProfile,
  cpredCoatingOf,
  cpredGrenadesOutsideHands,
  cpredRowWeapon,
  fittedAttachmentsFor,
  isWeaponEntry,
  loadedAmmoFor,
  mergeCharacterData,
  resolveAttachmentWeapon,
  resolveWeapon,
} from '@vtt/shared';
import type { Character } from '../../generated/prisma/client.js';
import { emitCharacterUpsert, toCharacterView } from '../character-io.js';
import { buildCompendiumSync } from '../compendium.js';
import { RealtimeError, type RealtimeDeps } from '../registry.js';

/**
 * Wiersz broni z karty i to, co wie o nim katalog (etap 92j): typ, dodatki, nabój
 * w magazynku, zapis wiersza. Bez importów z reszty stołu.
 */

/** Catalogue row every throw reads its DV off (s. 177). */
const GRENADE_LAUNCHER_TYPE_ID = 'weapon-type.grenade-launcher';

/**
 * The range line a thrown object is judged by.
 *
 * Read from the catalogue rather than written here, because it *is* catalogue
 * data — the rulebook numbers live in `data/private`. A campaign whose
 * compendium never got the launcher falls back to whatever else is thrown, and
 * only then gives up: without a table there is no DV, which the planner says in
 * plain Polish.
 */
export async function throwProfileOf(
  deps: RealtimeDeps,
  campaignId: string,
): Promise<{ rangeDv: RangeDvTable } | undefined> {
  const compendium = await buildCompendiumSync(deps, campaignId);
  const type =
    compendium.weaponTypes.find((candidate) => candidate.id === GRENADE_LAUNCHER_TYPE_ID) ??
    compendium.weaponTypes.find((candidate) => candidate.thrown === true && candidate.rangeDv);
  return type?.rangeDv ? { rangeDv: type.rangeDv } : undefined;
}

/**
 * The weapon row plus everything the catalogue knows about it. A row typed in
 * by hand resolves to nothing, which the planner rejects for ranged attacks —
 * without a range table there is no DV.
 */
export interface ResolvedWeaponRow {
  row: CpredCharacterData['weapons'][number];
  resolved: ResolvedWeapon | null;
  typeId: string | null;
  ammo: CpredAmmoProfile | null;
  /** Attachments bolted to the row, resolved from the catalogue (stage 31). */
  attachments: CpredAttachmentProfile[];
  /** The weapon `attachmentId` names, when the caller asked for one. */
  secondary: ResolvedWeapon | null;
  /** The round in *that* weapon's own magazine (02.09). */
  secondaryAmmo: CpredAmmoProfile | null;
  /** Trucizna rozsmarowana na tym ostrzu (etap 59b), przebrana za nabój. */
  coating: CpredAmmoProfile | null;
}

export async function resolveWeaponRow(
  deps: RealtimeDeps,
  campaignId: string,
  data: CpredCharacterData,
  weaponRowId: unknown,
  /**
   * Attachment the shot is being fired *with* (stage 31). Resolved here rather
   * than in the planner for the reason the weapon and the round are: the
   * catalogue is the server's, and the planner is handed facts.
   */
  attachmentId?: unknown,
): Promise<ResolvedWeaponRow> {
  if (typeof weaponRowId !== 'string') throw new RealtimeError('BAD_REQUEST');
  const row = data.weapons.find((weapon) => weapon.id === weaponRowId);
  if (!row) throw new RealtimeError('UNKNOWN_WEAPON');
  const bare = {
    row,
    resolved: null,
    typeId: null,
    ammo: null,
    attachments: [],
    secondary: null,
    secondaryAmmo: null,
    coating: null,
  };
  if (!row.compendiumId) return bare;

  const compendium = await buildCompendiumSync(deps, campaignId);
  const entry = compendium.entries.find((candidate) => candidate.id === row.compendiumId);
  if (!entry || !isWeaponEntry(entry)) return bare;
  const weaponTypeById = new Map(compendium.weaponTypes.map((type) => [type.id, type]));
  // Etap 71d1: gniazdo, jakość Doskonała i „do ukrycia” z Ulepszania Technika.
  const resolved = cpredRowWeapon(resolveWeapon(entry, { weaponTypeById }), row);
  const attachments = fittedAttachmentsFor(
    row.attachmentIds,
    attachmentProfilesOf(compendium.entries),
    resolved,
  );
  const firedWith =
    typeof attachmentId === 'string'
      ? attachments.find((candidate) => candidate.id === attachmentId)
      : undefined;
  const lookup = ammoLookup(compendium.entries);
  const secondary = firedWith ? resolveAttachmentWeapon(firedWith, { weaponTypeById }) : null;
  return {
    row,
    resolved,
    // Typ po `cpredRowWeapon`, nie z wpisu: Kły stoją na wpisie Bijatyki, a z jej
    // typem obrażenia psa liczyła tabela BC pięści (83b → 12.12.2026).
    typeId: resolved.typeId ?? entry.weaponTypeId,
    // Stage 16g: what is actually in the magazine. Read here rather than in the
    // planner for the same reason the weapon is — the catalogue is the server's,
    // and the planner is handed facts, never a place to look them up.
    ammo: loadedAmmoFor(row, resolved, lookup),
    attachments,
    secondary,
    // The bolted-on weapon's own magazine has its own load (02.09), read the
    // same way and from the same catalogue.
    secondaryAmmo:
      firedWith && secondary
        ? loadedAmmoFor({ ...(attachmentAmmoIdOf(row, firedWith.id) ?? {}) }, secondary, lookup)
        : null,
    // Etap 59b: fiolka na ostrzu działa, dopóki przemiatanie jej nie zdejmie —
    // ta sama umowa, co efekt na Cesze (czytany bez zegara, zdejmowany zegarem).
    coating: coatingProfileOf(data, row.id),
  };
}

/** Profil trucizny z ostrza albo `null` (etap 59b). */
function coatingProfileOf(data: CpredCharacterData, rowId: string): CpredAmmoProfile | null {
  const coated = cpredCoatingOf(data, rowId);
  return coated ? cpredCoatingAmmoProfile(coated.toxin) : null;
}

/** The round loaded in one bolted-on weapon, as `loadedAmmoFor` wants it. */
function attachmentAmmoIdOf(
  row: CpredCharacterData['weapons'][number],
  attachmentId: string,
): { ammoId: string } | null {
  const ammoId = row.attachmentAmmoId?.[attachmentId];
  return ammoId ? { ammoId } : null;
}

/** Catalogue lookup for one campaign's ammunition rows (stage 16g). */
export function ammoLookup(
  entries: readonly CompendiumEntry[],
): (id: string) => CpredAmmoProfile | null {
  const byId = new Map(ammoProfilesOf(entries).map((ammo) => [ammo.id, ammo]));
  return (id) => byId.get(id) ?? null;
}

/** The Skill a shot rolls on — the weapon's own, or Autofire for a burst. */
export function attackSkillId(
  weapon: ResolvedWeaponRow,
  request: CpredAttackRequest | undefined,
): string | null {
  return request?.mode === 'autofire' || request?.mode === 'suppressive'
    ? CPRED_AUTOFIRE_SKILL_ID
    : (weapon.resolved?.skillId ?? request?.skillId ?? null);
}

/**
 * Które wiersze karty stoją poza limitem rąk (29.10.2026) — granaty ręczne,
 * rozpoznane katalogiem kampanii. Gołe ręce `shared` rozpoznaje sam.
 */
export async function outsideHandsOf(
  deps: RealtimeDeps,
  campaignId: string,
  data: CpredCharacterData,
): Promise<CpredOutsideHands> {
  if (!data.weapons.some((row) => row.compendiumId)) return () => false;
  const compendium = await buildCompendiumSync(deps, campaignId);
  const weaponTypeById = new Map(compendium.weaponTypes.map((type) => [type.id, type]));
  return cpredGrenadesOutsideHands((row) => {
    const entry = compendium.entries.find((candidate) => candidate.id === row.compendiumId);
    return entry && isWeaponEntry(entry) ? resolveWeapon(entry, { weaponTypeById }) : null;
  });
}

/** Writes one weapon row back and pushes the sheet to everyone who may see it. */
export async function saveWeaponRow(
  deps: RealtimeDeps,
  campaignId: string,
  character: Character,
  data: CpredCharacterData,
  rowId: string,
  patch: Partial<CpredCharacterData['weapons'][number]>,
  /** Reszta karty zapisana tym samym zapisem — zapas z przeładowania (46c). */
  extra?: Partial<CpredCharacterData>,
): Promise<void> {
  const weapons = data.weapons.map((weapon) =>
    weapon.id === rowId ? { ...weapon, ...patch } : weapon,
  );
  const saved = await deps.ctx.prisma.character.update({
    where: { id: character.id },
    data: { data: JSON.stringify(mergeCharacterData(data, { ...extra, weapons })) },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
}
