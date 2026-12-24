import { useId } from 'react';
import type { CpredCreationDraft, CpredStatId } from '@vtt/shared';
import { CPRED_STAT_HINTS, CPRED_STAT_LABELS, creationDataOf, ROLE_GM } from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import {
  clearCreationCup,
  creationStatCup,
  loadCreationCup,
  useCreationStore,
} from '../../stores/creationStore.js';
import { useRollStore } from '../../stores/rollStore.js';
import { Stepper } from './Stepper.js';

export function StatRow({
  statId,
  draft,
  locked,
}: {
  statId: CpredStatId;
  draft: CpredCreationDraft;
  locked: boolean;
}) {
  const registry = useCharacterStore((s) => s.registry);
  const data = creationDataOf(registry);
  const label = CPRED_STAT_LABELS[statId];
  const value = draft.stats[statId];
  const roll = draft.statRolls[statId];
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const busy = useCreationStore((s) => s.busy);
  const inThisCup = useRollStore(
    (s) => s.creation?.roll.kind === 'stat' && s.creation.roll.statId === statId,
  );
  const roleName = registry.roles.find((entry) => entry.id === draft.roleId)?.name ?? '';
  const patch = useCreationStore((s) => s.patch);
  const hintId = useId();
  const { statMin, statMax } = data.limits;

  // Kompletny Pakiet sets a stat one step at a time, like a skill level
  // (zlecenie MG z 21.10.2026): no typing, so no half-typed value to clean up.
  // An unset stat starts at the minimum. The step is read off the newest draft
  // inside the queue, so two quick clicks step twice.
  function stepOf(current: number | undefined, direction: 'up' | 'down'): number | null {
    if (current === undefined) return direction === 'up' ? statMin : null;
    const next = current + (direction === 'up' ? 1 : -1);
    return next < statMin || next > statMax ? null : next;
  }

  function changeStat(direction: 'up' | 'down') {
    void patch((current) => {
      const next = stepOf(current.stats[statId], direction);
      return next === null ? {} : { stats: { ...current.stats, [statId]: next } };
    });
  }

  const up = stepOf(value, 'up');
  const down = stepOf(value, 'down');
  const upTitle =
    up === null ? `${label.name}: najwyżej ${statMax}` : `Podnieś ${label.name} do ${up}`;
  const downTitle =
    down === null
      ? value === undefined
        ? `${label.name}: jeszcze nieustalona`
        : `${label.name}: najmniej ${statMin}`
      : `Obniż ${label.name} do ${down}`;

  return (
    <tr>
      <th scope="row">
        <span className="creator-stat-abbr">{label.abbr}</span>
        <span className="creator-stat-name">{label.name}</span>
        <span id={hintId} className="creator-stat-hint">
          {CPRED_STAT_HINTS[statId]}
        </span>
      </th>
      <td className="creator-stat-value">
        {draft.method === 'complete' ? (
          <Stepper
            text={value ?? '—'}
            zero={value === undefined}
            locked={locked}
            down={{ title: downTitle, possible: down !== null }}
            up={{ title: upTitle, possible: up !== null }}
            onStep={changeStat}
            data-creation-field={`stats.${statId}`}
            aria-label={`${label.name} (${label.abbr})`}
            aria-describedby={hintId}
            aria-valuenow={value}
            aria-valuetext={value === undefined ? 'nieustalona' : undefined}
            aria-valuemin={statMin}
            aria-valuemax={statMax}
            title={`${label.name}: ${value ?? 'nieustalona'}. Strzałki ↑ ↓ zmieniają wartość.`}
          />
        ) : (
          <strong>{value ?? '—'}</strong>
        )}
      </td>
      <td className="creator-stat-roll">
        {/* The dice stay in the draft under Kompletny Pakiet (decyzja MG
            z 24.09), but they mean nothing there. */}
        {draft.method === 'edgerunner' && roll !== undefined && `rzut ${roll}`}
        {draft.method === 'edgerunner' && (roll === undefined || isGm) && (
          <button
            type="button"
            className={`small-button creator-stat-cup${inThisCup ? ' small-button--primary' : ''}`}
            disabled={busy || locked}
            aria-pressed={inThisCup}
            title={
              inThisCup
                ? 'Odłóż kubek'
                : roll === undefined
                  ? `Weź kubek: ${label.name}`
                  : `Przerzuć ${label.name} (tylko MG)`
            }
            aria-label={
              inThisCup
                ? 'Odłóż kubek'
                : roll === undefined
                  ? `Weź kubek: ${label.name}`
                  : `Przerzuć ${label.name}`
            }
            onClick={() =>
              inThisCup ? clearCreationCup() : loadCreationCup(creationStatCup(statId, roleName))
            }
          >
            🥤
          </button>
        )}
      </td>
    </tr>
  );
}
