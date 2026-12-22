import type {
  CpredCreationDraft,
  CpredStatId,
  CreationDraftPeek,
  CreationDraftView,
  CreationFinishPayload,
  CreationFinishResult,
  CreationPatchPayload,
  CreationPermitRow,
  CreationPermitState,
  CreationRandomNpcResult,
  CreationRankDraft,
  CreationTerms,
  RollGesture,
  SocketAck,
} from '@vtt/shared';
import { clampShopTier, creationShopRefusalText } from '@vtt/shared';
import { rollPresentation } from '../roll-presentation.js';
import { socket } from './connection.js';
import type { RefusalTable } from './refusal-texts.js';
import { common, refusalText } from './refusal-texts.js';

// ─────────────────────────── kreator postaci (25a) ───────────────────────────

/** Creator writes must not wait forever or buffer a stale intent while offline. */
function emitCreationAck<T = undefined>(event: string, payload: unknown): Promise<SocketAck<T>> {
  return new Promise((resolve) => {
    if (!socket?.connected) {
      resolve({ ok: false, error: 'NOT_CONNECTED' });
      return;
    }
    socket.timeout(10000).emit(event, payload, (error: Error | null, ack: SocketAck<T>) => {
      rollPresentation.deliver(() =>
        resolve(error ? { ok: false, error: 'CREATION_TIMEOUT' } : ack),
      );
    });
  });
}

export const listCreationRanks = () =>
  emitCreationAck<CreationRankDraft[]>('creation:ranks', undefined);
/** The header of my own draft, or null — what „Wznów szkic…" is built from. */
export const peekCreation = () =>
  emitCreationAck<CreationDraftPeek | null>('creation:peek', undefined);
export const setCreationRank = (draftId: string, statRankId: string) =>
  emitCreationAck('creation:set-rank', { draftId, statRankId });

type CreationDraft = CreationDraftView<CpredCreationDraft>;

/** Opens the wizard; returns the stored draft, or a fresh one. */
export const startCreation = () => emitCreationAck<CreationDraft>('creation:start', undefined);

export const patchCreation = (
  patch: Record<string, unknown>,
  guard: Omit<CreationPatchPayload, 'patch'> = {},
) => emitCreationAck<CreationDraft>('creation:patch', { patch, ...guard });

/**
 * One 1d10 for one stat, rolled by the server against the Role's template —
 * from the dice cup, with its gesture. Without `statId` it is the GM's plain
 * button: every stat still missing, no cup (the server refuses it a player).
 */
export const rollCreationStats = (statId?: CpredStatId, gesture?: RollGesture) =>
  emitCreationAck<CreationDraft>('creation:roll', { statId, gesture });

/**
 * Rolls one Lifepath table from the cup (stage 25b); many at once only for the
 * GM's plain button. `index` picks the friend / enemy / tragic love the row
 * belongs to and is ignored by the tables that fill a field of their own.
 */
export const rollCreationLifepath = (tableIds: string[], index?: number, gesture?: RollGesture) =>
  emitCreationAck<CreationDraft>('creation:lifepath-roll', { tableIds, index, gesture });

/** „Rzuć 1k10 i odejmij 7" — how many friends, enemies or tragic loves. */
export const rollCreationLifepathCount = (group: string, gesture?: RollGesture) =>
  emitCreationAck<CreationDraft>('creation:lifepath-count', { group, gesture });

/** Where my consent to a new character stands (24.09). */
export const creationPermitState = () =>
  emitCreationAck<CreationPermitState>('creation:permit-state', undefined);
/** „Poproś MG o stworzenie postaci" — or, with `cancel`, taking the request back. */
export const requestCreation = (cancel = false) =>
  emitCreationAck<CreationPermitState>('creation:request', cancel ? { cancel: true } : undefined);
/** „Rozumiem, zaczynam" under the creation rules. */
export const acceptCreationRules = () =>
  emitCreationAck<CreationPermitState>('creation:accept-rules', undefined);
/**
 * The GM's answer to a request — with the terms when agreeing (24.09) — or
 * taking back a consent not used yet.
 */
export const answerCreationRequest = (userId: string, grant: boolean, terms?: CreationTerms) =>
  emitCreationAck('creation:permit', { userId, grant, terms });
/** New terms for a player's draft already being built. */
export const setCreationTerms = (draftId: string, terms: CreationTerms) =>
  emitCreationAck('creation:terms', { draftId, terms });
export const listCreationPermits = () =>
  emitCreationAck<CreationPermitRow[]>('creation:permits', undefined);
/** The GM throws away a player's draft — the only way a player's creation starts over. */
export const discardPlayerDraft = (draftId: string) =>
  emitCreationAck('creation:discard-player', { draftId });

/** The GM's „Pozwól przerzucić" — the dice off one stat of a draft, or all of them. */
export const rerollCreationStats = (draftId: string, statId?: CpredStatId) =>
  emitCreationAck('creation:reroll', { draftId, statId });

/**
 * One item into or out of the wizard's basket (stage 25c). A delta rather than
 * a quantity: two quick clicks on „+" must not race each other onto the same
 * total, and the server is the one holding the prices anyway.
 */
export const buyCreationItem = (entryId: string, delta: 1 | -1, weaponTypeId?: string) =>
  emitCreationAck<CreationDraft>('creation:buy', {
    entryId,
    delta,
    // Etap 46c: kaliber amunicji (typ broni); przy reszcie wpisów go nie ma.
    ...(weaponTypeId ? { weaponTypeId } : {}),
  });

export const finishCreation = (payload: CreationFinishPayload = {}) =>
  emitCreationAck<CreationFinishResult>('creation:finish', payload);

