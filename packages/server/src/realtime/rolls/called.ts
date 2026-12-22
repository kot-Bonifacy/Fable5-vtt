import type {
  CharacterRollPayload,
  CheckCallEntry,
  CpredRollRequest,
  DiceRng,
  RollFormula,
  RollOutcome,
  RollResult,
  SessionUser,
} from '@vtt/shared';
import {
  CPRED_FIELD_CUT_MINUTES,
  ROLE_GM,
  cpredCheckOutcome,
  cpredSneakOutcome,
  rollFormula,
} from '@vtt/shared';
import { RealtimeError, type RealtimeDeps } from '../registry.js';
import {
  isAnimalOrderAddress,
  settleAnimalOrder,
  type AnimalOrderAddress,
} from '../animal-orders.js';
import { settleChaseRaceRoll } from '../chase-race.js';
import { emitCheckCallUpdate, resolveAnsweredCall } from '../checks.js';
import { settleLockTest } from '../containers.js';
import { isFieldCutAddress, settleFieldCut, type FieldCutAddress } from '../field-harvest.js';
import { settleOpeningLockTest } from '../opening-locks.js';
import { revealSighting } from '../sighting.js';
import { requireSneakStart, settleSneakTest } from '../sneak.js';
import { settleDisarmTest } from '../zones.js';
import { rollSourceName } from './roller.js';
import type { ActiveRoll, AnsweredCall } from './kind.js';

/** Rzut odpowiadający na wezwanie MG (etap 92i). */

/**
 * Żądanie rzutu odpowiadającego na wezwanie MG (etap 32).
 *
 * Z tego, co przysłał klient, zostają dwie rzeczy: zadeklarowane Szczęście
 * i gest kubka. Reszta — karta, Umiejętność, modyfikator MG i widoczność —
 * przychodzi z zapisanego wezwania, dokładnie tak, jak notacja obrażeń
 * przychodzi z zapisanego ataku (umowa z etapu 16).
 */
export function payloadFromCall(
  payload: CharacterRollPayload<CpredRollRequest> | undefined,
  entry: CheckCallEntry,
): CharacterRollPayload<CpredRollRequest> {
  const stored = entry.system as unknown as CpredRollRequest;
  const luckSpent = payload?.request?.luckSpent;
  return {
    characterId: entry.characterId,
    request: {
      ...stored,
      ...(typeof luckSpent === 'number' ? { luckSpent } : {}),
    },
    visibility: entry.visibility,
    ...(payload?.gesture ? { gesture: payload.gesture } : {}),
  };
}

/**
 * Test Umiejętności albo Cechy gracza pada wyłącznie na wezwanie MG (19.10.2026,
 * decyzja MG): Poziom Trudności ustala MG, więc gracz nie ma jak go ominąć —
 * rzut bez wezwania nie ma przeciw czemu paść. Droga gracza to prośba o Test
 * (etap 40), którą MG zamienia w wezwanie z progiem.
 *
 * Reszta rodzajów ma próg z zasad albo nie jest Testem (obrażenia, Rzut na
 * Śmierć, Ustabilizowanie, Leczenie, Charyzma, Rzetelność). MG i boty (rzucają
 * kontem MG) przechodzą bez zmian.
 */
export function requireGmFramedCheck(user: SessionUser, called: boolean, kind: unknown): void {
  if (user.role === ROLE_GM || called) return;
  if (kind === 'skill' || kind === 'stat') throw new RealtimeError('CHECK_NEEDS_GM_DV');
}

/**
 * Wezwanie razem z adresami, które wpisał w nie serwer: dokąd prowadzi ten Test.
 *
 * Każdy adres czyta się z **zapisanego** wezwania, nigdy z żądania — wystawia je
 * tylko zdarzenie z nawiasu, więc rzut bez takiego wezwania niczego nie otworzy,
 * nie rozbroi ani nie wytnie.
 */
