import { useState } from 'react';
import type { AdminReportView, ReportStatus } from '@vtt/shared';
import { REPORT_KIND_LABELS, REPORT_STATUS_LABELS, adminErrorText } from '@vtt/shared';
import { ApiError, apiDeleteJson, apiPost } from '../../api.js';
import { adminWhen } from './admin-format.js';

/**
 * Zgłoszenia z górnego paska (etap 74b): błędy i pomysły MG i graczy, nowe na
 * górze listy. Administrator przyjmuje albo zamyka zgłoszenie i może je usunąć
 * razem ze zrzutem. Zrzut otwiera się w nowej karcie pod trasą tylko dla niego.
 */

const STATUS_BADGE: Record<ReportStatus, string> = {
  new: 'badge--live',
  accepted: 'badge--ok',
  closed: 'badge--off',
};

function ReportRow({ report, onChanged }: { report: AdminReportView; onChanged: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  async function act(run: () => Promise<unknown>) {
    setError(null);
    try {
      await run();
      onChanged();
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : '';
      setError(adminErrorText(code) ?? 'Nie udało się — spróbuj jeszcze raz.');
    } finally {
      setConfirming(false);
    }
  }

  const setStatus = (status: ReportStatus) =>
    act(() => apiPost(`/api/admin/reports/${report.id}/status`, { status }));
  const where = [
    report.campaignName && `kampania „${report.campaignName}”`,
    report.context.scene && `scena „${report.context.scene}”`,
    report.context.path,
    report.context.viewport,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <li className={`owner-account admin-report admin-report--${report.status}`}>
      <div className="owner-account-main">
        <strong className="owner-account-login">{REPORT_KIND_LABELS[report.kind]}</strong>
        <span className={`badge ${STATUS_BADGE[report.status]}`}>
          {REPORT_STATUS_LABELS[report.status]}
        </span>
        <span className="invite-expiry">
          {report.authorName} ({report.authorRole === 'GM' ? 'MG' : 'gracz'}) ·{' '}
          {adminWhen(report.createdAt)}
        </span>
        <span className="owner-account-actions">
          {report.status !== 'accepted' && (
            <button
              type="button"
              className="small-button"
              onClick={() => void setStatus('accepted')}
            >
              Przyjmij
            </button>
          )}
          {report.status !== 'closed' && (
            <button type="button" className="small-button" onClick={() => void setStatus('closed')}>
              Zamknij
            </button>
          )}
          {report.status === 'closed' && (
            <button type="button" className="small-button" onClick={() => void setStatus('new')}>
              Otwórz ponownie
            </button>
          )}
          {confirming ? (
            <>
              <button
                type="button"
                className="small-button small-button--danger"
                onClick={() => void act(() => apiDeleteJson(`/api/admin/reports/${report.id}`, {}))}
              >
                Tak, usuń
              </button>
              <button type="button" className="small-button" onClick={() => setConfirming(false)}>
                Anuluj
              </button>
            </>
          ) : (
            <button
              type="button"
              className="small-button small-button--danger"
              title="Usuwa zgłoszenie razem ze zrzutem ekranu"
              onClick={() => setConfirming(true)}
            >
              Usuń
            </button>
          )}
        </span>
      </div>
      <p className="admin-report-text">{report.text}</p>
      {report.screenshotUrl && (
        <a
          className="admin-report-shot"
          href={report.screenshotUrl}
          target="_blank"
          rel="noreferrer"
          title="Otwórz zrzut w pełnym rozmiarze"
        >
          <img
            src={report.screenshotUrl}
            alt={`Zrzut do zgłoszenia: ${report.text.slice(0, 60)}`}
          />
        </a>
      )}
      {where && (
        <p className="admin-report-where" title={report.context.userAgent}>
          {where}
        </p>
      )}
      {error && <p className="auth-error">{error}</p>}
    </li>
  );
}

export function AdminReports({
  reports,
  onChanged,
}: {
  reports: AdminReportView[] | null;
  onChanged: () => void;
}) {
  const [showClosed, setShowClosed] = useState(false);
  const fresh = reports?.filter((report) => report.status === 'new').length ?? 0;
  const closed = reports?.filter((report) => report.status === 'closed').length ?? 0;
  const visible = (reports ?? []).filter((report) => showClosed || report.status !== 'closed');

  return (
    <section className="panel-card admin-reports">
      <header className="panel-card-header">
        <h2>Zgłoszenia</h2>
        {fresh > 0 && <span className="badge badge--live">nowe: {fresh}</span>}
        {closed > 0 && (
          <label className="admin-reports-closed">
            <input
              type="checkbox"
              checked={showClosed}
              onChange={(event) => setShowClosed(event.target.checked)}
            />
            zamknięte ({closed})
          </label>
        )}
      </header>
      {reports === null ? (
        <p className="placeholder-text">Wczytuję…</p>
      ) : visible.length === 0 ? (
        <p className="placeholder-text">
          Brak zgłoszeń. MG i gracze wysyłają je przyciskiem „Zgłoś” na górnym pasku stołu.
        </p>
      ) : (
        <ul className="owner-account-list admin-report-list">
          {visible.map((report) => (
            <ReportRow key={report.id} report={report} onChanged={onChanged} />
          ))}
        </ul>
      )}
    </section>
  );
}
