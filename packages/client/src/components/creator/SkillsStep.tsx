import { useMemo, useState } from 'react';
import type { CpredCreationDraft, CpredCreationSkillRow, CpredSkillDefinition } from '@vtt/shared';
import {
  CPRED_STAT_LABELS,
  cpredSkillNeedsSpecialty,
  creationAvailableSkills,
  creationDataOf,
  creationMissingSkillMinima,
  creationSkillPointsSpent,
  creationSkillPool,
  creationSkillRow,
  groupedSkills,
} from '@vtt/shared';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useCreationStore } from '../../stores/creationStore.js';
import { SkillRow } from './SkillRow.js';
import { poolStateClass } from './pool-state.js';

type SkillFilter = 'all' | 'missing' | 'taken' | 'role';

/** „Wiedza lokalna" finds „wiedza", „wiedza lok" and „wiedza lokalna" alike. */
function searchText(text: string): string {
  return text
    .toLocaleLowerCase('pl')
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
}

/** A skill whose field the rulebook makes you name, bought without one. */
function specialtyMissing(draft: CpredCreationDraft, row: CpredCreationSkillRow): boolean {
  return (
    cpredSkillNeedsSpecialty(row.skillId) &&
    !row.free &&
    !row.basic &&
    row.level > 0 &&
    !(draft.skillSpecialties[row.skillId] ?? '').trim()
  );
}

/**
 * The skills step (naprawa 2a). Every requirement sits on the row it is about:
 * „Podstawowa · min. 2", the points still owed, the ×2 price and the Check
 * base (stat + level). The counter stays on screen while the list scrolls, and
 * the search and the „Braki" filter get the player to a row without reading
 * sixty-six of them.
 */
