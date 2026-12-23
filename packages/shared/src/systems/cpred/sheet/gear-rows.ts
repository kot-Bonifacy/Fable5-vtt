import { CPRED_AMMO_PATTERNS, type CpredAmmoPattern } from '../ammo.js';
import { cpredChromeModOf } from '../chromestats.js';
import { readCpredCryoUsed } from '../cryo.js';
import { isCpredDrugId } from '../drugs.js';
import { isValidCompendiumId } from '../ids.js';
import { cpredGearLightProfile } from '../lightgear.js';
import { isCpredKeyId } from '../lock.js';
import { isPharmaceuticalId } from '../pharma.js';
import {
  CPRED_CALIBRE_MAX_LENGTH,
  CPRED_HARVEST_TRIED_MAX,
  CPRED_KNOWN_CHIPS_MAX,
  ITEM_QTY_MAX,
} from './limits.js';
import { isInteger, issue, readStash, validateRows, type SheetReading } from './readers.js';
import type { CpredGearAmmo, CpredGearRow } from './rows.js';

export function readGearAmmo(raw: unknown): CpredGearAmmo | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const value = raw as Partial<Record<keyof CpredGearAmmo, unknown>>;
  const ammoId =
    value.ammoId === null || value.ammoId === undefined
      ? null
      : typeof value.ammoId === 'string' && isValidCompendiumId(value.ammoId)
        ? value.ammoId
        : undefined;
  if (ammoId === undefined) return undefined;
  if (typeof value.calibre !== 'string') return undefined;
  const calibre = value.calibre.trim();
  if (calibre.length === 0 || calibre.length > CPRED_CALIBRE_MAX_LENGTH) return undefined;
  if (!(CPRED_AMMO_PATTERNS as readonly unknown[]).includes(value.pattern)) return undefined;
  return { ammoId, calibre, pattern: value.pattern as CpredAmmoPattern };
}

/** Etap 80: czytnik `harvestTried` ze starej albo zepsutej karty. */
export function readCpredHarvestTried(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const ids = new Set<string>();
  for (const value of input) {
    if (typeof value !== 'string' || value.length === 0 || value.length > 64) continue;
    ids.add(value);
  }
  return [...ids].slice(-CPRED_HARVEST_TRIED_MAX);
}

/** Pamięć czipów z karty: napisy do 160 znaków, bez powtórzeń, z limitem. */
export function readCpredKnownChips(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const keys = new Set<string>();
  for (const value of input) {
    if (typeof value !== 'string' || value.length === 0 || value.length > 160) continue;
    keys.add(value);
    if (keys.size >= CPRED_KNOWN_CHIPS_MAX) break;
  }
  return [...keys];
}

/** Lista Wyposażenia z łaty albo z bazy. */
export function validateGear(
  raw: unknown,
  { registry, issues }: SheetReading,
): CpredGearRow[] | undefined {
  return validateRows<CpredGearRow>(raw, 'gear', issues, (base, row) => {
    const qty = row.qty ?? 1;
    if (!isInteger(qty) || qty < 0 || qty > ITEM_QTY_MAX) {
      issues.push(issue('gear', `Ilość musi być liczbą od 0 do ${ITEM_QTY_MAX}.`));
      return undefined;
    }
    // Nieznane id środka jest **upuszczane**, a nie odrzucane: wiersz zostaje
    // zwykłym ekwipunkiem i karta nadal się zapisuje. Ten sam kompromis co
    // przy polach cyborgizacji niżej — kartę psuje się raz, a czyta stale.
    const consumable =
      typeof row.consumable === 'string' &&
      (isPharmaceuticalId(row.consumable) || isCpredDrugId(row.consumable))
        ? row.consumable
        : undefined;
    // Pudełko z zepsutym opisem zostaje zwykłym wierszem — jak `consumable`.
    const ammo = readGearAmmo(row.ammo);
    // Klucz z zepsutym uchwytem też: wiersz zostaje, tylko niczego nie otwiera.
    const key = isCpredKeyId(row.key) ? row.key : undefined;
    // Etap 59a: „podłączona” ma sens tylko przy egzoszkielecie.
    const connected =
      row.connected === true && cpredChromeModOf(base, 'gear')?.needsConnected === true;
    // „Zapalona” ma sens tylko przy czymś, co świeci.
    const lit = row.lit === true && cpredGearLightProfile(base) !== null;
    // Etap 71d2: zużyte ładunki — tylko przy kriopompie.
    const cryoUsed = readCpredCryoUsed(base, row.cryoUsed);
    // Etap 79d1 (B4): Umiejętność czipu — tylko przy Czipie Umiejętności.
    const skillId =
      typeof row.skillId === 'string' &&
      registry.skillIds.has(row.skillId) &&
      cpredChromeModOf(base, 'cyberware')?.skillChip
        ? row.skillId
        : undefined;
    return {
      ...base,
      qty,
      ...(readStash(row.stash) ? { stash: row.stash as string } : {}),
      ...(row.dirty === true && base.compendiumId ? { dirty: true as const } : {}),
      ...(row.fittingPaid === true && row.dirty !== true && base.compendiumId
        ? { fittingPaid: true as const }
        : {}),
      ...(cryoUsed !== undefined ? { cryoUsed } : {}),
      ...(skillId ? { skillId } : {}),
      ...(consumable ? { consumable } : {}),
      ...(ammo ? { ammo } : {}),
      ...(key ? { key } : {}),
      ...(connected ? { connected: true as const } : {}),
      ...(lit ? { lit: true as const } : {}),
    };
  });
}
