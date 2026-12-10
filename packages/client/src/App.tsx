import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { TopBar } from './components/TopBar.js';
import { MapArea } from './components/MapArea.js';
import { CombatBar } from './components/CombatBar.js';
import { CombatHud } from './components/CombatHud.js';
import { SidePanel } from './components/SidePanel.js';
import { DiceCup } from './components/DiceCup.js';
import { EvasionPrompt } from './components/EvasionPrompt.js';
import { NoticeColumn } from './components/NoticeColumn.js';
import { PartyWipe } from './components/PartyWipe.js';
import { CharacterSheets } from './components/CharacterSheet.js';
import { CharacterCreator } from './components/CharacterCreator.js';
import { HandoutWindows } from './components/HandoutWindow.js';
import { ExchangeWindow } from './components/exchange/ExchangeWindow.js';
import { BotEditors } from './components/BotEditor.js';
import { NetArchitectureEditor } from './components/NetArchitectureEditor.js';
import { NetRunWindow } from './components/NetRunWindow.js';
import { RollDialog } from './components/RollDialog.js';
import { CheckCallDialog } from './components/CheckCallDialog.js';
import { PortraitCropEditor } from './components/PortraitCropEditor.js';
import { CheckRequestDialog } from './components/CheckRequestDialog.js';
import { NpcCreateWindow } from './components/NpcCreateWindow.js';
import { ClockWindow } from './components/ClockWindow.js';
import { ChaseWindow } from './components/ChaseWindow.js';
import { ChaseWizard } from './components/ChaseWizard.js';
import { SceneConfigWindow } from './components/SceneConfigWindow.js';
import { SettingsWindow } from './components/SettingsWindow.js';
import { useSceneAmbience } from './components/SceneAmbience.js';
import { useMusicPlayer } from './music-player.js';
import { HelpWindow } from './components/HelpWindow.js';
import { IntroWindow } from './components/IntroWindow.js';
import { ReportWindow } from './components/ReportWindow.js';
import { LoginPage } from './pages/LoginPage.js';
import { JoinPage } from './pages/JoinPage.js';
import { ResetPasswordPage } from './pages/ResetPasswordPage.js';
import { SetPasswordPage } from './pages/SetPasswordPage.js';
import { AdminPage } from './pages/AdminPage.js';
import { GmPanel } from './pages/GmPanel.js';
import { useAuthStore } from './stores/authStore.js';
import { connectSocket, disconnectSocket } from './socket.js';
import { useHelpStore } from './stores/helpStore.js';
import { useFullscreen } from './fullscreen.js';
import { BetweenSessions } from './components/BetweenSessions.js';
import { useBetweenSessions } from './session-view.js';

/**
 * At the table the right button belongs to the game — it opens the token menu
 * on the map — so the browser's own menu stays out of the way. Two exceptions
 * keep real work possible: text fields (paste, spellcheck) and a live text
 * selection (copying a line out of the chat log).
 */
function useGameContextMenu(): void {
  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      // The map is the game surface: never let the browser menu cover it.
      if (!target?.closest('.map-area')) {
        if (target?.closest('input, textarea, [contenteditable="true"]')) return;
        const selection = window.getSelection();
        if (selection && !selection.isCollapsed && selection.toString().trim() !== '') return;
      }
      event.preventDefault();
    };
    document.addEventListener('contextmenu', onContextMenu);
    return () => document.removeEventListener('contextmenu', onContextMenu);
  }, []);
}

/**
 * `?` otwiera i zamyka Poradnik (etap 27f, od etapu 81 także cyborgizacja).
 *
 * Nasłuch siedzi tu, a nie w `MapArea`, bo pytanie „jaki to był klawisz?"
 * pada najczęściej wtedy, gdy kursor jest gdzie indziej niż nad mapą — nad
 * kartą postaci, nad czatem, nad kolejką. Warunek „nikt nie pisze" jest ten
 * sam, którym `MapArea` chroni skróty narzędzi: `?` w treści szeptu ma zostać
 * znakiem zapytania. Panel MG go nie ma świadomie — żaden z tych skrótów tam
 * nie działa.
 */
