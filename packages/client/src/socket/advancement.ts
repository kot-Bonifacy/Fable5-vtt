import type {
  AdvancementUndoProblem,
  CharacterAdvancePayload,
  CharacterRoleChangePayload,
  CharacterView,
  CharacterXpAwardPayload,
  CharacterXpAwardResult,
  CharacterXpAwardedPush,
  CharacterXpHistoryResult,
  CharacterXpUndoPayload,
  CpredAdvanceProblem,
  CpredRoleChangeProblem,
  SocketAck,
} from '@vtt/shared';
import {
  ADVANCEMENT_UNDO_PROBLEMS,
  CPRED_ADVANCE_PROBLEMS,
  CPRED_ROLE_CHANGE_PROBLEMS,
  describeXpAwardNotice,
} from '@vtt/shared';
import { animalRefusalText } from '../animal-errors.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { useNoticeStore } from '../stores/noticeStore.js';
import { flushCharacterSave } from './characters.js';
import { combatErrorText } from './combat.js';
import { emitEconomy } from './connection.js';
import { CHARACTER_AWAITING_GM_TEXT, COMBAT_LOCKED_TEXT } from './refusal-texts.js';

/** Punkty Doświadczenia, awanse i zmiana Roli. */

/**
 * Etap 29a: kupuje jeden poziom Umiejętności albo Zdolności Specjalnej.
 *
 * `flushCharacterSave` z tego samego powodu, co przy zakupie: łata czekająca
 * na debounce wylądowałaby po zapisie serwera i przywróciła licznik sprzed
 * wydatku.
 */
export function advanceCharacter(
  payload: CharacterAdvancePayload,
): Promise<SocketAck<CharacterView>> {
  flushCharacterSave(payload.characterId);
  return emitEconomy('character:advance', payload);
}

/** MG: rozdaje pulę PD po sesji — jednej postaci albo całemu stołowi. */
export function awardImprovementPoints(
  payload: CharacterXpAwardPayload,
): Promise<SocketAck<CharacterXpAwardResult>> {
  if (payload.characterId) flushCharacterSave(payload.characterId);
  return emitEconomy('character:xp-award', payload);
}

/** Gracz: PD przyznane jego postaciom, o których jeszcze nie słyszał. */
export function fetchUnseenXpAwards(): Promise<SocketAck<CharacterXpAwardedPush>> {
  return emitEconomy('character:xp-unseen', undefined);
}

/**
 * Komunikat o przyznanych PD (decyzja MG z 20.10) — jeden pasek na postać.
 * Bez tematu, bo pasek w temacie wypiera poprzedni, a dwie postacie jednego
 * gracza to dwa komunikaty; stoi do kliknięcia, bo bywa pierwszą rzeczą, jaką
 * gracz widzi po wejściu. „Rozwiń postać” otwiera kartę na panelu „Awans”.
 */
export function showXpAwards(push: CharacterXpAwardedPush): void {
  for (const notice of push.awards) {
    useNoticeStore.getState().show({
      tone: 'info',
      title: 'Punkty Doświadczenia',
      text: describeXpAwardNotice(notice),
      topic: null,
      lifetime: null,
      actions: [
        {
          label: 'Rozwiń postać',
          title: 'Otwiera kartę postaci na panelu „Awans”, gdzie wydaje się PD',
          run: () => useCharacterStore.getState().focusPanel(notice.characterId, 'bio', 'advance'),
        },
      ],
    });
  }
}

/** Rejestr awansów jednej karty — od najnowszego. */
export function fetchAdvancementHistory(
  characterId: string,
): Promise<SocketAck<CharacterXpHistoryResult>> {
  return emitEconomy('character:xp-history', { characterId });
}

/**
 * MG: cofa jeden wpis rejestru awansów (zlecenie MG z 24.10) — poziom wraca,
 * PD wracają do puli albo z niej schodzą. `flushCharacterSave` z tego samego
 * powodu, co przy awansie.
 */
export function undoAdvancement(
  payload: CharacterXpUndoPayload,
): Promise<SocketAck<CharacterView>> {
  flushCharacterSave(payload.characterId);
  return emitEconomy('character:xp-undo', payload);
}

/** Polskie zdania dla odmów, które potrafi zwrócić `character:advance`. */
export function advanceErrorText(code: string): string {
  const animal = animalRefusalText(code);
  if (animal) return animal;
  if (code === 'COMBAT_LOCKED') return COMBAT_LOCKED_TEXT;
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  if (code === 'ENTRY_NOT_FOUND') return 'Tego wpisu nie ma już w rejestrze.';
  if (code in CPRED_ADVANCE_PROBLEMS) {
    return CPRED_ADVANCE_PROBLEMS[code as CpredAdvanceProblem];
  }
  if (code in ADVANCEMENT_UNDO_PROBLEMS) {
    return ADVANCEMENT_UNDO_PROBLEMS[code as AdvancementUndoProblem];
  }
  return combatErrorText(code);
}

/**
 * Etap 29b: postać bierze na siebie inną Rolę (s. 143).
 *
 * `flushCharacterSave` z tego samego powodu, co przy awansie: łata czekająca
 * na debounce wylądowałaby po zapisie serwera i przywróciła starą Rolę.
 */
export function changeCharacterRole(
  payload: CharacterRoleChangePayload,
): Promise<SocketAck<CharacterView>> {
  flushCharacterSave(payload.characterId);
  return emitEconomy('character:role-change', payload);
}

/** Polskie zdania dla odmów, które potrafi zwrócić `character:role-change`. */
export function roleChangeErrorText(code: string): string {
  const animal = animalRefusalText(code);
  if (animal) return animal;
  if (code === 'COMBAT_LOCKED') return COMBAT_LOCKED_TEXT;
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  if (code in CPRED_ROLE_CHANGE_PROBLEMS) {
    return CPRED_ROLE_CHANGE_PROBLEMS[code as CpredRoleChangeProblem];
  }
  return combatErrorText(code);
}
