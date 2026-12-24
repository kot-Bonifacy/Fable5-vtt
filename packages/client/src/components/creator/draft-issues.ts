import type { CpredCreationStep, CpredStatId, CpredValidationIssue } from '@vtt/shared';
import { CPRED_STAT_LABELS, creationIssueStep } from '@vtt/shared';

/** „1 brak", „3 braki", „5 braków" — the Polish plural of the footer count. */
export function issuesCountText(count: number): string {
  const tens = count % 100;
  const ones = count % 10;
  const word =
    count === 1 ? 'brak' : ones >= 2 && ones <= 4 && (tens < 12 || tens > 14) ? 'braki' : 'braków';
  return `${count} ${word} do uzupełnienia`;
}

export function countIssuesByStep(issues: CpredValidationIssue[]): Map<CpredCreationStep, number> {
  const counts = new Map<CpredCreationStep, number>();
  for (const issue of issues) {
    const step = creationIssueStep(issue.field);
    counts.set(step, (counts.get(step) ?? 0) + 1);
  }
  return counts;
}

/** Folds „Cecha X nie została ustalona" ×N into one line naming the stats. */
export function summaryLines(issues: CpredValidationIssue[]): CpredValidationIssue[] {
  return groupBasicSkills(groupUnsetStats(issues));
}

function groupUnsetStats(issues: CpredValidationIssue[]): CpredValidationIssue[] {
  const unset = issues.filter(
    (issue) => issue.field.startsWith('stats.') && issue.message.includes('nie została ustalona'),
  );
  if (unset.length < 2) return issues;
  const names = unset
    .map((issue) => CPRED_STAT_LABELS[issue.field.slice('stats.'.length) as CpredStatId]?.abbr)
    .filter(Boolean)
    .join(', ');
  return [
    { field: unset[0]!.field, message: `Nieustalone Cechy (${unset.length}): ${names}.` },
    ...issues.filter((issue) => !unset.includes(issue)),
  ];
}

const BASIC_SKILL_ISSUE = /^Umiejętność podstawowa (.+) musi być co najmniej na poziomie (\d+)\.$/;

/**
 * #71 (T8b): przed wyborem Roli każda umiejętność podstawowa była osobnym
 * brakiem, więc licznik pokazywał 17, a po Roli (szablon wpisuje podstawowe)
 * spadał do 4. Jedna linia, jak przy Cechach — liczy się sprawa, nie pole.
 */
function groupBasicSkills(issues: CpredValidationIssue[]): CpredValidationIssue[] {
  const low = issues.filter((issue) => BASIC_SKILL_ISSUE.test(issue.message));
  if (low.length < 2) return issues;
  const names = low.map((issue) => BASIC_SKILL_ISSUE.exec(issue.message)![1]).join(', ');
  const min = BASIC_SKILL_ISSUE.exec(low[0]!.message)![2];
  const line = {
    field: low[0]!.field,
    message: `Umiejętności podstawowe poniżej poziomu ${min} (${low.length}): ${names}.`,
  };
  return issues.flatMap((issue) =>
    issue === low[0] ? [line] : low.includes(issue) ? [] : [issue],
  );
}
