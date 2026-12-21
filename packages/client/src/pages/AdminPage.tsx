import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import type {
  AdminReportView,
  AdminSessionsView,
  AdminSettingsView,
  AiStatus,
  AiStatusBroadcast,
  AuthEndedPush,
  GmAccountView,
  OwnerAiState,
} from '@vtt/shared';
import { apiGet, apiPost } from '../api.js';
import { useAuthStore } from '../stores/authStore.js';
import { freshAiRequests, useOwnerAiStore } from '../stores/ownerAiStore.js';
import { notifyGame } from '../game-notifications.js';
import { PasswordChange } from '../components/PasswordChange.js';
import { AdminAccounts } from '../components/admin/AdminAccounts.js';
import { AdminAiRequests, AdminModel } from '../components/admin/AdminAi.js';
import { AdminHistory, AdminRunning } from '../components/admin/AdminSessions.js';
import { AdminBackups } from '../components/admin/AdminBackups.js';
import { AdminReports } from '../components/admin/AdminReports.js';

/**
 * Panel administratora (etap 53, zakładki od etapu 90). Konto `ADMIN` nie siada
 * przy stole: zamiast mapy ma „Teraz” (model, trwające sesje, prośby), konta MG,
 * zgłoszenia, dziennik sesji i ustawienia serwera.
 *
 * Gniazdo jest tu własne i małe, nie stołowe `socket.ts`: serwer nie sadza
 * administratora przy żadnej kampanii, a gniazdo niesie tylko sygnały
 * `admin:changed` / `ai-access:owner` i stan gatewaya, po których panel dociąga
 * swoje trasy.
 */

type AdminTab = 'now' | 'accounts' | 'reports' | 'history' | 'server';

/** Zakładki i ich nazwa w adresie (`?zakladka=`) — F5 i „wstecz” zostają na miejscu. */
const TABS: { id: AdminTab; slug: string; label: string }[] = [
  { id: 'now', slug: 'teraz', label: 'Teraz' },
  { id: 'accounts', slug: 'konta', label: 'Konta MG' },
  { id: 'reports', slug: 'zgloszenia', label: 'Zgłoszenia' },
  { id: 'history', slug: 'dziennik', label: 'Dziennik sesji' },
  { id: 'server', slug: 'serwer', label: 'Serwer' },
];

/** Co ile panel odświeża się sam — gracz przy stole nie wysyła sygnału, gdy wychodzi. */
const REFRESH_MS = 30_000;

function useAdminSocket(onChanged: () => void): AiStatus | null {
  const [status, setStatus] = useState<AiStatus | null>(null);
  useEffect(() => {
    const socket = io();
    socket.on('admin:changed', onChanged);
    socket.on('ai:status', (push: AiStatusBroadcast) => setStatus(push.status));
    socket.on('ai-access:owner', (state: OwnerAiState) => {
      const store = useOwnerAiStore.getState();
      const fresh = freshAiRequests(store.state, state);
      store.setState(state);
      if (fresh.length > 0) notifyGame('request');
      // AI zmieniło właściciela albo warunki — wiersze sesji mówią, kto je ma.
      onChanged();
    });
    socket.on('auth:ended', (push: AuthEndedPush) =>
      useAuthStore.getState().sessionEnded(push.reason),
    );
    socket.on('connect_error', (error: Error) => {
      if (error.message === 'UNAUTHORIZED') useAuthStore.getState().sessionEnded('expired');
    });
    socket.on('connect', onChanged);
    return () => {
      socket.disconnect();
    };
  }, [onChanged]);
  return status;
}