export interface CalledRoll extends AnsweredCall {
  /** Wejście w tryb skradania (etap 61, zgoda na `sneak:request`). */
  sneakTokenId?: string;
  /** Wyścig rundy pościgu (etap 72c, `startChaseRace`); treść sprawdza pościg. */
  race?: unknown;
  /** Wycięcie chromu w terenie (etap 80, `chrome:cut`). */
  fieldCut?: FieldCutAddress;
  /** Rozkaz dla psa (etap 83d, `animal-orders.ts`). */
  animalOrder?: AnimalOrderAddress;
  /** Zamek pojemnika (etap 46b, `container:open`). */
  lockTokenId?: string;
  /** Zamek drzwi, okna albo bramy (etap 58c, `opening:pick`). */
  lockWallId?: number;
  /** Rozbrajanie strefy (etap 58b, `zone:disarm`). */
  disarm?: { zoneId: number; tokenId: string };
}

/** Otwarte wezwanie, na które ten gracz ma prawo odpowiedzieć. */
export async function answerCall(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  messageId: number,
): Promise<CalledRoll> {
  const call = await resolveAnsweredCall(deps, campaignId, user, messageId);
  const system = call.entry.system as Record<string, unknown>;
  const { sneakTokenId, chaseRace, fieldCut, animalOrder } = system;
  const { containerTokenId, lockWallId, disarmZoneId, disarmTokenId } = system;
  return {
    ...call,
    ...(typeof sneakTokenId === 'string' ? { sneakTokenId } : {}),
    ...(chaseRace !== undefined ? { race: chaseRace } : {}),
    ...(isFieldCutAddress(fieldCut) ? { fieldCut } : {}),
    ...(isAnimalOrderAddress(animalOrder) ? { animalOrder } : {}),
    ...(typeof containerTokenId === 'string' ? { lockTokenId: containerTokenId } : {}),
    ...(typeof lockWallId === 'number' ? { lockWallId } : {}),
    ...(typeof disarmZoneId === 'number' && typeof disarmTokenId === 'string'
      ? { disarm: { zoneId: disarmZoneId, tokenId: disarmTokenId } }
      : {}),
  };
}

/** Koszt Testu z wezwania: w walce wejście w skradanie bierze Akcję przed kośćmi. */
export async function startCalledRoll(roll: ActiveRoll, call: CalledRoll): Promise<void> {
  if (call.sneakTokenId === undefined) return;
  await requireSneakStart(roll.deps, roll.campaignId, roll.user, call.sneakTokenId);
}

/** Druga strona Testu przeciwstawnego: 1k10 i premia, którą MG streścił jedną liczbą. */
function rollOpponent(bonus: number, rng: DiceRng): number {
  const terms: RollFormula['terms'] = [{ kind: 'dice', sign: 1, count: 1, sides: 10 }];
  if (bonus !== 0) terms.push({ kind: 'modifier', sign: 1, value: bonus });
  return rollFormula({ terms }, rng, { checkRule: true }).total;
}

/**
 * Werdykt wezwania (etap 32). Dwie drogi z s. 130 i jedna funkcja: przeciw PT
 * albo przeciw rzutowi drugiej strony. Test z adresem nazywa wynik po swojemu.
 */
export function judgeCalledRoll(
  call: CalledRoll,
  title: string,
  result: RollResult,
  rng: DiceRng,
): void {
  const { dv, opponentBonus } = call.entry;
  let outcome: RollOutcome = cpredCheckOutcome(result.total, {
    ...(dv !== undefined ? { dv } : {}),
    ...(opponentBonus !== undefined
      ? { opponentTotal: rollOpponent(opponentBonus, rng), opponentBonus }
      : {}),
  });
  const { success } = outcome;
  // Test Skradania nie ma progu — jego wynik jest progiem dla patrzących.
  if (call.sneakTokenId !== undefined) {
    outcome = cpredSneakOutcome(result.total);
  } else if (call.race !== undefined) {
    // Etap 72c: Wyścig nie ma progu — zryw liczy się z wyników wszystkich
    // kierowców; słaby kierowca rzuca przy tym Test zwykłej jazdy (PT 10).
    outcome =
      dv === undefined
        ? {
            success: true,
            label: 'Wyścig',
            detail: `${result.total} — zryw po rzutach wszystkich kierowców`,
          }
        : { ...outcome, label: success ? 'Panuje nad autem' : 'Utrata kontroli' };
  } else if (call.fieldCut) {
    // Etap 80: werdykt mówi, co się stało z ciałem.
    outcome = { ...outcome, label: success ? 'Wycina' : 'Nie daje rady' };
  } else if (call.animalOrder) {
    outcome = { ...outcome, label: success ? 'Pies słucha' : 'Pies robi po swojemu' };
  }
  result.outcome = outcome;
  result.title = `Wezwanie: ${title}`;
  // Udane wycięcie niesie ~30 min pracy jako propozycję zegara dla MG.
  if (call.fieldCut && success) {
    result.clock = {
      minutes: CPRED_FIELD_CUT_MINUTES,
      label: `Wycięcie chromu: ${call.fieldCut.name}`,
    };
  }
}

