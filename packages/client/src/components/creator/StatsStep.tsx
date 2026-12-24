import { useEffect } from 'react';
import type { CpredCreationDraft } from '@vtt/shared';
import {
  CPRED_STAT_IDS,
  creationDataOf,
  creationPreview,
  creationRole,
  creationStatPointsSpent,
  creationStatPool,
  creationStats,
  ROLE_GM,
} from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import {
  clearCreationCup,
  loadCreationCup,
  nextCreationCup,
  rollMissingStatsPlain,
  useCreationStore,
} from '../../stores/creationStore.js';
import { useRollStore } from '../../stores/rollStore.js';
import { StatRow } from './StatRow.js';
import { poolStateClass } from './pool-state.js';

export function StatsStep({ draft }: { draft: CpredCreationDraft }) {
  const rankApproved = useCreationStore((s) => s.rankApproved);
  const user = useAuthStore((s) => s.user);
  const isGm = user?.role === ROLE_GM;
  const registry = useCharacterStore((s) => s.registry);
  const patch = useCreationStore((s) => s.patch);
  const busy = useCreationStore((s) => s.busy);
  const cup = useRollStore((s) => s.creation);
  const inCup = cup !== null;
  const data = creationDataOf(registry);
  const role = creationRole(data, draft.roleId);

  const preview = creationPreview(creationStats(draft, data));
  // Kompletny Pakiet startuje z minimum na każdej Cesze, więc liczby są prawdą
  // od początku; rzucane metody czekają na ostatni rzut.
  const statsSet =
    draft.method === 'complete' || CPRED_STAT_IDS.every((id) => draft.stats[id] !== undefined);
  const derived = (value: number) => (statsSet ? value : '—');
  const pool = creationStatPool(data, draft);
  const spent = creationStatPointsSpent(draft);
  const unrolled = CPRED_STAT_IDS.filter((id) => draft.statRolls[id] === undefined).length;
  const next = nextCreationCup(draft, 'stats');
  // Naprawa 2a: the pool is the GM's call, so a player types nothing until it
  // is made — the server refuses the write the same way.
  const locked = draft.method === 'complete' && !isGm && !rankApproved;

  const rollable = role !== null && draft.method === 'edgerunner' && role.statTemplates.length > 0;

  // The cup may only hold a spread it can still throw. Switching to Kompletny
  // Pakiet, or backing out of the Role, has to put it down.
  useEffect(() => {
    if (!rollable) clearCreationCup();
    return clearCreationCup;
  }, [rollable]);

  if (role === null) {
    return (
      <p className="creator-empty">Najpierw wybierz Rolę — bez niej nie ma z czego losować.</p>
    );
  }

  return (
    <div className="creator-step">
      <div className="creator-stats-head" data-creation-field="stats">
        {draft.method === 'edgerunner' ? (
          <>
            {/* One die per stat, through the cup (zlecenie MG z 17.09): shaking
                it is what a player came here for, and the shake really seeds
                the server's dice. „Weź kubek" walks the stats in order and
                reloads after each throw. The GM keeps a plain button for the
                stats still missing — five NPCs in an evening is not a ceremony. */}
            <button
              type="button"
              className={`small-button ${inCup ? '' : 'small-button--primary'}`}
              disabled={busy || (!inCup && next === null)}
              onClick={() => (inCup ? clearCreationCup() : next && loadCreationCup(next))}
            >
              {inCup ? '↩ Odłóż kubek' : '🥤 Weź kubek'}
            </button>
            {isGm && unrolled > 0 && (
              <button
                type="button"
                className="small-button"
                disabled={busy}
                onClick={() => void rollMissingStatsPlain()}
                title="Skrót dla MG: rzuca brakujące Cechy naraz, bez kubka"
              >
                🎲 Rzuć brakujące
              </button>
            )}
            <span className="creator-hint">
              {inCup
                ? cup.chain
                  ? 'Kubek czeka w rogu ekranu — złap go, potrząśnij i puść. Po rzucie weźmie następną Cechę. Esc odkłada.'
                  : 'Kubek czeka w rogu ekranu — złap go, potrząśnij i puść. Esc odkłada.'
                : isGm
                  ? 'Jedna kość na Cechę; rzuca serwer i zostawia kartę na czacie. Kubek przy wylosowanej Cesze ją przerzuca.'
                  : 'Jedna kość na Cechę; rzuca serwer i zostawia kartę na czacie. Każdą Cechę rzuca się raz — przerzut może pozwolić tylko MG.'}
            </span>
            {unrolled > 0 && !inCup && (
              <span className="creator-pool creator-pool--open">
                {unrolled === CPRED_STAT_IDS.length
                  ? 'Cechy jeszcze nie wylosowane'
                  : `Do wylosowania: ${unrolled}`}
              </span>
            )}
          </>
        ) : (
          <>
            <label className="creator-rank">
              Ranga Postaci (ustala MG)
              <select
                data-creation-field="statRankId"
                disabled={!isGm}
                value={draft.statRankId}
                onChange={(e) => void patch({ statRankId: e.target.value })}
              >
                {data.statRanks.map((rank) => (
                  <option key={rank.id} value={rank.id}>
                    {rank.name} — {rank.points} pkt
                  </option>
                ))}
              </select>
            </label>
            {!isGm && rankApproved && (
              <span className="creator-hint">Pula zatwierdzona przez MG dla tego szkicu.</span>
            )}
            {!locked && (
              <span className={`creator-pool ${poolStateClass(spent, pool)}`} role="status">
                Punkty Cech: wydane {spent} z {pool} · pozostało {pool - spent}
              </span>
            )}
          </>
        )}
      </div>
      {locked && (
        <p className="creator-notice" role="status">
          MG ustala Rangę Postaci, a z nią pulę punktów Cech. Do tego czasu pola Cech są zablokowane
          — w międzyczasie możesz przejść do Umiejętności i Ścieżki Życia.
        </p>
      )}

      <table className="creator-stats">
        <tbody>
          {CPRED_STAT_IDS.map((id) => (
            <StatRow key={id} statId={id} draft={draft} locked={locked} />
          ))}
        </tbody>
      </table>

      {/* #67 (T8b): przed rzutami i w ich połowie liczby liczyły się z Cech,
          których jeszcze nie ma (PW 20 przed pierwszym rzutem) — kreska, jak
          w podsumowaniu, dopóki wszystkie Cechy nie są ustalone. */}
      <dl className="creator-derived">
        <div>
          <dt>Punkty Wytrzymałości</dt>
          <dd>{derived(preview.hpMax)}</dd>
        </div>
        <div>
          <dt>Poważnie Ranny</dt>
          <dd>{derived(preview.seriousWound)}</dd>
        </div>
        <div>
          <dt>Przeżywalność</dt>
          <dd>{derived(preview.deathSave)}</dd>
        </div>
        <div>
          <dt>Człowieczeństwo</dt>
          <dd>{derived(preview.humanity)}</dd>
        </div>
      </dl>
    </div>
  );
}
