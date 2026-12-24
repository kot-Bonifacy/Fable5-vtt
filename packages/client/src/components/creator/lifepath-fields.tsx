import { useEffect, useRef, useState } from 'react';
import type { CpredCreationDraft, CpredLifepath, CpredLifepathTable } from '@vtt/shared';
import { isLifepathFieldTable, LIFEPATH_FIELD_TABLES, lifepathRollLabel } from '@vtt/shared';
import {
  clearCreationCup,
  creationLifepathCup,
  loadCreationCup,
  useCreationStore,
} from '../../stores/creationStore.js';
import { useRollStore, type PendingCreation } from '../../stores/rollStore.js';

/** Writes a whole Lifepath back to the server; every edit goes through here. */
export function useLifepathPatch() {
  const patch = useCreationStore((s) => s.patch);
  return (update: (lifepath: CpredLifepath) => CpredLifepath) =>
    void patch((current) => ({ lifepath: update(current.lifepath) }));
}

/**
 * A line of Lifepath prose — a friend's name, an answer written by hand.
 *
 * It keeps what is being typed locally and sends it on blur, and that is not a
 * nicety. Every patch replaces the whole Lifepath and is built from the draft
 * the server last returned, so a field that saved on each keystroke would build
 * the second letter's patch on top of the state from before the first — typing
 * „Stary Vex" into an enemy left „x" behind. The sheet gets away with
 * per-keystroke saves because it patches one field at a time; this does not.
 */
export function LifepathTextInput({
  value,
  placeholder,
  className,
  autoFocus,
  onCommit,
  onDone,
}: {
  value: string;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  onCommit: (next: string) => void;
  onDone?: () => void;
}) {
  const [local, setLocal] = useState(value);
  // Esc (naprawa 2b) leaves without writing: blur reads this, not the state
  // the same key press is still setting.
  const cancelled = useRef(false);
  // A roll elsewhere brings a fresh draft back; nothing is in flight for this
  // field at that moment, so following it is safe and keeps re-rolls visible.
  useEffect(() => setLocal(value), [value]);

  return (
    <input
      className={className}
      type="text"
      autoFocus={autoFocus}
      value={local}
      placeholder={placeholder}
      onChange={(event) => setLocal(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') {
          event.stopPropagation();
          cancelled.current = true;
          setLocal(value);
          event.currentTarget.blur();
        }
      }}
      onBlur={() => {
        if (!cancelled.current && local !== value) onCommit(local);
        cancelled.current = false;
        onDone?.();
      }}
    />
  );
}

/**
 * A row's own cup (zlecenie MG z 17.09): loads this one roll and nothing after
 * it; pressed again while it waits, it puts the cup down.
 */
export function CreationCupButton({
  cup,
  label,
  children = '🥤',
}: {
  cup: PendingCreation;
  label: string;
  children?: string;
}) {
  const busy = useCreationStore((s) => s.busy);
  const key = JSON.stringify(cup.roll);
  const loaded = useRollStore(
    (s) => s.creation !== null && JSON.stringify(s.creation.roll) === key,
  );
  return (
    <button
      type="button"
      className={`small-button${loaded ? ' small-button--primary' : ''}`}
      disabled={busy}
      aria-pressed={loaded}
      title={loaded ? 'Odłóż kubek' : label}
      aria-label={loaded ? 'Odłóż kubek' : label}
      onClick={() => (loaded ? clearCreationCup() : loadCreationCup(cup))}
    >
      {children}
    </button>
  );
}

/** The value a table currently holds on the draft, whatever kind of table it is. */
function lifepathValue(lifepath: CpredLifepath, table: CpredLifepathTable): string {
  if (isLifepathFieldTable(table.id)) return lifepath[LIFEPATH_FIELD_TABLES[table.id]];
  return lifepath.roleAnswers.find((answer) => answer.id === table.id)?.answer ?? '';
}

/**
 * One question: what it says now, a picker holding the table, and a die.
 *
 * The picker keeps an extra row for a value that is not in the table — an
 * answer typed by hand, or one left over from an older import — so choosing
 * nothing never silently rewrites what the player wrote.
 */
