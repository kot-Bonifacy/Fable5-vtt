/**
 * Sandevistan (etap 79f, G5, SYN-11) — czysta arytmetyka, bez IO.
 *
 * Dopalacz refleksu z s. 359: włączenie zajmuje Akcję, potem przez minutę
 * każdy rzut na Inicjatywę dostaje +3, a po tej minucie trzeba odczekać
 * godzinę. Kerenzikov działa stale (`chromestats.ts`), Sandevistan — tylko
 * włączony, więc karta niesie jego stan.
 *
 * Cztery rozstrzygnięcia (bramka MG z 04.12 i pytania na starcie 79f, 05.12):
 *
 * 1. **Stan jest polem karty z terminami efektu** (`CpredSandevistanState`),
 *    jak Stym (`woundSuspension`) i kriostaza: termin rundowy i minuta zegara
 *    świata z `cpredStatEffectDeadlines`, wygaszane tymi samymi dwoma
 *    przemiataniami. Wygaszony nie znika od razu — zostaje „wyłączony” z minutą
 *    gotowości, bo godzina przerwy liczy się od włączenia.
 * 2. **Godzina przerwy liczy zegar świata**: gotowy w minucie włączenia + 1 +
 *    60. Zegar świata stoi w walce i rusza się na klik MG — tak jak każdy inny
 *    termin „na godzinę” w VTT.
 * 3. **Koszt włączenia** (decyzja MG z 05.12): poza walką nic, w walce przed
 *    własnym rzutem Inicjatywy (runda 0, spóźniony rzut) nic — i +3 wchodzi
 *    do tego rzutu; po rzucie — Akcja w swojej turze, a +3 działa od
 *    następnego rzutu Inicjatywy (następnej walki w ciągu minuty). Koszt
 *    księguje serwer (`realtime/sandevistan.ts`), ten moduł mówi tylko, czy
 *    wolno.
 * 4. **Włączony w rundzie 0 dostaje termin od rundy 1** — `cpredStatEffectDeadlines`
 *    nie stawia terminu rundowego przed rundą 1, a minuta świata w walce stoi.
 */

import { cpredWorkingCyberware } from './chromeemp.js';
import { cpredActiveChrome, type CpredChromeSheet } from './chromestats.js';
import {
  cpredStatEffectDeadlines,
  cpredStatEffectExpired,
  type CpredEffectClock,
} from './stateffects.js';
import { CPRED_MINUTE_S } from './timed.js';

/** Premia do rzutu Inicjatywy włączonego Sandevistana (s. 359). */
export const CPRED_SANDEVISTAN_BONUS = 3;
/** Czas działania po włączeniu — minuta (s. 359). */
export const CPRED_SANDEVISTAN_DURATION_S = CPRED_MINUTE_S;
/** Przerwa po zgaśnięciu — godzina zegara świata (s. 359). */
export const CPRED_SANDEVISTAN_COOLDOWN_MIN = 60;
/** Id wiersza w `CPRED_CHROME_MODS`. */
export const CPRED_SANDEVISTAN_MOD = 'sandevistan';

/** Stan Sandevistana na karcie. Pisze go wyłącznie silnik. */
export interface CpredSandevistanState {
  /** Włączony — skutek działa. Wyłączony stan trzyma tylko minutę gotowości. */
  on: boolean;
  /** Runda trwającej walki, w której gaśnie. */
  expiresAtRound?: number;
  /** Minuta zegara świata, w której gaśnie. */
  expiresAtMinute?: number;
  /** Minuta zegara świata, od której wolno włączyć go znowu. */
  readyAtMinute?: number;
}

/** Czy karta ma Sandevistana w ciele. */
export function cpredHasSandevistan(sheet: CpredChromeSheet): boolean {
  // `whileOn` wycina wyłączony dopalacz z aktywnego chromu — tu pytamy o ciało.
  return cpredActiveChrome({ cyberware: sheet.cyberware ?? [], sandevistan: { on: true } }).some(
    ({ mod }) => mod.id === CPRED_SANDEVISTAN_MOD,
  );
}

/** Etap 79g2 (G2): Sandevistan jest w ciele, ale żaden nie działa przez EMP. */
export function cpredSandevistanEmpOff(sheet: CpredChromeSheet): boolean {
  if (!sheet.empOff || !cpredHasSandevistan(sheet)) return false;
  return !cpredHasSandevistan({ ...sheet, cyberware: cpredWorkingCyberware(sheet) });
}

export type CpredSandevistanStatus =
  | { kind: 'none' }
  | { kind: 'ready' }
  /** Etap 79g2 (G2): w ciele, ale wyłączony impulsem EMP. */
  | { kind: 'emp' }
  | { kind: 'on'; expiresAtRound?: number; expiresAtMinute?: number }
  | { kind: 'cooldown'; readyAtMinute: number };

