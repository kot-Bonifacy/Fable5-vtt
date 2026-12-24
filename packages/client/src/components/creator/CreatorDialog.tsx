import { CPRED_CREATION_METHOD_LABELS, CPRED_STAT_IDS, type CpredCreationDraft } from '@vtt/shared';
import { ConfirmDialog } from '../ConfirmDialog.js';

/** An in-window question before something nothing undoes (naprawa 2b). */
export interface CreatorQuestion {
  title: string;
  /** What goes, one line per kind; the list is the point of asking. */
  lost: string[];
  /** Consequences that take nothing away. */
  notes?: string[];
  /** One more sentence under the lists (a campaign that is not a sandbox). */
  note?: string;
  confirmLabel: string;
  onConfirm: () => void;
}

/**
 * The creator's own confirmation, drawn over its body instead of a browser
 * `window.confirm` (naprawa 2b, the GM's decision): it lists what the change
 * throws away. Focus, Tab and Esc live in `ConfirmDialog`.
 */
export function CreatorDialog({
  question,
  onClose,
}: {
  question: CreatorQuestion;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      title={question.title}
      confirmLabel={question.confirmLabel}
      onConfirm={question.onConfirm}
      onClose={onClose}
    >
      {question.lost.length > 0 && (
        <>
          <p className="creator-dialog-lead">Przepadnie:</p>
          <ul className="creator-dialog-list creator-dialog-list--lost">
            {question.lost.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </>
      )}
      {question.notes && question.notes.length > 0 && (
        <>
          <p className="creator-dialog-lead">Poza tym:</p>
          <ul className="creator-dialog-list">
            {question.notes.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </>
      )}
      {question.note && <p className="creator-hint">{question.note}</p>}
      <p className="creator-dialog-lead">Tego nie da się cofnąć.</p>
    </ConfirmDialog>
  );
}

/** What „Wyrzuć szkic" throws away, in the words of the steps. */
export function draftSummaryLines(
  draft: CpredCreationDraft,
  roles: readonly { id: string; name: string }[],
): string[] {
  const lines: string[] = [];
  const role = roles.find((entry) => entry.id === draft.roleId)?.name;
  const name = draft.name.trim();
  lines.push(
    `${name ? `„${name}”` : 'Szkic bez ksywy'} · ${CPRED_CREATION_METHOD_LABELS[draft.method]}${
      role ? ` · ${role}` : ''
    }.`,
  );
  const stats = CPRED_STAT_IDS.filter((id) => draft.stats[id] !== undefined).length;
  if (stats > 0) lines.push(`Cechy: ${stats} z ${CPRED_STAT_IDS.length}.`);
  const skills = Object.values(draft.skills).filter((level) => level > 0).length;
  if (skills > 0) lines.push(`Umiejętności: ${skills}.`);
  const pieces = Object.values(draft.purchases).reduce((sum, qty) => sum + qty, 0);
  if (pieces > 0) lines.push(`Koszyk: ${pieces} szt.`);
  const { lifepath } = draft;
  const people = lifepath.friends.length + lifepath.enemies.length + lifepath.tragicLoves.length;
  if (lifepath.culture || lifepath.roleAnswers.length > 0 || people > 0) {
    lines.push('Ścieżka Życia wypełniona do tej pory.');
  }
  if (draft.portraitUrl) lines.push('Wybrany portret (sam obraz zostaje w galerii).');
  return lines;
}
