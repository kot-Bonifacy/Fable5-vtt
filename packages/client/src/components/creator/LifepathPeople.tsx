import { useState } from 'react';
import type {
  CpredCreationDraft,
  CpredLifepathBotKind,
  CpredLifepathGroup,
  CpredLifepathTable,
} from '@vtt/shared';
import {
  emptyLifepathEnemy,
  emptyLifepathPerson,
  LIFEPATH_GROUP_LABELS,
  LIFEPATH_GROUP_MAX,
  lifepathBotDraft,
  lifepathDataOf,
  lifepathRollLabel,
  ROLE_GM,
} from '@vtt/shared';
import { botErrorText, createBot } from '../../socket.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useBotStore } from '../../stores/botStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import {
  creationCountCup,
  creationLifepathCup,
  enqueueCreationCall,
  useCreationStore,
} from '../../stores/creationStore.js';
import { CreationCupButton, LifepathTextInput, useLifepathPatch } from './lifepath-fields.js';

/** Which kind of NPC each rolled list turns into (stage 10 bot profiles). */
const BOT_KINDS: Record<CpredLifepathGroup, CpredLifepathBotKind> = {
  friends: 'friend',
  enemies: 'enemy',
  tragicLoves: 'love',
};

/** Table ids that fill a cell of one of the three rolled lists. */
const GROUP_COLUMNS: Record<CpredLifepathGroup, { tableId: string; field: string }[]> = {
  friends: [{ tableId: 'friend', field: 'note' }],
  enemies: [
    { tableId: 'enemyWho', field: 'who' },
    { tableId: 'enemyCause', field: 'cause' },
    { tableId: 'enemyResources', field: 'resources' },
    { tableId: 'revenge', field: 'revenge' },
  ],
  tragicLoves: [{ tableId: 'tragicLove', field: 'note' }],
};

/**
 * Friends, enemies and tragic loves: a list whose *length* is rolled („1k10 − 7,
 * minimum 0"), then one throw per column per row.
 *
 * The names are always typed. No table in the book names anybody — that is the
 * table's job, and the sheet is where the name has to survive.
 */