export function LifepathFieldRow({
  draft,
  table,
}: {
  draft: CpredCreationDraft;
  table: CpredLifepathTable;
}) {
  const write = useLifepathPatch();
  const [typing, setTyping] = useState(false);
  const value = lifepathValue(draft.lifepath, table);
  const known = table.entries.some((entry) => entry.text === value);
  const entry = table.entries.find((row) => row.text === value);

  function set(next: string) {
    write((current) => {
      const lifepath = { ...current };
      if (isLifepathFieldTable(table.id)) {
        lifepath[LIFEPATH_FIELD_TABLES[table.id]] = next;
        // A new Culture means a new shortlist of languages; the old pick is a lie.
        if (table.id === 'culture') lifepath.language = '';
      } else {
        const answers = [...lifepath.roleAnswers];
        const at = answers.findIndex((answer) => answer.id === table.id);
        const row = { id: table.id, question: table.question ?? table.label, answer: next };
        if (at === -1) answers.push(row);
        else answers[at] = row;
        lifepath.roleAnswers = answers;
      }
      return lifepath;
    });
  }

  return (
    <>
      <div className="creator-lifepath-row">
        {/* A Role table's label is the book's column heading — „Kto?" three
            times over for the Netrunner — so the row shows its question. */}
        <span className="creator-lifepath-label">{table.question ?? table.label}</span>
        {typing ? (
          <LifepathTextInput
            className="creator-lifepath-input"
            autoFocus
            value={value}
            placeholder="Własnymi słowami…"
            onCommit={set}
            onDone={() => setTyping(false)}
          />
        ) : (
          <select
            className="creator-lifepath-select"
            value={known ? value : ''}
            onChange={(e) => set(e.target.value)}
          >
            <option value="">{value && !known ? value : '— nie wybrano —'}</option>
            {table.entries.map((row) => (
              <option key={row.roll} value={row.text}>
                {lifepathRollLabel(row)} · {row.text}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          className="small-button"
          title="Wpisz własnymi słowami"
          aria-label="Wpisz własnymi słowami"
          onClick={() => setTyping((on) => !on)}
        >
          ✎
        </button>
        <CreationCupButton
          cup={creationLifepathCup(table)}
          label={`Weź kubek: ${table.label} (1k${table.sides})`}
        />
      </div>
      {/* „Tło rodzinne" prints a paragraph beside the answer; it is the half of
          that table a player actually reads back at the session. */}
      {entry?.detail && <p className="creator-lifepath-detail">{entry.detail}</p>}
      {table.id === 'culture' && <LifepathLanguageRow draft={draft} table={table} />}
    </>
  );
}

/**
 * „Język ten traktuje się jak Umiejętność i jego początkowy poziom wynosi 4"
 * (s. 45). Stage 25a granted the level and had nowhere to write the name — this
 * row is that place, and it is why the Lifepath sits in the creator rather than
 * only on the sheet.
 */
function LifepathLanguageRow({
  draft,
  table,
}: {
  draft: CpredCreationDraft;
  table: CpredLifepathTable;
}) {
  const write = useLifepathPatch();
  const entry = table.entries.find((row) => row.text === draft.lifepath.culture);
  const options = entry?.options ?? [];

  const missing = !draft.lifepath.language.trim();
  return (
    <div
      className={`creator-lifepath-row creator-lifepath-row--sub${
        missing ? ' creator-lifepath-row--missing' : ''
      }`}
      data-creation-field="lifepath.language"
    >
      <span className="creator-lifepath-label">Język ojczysty</span>
      {options.length > 0 ? (
        <select
          className="creator-lifepath-select"
          value={draft.lifepath.language}
          onChange={(e) => {
            const language = e.target.value;
            write((current) => ({ ...current, language }));
          }}
        >
          <option value="">— nie wybrano —</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : (
        <LifepathTextInput
          className="creator-lifepath-input"
          value={draft.lifepath.language}
          placeholder={
            draft.lifepath.culture ? 'Wpisz język' : 'Najpierw ustal kulturę pochodzenia'
          }
          onCommit={(next) => write((current) => ({ ...current, language: next }))}
        />
      )}
      <span className="creator-lifepath-note">
        {missing ? 'wymagany · ' : ''}poziom 4, za darmo
      </span>
    </div>
  );
}
