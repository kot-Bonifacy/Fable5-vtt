import { useEffect, useState } from 'react';
import type { AiAccessDecision, AiSharingHours, AiStatus, OwnerAiState } from '@vtt/shared';
import {
  AI_SHARING_DEFAULT_HOURS,
  AI_SHARING_HOURS,
  aiAccessErrorText,
  isAiSharingHours,
} from '@vtt/shared';
import { ApiError, apiPost } from '../../api.js';
import { useOwnerAiStore } from '../../stores/ownerAiStore.js';
import { adminUntil, adminWhen } from './admin-format.js';

/**
 * AI właściciela w panelu administratora (etap 44d, układ od etapu 90).
 * Zakładka „Teraz” ma stan modelu z „Udostępniam AI” i prośby, które czekają;
 * AI jednej sesji włącza się przy samej sesji (`AdminSessions`), a stałą zgodę
 * nadaje i cofa przy koncie MG (`AdminAccounts`).
 */

function decisionErrorText(error: unknown): string {
  const code = error instanceof ApiError ? error.code : '';
  return aiAccessErrorText(code) ?? 'Nie udało się — spróbuj jeszcze raz.';
}

/** Decyzja administratora o stałej zgodzie na AI — z prośby albo z listy kont. */
export async function decideAi(userId: string, decision: AiAccessDecision): Promise<void> {
  useOwnerAiStore
    .getState()
    .setState(await apiPost<OwnerAiState>(`/api/admin/ai/requests/${userId}`, { decision }));
}

/** Plakietka stanu gatewaya; null — panel jeszcze go nie zna. */
function ModelBadge({ status }: { status: AiStatus | null }) {
  if (!status) return <span className="badge badge--off">sprawdzam…</span>;
  if (!status.available) return <span className="badge badge--live">nie działa</span>;
  return (
    <span className="badge badge--ok" title={status.model ?? undefined}>
      działa
    </span>
  );
}

/** „Lokalny model”: czy działa, kto go ma i udostępnianie wszystkim MG ze zgodą. */
export function AdminModel({ status }: { status: AiStatus | null }) {
  const state = useOwnerAiStore((s) => s.state);
  const [error, setError] = useState<string | null>(null);
  const [hours, setHours] = useState<AiSharingHours>(AI_SHARING_DEFAULT_HOURS);
  const sharingHours = state?.sharingHours ?? null;

  useEffect(() => {
    if (sharingHours !== null) setHours(sharingHours);
  }, [sharingHours]);

  /** Włącza na `next` godzin od teraz albo wyłącza (null). */
  async function share(next: AiSharingHours | null) {
    if (!state) return;
    setError(null);
    // Od razu w oknie — odpowiedź serwera z terminem i tak przyjdzie za chwilę.
    useOwnerAiStore.getState().setState({
      ...state,
      sharingUntil: next === null ? null : new Date(Date.now() + next * 3_600_000).toISOString(),
      sharingHours: next,
    });
    try {
      useOwnerAiStore
        .getState()
        .setState(await apiPost<OwnerAiState>('/api/admin/ai/sharing', { hours: next }));
    } catch (failure) {
      setError(decisionErrorText(failure));
      // Przełącznik już się przestawił w oknie — wraca do stanu serwera.
      void useOwnerAiStore.getState().load();
    }
  }

  const down = status !== null && !status.available;
  return (
    <section className="panel-card admin-model">
      <header className="panel-card-header">
        <h2>Lokalny model</h2>
        <ModelBadge status={status} />
      </header>
      <p className="owner-ai-lease admin-model-state">
        {state?.lease ? (
          <>
            Teraz ma go sesja <strong>„{state.lease.campaignName}”</strong>.
          </>
        ) : (
          'Żadna sesja go teraz nie używa.'
        )}
      </p>
      {down && (
        <p className="admin-model-state" title={status.error ?? undefined}>
          Uruchom go na swoim PC: <code>pwsh ai-gateway/scripts/start-gateway.ps1</code>
        </p>
      )}
      {state && (
        <div
          className="settings-row owner-ai-sharing"
          title="Dotyczy wszystkich MG ze stałą zgodą (zakładka „Konta MG”). Działa przez wybrany czas, także po zamknięciu tej karty, potem wyłącza się samo. Restart serwera też wyłącza. Sesje, którym AI włączono niżej, i kampanie konta MG właściciela nie zależą od tego przełącznika."
        >
          <label className="owner-ai-switch">
            <input
              type="checkbox"
              checked={state.sharingUntil !== null}
              onChange={(event) => void share(event.target.checked ? hours : null)}
            />
            <span className="settings-label">Udostępniam AI każdemu MG ze stałą zgodą</span>
          </label>
          <select
            aria-label="Okres udostępniania AI"
            value={hours}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (!isAiSharingHours(next)) return;
              setHours(next);
              if (state.sharingUntil !== null) void share(next);
            }}
          >
            {AI_SHARING_HOURS.map((option) => (
              <option key={option} value={option}>
                na {option} h
              </option>
            ))}
          </select>
          {state.sharingUntil && (
            <span className="invite-expiry">do {adminUntil(state.sharingUntil)}</span>
          )}
        </div>
      )}
      {error && <p className="auth-error">{error}</p>}
    </section>
  );
}

/** Prośby MG o stałą zgodę — karta stoi tylko wtedy, gdy ktoś czeka. */
export function AdminAiRequests({ onChanged }: { onChanged: () => void }) {
  const requests = useOwnerAiStore((s) => s.state?.requests);
  const [error, setError] = useState<string | null>(null);
  const waiting = (requests ?? []).filter((request) => request.status === 'requested');

  async function decide(userId: string, decision: AiAccessDecision) {
    setError(null);
    try {
      await decideAi(userId, decision);
      onChanged();
    } catch (failure) {
      setError(decisionErrorText(failure));
    }
  }

  if (waiting.length === 0 && !error) return null;
  return (
    <section className="panel-card admin-ai-requests">
      <header className="panel-card-header">
        <h2>Prośby o AI</h2>
      </header>
      <ul className="owner-account-list">
        {waiting.map((request) => (
          <li key={request.userId} className="owner-account">
            <div className="owner-account-main">
              <strong className="owner-account-login">{request.login}</strong>
              <span className="invite-expiry">prosi od {adminWhen(request.requestedAt)}</span>
              <span className="owner-account-actions">
                <button
                  type="button"
                  className="small-button small-button--primary"
                  onClick={() => void decide(request.userId, 'grant')}
                  title="Stała zgoda na wszystkie kampanie tego MG, także przyszłe. Boty działają u niego, gdy udostępniasz AI. Na jeden wieczór wystarczy „Włącz AI” przy jego sesji."
                >
                  Daj stałą zgodę
                </button>
                <button
                  type="button"
                  className="small-button"
                  onClick={() => void decide(request.userId, 'reject')}
                >
                  Odrzuć
                </button>
              </span>
            </div>
          </li>
        ))}
      </ul>
      {error && <p className="auth-error">{error}</p>}
    </section>
  );
}
