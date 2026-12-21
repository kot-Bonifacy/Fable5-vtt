/**
 * AI właściciela (etap 44d): prośba MG o dostęp, zgoda właściciela, przełącznik
 * „Udostępniam AI” i dzierżawa AI przez jedną sesję naraz.
 *
 * Zgoda jest per konto MG i obejmuje wszystkie jego kampanie (decyzja MG
 * z 03.10). Przełącznik i dzierżawa żyją w pamięci serwera — tu są tylko
 * kształty, które jadą do klienta.
 *
 * Obok stałej zgody jest wybór administratora na jedną sesję (etap 90,
 * `Campaign.aiSession`): „Włącz AI” działa bez zgody i bez przełącznika,
 * „Wyłącz AI” wygrywa z oboma. Znika z końcem sesji.
 */

/** Wybór administratora dla trwającej sesji; brak — decyduje zgoda i przełącznik. */
export type AiSessionChoice = 'on' | 'off';

export function isAiSessionChoice(value: unknown): value is AiSessionChoice {
  return value === 'on' || value === 'off';
}

/** Stan prośby konta MG; `none` — nigdy nie prosił. */
export type AiAccessStatus = 'none' | 'requested' | 'granted' | 'rejected' | 'revoked';

export function isAiAccessStatus(value: unknown): value is AiAccessStatus {
  return (
    value === 'none' ||
    value === 'requested' ||
    value === 'granted' ||
    value === 'rejected' ||
    value === 'revoked'
  );
}

/** Prośba widziana przez MG, który ją wysłał (`GET /api/ai-access`, push `ai-access:mine`). */
export interface AiAccessView {
  status: AiAccessStatus;
  requestedAt: string | null;
  decidedAt: string | null;
}

/**
 * Na ile godzin właściciel udostępnia AI (decyzja MG z 29.10) — zamiast
 * obecności z 2 min karencji, która gasiła AI zaraz po zamknięciu karty panelu.
 */
export const AI_SHARING_HOURS = [2, 4, 8, 24] as const;
export type AiSharingHours = (typeof AI_SHARING_HOURS)[number];
export const AI_SHARING_DEFAULT_HOURS: AiSharingHours = 4;

export function isAiSharingHours(value: unknown): value is AiSharingHours {
  return AI_SHARING_HOURS.includes(value as AiSharingHours);
}

/** Decyzja właściciela w panelu: „Zatwierdź”, „Odrzuć”, „Cofnij”. */
export type AiAccessDecision = 'grant' | 'reject' | 'revoke';

/** Wiersz prośby w panelu właściciela. */
export interface OwnerAiRequest {
  userId: string;
  login: string;
  status: Exclude<AiAccessStatus, 'none'>;
  requestedAt: string | null;
  decidedAt: string | null;
}

/** Kto trzyma AI (dzierżawa) — panel właściciela. */
export interface AiLeaseView {
  campaignId: string;
  campaignName: string;
  gmLogin: string;
  /** Kampania z konta MG właściciela. */
  own: boolean;
}

/** „Lokalny model” w panelu administratora (`GET /api/admin/ai`, push `ai-access:owner`). */
export interface OwnerAiState {
  /** „Udostępniam AI” do tej chwili (ISO) albo null — w pamięci serwera, restart wyłącza. */
  sharingUntil: string | null;
  /** Okres wybrany przy włączeniu; null — wyłączone. */
  sharingHours: AiSharingHours | null;
  requests: OwnerAiRequest[];
  /** Ile próśb czeka na decyzję — licznik na zakładce „Teraz”. */
  pending: number;
  lease: AiLeaseView | null;
}

/** Zdanie o stanie prośby dla MG, który ją wysłał. */
export function aiAccessStatusText(status: AiAccessStatus): string {
  switch (status) {
    case 'none':
      return 'Bez prośby o dostęp do AI właściciela serwera — boty Twoich kampanii działają tylko w sesji, w której właściciel sam włączy AI.';
    case 'requested':
      return 'Prośba wysłana — czeka na decyzję właściciela.';
    case 'granted':
      return 'Masz zgodę właściciela. Boty działają, gdy właściciel udostępnia AI.';
    case 'rejected':
      return 'Właściciel odrzucił prośbę. Możesz poprosić jeszcze raz.';
    case 'revoked':
      return 'Właściciel cofnął dostęp. Możesz poprosić jeszcze raz.';
  }
}

/** Polskie zdanie odmowy tras AI właściciela; null — nieznany kod. */
export function aiAccessErrorText(code: string): string | null {
  switch (code) {
    case 'OWNER_ACCOUNT':
      return 'Konto właściciela ma AI bez prośby.';
    case 'NOT_FOUND':
      return 'Nie ma takiej prośby.';
    case 'BAD_DECISION':
      return 'Tej decyzji nie da się podjąć przy obecnym stanie prośby.';
    case 'INVALID_CREDENTIALS':
      return 'Login albo hasło właściciela się nie zgadza.';
    default:
      return null;
  }
}
