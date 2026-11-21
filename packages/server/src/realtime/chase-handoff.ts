import type { SessionUser } from '@vtt/shared';
import type { RealtimeDeps } from './registry.js';

/**
 * Oddanie tury z kodu pościgu („Mistrz prostej”, 21.11). Kroki kolejki
 * mieszkają w `combat-actions.ts`, który przez `chase-obstacles.ts` importuje
 * `chase-drive.ts` — więc podaje funkcję przy ładowaniu, a ten liść bez
 * zależności trzyma ją bez cyklu (zmienna w `chase-drive.ts` padała w TDZ).
 */
export type TurnHandOff = (
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string,
  user: SessionUser,
) => Promise<void>;

let handOff: TurnHandOff | null = null;

export function provideStraightHandOff(next: TurnHandOff): void {
  handOff = next;
}

export async function handTurnOn(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string,
  user: SessionUser,
): Promise<void> {
  if (handOff) await handOff(deps, campaignId, sceneId, user);
}
