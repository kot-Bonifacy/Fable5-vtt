import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
  type UIEvent,
} from 'react';
import type {
  BotActionProposal,
  BotActivityEntry,
  BotTraceBroadcast,
  ChatCategory,
  ChatInvolvement,
  ChatMessageView,
  CombatActionLogEntry,
  EconomyLogEntry,
  RecoveryLogEntry,
  HandoutLogEntry,
  JournalLogEntry,
  RollClockProposal,
  RollResult,
  TimeLogEntry,
} from '@vtt/shared';
import {
  ROLE_GM,
  chatCategoryOf,
  chatInvolvement,
  displayDiceNotation,
  formatWorkDuration,
  gameDaysLabel,
  isCheckCallOpen,
  isCheckRequestOpen,
  isInventoryMoveOpen,
  isSurgeryOpen,
  isCardSubmissionOpen,
  rollWoundsCritically,
} from '@vtt/shared';
import {
  allowCombatAction,
  clearChat,
  fetchHandouts,
  loadOlderHistory,
  moveClockFromRoll,
  resolveBotProposal,
  sendChatInput,
  stopBots,
} from '../socket.js';
import { AttackRow } from './AttackControls.js';
import { ChatAvatar } from './ChatAvatar.js';
import { HudIcon } from './HudIcon.js';
import { InlineMarkdown } from './Markdown.js';
import { ConfirmDialog } from './ConfirmDialog.js';
import { noteAck } from '../notices.js';
import { IconNewspaper } from './UiIcons.js';
import { OpposedRow } from './GrappleControls.js';
import { DamageApplyControls, DamageRow } from './DamageControls.js';
import { CheckCallRow } from './CheckCall.js';
import { isChaseRaceCall } from './DiceCup.js';
import { ChaseRaceRowCard } from './ChaseRaceCard.js';
import { ChasePlanRowCard } from './ChasePlanCard.js';
import { CheckRequestRow } from './CheckRequest.js';
import { InventoryMoveRow } from './InventoryMove.js';
import { SurgeryRequestRow } from './SurgeryRequest.js';
import { CardSubmissionRow } from './CardSubmission.js';
import { SightingRow } from './SightingRow.js';
import { RollTableRow } from './RollTableCard.js';
import { useAuthStore } from '../stores/authStore.js';
import { chatContinuations, dropShadowedRows } from '../chat-grouping.js';
import {
  attackThreadSettled,
  attackThreadSummary,
  foldAttackThreads,
  isCombatThreadRoot,
} from '../chat-attack-thread.js';
import { rollShowsTotal } from '../chat-roll-total.js';
import { gmAttentionKey } from '../gm-attention.js';
import { useChatFilterStore } from '../stores/chatFilterStore.js';
import { useChatStore, type ChatItem } from '../stores/chatStore.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { useTokenStore } from '../stores/tokenStore.js';
import { useHandoutStore } from '../stores/handoutStore.js';
import { useJournalStore } from '../stores/journalStore.js';
import { useTypewriterStore } from '../stores/typewriterStore.js';
import { useBetweenSessions } from '../session-view.js';

const LOAD_MORE_THRESHOLD_PX = 48;
const STICK_TO_BOTTOM_PX = 64;

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
}

/**
 * The dice breakdown: one chip per die (max/min highlighted) plus modifiers.
 *
 * A `plain` roll leaves the extremes unpainted (stage 27d): the creator's
 * stat and Lifepath throws are row numbers of a table, so a ten there means
 * „the tenth row", not a critical, and green would be a lie.
 */
function RollDice({ roll }: { roll: RollResult }) {
  const parts: ReactNode[] = [];
  roll.terms.forEach((term, i) => {
    if (i > 0 || term.sign === -1) {
      parts.push(
        <span key={`sign-${i}`} className="chat-roll-sign">
          {term.sign === -1 ? '−' : '+'}
        </span>,
      );
    }
    if (term.kind === 'dice') {
      term.rolls.forEach((value, j) => {
        const extreme = roll.plain
          ? ''
          : value === term.sides
            ? ' chat-die--max'
            : value === 1
              ? ' chat-die--min'
              : '';
        parts.push(
          <span key={`die-${i}-${j}`} className={`chat-die${extreme}`} title={`d${term.sides}`}>
            {value}
          </span>,
        );
      });
    } else {
      parts.push(
        <span key={`mod-${i}`} className="chat-roll-mod">
          {term.value}
        </span>,
      );
    }
  });
  if (roll.critical) {
    const { type, extraRoll } = roll.critical;
    parts.push(
      <span key="extra-sign" className="chat-roll-sign">
        {type === 'crit' ? '+' : '−'}
      </span>,
      <span
        key="extra-die"
        className={`chat-die chat-die--extra chat-die--${type}`}
        title="dorzut d10"
      >
        {extraRoll}
      </span>,
    );
  }
  // Suma w rozmiarze tekstu za kośćmi (03.11) — chyba że plakietka wyniku
  // już ją podaje (`rollShowsTotal`).
  if (rollShowsTotal(roll)) {
    parts.push(
      <span key="sum" className="chat-roll-sum">
        = {roll.total}
      </span>,
    );
  }
  return <div className="chat-roll-dice">{parts}</div>;
}

/** Named modifier sources of a sheet roll ("Percepcja +4, Poważnie ranny −2"). */
function RollBreakdown({ roll }: { roll: RollResult }) {
  if (!roll.breakdown || roll.breakdown.length === 0) return null;
  return (
    <div className="chat-roll-breakdown">
      {roll.breakdown.map((entry) => (
        <span
          key={`${entry.kind}-${entry.label}`}
          className={`chat-roll-source chat-roll-source--${entry.kind ?? 'other'}`}
        >
          {entry.lookup
            ? `${entry.label} → ${entry.value}`
            : `${entry.label} ${entry.value >= 0 ? '+' : '−'}${Math.abs(entry.value)}`}
        </span>
      ))}
    </div>
  );
}

/**
 * A roll result card — visually distinct from plain chat messages.
 *
 * Gęsty układ (03.11, zlecenie MG): tytuł rzutu stoi w nagłówku obok postaci,
 * kości i nazwane modyfikatory dzielą jeden wiersz, a wszystkie plakietki —
 * krytyk, wynik Testu, werdykt ataku albo starcia — drugi. Szeroka belka
 * składa więc kartę w trzy linie, wąska zawija je jak dawniej. Dużej sumy nie
 * ma: Test podaje ją w plakietce, reszta pisze „= N” za kośćmi. `data-total`
 * niesie sumę dla testów E2E niezależnie od tego, gdzie ją widać.
 */
