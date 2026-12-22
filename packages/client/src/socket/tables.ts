import type {
  RandomTableListPayload,
  RandomTableRollPayload,
  RandomTableUpsertPayload,
  RandomTableView,
} from '@vtt/shared';
import { useTableStore } from '../stores/tableStore.js';
import { emitSceneAck, emitTableAck, fetchInto } from './connection.js';
import type { RefusalTable } from './refusal-texts.js';
import { common, refusalText } from './refusal-texts.js';

/** Tabele losowe MG. */

const RANDOM_TABLE_REFUSALS: RefusalTable = {
  ...common('CHARACTER_AWAITING_GM'),
  TABLE_NOT_FOUND: 'Nie ma takiej tabeli w tej kampanii.',
  SUBTABLE_NOT_FOUND: 'Wskazana tabela podrzutu już nie istnieje — odśwież zakładkę.',
  TABLE_EMPTY: 'Ta tabela nie ma wierszy, z których dałoby się losować.',
  MESSAGE_NOT_FOUND: 'Nie znalazłem tego losowania na czacie.',
  ALREADY_SHOWN: 'Ten wynik jest już pokazany stołowi.',
  TABLE_MISSING_NAME: 'Podaj nazwę tabeli: /tab <nazwa>.',
  FORBIDDEN: 'Tabele losowe są narzędziem MG.',
};

/**
 * Odmowy tabel losowych (etap 34). `INVALID_TABLE:` niesie gotowe zdanie
 * z `validateRandomTable` — walidator i formularz mówią to samo tym samym
 * zdaniem, więc klient go **nie tłumaczy**, tylko pokazuje.
 */
export function randomTableErrorText(code: string): string {
  if (code.startsWith('INVALID_TABLE:')) {
    const message = code.slice('INVALID_TABLE:'.length).trim();
    return message.length > 0 ? message : 'Tabela ma błąd — sprawdź zakresy wierszy.';
  }
  return refusalText(code, RANDOM_TABLE_REFUSALS) ?? `Błąd tabeli: ${code}`;
}

/** Tabele losowe (34). Wołane przy wejściu w zakładkę, nie w `state:sync`. */
export function fetchRandomTables(): Promise<RandomTableListPayload | null> {
  return fetchInto<RandomTableListPayload>('table:list', (data) => {
    useTableStore.getState().replaceAll(data.tables);
  });
}

export const saveRandomTable = (payload: RandomTableUpsertPayload) =>
  emitTableAck<RandomTableView>('table:upsert', payload);

export const deleteRandomTable = (id: string) => emitTableAck('table:delete', { id });

/**
 * Losowanie z tabeli. **Nie dotyka `rollStore`** — i to jest cała treść tego
 * etapu po stronie klienta: rzut wzięty do ręki w oknie postaci i czekające
 * wezwanie do Testu mają przeżyć dowolną liczbę kliknięć „Losuj".
 */
export const rollRandomTableNow = (payload: RandomTableRollPayload) =>
  emitSceneAck('table:roll', payload);

/** „Pokaż stołowi" — dokłada publiczny wiersz z tym samym wynikiem. */
export const showRandomTableRoll = (messageId: number) => emitSceneAck('table:show', { messageId });
