/**
 * Zdania odmów klienta gniazda (etapy 92b i 92c). Każdy obszar trzyma tabelę
 * kod → zdanie obok swoich wysyłek; tu stoją zdania wspólne i samo szukanie.
 * Czego obszar nie zna, oddaje niższemu (`combatErrorText`, `inventoryErrorText`…)
 * albo mówi zdaniem domyślnym z kodem.
 */

/**
 * A player's character fresh from the creator, before the GM's „Przyjmij do
 * gry" (decyzja MG z 24.09): the sheet is for looking at, nothing on it works.
 */
export const CHARACTER_AWAITING_GM_TEXT =
  'Ta postać czeka na zatwierdzenie MG — do tego czasu karta jest tylko do podglądu.';

/**
 * Zlecenie MG z 21.10.2026: póki na aktywnej scenie trwa walka (od „Załóż starcie”),
 * gracz nie rozwija postaci, nie robi zakupów i nie prosi o wszczep.
 */
export const COMBAT_LOCKED_TEXT =
  'W trakcie walki nie rozwiniesz postaci ani nie zrobisz zakupów — poczekaj na koniec starcia.';

/** Kod odmowy → zdanie dla człowieka. */
export type RefusalTable = Readonly<Record<string, string>>;

/**
 * Zdania, które kilka obszarów mówi słowo w słowo. Kod z innym zdaniem
 * w jednym obszarze (`FORBIDDEN` ma ich kilkanaście) stoi w tabeli obszaru.
 */
const COMMON_REFUSALS = {
  CHARACTER_AWAITING_GM: CHARACTER_AWAITING_GM_TEXT,
  COMBAT_LOCKED: COMBAT_LOCKED_TEXT,
  CHARACTER_NOT_FOUND: 'Nie ma takiej postaci w tej kampanii.',
  UNKNOWN_SKILL: 'Nieznana umiejętność — odśwież stronę.',
  UNKNOWN_STAT: 'Nieznana cecha — odśwież stronę.',
  CALL_NOT_FOUND: 'Nie znalazłem tego wezwania na czacie.',
  CALL_CLOSED: 'To wezwanie jest już rozliczone albo odwołane.',
  ENTRY_NOT_FOUND: 'Nie znalazłem tego wpisu w kompendium.',
  AMMO_CALIBRE_REQUIRED: 'Wybierz kaliber — amunicję kupuje się do konkretnej broni.',
  AMMO_MISMATCH: 'Ten nabój nie pasuje do wybranego kalibru.',
  ATTACKER_NOT_ON_SCENE: 'Ta postać nie ma tokenu na tej scenie.',
  BODY_SLOT_MISMATCH:
    'Ten wszczep nie pasuje do tego miejsca na ciele — np. wszczep do ręki nie wejdzie w nogę.',
  NOT_ON_SCENE: 'Twoja figura nie stoi na tej scenie.',
  OFFLINE: 'Brak połączenia z serwerem.',
  NOT_CONNECTED: 'Brak połączenia z serwerem.',
  BACKUP_CANNOT_DODGE: 'Funkcjonariusze Wsparcia nie mogą Unikać pocisków.',
  DODGE_BLOCKED: 'W tym stanie nie można Unikać.',
  VEHICLE_NOT_FOUND: 'Tego pojazdu już nie ma.',
} as const satisfies RefusalTable;

/**
 * Wskazane kody ze wspólnej tabeli — do rozłożenia w tabeli obszaru. Obszar
 * wymienia je z nazwy, bo kod, którego nie zna, ma u niego paść na zdanie
 * domyślne, a nie na przypadkiem pasujące wspólne.
 */
export function common(...codes: (keyof typeof COMMON_REFUSALS)[]): RefusalTable {
  return Object.fromEntries(codes.map((code) => [code, COMMON_REFUSALS[code]]));
}

/** Zdanie z pierwszej tabeli, która zna ten kod; `undefined`, gdy żadna. */
export function refusalText(
  code: string | undefined,
  ...tables: readonly RefusalTable[]
): string | undefined {
  if (code === undefined) return undefined;
  return tables.find((table) => Object.hasOwn(table, code))?.[code];
}
