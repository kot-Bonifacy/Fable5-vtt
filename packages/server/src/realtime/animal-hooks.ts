import type { BotPlayTurnResult } from '@vtt/shared';
import type { Scene } from '../generated/prisma/client.js';
import type { CombatRow, FiguredCombatantRow } from './combat.js';
import { RealtimeError, type RealtimeDeps } from './registry.js';

/**
 * Szew między turą a mózgiem psa (etap 83d). `turn-effects.ts` mówi „zaczęła się
 * tura tej figury”, a `animal-turn.ts` importuje `combat-actions.ts`, który
 * importuje `turn-effects.ts` — więc mózg podaje swoją funkcję przy ładowaniu,
 * jak `provideRaceResume`.
 */
type AnimalTurnStart = (
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  combat: CombatRow,
  combatant: FiguredCombatantRow,
) => Promise<void>;

let start: AnimalTurnStart | null = null;

export function provideAnimalTurnStart(next: AnimalTurnStart): void {
  start = next;
}

/** Początek tury figury z kartą — mózg sam sprawdza, czy to pies i czyj to ruch. */
export async function animalTurnStarts(...args: Parameters<AnimalTurnStart>): Promise<void> {
  await start?.(...args);
}

type AnimalPlay = (
  deps: RealtimeDeps,
  campaignId: string,
  card: { id: string },
) => Promise<BotPlayTurnResult>;

let play: AnimalPlay | null = null;

export function provideAnimalPlay(next: AnimalPlay): void {
  play = next;
}

/** „Graj turę” MG na figurze psa (`bot:play-turn`). */
export async function playAnimalFigure(
  ...args: Parameters<AnimalPlay>
): Promise<BotPlayTurnResult> {
  if (!play) throw new RealtimeError('INTERNAL');
  return play(...args);
}
