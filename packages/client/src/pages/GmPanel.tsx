import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import type { CampaignDeleteResult, CampaignDetail } from '@vtt/shared';
import { CAMPAIGN_COPY_REFUSALS, confirmsCampaignName, sessionErrorText } from '@vtt/shared';
import { ApiError, apiDeleteJson, apiGet, apiPost } from '../api.js';
import { openCampaign } from '../socket.js';
import { formatSessionClock } from '../session-view.js';
import { useAuthStore } from '../stores/authStore.js';
import { CreateCampaignForm } from '../components/CreateCampaignForm.js';
import { AiAccessRequest } from '../components/AiAccessRequest.js';
import { CampaignPlayers } from '../components/CampaignPlayers.js';

const playersLabel = (count: number) =>
  count === 0 ? 'bez graczy' : `${count} ${count === 1 ? 'gracz' : 'graczy'}`;

/**
 * Karta kampanii w Panelu MG (układ z 26.11). Zwinięta to sam nagłówek —
 * nazwa, liczba graczy, plakietki i „Otwórz”; rozwinięta ma graczy z linkami,
 * a na dole rzadkie akcje kampanii („Oznacz jako poligon”, „Usuń…”).
 */
function CampaignCard({
  campaign,
  runningElsewhere,
  expanded,
  onToggle,
  onChanged,
}: {
  campaign: CampaignDetail;
  /** Nazwa innej kampanii tego MG z trwającą sesją — wtedy „Otwórz” czeka. */
  runningElsewhere: string | null;
  expanded: boolean;
  onToggle: () => void;
  onChanged: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);

  /**
   * „Usuń kampanię” (etap 57b) — z potwierdzeniem nazwą. Otwartej i tej
   * z trwającą sesją usunąć nie wolno; serwer pilnuje tego samego.
   */
  async function remove() {
    setError(null);
    setBusy(true);
    try {
      await apiDeleteJson<CampaignDeleteResult>(`/api/campaigns/${campaign.id}`, {
        confirm: typed,
      });
      onChanged();
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : 'NETWORK';
      setError(CAMPAIGN_COPY_REFUSALS[code] ?? 'Nie udało się usunąć kampanii.');
    } finally {
      setBusy(false);
    }
  }
  const deleteBlocked = campaign.open
    ? 'To jest otwarta kampania — otwórz najpierw inną'
    : campaign.sessionStartedAt
      ? 'Trwa sesja — najpierw ją zakończ'
      : null;
  const players = campaign.players.length;
  const live = Boolean(campaign.sessionStartedAt);

  /**
   * Przejście do innej kampanii (etap 44c; do 44b „Aktywuj”, które przenosiło
   * cały serwer). Idzie gniazdem, nie RESTem, bo serwer przenosi przy okazji
   * wszystkie ekrany **tego MG** — gracze nie zauważają niczego.
   */
  async function open() {
    setError(null);
    const ack = await openCampaign(campaign.id);
    if (ack.ok) onChanged();
    else setError(sessionErrorText(ack.error) ?? 'Nie udało się otworzyć kampanii.');
  }

  /**
   * Poligon czy stół (postulat MG z 22.08). Bez potwierdzenia w obie strony —
   * flaga niczego nie kasuje i przestawia się jednym kliknięciem z powrotem.
   */
  async function toggleSandbox() {
    await apiPost(`/api/campaigns/${campaign.id}/sandbox`, { sandbox: !campaign.sandbox });
    onChanged();
  }

  return (
    <section
      className={`panel-card gm-campaign${live ? ' gm-campaign--live' : ''}${expanded ? ' gm-campaign--expanded' : ''}`}
    >
      <header className="gm-campaign-head">
        <h2 className="gm-campaign-title">
          <button
            type="button"
            className="gm-campaign-toggle"
            aria-expanded={expanded}
            title={expanded ? 'Zwiń kampanię' : 'Rozwiń: gracze i linki'}
            onClick={onToggle}
          >
            {campaign.name}
          </button>
        </h2>
        <span className="gm-campaign-meta">{playersLabel(players)}</span>
        {campaign.sandbox && (
          <span className="badge badge--off" title="Kampania testowa">
            🧪 poligon
          </span>
        )}
        {live && (
          <span className="badge badge--live" title="Gracze tej kampanii są przy stole">
            sesja od {formatSessionClock(campaign.sessionStartedAt!)}
          </span>
        )}
        <span className="gm-campaign-actions">
          {campaign.open ? (
            <span
              className="badge badge--ok"
              title="Przy tej kampanii pracujesz, gdy wracasz do gry"
            >
              otwarta
            </span>
          ) : (
            <button
              type="button"
              className="small-button"
              onClick={() => void open()}
              disabled={runningElsewhere !== null}
              title={
                runningElsewhere
                  ? `Najpierw zakończ sesję w kampanii „${runningElsewhere}”`
                  : 'Przejdź do tej kampanii — przygotowanie nie zajmuje miejsca na sesję'
              }
            >
              Otwórz
            </button>
          )}
        </span>
      </header>

      {error && <p className="auth-error">{error}</p>}

      {expanded && (
        <div className="gm-campaign-body">
          <CampaignPlayers campaign={campaign} onChanged={onChanged} />

          <footer className="gm-campaign-footer">
            <button
              type="button"
              className={`small-button ${campaign.sandbox ? 'small-button--on' : ''}`}
              onClick={() => void toggleSandbox()}
              title={
                campaign.sandbox
                  ? 'Kampania testowa: chip „poligon” w pasku, kasowanie nie dopytuje o nazwę. Kliknij, żeby zdjąć oznaczenie'
                  : 'Oznacz jako testową — wtedy widać w pasku, że wolno tu wszystko zepsuć'
              }
            >
              {campaign.sandbox ? '🧪 Poligon' : 'Oznacz jako poligon'}
            </button>
            <button
              type="button"
              className="small-button"
              disabled={deleteBlocked !== null}
              title={deleteBlocked ?? 'Usuń kampanię z całą zawartością — z potwierdzeniem nazwą'}
              onClick={() => {
                setDeleting(!deleting);
                setTyped('');
              }}
            >
              Usuń…
            </button>
          </footer>

          {deleting && deleteBlocked === null && (
            <div className="invite-row admin-inline-form">
              <span className="invite-expiry">
                Wpisz nazwę <strong>{campaign.name}</strong>, żeby usunąć kampanię z kartami,
                scenami i czatem
                {players > 0 ? ` oraz konta ${players} ${players === 1 ? 'gracza' : 'graczy'}` : ''}
                . Automatyczne kopie zostają na serwerze.
              </span>
              <input
                type="text"
                className="admin-inline-input"
                aria-label={`Potwierdź nazwę kampanii ${campaign.name}`}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                spellCheck={false}
                autoComplete="off"
              />
              <button
                type="button"
                className="small-button small-button--danger"
                onClick={() => void remove()}
                disabled={busy || !confirmsCampaignName(typed, campaign.name)}
              >
                Usuń na zawsze
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function GmPanel() {
  const user = useAuthStore((s) => s.user);
  const [campaigns, setCampaigns] = useState<CampaignDetail[] | null>(null);
  // Karty zwinięte albo rozwinięte przez MG wbrew domyślnemu.
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());

  const refresh = useCallback(async () => {
    setCampaigns(await apiGet<CampaignDetail[]>('/api/campaigns'));
    // Active campaign may have changed — keep the auth store in sync.
    await useAuthStore.getState().initialize();
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (user?.role !== 'GM') {
    return <Navigate to="/" replace />;
  }

  const all = campaigns ?? [];
  const running = all.filter((campaign) => campaign.sessionStartedAt);
  // Otwarta kampania na górze listy, reszta od najnowszej (kolejność z serwera).
  const rest = all
    .filter((campaign) => !campaign.sessionStartedAt)
    .sort((a, b) => Number(b.open) - Number(a.open));
  // Rozwinięta sama z siebie: ta z sesją, a bez sesji — otwarta.
  const expandedByDefault = (campaign: CampaignDetail) =>
    running.length > 0 ? Boolean(campaign.sessionStartedAt) : campaign.open;
  const toggle = (id: string) =>
    setToggled((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const card = (campaign: CampaignDetail) => (
    <CampaignCard
      key={campaign.id}
      campaign={campaign}
      runningElsewhere={
        all.find((other) => other.id !== campaign.id && other.sessionStartedAt)?.name ?? null
      }
      expanded={toggled.has(campaign.id) !== expandedByDefault(campaign)}
      onToggle={() => toggle(campaign.id)}
      onChanged={() => void refresh()}
    />
  );

  return (
    <div className="gm-panel">
      <header className="gm-panel-header">
        <h1>Panel Mistrza Gry</h1>
        <Link className="top-bar-link" to="/">
          ← Wróć do gry
        </Link>
      </header>

      {campaigns === null ? (
        <p className="placeholder-text">Ładowanie…</p>
      ) : (
        <>
          {running.length > 0 && (
            <section className="gm-panel-section" aria-labelledby="gm-running">
              <h2 id="gm-running" className="gm-panel-section-title gm-panel-section-title--live">
                Trwa sesja
              </h2>
              {running.map(card)}
            </section>
          )}

          <section className="gm-panel-section" aria-labelledby="gm-campaigns">
            <h2 id="gm-campaigns" className="gm-panel-section-title">
              {running.length > 0 ? 'Pozostałe kampanie' : 'Kampanie'}
            </h2>
            {campaigns.length === 0 && (
              <p className="placeholder-text">
                Nie masz jeszcze żadnej kampanii — utwórz pierwszą.
              </p>
            )}
            {rest.map(card)}
            <CreateCampaignForm
              onCreated={refresh}
              hint="Nowa kampania otwiera się u Ciebie do przygotowania — gracze zobaczą stół dopiero po „Rozpocznij sesję”."
            />
          </section>
        </>
      )}

      {/* Konto MG właściciela ma AI zawsze, a konta MG, prośby o AI i kopie
          całej bazy prowadzi od etapu 53 konto administratora. */}
      {user.owner ? (
        <p className="placeholder-text">
          Twoje kampanie mają AI zawsze. Konta MG, prośby o AI, sesje i kopie całej bazy są w panelu
          administratora.
        </p>
      ) : (
        <AiAccessRequest />
      )}
    </div>
  );
}