/** Po karcie rzutu: wezwanie się zamyka, a Test robi to, po co go wystawiono. */
export async function settleCalledRoll(
  roll: ActiveRoll,
  call: CalledRoll,
  result: RollResult,
  messageId: number,
): Promise<void> {
  const { deps, campaignId, user, request, source } = roll;
  const { entry } = call;
  if (!result.outcome) return;
  const { success } = result.outcome;

  // Wezwanie zamyka się razem z kartą rzutu: przycisk znika, a na karcie
  // zostaje werdykt, więc dziennik czyta się bez skakania po wiadomościach.
  entry.resolved = {
    messageId,
    // Gracz rzuca postacią — nazwa konta nie trafia do gry (04.11.2026).
    byName: user.role === ROLE_GM ? user.name : entry.characterName,
    success,
    total: result.total,
  };
  await emitCheckCallUpdate(deps, campaignId, call.messageId, entry);

  // Etap 41: zdany Test Percepcji odsłania to, co widać na wskazanej figurze.
  //
  // Osobna karta, a nie dopisek do karty rzutu, i to jest rozstrzygnięcie:
  // rzut bywa jawny („widzę, że mu się udało"), a **treść** oględzin należy do
  // postaci, która ją zdobyła. Doklejona do wyniku pojechałaby całemu stołowi
  // tą samą drogą, co liczba na kości.
  //
  // Tylko z wezwania, i to nie jest ozdoba — próg ustala MG (decyzja
  // z 10.09.2026), więc rzut bez wezwania nie ma czego zdać.
  if (success && typeof request.sightingTokenId === 'string') {
    await revealSighting(deps, campaignId, user, request.sightingTokenId, rollSourceName(source));
  }
  if (call.lockTokenId !== undefined) {
    await settleLockTest(deps, campaignId, call.lockTokenId, entry.characterId, success);
  }
  if (call.fieldCut) {
    await settleFieldCut(deps, campaignId, user, call.fieldCut, entry.characterId, success);
  }
  if (call.animalOrder) {
    await settleAnimalOrder(deps, campaignId, call.animalOrder, success);
  }
  if (call.lockWallId !== undefined) {
    await settleOpeningLockTest(deps, campaignId, call.lockWallId, entry.characterId, success);
  }
  // Po karcie, żeby karta Wyścigu i ruszająca runda szły za kośćmi.
  if (call.race !== undefined) {
    await settleChaseRaceRoll(deps, campaignId, user, call.race, result);
  }
  // Wynik Skradania staje się progiem na figurze. Po karcie, żeby rzuty
  // Percepcji, które zaraz padną, szły za nią w dzienniku MG.
  if (call.sneakTokenId !== undefined) {
    await settleSneakTest(deps, campaignId, call.sneakTokenId, result.total, entry.modifier ?? 0);
  }
  // PT rozbrajania też z wezwania, bo od niego liczy się porażka o 5+.
  if (call.disarm && entry.dv !== undefined) {
    await settleDisarmTest(deps, campaignId, {
      ...call.disarm,
      characterId: entry.characterId,
      success,
      total: result.total,
      dv: entry.dv,
    });
  }
}
