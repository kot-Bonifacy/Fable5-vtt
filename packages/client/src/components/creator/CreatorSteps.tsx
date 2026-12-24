import type { CpredCreationDraft, CpredValidationIssue } from '@vtt/shared';
import { CPRED_CREATION_STEPS, CPRED_CREATION_STEP_LABELS } from '@vtt/shared';
import { useCreationStore } from '../../stores/creationStore.js';
import { countIssuesByStep } from './draft-issues.js';

/** Zakładki kroków: gdzie jestem, co gotowe i ile braków zostało. */
export function CreatorSteps({
  draft,
  issues,
}: {
  draft: CpredCreationDraft;
  issues: CpredValidationIssue[];
}) {
  const patch = useCreationStore((s) => s.patch);
  const draftId = useCreationStore((s) => s.draftId);
  const visited = useCreationStore((s) => s.visited);
  const visitedIndex =
    visited.draftId === draftId ? visited.index : CPRED_CREATION_STEPS.indexOf(draft.step);
  const openByStep = countIssuesByStep(issues);
  return (
    <nav className="sheet-tabs creator-steps" aria-label="Kroki kreatora">
      {CPRED_CREATION_STEPS.map((tab, index) => {
        const current = draft.step === tab;
        const open = openByStep.get(tab) ?? 0;
        // A step counts once the player has been there and moved on;
        // the one on screen explains itself field by field.
        const judged = index <= visitedIndex && !current && tab !== 'summary';
        const state = !judged ? 'none' : open > 0 ? 'open' : 'done';
        const label = CPRED_CREATION_STEP_LABELS[tab];
        return (
          <button
            key={tab}
            type="button"
            className={`sheet-tab ${current ? 'sheet-tab--active' : ''}`}
            aria-current={current ? 'step' : undefined}
            title={
              state === 'open'
                ? `${label}: ${open} do uzupełnienia`
                : state === 'done'
                  ? `${label}: gotowe`
                  : label
            }
            onClick={() => void patch({ step: tab })}
          >
            <span className="creator-step-number">{index + 1}</span>
            {label}
            {state === 'open' && (
              <span className="creator-step-badge creator-step-badge--open">
                {open}
                <span className="visually-hidden"> do uzupełnienia</span>
              </span>
            )}
            {state === 'done' && (
              <span className="creator-step-badge creator-step-badge--done" aria-hidden>
                ✓
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
