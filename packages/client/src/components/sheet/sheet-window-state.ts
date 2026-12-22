import { useEffect, useRef, useState, type RefObject } from 'react';
import { type CpredCharacterData, validateCharacterDataPatch } from '@vtt/shared';
import { queueCharacterSave } from '../../socket.js';
import { useCharacterStore, type SheetFocusTab } from '../../stores/characterStore.js';

/**
 * „Przejdź" przy czynności po kreatorze (naprawa 3c) — z kreatora, z listy MG
 * albo z paska na samej karcie. Zakładka przełącza się w tej turze, panel
 * podświetla się w następnej, kiedy jest już wyrenderowany.
 */
export function usePanelFocus(
  characterId: string,
  tab: SheetFocusTab | 'chrome',
  setTab: (tab: SheetFocusTab) => void,
): RefObject<HTMLDivElement | null> {
  const panelFocus = useCharacterStore((s) => s.panelFocus);
  const clearPanelFocus = useCharacterStore((s) => s.clearPanelFocus);
  const bodyRef = useRef<HTMLDivElement>(null);
  const wanted = panelFocus?.characterId === characterId ? panelFocus : null;
  useEffect(() => {
    if (wanted) setTab(wanted.tab);
  }, [wanted, setTab]);
  useEffect(() => {
    if (!wanted || tab !== wanted.tab) return;
    const root = bodyRef.current;
    if (!root) return;
    // Żądanie jest jednorazowe: zostawione w magazynie przeskakiwałoby na tę
    // zakładkę przy każdym ponownym otwarciu karty.
    clearPanelFocus();
    const target = root.querySelector<HTMLElement>(
      `[data-sheet-panel="${CSS.escape(wanted.panel)}"]`,
    );
    if (!target) return;
    // Panel wyższy niż okno (Awans, 20.10) staje górą — wyśrodkowany chował
    // nagłówek z liczbą PD nad krawędzią.
    target.scrollIntoView({
      block: target.offsetHeight > root.clientHeight ? 'start' : 'center',
    });
    // Krótki obrys mówi „tutaj" także tam, gdzie panel ogniska nie przyjmuje.
    target.classList.add('cp-panel--flash');
    window.setTimeout(() => target.classList.remove('cp-panel--flash'), 1600);
  }, [wanted, tab, clearPanelFocus]);
  return bodyRef;
}

/** Zapis pól karty z walidacją: co nie przeszło, staje w `issues` pod oknem. */
export function useSheetSaves(characterId: string) {
  const registry = useCharacterStore((s) => s.registry);
  const [issues, setIssues] = useState<Record<string, string>>({});

  /** Validates one sheet-data patch and either saves it or surfaces the Polish message. */
  function saveData(patch: Partial<CpredCharacterData>, fieldKey: string) {
    const result = validateCharacterDataPatch(patch, registry);
    if (!result.ok) {
      const message = result.issues[0]?.message ?? 'Nieprawidłowa wartość.';
      setIssues((current) => ({ ...current, [fieldKey]: message }));
      return;
    }
    setIssues((current) => {
      if (!(fieldKey in current)) return current;
      const next = { ...current };
      delete next[fieldKey];
      return next;
    });
    queueCharacterSave(characterId, { data: result.patch });
  }

  function saveName(value: string) {
    // The raw value lands in the store (typing "Johnny Silver" needs the
    // space to survive); the server trims before persisting.
    if (value.trim().length === 0 || value.length > 64) {
      setIssues((current) => ({ ...current, name: 'Imię musi mieć od 1 do 64 znaków.' }));
      return;
    }
    setIssues((current) => {
      const next = { ...current };
      delete next.name;
      return next;
    });
    queueCharacterSave(characterId, { name: value });
  }

  return { issues, setIssues, saveData, saveName };
}
