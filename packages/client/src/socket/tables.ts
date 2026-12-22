import type {
  RandomTableListPayload,
  RandomTableRollPayload,
  RandomTableUpsertPayload,
  RandomTableView,
  SocketAck,
} from '@vtt/shared';
import { useTableStore } from '../stores/tableStore.js';
import { emitSceneAck, emitTableAck, socket } from './connection.js';
import { CHARACTER_AWAITING_GM_TEXT } from './refusal-texts.js';

/** Tabele losowe MG. */

/** Polskie komunikaty odmowy przy wystawianiu wezwania do Testu (etap 32). */
/**
 * Odmowy tabel losowych (etap 34). `INVALID_TABLE:` niesie gotowe zdanie
 * z `validateRandomTable` — walidator i formularz mówią to samo tym samym
 * zdaniem, więc klient go **nie tłumaczy**, tylko pokazuje.
 */
export function randomTableErrorText(code: string): string {
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  if (code.startsWith('INVALID_TABLE:')) {
    const message = code.slice('INVALID_TABLE:'.length).trim();
    return message.length > 0 ? message : 'Tabela ma błąd — sprawdź zakresy wierszy.';
  }
  switch (code) {
    case 'TABLE_NOT_FOUND':
      return 'Nie ma takiej tabeli w tej kampanii.';
    case 'SUBTABLE_NOT_FOUND':
      return 'Wskazana tabela podrzutu już nie istnieje — odśwież zakładkę.';
    case 'TABLE_EMPTY':
      return 'Ta tabela nie ma wierszy, z których dałoby się losować.';
    case 'MESSAGE_NOT_FOUND':
      return 'Nie znalazłem tego losowania na czacie.';
    case 'ALREADY_SHOWN':
      return 'Ten wynik jest już pokazany stołowi.';
    case 'TABLE_MISSING_NAME':
      return 'Podaj nazwę tabeli: /tab <nazwa>.';
    case 'FORBIDDEN':
      return 'Tabele losowe są narzędziem MG.';
    default:
      return `Błąd tabeli: ${code}`;
  }
}

/** Tabele losowe (34). Wołane przy wejściu w zakładkę, nie w `state:sync`. */
export function fetchRandomTables(): Promise<RandomTableListPayload | null> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve(null);
      return;
    }
    socket.emit('table:list', (ack: SocketAck<RandomTableListPayload>) => {
      if (ack.ok && ack.data) useTableStore.getState().replaceAll(ack.data.tables);
      resolve(ack.ok ? (ack.data ?? null) : null);
    });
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
