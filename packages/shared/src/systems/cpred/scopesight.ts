/**
 * Celownik do ciemności na broni (etap 85) — liść bez importów (etap 92b), bo
 * czyta go karta (`character.ts`), a reszta dodatków (`attachments.ts`) sama
 * sięga do karty.
 */

/** Czym patrzy celownik do ciemności (etap 85) — tryb rządka „Wzrok”. */
export type CpredScopeSight = 'night' | 'thermal';

export const CPRED_SCOPE_SIGHTS: readonly CpredScopeSight[] = ['night', 'thermal'];

/** Czy to znana nazwa celownika — czytnik karty i katalogu. */
export function isCpredScopeSight(raw: unknown): raw is CpredScopeSight {
  return (CPRED_SCOPE_SIGHTS as readonly unknown[]).includes(raw);
}
