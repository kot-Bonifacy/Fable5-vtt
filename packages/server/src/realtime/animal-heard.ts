import { CREATURE_NOISE_MEMORY } from '@vtt/shared';

/**
 * Co pies usłyszał od swojej ostatniej tury (etap 88a) — zdania do promptu
 * tury („Od ostatniej tury: …”). Stan stołu, nie bazy: restart je gubi, jak
 * odliczanie tury. Osobny moduł, bo pisze go `animal-noise.ts`, a czytają
 * `animal-senses.ts` i `animal-turn.ts`, które `animal-noise.ts` importuje.
 */

/** Starsze niż tyle huki nie są już „od ostatniej tury”. */
const HEARD_TTL_MS = 3 * 60_000;

const heard = new Map<string, { text: string; at: number }[]>();

export function rememberHeard(tokenId: string, text: string, now = Date.now()): void {
  const rows = [...(heard.get(tokenId) ?? []), { text, at: now }];
  heard.set(tokenId, rows.slice(-CREATURE_NOISE_MEMORY));
}

export function heardBy(tokenId: string, now = Date.now()): string[] {
  return (heard.get(tokenId) ?? [])
    .filter((row) => now - row.at <= HEARD_TTL_MS)
    .map((row) => row.text);
}

/** Tura psa zagrana — to, co słyszał, już wykorzystał. */
export function forgetHeard(tokenId?: string): void {
  if (tokenId === undefined) heard.clear();
  else heard.delete(tokenId);
}
