import { useMemo } from 'react';
import type {
  CpredCharacterData,
  CpredCreationData,
  CpredCreationDraft,
  CpredValidationIssue,
} from '@vtt/shared';
import {
  CPRED_CREATION_METHOD_LABELS,
  CPRED_CREATION_STEP_LABELS,
  CPRED_CREATION_STEPS,
  CPRED_STAT_IDS,
  CPRED_STAT_LABELS,
  cpredSkillLabel,
  creationDataOf,
  creationIssueStep,
  creationOutcome,
  creationPreview,
} from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { useSceneStore } from '../../stores/sceneStore.js';
import { CreatorLeftOutside, CreatorRoleChores } from './AfterCreation.js';
import { CreatorNoStockWarning } from './CreatorNoStockWarning.js';
import { SummaryGear } from './SummaryGear.js';

export function SummaryStep({
  draft,
  isGm,
  players,
  ownerId,
  onOwnerChange,
  issues,
  onGoTo,
}: {
  draft: CpredCreationDraft;
  isGm: boolean;
  players: { id: string; name: string }[];
  ownerId: string;
  onOwnerChange: (value: string) => void;
  issues: CpredValidationIssue[];
  onGoTo: (field: string) => void;
}) {
  const registry = useCharacterStore((s) => s.registry);
  const entriesById = useCompendiumStore((s) => s.entries);
  const weaponTypes = useCompendiumStore((s) => s.weaponTypeById);
  const userName = useAuthStore((s) => s.user?.name ?? '');
  const scenes = useSceneStore((s) => s.scenes);
  const viewedScene = useSceneStore((s) => s.scene);
  const data = creationDataOf(registry);
  const role = registry.roles.find((entry) => entry.id === draft.roleId);
  const owned = !isGm || ownerId !== '';
  // Naprawa 3a: the summary reads the sheet `creation:finish` is about to write
  // — rows, change and lifestyle — not a second description of the draft.
  const outcome = useMemo(
    () =>
      creationOutcome(
        draft,
        data,
        registry,
        (entryId: string) => entriesById[entryId],
        { weaponTypeById: new Map(Object.entries(weaponTypes)) },
        owned,
      ),
    [draft, data, registry, entriesById, weaponTypes, owned],
  );
  const { sheet } = outcome;
  const preview = creationPreview(sheet.stats);
  // Unset stats read as the minimum in `creationStats`; a „PW 20" computed from
  // them would look like a result, so the derived values wait for all ten.
  const statsSet = CPRED_STAT_IDS.every((id) => draft.stats[id] !== undefined);
  const derived = (value: number) => (statsSet ? value : '—');
  // A player only ever sees the scene the table is on; the GM has the list.
  const activeScene = isGm
    ? (scenes.find((scene) => scene.active) ?? null)
    : viewedScene
      ? { name: viewedScene.name }
      : null;

  return (
    <div className="creator-step creator-summary">
      <SummaryIssues issues={issues} onGoTo={onGoTo} />
      {/* The name lives in „Opis" — one field, one place. Here it is what the
          card will say, next to the face that goes with it. */}
      <p className="creator-summary-name">
        {draft.portraitUrl ? <img src={draft.portraitUrl} alt="" /> : null}
        <strong>{draft.name.trim() || 'Bez imienia'}</strong>
        <span className="creator-hint">
          {role?.name ?? 'Rola niewybrana'} · {CPRED_CREATION_METHOD_LABELS[draft.method]}
          {draft.portraitUrl ? '' : ' · bez portretu'}
        </span>
      </p>

      <dl className="creator-facts">
        <div>
          <dt>Właściciel</dt>
          <dd>
            {isGm ? (
              <select
                aria-label="Właściciel postaci"
                value={ownerId}
                onChange={(e) => onOwnerChange(e.target.value)}
              >
                <option value="">NPC (MG)</option>
                {players.map((player) => (
                  <option key={player.id} value={player.id}>
                    {player.name}
                  </option>
                ))}
              </select>
            ) : (
              `Ty (${userName})`
            )}
          </dd>
        </div>
        <div>
          <dt>Żeton</dt>
          <dd>
            {!draft.placeToken
              ? 'Bez żetonu na mapie.'
              : activeScene
                ? `Stanie na aktywnej scenie „${activeScene.name}”.`
                : 'Brak aktywnej sceny — stanie sam, gdy MG ją włączy.'}
          </dd>
        </div>
        <div>
          <dt>Zdolność Specjalna</dt>
          <dd>{role ? `${role.ability} ${sheet.roleAbilityRank}` : '—'}</dd>
        </div>
      </dl>

      <section className="creator-summary-section" aria-label="Cechy i wartości pochodne">
        <h4>Cechy</h4>
        <dl className="creator-summary-stats">
          {CPRED_STAT_IDS.map((id) => (
            <div key={id} title={CPRED_STAT_LABELS[id].name}>
              <dt>{CPRED_STAT_LABELS[id].abbr}</dt>
              <dd>{draft.stats[id] ?? '—'}</dd>
            </div>
          ))}
        </dl>
        {statsSet ? null : (
          <p className="creator-hint">
            Wartości pochodne policzą się po ustaleniu wszystkich Cech.
          </p>
        )}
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
          <div>
            <dt>Szczęście</dt>
            <dd>{derived(sheet.luckCurrent)}</dd>
          </div>
        </dl>
      </section>

      <SummarySkills sheet={sheet} data={data} />

      <SummaryGear sheet={sheet} budget={outcome.budget} spent={outcome.spent} npc={!owned} />
      <CreatorNoStockWarning sheet={sheet} />

      <section className="creator-summary-section" aria-label="Po utworzeniu postaci">
        <h4>Po utworzeniu postaci</h4>
        <CreatorLeftOutside draft={draft} data={data} />
      </section>

      <CreatorRoleChores sheet={sheet} upcoming />

      <section className="creator-summary-section" aria-label="Ścieżka Życia">
        <h4>Ścieżka Życia</h4>
        <LifepathSummary draft={draft} />
      </section>
    </div>
  );
}

