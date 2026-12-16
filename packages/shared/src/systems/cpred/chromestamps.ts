/**
 * Stempel Ulepszania na wszczepie, nie na jego wierszu broni albo pancerza
 * (16.12.2026, decyzja MG; s. 148).
 *
 * Rosomaki i Pancerz podskórny pokazują się na karcie drugi raz: jako wiersz
 * broni `chrome:<id>` i jako dwa wiersze pancerza. Test Technika i menu MG
 * stemplują ten wiersz, który widać — a on znikał razem z wyjętym wszczepem
 * i zabierał zapłacone ulepszenie, zaś głowę i korpus jednego pancerza dało się
 * ulepszyć osobno. Tu stempel przechodzi na wszczep, skąd biorą go z powrotem
 * wszystkie wiersze tej rzeczy (`cyberweapons.ts`, `chromeplating.ts`).
 *
 * Broń wniesiona (Wysuwana broń) i tarcza z ręki to osobne przedmioty
 * z własnym wierszem — ich stempel zostaje na nich.
 */

import { cpredIsChromePlatingRow } from './chromeplating.js';
import { cpredChromeWeaponSourceId, cpredChromeWeaponSpec } from './cyberweapons.js';
import type { ArmorLocation } from './locations.js';
import { cpredUpgradeStampOf, type CpredUpgradeStamp } from './upgradestamp.js';

/** Id wszczepu, do którego należy ten wiersz pancerza z chromu; inny wiersz — `null`. */
export function cpredChromePlatingSourceId(row: {
  id: string;
  location: ArmorLocation;
}): string | null {
  if (!cpredIsChromePlatingRow(row)) return null;
  return cpredChromeWeaponSourceId(row.id)?.replace(/\/(head|body)$/, '') ?? null;
}

export function cpredChromeWithStamps<P extends CpredUpgradeStamp & { id: string }>(data: {
  cyberware: readonly P[];
  weapons: readonly (CpredUpgradeStamp & { id: string; chromeWeapon?: string })[];
  armor: readonly (CpredUpgradeStamp & { id: string; location: ArmorLocation })[];
}): P[] {
  const stamps = new Map<string, CpredUpgradeStamp>();
  const remember = (pieceId: string | null, row: CpredUpgradeStamp): void => {
    if (pieceId && row.upgrade && !stamps.has(pieceId)) {
      stamps.set(pieceId, cpredUpgradeStampOf(row));
    }
  };
  for (const row of data.weapons) {
    if (cpredChromeWeaponSpec(row.chromeWeapon)) remember(cpredChromeWeaponSourceId(row.id), row);
  }
  for (const row of data.armor) remember(cpredChromePlatingSourceId(row), row);
  if (stamps.size === 0) return data.cyberware as P[];
  return data.cyberware.map((piece) =>
    piece.upgrade || !stamps.has(piece.id) ? piece : { ...piece, ...stamps.get(piece.id) },
  );
}
