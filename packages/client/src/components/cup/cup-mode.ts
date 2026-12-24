import { cpredRollTakesLuck, type CheckCallEntry } from '@vtt/shared';
import type { EvasionCall } from '../../attack-evasion-call.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import type {
  PendingAttack,
  PendingCreation,
  PendingDirect,
  PendingEvasion,
  PendingFacedown,
  PendingGrapple,
  PendingInitiative,
  PendingRoll,
} from '../../stores/rollStore.js';
import { useRollStore } from '../../stores/rollStore.js';

export type CupMode =
  | { kind: 'fun' }
  | { kind: 'roll'; visibility: 'public' | 'gm'; notation: string }
  /**
   * `/tab <nazwa>` w polu czatu (etap 34). Stoi na **tym samym szczeblu, co
   * `roll`** — na samym dole drabinki — więc nie odbiera pierwszeństwa ani
   * załadowanemu rzutowi, ani wezwaniu; samo losowanie i tak wykonuje serwer.
   */
  | { kind: 'randtable'; tableName: string }
  | { kind: 'sheet'; pending: PendingRoll }
  | { kind: 'initiative'; pending: PendingInitiative }
  | { kind: 'attack'; pending: PendingAttack }
  | { kind: 'evasion'; pending: PendingEvasion }
  | { kind: 'grapple'; pending: PendingGrapple }
  | { kind: 'facedown'; pending: PendingFacedown }
  | { kind: 'creation'; pending: PendingCreation }
  /** Rzut z własnym zdarzeniem (`PendingDirect`): Sieć, targ, farmaceutyki. */
  | { kind: 'direct'; pending: PendingDirect }
  /**
   * Wezwanie MG czekające na tego gracza (etap 32). Od 25.11 (MG) bez okna
   * rzutu: chwyt od razu potrząsa, Szczęście nastawia się w menu kubka przed
   * chwytem (jak przy ataku i Wyścigu), a suma stoi na etykiecie kubka.
   * Modyfikator i widoczność i tak wybrał MG.
   */
  | { kind: 'call'; messageId: number; entry: CheckCallEntry }
  /**
   * Trafienie czeka na rzut obrażeń (14.10, MG) — po rzucie na trafienie
   * i decyzji o Uniku kubek strzelca sam woła. Bez okna: obrażenia nie mają
   * Szczęścia ani modyfikatora, więc chwyt od razu potrząsa kubkiem, a `Esc`
   * odkłada wezwanie (wraca guzikiem „Na kubek" na karcie ataku).
   */
  | { kind: 'damage'; messageId: number; pending: PendingRoll }
  /**
   * Trafienie czeka na Unik obrońcy (17.10, MG) — kubek obrońcy woła sam,
   * jak kubek strzelca przy obrażeniach. Chwyt od razu potrząsa (Unik nie ma
   * okna), `Esc` odkłada tylko kubek: wezwanie nad nim (`EvasionPrompt`) stoi,
   * dopóki serwer czeka.
   */
  | { kind: 'dodge'; call: EvasionCall };

/**
 * Karta, której Szczęście ten rzut może wydać — albo null, gdy rzut go nie
 * przyjmuje (22.10.2026, decyzja MG: jeden licznik na kubku zamiast okna przed
 * każdym atakiem i Unikiem). Tylko Testy: obrażeń, Rzutu przeciw śmierci,
 * Rzetelności, inicjatywy i kreatora Szczęście nie dotyczy. Figura bez karty
 * puli nie ma.
 */
export function luckSheetOf(mode: CupMode): string | null {
  switch (mode.kind) {
    case 'sheet':
      return mode.pending.characterId && cpredRollTakesLuck(mode.pending.request.kind)
        ? mode.pending.characterId
        : null;
    case 'attack':
      return mode.pending.characterId ?? null;
    case 'evasion':
    case 'grapple':
    case 'facedown':
    case 'direct':
      return mode.pending.characterId;
    case 'dodge':
      return mode.call.pending.characterId;
    case 'call':
      return mode.entry.characterId;
    default:
      return null;
  }
}

/** Czemu w menu kubka nie da się nastawić Szczęścia; null — można. */
export function luckOffReason(
  mode: CupMode,
  luckSheet: string | null,
  luckPool: number,
): string | null {
  if (luckSheet) return luckPool > 0 ? null : 'Pula Szczęścia tej postaci jest pusta.';
  if (mode.kind === 'fun') return 'Najpierw załaduj rzut.';
  return 'Ten rzut nie przyjmuje Szczęścia.';
}

/** Ile Szczęścia z licznika kubka naprawdę leci z tym rzutem — nie więcej niż pula. */
export function luckForThrow(mode: CupMode): number {
  const sheetId = luckSheetOf(mode);
  if (!sheetId) return 0;
  const pool = useCharacterStore.getState().characters[sheetId]?.data.luckCurrent ?? 0;
  return Math.max(0, Math.min(useRollStore.getState().cupLuck, pool));
}
