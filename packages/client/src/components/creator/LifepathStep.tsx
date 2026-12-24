import { useMemo } from 'react';
import type { CpredCreationDraft } from '@vtt/shared';
import {
  isLifepathFieldTable,
  lifepathDataOf,
  lifepathRoleTables,
  lifepathUnanswered,
  ROLE_GM,
} from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import {
  clearCreationCup,
  loadCreationCup,
  nextCreationCup,
  rollLifepathTablesPlain,
  useCreationStore,
} from '../../stores/creationStore.js';
import { useRollStore } from '../../stores/rollStore.js';
import { LifepathPeople } from './LifepathPeople.js';
import { LifepathFieldRow } from './lifepath-fields.js';

/**
 * The Lifepath step (stage 25b).
 *
 * Every row is „wylosuj albo wybierz" — the two the book offers, side by side,
 * and never one without the other: „Jeśli wylosujesz coś, co nie pasuje do
 * twojej wizji Postaci, odpowiednio zmień wynik" (s. 44). The dice always
 * belong to the server; the picker writes straight into the draft.
 *
 * The step is **not** required to finish the character. That is the book's own
 * position on the chapter (a set of prompts, not a rule), and it keeps the GM's
 * five-NPCs-an-evening path as short as it was in 25a.
 */
export function LifepathStep({ draft }: { draft: CpredCreationDraft }) {
  const registry = useCharacterStore((s) => s.registry);
  const data = useMemo(() => lifepathDataOf(registry), [registry]);
  const roleTables = useMemo(() => lifepathRoleTables(data, draft.roleId), [data, draft.roleId]);
  const roleName = registry.roles.find((entry) => entry.id === draft.roleId)?.name ?? '';
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const busy = useCreationStore((s) => s.busy);
  const cup = useRollStore((s) => s.creation);
  const inCup = cup !== null;

  if (data.general.length === 0) {
    return (
      <p className="creator-empty">
        Brak danych Ścieżki Życia — kreator nie ma z czego czytać tabel. Uruchom
        <code> tools/import/parse-lifepath.py</code>.
      </p>
    );
  }

  const fieldTables = data.general.filter((table) => isLifepathFieldTable(table.id));
  const unanswered = lifepathUnanswered(draft.lifepath, data, draft.roleId);
  const missing = unanswered.length;
  const next = nextCreationCup(draft, 'lifepath');

  return (
    <div className="creator-step">
      <div className="creator-stats-head">
        {/* One table per throw, through the cup (zlecenie MG z 17.09).
            „Weź kubek" walks the unanswered tables in the order below; the GM
            keeps a plain button for NPCs. */}
        <button
          type="button"
          className={`small-button ${inCup ? '' : 'small-button--primary'}`}
          disabled={busy || (!inCup && next === null)}
          onClick={() => (inCup ? clearCreationCup() : next && loadCreationCup(next))}
        >
          {inCup ? '↩ Odłóż kubek' : '🥤 Weź kubek'}
        </button>
        {isGm && missing > 0 && (
          <button
            type="button"
            className="small-button"
            disabled={busy}
            title="Skrót dla MG: rzuca wszystkie tabele bez odpowiedzi naraz, bez kubka"
            onClick={() => void rollLifepathTablesPlain(unanswered.map((table) => table.id))}
          >
            🎲 Rzuć brakujące
          </button>
        )}
        {/* #71 (T8b): pogrubiony licznik wyglądał jak wymóg, a wymagany jest
            tylko język — reszta Ścieżki to opowieść, nie warunek utworzenia. */}
        <span
          className={`creator-pool ${missing > 0 ? 'creator-pool--optional' : 'creator-pool--done'}`}
          title={
            missing > 0
              ? 'Wymagany jest tylko język ojczysty. Resztę Ścieżki Życia można dopisać później na karcie.'
              : undefined
          }
        >
          {missing === 0 ? 'Ścieżka wypełniona' : `Nieobowiązkowe: ${missing} bez odpowiedzi`}
        </span>
        <span className="creator-hint">
          {inCup && cup.chain
            ? 'Kubek czeka w rogu ekranu — po rzucie weźmie następną tabelę bez odpowiedzi. Esc odkłada.'
            : 'Jedna kość na tabelę; rzuca serwer i zostawia kartę na czacie. Każdy wynik można zmienić ręcznie — tak mówi podręcznik.'}
        </span>
      </div>

      <section className="creator-lifepath-group">
        <h4>Kim jesteś</h4>
        {fieldTables.map((table) => (
          <LifepathFieldRow key={table.id} draft={draft} table={table} />
        ))}
      </section>

      <LifepathPeople draft={draft} group="friends" tables={data.general} />
      <LifepathPeople draft={draft} group="enemies" tables={data.general} />
      <LifepathPeople draft={draft} group="tragicLoves" tables={data.general} />

      {roleTables.length > 0 && (
        <section className="creator-lifepath-group">
          <h4>Ścieżka Życia Roli{roleName ? ` — ${roleName}` : ''}</h4>
          {roleTables.map((table) => (
            <LifepathFieldRow key={table.id} draft={draft} table={table} />
          ))}
        </section>
      )}
      {draft.roleId === null && (
        <p className="creator-hint">
          Ścieżka Życia Roli pojawi się po wybraniu Roli w kroku pierwszym.
        </p>
      )}
    </div>
  );
}
