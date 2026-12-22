import {
  type CpredCharacterData,
  type CpredReputationSource,
  REPUTATION_LEVEL_MAX,
  REPUTATION_LEVEL_MIN,
  REPUTATION_LEVEL_REACH,
  REPUTATION_NOTE_MAX_LENGTH,
  REPUTATION_SOURCE_ROWS_MAX,
  ROLE_GM,
  cpredReputation,
} from '@vtt/shared';
import { FacedownFromSheet } from '../FacedownLauncher.js';
import { useAuthStore } from '../../stores/authStore.js';
import { newRowId } from '../../row-id.js';
import type { CharacterSheetView } from '../../stores/characterStore.js';
import { NumberStepper } from '../NumberStepper.js';
import type { TabProps } from './tab-props.js';

/**
 * Reputacja (stage 23c) — the number and the deeds behind it.
 *
 * The number is not editable, and that is the whole design: RAW replaces a
 * Reputation only with a higher one — or with a shameful one at any level —
 * so the deed list, read in order, *is* the value and a field beside it would
 * be a second, disagreeing copy. The GM adds deeds; the player reads them (the
 * server refuses their patch either way).
 */
export function ReputationSection({
  character,
  data,
  saveData,
}: {
  character: CharacterSheetView;
  data: CpredCharacterData;
  saveData: TabProps['saveData'];
}) {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const sources = data.reputationSources;
  const current = cpredReputation(sources);

  function write(rows: CpredReputationSource[]) {
    saveData({ reputationSources: rows }, 'reputationSources');
  }

  function addDeed() {
    write([
      ...sources,
      {
        id: newRowId(),
        level: 1,
        note: '',
        // Today, as the GM would have written it — a deed with no date reads
        // like a deed that never happened.
        at: new Date().toISOString().slice(0, 10),
      },
    ]);
  }

  function patchDeed(id: string, patch: Partial<CpredReputationSource>) {
    write(
      sources.map((row) =>
        row.id === id
          ? {
              ...row,
              ...patch,
              // `notorious: false` must leave the row, not sit in it as a lie
              // about the shape the validator produces.
              ...(patch.notorious === false ? { notorious: undefined } : {}),
            }
          : row,
      ) as CpredReputationSource[],
    );
  }

  if (!isGm && sources.length === 0) return null;

  return (
    <section className="sheet-reputation">
      <div className="reputation-head">
        <span
          className={`reputation-value ${current.notorious ? 'reputation-value--bad' : ''}`}
          title={
            current.notorious
              ? 'Zła sława — w Konfrontacji liczy się jako wartość ujemna'
              : 'Reputacja — wchodzi do Konfrontacji jako CHA + Reputacja + 1k10'
          }
        >
          {/* The level is the reach of the story (s. 193); the minus belongs
              to a Konfrontacja only, so the header names the infamy instead. */}
          {current.notorious ? 'Zła sława' : 'Reputacja'} {current.level}
        </span>
        <span className="reputation-reach">
          {current.level > 0
            ? (REPUTATION_LEVEL_REACH[current.level] ?? '')
            : 'Nikt o tobie nie słyszał.'}
        </span>
        {/* Drzwi gracza do Konfrontacji (28.08). Stoją przy Reputacji, bo to
            ona wchodzi do rzutu — a nie w pasku akcji, bo Konfrontacja nie jest
            Akcją tury i nie ma jej płacić z budżetu walki. MG ma swoje wejście
            w menu żetonu i widzi oba. */}
        <FacedownFromSheet characterId={character.id} characterName={character.name} />
        {isGm && (
          <button
            type="button"
            className="small-button"
            onClick={addDeed}
            disabled={sources.length >= REPUTATION_SOURCE_ROWS_MAX}
            title="Reputację przyznaje MG za czyny postaci (s. 193). Nowy wyczyn zastępuje obecny, gdy jest wyższy; zły zastępuje dobrą sławę na każdym poziomie"
          >
            + Wyczyn
          </button>
        )}
      </div>

      {sources.length > 0 && (
        <ul className="reputation-list">
          {sources.map((row) => (
            <li
              key={row.id}
              className={`reputation-row ${row.id === current.source?.id ? 'reputation-row--current' : ''}`}
            >
              {isGm ? (
                <>
                  <NumberStepper
                    className="reputation-level"
                    min={REPUTATION_LEVEL_MIN}
                    max={REPUTATION_LEVEL_MAX}
                    value={row.level}
                    title="Poziom 1–10 wg tabeli na s. 193"
                    onChange={(value) => patchDeed(row.id, { level: value })}
                    label="Poziom Reputacji"
                  />
                  <input
                    className="reputation-note"
                    type="text"
                    maxLength={REPUTATION_NOTE_MAX_LENGTH}
                    value={row.note}
                    placeholder="Za co — np. koncert w Afterlife"
                    onChange={(e) => patchDeed(row.id, { note: e.target.value })}
                  />
                  <label
                    className="reputation-bad"
                    title="Zła sława — przykrywa dobrą na każdym poziomie, w Konfrontacji na minus"
                  >
                    <input
                      type="checkbox"
                      checked={row.notorious === true}
                      onChange={(e) => patchDeed(row.id, { notorious: e.target.checked })}
                    />
                    zła
                  </label>
                  <span className="reputation-date">{row.at ?? ''}</span>
                  <button
                    type="button"
                    className="small-button"
                    title="Usuń wyczyn"
                    aria-label="Usuń wyczyn"
                    onClick={() => write(sources.filter((entry) => entry.id !== row.id))}
                  >
                    🗑
                  </button>
                </>
              ) : (
                <>
                  <span className="reputation-level">{row.level}</span>
                  <span className="reputation-note">{row.note || '—'}</span>
                  {row.notorious && <span className="reputation-bad">zła</span>}
                  <span className="reputation-date">{row.at ?? ''}</span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
