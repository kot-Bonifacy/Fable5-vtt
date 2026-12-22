import type { AuthEndedPush, MusicState, ServerHello } from '@vtt/shared';
import { cancelDiceAnimations } from '../../dice3d.js';
import { rollPresentation } from '../../roll-presentation.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useConnectionStore } from '../../stores/connectionStore.js';
import { useMusicStore } from '../../stores/musicStore.js';
import { resetTokenAim } from '../tokens.js';
import type { Wire } from './wire.js';
import { chat } from './wire.js';

/** Gniazdo i sesja logowania: rozłączenie, odmowa wejścia, powitanie serwera, podkład muzyczny. */
export function registerSessionEvents({ live }: Wire): void {
  const { setDisconnected, setServerHello } = useConnectionStore.getState();
  live.on('disconnect', () => {
    // Serwer zdejmuje grot rozłączonego gniazda sam; po powrocie nie ma czego zdejmować.
    resetTokenAim();
    rollPresentation.clear();
    cancelDiceAnimations();
    setDisconnected();
    chat().setDesynced();
  });
  live.on('connect_error', (error: Error) => {
    setDisconnected();
    // Sesja skończyła się, gdy gniazdo było rozłączone (uśpiony laptop, #11):
    // ponowne połączenie odbija się od `io.use`, a „rozłączono" wisiałoby
    // w nieskończoność. Ekran logowania mówi, co zrobić.
    if (error.message === 'UNAUTHORIZED') useAuthStore.getState().sessionEnded('expired');
  });
  // #11: serwer kończy sesję tego gniazda (wylogowanie w innej karcie, wygaśnięcie)
  // i zaraz je rozłączy — klient wraca na ekran logowania z notką.
  live.on('auth:ended', (push: AuthEndedPush) => useAuthStore.getState().sessionEnded(push.reason));
  live.on('server:hello', (hello: ServerHello) => setServerHello(hello));
  live.on('music:state', (state: MusicState) => useMusicStore.getState().apply(state));
}
