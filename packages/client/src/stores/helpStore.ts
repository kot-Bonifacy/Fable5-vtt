import { create } from 'zustand';

/**
 * Okno pomocy ze skrótami (etap 27f).
 *
 * Osobny store, a nie pole w `settingsStore`, bo to nie jest ustawienie: nic
 * się tu nie zapisuje między sesjami i nic nie jedzie na serwer. Okno albo
 * jest otwarte, albo go nie ma.
 */
interface HelpState {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggleOpen: () => void;
  /** Tablica „Jak działa VTT” (etap 74a) — sama przy pierwszym wejściu MG, potem z okna skrótów. */
  introOpen: boolean;
  setIntroOpen: (open: boolean) => void;
  /** Okno „Zgłoś błąd albo pomysł” (etap 74b) — z górnego paska. */
  reportOpen: boolean;
  setReportOpen: (open: boolean) => void;
}

export const useHelpStore = create<HelpState>((set, get) => ({
  open: false,
  setOpen: (open) => set({ open }),
  toggleOpen: () => set({ open: !get().open }),
  introOpen: false,
  setIntroOpen: (introOpen) => set({ introOpen }),
  reportOpen: false,
  setReportOpen: (reportOpen) => set({ reportOpen }),
}));
