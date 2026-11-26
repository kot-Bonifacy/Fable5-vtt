import { useState, type FormEvent } from 'react';
import type {
  CampaignDetail,
  InvitationState,
  InvitationSummary,
  PlayerSummary,
} from '@vtt/shared';
import {
  PLAYER_COLORS,
  PLAYER_COLOR_LABELS,
  PLAYER_NAME_MAX_LENGTH,
  isPlayerColor,
  playerColors,
  playerInitial,
} from '@vtt/shared';
import { ApiError, apiPost } from '../api.js';

function inviteUrl(token: string): string {
  return `${window.location.origin}/join/${token}`;
}

const STATE_LABEL: Record<InvitationState, string> = {
  waiting: 'czeka',
  used: 'w użyciu',
  expired: 'wygasł',
  revoked: 'unieważniony',
};

/** Link wpuszcza: czeka na pierwsze wejście albo jest już stałym kluczem gracza (24.10). */
const isLive = (invitation: InvitationSummary): boolean =>
  invitation.state === 'waiting' || invitation.state === 'used';

/** Link do schowka; przeglądarka bez dostępu do schowka zostawia go do ręcznego skopiowania. */
async function copyLink(token: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(inviteUrl(token));
    return true;
  } catch {
    return false;
  }
}

const formatDate = (iso: string) => new Date(iso).toLocaleString('pl-PL');

/**
 * „Kopiuj link” — główny przycisk wiersza gracza. Pełny adres w dymku; gdy
 * schowek odmówi, `onFailed` rozwija szczegóły z adresem do ręcznego skopiowania.
 */
function CopyLinkButton({
  token,
  label = 'Kopiuj link',
  primary = false,
  onFailed,
}: {
  token: string;
  label?: string;
  primary?: boolean;
  onFailed?: () => void;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    if (await copyLink(token)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } else {
      onFailed?.();
    }
  }

  return (
    <button
      type="button"
      className={`small-button seat-copy ${primary ? 'seat-copy--primary' : ''} ${copied ? 'seat-copy--done' : ''}`}
      title={inviteUrl(token)}
      onClick={() => void copy()}
    >
      {copied ? 'Skopiowano ✓' : label}
    </button>
  );
}

/** Jeden link w szczegółach gracza albo na liście nieważnych. */
function InvitationRow({
  invitation,
  showName,
  onRevoke,
}: {
  invitation: InvitationSummary;
  showName: boolean;
  onRevoke: (id: string) => void;
}) {
  const live = isLive(invitation);
  return (
    <li className="invite-row">
      {showName && <strong className="invite-name">{invitation.name ?? 'bez imienia'}</strong>}
      <span className="invite-expiry">
        {invitation.renewal ? 'odnowienie' : invitation.name ? 'nowy gracz' : 'stary link'}
      </span>
      <span className={`badge ${live ? 'badge--ok' : 'badge--off'}`}>
        {STATE_LABEL[invitation.state]}
      </span>
      <span className="invite-expiry">
        {invitation.usedAt
          ? `pierwsze wejście ${formatDate(invitation.usedAt)}`
          : `wystawiony ${formatDate(invitation.createdAt)}`}
      </span>
      {live && (
        <>
          <code className="invite-url">{inviteUrl(invitation.token)}</code>
          <CopyLinkButton token={invitation.token} label="Kopiuj" />
          <button
            type="button"
            className="small-button small-button--danger"
            onClick={() => onRevoke(invitation.id)}
          >
            Unieważnij
          </button>
        </>
      )}
    </li>
  );
}

function issueErrorText(error: unknown): string {
  if (error instanceof ApiError && error.code === 'NAME_TAKEN') {
    return 'Przy tym stole ktoś już nosi to imię albo czeka na nie link — wybierz inne.';
  }
  if (error instanceof ApiError && error.code === 'CHARACTER_NOT_FOUND') {
    return 'Ta karta ma już gracza albo zniknęła — odśwież listę.';
  }
  if (error instanceof ApiError && error.code === 'INVALID_NAME') {
    return `Imię gracza: od 1 do ${PLAYER_NAME_MAX_LENGTH} znaków.`;
  }
  return 'Nie udało się wystawić linku. Spróbuj ponownie.';
}

const MANUAL_COPY =
  'Przeglądarka nie dała dostępu do schowka — zaznacz link niżej i skopiuj go ręcznie.';

/**
 * Gracze kampanii i ich imienne linki (etap 44b, układ z 26.11). Link jest
 * stałym kluczem do jednego miejsca przy stole (24.10): „Nowy gracz” wypisuje
 * imię i daje link, który zakłada konto, a potem wpuszcza na nie za każdym
 * razem. Każdy gracz to jeden wiersz z „Kopiuj link” (najnowszy ważny link
 * jego konta, decyzja MG z 26.11); kolor, data, wszystkie linki i „Link
 * odnowienia” czekają pod „⋯”. Gracz, który jeszcze nie wszedł, stoi na
 * liście jako wiersz z pustym kółkiem. Świeży link od razu trafia do schowka,
 * bo następny krok MG to wkleić go graczowi na Discordzie.
 */
