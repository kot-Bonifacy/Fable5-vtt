import type { Scene } from '../generated/prisma/client.js';
import type { RealtimeDeps } from './registry.js';

/**
 * Szew między listami figur a zauważaniem wroga (etap 92k). Rozesłanie list
 * graczom kończy się pytaniem „czy drużyna właśnie zobaczyła wroga”, a
 * `foe-sighting.ts` sam rozsyła figury — więc podaje tu swoją funkcję przy
 * ładowaniu, jak `provideChaseEmitter`.
 */
type SightingCheck = (deps: RealtimeDeps, campaignId: string, scene: Scene) => Promise<unknown>;

let check: SightingCheck | null = null;

/** Woła `foe-sighting.ts` przy ładowaniu — jedyny dostawca. */
export function provideSightingCheck(next: SightingCheck): void {
  check = next;
}

/** Zmieniło się to, co widać: listy figur graczy albo czyjeś skradanie (`sneak.ts`). */
export async function recheckSighting(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
): Promise<void> {
  await check?.(deps, campaignId, scene);
}
