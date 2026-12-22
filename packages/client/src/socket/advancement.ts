import type {
  CharacterAdvancePayload,
  CharacterRoleChangePayload,
  CharacterView,
  CharacterXpAwardPayload,
  CharacterXpAwardResult,
  CharacterXpAwardedPush,
  CharacterXpHistoryResult,
  CharacterXpUndoPayload,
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
import type { RefusalTable } from './refusal-texts.js';
import { common, refusalText } from './refusal-texts.js';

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

const ADVANCE_REFUSALS: RefusalTable = {
  ...common('COMBAT_LOCKED', 'CHARACTER_AWAITING_GM'),
  ENTRY_NOT_FOUND: 'Tego wpisu nie ma już w rejestrze.',
};

/** Polskie zdania dla odmów, które potrafi zwrócić `character:advance`. */
export function advanceErrorText(code: string): string {
  return (
    animalRefusalText(code) ??
    refusalText(code, ADVANCE_REFUSALS, CPRED_ADVANCE_PROBLEMS, ADVANCEMENT_UNDO_PROBLEMS) ??
    combatErrorText(code)
  );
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

const ROLE_CHANGE_REFUSALS: RefusalTable = common('COMBAT_LOCKED', 'CHARACTER_AWAITING_GM');

/** Polskie zdania dla odmów, które potrafi zwrócić `character:role-change`. */
export function roleChangeErrorText(code: string): string {
  return (
    animalRefusalText(code) ??
    refusalText(code, ROLE_CHANGE_REFUSALS, CPRED_ROLE_CHANGE_PROBLEMS) ??
    combatErrorText(code)
  );
}