function useShortcutsKey(): void {
  const toggleOpen = useHelpStore((s) => s.toggleOpen);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Znak, nie miejsce na klawiaturze: `?` powstaje z Shift+/ na układzie
      // polskim i amerykańskim, ale gdzie indziej z zupełnie innego klawisza.
      // Druga droga (`Slash` z Shiftem) jest dla przeglądarek i automatów,
      // które podają surowy klawisz zamiast znaku — tej samej ostrożności
      // nauczył 27h przy cyfrach paska akcji.
      const isQuestionMark = event.key === '?' || (event.code === 'Slash' && event.shiftKey);
      if (!isQuestionMark) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      event.preventDefault();
      toggleOpen();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleOpen]);
}

function GameView() {
  useMusicPlayer();
  useSceneAmbience();
  useGameContextMenu();
  useShortcutsKey();
  // Etap 44c: gracz bez trwającej sesji nie siedzi przy stole — zamiast mapy,
  // walki i kolejki dostaje planszę „Między sesjami”.
  const betweenSessions = useBetweenSessions();
  return (
    <div className="app-layout">
      <TopBar />
      <main className="app-main">
        {betweenSessions ? (
          <div className="map-column">
            <BetweenSessions />
            <NoticeColumn />
          </div>
        ) : (
          <>
            {/* Stage 16f: the combat HUD is a rail of its own rather than an
                overlay, so the panel and the action bar never sit on top of
                the ground somebody is trying to click. */}
            <CombatHud />
            {/* The initiative strip (25.09) stands above the map, not over it:
                the column gets shorter and Pixi re-measures its host. Both
                side panels keep their full height. */}
            <div className="map-column">
              <CombatBar />
              <MapArea />
            </div>
          </>
        )}
        <SidePanel />
      </main>
      <CharacterSheets />
      <CharacterCreator />
      <HandoutWindows />
      <ExchangeWindow />
      <BotEditors />
      <NetArchitectureEditor />
      <NetRunWindow />
      <RollDialog />
      <CheckCallDialog />
      {/* Kadr portretu pod mapę (12.09) — otwiera się z puli, z karty postaci,
          z kreatora i z edytora bota, więc mieszka w korzeniu, jak każde inne
          okno wołane z kilku miejsc naraz. */}
      <PortraitCropEditor />
      <CheckRequestDialog />
      <SettingsWindow />
      <ClockWindow />
      <SceneConfigWindow />
      <ChaseWizard />
      <ChaseWindow />
      <NpcCreateWindow />
      <HelpWindow />
      <IntroWindow />
      <ReportWindow />
      <EvasionPrompt />
      <DiceCup />
      {!betweenSessions && <PartyWipe />}
    </div>
  );
}

export function App() {
  const status = useAuthStore((s) => s.status);
  const userId = useAuthStore((s) => s.user?.id ?? null);
  // Etap 53: administrator nie siada przy stole, a hasło tymczasowe zamyka
  // wszystko poza swoją zmianą — w obu przypadkach bez gniazda stołu.
  const admin = useAuthStore((s) => s.user?.role === 'ADMIN');
  const mustChangePassword = useAuthStore((s) => s.user?.mustChangePassword === true);
  const initialize = useAuthStore((s) => s.initialize);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  // Pełny ekran (12.09): automat po odświeżeniu strony i Esc pod blokadą.
  // Tutaj, a nie w `GameView`, bo MG po odświeżeniu ląduje też w `/gm`.
  useFullscreen(status === 'authenticated' && !admin);

  // Keyed by user id: joining as somebody else in the same browser must not
  // keep the previous user's socket (and their state) alive.
  useEffect(() => {
    if (status === 'authenticated' && userId && !admin && !mustChangePassword) {
      connectSocket(userId);
    } else if (status === 'anonymous') {
      // Tylko po wylogowaniu: administrator i hasło tymczasowe gniazda stołu
      // nigdy nie otwierają, a `disconnectSocket` czyści też panel AI admina.
      disconnectSocket();
    }
  }, [status, userId, admin, mustChangePassword]);

  if (status === 'loading') {
    return (
      <div className="auth-screen">
        <p className="placeholder-text">Ładowanie…</p>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/join/:token" element={<JoinPage />} />
      <Route path="/reset/:token" element={<ResetPasswordPage />} />
      {status === 'anonymous' ? (
        <Route path="*" element={<LoginPage />} />
      ) : mustChangePassword ? (
        <Route path="*" element={<SetPasswordPage />} />
      ) : admin ? (
        <Route path="*" element={<AdminPage />} />
      ) : (
        <>
          <Route path="/" element={<GameView />} />
          <Route path="/gm" element={<GmPanel />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </>
      )}
    </Routes>
  );
}
