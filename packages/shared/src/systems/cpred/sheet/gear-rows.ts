import { CPRED_AMMO_PATTERNS, type CpredAmmoPattern } from '../ammo.js';
import { isValidCompendiumId } from '../ids.js';
import {
  CPRED_CALIBRE_MAX_LENGTH,
  CPRED_HARVEST_TRIED_MAX,
  CPRED_KNOWN_CHIPS_MAX,
} from './limits.js';
import type { CpredGearAmmo } from './rows.js';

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