function RollRow({ message, isGm }: { message: ChatMessageView; isGm: boolean }) {
  const roll = message.roll;
  if (!roll) return null;
  const isGmRoll = message.kind === 'gmroll';
  // Sheet rolls speak for the character; chat commands for the user.
  const label = roll.actor ?? message.authorName;
  // A car's hull and a cover take no Critical Injury (65d2 zaległość).
  const wounds = rollWoundsCritically(roll);

  const badges: ReactNode[] = [];
  if (roll.critical?.type === 'crit') {
    badges.push(
      <span key="crit" className="chat-roll-badge chat-roll-badge--crit">
        Krytyk! dorzut +{roll.critical.extraRoll}
      </span>,
    );
  }
  // Wyjście z opresji (etap 30a, s. 146): jedynka padła i nic nie
  // kosztowała. Milczące pominięcie kary czytałoby się jak błąd w kościach,
  // więc kafel mówi, co ją zdjęło.
  if (roll.critical?.type === 'fumble') {
    badges.push(
      <span
        key="fumble"
        className={
          roll.critical.ignored
            ? 'chat-roll-badge chat-roll-badge--fumble chat-roll-badge--shrugged'
            : 'chat-roll-badge chat-roll-badge--fumble'
        }
        title={
          roll.critical.ignored
            ? 'Wyjście z opresji: ignorujesz Krytyczne porażki w Testach ataku. Wynik nadal liczy się jako 1.'
            : undefined
        }
      >
        {roll.critical.ignored
          ? 'Fumble zignorowany (Wyjście z opresji)'
          : `Fumble! dorzut −${roll.critical.extraRoll}`}
      </span>,
    );
  }
  if (wounds) {
    badges.push(
      <span key="injury" className="chat-roll-badge chat-roll-badge--injury">
        Rana krytyczna!
      </span>,
    );
  }
  if (roll.outcome) {
    badges.push(
      <span
        key="outcome"
        className={`chat-roll-badge chat-roll-badge--${roll.outcome.success ? 'success' : 'failure'}`}
      >
        {roll.outcome.label}
        {roll.outcome.detail ? ` · ${roll.outcome.detail}` : ''}
      </span>,
    );
  }
  /** Atak i starcie dokładają do tego wiersza własny werdykt. */
  const verdictRow = roll.attack !== undefined || roll.opposed !== undefined;

  return (
    <div
      className={`chat-message chat-roll${isGmRoll ? ' chat-roll--gm' : ''}`}
      data-total={roll.total}
    >
      <div className="chat-message-meta">
        <ChatAvatar figure={message.figure} name={label} />
        {/* Konto gracza nie pojawia się w rozgrywce (MG 05.11.2026) — karta mówi postacią,
            a MG ma konto, które rzucało, tylko w podpowiedzi (jak w prośbie o Test). */}
        <span
          className="chat-message-author"
          title={isGm && roll.actor ? `Rzucał: ${message.authorName}` : undefined}
        >
          {label}
        </span>
        {isGmRoll && <span className="chat-roll-gm-label">rzut do MG</span>}
        <span className="chat-roll-notation">
          {roll.title ?? displayDiceNotation(roll.notation)}
          {roll.title && (
            <span className="chat-roll-formula"> · {displayDiceNotation(roll.notation)}</span>
          )}
          {message.text && !roll.title && (
            <span className="chat-roll-flavor"> — {message.text}</span>
          )}
        </span>
        <span className="chat-message-time">{formatTime(message.createdAt)}</span>
      </div>
      <div className="chat-roll-body">
        <div className="chat-roll-line">
          <RollDice roll={roll} />
          <RollBreakdown roll={roll} />
        </div>
        {!verdictRow && badges.length > 0 && <div className="chat-roll-badges">{badges}</div>}
        {roll.attack && <AttackRow message={message} attack={roll.attack} leadBadges={badges} />}
        {roll.opposed && (
          <OpposedRow
            message={message}
            opposed={roll.opposed}
            leadBadges={roll.attack ? [] : badges}
          />
        )}
        {/* Damage is applied by the GM only — players never see the button. */}
        {isGm && roll.damage && <DamageApplyControls message={message} roll={roll} />}
        {/* Etap 71c2: czas naprawy i montażu to propozycja dla MG, nie automat. */}
        {roll.clock && <RollClockRow message={message} clock={roll.clock} isGm={isGm} />}
      </div>
    </div>
  );
}

/**
 * Czas pracy z karty rzutu (etap 71c2). Gracz czyta, ile to trwa; MG dostaje
 * przycisk, który przesuwa zegar świata o ten czas — raz, bo serwer stempluje
 * kartę (`clock.applied`).
 */
function RollClockRow({
  message,
  clock,
  isGm,
}: {
  message: ChatMessageView;
  clock: RollClockProposal;
  isGm: boolean;
}) {
  const duration = formatWorkDuration(clock.minutes);
  return (
    <div className="chat-roll-clock">
      {clock.applied ? (
        <span>Zegar przesunięty o {duration}.</span>
      ) : isGm ? (
        <button
          type="button"
          className="small-button"
          title={`Przesuwa zegar świata o ${duration} — ${clock.label}`}
          onClick={() => void moveClockFromRoll(message.id)}
        >
          ⏩ Przesuń zegar o {duration}
        </button>
      ) : (
        <span>Praca zajmuje {duration} — zegar przesuwa MG.</span>
      )}
    </div>
  );
}

/**
 * A spent — or refused — combat action (stage 14b).
 *
 * A refusal is not a wall: it lands here with the reason and, for the GM, a
 * „Przepuść" button that grants one single-use pass. The player then clicks
 * their own button again, which is the table's „no, go ahead" turned into two
 * clicks instead of an argument.
 */
/**
 * Karta propozycji bota (etap 20a) — widzi ją MG i sterujący gracz, nigdy stół.
 *
 * Rzut, który po niej przyjdzie, jest zwyczajną kartą rzutu: gracze nie mają jak
 * poznać, że kośćmi rzucił model, dokładnie tak jak nie poznają wypowiedzi bota
 * od wypowiedzi MG przez `/jako` (decyzja etapu 11).
 */
