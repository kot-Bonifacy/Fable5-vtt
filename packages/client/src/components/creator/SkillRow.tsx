import { useId, useState, type KeyboardEvent } from 'react';
import type { CpredCreationDraft, CpredCreationSkillRow, CpredSkillDefinition } from '@vtt/shared';
import {
  CPRED_STAT_LABELS,
  cpredSkillNeedsSpecialty,
  creationDataOf,
  creationSkillRow,
  SKILL_SPECIALTY_MAX_LENGTH,
} from '@vtt/shared';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useCreationStore } from '../../stores/creationStore.js';
import { useDraftFieldText } from './draft-field.js';

/**
 * Przykłady dziedzin wprost z opisów umiejętności w danych — to lista
 * przykładów, nie enum, więc podpowiedź, a nie wybór z listy.
 */
const CREATOR_SPECIALTY_HINTS: Record<string, string> = {
  science: 'np. Fizyka',
  'local-expert': 'np. Watson',
  'play-instrument': 'np. gitara',
  'martial-arts': 'np. karate',
};

export function SkillRow({
  skill,
  draft,
  row,
}: {
  skill: CpredSkillDefinition;
  draft: CpredCreationDraft;
  row: CpredCreationSkillRow;
}) {
  const registry = useCharacterStore((s) => s.registry);
  const patch = useCreationStore((s) => s.patch);
  const data = creationDataOf(registry);
  const stat = CPRED_STAT_LABELS[skill.stat];
  const [explained, setExplained] = useState(false);
  const descriptionId = useId();

  // „W czym?" — Nauka, Wiedza lokalna, Gra na instrumencie i Sztuki walki nie
  // znaczą nic bez dziedziny (s. 81), a Język ma swoją przy kulturze pochodzenia.
  const needsSpecialty = cpredSkillNeedsSpecialty(skill.id) && !row.free;
  const specialtyField = useDraftFieldText(
    draft.skillSpecialties[skill.id] ?? '',
    draft,
    `skillSpecialties.${skill.id}`,
  );
  const specialty = specialtyField.text;
  const missingSpecialty = needsSpecialty && !row.basic && row.level > 0 && !specialty.trim();
  const missing = row.missingPoints > 0 || missingSpecialty;

  // The next level is read off the newest draft inside the queue, so two quick
  // clicks step twice instead of sending the same level twice.
  function changeLevel(direction: 'up' | 'down') {
    void patch((current) => {
      const fresh = creationSkillRow(current, data, registry, skill.id);
      const next = direction === 'up' ? fresh.up : fresh.down;
      return next === null ? {} : { skills: { ...current.skills, [skill.id]: next } };
    });
  }

  function setSpecialty(next: string) {
    specialtyField.setText(next);
    specialtyField.write((current) => ({
      skillSpecialties: { ...current.skillSpecialties, [skill.id]: next },
    }));
  }

  // Naprawa 2b: the level is one keyboard stop — arrows step it the way the
  // buttons do, and the buttons stay out of the Tab order (66 rows × 2).
  function onLevelKey(event: KeyboardEvent<HTMLElement>) {
    const up = event.key === 'ArrowUp' || event.key === 'ArrowRight' || event.key === '+';
    const down = event.key === 'ArrowDown' || event.key === 'ArrowLeft' || event.key === '-';
    if (!up && !down) return;
    event.preventDefault();
    if (up ? row.up !== null : row.down !== null) changeLevel(up ? 'up' : 'down');
  }

  const upTitle =
    row.up === null
      ? `${skill.name}: najwyżej poziom ${row.max}`
      : `Podnieś ${skill.name} do ${row.up} (+${(row.up - row.level) * row.multiplier} pkt)`;
  const downTitle =
    row.down === null
      ? row.basic && row.level > 0
        ? `${skill.name} jest podstawowa — nie schodzi poniżej ${row.min}`
        : `${skill.name}: poziom 0`
      : `Obniż ${skill.name} do ${row.down} (−${(row.level - row.down) * row.multiplier} pkt)`;

  return (
    <li
      className={`creator-skill${row.level > 0 ? ' creator-skill--taken' : ''}${
        missing ? ' creator-skill--missing' : ''
      }`}
      data-creation-field={`skills.${skill.id}`}
    >
      <div className="creator-skill-main">
        <span className="creator-skill-name">
          {skill.name}
          {skill.description && (
            <button
              type="button"
              className="creator-skill-explain"
              aria-expanded={explained}
              aria-controls={descriptionId}
              title={explained ? `Schowaj opis: ${skill.name}` : `Co obejmuje ${skill.name}?`}
              aria-label={explained ? `Schowaj opis: ${skill.name}` : `Opis: ${skill.name}`}
              onClick={() => setExplained((open) => !open)}
            >
              ?
            </button>
          )}
        </span>
        <span className="creator-skill-controls">
          <button
            type="button"
            className="small-button"
            tabIndex={-1}
            title={downTitle}
            aria-label={downTitle}
            disabled={row.down === null}
            onClick={() => changeLevel('down')}
          >
            −
          </button>
          <strong
            className={`creator-skill-level${row.level === 0 ? ' creator-skill-level--zero' : ''}`}
            role="spinbutton"
            tabIndex={0}
            aria-label={`${skill.name}: poziom`}
            aria-valuenow={row.level}
            aria-valuemin={row.basic ? row.min : 0}
            aria-valuemax={row.max}
            title={`${skill.name}: poziom ${row.level}. Strzałki ↑ ↓ zmieniają poziom.`}
            onKeyDown={onLevelKey}
          >
            {row.level}
          </strong>
          <button
            type="button"
            className="small-button"
            tabIndex={-1}
            title={upTitle}
            aria-label={upTitle}
            disabled={row.up === null}
            onClick={() => changeLevel('up')}
          >
            +
          </button>
        </span>
        <span className="creator-skill-cost">{row.cost} pkt</span>
      </div>
      <div className="creator-skill-meta">
        {row.basic && (
          <span className="creator-tag creator-tag--required">Podstawowa · min. {row.min}</span>
        )}
        {row.multiplier > 1 && (
          <span
            className="creator-tag creator-tag--x2"
            title={`Każdy poziom kosztuje ${row.multiplier} pkt`}
          >
            ×{row.multiplier}
          </span>
        )}
        {draft.method === 'complete' && row.roleListed && (
          <span
            className="creator-tag creator-tag--hint"
            title="Umiejętność z listy wybranej Roli — podpowiedź, nie wymóg"
          >
            lista Roli
          </span>
        )}
        <span
          className="creator-skill-stat"
          title={`Test: ${stat.name} + poziom umiejętności + 1k10`}
        >
          {row.statValue === null
            ? `${stat.name}: jeszcze nieustalona`
            : `${stat.name} ${row.statValue} + ${row.level} = ${row.checkBase}`}
        </span>
      </div>
      {explained && skill.description && (
        <p id={descriptionId} className="creator-skill-description">
          {skill.description}
        </p>
      )}
      {row.missingPoints > 0 && (
        <p className="creator-skill-problem">
          Brakuje {row.missingPoints} pkt do minimum {row.min}.
        </p>
      )}
      {needsSpecialty && (row.level > 0 || specialty) && (
        <label className="creator-skill-specialty-row">
          <span>{row.basic ? 'Dziedzina (opcjonalnie)' : 'Dziedzina'}</span>
          <input
            type="text"
            className={`creator-skill-specialty${
              missingSpecialty ? ' creator-skill-specialty--missing' : ''
            }`}
            data-creation-field={`skillSpecialties.${skill.id}`}
            value={specialty}
            maxLength={SKILL_SPECIALTY_MAX_LENGTH}
            placeholder={CREATOR_SPECIALTY_HINTS[skill.id] ?? 'w czym?'}
            onFocus={specialtyField.onFocus}
            onBlur={specialtyField.onBlur}
            onChange={(e) => setSpecialty(e.target.value)}
            aria-invalid={missingSpecialty || undefined}
          />
        </label>
      )}
      {missingSpecialty && (
        <p className="creator-skill-problem">
          Wpisz dziedzinę — podręcznik każe ją wybrać, bez niej postaci nie da się utworzyć.
        </p>
      )}
    </li>
  );
}
