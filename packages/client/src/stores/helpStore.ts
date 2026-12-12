import { create } from 'zustand';

/**
 * Okno „Poradnik” pod „?” (etap 27f jako lista skrótów, od etapu 81 z zakładką
 * „Cyborgizacja”).
 *
 * Osobny store, a nie pole w `settingsStore`, bo to nie jest ustawienie: nic
 * nie jedzie na serwer. Przeglądarka pamięta tylko ostatnią zakładkę.
 */
export const HELP_TABS = ['chrome', 'shortcuts'] as const;
export type HelpTab = (typeof HELP_TABS)[number];

export const HELP_TAB_LABELS: Record<HelpTab, string> = {
  chrome: 'Cyborgizacja',
  shortcuts: 'Skróty klawiszowe',
};

const TAB_KEY = 'vtt.help.tab';

function storedTab(): HelpTab {
  try {
    const value = window.localStorage.getItem(TAB_KEY);
    return (HELP_TABS as readonly string[]).includes(value ?? '') ? (value as HelpTab) : 'chrome';
  } catch {
    return 'chrome';
  }
}

interface HelpState {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggleOpen: () => void;
  /** Zakładka Poradnika — zapamiętana w przeglądarce. */
  tab: HelpTab;
  setTab: (tab: HelpTab) => void;
  /** Etap 84: otwiera Poradnik zawsze na wskazanej zakładce (np. „Cyborgizacja”). */
  openTab: (tab: HelpTab) => void;
  /** Tablica „Jak działa VTT” (etap 74a) — sama przy pierwszym wejściu MG, potem z Poradnika. */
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
  tab: storedTab(),
  setTab: (tab) => {
    try {
      window.localStorage.setItem(TAB_KEY, tab);
    } catch {
      // Prywatne okno bez magazynu — zakładka wróci do domyślnej, nic więcej.
    }
    set({ tab });
  },
  openTab: (tab) => {
    try {
      window.localStorage.setItem(TAB_KEY, tab);
    } catch {
      // Prywatne okno bez magazynu — zakładka wróci do domyślnej, nic więcej.
    }
    set({ tab, open: true });
  },
  introOpen: false,
  setIntroOpen: (introOpen) => set({ introOpen }),
  reportOpen: false,
  setReportOpen: (reportOpen) => set({ reportOpen }),
}));
