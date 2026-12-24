import { useEffect, useRef, useState } from 'react';
import type { CpredCreationDraft } from '@vtt/shared';
import { useCreationStore } from '../../stores/creationStore.js';

/**
 * The text of a field saved on every keystroke. The server's copy trails the
 * keyboard by a round trip, and an input bound to it gets its old text put back
 * by React after each key — on a slow link fast typing dropped characters and
 * a spinner's second click re-sent the first value. While focused the field
 * keeps what was typed; otherwise it follows each draft the server hands back
 * (reload, another window, a retried write).
 */
export function useDraftFieldText(serverText: string, draft: CpredCreationDraft, field: string) {
  const [text, setText] = useState(serverText);
  const editing = useRef(false);
  // Naprawa 2b: writes of this field still on their way. Until the last one is
  // back, a draft the server returns is an older text than the one typed, and
  // following it made the field replay each intermediate state after leaving.
  const outstanding = useRef(0);
  const [settled, setSettled] = useState(0);
  // A refused write keeps the typed text on screen until it is retried or the
  // server's copy is reloaded — the change is waiting, not gone.
  const pendingPatch = useCreationStore((s) => s.pendingPatch);
  useEffect(() => {
    if (!editing.current && outstanding.current === 0 && !pendingPatch) setText(serverText);
  }, [serverText, draft, pendingPatch, settled]);
  return {
    text,
    setText,
    /** Sends the field's write; a newer one replaces it while it still waits. */
    write: (
      patch: Record<string, unknown> | ((current: CpredCreationDraft) => Record<string, unknown>),
    ) => {
      outstanding.current += 1;
      void useCreationStore
        .getState()
        .patch(patch, { field })
        .finally(() => {
          outstanding.current -= 1;
          setSettled((count) => count + 1);
        });
    },
    onFocus: () => {
      editing.current = true;
    },
    onBlur: () => {
      editing.current = false;
      setSettled((count) => count + 1);
    },
  };
}
