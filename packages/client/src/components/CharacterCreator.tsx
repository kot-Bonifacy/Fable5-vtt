import { useEffect, useMemo, useState } from 'react';
import type { CampaignDetail } from '@vtt/shared';
import {
  CPRED_CREATION_METHOD_LABELS,
  CPRED_CREATION_STEP_LABELS,
  CPRED_CREATION_STEPS,
  creationDataOf,
  creationIssues,
  creationIssueStep,
  ROLE_GM,
} from '@vtt/shared';
import { apiGet } from '../api.js';
import { creationErrorText, finishCreation } from '../socket.js';
import { useAuthStore } from '../stores/authStore.js';
import { ensureCpredDataLoaded, useCharacterStore } from '../stores/characterStore.js';
import { COMBAT_LOCKED_HINT, useCombatLocked } from '../stores/combatStore.js';
import { useCompendiumStore } from '../stores/compendiumStore.js';
import { enqueueCreationCall, useCreationStore } from '../stores/creationStore.js';
import { useWindowPlacement } from '../window-placement.js';
import { CreationRulesDialog } from './CreationGate.js';
import { WindowResizeGrip } from './WindowResizeGrip.js';
import { CreatorDialog, draftSummaryLines, type CreatorQuestion } from './creator/CreatorDialog.js';
import { CreatorFinishedScreen, type CreatorFinished } from './creator/CreatorFinishedScreen.js';
import { DetailsStep } from './creator/DetailsStep.js';
import { GearStep } from './creator/GearStep.js';
import { LifepathStep } from './creator/LifepathStep.js';
import { RoleStep } from './creator/RoleStep.js';
import { SkillsStep } from './creator/SkillsStep.js';
import { StatsStep } from './creator/StatsStep.js';
import { SummaryStep } from './creator/SummaryStep.js';
import { countIssuesByStep, issuesCountText, summaryLines } from './creator/draft-issues.js';
import { focusCreationField } from './creator/focus-field.js';
import { useCreationShopRules } from './creator/shop-rules.js';

