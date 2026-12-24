import type { CpredCreationDraft, CpredValidationIssue } from '@vtt/shared';
import { CPRED_CREATION_STEPS } from '@vtt/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { useCharacterStore } from '../../stores/characterStore.js';
import { COMBAT_LOCKED_HINT, useCombatLocked } from '../../stores/combatStore.js';
import { useCreationStore } from '../../stores/creationStore.js';
import { draftSummaryLines, type CreatorQuestion } from './CreatorDialog.js';
import { issuesCountText } from './draft-issues.js';

/** Stopka: krok w tył i w przód, licznik braków, „Utwórz postać” i kosz MG. */
export function CreatorFooter({
  draft,
  isGm,
  issues,
  onFinish,
  ask,
}: {
  draft: CpredCreationDraft;
  isGm: boolean;
  /** Tak, jak wypisuje je podsumowanie — dziesięć pustych Cech to jeden brak. */
  issues: CpredValidationIssue[];
  onFinish: () => void;
  ask: (question: CreatorQuestion) => void;
}) {
  const patch = useCreationStore((s) => s.patch);
  const busy = useCreationStore((s) => s.busy);
  const discard = useCreationStore((s) => s.discard);
  const roles = useCharacterStore((s) => s.registry.roles);
  const campaign = useAuthStore((s) => s.activeCampaign);
  // 21.10.2026: szkic można w walce przeglądać i poprawiać, nie zakończyć.
  const inCombat = useCombatLocked();
  const stepIndex = CPRED_CREATION_STEPS.indexOf(draft.step);
  const onSummary = draft.step === 'summary';
  return (
    <footer className="creator-footer">
      <button
        type="button"
        className="small-button"
        disabled={stepIndex === 0}
        onClick={() => void patch({ step: CPRED_CREATION_STEPS[stepIndex - 1] })}
      >
        ← Wstecz
      </button>
      {issues.length === 0 ? (
        // Not „Postać gotowa": the wizard's rules are met, the book's
        // starting kit is not (Moda, pakiet, cyborgizacje — naprawa 3a).
        <span className="creator-issues-count">Wymagania kreatora spełnione</span>
      ) : onSummary ? (
        <span className="creator-issues-count">{issuesCountText(issues.length)} — lista wyżej</span>
      ) : (
        <button
          type="button"
          className="creator-issues-count creator-issues-link"
          onClick={() => void patch({ step: 'summary' })}
          title="Pokaż wszystkie braki w podsumowaniu"
        >
          {issuesCountText(issues.length)} — pokaż
        </button>
      )}
      {onSummary ? (
        <button
          type="button"
          className="small-button small-button--primary"
          disabled={busy || issues.length > 0 || inCombat}
          title={inCombat ? COMBAT_LOCKED_HINT : undefined}
          onClick={onFinish}
        >
          Utwórz postać
        </button>
      ) : (
        <button
          type="button"
          className="small-button"
          onClick={() => void patch({ step: CPRED_CREATION_STEPS[stepIndex + 1] })}
        >
          Dalej →
        </button>
      )}
      {/* Decyzja MG z 24.09: a player's draft goes only by the GM's hand. */}
      {isGm ? (
        <button
          type="button"
          className="small-button small-button--danger"
          onClick={() =>
            ask({
              title: 'Wyrzucić szkic postaci?',
              lost: draftSummaryLines(draft, roles),
              note:
                campaign && !campaign.sandbox
                  ? `Kampania „${campaign.name}” nie jest oznaczona jako poligon.`
                  : undefined,
              confirmLabel: 'Wyrzuć szkic',
              onConfirm: () => void discard(),
            })
          }
          title="Kasuje szkic razem z tym, co już wybrano"
        >
          🗑 Wyrzuć szkic
        </button>
      ) : (
        <span
          className="creator-hint creator-footer-hint"
          title="Zasada z początku kreatora: szkic wyrzuca tylko MG"
        >
          Szkic wyrzuca tylko MG
        </span>
      )}
    </footer>
  );
}