export function SkillsStep({ draft }: { draft: CpredCreationDraft }) {
  const registry = useCharacterStore((s) => s.registry);
  const patch = useCreationStore((s) => s.patch);
  const busy = useCreationStore((s) => s.busy);
  const goToField = useCreationStore((s) => s.goToField);
  const data = creationDataOf(registry);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SkillFilter>('all');

  const rows = useMemo(
    () =>
      new Map(
        creationAvailableSkills(draft, data, registry).map((id) => [
          id,
          creationSkillRow(draft, data, registry, id),
        ]),
      ),
    [draft, data, registry],
  );
  const spent = creationSkillPointsSpent(draft, data, registry);
  const skillPool = creationSkillPool(data, draft);
  const left = skillPool - spent;
  const legacyMinima = draft.skillMinimaAuto
    ? []
    : creationMissingSkillMinima(draft, data, registry);
  const legacyCost = legacyMinima.reduce((sum, row) => sum + row.cost, 0);
  const names = new Map(registry.skills.map((skill) => [skill.id, skill.name]));
  const freeRow = data.freeLanguage ? rows.get(data.freeLanguage.skillId) : undefined;
  const roleChosen = draft.roleId !== null;
  const needle = searchText(query.trim());

  const listed = [...rows.values()].filter((row) => !row.free);
  const counts: Record<SkillFilter, number> = {
    all: listed.length,
    missing: listed.filter((row) => row.missingPoints > 0 || specialtyMissing(draft, row)).length,
    taken: listed.filter((row) => row.level > 0).length,
    role: listed.filter((row) => row.roleListed).length,
  };
  const filters: { id: SkillFilter; label: string }[] = [
    { id: 'all', label: 'Wszystkie' },
    { id: 'missing', label: 'Braki' },
    { id: 'taken', label: 'Wybrane' },
    ...(draft.method === 'complete' && roleChosen
      ? [{ id: 'role' as const, label: 'Lista Roli' }]
      : []),
  ];

  function shown(skill: CpredSkillDefinition): boolean {
    const row = rows.get(skill.id);
    if (!row || row.free) return false;
    if (needle && !searchText(skill.name).includes(needle)) return false;
    if (filter === 'missing') return row.missingPoints > 0 || specialtyMissing(draft, row);
    if (filter === 'taken') return row.level > 0;
    if (filter === 'role') return row.roleListed;
    return true;
  }
  const groups = groupedSkills(registry)
    .map((group) => ({ ...group, skills: group.skills.filter(shown) }))
    .filter((group) => group.skills.length > 0);

  if (draft.method === 'edgerunner' && !roleChosen) {
    return (
      <div className="creator-step">
        <div className="creator-notice">
          <p>Krawędziarz wydaje punkty wyłącznie na umiejętności z listy swojej Roli.</p>
          <button type="button" className="small-button" onClick={() => goToField('roleId')}>
            Wybierz Rolę
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="creator-step">
      <div className="creator-sticky" data-creation-field="skills">
        <div className="creator-sticky-row">
          <span className={`creator-pool ${poolStateClass(spent, skillPool)}`} role="status">
            Punkty umiejętności: wydane {spent} z {skillPool} · pozostało {left}
          </span>
          {counts.missing > 0 && (
            <span className="creator-pool creator-pool--over">
              Wiersze z brakami: {counts.missing}
            </span>
          )}
        </div>
        <div className="creator-sticky-row">
          <input
            type="search"
            className="creator-search"
            value={query}
            placeholder="Szukaj umiejętności…"
            aria-label="Szukaj umiejętności"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              // Esc empties the search first; an empty field lets it through.
              if (event.key === 'Escape' && query) {
                event.stopPropagation();
                setQuery('');
              }
            }}
          />
          <div className="creator-filters" role="group" aria-label="Pokaż umiejętności">
            {filters.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`creator-filter ${filter === entry.id ? 'creator-filter--on' : ''}`}
                aria-pressed={filter === entry.id}
                onClick={() => setFilter(entry.id)}
              >
                {entry.label} <span className="creator-filter-count">{counts[entry.id]}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <p className="creator-hint">
        {draft.method === 'edgerunner'
          ? `Punkty idą tylko na listę Roli. Podstawowe mają od razu poziom ${data.limits.skillMin}, każda inna wybrana umiejętność — co najmniej ${data.limits.skillMin}; najwyżej ${data.limits.skillMax}.`
          : `Podstawowe mają co najmniej poziom ${data.limits.skillMin} — kreator przydziela je od razu i wlicza koszt do puli. Pozostałe: od 1 do ${data.limits.skillMax}. „Lista Roli” to umiejętności, które Rola zwykle zna — podpowiedź, nie wymóg.`}{' '}
        Oznaczenie ×2: każdy poziom kosztuje 2 pkt.
      </p>

      {legacyMinima.length > 0 && (
        <div className="creator-notice creator-notice--warn" role="status">
          <p>
            <strong>Ten szkic powstał przed automatycznym przydziałem minimów.</strong> Poniżej
            poziomu {data.limits.skillMin}:{' '}
            {legacyMinima
              .map((row) => `${names.get(row.skillId) ?? row.skillId} ${row.level} → ${row.min}`)
              .join(', ')}
            . Przydział kosztuje {legacyCost} pkt: pozostanie {left - legacyCost} zamiast {left}.
            Poziomów wybranych wcześniej nic nie obniży.
          </p>
          <button
            type="button"
            className="small-button small-button--primary"
            disabled={busy}
            onClick={() => void patch({ skillMinimaAuto: true })}
          >
            Przydziel minima (−{legacyCost} pkt)
          </button>
        </div>
      )}

      {freeRow && data.freeLanguage && (
        <FreeLanguageCard
          draft={draft}
          row={freeRow}
          onPickName={() => goToField('lifepath.language')}
        />
      )}

      {groups.length === 0 && (
        <p className="creator-empty">Żadna umiejętność nie pasuje do wyszukiwania i filtra.</p>
      )}
      {groups.map((group) => (
        <section key={group.id} className="creator-skill-group">
          <h4>{group.label}</h4>
          <ul>
            {group.skills.map((skill) => (
              <SkillRow key={skill.id} skill={skill} draft={draft} row={rows.get(skill.id)!} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/**
 * The free Culture of Origin language, apart from the list: it has no buttons,
 * costs nothing as a language and still carries the street slang's minimum.
 */
function FreeLanguageCard({
  draft,
  row,
  onPickName,
}: {
  draft: CpredCreationDraft;
  row: CpredCreationSkillRow;
  onPickName: () => void;
}) {
  const registry = useCharacterStore((s) => s.registry);
  const skill = registry.skills.find((entry) => entry.id === row.skillId);
  const name = draft.lifepath.language.trim();
  const stat = skill ? CPRED_STAT_LABELS[skill.stat] : null;
  return (
    <div className="creator-free-language">
      <p>
        <strong>Język kultury pochodzenia: {name || 'jeszcze nie wybrany'}</strong> · poziom{' '}
        {row.level} za darmo
        {stat && (
          <span className="creator-skill-stat">
            {' '}
            ·{' '}
            {row.statValue === null
              ? `${stat.name}: jeszcze nieustalona`
              : `${stat.name} ${row.statValue} + ${row.level} = ${row.checkBase}`}
          </span>
        )}
      </p>
      {row.cost > 0 && (
        <p className="creator-hint">
          Minimum slangu ulicznego (umiejętność podstawowa) kosztuje {row.cost} pkt i jest wliczone
          w pulę — na karcie oba języki dzielą jeden wiersz „Język {row.level}”.
        </p>
      )}
      {!name && (
        <button type="button" className="small-button" onClick={onPickName}>
          Wybierz język w Ścieżce Życia
        </button>
      )}
    </div>
  );
}