/** Same wording as the sheet's own portrait upload (stage 07). */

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
  const user = useAuthStore((s) => s.user);
  const isGm = user?.role === ROLE_GM;
  // 21.10.2026: szkic można w walce przeglądać i poprawiać, nie zakończyć.
  const inCombat = useCombatLocked();
  const registry = useCharacterStore((s) => s.registry);
  const draft = useCreationStore((s) => s.draft);
  const error = useCreationStore((s) => s.error);
  const busy = useCreationStore((s) => s.busy);
  const patch = useCreationStore((s) => s.patch);
  const setDraft = useCreationStore((s) => s.setDraft);
  const setError = useCreationStore((s) => s.setError);
  const setBusy = useCreationStore((s) => s.setBusy);
  const closeCreator = useCreationStore((s) => s.closeCreator);
  const discard = useCreationStore((s) => s.discard);
  const reload = useCreationStore((s) => s.reload);
  const openSheet = useCharacterStore((s) => s.openSheet);

  const placement = useWindowPlacement('creator', () => ({ x: 120, y: 60 }));
  const [ownerId, setOwnerId] = useState('');
  const [finished, setFinished] = useState<CreatorFinished | null>(null);
  // Naprawa 3d: „Przejdź" and „Pokaż kartę" on the last screen open the card
  // **under** this window (sheets sit at z-index 300+, the wizard at 320), so
  // at laptop widths the panel they promised was hidden. The wizard steps
  // behind the sheets instead of closing — the retry for the token lives here
  // — and comes back to the front at the first click into it.
  const [behind, setBehind] = useState(false);
  const draftId = useCreationStore((s) => s.draftId);
  const rankApproved = useCreationStore((s) => s.rankApproved);
  const pendingPatch = useCreationStore((s) => s.pendingPatch);
  const retry = useCreationStore((s) => s.retry);
  const visited = useCreationStore((s) => s.visited);
  const markVisited = useCreationStore((s) => s.markVisited);
  const focusField = useCreationStore((s) => s.focusField);
  const clearFocusField = useCreationStore((s) => s.clearFocusField);
  const goToField = useCreationStore((s) => s.goToField);
  const [players, setPlayers] = useState<{ id: string; name: string }[]>([]);
  const [question, setQuestion] = useState<CreatorQuestion | null>(null);
  const campaign = useAuthStore((s) => s.activeCampaign);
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

  useEffect(() => {
    if (!isGm) return;
    apiGet<CampaignDetail[]>('/api/campaigns')
      .then((campaigns) => {
        const active = campaigns.find((c) => c.open);
        setPlayers(active?.players.map((p) => ({ id: p.id, name: p.name })) ?? []);
      })
      .catch(() => setPlayers([]));
  }, [isGm]);

  const data = useMemo(() => creationDataOf(registry), [registry]);

  async function finish() {
    if (!(await retry())) return;
    setBusy(true);
    setError(null);
    const ack = await enqueueCreationCall(() =>
      useCreationStore.getState().pendingPatch
        ? Promise.resolve({ ok: false as const, error: 'CREATION_SAVE_PENDING' })
        : finishCreation({
            draftId: draftId ?? undefined,
            ...(isGm ? { ownerId: ownerId === '' ? null : ownerId } : {}),
          }),
    );
    setBusy(false);
    if (!ack.ok || !ack.data) {
      setError(creationErrorText(ack.ok ? undefined : ack.error));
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
    useCreationStore.getState().setPeek(null);
    // The consent bought this one character (24.09); the next one is asked for.
    if (!isGm) useCreationStore.getState().setPermit({ status: 'none', rulesAccepted: false });
    setDraft(null);
    setBehind(false);
  }

  // The catalogue goes in so the wizard can price the basket: without it the
  // list of what is missing would quietly skip „wydane 3000 z 2550 ed".
  const entriesById = useCompendiumStore((s) => s.entries);
  const shopRules = useCreationShopRules();
  const issues = draft
    ? creationIssues(draft, data, registry, (entryId: string) => entriesById[entryId], shopRules, {
        requirePurchases: !isGm,
      })
    : [];
  if (draft?.method === 'complete' && !isGm && !rankApproved)
    issues.push({ field: 'statRankId', message: 'MG musi ustalić Rangę Postaci dla tego szkicu.' });
  const stepIndex = draft ? CPRED_CREATION_STEPS.indexOf(draft.step) : 0;
  const visitedIndex = visited.draftId === draftId ? visited.index : stepIndex;
  // Counted as the summary lists them: ten unset stats are one line there, so
  // they are one on the tab and in the footer too.
  const issueLines = summaryLines(issues);
  const openByStep = countIssuesByStep(issueLines);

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

      {pendingPatch && (
        <div role="alert" className="creator-error">
          Zapis wymaga ponowienia. Kolejne zmiany czekają.
          <button type="button" disabled={busy} onClick={() => void retry()}>
            Ponów zapis
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              setQuestion({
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
      )}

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
            setDraft(null);
          }}
        />
      ) : data.roles.length === 0 ? (
        <p className="creator-empty">
          Brak danych tworzenia postaci — kreator nie ma z czego czytać tabel Ról. Uruchom
          <code> tools/import/parse-creation.py</code>.
        </p>
      ) : !draft ? (
        // 20.10: a refused start used to leave „Wczytuję szkic…" here for good
        // — the error line lives in the footer, which needs a draft.
        error && !busy ? (
          <div className="creator-empty" role="alert">
            <p className="auth-error">{error}</p>
            <button type="button" className="small-button" onClick={() => void reload()}>
              Spróbuj ponownie
            </button>
          </div>
        ) : (
          <p className="creator-empty">Wczytuję szkic…</p>
        )
      ) : (
        <>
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

          <div className="sheet-body creator-body">
            {draft.step === 'role' && <RoleStep draft={draft} ask={setQuestion} />}
            {draft.step === 'stats' && <StatsStep draft={draft} />}
            {draft.step === 'skills' && <SkillsStep draft={draft} />}
            {draft.step === 'lifepath' && <LifepathStep draft={draft} />}
            {draft.step === 'gear' && <GearStep draft={draft} />}
            {draft.step === 'details' && <DetailsStep draft={draft} />}
            {draft.step === 'summary' && (
              <SummaryStep
                draft={draft}
                isGm={isGm}
                players={players}
                ownerId={ownerId}
                onOwnerChange={setOwnerId}
                issues={issueLines}
                onGoTo={goToField}
              />
            )}
          </div>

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
            ) : draft.step === 'summary' ? (
              <span className="creator-issues-count">
                {issuesCountText(issueLines.length)} — lista wyżej
              </span>
            ) : (
              <button
                type="button"
                className="creator-issues-count creator-issues-link"
                onClick={() => void patch({ step: 'summary' })}
                title="Pokaż wszystkie braki w podsumowaniu"
              >
                {issuesCountText(issueLines.length)} — pokaż
              </button>
            )}
            {draft.step === 'summary' ? (
              <button
                type="button"
                className="small-button small-button--primary"
                disabled={busy || issues.length > 0 || inCombat}
                title={inCombat ? COMBAT_LOCKED_HINT : undefined}
                onClick={() => void finish()}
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
                  setQuestion({
                    title: 'Wyrzucić szkic postaci?',
                    lost: draftSummaryLines(draft, registry.roles),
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

          {error && <p className="auth-error creator-error">{error}</p>}
        </>
      )}
      {question && <CreatorDialog question={question} onClose={() => setQuestion(null)} />}
      <WindowResizeGrip resizeProps={placement.resizeProps} />
    </section>
  );
}
