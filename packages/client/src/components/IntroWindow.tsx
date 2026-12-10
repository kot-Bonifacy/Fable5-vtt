import { useEffect, useRef } from 'react';
import { ROLE_GM } from '@vtt/shared';
import { apiPost } from '../api.js';
import { useAuthStore } from '../stores/authStore.js';
import { useHelpStore } from '../stores/helpStore.js';
import { useWindowPlacement } from '../window-placement.js';
import { WindowResizeGrip } from './WindowResizeGrip.js';

/**
 * Tablica „Jak działa VTT” dla MG, który siada do stołu pierwszy raz (etap 74a,
 * zlecenie MG z 26.11): ktoś, kto nigdy nie używał żadnego VTT, ma po jednym
 * oknie wiedzieć, czym jest stół i w jakiej kolejności zacząć.
 *
 * Otwiera się sama, póki konto niesie `introPending` (`User.introSeenAt`
 * puste). Zamknięcie stawia znacznik na koncie (`/api/auth/intro-seen`),
 * więc nowy laptop jej nie powtórzy. Wraca z Poradnika pod „?” („Jak działa VTT”).
 * Gracz jej nie dostaje — wchodzi z linku na gotowy stół.
 */
export function IntroWindow() {
  const user = useAuthStore((s) => s.user);
  const adoptUser = useAuthStore((s) => s.adoptUser);
  const open = useHelpStore((s) => s.introOpen);
  const setOpen = useHelpStore((s) => s.setIntroOpen);
  const isGm = user?.role === ROLE_GM;
  const pending = isGm && user?.introPending === true;
  const autoOpened = useRef(false);

  const placement = useWindowPlacement('intro', () => ({
    x: Math.max(12, Math.round(window.innerWidth / 2) - 280),
    y: Math.max(56, Math.round(window.innerHeight * 0.12)),
  }));

  useEffect(() => {
    if (pending && !autoOpened.current) {
      autoOpened.current = true;
      setOpen(true);
    }
  }, [pending, setOpen]);

  function close() {
    setOpen(false);
    if (!pending || !user) return;
    adoptUser({ ...user, introPending: undefined });
    // Bez sieci tablica wróci przy następnym wejściu — to nie jest strata.
    void apiPost('/api/auth/intro-seen').catch(() => undefined);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!open || !isGm) return null;

  return (
    <section
      ref={placement.ref}
      className="settings-window intro-window"
      style={placement.style}
      aria-label="Jak działa VTT"
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="settings-window-header" {...placement.dragProps}>
        <span className="settings-window-title">Jak działa VTT</span>
        <span className="intro-beta" title="System jest jeszcze testowany — błędy się zdarzają">
          beta
        </span>
        <button
          type="button"
          className="sheet-close"
          onClick={close}
          title="Zamknij tablicę"
          aria-label="Zamknij tablicę"
        >
          ✕
        </button>
      </div>
      <div className="settings-window-body intro-body">
        <p className="intro-lead">
          To <strong>wirtualny stół</strong> do Cyberpunka RED. Zamiast papierowej mapy, kartek i
          kości — jedna wspólna plansza w przeglądarce: mapa sceny, figury postaci, karty postaci,
          czat i rzuty. Ty przygotowujesz i prowadzisz grę, gracze wchodzą z linku i widzą to samo
          na żywo, ale <strong>tylko to, co im odsłonisz</strong>. Rozmawiacie osobno, np. na
          Discordzie.
        </p>

        <h3 className="settings-group-title">Pierwsze kroki</h3>
        <ol className="intro-steps">
          <li>
            <strong>Załóż kampanię</strong> — to wasza gra: sceny, postacie, notatki. Formularz stoi
            na środku stołu.
          </li>
          <li>
            <strong>Dodaj scenę</strong> — zakładka „Sceny” po prawej. Na start weź gotową z
            „Przykładowe” i „Dodaj do kampanii”.
          </li>
          <li>
            <strong>Zaproś graczy</strong> — „Panel MG” → „Nowy gracz” → „Kopiuj link”. Każdy
            dostaje własny link, który zostaje jego stałym kluczem do stołu.
          </li>
          <li>
            <strong>Postacie</strong> — gracze składają je w kreatorze, Ty przyjmujesz je do gry w
            zakładce „Postacie”. Figurę stawiasz, przeciągając wiersz postaci na mapę.
          </li>
          <li>
            <strong>Rozpocznij sesję</strong> — przycisk na górnym pasku. Dopiero wtedy gracze
            siadają przy stole; wcześniej przygotowujesz wszystko w spokoju.
          </li>
        </ol>

        <p className="intro-note">
          Prawie każdy przycisk ma podpowiedź po najechaniu myszą, a pod „?” na górnym pasku stoi
          Poradnik: jak działa cyborgizacja i skróty klawiszowe. Tam też otworzysz tę tablicę
          ponownie.
        </p>

        <div className="intro-beta-box">
          <strong>To wersja beta.</strong> Coś nie działa, coś jest niejasne albo masz pomysł?
          Kliknij <strong>„Zgłoś”</strong> na górnym pasku, opisz to i dołącz zrzut ekranu —
          zgłoszenie trafia prosto do administratora.
        </div>

        <div className="intro-actions">
          <button type="button" className="small-button small-button--primary" onClick={close}>
            Zaczynamy
          </button>
        </div>
      </div>
      <WindowResizeGrip resizeProps={placement.resizeProps} />
    </section>
  );
}

/** Wejście z Poradnika — tablica dla tych, którzy zamknęli ją za szybko. */
export function IntroLink() {
  const isGm = useAuthStore((s) => s.user?.role === ROLE_GM);
  const setIntroOpen = useHelpStore((s) => s.setIntroOpen);
  const setHelpOpen = useHelpStore((s) => s.setOpen);
  if (!isGm) return null;
  return (
    <button
      type="button"
      className="small-button"
      title="Krótka tablica dla nowego MG: czym jest VTT i od czego zacząć"
      onClick={() => {
        setHelpOpen(false);
        setIntroOpen(true);
      }}
    >
      Jak działa VTT
    </button>
  );
}
