import { FOCUSABLE } from '../ConfirmDialog.js';

/**
 * Finds the element a validation field names (`data-creation-field`) — or the
 * nearest one the step renders for it: `stats.body` falls back to `stats` when
 * a Krawędziarz has no input to type in — scrolls to it and focuses it.
 */
export function focusCreationField(root: HTMLElement, field: string): void {
  let target: HTMLElement | null = null;
  let name = field;
  while (name && !target) {
    target = root.querySelector<HTMLElement>(`[data-creation-field="${CSS.escape(name)}"]`);
    name = name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : '';
  }
  if (!target) return;
  const found = target;
  found.scrollIntoView({ block: 'center' });
  const focusable = found.matches(FOCUSABLE) ? found : found.querySelector<HTMLElement>(FOCUSABLE);
  focusable?.focus({ preventScroll: true });
  // A short outline says „tutaj" even when the field itself takes no focus.
  found.classList.add('creator-field--flash');
  window.setTimeout(() => found.classList.remove('creator-field--flash'), 1600);
}
