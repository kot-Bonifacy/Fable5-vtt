import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Zdarzenia, których słucha gniazdo stołu, w kolejności rejestracji (etap 92d).
 *
 * Refaktoryzacja (etap 92) rozkłada odbiór na pliki obszarów, a zgubiony
 * nasłuch nie daje żadnego błędu — widok po prostu przestaje się odświeżać.
 * Zrzut pilnuje, że każde zdarzenie ma dokładnie jeden nasłuch, i zapisuje, jak
 * dochodzi: od razu, za kośćmi (`onPresented`) czy jako ustawienie MG
 * (`onDial`), oraz czy luka w `seq` kończy się prośbą o pełny stan.
 *
 * Nowe albo świadomie zmienione zdarzenie:
 *   pnpm --filter @vtt/client exec vitest run src/socket-events.test.ts -u
 */

const SNAPSHOT = './socket-events.snapshot.json';

type Listener = (payload: unknown, ack?: () => void) => void;

const mock = vi.hoisted(() => ({
  listeners: [] as [string, (payload: unknown, ack?: () => void) => void][],
  emit: vi.fn(),
}));
vi.mock('socket.io-client', () => ({
  io: () => {
    const socket = {
      connected: true,
      on: (event: string, listener: Listener) => {
        mock.listeners.push([event, listener]);
        return socket;
      },
      timeout: () => socket,
      emit: mock.emit,
      disconnect: () => {},
    };
    return socket;
  },
}));
vi.mock('./dice3d.js', () => ({
  playRollAnimation: () => new Promise(() => {}),
  toAnimationNotation: () => null,
  cancelDiceAnimations: () => {},
}));

beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('fetch', () => new Promise(() => {}));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Ładunek jest prawie pusty, więc nasłuch może się na nim potknąć — liczy się to, co zdążył. */
function attempt(run: () => void): void {
  try {
    run();
  } catch {
    // Zrzut opisuje drogę zdarzenia, a nie jego treść.
  }
}

describe('odbiór zdarzeń gniazda', () => {
  it('każde zdarzenie ma jeden nasłuch i dochodzi tą samą drogą co dotąd', async () => {
    const { connectSocket, disconnectSocket } = await import('./socket.js');
    const { rollPresentation } = await import('./roll-presentation.js');
    const { useChatStore } = await import('./stores/chatStore.js');

    connectSocket('viewer');
    const events = mock.listeners.map(([event]) => event);
    disconnectSocket();
    expect(new Set(events).size).toBe(events.length);

    const deliver = vi.spyOn(rollPresentation, 'deliver');
    const waiting = vi.spyOn(rollPresentation, 'waiting', 'get');

    /** Świeże gniazdo na każdą próbę: część zdarzeń rozłącza albo czyści stan. */
    const receive = (index: number, seq: number) => {
      mock.listeners.length = 0;
      connectSocket('viewer');
      useChatStore.setState({ synced: true, seq: 1, items: [], held: [] });
      mock.emit.mockReset();
      deliver.mockReset();
      waiting.mockReset().mockReturnValue(false);
      const ack = vi.fn();
      // `message`: o miejscu w kolejce wiersza czatu rozstrzyga to, czy niesie rzut.
      attempt(() => mock.listeners[index]![1]({ seq, message: {} }, ack));
      const acked = ack.mock.calls.length > 0;
      const queued = deliver.mock.calls.map(([action]) => action);
      const dial = waiting.mock.calls.length > 0;
      for (const action of queued) attempt(action);
      const resync = mock.emit.mock.calls.some(([event]) => event === 'state:request');
      disconnectSocket();
      const way = dial ? 'ustawienie MG' : queued.length > 0 ? 'za kośćmi' : 'od razu';
      return { way: acked ? `${way}, potwierdza od razu` : way, resync };
    };

    const dump = events.map((event, index) => {
      const gap = receive(index, 99);
      const next = receive(index, 2);
      const resync = next.resync ? ', zawsze prosi o stan' : gap.resync ? ', pilnuje seq' : '';
      return `${event}: ${gap.way}${resync}`;
    });
    await expect(`${JSON.stringify(dump, null, 2)}\n`).toMatchFileSnapshot(SNAPSHOT);
  }, 60_000);
});
