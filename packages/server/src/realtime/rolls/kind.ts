import type {
  CheckCallEntry,
  CpredCharacterData,
  CpredRollPlan,
  CpredRollRequest,
  RollResult,
  SessionUser,
} from '@vtt/shared';
import type { Character, Token } from '../../generated/prisma/client.js';
import { RealtimeError, type RealtimeDeps } from '../registry.js';
import type { DeathSaveTurn } from './death-save.js';
import type { RollSource } from './roller.js';

/**
 * Rodzaj rzutu z karty (etap 92i). Wspólna rama — źródło, prośba, koszt, kości,
 * skutek, czat — stoi w `character-rolls.ts` i pyta rodzaj tylko o to, czym się
 * różni. Kroki idą w kolejności pól niżej; nowy rodzaj = nowy plik obok i wiersz
 * w `rollKindOf`.
 */
export interface RollKind {
  /** Dopisuje do prośby to, czego klient nie ma prawa podać (PT, cel, notacja). */
  resolve?: (ask: RollAsk) => Promise<CpredRollRequest>;
  /** Warunki i koszt, przed kośćmi: odmowa stąd niczego nie zużywa. */
  start?: (roll: ActiveRoll) => Promise<void>;
  /** Werdykt na kartę i skutek w bazie; karta jeszcze nie wyszła. */
  settle?: (roll: ActiveRoll, result: RollResult) => Promise<void>;
  /** To, co ma pokazać się za kartą. */
  afterCard?: (roll: ActiveRoll, result: RollResult, messageId: number) => Promise<void>;
}

/** Prośba o rzut, zanim wiadomo, kto rzuca. */
export interface RollAsk {
  deps: RealtimeDeps;
  campaignId: string;
  user: SessionUser;
  request: CpredRollRequest;
  characterId: string | undefined;
}

/** Rzut w toku. */
export interface ActiveRoll {
  deps: RealtimeDeps;
  campaignId: string;
  user: SessionUser;
  /** Scena, na której się rzuca; `null` — rzut spoza mapy. */
  sceneId: string | null;
  request: CpredRollRequest;
  source: RollSource;
  /** Karta, z której liczy się rzut — przy broni pokładowej z jej wierszem. */
  data: CpredCharacterData;
  plan: CpredRollPlan;
  /** Tura, której należy się Test Przeżywalności: `start` → `settle`. */
  deathSaveTurn?: DeathSaveTurn | null;
  /** Kogo Ustabilizowanie podniosło z zera: `settle` → `afterCard`. */
  healed?: { token: Token; gained: number };
}

/** Wezwanie MG, na które odpowiada rzut. */
export interface AnsweredCall {
  messageId: number;
  entry: CheckCallEntry;
}

/**
 * Karta rzucającego. Statysta rzuca tylko obrażenia i Umiejętności
 * (`resolveRollSource`), więc pozostałe rodzaje mają ją zawsze.
 */
export function rollingCharacter(roll: ActiveRoll): Character {
  if (roll.source.kind !== 'character') throw new RealtimeError('BAD_REQUEST');
  return roll.source.character;
}