export function LifepathPeople({
  draft,
  group,
  tables,
}: {
  draft: CpredCreationDraft;
  group: CpredLifepathGroup;
  tables: CpredLifepathTable[];
}) {
  const user = useAuthStore((s) => s.user);
  const isGm = user?.role === ROLE_GM;
  const setError = useCreationStore((s) => s.setError);
  const write = useLifepathPatch();
  const botKind = BOT_KINDS[group];
  // Its own flag rather than the window's `busy`: naming somebody and pressing
  // 🤖 straight after put a patch in flight, and a button greyed out by `busy`
  // simply swallowed the click. Everything here is queued anyway — the only
  // thing worth blocking is a second bot for the same person.
  const [makingBot, setMakingBot] = useState(false);

  /**
   * Somebody the Lifepath invented becomes a bot profile in one click.
   *
   * The whole point is that the enemy already exists — a reason and a grudge
   * were rolled at session zero — and retyping that into the bot editor by hand
   * is the step at which most of these NPCs quietly stop existing. GM only,
   * because `bot:create` is; a player's enemy is the GM's to bring to life.
   */
  async function toBot(index: number) {
    // The profile is built *inside* the queued call, from the store rather than
    // from this render's props. Typing a name and clicking 🤖 straight after
    // leaves the name's patch still in flight: the queue has already applied it
    // by the time this runs, and the props have not caught up. Reading them
    // here named the bot „Wróg — Kanciarz" instead of „Radna Okoye".
    setMakingBot(true);
    const ack = await enqueueCreationCall(() => {
      const current = useCreationStore.getState().draft;
      const person = current?.lifepath[group][index];
      if (!person) return Promise.resolve({ ok: false as const, error: 'DRAFT_NOT_FOUND' });
      const seed = lifepathBotDraft(botKind, person, current.name);
      return createBot({ name: seed.name, data: seed.data });
    });
    setMakingBot(false);
    if (!ack.ok || !ack.data) {
      setError(botErrorText(ack.ok ? 'INVALID_DATA' : ack.error));
      return;
    }
    useBotStore.getState().openEditor(ack.data.id);
  }
  const columns = GROUP_COLUMNS[group].filter((column) =>
    tables.some((table) => table.id === column.tableId),
  );
  const rows = draft.lifepath[group];
  const groupRoll = lifepathDataOf(useCharacterStore((s) => s.registry)).groupRoll;

  function add() {
    write((current) => {
      const lifepath = { ...current };
      const at = current[group].length + 1;
      if (group === 'enemies') {
        lifepath.enemies = [...lifepath.enemies, emptyLifepathEnemy(`enemy${at}`)];
      } else {
        const prefix = group === 'friends' ? 'friend' : 'love';
        lifepath[group] = [...lifepath[group], emptyLifepathPerson(`${prefix}${at}`)];
      }
      return lifepath;
    });
  }

  function remove(index: number) {
    const id = rows[index]?.id;
    write((current) => {
      const lifepath = { ...current };
      if (group === 'enemies') lifepath.enemies = lifepath.enemies.filter((row) => row.id !== id);
      else lifepath[group] = lifepath[group].filter((row) => row.id !== id);
      return lifepath;
    });
  }

  function edit(index: number, field: string, value: string) {
    const id = rows[index]?.id;
    write((current) => {
      const lifepath = { ...current };
      if (group === 'enemies') {
        lifepath.enemies = lifepath.enemies.map((row) =>
          row.id === id ? { ...row, [field]: value } : row,
        );
      } else {
        lifepath[group] = lifepath[group].map((row) =>
          row.id === id ? { ...row, [field]: value } : row,
        );
      }
      return lifepath;
    });
  }

  return (
    <section className="creator-lifepath-group">
      <h4>
        {LIFEPATH_GROUP_LABELS[group]}
        <span className="creator-lifepath-count">{rows.length}</span>
        <CreationCupButton
          cup={creationCountCup(group, groupRoll.sides)}
          label={`Weź kubek: 1k${groupRoll.sides} − ${Math.abs(groupRoll.modifier)} (minimum 0)`}
        >
          🥤 ilu
        </CreationCupButton>
        <button
          type="button"
          className="small-button"
          disabled={rows.length >= LIFEPATH_GROUP_MAX}
          onClick={add}
        >
          + dopisz
        </button>
      </h4>
      {rows.length === 0 && <p className="creator-hint">Na razie nikogo.</p>}
      {rows.map((row, index) => (
        <div key={row.id} className="creator-lifepath-person">
          <LifepathTextInput
            className="creator-lifepath-input creator-lifepath-input--name"
            value={row.name}
            placeholder={group === 'enemies' ? 'Kto to jest?' : 'Imię'}
            onCommit={(next) => edit(index, 'name', next)}
          />
          {columns.map((column) => {
            const table = tables.find((entry) => entry.id === column.tableId);
            if (!table) return null;
            const value = (row as unknown as Record<string, string>)[column.field] ?? '';
            const known = table.entries.some((entry) => entry.text === value);
            return (
              <span key={column.tableId} className="creator-lifepath-cell">
                <select
                  className="creator-lifepath-select"
                  title={table.label}
                  value={known ? value : ''}
                  onChange={(e) => edit(index, column.field, e.target.value)}
                >
                  <option value="">{value && !known ? value : `— ${table.label} —`}</option>
                  {table.entries.map((entry) => (
                    <option key={entry.roll} value={entry.text}>
                      {lifepathRollLabel(entry)} · {entry.text}
                    </option>
                  ))}
                </select>
                <CreationCupButton
                  cup={creationLifepathCup(table, index)}
                  label={`Weź kubek: ${table.label} (1k${table.sides})`}
                />
              </span>
            );
          })}
          {isGm && (
            <button
              type="button"
              className="small-button"
              disabled={makingBot}
              title="Zrób z tego szkic bota i otwórz edytor"
              aria-label="Zrób z tego szkic bota i otwórz edytor"
              onClick={() => void toBot(index)}
            >
              🤖
            </button>
          )}
          <button
            type="button"
            className="small-button small-button--danger"
            title="Usuń"
            aria-label="Usuń"
            onClick={() => remove(index)}
          >
            🗑
          </button>
        </div>
      ))}
    </section>
  );
}