function ServerSettings() {
  const [settings, setSettings] = useState<AdminSettingsView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiGet<AdminSettingsView>('/api/admin/settings')
      .then(setSettings)
      .catch(() => setError('Nie udało się odczytać ustawień.'));
  }, []);

  async function setRegistration(registration: boolean) {
    setError(null);
    // Od razu w oknie — jak „Udostępniam AI”; przy błędzie wraca do poprzedniego.
    const previous = settings;
    setSettings({ registration });
    try {
      setSettings(await apiPost<AdminSettingsView>('/api/admin/settings', { registration }));
    } catch {
      setSettings(previous);
      setError('Nie udało się zapisać ustawienia.');
    }
  }

  return (
    <section className="panel-card">
      <header className="panel-card-header">
        <h2>Rejestracja</h2>
      </header>
      <label
        className="settings-row"
        title="Odnośnik „Załóż konto MG” na ekranie logowania. Wyłączony — nowe konto MG nie powstanie, istniejące logują się dalej. Ustawienie z panelu wygrywa z VTT_REGISTRATION w .env."
      >
        <input
          type="checkbox"
          checked={settings?.registration ?? false}
          disabled={settings === null}
          onChange={(event) => void setRegistration(event.target.checked)}
        />
        <span className="settings-label">Rejestracja nowych kont MG otwarta</span>
      </label>
      {error && <p className="auth-error">{error}</p>}
    </section>
  );
}

export function AdminPage() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const [accounts, setAccounts] = useState<GmAccountView[] | null>(null);
  const [sessions, setSessions] = useState<AdminSessionsView | null>(null);
  const [reports, setReports] = useState<AdminReportView[] | null>(null);
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((entry) => entry.slug === params.get('zakladka'))?.id ?? 'now';

  const refresh = useCallback(() => {
    void apiGet<GmAccountView[]>('/api/admin/accounts')
      .then(setAccounts)
      .catch(() => undefined);
    void apiGet<AdminSessionsView>('/api/admin/sessions')
      .then(setSessions)
      .catch(() => undefined);
    void apiGet<AdminReportView[]>('/api/admin/reports')
      .then(setReports)
      .catch(() => undefined);
    void useOwnerAiStore.getState().load();
  }, []);

  const aiStatus = useAdminSocket(refresh);
  const pendingAi = useOwnerAiStore((s) => s.state?.pending ?? 0);
  const waiting: Partial<Record<AdminTab, number>> = {
    now: pendingAi,
    reports: reports?.filter((report) => report.status === 'new').length ?? 0,
  };

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  return (
    <div className="gm-panel admin-panel">
      <header className="gm-panel-header">
        <h1>Panel administratora</h1>
        <span className="admin-panel-account">
          <span className="invite-expiry">{user?.login ?? user?.name}</span>
          <button type="button" className="top-bar-link" onClick={() => void logout()}>
            Wyloguj
          </button>
        </span>
      </header>

      <nav className="admin-tabs" role="tablist" aria-label="Zakładki panelu">
        {TABS.map((entry) => {
          const count = waiting[entry.id] ?? 0;
          return (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={tab === entry.id}
              className={`admin-tab${tab === entry.id ? ' admin-tab--active' : ''}`}
              onClick={() => setParams(entry.id === 'now' ? {} : { zakladka: entry.slug })}
            >
              {entry.label}
              {count > 0 && (
                <span className="admin-tab-count" title="Czeka na Ciebie">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="admin-tab-body" role="tabpanel">
        {tab === 'now' && (
          <>
            <AdminModel status={aiStatus} />
            <AdminRunning
              view={sessions}
              modelUp={aiStatus?.available ?? null}
              onChanged={refresh}
            />
            <AdminAiRequests onChanged={refresh} />
          </>
        )}
        {tab === 'accounts' && <AdminAccounts accounts={accounts} onChanged={refresh} />}
        {tab === 'reports' && <AdminReports reports={reports} onChanged={refresh} />}
        {tab === 'history' && <AdminHistory view={sessions} />}
        {tab === 'server' && (
          <>
            <ServerSettings />
            <AdminBackups />
            <section className="panel-card">
              <header className="panel-card-header">
                <h2>Twoje konto</h2>
              </header>
              <PasswordChange />
            </section>
          </>
        )}
      </div>
    </div>
  );
}