/** The skills exactly as the sheet will list them — free language included. */
function SummarySkills({ sheet, data }: { sheet: CpredCharacterData; data: CpredCreationData }) {
  const registry = useCharacterStore((s) => s.registry);
  const taken = registry.skills.filter((skill) => (sheet.skills[skill.id] ?? 0) > 0);
  return (
    <section className="creator-summary-section" aria-label="Umiejętności">
      <h4>Umiejętności ({taken.length})</h4>
      {taken.length === 0 ? (
        <p className="creator-hint">Żadnej.</p>
      ) : (
        <ul className="creator-summary-skills">
          {taken.map((skill) => (
            <li key={skill.id}>
              {cpredSkillLabel(skill, sheet)} <b>{sheet.skills[skill.id]}</b>
              {data.freeLanguage?.skillId === skill.id ? (
                <span className="creator-hint"> · darmowy język kultury</span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * What still stands between the draft and „Utwórz postać", grouped by the step
 * that fixes it — the same list the server refuses with, each line one click
 * away from its field. Ten unset stats read as one line, not ten.
 */
function SummaryIssues({
  issues,
  onGoTo,
}: {
  issues: CpredValidationIssue[];
  onGoTo: (field: string) => void;
}) {
  if (issues.length === 0) {
    return (
      <p className="creator-notice creator-notice--done" role="status">
        Wszystkie wymagania kreatora spełnione — możesz utworzyć postać.
      </p>
    );
  }
  return (
    <section className="creator-issues" aria-label="Braki do uzupełnienia">
      <h4>Zanim utworzysz postać</h4>
      {CPRED_CREATION_STEPS.map((step) => {
        const lines = issues.filter((issue) => creationIssueStep(issue.field) === step);
        if (lines.length === 0) return null;
        return (
          <div key={step} className="creator-issues-group">
            <h5>{CPRED_CREATION_STEP_LABELS[step]}</h5>
            <ul>
              {lines.map((line) => (
                <li key={`${line.field}:${line.message}`}>
                  <span>{line.message}</span>
                  <button
                    type="button"
                    className="small-button"
                    onClick={() => onGoTo(line.field)}
                    aria-label={`Przejdź do pola: ${line.message}`}
                  >
                    Przejdź
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

/** What the Lifepath step collected, in one paragraph. */
function LifepathSummary({ draft }: { draft: CpredCreationDraft }) {
  const { lifepath } = draft;
  const said = [
    lifepath.culture && `pochodzenie: ${lifepath.culture}`,
    lifepath.personality && `charakter: ${lifepath.personality}`,
    lifepath.familyBackground && `rodzina: ${lifepath.familyBackground}`,
    lifepath.lifeGoal && `cel: ${lifepath.lifeGoal}`,
  ].filter(Boolean);
  const people = [
    lifepath.friends.length > 0 && `przyjaciele: ${lifepath.friends.length}`,
    lifepath.enemies.length > 0 && `wrogowie: ${lifepath.enemies.length}`,
    lifepath.tragicLoves.length > 0 && `miłości: ${lifepath.tragicLoves.length}`,
  ].filter(Boolean);

  return (
    <p className="creator-hint">
      {said.length === 0 && people.length === 0
        ? 'Pusta — można ją wypełnić teraz albo później na karcie.'
        : [...said, ...people].join(' · ')}
      {lifepath.roleAnswers.length > 0 && ` · Rola: ${lifepath.roleAnswers.length} odpowiedzi`}
    </p>
  );
}