function BotProposalRow({
  message,
  proposal,
  canResolve,
}: {
  message: ChatMessageView;
  proposal: BotActionProposal;
  canResolve: boolean;
}) {
  const answered = proposal.resolution !== undefined;
  return (
    <div
      className={`chat-message chat-proposal${
        proposal.resolution === 'rejected' ? ' chat-proposal--rejected' : ''
      }`}
      data-attention={gmAttentionKey.message(message.id)}
    >
      <div className="chat-message-meta">
        <ChatAvatar figure={message.figure} name={proposal.botName} />
        <span className="chat-message-author">{proposal.botName}</span>
        <span className="chat-message-time">{formatTime(message.createdAt)}</span>
      </div>
      <div className="chat-action-body">
        <span className="chat-action-name">
          {/* Etap 20b: ta sama karta niesie akcję bojową, i wtedy „chce rzucić"
              byłoby nieprawdą — podejście do wroga nie jest rzutem. */}
          {proposal.combat ? proposal.combat.summary : `Chce rzucić: ${proposal.optionLabel}`}
        </span>
        {proposal.characterName && (
          <span className="chat-action-note">— karta {proposal.characterName}</span>
        )}
      </div>
      {proposal.reason && <p className="chat-proposal-reason">„{proposal.reason}"</p>}
      <p className="chat-proposal-request">W odpowiedzi na: {proposal.request}</p>
      {answered ? (
        <span className="chat-action-badge">
          {proposal.resolution === 'approved' ? 'Zatwierdzone' : 'Odrzucone'}
          {proposal.resolvedByName ? ` — ${proposal.resolvedByName}` : ''}
          {/* Zatwierdzona akcja, która i tak się nie odbyła — sytuacja zmieniła
              się między propozycją a kliknięciem. Bez tego MG widzi
              „ZATWIERDZONE" i nic więcej się nie dzieje. */}
          {proposal.blocked ? ` · ${proposal.blocked}` : ''}
        </span>
      ) : (
        canResolve && (
          <div className="chat-note-actions">
            <button
              type="button"
              className="small-button"
              onClick={() => void resolveBotProposal(message.id, true)}
            >
              Zatwierdź
            </button>
            <button
              type="button"
              className="small-button"
              onClick={() => void resolveBotProposal(message.id, false)}
            >
              Odrzuć
            </button>
          </div>
        )
      )}
    </div>
  );
}

/**
 * Eddies changing hands (stage 23b). Never public — the card reaches the GM,
 * the payer and the payee — so it needs no „who may see this" branch here: the
 * server decided that before it left.
 */
/**
 * Dzień odpoczynku albo podana dawka (s. 150, 222–223).
 *
 * Karta publiczna i bez bezwzględnych PW: `hp` niesie **różnicę**, więc nie ma
 * tu czego redagować per odbiorca — inaczej niż przy karcie obrażeń, gdzie
 * absolutne PW celu są tajemnicą jego właściciela.
 */
function RecoveryRow({ message, entry }: { message: ChatMessageView; entry: RecoveryLogEntry }) {
  return (
    <div
      className={`chat-message chat-recovery${entry.tone === 'warn' ? ' chat-recovery--warn' : ''}`}
    >
      <div className="chat-message-meta">
        <ChatAvatar figure={message.figure} name={entry.actor} />
        <span className="chat-message-author">{entry.actor}</span>
        <span className="chat-message-time">{formatTime(message.createdAt)}</span>
      </div>
      <p className="chat-recovery-title">
        {entry.title}
        {entry.hp > 0 ? <strong className="chat-recovery-hp">+{entry.hp} PW</strong> : null}
      </p>
      {entry.lines.length > 0 ? (
        <ul className="chat-economy-lines">
          {entry.lines.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      ) : null}
      {entry.note ? <p className="chat-economy-summary">{entry.note}</p> : null}
    </div>
  );
}

/**
 * Skok zegara świata (etap 37).
 *
 * Karta bez przycisków i bez liczb: „minęła noc" jest cezurą, a wszystko, co
 * z niej wynika — rozliczenie, odpoczynek — czeka w oknie zegara u MG. Chwila
 * sprzed skoku stoi obok nowej, bo dziennik sesji czyta się później i wtedy
 * „skądś dokądś" jest całą treścią wiersza.
 */
function TimeRow({ message, entry }: { message: ChatMessageView; entry: TimeLogEntry }) {
  return (
    <div className={`chat-message chat-time${entry.backwards ? ' chat-time--back' : ''}`}>
      <div className="chat-message-meta">
        <span className="chat-message-author">Zegar świata</span>
        <span className="chat-message-time">{formatTime(message.createdAt)}</span>
      </div>
      <p className="chat-time-title">
        {entry.title}
        {entry.days > 0 ? (
          <span className="chat-time-days">{gameDaysLabel(entry.days)}</span>
        ) : null}
      </p>
      <p className="chat-time-span">
        <span className="chat-time-from">{entry.from}</span>
        <span aria-hidden="true"> → </span>
        <strong>{entry.to}</strong>
      </p>
      {entry.backwards ? (
        <p className="chat-economy-summary">
          Cofnięcie zegara niczego nie odwraca — pobrane pozostaje pobrane.
        </p>
      ) : null}
    </div>
  );
}

function EconomyRow({ message, entry }: { message: ChatMessageView; entry: EconomyLogEntry }) {
  return (
    <div className="chat-message chat-economy">
      <div className="chat-message-meta">
        <span className="chat-message-author">{entry.title}</span>
        <span className="chat-message-time">{formatTime(message.createdAt)}</span>
      </div>
      <ul className="chat-economy-lines">
        {entry.lines.map((line, index) => (
          <li key={index}>{line}</li>
        ))}
      </ul>
      {entry.summary ? <p className="chat-economy-summary">{entry.summary}</p> : null}
    </div>
  );
}

/**
 * „Masz to w ręku" (etap 24a). Wiersz jest szeptem — jeden na odbiorcę — więc
 * u gracza pojawia się tylko wtedy, gdy handout naprawdę do niego trafił,
 * a u MG raz na każdego, komu go dał.
 *
 * Przycisk otwiera okno z pamięci klienta; gdy handoutu tam nie ma (MG czyta
 * archiwalny wiersz materiału, który już usunął), pozostaje sama linia.
 *
 * Warunek `!s.loaded` jest tu tak samo istotny jak sama obecność w pamięci:
 * listę handoutów przynosi dopiero wejście w zakładkę, więc na świeżo
 * przeładowanej stronie brak wpisu znaczy „jeszcze nie pytałem", a nie
 * „materiał wycofany" (błąd 24a, znaleziony przy 24b).
 */
function HandoutRow({ message, entry }: { message: ChatMessageView; entry: HandoutLogEntry }) {
  const loaded = useHandoutStore((s) => s.loaded);
  const known = useHandoutStore((s) => !s.loaded || entry.handoutId in s.handouts);
  const openHandout = useHandoutStore((s) => s.openHandout);

  /**
   * Na świeżo przeładowanej stronie klient nie zna jeszcze żadnego handoutu —
   * listę przynosi dopiero wejście w zakładkę. Bez tego pobrania „Otwórz"
   * wpychało na stos okno, dla którego nie było treści, więc klik nie robił
   * nic (błąd 24a, widziany po stronie gracza przy 24c).
   */
  async function open() {
    if (!loaded) await fetchHandouts();
    openHandout(entry.handoutId);
  }
  return (
    <div className="chat-message chat-handout">
      <div className="chat-message-meta">
        <span className="chat-message-author">
          {entry.kind === 'screamsheet' ? (
            <>
              <IconNewspaper /> Screamsheet od {message.authorName}
            </>
          ) : (
            `${entry.hasImage ? '🖼️' : '📄'} Handout od ${message.authorName}`
          )}
        </span>
        {message.recipientName ? (
          <span className="chat-message-whisper-target">do {message.recipientName}</span>
        ) : null}
        <span className="chat-message-time">{formatTime(message.createdAt)}</span>
      </div>
      <div className="chat-handout-body">
        <span className="chat-handout-title">{entry.title}</span>
        {known ? (
          <button type="button" className="small-button" onClick={() => void open()}>
            Otwórz
          </button>
        ) : (
          <span className="chat-handout-gone">materiał wycofany</span>
        )}
      </div>
    </div>
  );
}

/**
 * „Nowy wpis w dzienniku" (etap 24b). Inaczej niż handout — nic nie wyskakuje
 * samo (rozstrzygnięcie MG): kronikę czyta się przed grą, nie w środku sceny,
 * więc wiersz jest zaproszeniem, a przycisk przenosi do zakładki „Dziennik".
 */
function JournalRow({ message, entry }: { message: ChatMessageView; entry: JournalLogEntry }) {
  const setFocus = useJournalStore((s) => s.setFocus);
  // Wpis może być skasowany albo zdjęty ze stołu, a wiersz na czacie zostaje —
  // wtedy nie ma dokąd prowadzić. Ta sama zasada, co przy handoucie z 24a:
  // sprawdzamy pamięć klienta (u MG `entries`, u gracza `shared`; wypełniona
  // jest zawsze dokładnie jedna z nich).
  // …ale dopiero gdy ta pamięć w ogóle istnieje: listę przynosi wejście
  // w zakładkę, więc przed pierwszym wczytaniem „nie znam" znaczy „nie pytałem".
  const known = useJournalStore(
    (s) => !s.loaded || entry.entryId in s.entries || entry.entryId in s.shared,
  );
  return (
    <div className="chat-message chat-handout">
      <div className="chat-message-meta">
        <span className="chat-message-author">📓 Wpis w dzienniku</span>
        <span className="chat-message-whisper-target">sesja z {entry.sessionDate}</span>
        <span className="chat-message-time">{formatTime(message.createdAt)}</span>
      </div>
      <div className="chat-handout-body">
        <span className="chat-handout-title">{entry.title}</span>
        {known ? (
          <button type="button" className="small-button" onClick={() => setFocus(entry.entryId)}>
            Otwórz
          </button>
        ) : (
          <span className="chat-handout-gone">wpis wycofany</span>
        )}
      </div>
    </div>
  );
}

function CombatActionRow({
  message,
  entry,
  isGm,
}: {
  message: ChatMessageView;
  entry: CombatActionLogEntry;
  isGm: boolean;
}) {
  const refused = entry.refusal !== undefined;
  return (
    <div
      className={`chat-message chat-action${refused ? ' chat-action--refused' : ''}${
        entry.overspent ? ' chat-action--overspent' : ''
      }`}
    >
      <div className="chat-message-meta">
        <ChatAvatar figure={message.figure} name={entry.actorName} />
        <span className="chat-message-author">{entry.actorName}</span>
        <span className="chat-message-time">{formatTime(message.createdAt)}</span>
      </div>
      <div className="chat-action-body">
        <span className="chat-action-name">{entry.actionName}</span>
        {entry.note && <span className="chat-action-note">— {entry.note}</span>}
        {entry.overspent && <span className="chat-action-badge">poza budżetem tury</span>}
        {entry.passed && !refused && (
          <span className="chat-action-badge">przepuszczone przez MG</span>
        )}
        {/* Pełny wiersz Sieci obok publicznego skrótu (#37) i ukryty rzut na
            Percepcję (58a) — reszta stołu go nie ma. */}
        {message.kind === 'gmaction' && !refused && (
          <span className="chat-action-badge" title="Reszta stołu tego wiersza nie widzi">
            poufne
          </span>
        )}
      </div>
      {entry.refusal && (
        <div className="chat-action-refusal">
          <span>Odmowa: {entry.refusal.message}</span>
          {entry.passed ? (
            <span className="chat-action-badge">przepuszczone — powtórz akcję</span>
          ) : (
            isGm && (
              <button
                type="button"
                className="small-button"
                title="Jednorazowe zezwolenie — gracz klika swoją akcję jeszcze raz"
                onClick={() => void allowCombatAction(entry.combatantId, message.id)}
              >
                Przepuść
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}

/** Portret mówiącego: bota — z jego profilu, każdego innego — z figury (etap 89). */
function Speaker({ message }: { message: ChatMessageView }) {
  if (!message.botId) return <ChatAvatar figure={message.figure} name={message.authorName} />;
  return message.portraitUrl ? (
    <img className="chat-portrait" src={message.portraitUrl} alt="" />
  ) : (
    <span className="chat-portrait chat-portrait--empty" aria-hidden>
      ☻
    </span>
  );
}

/**
 * GM-only badge under a bot line: how the answer was produced. Players never
 * receive this payload, so for them a bot line and a `/jako` line are the same.
 */
function BotTrace({ trace }: { trace: BotTraceBroadcast }) {
  const parts: string[] = ['bot'];
  if (trace.generationMs !== null) parts.push(`${(trace.generationMs / 1000).toFixed(1)} s`);
  if (trace.completionTokens !== null) parts.push(`${trace.completionTokens} tok`);
  parts.push(`kontekst: ${trace.historyTurns} wypowiedzi`);
  if (trace.promptTokens !== null) parts.push(`${trace.promptTokens} tok promptu`);
  if (trace.knowledgeMs !== undefined) parts.push(`wiedza ${trace.knowledgeMs} ms`);
  if (trace.retried) parts.push('powtórka');
  const knowledge = trace.knowledgeTitles ?? [];
  return (
    <div className="chat-bot-trace">
      <span className="chat-bot-trace-badge">{parts.join(' · ')}</span>
      {/* Same tytuły wpisów: „dlaczego bot to powiedział" da się sprawdzić w
          trakcie gry, bez otwierania edytora. Treść zostaje w zakładce „Wiedza". */}
      {knowledge.length > 0 && (
        <span className="chat-bot-trace-badge" title="Wpisy bazy wiedzy doklejone do promptu">
          📖 {knowledge.join(' · ')}
        </span>
      )}
      {trace.warning && <span className="chat-bot-trace-warning">⚠ {trace.warning}</span>}
    </div>
  );
}

function MessageRow({
  message,
  myUserId,
  trace,
}: {
  message: ChatMessageView;
  myUserId: string;
  trace?: BotTraceBroadcast;
}) {
  const isWhisper = message.kind === 'whisper';
  const whisperLabel =
    message.authorId === myUserId
      ? `szept do: ${message.recipientName ?? '?'}`
      : `szept od: ${message.authorName}`;
  // Wypowiedź NPC-a, która właśnie się dopisuje, pokazuje tylko to, co „padło".
  // Wszystko inne (historia, ludzie, linia po dopisaniu) renderuje się w całości.
  const revealedChars = useTypewriterStore((state) => state.revealed[message.id]);
  const typing = revealedChars !== undefined;
  const text = typing ? message.text.slice(0, revealedChars) : message.text;

  return (
    <div
      className={`chat-message${isWhisper ? ' chat-message--whisper' : ''}${
        message.botId ? ' chat-message--npc' : ''
      }`}
    >
      <div className="chat-message-meta">
        <Speaker message={message} />
        <span
          className="chat-message-author"
          title={message.accountName ? `Gracz: ${message.accountName}` : undefined}
        >
          {message.authorName}
        </span>
        {isWhisper && <span className="chat-whisper-label">{whisperLabel}</span>}
        <span className="chat-message-time">{formatTime(message.createdAt)}</span>
      </div>
      <div className="chat-message-text">
        {text}
        {typing && <span className="chat-typewriter-cursor" aria-hidden />}
      </div>
      {trace && <BotTrace trace={trace} />}
    </div>
  );
}

/**
 * Głos psa (etap 83c2) — „Hau! Hau!”, „_warczy nisko_”. Podpis to imię
 * i portret psa, tekst złożył serwer ze słownika gatunku (kursywa to opis
 * dźwięku albo mowa ciała). Konta gracza nie ma nawet w podpowiedzi — przy
 * stole szczeka pies, nie gracz.
 */
function AnimalRow({ message }: { message: ChatMessageView }) {
  const portraitUrl = message.animal?.portraitUrl ?? null;
  return (
    <div className="chat-message chat-message--animal" data-animal-line={message.animal?.sound}>
      <div className="chat-message-meta">
        {portraitUrl ? (
          <img className="chat-portrait" src={portraitUrl} alt="" />
        ) : (
          <span className="chat-portrait chat-portrait--empty" aria-hidden>
            <HudIcon name="dog" className="chat-animal-glyph" />
          </span>
        )}
        <span className="chat-message-author">{message.authorName}</span>
        <span className="chat-message-time">{formatTime(message.createdAt)}</span>
      </div>
      <div className="chat-message-text chat-animal-text">
        <InlineMarkdown source={message.text} />
      </div>
    </div>
  );
}

/**
 * Tura bota w locie: stół widzi „NPC pisze…" i miejsce w kolejce, nigdy
 * podglądu samej wypowiedzi — ta pojawia się dopiero jako zwyczajna wiadomość
 * (dopisująca się słowo po słowie), gdy przejdzie przez guardraile.
 */
function BotActivityRow({ entry, canStop }: { entry: BotActivityEntry; canStop: boolean }) {
  const queued = entry.state === 'queued';
  return (
    <div className="chat-message chat-message--npc chat-message--pending">
      <div className="chat-message-meta">
        {entry.portraitUrl ? (
          <img className="chat-portrait" src={entry.portraitUrl} alt="" />
        ) : (
          <span className="chat-portrait chat-portrait--empty" aria-hidden>
            ☻
          </span>
        )}
        <span className="chat-message-author">{entry.name}</span>
        <span className="chat-typing-label">
          {queued ? `w kolejce (${entry.position})` : 'pisze…'}
        </span>
        {entry.whisperToUserId && <span className="chat-whisper-label">szeptem</span>}
        {canStop && (
          <button
            type="button"
            className="small-button chat-stop"
            title="Przerwij wypowiedź bota"
            aria-label="Przerwij wypowiedź bota"
            onClick={() => stopBots(entry.turnId)}
          >
            ✕
          </button>
        )}
      </div>
    </div>
  );
}

/** Notatka lokalna: podpowiedź, błąd albo pytanie z przyciskami (etap 16c). */
function NoteRow({ item }: { item: Extract<ChatItem, { type: 'note' }> }) {
  return (
    <p className="chat-note">
      {item.text}
      {/* Buttons on a note (stage 16c): the „cel za osłoną" card asks
          which of the two answers the rules allow the table wants, and
          neither has cost anything yet. Pressing one is what turns the
          choice into a roll — and into a line of the log. */}
      {item.actions && (
        <span className="chat-note-actions">
          {item.actions.map((action) => (
            <button
              key={action.label}
              type="button"
              className="small-button"
              {...(action.title ? { title: action.title } : {})}
              onClick={() => action.run()}
            >
              {action.label}
            </button>
          ))}
        </span>
      )}
    </p>
  );
}

/** Pełna karta wiadomości — ten sam wybór rodzaju, co przed filtrami. */
function FullMessageRow({
  message,
  isGm,
  myUserId,
  trace,
  canResolveProposal,
}: {
  message: ChatMessageView;
  isGm: boolean;
  myUserId: string;
  trace?: BotTraceBroadcast;
  canResolveProposal: boolean;
}) {
  if (message.kind === 'roll' || message.kind === 'gmroll') {
    return <RollRow message={message} isGm={isGm} />;
  }
  if (message.kind === 'damage' && message.damage) {
    return <DamageRow message={message} entry={message.damage} isGm={isGm} />;
  }
  if (message.kind === 'proposal' && message.proposal) {
    return (
      <BotProposalRow
        message={message}
        proposal={message.proposal}
        canResolve={canResolveProposal}
      />
    );
  }
  if (message.kind === 'economy' && message.economy) {
    return <EconomyRow message={message} entry={message.economy} />;
  }
  if (message.kind === 'handout' && message.handout) {
    return <HandoutRow message={message} entry={message.handout} />;
  }
  if (message.kind === 'journal' && message.journal) {
    return <JournalRow message={message} entry={message.journal} />;
  }
  if (message.kind === 'check' && message.check) {
    return <CheckCallRow message={message} entry={message.check} />;
  }
  if (message.kind === 'request' && message.request) {
    return <CheckRequestRow message={message} entry={message.request} />;
  }
  if (message.kind === 'inventory' && message.inventory) {
    return <InventoryMoveRow message={message} entry={message.inventory} />;
  }
  if (message.kind === 'sighting' && message.sighting) {
    return <SightingRow entry={message.sighting} />;
  }
  if (message.kind === 'surgery' && message.surgery) {
    return <SurgeryRequestRow message={message} entry={message.surgery} />;
  }
  if (message.kind === 'cardsubmission' && message.cardSubmission) {
    return <CardSubmissionRow message={message} entry={message.cardSubmission} />;
  }
  if ((message.kind === 'recovery' || message.kind === 'gmrecovery') && message.recovery) {
    return <RecoveryRow message={message} entry={message.recovery} />;
  }
  if (message.kind === 'time' && message.time) {
    return <TimeRow message={message} entry={message.time} />;
  }
  if ((message.kind === 'rolltable' || message.kind === 'gmrolltable') && message.rolltable) {
    return <RollTableRow message={message} entry={message.rolltable} />;
  }
  if (message.kind === 'chaserace' && message.chaseRace) {
    return <ChaseRaceRowCard message={message} entry={message.chaseRace} />;
  }
  if (message.kind === 'chaseplan' && message.chasePlan) {
    return <ChasePlanRowCard message={message} entry={message.chasePlan} />;
  }
  if ((message.kind === 'action' || message.kind === 'gmaction') && message.action) {
    return <CombatActionRow message={message} entry={message.action} isGm={isGm} />;
  }
  if (message.kind === 'animal') {
    return <AnimalRow message={message} />;
  }
  return <MessageRow message={message} myUserId={myUserId} {...(trace ? { trace } : {})} />;
}

/**
 * Klasa opakowania karty według `chatInvolvement` (etap 60a). Jedno miejsce
 * zamiast ~20 komponentów kart: pasek, tło i znaczek „▶ Ty” rysuje CSS na
 * `.chat-row`, a karty nie wiedzą, kto na nie patrzy.
 */
const INVOLVEMENT_CLASS: Record<ChatInvolvement, string> = {
  mine: 'chat-row chat-row--mine',
  forMe: 'chat-row chat-row--for-me',
  awaitingMe: 'chat-row chat-row--for-me chat-row--awaiting-me',
};

/**
 * Jeden wiersz feedu: notatka systemowa albo pełna karta wiadomości.
 *
 * Opakowanie niesie też ikonę rubryki (etap 60b) — ten sam plik, co przycisk
 * filtra, podany zmienną CSS. Rysuje ją `::after` nagłówka karty, więc żaden
 * z ~20 komponentów kart nie musi o niej wiedzieć. Karta `continued` dokleja
 * się do poprzedniej: CSS chowa jej nagłówek, godzina zostaje w dymku.
 *
 * Kolor autora (etap 60c) idzie tą samą drogą: `data-author-color` wybiera
 * barwę pasku z motywu. Bez inicjału przy nicku (MG 24.10): imię gracza
 * nadał MG do rozpoznawania graczy, w grze go nie ma.
 */
function FeedRow({
  item,
  involvement,
  continued,
  isGm,
  myUserId,
  trace,
  canResolveProposal,
  thread,
}: {
  item: ChatItem;
  involvement: ChatInvolvement | null;
  continued: boolean;
  isGm: boolean;
  myUserId: string;
  trace?: BotTraceBroadcast;
  canResolveProposal: boolean;
  /** Przebieg ataku albo starcia (03.11) — kroki, rozliczenie i zwinięcie. */
  thread?: FeedThread;
}) {
  if (item.type === 'note') return <NoteRow item={item} />;
  const base = involvement ? INVOLVEMENT_CLASS[involvement] : 'chat-row';
  const style = {
    '--chat-kind-icon': `url("/icons/hud/${CATEGORY_ICON[chatCategoryOf(item.message.kind)]}.svg")`,
  } as CSSProperties;
  if (thread) {
    return (
      <div
        className={`${base} chat-row--thread`}
        data-author-color={item.message.authorColor}
        style={style}
      >
        <AttackThreadRow
          message={item.message}
          thread={thread}
          isGm={isGm}
          myUserId={myUserId}
          canResolveProposal={canResolveProposal}
        />
      </div>
    );
  }
  return (
    <div
      className={continued ? `${base} chat-row--cont` : base}
      data-author-color={item.message.authorColor}
      style={style}
      title={continued ? formatTime(item.message.createdAt) : undefined}
    >
      <FullMessageRow
        message={item.message}
        isGm={isGm}
        myUserId={myUserId}
        canResolveProposal={canResolveProposal}
        {...(trace ? { trace } : {})}
      />
    </div>
  );
}

/** Przebieg na czacie, tak jak go widzi `FeedRow` (03.11). */
interface FeedThread {
  steps: readonly ChatMessageView[];
  settled: boolean;
  open: boolean;
  onToggle: () => void;
}

/**
 * Przebieg ataku (03.11, zlecenie MG): karta ataku, pod nią rzut obrażeń
 * i każde ich nałożenie — osobne wiersze serwera złożone w jedną kartę przez
 * `foldAttackThreads`. Rozliczony zwija się do linii z werdyktem i skutkiem;
 * klik rozwija go z powrotem. Zwinięte karty **zostają w DOM-ie** (`hidden`):
 * licznik kart rzutu i `data-total` w E2E czytają je tak jak przedtem.
 *
 * Każdy krok to dalej pełna karta z własnym nagłówkiem i przyciskami
 * („Zastosuj”, „Cofnij”, „Minęła minuta”) — przebieg niczego nie przepisuje.
 */
function AttackThreadRow({
  message,
  thread,
  isGm,
  myUserId,
  canResolveProposal,
}: {
  message: ChatMessageView;
  thread: FeedThread;
  isGm: boolean;
  myUserId: string;
  canResolveProposal: boolean;
}) {
  const collapsed = thread.settled && !thread.open;
  return (
    <>
      {collapsed && (
        <AttackThreadLine message={message} steps={thread.steps} onExpand={thread.onToggle} />
      )}
      <div className="chat-thread" hidden={collapsed}>
        <FullMessageRow
          message={message}
          isGm={isGm}
          myUserId={myUserId}
          canResolveProposal={canResolveProposal}
        />
        {thread.steps.map((step) => (
          <div key={step.id} className="chat-thread-step">
            <FullMessageRow
              message={step}
              isGm={isGm}
              myUserId={myUserId}
              canResolveProposal={false}
            />
          </div>
        ))}
        {thread.settled && (
          <button
            type="button"
            className="chat-thread-fold"
            aria-expanded={true}
            title="Zwiń rozliczony przebieg do jednej linii"
            onClick={thread.onToggle}
          >
            Zwiń
          </button>
        )}
      </div>
    </>
  );
}

/** Zwinięta linia przebiegu: kto w kogo, werdykt, skutek na każdym celu. */
function AttackThreadLine({
  message,
  steps,
  onExpand,
}: {
  message: ChatMessageView;
  steps: readonly ChatMessageView[];
  onExpand: () => void;
}) {
  const summary = attackThreadSummary(message, steps);
  const last = steps.length > 0 ? steps[steps.length - 1]! : message;
  return (
    <button
      type="button"
      className="chat-thread-summary"
      aria-expanded={false}
      title="Rozwiń przebieg — kości, Unik, obrażenia"
      onClick={onExpand}
    >
      <span className="chat-thread-head">
        <ChatAvatar figure={message.figure} name={summary.actor} />
        <span className="chat-message-author">{summary.actor}</span>
        <span className="chat-thread-title">{summary.title}</span>
        <span className={`chat-roll-badge chat-roll-badge--${summary.verdict.tone}`}>
          {summary.verdict.text}
        </span>
        <span className="chat-message-time">{formatTime(last.createdAt)}</span>
      </span>
      {summary.effects.map((effect, index) => (
        <span key={index} className="chat-thread-effect">
          <strong>{effect.name}</strong> {effect.text}
          {effect.badges.map((badge) => (
            <span
              key={badge}
              className={`chat-roll-badge ${
                badge.startsWith('Rana') ? 'chat-roll-badge--injury' : 'chat-roll-badge--wound'
              }`}
            >
              {badge}
            </span>
          ))}
        </span>
      ))}
      {summary.notes.length > 0 && (
        <span className="chat-thread-note">{summary.notes.join(' · ')}</span>
      )}
    </button>
  );
}

const CATEGORY_BUTTONS: { id: ChatCategory; icon: string; label: string; title: string }[] = [
  {
    id: 'talk',
    icon: 'chat-bubble',
    label: 'Rozmowy',
    title: 'Wypowiedzi i szepty — także NPC-ów',
  },
  { id: 'dice', icon: 'd10', label: 'Rzuty', title: 'Karty rzutów: testy, ataki, obrażenia' },
  {
    id: 'combat',
    icon: 'crossed-swords',
    label: 'Walka',
    title: 'Rozliczone obrażenia i akcje tury',
  },
  {
    id: 'table',
    icon: 'notebook',
    label: 'Stół',
    title: 'Eurodolce, handouty, dziennik, propozycje botów i notatki systemowe',
  },
];

/** Ikona rubryki na karcie (etap 60b) — ta sama, co na przycisku filtra. */
const CATEGORY_ICON = Object.fromEntries(
  CATEGORY_BUTTONS.map((category) => [category.id, category.icon]),
) as Record<ChatCategory, string>;

/**
 * Piąty przycisk paska (etap 60a). Stoi osobno od kategorii, bo działa
 * odwrotnie: kategoria włączona **pokazuje**, „Ja” włączone **zwija** resztę.
 */
const MINE_BUTTON = {
  icon: 'person',
  label: 'Ja',
  title: 'Tylko to, co dotyczy ciebie: twoje wiersze, sprawy do ciebie i to, co czeka na ciebie',
};

/** „1 ukryty wiersz" · „3 ukryte wiersze" · „7 ukrytych wierszy". */
function hiddenLabel(count: number): string {
  const tens = count % 100;
  const ones = count % 10;
  if (count === 1) return '1 ukryty wiersz';
  if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)) return `${count} ukryte wiersze`;
  return `${count} ukrytych wierszy`;
}

/**
 * Wiersze, których filtr nie rusza: te, które czekają na czyjąś decyzję.
 *
 * Propozycja bota bez odpowiedzi i notatka z przyciskami nie są logiem — są
 * pytaniem, a pytanie schowane pod separatorem po prostu zawiśnie, i to
 * w środku cudzej tury.
 */
function isPending(item: ChatItem, myUserId: string, isGm: boolean): boolean {
  if (item.type === 'note') return (item.actions?.length ?? 0) > 0;
  const { proposal, check, request, inventory, surgery, cardSubmission, kind } = item.message;
  // Wezwanie do Testu (etap 32) jest tym samym, czym propozycja bota: decyzją
  // czekającą na kliknięcie, a nie wpisem w dzienniku. Schowane pod
  // separatorem albo ściśnięte do jednej linii zawisłoby w środku cudzej tury.
  if (kind === 'check') return check !== undefined && isCheckCallOpen(check);
  // Prośba o Test (etap 40) czeka na próg od MG — z tego samego powodu, co
  // wezwanie wyżej, i tym bardziej, bo jest cicha: gracz nie ma jak się
  // upomnieć, jeśli filtr zwinie jego pytanie.
  if (kind === 'request') return request !== undefined && isCheckRequestOpen(request);
  // Propozycja przekazania (38b) czeka na „Przyjmij" dokładnie tak, jak
  // wezwanie czeka na kubek — a schowana pod separatorem zawisłaby na dobre.
  if (kind === 'inventory') return inventory !== undefined && isInventoryMoveOpen(inventory);
  // Prośba o operację (#41) czeka na Medyka, a potem może czekać na pacjenta.
  if (kind === 'surgery') return surgery !== undefined && isSurgeryOpen(surgery);
  // Zgłoszona karta (57c) czeka na „Przyjmij” MG — z tego samego powodu.
  if (kind === 'cardsubmission') {
    return cardSubmission !== undefined && isCardSubmissionOpen(cardSubmission);
  }
  // Wyścig (72c) czeka na kubki graczy — runda stoi, więc karta nie może
  // zniknąć pod separatorem filtra.
  if (kind === 'chaserace') return item.message.chaseRace?.status === 'waiting';
  // Plan rund (72f3) czeka na MG, choć runda idzie dalej — z tego samego powodu.
  if (kind === 'chaseplan') return item.message.chasePlan?.status === 'waiting';
  if (kind !== 'proposal' || !proposal || proposal.resolution !== undefined) return false;
  return isGm || proposal.controllerUserId === myUserId;
}

function itemKey(item: ChatItem): string {
  return item.type === 'message' ? `m${item.message.id}` : item.id;
}

/**
 * Feed po filtrach: widoczne wiersze pojedynczo, ukryte — zbite w klikalne
 * separatory. Ukryty wiersz **nie znika**: czat jest logiem sesji, więc filtr
 * ma go zwinąć, a nie skasować z ekranu.
 */
type FeedEntry =
  | { kind: 'item'; key: string; item: ChatItem }
  | { kind: 'hidden'; key: string; items: ChatItem[]; open: boolean };

export function ChatPanel() {
  const user = useAuthStore((s) => s.user);
  const synced = useChatStore((s) => s.synced);
  const campaign = useChatStore((s) => s.campaign);
  const items = useChatStore((s) => s.items);
  const hasMoreHistory = useChatStore((s) => s.hasMoreHistory);
  const loadingHistory = useChatStore((s) => s.loadingHistory);
  const botActivity = useChatStore((s) => s.botActivity);
  const botTraces = useChatStore((s) => s.botTraces);
  const isGm = user?.role === ROLE_GM;
  const myUserId = user?.id ?? '';
  // Etap 44c: między sesjami gracz czyta historię, ale nie pisze.
  const betweenSessions = useBetweenSessions();

  const categories = useChatFilterStore((s) => s.categories);
  const toggleCategory = useChatFilterStore((s) => s.toggleCategory);
  const mineOnly = useChatFilterStore((s) => s.mineOnly);
  const toggleMineOnly = useChatFilterStore((s) => s.toggleMineOnly);
  const tokens = useTokenStore((s) => s.tokens);
  const characters = useCharacterStore((s) => s.characters);
  /** Rozwinięte grupy ukrytych wierszy — klucz bierze się z pierwszego w grupie. */
  const [openRuns, setOpenRuns] = useState<ReadonlySet<string>>(() => new Set());
  /**
   * Przebiegi rozwinięte albo zwinięte ręką (03.11). Bez wpisu rozliczony
   * przebieg jest zwinięty, a nierozliczony rozwinięty.
   */
  const [threadOpen, setThreadOpen] = useState<ReadonlyMap<number, boolean>>(() => new Map());
  /** „Wyczyść czat” MG czeka na potwierdzenie w oknie. */
  const [confirmClear, setConfirmClear] = useState(false);

  // Draft lives in the store so the dice cup can read and execute commands.
  const draft = useChatStore((s) => s.draft);
  const setDraft = useChatStore((s) => s.setDraft);
  const feedRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  /** scrollHeight captured when older-history loading starts (to keep position). */
  const prependHeightRef = useRef<number | null>(null);

  /**
   * Figury gracza — jego własne i te z jego kart. Strzał w nie, starcie i unik
   * „dotyczą mnie”. U MG pusto: jego figury to NPC-e (`chatInvolvement`).
   */
  const myTokenKey = useMemo(() => {
    if (isGm || !myUserId) return '';
    const ids: string[] = [];
    for (const token of Object.values(tokens)) {
      const sheet = token.characterId ? characters[token.characterId] : undefined;
      if (token.ownerId === myUserId || sheet?.ownerId === myUserId) ids.push(token.id);
    }
    return ids.sort().join('|');
  }, [tokens, characters, myUserId, isGm]);
  // Klucz zamiast zbioru: każdy ruch figury daje nowe `tokens`, a czat ma się
  // przeliczać tylko wtedy, gdy zmieniło się to, które figury są moje.
  const myTokenIds = useMemo<ReadonlySet<string>>(
    () => new Set(myTokenKey ? myTokenKey.split('|') : []),
    [myTokenKey],
  );

  /** Stan każdej wiadomości względem patrzącego — dla filtra „Ja” i dla opakowania. */
  const involvements = useMemo(() => {
    const out = new Map<number, ChatInvolvement | null>();
    for (const item of items) {
      if (item.type !== 'message') continue;
      out.set(item.message.id, chatInvolvement(item.message, myUserId, isGm, myTokenIds));
    }
    return out;
  }, [items, myUserId, isGm, myTokenIds]);

  /** Atak z Unikiem, obrażeniami i ich nałożeniem jako jedna karta (03.11). */
  const threads = useMemo(() => foldAttackThreads(dropShadowedRows(items, isGm)), [items, isGm]);

  /**
   * „To dotyczy mnie” przebiegu to najmocniejsze z jego kroków: strzał mojej
   * postaci jest „mój”, a trafienie w nią — „do mnie”, i karta ma to mówić
   * także wtedy, gdy rozliczenie przyszło jako osobny wiersz.
   */
  const rowInvolvements = useMemo(() => {
    if (threads.steps.size === 0) return involvements;
    const rank = { awaitingMe: 3, mine: 2, forMe: 1 } as const;
    const out = new Map(involvements);
    for (const [rootId, steps] of threads.steps) {
      let best = involvements.get(rootId) ?? null;
      for (const step of steps) {
        const next = involvements.get(step.id) ?? null;
        if (next && (!best || rank[next] > rank[best])) best = next;
      }
      out.set(rootId, best);
    }
    return out;
  }, [threads, involvements]);

  const feed = useMemo<FeedEntry[]>(() => {
    const out: FeedEntry[] = [];
    let run: ChatItem[] = [];
    const flush = () => {
      if (run.length === 0) return;
      const key = `hidden-${itemKey(run[0]!)}`;
      out.push({ kind: 'hidden', key, items: run, open: openRuns.has(key) });
      run = [];
    };
    for (const item of threads.items) {
      // Wezwanie do Wyścigu żyje u gracza tylko na kubku (MG 21.11); stan
      // Wyścigu i tak pokazuje karta `chaserace`. MG widzi je, by rzucić za gracza.
      if (
        !isGm &&
        item.type === 'message' &&
        item.message.kind === 'check' &&
        item.message.check &&
        isChaseRaceCall(item.message.check)
      ) {
        continue;
      }
      const category = item.type === 'note' ? 'table' : chatCategoryOf(item.message.kind);
      const involvement = item.type === 'note' ? null : rowInvolvements.get(item.message.id);
      // Notatka lokalna powstała wyłącznie na tym ekranie, więc z definicji jest
      // „do mnie” — „Ja” jej nie zwija.
      const concernsMe = item.type === 'note' || (involvement ?? null) !== null;
      // Przebieg walki stoi przy „Rzutach” albo „Walce” (decyzja MG 03.11).
      const combatThread =
        item.type === 'message' &&
        (isCombatThreadRoot(item.message) || threads.steps.has(item.message.id));
      const categoryOn = combatThread ? categories.dice || categories.combat : categories[category];
      const shown = categoryOn && (!mineOnly || concernsMe);
      // To, co czeka na moje kliknięcie (unik, obrona w starciu), wygrywa
      // z filtrem tak samo jak `isPending` — inaczej zawisłoby pod separatorem.
      if (shown || isPending(item, myUserId, isGm) || involvement === 'awaitingMe') {
        flush();
        out.push({ kind: 'item', key: itemKey(item), item });
      } else {
        run.push(item);
      }
    }
    flush();
    return out;
  }, [threads, categories, mineOnly, rowInvolvements, openRuns, myUserId, isGm]);

  /**
   * Karty doklejone do poprzedniej (etap 60b). Liczone na `feed`, czyli po
   * filtrach: separator przerywa grupę, a rozwinięta grupa ukrytych wierszy
   * sklei się sama w sobie i nie rusza wierszy wokół. Osobno stoi to, co czeka
   * na decyzję, i to, co jest „do mnie” — ma być widać, od kogo przyszło.
   */
  const continuations = useMemo(() => {
    const breaksGroup = (item: ChatItem) => {
      if (isPending(item, myUserId, isGm)) return true;
      const involvement = item.type === 'message' ? rowInvolvements.get(item.message.id) : null;
      return involvement === 'forMe' || involvement === 'awaitingMe';
    };
    const out = chatContinuations(
      feed.map((entry) => (entry.kind === 'item' ? entry.item : null)),
      breaksGroup,
    );
    for (const entry of feed) {
      if (entry.kind !== 'hidden') continue;
      for (const id of chatContinuations(entry.items, breaksGroup)) out.add(id);
    }
    return out;
  }, [feed, rowInvolvements, myUserId, isGm]);

  useLayoutEffect(() => {
    const feedEl = feedRef.current;
    if (!feedEl) return;
    if (prependHeightRef.current !== null && !loadingHistory) {
      feedEl.scrollTop += feedEl.scrollHeight - prependHeightRef.current;
      prependHeightRef.current = null;
    } else if (stickToBottomRef.current) {
      feedEl.scrollTop = feedEl.scrollHeight;
    }
    // Streamed bot text grows the feed too — follow it like a new message.
    // Zmiana filtrów przestawia całą wysokość feedu, więc feed trzyma się dna
    // dokładnie tak samo jak przy nowej wiadomości.
  }, [feed, loadingHistory, botActivity]);

  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    const feedEl = event.currentTarget;
    stickToBottomRef.current =
      feedEl.scrollHeight - feedEl.scrollTop - feedEl.clientHeight < STICK_TO_BOTTOM_PX;
    if (feedEl.scrollTop < LOAD_MORE_THRESHOLD_PX && hasMoreHistory && !loadingHistory) {
      prependHeightRef.current = feedEl.scrollHeight;
      loadOlderHistory();
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (draft.trim().length === 0) return;
    sendChatInput(draft);
    setDraft('');
    stickToBottomRef.current = true;
  };

  function toggleRun(key: string) {
    setOpenRuns((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  /** Przebieg tej karty, gdy nim jest — atak, starcie albo rzut obrażeń z krokami. */
  function threadOf(message: ChatMessageView): FeedThread | undefined {
    const steps = threads.steps.get(message.id);
    if (!steps && !isCombatThreadRoot(message)) return undefined;
    const list = steps ?? [];
    const settled = attackThreadSettled(message, list);
    return {
      steps: list,
      settled,
      open: threadOpen.get(message.id) ?? !settled,
      onToggle: () =>
        setThreadOpen((current) => {
          const next = new Map(current);
          next.set(message.id, !(current.get(message.id) ?? !settled));
          return next;
        }),
    };
  }

  function renderItem(item: ChatItem, key: string) {
    const trace = item.type === 'message' ? botTraces[item.message.id] : undefined;
    const thread = item.type === 'message' ? threadOf(item.message) : undefined;
    return (
      <FeedRow
        key={key}
        item={item}
        involvement={
          item.type === 'message' ? (rowInvolvements.get(item.message.id) ?? null) : null
        }
        continued={item.type === 'message' && continuations.has(item.message.id)}
        isGm={isGm}
        myUserId={myUserId}
        canResolveProposal={
          item.type === 'message' && (isGm || item.message.proposal?.controllerUserId === myUserId)
        }
        {...(trace ? { trace } : {})}
        {...(thread ? { thread } : {})}
      />
    );
  }

  if (!user) return null;

  return (
    <section className="chat-panel" aria-label="Czat">
      {/* Filtry to czarny pas na całą szerokość tuż pod zakładkami (25.09,
          zlecenie MG) — dawna belka „Czat” powtarzała otwartą zakładkę,
          a pigułki filtrów wisiały doczepione z jej prawej strony. */}
      <div className="chat-filter-bar" role="group" aria-label="Filtry czatu">
        {CATEGORY_BUTTONS.map((category) => (
          <button
            key={category.id}
            type="button"
            className={`chat-filter${categories[category.id] ? ' chat-filter--on' : ''}`}
            aria-pressed={categories[category.id]}
            aria-label={category.label}
            title={category.title}
            onClick={() => toggleCategory(category.id)}
          >
            <HudIcon name={category.icon} className="chat-filter-icon" />
            <span className="chat-filter-label">{category.label}</span>
          </button>
        ))}
        <button
          type="button"
          className={`chat-filter chat-filter--mine${mineOnly ? ' chat-filter--on' : ''}`}
          aria-pressed={mineOnly}
          aria-label={MINE_BUTTON.label}
          title={MINE_BUTTON.title}
          onClick={toggleMineOnly}
        >
          <HudIcon name={MINE_BUTTON.icon} className="chat-filter-icon" />
          <span className="chat-filter-label">{MINE_BUTTON.label}</span>
        </button>
        {isGm && (
          <button
            type="button"
            className="chat-filter chat-filter--clear"
            aria-label="Wyczyść czat"
            title="Wyczyść czat — usuwa wszystkie wpisy u wszystkich, bez cofnięcia"
            onClick={() => setConfirmClear(true)}
          >
            <HudIcon name="trash-can" className="chat-filter-icon" />
          </button>
        )}
      </div>
      {confirmClear && (
        <ConfirmDialog
          title="Wyczyścić czat?"
          confirmLabel="Wyczyść"
          onClose={() => setConfirmClear(false)}
          onConfirm={() => {
            void clearChat().then((ack) =>
              noteAck('table', ack, () => 'Nie udało się wyczyścić czatu.'),
            );
          }}
        >
          <p>
            Znikną wszystkie wpisy czatu kampanii — u wszystkich graczy, razem z szeptami, rzutami i
            kartami czekającymi na decyzję. Boty zapomną rozmowę, a „Zakończ sesję i streść” nie
            będzie miało czego streszczać. Tego nie da się cofnąć.
          </p>
        </ConfirmDialog>
      )}
      <div className="chat-feed" ref={feedRef} onScroll={onScroll}>
        {!synced && <p className="placeholder-text">Synchronizacja…</p>}
        {synced && !campaign && (
          <p className="placeholder-text">Brak aktywnej kampanii — czat jest niedostępny.</p>
        )}
        {/* Między sesjami (44c) gracz nigdy nie patrzy w pustą czerń. */}
        {synced && betweenSessions && feed.length === 0 && (
          <p className="placeholder-text">
            Między sesjami możesz tu pisać z drużyną i z MG — rzuty i boty wrócą przy stole.
          </p>
        )}
        {loadingHistory && <p className="chat-note">Wczytywanie historii…</p>}
        {feed.map((entry) =>
          entry.kind === 'item' ? (
            renderItem(entry.item, entry.key)
          ) : (
            <div key={entry.key} className="chat-hidden-run">
              <button
                type="button"
                className="chat-hidden-toggle"
                aria-expanded={entry.open}
                title={
                  entry.open
                    ? 'Zwiń z powrotem wiersze spoza filtra'
                    : 'Pokaż wiersze ukryte filtrem — bez zmiany samego filtra'
                }
                onClick={() => toggleRun(entry.key)}
              >
                {entry.open
                  ? `⋯ ${entry.items.length} spoza filtra — zwiń ⋯`
                  : `⋯ ${hiddenLabel(entry.items.length)} ⋯`}
              </button>
              {entry.open && entry.items.map((item) => renderItem(item, itemKey(item)))}
            </div>
          ),
        )}
        {categories.talk &&
          botActivity
            .filter((entry) => !mineOnly || entry.whisperToUserId === myUserId)
            .map((entry) => <BotActivityRow key={entry.turnId} entry={entry} canStop={isGm} />)}
      </div>
      {isGm && botActivity.length > 1 && (
        <div className="chat-queue-row">
          <span className="chat-note">Boty w kolejce: {botActivity.length - 1}</span>
          <button type="button" className="small-button" onClick={() => stopBots()}>
            Przerwij wszystkie
          </button>
        </div>
      )}
      <form className="chat-input-row" onSubmit={onSubmit}>
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          // Rolling is deliberately absent from the hint: dice are thrown by
          // grabbing and shaking the cup, and advertising `/r` here nudged
          // people to type what they should be throwing. The command still
          // works for anyone who wants it.
          placeholder={
            campaign
              ? isGm
                ? 'Wiadomość… (/w szept, /jako NPC)'
                : 'Wiadomość… (/w <imię> — szept)'
              : 'Czat niedostępny'
          }
          disabled={!synced || !campaign}
          aria-label="Wiadomość czatu"
        />
        <button
          className="primary-button"
          type="submit"
          disabled={!synced || !campaign || draft.trim().length === 0}
        >
          Wyślij
        </button>
      </form>
    </section>
  );
}