export function CampaignPlayers({
  campaign,
  onChanged,
}: {
  campaign: CampaignDetail;
  onChanged: () => void;
}) {
  const [name, setName] = useState('');
  const [cardId, setCardId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showSpent, setShowSpent] = useState(false);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  const expand = (key: string, on = true) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });

  // Lista z serwera idzie od najnowszego linku, więc pierwszy pasujący to najnowszy.
  const live = campaign.invitations.filter(isLive);
  const playerIds = new Set(campaign.players.map((player) => player.id));
  const linksOf = (player: PlayerSummary) => live.filter((link) => link.userId === player.id);
  // Linki bez konta przy tym stole: nowi gracze, którzy jeszcze nie weszli.
  const waiting = live.filter((link) => !link.userId || !playerIds.has(link.userId));
  // Etap 57a: karty z pliku, które czekają na gracza — „ta karta jest twoja”.
  const pendingCards = campaign.pendingCards ?? [];
  const cardName = (link: InvitationSummary) =>
    pendingCards.find((card) => card.id === link.characterId)?.name ?? null;
  const spent = campaign.invitations.filter((link) => !isLive(link));
  // Kolor na czacie (60c): wybrany albo z palety po kolejności dołączenia.
  const colors = playerColors(campaign.players.map((player) => ({ ...player, userId: player.id })));

  async function setColor(playerId: string, value: string) {
    setError(null);
    try {
      await apiPost(`/api/campaigns/${campaign.id}/players/${playerId}/color`, {
        color: isPlayerColor(value) ? value : null,
      });
      onChanged();
    } catch {
      setError('Nie udało się zmienić koloru. Spróbuj ponownie.');
    }
  }

  async function issue(url: string, body: unknown, who: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const link = await apiPost<InvitationSummary>(url, body);
      const copied = await copyLink(link.token);
      setNotice(
        copied
          ? `Link dla gracza ${who} jest w schowku — wyślij mu go. Działa bez terminu, za każdym razem.`
          : `Link dla gracza ${who} czeka na liście — rozwiń „⋯” przy graczu i skopiuj go ręcznie.`,
      );
      onChanged();
      return true;
    } catch (err) {
      setError(issueErrorText(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function newPlayer(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length === 0 || busy) return;
    const body = { name: trimmed, ...(cardId ? { characterId: cardId } : {}) };
    if (await issue(`/api/campaigns/${campaign.id}/invitations`, body, trimmed)) {
      setName('');
      setCardId('');
    }
  }

  async function revoke(invitationId: string) {
    await apiPost(`/api/invitations/${invitationId}/revoke`);
    onChanged();
  }

  function renew(player: PlayerSummary) {
    expand(player.id);
    void issue(
      `/api/campaigns/${campaign.id}/players/${player.id}/renewal`,
      undefined,
      player.name,
    );
  }

  const copyFailed = (key: string) => {
    expand(key);
    setNotice(MANUAL_COPY);
  };

  const seats = campaign.players.length + waiting.length;

  return (
    <div className="seats">
      {seats === 0 ? (
        <p className="placeholder-text">
          Nikt jeszcze nie dołączył — wpisz imię gracza niżej, a link trafi do schowka.
        </p>
      ) : (
        <ul className="seat-list">
          {campaign.players.map((player) => {
            const links = linksOf(player);
            const newest = links[0];
            const open = expanded.has(player.id);
            return (
              <li key={player.id} className="seat player-row">
                <div className="seat-main">
                  <span
                    className="player-swatch"
                    data-author-color={colors.get(player.id)}
                    aria-hidden
                  >
                    {playerInitial(player.name)}
                  </span>
                  <span className="seat-who">
                    <strong className="seat-name">{player.name}</strong>
                    {player.characters && player.characters.length > 0 && (
                      <span className="seat-note">{player.characters.join(', ')}</span>
                    )}
                    {!newest && (
                      <span className="seat-note seat-note--warn">bez ważnego linku</span>
                    )}
                  </span>
                  {newest ? (
                    <CopyLinkButton
                      token={newest.token}
                      primary
                      onFailed={() => copyFailed(player.id)}
                    />
                  ) : (
                    <button
                      type="button"
                      className="small-button seat-copy seat-copy--primary"
                      disabled={busy}
                      title="Wystaw nowy link na to samo konto — trafi od razu do schowka"
                      onClick={() => renew(player)}
                    >
                      Wystaw link
                    </button>
                  )}
                  <button
                    type="button"
                    className="small-button seat-more"
                    aria-expanded={open}
                    aria-label={`Więcej o graczu ${player.name}`}
                    title="Kolor na czacie, wszystkie linki, link odnowienia"
                    onClick={() => expand(player.id, !open)}
                  >
                    ⋯
                  </button>
                </div>
                <div className="seat-details" hidden={!open}>
                  <div className="seat-details-row">
                    <select
                      className="player-color-select"
                      value={player.color ?? ''}
                      aria-label={`Kolor gracza ${player.name} na czacie`}
                      title="Kolor gracza na czacie — pasek przy jego kartach i kropka przy nicku, ten sam u całego stołu"
                      onChange={(event) => void setColor(player.id, event.target.value)}
                    >
                      <option value="">
                        kolor z kolejności (
                        {PLAYER_COLOR_LABELS[colors.get(player.id) ?? PLAYER_COLORS[0]]})
                      </option>
                      {PLAYER_COLORS.map((color) => (
                        <option key={color} value={color}>
                          {PLAYER_COLOR_LABELS[color]}
                        </option>
                      ))}
                    </select>
                    <span className="invite-expiry">
                      dołączył(a) {new Date(player.joinedAt).toLocaleDateString('pl-PL')}
                    </span>
                    <button
                      type="button"
                      className="small-button"
                      disabled={busy}
                      title="Gracz zgubił link albo wyciekł: nowy link na to samo konto, poprzednie przestają działać, zalogowane urządzenia zostają"
                      onClick={() => renew(player)}
                    >
                      Link odnowienia
                    </button>
                  </div>
                  {links.length > 0 && (
                    <ul className="invite-list">
                      {links.map((invitation) => (
                        <InvitationRow
                          key={invitation.id}
                          invitation={invitation}
                          showName={false}
                          onRevoke={(id) => void revoke(id)}
                        />
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            );
          })}
          {waiting.map((invitation) => {
            const open = expanded.has(invitation.id);
            const card = cardName(invitation);
            const who = invitation.name ?? 'bez imienia';
            return (
              <li key={invitation.id} className="seat seat--waiting invite-row">
                <div className="seat-main">
                  <span className="player-swatch player-swatch--empty" aria-hidden>
                    {playerInitial(who)}
                  </span>
                  <span className="seat-who">
                    <strong className="seat-name">{who}</strong>
                    <span className="seat-note">
                      {invitation.state === 'waiting' ? 'czeka na pierwsze wejście' : 'w użyciu'}
                      {card ? ` · z kartą „${card}”` : ''}
                    </span>
                  </span>
                  <CopyLinkButton
                    token={invitation.token}
                    primary
                    onFailed={() => copyFailed(invitation.id)}
                  />
                  <button
                    type="button"
                    className="small-button seat-more"
                    aria-expanded={open}
                    aria-label={`Pokaż link gracza ${who}`}
                    title="Pokaż adres linku"
                    onClick={() => expand(invitation.id, !open)}
                  >
                    ⋯
                  </button>
                </div>
                <div className="seat-details" hidden={!open}>
                  <div className="seat-details-row">
                    <code className="invite-url">{inviteUrl(invitation.token)}</code>
                    <span className="invite-expiry">
                      wystawiony {formatDate(invitation.createdAt)}
                    </span>
                    <button
                      type="button"
                      className="small-button small-button--danger"
                      onClick={() => void revoke(invitation.id)}
                    >
                      Unieważnij
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {error && <p className="auth-error">{error}</p>}
      {notice && <p className="auth-hint">{notice}</p>}

      <form className="form-row new-player-form" onSubmit={(event) => void newPlayer(event)}>
        <label className="visually-hidden" htmlFor={`new-player-${campaign.id}`}>
          Imię nowego gracza
        </label>
        <input
          id={`new-player-${campaign.id}`}
          type="text"
          maxLength={PLAYER_NAME_MAX_LENGTH}
          placeholder="Imię nowego gracza"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        {pendingCards.length > 0 && (
          <select
            value={cardId}
            aria-label="Karta dla nowego gracza"
            title="Karta z pliku, która czeka na gracza — link przypisze mu ją przy wejściu"
            onChange={(event) => {
              const card = pendingCards.find((row) => row.id === event.target.value);
              setCardId(event.target.value);
              if (card && !name.trim()) setName(card.pendingOwner);
            }}
          >
            <option value="">bez karty</option>
            {pendingCards.map((card) => (
              <option key={card.id} value={card.id}>
                {card.name} (czeka: {card.pendingOwner})
              </option>
            ))}
          </select>
        )}
        <button
          className="small-button"
          type="submit"
          disabled={busy || !name.trim()}
          title="Wystaw imienny link dla nowego gracza — trafi od razu do schowka"
        >
          Nowy gracz
        </button>
      </form>

      {spent.length > 0 && (
        <>
          <button
            type="button"
            className="link-button seats-spent-toggle"
            aria-expanded={showSpent}
            onClick={() => setShowSpent((value) => !value)}
          >
            {showSpent ? 'Ukryj' : 'Pokaż'} nieważne linki ({spent.length})
          </button>
          {showSpent && (
            <ul className="invite-list">
              {spent.map((invitation) => (
                <InvitationRow
                  key={invitation.id}
                  invitation={invitation}
                  showName
                  onRevoke={(id) => void revoke(id)}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
