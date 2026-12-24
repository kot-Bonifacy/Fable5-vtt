import type { CpredCreationDraft, CpredValidationIssue } from '@vtt/shared';
import { creationDataOf, creationIssues } from '@vtt/shared';
import { useCharacterStore } from '../../stores/characterStore.js';
import { useCompendiumStore } from '../../stores/compendiumStore.js';
import { useCreationStore } from '../../stores/creationStore.js';
import { useCreationShopRules } from './shop-rules.js';

/** Co jeszcze stoi między szkicem a „Utwórz postać” — ta sama lista, którą odmawia serwer. */
export function useDraftIssues(
  draft: CpredCreationDraft | null,
  isGm: boolean,
): CpredValidationIssue[] {
  const registry = useCharacterStore((s) => s.registry);
  const rankApproved = useCreationStore((s) => s.rankApproved);
  // The catalogue goes in so the wizard can price the basket: without it the
  // list of what is missing would quietly skip „wydane 3000 z 2550 ed".
  const entriesById = useCompendiumStore((s) => s.entries);
  const shopRules = useCreationShopRules();
  if (!draft) return [];
  const issues = creationIssues(
    draft,
    creationDataOf(registry),
    registry,
    (entryId) => entriesById[entryId],
    shopRules,
    { requirePurchases: !isGm },
  );
  if (draft.method === 'complete' && !isGm && !rankApproved) {
    issues.push({ field: 'statRankId', message: 'MG musi ustalić Rangę Postaci dla tego szkicu.' });
  }
  return issues;
}