/** Co dzieje się z Sandevistanem tej karty teraz (`minutes` — zegar świata). */
export function cpredSandevistanStatus(
  sheet: CpredChromeSheet & { sandevistan?: CpredSandevistanState | null },
  minutes: number | null,
): CpredSandevistanStatus {
  if (!cpredHasSandevistan(sheet)) return { kind: 'none' };
  if (cpredSandevistanEmpOff(sheet)) return { kind: 'emp' };
  const state = sheet.sandevistan ?? null;
  if (state?.on) {
    return {
      kind: 'on',
      ...(state.expiresAtRound !== undefined ? { expiresAtRound: state.expiresAtRound } : {}),
      ...(state.expiresAtMinute !== undefined ? { expiresAtMinute: state.expiresAtMinute } : {}),
    };
  }
  const ready = state?.readyAtMinute;
  if (ready !== undefined && minutes !== null && minutes < ready) {
    return { kind: 'cooldown', readyAtMinute: ready };
  }
  return { kind: 'ready' };
}

export type CpredSandevistanProblem =
  'NO_SANDEVISTAN' | 'SANDEVISTAN_ON' | 'SANDEVISTAN_COOLDOWN' | 'SANDEVISTAN_EMP';

export const CPRED_SANDEVISTAN_PROBLEM_MESSAGES: Record<CpredSandevistanProblem, string> = {
  NO_SANDEVISTAN: 'Ta postać nie ma Sandevistana.',
  SANDEVISTAN_ON: 'Sandevistan już działa.',
  SANDEVISTAN_COOLDOWN:
    'Sandevistan odpoczywa — po minucie działania trzeba odczekać godzinę (s. 359).',
  SANDEVISTAN_EMP:
    'Sandevistan nie działa — wyłączył go impuls EMP. Wróci, gdy zejdzie status EMP.',
};

/** Odmowa włączenia albo `null`, gdy wolno. */
export function cpredSandevistanRefusal(
  sheet: CpredChromeSheet & { sandevistan?: CpredSandevistanState | null },
  minutes: number | null,
): CpredSandevistanProblem | null {
  const status = cpredSandevistanStatus(sheet, minutes);
  if (status.kind === 'none') return 'NO_SANDEVISTAN';
  // Etap 79g2 (G2): wyłączony EMP (sam albo ze Sprzęgiem) się nie włączy.
  if (status.kind === 'emp') return 'SANDEVISTAN_EMP';
  if (status.kind === 'on') return 'SANDEVISTAN_ON';
  if (status.kind === 'cooldown') return 'SANDEVISTAN_COOLDOWN';
  return null;
}

/**
 * Stan po włączeniu teraz. Runda 0 (starcie przed rundą 1) liczy się jak
 * runda 1 — inaczej termin rundowy nie stanąłby wcale (akapit 4).
 */
export function cpredSandevistanOn(clock: CpredEffectClock): CpredSandevistanState {
  const round = clock.round !== null ? Math.max(1, clock.round) : null;
  const deadlines = cpredStatEffectDeadlines({ ...clock, round }, CPRED_SANDEVISTAN_DURATION_S);
  return {
    on: true,
    ...deadlines,
    ...(clock.minutes !== null
      ? {
          readyAtMinute:
            clock.minutes +
            Math.ceil(CPRED_SANDEVISTAN_DURATION_S / CPRED_MINUTE_S) +
            CPRED_SANDEVISTAN_COOLDOWN_MIN,
        }
      : {}),
  };
}

/**
 * Przemiatanie zegara: włączony, któremu minął termin, gaśnie (zostaje
 * minuta gotowości), a zgaszony po godzinie przerwy znika z karty.
 * `undefined` — bez zmian.
 */
export function cpredSandevistanSweep(
  state: CpredSandevistanState | null,
  clock: CpredEffectClock,
): CpredSandevistanState | null | undefined {
  if (state === null) return undefined;
  if (state.on) {
    if (!cpredStatEffectExpired(state, clock)) return undefined;
    return state.readyAtMinute !== undefined
      ? { on: false, readyAtMinute: state.readyAtMinute }
      : null;
  }
  if (state.readyAtMinute === undefined) return null;
  if (clock.minutes !== null && clock.minutes >= state.readyAtMinute) return null;
  return undefined;
}

/** Stan z zapisu karty — zły zapis odpada po cichu (pisze go silnik). */
export function readCpredSandevistan(raw: unknown): CpredSandevistanState | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const int = (value: unknown) =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;
  const expiresAtRound = int(row.expiresAtRound);
  const expiresAtMinute = int(row.expiresAtMinute);
  const readyAtMinute = int(row.readyAtMinute);
  const on = row.on === true;
  if (!on && readyAtMinute === undefined) return null;
  return {
    on,
    ...(on && expiresAtRound !== undefined ? { expiresAtRound } : {}),
    ...(on && expiresAtMinute !== undefined ? { expiresAtMinute } : {}),
    ...(readyAtMinute !== undefined ? { readyAtMinute } : {}),
  };
}

/**
 * `character:sandevistan` — „Włącz” gracza albo MG; MG ma też `reset`
 * (zdejmuje stan z karty, jak „zdejmij” przy Stymie).
 */
export interface CharacterSandevistanPayload {
  characterId: string;
  action?: 'on' | 'reset';
}

export interface CharacterSandevistanAck {
  /** Włączenie kosztowało Akcję (w walce, po własnym rzucie Inicjatywy). */
  spentAction: boolean;
  /** +3 wejdzie do rzutu, który dopiero padnie w tej walce. */
  countsNow: boolean;
}
