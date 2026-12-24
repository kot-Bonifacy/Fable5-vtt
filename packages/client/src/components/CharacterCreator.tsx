import { useEffect, useState } from 'react';
import type { CpredCreationDraft } from '@vtt/shared';
import {
  CPRED_CREATION_METHOD_LABELS,
  ROLE_GM,
  creationDataOf,
  creationIssueStep,
} from '@vtt/shared';
import { creationErrorText, finishCreation } from '../socket.js';
import { useAuthStore } from '../stores/authStore.js';
import { ensureCpredDataLoaded, useCharacterStore } from '../stores/characterStore.js';
import { enqueueCreationCall, useCreationStore } from '../stores/creationStore.js';
import { useWindowPlacement } from '../window-placement.js';
import { CreationRulesDialog } from './CreationGate.js';
import { CreatorDialog, type CreatorQuestion } from './creator/CreatorDialog.js';
import { CreatorFinishedScreen, type CreatorFinished } from './creator/CreatorFinishedScreen.js';
import { CreatorFooter } from './creator/CreatorFooter.js';
import { CreatorSteps } from './creator/CreatorSteps.js';
import { DetailsStep } from './creator/DetailsStep.js';
import { summaryLines } from './creator/draft-issues.js';
import { focusCreationField } from './creator/focus-field.js';
import { GearStep } from './creator/GearStep.js';
import { LifepathStep } from './creator/LifepathStep.js';
import { useCampaignPlayers } from './creator/players.js';
import { RoleStep } from './creator/RoleStep.js';
import { SkillsStep } from './creator/SkillsStep.js';
import { StatsStep } from './creator/StatsStep.js';
import { SummaryStep } from './creator/SummaryStep.js';
import { useDraftIssues } from './creator/use-draft-issues.js';
import { WindowResizeGrip } from './WindowResizeGrip.js';

/**
 * The character creator (stage 25a) — a floating window in the same idiom as
 * the sheet, so the map stays visible and the day/night theme from 27a already
 * fits it.
 *
 * Seven steps with free movement between them: Role, Stats, Skills, Lifepath
 * (stage 25b), Gear, Description and Summary (stage 25c). Nothing here computes
 * a rule on its own — the pools, the ceilings, the Lifepath tables, the prices
 * and the list of what is still missing all come from `shared/systems/cpred`,
 * which is the same code the server refuses with.
 */
export function CharacterCreator() {
  const open = useCreationStore((s) => s.open);
  return (
    <>
      <CreationRulesDialog />
      {open && <CreatorWindow />}
    </>
  );
}

