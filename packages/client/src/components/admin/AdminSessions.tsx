import { useState } from 'react';
import type { AdminRunningSession, AdminSessionAiBody, AdminSessionsView } from '@vtt/shared';
import { adminErrorText, sessionEndReasonLabel } from '@vtt/shared';
import { ApiError, apiPost } from '../../api.js';
import { EmptyState } from '../EmptyState.js';
import { adminDuration, adminWhen, sessionAiText } from './admin-format.js';

/**
 * Sesje w panelu administratora (etap 53): trwające — z AI włączanym przy samej
 * sesji (etap 90) i „Zakończ sesję” dla porzuconej — oraz dziennik w osobnej
 * zakładce. Dziennik zaczyna się od etapu 53, starszych sesji serwer nie zapisał.
 */

/** Pytanie otwarte w wierszu: koniec sesji albo zabranie AI wskazanej sesji. */
type Asking = null | { kind: 'end' } | { kind: 'take'; from: AdminRunningSession };

function RunningRow({
  session,
  holder,
  modelUp,
  onChanged,
}: {
  session: AdminRunningSession;
  /** Sesja, która trzyma teraz AI — ta albo inna. */
  holder: AdminRunningSession | null;
  modelUp: boolean | null;
  onChanged: () => void;
}) {
  const [asking, setAsking] = useState<Asking>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(url: string, body: unknown, fallback: string) {
    setError(null);
    setBusy(true);
    try {
      await apiPost(url, body);
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : '';
      setError(adminErrorText(code) ?? fallback);
    } finally {
      setBusy(false);
      setAsking(null);
      // Także po odmowie — zwykle znaczy, że panel pokazywał stary stan.
      onChanged();
    }
  }

  const end = () =>
    run(
      `/api/admin/sessions/${session.campaignId}/end`,
      undefined,
      'Nie udało się zakończyć sesji.',
    );
  const setAi = (body: AdminSessionAiBody) =>
    run(`/api/admin/sessions/${session.campaignId}/ai`, body, 'Nie udało się przełączyć AI.');

  function switchAi() {
    if (session.ai.holds) return void setAi({ on: false });
    if (holder) return setAsking({ kind: 'take', from: holder });
    void setAi({ on: true });
  }

  const ai = sessionAiText(session.ai, holder?.campaignName ?? null, modelUp);
  return (
    <li className="owner-account admin-session">
      <div className="owner-account-main">
        <strong className="owner-account-login">{session.campaignName}</strong>
        <span className="invite-expiry">
          MG {session.gmLogin} · trwa {adminDuration(session.startedAt, null)} · przy stole:{' '}
          {session.atTable.length > 0 ? session.atTable.join(', ') : 'nikt z graczy'}
        </span>
        <span className="owner-account-actions">
          <button
            type="button"
            className="small-button"
            onClick={() => setAsking({ kind: 'end' })}
            disabled={busy || asking !== null}
            title="Gracze wracają do widoku „Między sesjami”, MG zostaje w przygotowaniu i dostaje wpis na czacie. Slot się zwalnia."
          >
            Zakończ sesję
          </button>
        </span>
      </div>
      <div className="admin-session-ai">
        <button
          type="button"
          className={`small-button${session.ai.holds ? '' : ' small-button--primary'}`}
          onClick={switchAi}
          disabled={busy || asking !== null}
          title={
            session.ai.holds
              ? 'Boty tej sesji milkną od razu i zostają wyłączone do jej końca. Jeśli na AI czeka druga sesja, dostanie je teraz.'
              : 'Boty tej sesji dostają AI do jej końca. Stała zgoda MG ani „Udostępniam AI” nie są potrzebne.'
          }
        >
          {session.ai.holds ? 'Wyłącz AI' : 'Włącz AI'}
        </button>
        <span className={`admin-session-ai-text admin-session-ai-text--${ai.tone}`}>{ai.text}</span>
      </div>
      {asking && (
        <div className="invite-row admin-inline-form" role="group" aria-label="Potwierdzenie">
          <span>
            {asking.kind === 'end'
              ? 'Zakończyć tę sesję?'
              : `Zabrać AI sesji „${asking.from.campaignName}”? Jej boty zamilkną, dopóki gra „${session.campaignName}”.`}
          </span>
          <button
            type="button"
            className={`small-button small-button--${asking.kind === 'end' ? 'danger' : 'primary'}`}
            disabled={busy}
            onClick={() =>
              void (asking.kind === 'end'
                ? end()
                : setAi({ on: true, takeFrom: asking.from.campaignId }))
            }
          >
            {asking.kind === 'end' ? 'Tak, zakończ' : 'Tak, przenieś AI'}
          </button>
          <button
            type="button"
            className="small-button"
            disabled={busy}
            onClick={() => setAsking(null)}
          >
            Nie
          </button>
        </div>
      )}
      {error && <p className="auth-error">{error}</p>}
    </li>
  );
}

export function AdminRunning({
  view,
  modelUp,
  onChanged,
}: {
  view: AdminSessionsView | null;
  /** Czy gateway odpowiada; null — jeszcze nie wiadomo. */
  modelUp: boolean | null;
  onChanged: () => void;
}) {
  const holder = view?.running.find((session) => session.ai.holds) ?? null;
  return (
    <section className="panel-card admin-running">
      <header className="panel-card-header">
        <h2>Trwające sesje</h2>
        {view && view.maxSessions > 0 && (
          <span
            className="badge badge--off"
            title="Ile sesji serwer prowadzi naraz (VTT_MAX_SESSIONS). Przygotowanie kampanii nie zajmuje miejsca. AI obsługuje jedną z nich."
          >
            {view.running.length} z {view.maxSessions}
          </span>
        )}
      </header>
      {view === null ? (
        <p className="placeholder-text">Ładowanie…</p>
      ) : view.running.length === 0 ? (
        <EmptyState text="Żadna sesja teraz nie trwa. Gdy MG ją rozpocznie, tutaj włączysz jej AI." />
      ) : (
        <ul className="owner-account-list">
          {view.running.map((session) => (
            <RunningRow
              key={session.campaignId}
              session={session}
              holder={holder}
              modelUp={modelUp}
              onChanged={onChanged}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

export function AdminHistory({ view }: { view: AdminSessionsView | null }) {
  return (
    <section className="panel-card">
      <header className="panel-card-header">
        <h2>Dziennik sesji</h2>
      </header>
      {view === null ? (
        <p className="placeholder-text">Ładowanie…</p>
      ) : view.history.length === 0 ? (
        <p className="placeholder-text">
          Dziennik jest pusty — zapisuje sesje od wdrożenia panelu administratora.
        </p>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">Start</th>
                <th scope="col">Czas</th>
                <th scope="col">Kampania</th>
                <th scope="col">MG</th>
                <th scope="col">Gracze</th>
                <th scope="col">Koniec</th>
              </tr>
            </thead>
            <tbody>
              {view.history.map((row) => (
                <tr key={row.id}>
                  <td>{adminWhen(row.startedAt)}</td>
                  <td>{adminDuration(row.startedAt, row.endedAt)}</td>
                  <td>
                    {row.campaignName}
                    {row.campaignId === null && (
                      <span className="admin-table-note"> (usunięta)</span>
                    )}
                  </td>
                  <td>{row.gmLogin}</td>
                  <td>{row.players.length > 0 ? row.players.join(', ') : '—'}</td>
                  <td title={row.endedAt ? adminWhen(row.endedAt) : undefined}>
                    {sessionEndReasonLabel(row.endReason)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
