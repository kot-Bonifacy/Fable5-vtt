import { checkCallTargetText, cpredSheetInitiative, type CheckCallEntry } from '@vtt/shared';
import { isChaseRaceCall, planCall } from '../../cup-calls.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import type {
  PendingAttack,
  PendingDirect,
  PendingInitiative,
  PendingRoll,
} from '../../stores/rollStore.js';
import { useTokenStore } from '../../stores/tokenStore.js';

/**
 * Cup label for a loaded sheet check, e.g. `Percepcja (INT) +11`. The total
 * follows the cup's Luck counter, not what the dialog loaded.
 */
export function sheetLabel(pending: PendingRoll, luck: number): string {
  const total = pending.modifierTotal - (pending.request.luckSpent ?? 0) + luck;
  // Wezwanie MG (etap 32): na kubku ma stać, przeciw czemu lecą kości — próg
  // jest połową tej decyzji, a gracz trzyma kubek nad stołem, nie kartę czatu.
  if (pending.call) {
    const sign = total < 0 ? '−' : '+';
    const against =
      pending.call.opponentBonus !== undefined
        ? 'przeciwstawny'
        : pending.call.dv !== undefined
          ? `PT ${pending.call.dv}`
          : '';
    return `${pending.title} ${sign}${Math.abs(total)}${against ? ` · ${against}` : ''}`;
  }
  // Damage rolls and Death Saves carry no running modifier — their title
  // already says everything („Zgrzyt-9 — obrażenia (Głowa)").
  if (pending.kind === 'damage' || pending.kind === 'deathSave') return pending.title;
  // Stabilizing names its target, not its modifier — the PT is the server's.
  if (pending.kind === 'stabilize') return pending.title;
  const sign = total < 0 ? '−' : '+';
  return `${pending.title} ${sign}${Math.abs(total)}`;
}

/**
 * Napis ataku na kubku: „PT 20 · przez barierę · +13 (cel w półmroku −1)”. Broń,
 * cel i odległość stoją tylko w dymku (decyzja MG z 16.12) — gracz sam je przed
 * chwilą wybrał. Ciemność stoi z nazwy, bo zależy od miejsca celu i widać
 * ją tylko tutaj; resztę składników wypisuje karta rzutu.
 */
export function attackLabel(pending: PendingAttack, luck: number): string {
  const total = pending.modifierTotal + luck;
  const dark = pending.darkness
    ? ` (${pending.darkness.label.toLowerCase()} −${Math.abs(pending.darkness.value)})`
    : '';
  return [...pending.terms, `${total < 0 ? '−' : '+'}${Math.abs(total)}${dark}`].join(' · ');
}

/** Napis rzutu z własnym zdarzeniem; z sumą, gdy wołający ją podał (nie Sieć). */
export function directLabel(pending: PendingDirect, luck: number): string {
  if (pending.modifierTotal === undefined) return pending.title;
  const total = pending.modifierTotal + luck;
  return `${pending.title} ${total < 0 ? '−' : '+'}${Math.abs(total)}`;
}

/**
 * Etykieta czekającego wezwania, np. `Wezwanie: Percepcja (INT) +11 · PT 15`.
 * Suma z Szczęściem z licznika kubka — tak jak na kubku załadowanym z karty.
 */
export function callLabel(entry: CheckCallEntry, luck = 0): string {
  // Wyścig nie ma progu — tylko słaby kierowca rzuca też na PT 10 (panowanie nad autem).
  if (isChaseRaceCall(entry)) {
    return `Wyścig: ${entry.rollLabel}${entry.dv !== undefined ? ` · PT ${entry.dv}` : ''}`;
  }
  const total = planCall(entry)?.modifierTotal;
  const bonus =
    total === undefined ? '' : ` ${total + luck < 0 ? '−' : '+'}${Math.abs(total + luck)}`;
  return `Wezwanie: ${entry.rollLabel}${bonus} · ${checkCallTargetText(entry)}`;
}

/**
 * Modyfikator inicjatywy z karty figury — liczony przy każdym rysowaniu, bo
 * kubek ładuje się zaraz po dopisaniu do walki, często zanim karta dojdzie.
 * `null` = karta jeszcze w drodze (etykieta bez liczby, zamiast kłamliwego
 * „+0”); statysta bez karty rzuca z 0, tak jak liczy serwer.
 */
export function initiativeCupModifier(
  pending: PendingInitiative,
  tokens: ReturnType<typeof useTokenStore.getState>['tokens'],
  characters: ReturnType<typeof useCharacterStore.getState>['characters'],
  registry: ReturnType<typeof useCharacterStore.getState>['registry'],
): number | null {
  if (!pending.tokenId) return 0;
  const token = tokens[pending.tokenId];
  if (!token) return null;
  if (!token.characterId) return 0;
  const character = characters[token.characterId];
  return character ? cpredSheetInitiative(character.data, registry).modifier : null;
}

/** Cup label for a loaded initiative roll, e.g. `Inicjatywa +8`. */
export function initiativeLabel(modifier: number | null): string {
  if (modifier === null) return 'Inicjatywa';
  const sign = modifier < 0 ? '−' : '+';
  return `Inicjatywa ${sign}${Math.abs(modifier)}`;
}