function CreatorWindow() {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const registry = useCharacterStore((s) => s.registry);
  const openSheet = useCharacterStore((s) => s.openSheet);
  const draft = useCreationStore((s) => s.draft);
  const draftId = useCreationStore((s) => s.draftId);
  const busy = useCreationStore((s) => s.busy);
  const closeCreator = useCreationStore((s) => s.closeCreator);
  const pendingPatch = useCreationStore((s) => s.pendingPatch);
  const markVisited = useCreationStore((s) => s.markVisited);
  const focusField = useCreationStore((s) => s.focusField);
  const clearFocusField = useCreationStore((s) => s.clearFocusField);

  const placement = useWindowPlacement('creator', () => ({ x: 120, y: 60 }));
  const [ownerId, setOwnerId] = useState('');
  const [finished, setFinished] = useState<CreatorFinished | null>(null);
  // Naprawa 3d: „Przejdź" and „Pokaż kartę" on the last screen open the card
  // **under** this window (sheets sit at z-index 300+, the wizard at 320), so
  // at laptop widths the panel they promised was hidden. The wizard steps
  // behind the sheets instead of closing — the retry for the token lives here
  // — and comes back to the front at the first click into it.
  const [behind, setBehind] = useState(false);
  const [question, setQuestion] = useState<CreatorQuestion | null>(null);
  const players = useCampaignPlayers(isGm);
  const step = draft?.step;

  useEffect(() => {
    if (step) markVisited(step);
  }, [step, draftId, markVisited]);

  // „Przejdź" in the summary: once the step it asked for is on screen, bring
  // the field into view and give it the keyboard.
  useEffect(() => {
    // The step is committed by the time an effect runs; no frame is awaited,
    // because a hidden tab gets none.
    if (!focusField || !step || creationIssueStep(focusField) !== step) return;
    const root = placement.ref.current;
    if (root) focusCreationField(root, focusField);
    clearFocusField();
  }, [focusField, step, clearFocusField, placement.ref]);

  useEffect(() => {
    ensureCpredDataLoaded();
  }, []);

  async function finish() {
    const creation = useCreationStore.getState();
    if (!(await creation.retry())) return;
    creation.setBusy(true);
    creation.setError(null);
    const ack = await enqueueCreationCall(() =>
      useCreationStore.getState().pendingPatch
        ? Promise.resolve({ ok: false as const, error: 'CREATION_SAVE_PENDING' })
        : finishCreation({
            draftId: draftId ?? undefined,
            ...(isGm ? { ownerId: ownerId === '' ? null : ownerId } : {}),
          }),
    );
    creation.setBusy(false);
    if (!ack.ok || !ack.data) {
      creation.setError(creationErrorText(ack.ok ? undefined : ack.error));
      return;
    }
    // The finished sheet opens straight away, and the wizard stays on a last
    // screen (naprawa 3a): where the token went, and what the book gives that
    // the wizard did not — a silent close read as „wszystko gotowe".
    if (!finished) openSheet(ack.data.id);
    const finishedDraft = finished?.draft ?? draft;
    if (finishedDraft) setFinished({ result: ack.data, draft: finishedDraft });
    // The draft is gone from the server — „Wznów szkic…" must not outlive it
    // on the „Postacie" tab. The last screen reads `finished.draft`, so the
    // store's copy can go now rather than when the window closes.
    creation.setPeek(null);
    // The consent bought this one character (24.09); the next one is asked for.
    if (!isGm) creation.setPermit({ status: 'none', rulesAccepted: false });
    creation.setDraft(null);
    setBehind(false);
  }

  return (
    <section
      ref={placement.ref}
      className="sheet-window sheet-window--paper creator-window"
      style={{ ...placement.style, zIndex: behind ? 290 : 320 }}
      onPointerDownCapture={() => setBehind(false)}
      aria-label="Kreator postaci"
      // Naprawa 2b: keys pressed inside the window are the window's — Tab
      // walks its fields instead of cycling figures on the map.
      data-owns-keys
    >
      <div className="sheet-header" {...placement.dragProps}>
        <span className="sheet-title">
          <span className="sheet-title-name">Kreator postaci</span>
          {draft && (
            <span className="sheet-title-role">{CPRED_CREATION_METHOD_LABELS[draft.method]}</span>
          )}
        </span>
        <span className={`sheet-save sheet-save--${busy ? 'saving' : 'idle'}`}>
          {busy ? 'Zapisywanie…' : ''}
        </span>
        <button
          type="button"
          className="sheet-close"
          onClick={closeCreator}
          title="Schowaj kreator"
          aria-label="Schowaj kreator"
        >
          ✕
        </button>
      </div>

      {pendingPatch && <UnsavedChange ask={setQuestion} />}

      {finished ? (
        <CreatorFinishedScreen
          finished={finished}
          busy={busy}
          onRetryToken={() => void finish()}
          onOpenSheet={() => {
            openSheet(finished.result.id);
            setBehind(true);
          }}
          onGo={() => setBehind(true)}
          onClose={() => {
            closeCreator();
            useCreationStore.getState().setDraft(null);
          }}
        />
      ) : creationDataOf(registry).roles.length === 0 ? (
        <p className="creator-empty">
          Brak danych tworzenia postaci — kreator nie ma z czego czytać tabel Ról. Uruchom
          <code> tools/import/parse-creation.py</code>.
        </p>
      ) : !draft ? (
        <NoDraft />
      ) : (
        <DraftSteps
          draft={draft}
          isGm={isGm}
          owner={{ players, ownerId, onOwnerChange: setOwnerId }}
          onFinish={() => void finish()}
          ask={setQuestion}
        />
      )}
      {question && <CreatorDialog question={question} onClose={() => setQuestion(null)} />}
      <WindowResizeGrip resizeProps={placement.resizeProps} />
    </section>
  );
}

