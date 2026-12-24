import type { BotPlayTurnResult, DamageLogEntry, ScenePoint } from '@vtt/shared';
import type { Character, Scene, Token } from '../generated/prisma/client.js';
import type { CombatRow, FiguredCombatantRow } from './combat-rows.js';
import type { LivePosition } from './foe-sighting.js';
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

/**
 * Krok właściciela psa poza walką (etap 83e): `tokens/move.ts` i `sneak.ts` mówią
 * „ta figura się ruszyła / przestała się skradać”, a `animal-roam.ts` decyduje,
 * czy jakiś pies za nią rusza. Błąd psa nigdy nie psuje ruchu człowieka.
 */
type AnimalOwnerMoved = (
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  token: Token,
  final: boolean,
) => Promise<void>;

let ownerMoved: AnimalOwnerMoved | null = null;

export function provideAnimalOwnerMoved(next: AnimalOwnerMoved): void {
  ownerMoved = next;
}

export async function animalOwnerMoved(...args: Parameters<AnimalOwnerMoved>): Promise<void> {
  try {
    await ownerMoved?.(...args);
  } catch (error) {
    args[0].log.warn({ err: error, tokenId: args[3].id }, 'animal follow failed');
  }
}

/**
 * Figurę ruszyła ręka przy stole (`token:walk`, `token:move` z gniazda) — pies
 * rzuca to, co robił sam (83e). Synchronicznie, zaraz po przyjęciu trasy.
 */
let handMoved: ((tokenId: string) => void) | null = null;

export function provideAnimalHandMoved(next: (tokenId: string) => void): void {
  handMoved = next;
}

export function animalHandMoved(tokenId: string): void {
  handMoved?.(tokenId);
}

/**
 * Odruchowy głos psa prowadzonego ręką (13.12.2026, zlecenie MG): `attacks/aftermath.ts`
 * mówi „ta figura ugryzła”, `damage.ts` „ta figura oberwała”, a `animals.ts`
 * sprawdza, czy to pies, i dobiera dźwięk z gestem. Błąd głosu nie cofa ciosu.
 */
export type AnimalFightMoment = 'bite' | 'pain';

type AnimalFightVoice = (
  deps: RealtimeDeps,
  token: Token,
  card: Character,
  moment: AnimalFightMoment,
) => Promise<void>;

let fightVoice: AnimalFightVoice | null = null;

export function provideAnimalFightVoice(next: AnimalFightVoice): void {
  fightVoice = next;
}

export async function animalFightVoice(...args: Parameters<AnimalFightVoice>): Promise<void> {
  // Tani odsiew: prawie każda figura w walce to człowiek.
  if (!args[2].data.includes('"creature"')) return;
  try {
    await fightVoice?.(...args);
  } catch (error) {
    args[0].log.warn({ err: error, tokenId: args[1].id }, 'animal fight voice failed');
  }
}

/** Nos i oczy psa (83e) — z kolejki `checkSighting`, po zauważeniu i radarze. */
type AnimalAlert = (
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  live: LivePosition | undefined,
) => Promise<void>;

let alert: AnimalAlert | null = null;

export function provideAnimalAlert(next: AnimalAlert): void {
  alert = next;
}

export async function animalAlert(...args: Parameters<AnimalAlert>): Promise<void> {
  try {
    await alert?.(...args);
  } catch (error) {
    args[0].log.warn({ err: error, sceneId: args[2].id }, 'animal alert failed');
  }
}

/** Huk na scenie (etap 88a): `attacks/aftermath.ts` po karcie ataku, `animal-noise.ts` słucha. */
export interface AnimalNoiseEvent {
  attacker: Token;
  /** Skąd strzał poszedł i dokąd — pies słyszy bliższy koniec. */
  origin: ScenePoint;
  aim: ScenePoint;
  blast: boolean;
  /** Figury, w które celowano — pies wie, czy strzelano w niego albo w pana. */
  targetTokenIds: string[];
}

type AnimalNoise = (
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  event: AnimalNoiseEvent,
) => Promise<void>;

let noise: AnimalNoise | null = null;

export function provideAnimalNoise(next: AnimalNoise): void {
  noise = next;
}

/** Błąd psa nie cofa strzału; model pytany jest w tle, atak na niego nie czeka. */
export async function animalHearsNoise(...args: Parameters<AnimalNoise>): Promise<void> {
  try {
    await noise?.(...args);
  } catch (error) {
    args[0].log.warn({ err: error, sceneId: args[2].id }, 'animal noise failed');
  }
}

/**
 * Pamięć osób psa (etap 88b): `damage.ts` mówi „ten wpis obrażeń zabrał
 * figurze PW”, a `rolls/` „ta karta udanie leczyła tę figurę”;
 * `animal-memory.ts` sprawdza, czy obok stoi pies, i dopisuje wspomnienie.
 * Błąd pamięci nie cofa ciosu ani zabiegu.
 */
type AnimalHurt = (deps: RealtimeDeps, campaignId: string, entry: DamageLogEntry) => Promise<void>;

let hurt: AnimalHurt | null = null;

export function provideAnimalHurt(next: AnimalHurt): void {
  hurt = next;
}

export async function animalSeesHurt(...args: Parameters<AnimalHurt>): Promise<void> {
  if (!(args[2].hpLost > 0) || !args[2].targetTokenId) return;
  try {
    await hurt?.(...args);
  } catch (error) {
    args[0].log.warn({ err: error, tokenId: args[2].targetTokenId }, 'animal memory failed');
  }
}

type AnimalHealed = (
  deps: RealtimeDeps,
  campaignId: string,
  patientTokenId: string,
  /** Klucz pamięci lekarza (`creatureMemoryKey`) i jego prawdziwa nazwa. */
  healer: { who: string; label: string },
) => Promise<void>;

let healed: AnimalHealed | null = null;

export function provideAnimalHealed(next: AnimalHealed): void {
  healed = next;
}

export async function animalWasHealed(...args: Parameters<AnimalHealed>): Promise<void> {
  try {
    await healed?.(...args);
  } catch (error) {
    args[0].log.warn({ err: error, tokenId: args[2] }, 'animal memory failed');
  }
}