export const discardCreation = (draftId?: string) =>
  emitCreationAck('creation:discard', { draftId });

const CREATION_REFUSALS: RefusalTable = {
  ...common(
    'COMBAT_LOCKED',
    'CHARACTER_AWAITING_GM',
    'AMMO_CALIBRE_REQUIRED',
    'AMMO_MISMATCH',
    'ENTRY_NOT_FOUND',
  ),
  CREATION_SAVE_PENDING: 'Najpierw ponów zapis oczekujących zmian.',
  DRAFT_CHANGED:
    'Szkic zmienił się w innym oknie lub na serwerze. Wczytaj zapis serwera przed kolejną edycją; oczekujące zmiany nie zostały nadpisane.',
  CREATION_RANK_PENDING: 'MG musi ustalić Rangę Postaci dla tego szkicu.',
  FORBIDDEN: 'Rangę Postaci ustala wyłącznie MG.',
  NOT_CONNECTED: 'Brak połączenia. Zmiana nie została wysłana. Połącz się ponownie i ponów zapis.',
  CREATION_TIMEOUT:
    'Brak potwierdzenia zapisu. Serwer mógł go wykonać. Ponów zapis pól lub zakończenie; przed ponownym zakupem lub rzutem odśwież szkic.',
  CREATION_DATA_MISSING: 'Brak danych tworzenia postaci — kreator nie ma z czego czytać tabel.',
  DRAFT_NOT_FOUND: 'Szkic postaci przepadł. Otwórz kreator jeszcze raz.',
  PORTRAIT_TAKEN: 'Ten portret jest już zajęty. Wybierz inny z galerii.',
  PORTRAIT_NOT_AVAILABLE: 'Ten portret nie jest już dostępny w galerii MG.',
  METHOD_DOES_NOT_ROLL: 'Ta metoda nie losuje Cech — Kompletny Pakiet je kupuje.',
  ROLE_NOT_CHOSEN: 'Najpierw wybierz Rolę.',
  ROLE_HAS_NO_TEMPLATE: 'Ta Rola nie ma w danych szablonu Cech — wybierz Kompletny Pakiet.',
  STAT_ALREADY_ROLLED: 'Ta Cecha jest już wylosowana. Przerzut może pozwolić tylko MG.',
  STATS_ALREADY_ROLLED: 'Wszystkie Cechy są już wylosowane.',
  CREATION_NOT_PERMITTED:
    'Nową postać tworzy się za zgodą MG — najpierw poproś o nią w zakładce „Postacie”.',
  CREATION_RULES_PENDING:
    'Najpierw przeczytaj zasady tworzenia postaci i kliknij „Rozumiem, zaczynam”.',
  DRAFT_EXISTS: 'Ten gracz ma już szkic postaci — zgoda jest w użyciu.',
  BAD_TERMS: 'Warunki zgody są niepełne: metoda, Ranga Postaci i pula umiejętności (1–300).',
  NO_REQUEST: 'Ten gracz nie prosi teraz o kreator.',
  NOTHING_TO_REROLL: 'Tu nie ma czego przerzucać — ta Cecha nie jest jeszcze wylosowana.',
  CREATION_INCOMPLETE: 'Postać nie jest jeszcze gotowa — sprawdź listę braków.',
  INVALID_NAME: 'Nieprawidłowe imię postaci (1–64 znaki).',
  INVALID_DATA: 'Serwer odrzucił tę zmianę.',
  OWNER_NOT_FOUND: 'Wybrany gracz nie należy do kampanii.',
  LIFEPATH_TABLE_UNKNOWN: 'Nie znam tej tabeli Ścieżki Życia — sprawdź, czy Rola się nie zmieniła.',
  LIFEPATH_TARGET_UNKNOWN:
    'Nie ma takiego wiersza — najpierw rzuć, ilu masz przyjaciół, wrogów albo miłości.',
  LIFEPATH_ROLL_MISSED:
    'Wynik kości nie trafił w żaden wiersz tabeli — dane Ścieżki Życia są niepełne.',
  NOT_ENOUGH_EDDIES: 'Za mało startowych eurodolców na ten zakup.',
  NO_PRICE: 'Ten wpis nie ma ceny — uzupełnij ją w kompendium.',
  CATALOG_CLOSED: 'MG zamknął zakupy z katalogu — kupisz u handlarza.',
  NOT_PURCHASABLE: 'Tego się w kreatorze nie kupuje: cyborgizacje instaluje się z karty wpisu.',
  TOO_MANY_ROWS: 'Więcej sztuk tego przedmiotu kreator nie przyjmie.',
};

export function creationErrorText(code: string | undefined): string {
  if (code === undefined) return 'Nieznany błąd kreatora.';
  // „CREATION_SHOP_LOCKED:2:1" — the item's level and whether it is a tool of
  // the draft's Role (naprawa 3b); the creator has its own shelf, not the
  // campaign's, so the sentence says that shelf's rule.
  if (code.startsWith('CREATION_SHOP_LOCKED')) {
    const [, entryTier, roleTool] = code.split(':');
    return `Poza sklepem kreatora. ${creationShopRefusalText(
      clampShopTier(Number(entryTier)),
      roleTool === '1',
    )}`;
  }
  return refusalText(code, CREATION_REFUSALS) ?? `Błąd kreatora: ${code}`;
}

/**
 * „🎲 Losuj z Roli” w oknie „Nowa postać” (etap 49b): serwer rzuca 1k10 na
 * wiersz Cech i oddaje statblok; formularz wypełnia się po animacji kości.
 */
export const rollRandomNpc = (roleId: string) =>
  emitCreationAck<CreationRandomNpcResult>('creation:random-npc', { roleId });