/** Zapis, którego serwer nie potwierdził: ponowić albo wczytać to, co ma serwer. */
function UnsavedChange({ ask }: { ask: (question: CreatorQuestion) => void }) {
  const busy = useCreationStore((s) => s.busy);
  const retry = useCreationStore((s) => s.retry);
  return (
    <div role="alert" className="creator-error">
      Zapis wymaga ponowienia. Kolejne zmiany czekają.
      <button type="button" disabled={busy} onClick={() => void retry()}>
        Ponów zapis
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() =>
          ask({
            title: 'Wczytać szkic z serwera?',
            lost: [
              'Zmiany, których serwer nie potwierdził: ta, która czeka na ponowienie, i wszystkie wprowadzone po niej.',
            ],
            confirmLabel: 'Odrzuć zmiany i wczytaj',
            onConfirm: () => void useCreationStore.getState().reload(),
          })
        }
      >
        Wczytaj zapis serwera
      </button>
    </div>
  );
}

/**
 * 20.10: a refused start used to leave „Wczytuję szkic…" here for good — the
 * error line lives under the footer, which needs a draft.
 */
function NoDraft() {
  const error = useCreationStore((s) => s.error);
  const busy = useCreationStore((s) => s.busy);
  const reload = useCreationStore((s) => s.reload);
  if (!error || busy) return <p className="creator-empty">Wczytuję szkic…</p>;
  return (
    <div className="creator-empty" role="alert">
      <p className="auth-error">{error}</p>
      <button type="button" className="small-button" onClick={() => void reload()}>
        Spróbuj ponownie
      </button>
    </div>
  );
}

/** Szkic na ekranie: zakładki, jeden z siedmiu kroków i stopka. */
function DraftSteps({
  draft,
  isGm,
  owner,
  onFinish,
  ask,
}: {
  draft: CpredCreationDraft;
  isGm: boolean;
  owner: {
    players: { id: string; name: string }[];
    ownerId: string;
    onOwnerChange: (value: string) => void;
  };
  onFinish: () => void;
  ask: (question: CreatorQuestion) => void;
}) {
  const error = useCreationStore((s) => s.error);
  const goToField = useCreationStore((s) => s.goToField);
  // Counted as the summary lists them: ten unset stats are one line there, so
  // they are one on the tab and in the footer too.
  const issues = summaryLines(useDraftIssues(draft, isGm));
  return (
    <>
      <CreatorSteps draft={draft} issues={issues} />
      <div className="sheet-body creator-body">
        {draft.step === 'role' && <RoleStep draft={draft} ask={ask} />}
        {draft.step === 'stats' && <StatsStep draft={draft} />}
        {draft.step === 'skills' && <SkillsStep draft={draft} />}
        {draft.step === 'lifepath' && <LifepathStep draft={draft} />}
        {draft.step === 'gear' && <GearStep draft={draft} />}
        {draft.step === 'details' && <DetailsStep draft={draft} />}
        {draft.step === 'summary' && (
          <SummaryStep draft={draft} isGm={isGm} {...owner} issues={issues} onGoTo={goToField} />
        )}
      </div>
      <CreatorFooter draft={draft} isGm={isGm} issues={issues} onFinish={onFinish} ask={ask} />
      {error && <p className="auth-error creator-error">{error}</p>}
    </>
  );
}
