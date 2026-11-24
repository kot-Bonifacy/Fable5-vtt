import type { CompendiumEntry, ResolvedWeapon } from './compendium.js';
import type { CpredArmorRow, CpredGearRow, CpredWeaponRow } from './character.js';
import { armorPieceName, type ArmorLocation } from './locations.js';
import { cpredPharmaOfEntryId } from './pharma.js';

/**
 * Turning a catalogue entry into a sheet row (stage 13, moved here in 23b).
 *
 * It lives in `shared` rather than in the client — where stage 13 first wrote
 * it — because the buy path builds the same row on the **server**: the money
 * and the goods have to move in one write, or a refused save leaves a paid-for
 * gun nowhere. The GM's free „Dodaj postaci" calls exactly this function, so a
 * looted rifle and a bought one are the same row.
 */

/** Order in which a new piece looks for a bare spot: the body is hit most. */
const ARMOR_FILL_ORDER: readonly ArmorLocation[] = ['body', 'head', 'shield'];

/**
 * Where a newly acquired piece is worn (02.11.2026): the first location it fits
 * that no worn piece covers yet; when every one is taken, the first it fits
 * (it then waits in „Reszta pancerza" as the weaker or equal piece).
 */
export function purchasedArmorLocation(
  fits: readonly ArmorLocation[],
  wornArmor: readonly CpredArmorRow[],
): ArmorLocation {
  const ordered = ARMOR_FILL_ORDER.filter((location) => fits.includes(location));
  const bare = ordered.find(
    (location) => !wornArmor.some((row) => row.location === location && row.equipped !== false),
  );
  return bare ?? ordered[0] ?? 'body';
}

/** The three sheet lists a bought entry can land in. */
export type PurchaseList = 'weapons' | 'armor' | 'gear';

export type PurchasedRow =
  | { list: 'weapons'; row: CpredWeaponRow }
  | { list: 'armor'; row: CpredArmorRow }
  | { list: 'gear'; row: CpredGearRow };

/**
 * The row keeps a `compendiumId` reference *and* a copy of the numbers it
 * needs — the reference is what later stages look up, the copy is what keeps an
 * old sheet readable after the catalogue changes, and what the GM may
 * hand-edit for a one-off („ten pistolet ma tylko 3 naboje").
 *
 * Returns null for the categories nobody puts on a sheet this way: injuries are
 * drawn by the damage flow (stage 15), cyberware is fitted by its own event
 * (23a) and a cartridge is boxed by `cpredPurchasedAmmoRow` (46c). A Program
 * lands in the backpack since stage 48b and goes into a deck from there, and so
 * does a weapon attachment since 48c — it is bolted on from the backpack.
 */
export function purchasedSheetRow(
  entry: CompendiumEntry,
  resolved: ResolvedWeapon | null,
  rowId: string,
  /** Armor already on the sheet — a new piece goes where nothing is worn. */
  wornArmor: readonly CpredArmorRow[] = [],
): PurchasedRow | null {
  const base = { id: rowId, name: entry.name, compendiumId: entry.id };
  switch (entry.category) {
    case 'weapon':
      return {
        list: 'weapons',
        row: {
          ...base,
          notes: (entry.features ?? []).join(', ').slice(0, 200),
          damage: resolved?.damage ?? '',
          // A bought weapon arrives loaded; a weapon whose type tracks no
          // magazine (melee, bows) gets a zero counter the sheet hides.
          ammoCurrent: resolved?.magazine ?? 0,
          ammoMax: resolved?.magazine ?? 0,
          ammoType: resolved?.ammoType ?? '',
          rof: resolved ? String(resolved.rof) : '',
        },
      };
    case 'armor': {
      // Fresh armor is undamaged and worn where the catalogue says it sits
      // (stage 15). One piece covers one spot („osobno na głowę i ciało"),
      // so a piece that fits several goes to the first one left bare —
      // body first — and the second one bought is its head version.
      const location = purchasedArmorLocation(entry.locations, wornArmor);
      return {
        list: 'armor',
        row: {
          ...base,
          name: armorPieceName(entry.name, location, entry.locations),
          notes: '',
          sp: entry.sp,
          spCurrent: entry.sp,
          location,
          // Stage 14c: heavy armor slows its wearer, and the turn budget reads
          // the number off the row — so it is copied like SP, not looked up.
          ...(entry.penalty ? { penalty: entry.penalty } : {}),
        },
      };
    }
    case 'gear': {
      // 24.10: farmaceutyk z półki to ta sama dawka z licznikiem, co wytworzona
      // przez Medyka — z `consumable`, więc dokłada się do jej stosu na karcie.
      const pharma = cpredPharmaOfEntryId(entry.id);
      if (pharma) {
        return {
          list: 'gear',
          row: { ...base, notes: pharma.effect, qty: 1, consumable: pharma.id },
        };
      }
      return { list: 'gear', row: { ...base, notes: '', qty: 1 } };
    }
    // Etap 48b (decyzja MG z 10.10): Program jest towarem jak sprzęt — w plecaku
    // to zwykły wiersz wyposażenia, do gniazda deku wkłada go `cpredInstallFromGear`.
    case 'program':
      return { list: 'gear', row: { ...base, notes: '', qty: 1 } };
    // Etap 48c (decyzja MG z 10.10): dodatek do broni też jest towarem — w plecaku
    // zwykły wiersz, na broń montuje go `weapon:attachment` z Wyposażenia.
    case 'attachment':
      return { list: 'gear', row: { ...base, notes: '', qty: 1 } };
    default:
      return null;
  }
}
