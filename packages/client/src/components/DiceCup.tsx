import { useEffect, useState } from 'react';
import { isChaseRaceCall } from '../cup-calls.js';
import { useCupNotification } from '../cup-notification.js';
import { cupLabelOnLeft, cupPlacedStyle } from '../cup-placement.js';
import { warmDice } from '../dice3d.js';
import { useBetweenSessions } from '../session-view.js';
import { useCharacterStore } from '../stores/characterStore.js';
import { useChatStore } from '../stores/chatStore.js';
import { useRollStore } from '../stores/rollStore.js';
import { useTokenStore } from '../stores/tokenStore.js';
import { initiativeCupModifier } from './cup/cup-labels.js';
import { luckOffReason, luckSheetOf } from './cup/cup-mode.js';
import { cupNotificationKey, cupView } from './cup/cup-view.js';
import { useCupEscape } from './cup/use-cup-escape.js';
import { useCupMode } from './cup/use-cup-mode.js';
import { useCupMove } from './cup/use-cup-move.js';
import { useCupShake } from './cup/use-cup-shake.js';
import { DiceCupMenu } from './DiceCupMenu.js';

export { isChaseRaceCall, loadCallCup } from '../cup-calls.js';

/**
 * The dice cup: always available on the table. Grab it, shake, release to
 * throw. The throw is REAL when a sheet check is loaded (clicked on a
 * character sheet) or the chat draft holds a roll command — the shake's
 * entropy is mixed into the server's RNG (the gesture genuinely influences
 * the outcome; the server stays authoritative). Otherwise the throw is a
 * local toy roll with no game meaning.
 */
export function DiceCup() {
  const synced = useChatStore((s) => s.synced);
  const campaign = useChatStore((s) => s.campaign);
  const characters = useCharacterStore((s) => s.characters);
  const registry = useCharacterStore((s) => s.registry);
  const tokens = useTokenStore((s) => s.tokens);
  const cupLuck = useRollStore((s) => s.cupLuck);
  const betweenSessions = useBetweenSessions();
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);

  const mode = useCupMode();
  const luckSheet = luckSheetOf(mode);
  const luckPool = luckSheet ? (characters[luckSheet]?.data.luckCurrent ?? 0) : 0;
  const luck = Math.min(cupLuck, luckPool);
  const atTable = synced && campaign !== null;

  useCupNotification(
    atTable ? cupNotificationKey(mode) : null,
    campaign?.id ?? null,
    // Wezwanie do Wyścigu woła głosem, jak początek własnej tury (MG 21.11) —
    // okna rzutu nie ma, więc sam stuk kubka łatwo przegapić.
    mode.kind === 'call' && isChaseRaceCall(mode.entry) ? 'turn' : 'cup-ready',
  );
  const { shaking, pos, cupRef, startShake } = useCupShake(mode);
  const move = useCupMove();
  const { moving, placed, unlocked } = move;
  useCupEscape(mode, shaking);

  // Mapa słucha tego samego ruchu wskaźnika co kubek (Pixi łapie go na całym
  // dokumencie), więc musi wiedzieć, że ręka jest zajęta — inaczej rysuje trasę
  // marszu ku kubkowi.
  useEffect(() => {
    useRollStore.getState().setCupHeld(shaking || moving);
    return () => useRollStore.getState().setCupHeld(false);
  }, [shaking, moving]);

  // Kości wczytują się w wolnej chwili po wejściu do stołu (16.12), a nie przy
  // pierwszym rzucie, za którym czeka stan całej sceny.
  useEffect(() => {
    if (!atTable) return;
    const idle = window.requestIdleCallback(warmDice, { timeout: 5_000 });
    return () => window.cancelIdleCallback(idle);
  }, [atTable]);

  // Sesja zamknięta przy otwartym menu nie może go wskrzesić przy następnej.
  useEffect(() => {
    if (!atTable || betweenSessions) setMenu(null);
  }, [atTable, betweenSessions]);

  if (!atTable) return null;
  // Między sesjami (44c) kubek jest tylko kubkiem kreatora — rzuty stołu i tak
  // odrzuci serwer, więc nie ma czego zapowiadać.
  if (betweenSessions && mode.kind !== 'creation') return null;

  const view = cupView(
    mode,
    luck,
    mode.kind === 'initiative'
      ? initiativeCupModifier(mode.pending, tokens, characters, registry)
      : null,
  );
  const placeClass = `${placed ? ' dice-cup--moved' : ''}${
    placed && !shaking && cupLabelOnLeft(placed, move.viewport) ? ' dice-cup--label-left' : ''
  }${unlocked ? ' dice-cup--unlocked' : ''}`;
  const title = unlocked
    ? 'Kubek odblokowany: przeciągnij go lewym przyciskiem. Prawy przycisk: zablokuj, żeby znów rzucać.'
    : `${view.title}${luck > 0 ? ` · Szczęście +${luck}` : ''} · prawy przycisk: Szczęście i przenoszenie`;

  return (
    <>
      <div
        ref={cupRef}
        className={`dice-cup${view.modeClass}${placeClass}${shaking ? ' dice-cup--shaking' : ''}`}
        style={
          shaking && pos
            ? {
                left: pos.x,
                right: 'auto',
                top: pos.y,
                bottom: 'auto',
                transform: 'translate(-50%, -50%)',
              }
            : placed
              ? cupPlacedStyle(placed, move.viewport)
              : undefined
        }
        title={title}
        onPointerDown={(e) => {
          // Prawy przycisk należy do menu kubka, środkowy do niczego.
          if (e.button !== 0) return;
          e.preventDefault();
          // Odblokowany kubek tylko się przesuwa (decyzja MG z 10.11): rzut,
          // także wezwany, czeka na zablokowanie.
          if (unlocked) move.startMove(e);
          else startShake(e);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!shaking && !moving) setMenu({ x: e.clientX, y: e.clientY });
        }}
        role="button"
        aria-label={title}
      >
        <span className="dice-cup-icon">
          <svg viewBox="0 0 24 24" width="39" height="39" aria-hidden="true">
            {/* dice cup: tapered tumbler with two pips */}
            <path
              d="M5 3h14l-2 13.5a2.5 2.5 0 0 1-2.5 2.5h-5A2.5 2.5 0 0 1 7 16.5L5 3Z"
              fill="currentColor"
              opacity="0.9"
            />
            <ellipse cx="12" cy="3" rx="7" ry="1.6" fill="currentColor" />
            <circle cx="10" cy="10" r="1.2" fill="var(--bg)" />
            <circle cx="14" cy="13" r="1.2" fill="var(--bg)" />
          </svg>
          {luck > 0 && <span className="dice-cup-luck-badge">+{luck}</span>}
        </span>
        {view.label !== null && <span className="dice-cup-label">{view.label}</span>}
      </div>
      {menu && (
        <DiceCupMenu
          x={menu.x}
          y={menu.y}
          luck={luck}
          luckPool={luckPool}
          luckOff={luckOffReason(mode, luckSheet, luckPool)}
          unlocked={unlocked}
          moved={move.away}
          onLuck={(next) => useRollStore.getState().setCupLuck(next)}
          onToggleLock={move.toggleLock}
          onResetPlace={move.resetPlace}
          onClose={() => setMenu(null)}
        />
      )}
    </>
  );
}
