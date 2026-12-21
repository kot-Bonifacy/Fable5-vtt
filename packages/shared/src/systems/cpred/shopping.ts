import type { CompendiumEntry, ResolvedWeapon } from './compendium.js';
import type { CpredArmorRow, CpredGearRow, CpredWeaponRow } from './character.js';
import { CYBERWARE_INSTALL_COST } from './cyberware.js';
import {
  armorCovers,
  armorFitsHeadAndBody,
  armorPieceName,
  type ArmorLocation,
} from './locations.js';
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
    (location) => !wornArmor.some((row) => armorCovers(row, location) && row.equipped !== false),
  );
  return bare ?? ordered[0] ?? 'body';
}

/**
 * Czy postać ma już tę samą sztukę na głowę i korpus (21.12.2026, MG).
 *
 * Druga nic nie dokłada — liczy się jedna — więc sklep, Kompendium i kreator
 * mówią o tym przed zapłatą. Kupić ją wolno (dla kogoś, na zapas).
 */
export function cpredHasHoodedArmor(armor: readonly CpredArmorRow[], entryId: string): boolean {
  return armor.some(
    (row) => row.compendiumId === entryId && row.location === 'body' && row.coversHead === true,
  );
}

/** Zdanie do `cpredHasHoodedArmor` — jedno w każdym miejscu zakupu. */
export function cpredHoodedArmorSpareText(name: string): string {
  return `„${name}” już masz. Jedna sztuka chroni głowę i korpus, druga nie doda ochrony.`;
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
      // (stage 15). A piece that fits head and body is one hooded piece that
      // covers both (house rule of 24.11.2026); any other goes to the first
      // spot it fits that is left bare — body first.
      const hooded = armorFitsHeadAndBody(entry.locations);
      const location = hooded ? 'body' : purchasedArmorLocation(entry.locations, wornArmor);
      return {
        list: 'armor',
        row: {
          ...base,
          name: armorPieceName(entry.name, location, entry.locations),
          notes: '',
          sp: entry.sp,
          spCurrent: entry.sp,
          location,
          ...(hooded ? { coversHead: true as const } : {}),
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

/**
 * Wiersz rzeczy kupionej z Kompendium (`economy:buy`) albo wytworzonej
 * (Wytwarzanie Technika): to, co daje `purchasedSheetRow`, a wszczep ląduje
 * w Wyposażeniu jak znaleziony chrom (etap 48c) — wszczepia go potem Medyk
 * z Chirurgią przy figurze (etap 77b). „Wymiana” dalej buduje półkę
 * `purchasedSheetRow`, więc chromu nie wystawia — półka chromu jest w oknie
 * Medyka.
 */
export function cpredCatalogBoughtRow(
  entry: CompendiumEntry,
  resolved: ResolvedWeapon | null,
  rowId: string,
  wornArmor: readonly CpredArmorRow[] = [],
): PurchasedRow | null {
  if (entry.category === 'cyberware') {
    return {
      list: 'gear',
      row: { id: rowId, name: entry.name, compendiumId: entry.id, notes: '', qty: 1 },
    };
  }
  return purchasedSheetRow(entry, resolved, rowId, wornArmor);
}

/**
 * Nowy wszczep kupiony za pełną cenę ma operację w cenie (s. 111, decyzja MG
 * z 13.12.2026) — wiersz z Kompendium niesie ją do Medyka jako `fittingPaid`.
 * Woła to wyłącznie zakup (`economy:buy`): wszczep wytworzony przez Technika
 * i znaleziony w skrzyni sceny ceny katalogowej nie widział, więc płaci
 * robociznę (s. 375). Czip „Bez operacji” znacznika nie potrzebuje.
 */
export function cpredWithFittingPaid(
  purchased: PurchasedRow,
  entry: CompendiumEntry,
): PurchasedRow {
  if (entry.category !== 'cyberware' || purchased.list !== 'gear') return purchased;
  if (!entry.install || CYBERWARE_INSTALL_COST[entry.install] <= 0) return purchased;
  return { list: 'gear', row: { ...purchased.row, fittingPaid: true } };
}

/**
 * Karta sprzed zasady domowej z 24.11.2026 — sztuki na głowę i korpus po nowemu
 * (decyzja MG: scalić automatycznie).
 *
 * Wiersz katalogowej sztuki, która pasuje na obie lokacje (`fitsHeadAndBody`
 * mówi to po id wpisu, bo katalog należy do wołającego):
 *  - na korpusie dostaje kaptur (`coversHead`);
 *  - na głowie łączy się z wierszem korpusu tej samej sztuki i tak samo
 *    założonym — zostaje wiersz korpusu z niższym z dwóch bieżących OB (kaptur
 *    nie naprawia kurtki); bez pary sam przechodzi na korpus z kapturem.
 * Tarcza i wiersze bez wpisu zostają nietknięte. `null`, gdy nie ma czego zmieniać.
 */
export function cpredHoodedArmorRows(
  armor: readonly CpredArmorRow[],
  fitsHeadAndBody: (compendiumId: string) => boolean,
): CpredArmorRow[] | null {
  const hoodable = (row: CpredArmorRow): boolean =>
    row.compendiumId !== undefined &&
    row.location !== 'shield' &&
    fitsHeadAndBody(row.compendiumId);
  const bodyName = (row: CpredArmorRow): string => armorPieceName(row.name, 'body', ['body']);
  const result: CpredArmorRow[] = armor.map((row) =>
    hoodable(row) && row.location === 'body' && row.coversHead !== true
      ? { ...row, coversHead: true }
      : row,
  );
  const partnered = new Set<string>();
  const dropped = new Set<string>();
  for (const head of armor) {
    if (!hoodable(head) || head.location !== 'head') continue;
    const index = result.findIndex(
      (row) =>
        row.location === 'body' &&
        row.compendiumId === head.compendiumId &&
        (row.equipped === false) === (head.equipped === false) &&
        !partnered.has(row.id),
    );
    const at = result.findIndex((row) => row.id === head.id);
    if (index >= 0) {
      const body = result[index]!;
      partnered.add(body.id);
      dropped.add(head.id);
      result[index] = { ...body, spCurrent: Math.min(body.spCurrent, head.spCurrent) };
    } else {
      result[at] = { ...head, name: bodyName(head), location: 'body', coversHead: true };
    }
  }
  const next = result.filter((row) => !dropped.has(row.id));
  const changed = next.length !== armor.length || next.some((row, index) => row !== armor[index]);
  return changed ? next : null;
}
