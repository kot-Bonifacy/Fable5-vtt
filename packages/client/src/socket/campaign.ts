import type {
  CampaignSummary,
  DiceSkinId,
  GameTimeAck,
  GameTimeStepId,
  MusicCommand,
  MusicState,
  SocketAck,
} from '@vtt/shared';
import { useGameTimeStore } from '../stores/gameTimeStore.js';
import { useMusicStore } from '../stores/musicStore.js';
import { useSettingsStore } from '../stores/settingsStore.js';
import { emitSceneAck, socket } from './connection.js';

/** Kampania i sesja: otwarcie, kopie, zegar świata, muzyka i skórka kości. */

/** Music has its own revision; refresh it after each table synchronization. */
export async function fetchMusic() {
  const ack = await emitMusicAck<MusicState>('music:request', undefined);
  if (ack.ok && ack.data) useMusicStore.getState().apply(ack.data);
}

function emitMusicAck<T = undefined>(event: string, payload: unknown): Promise<SocketAck<T>> {
  return new Promise((resolve) => {
    if (!socket?.connected) {
      resolve({ ok: false, error: 'NOT_CONNECTED' });
      return;
    }
    socket.timeout(8000).emit(event, payload, (error: Error | null, ack: SocketAck<T>) => {
      resolve(error ? { ok: false, error: 'TIMEOUT' } : ack);
    });
  });
}
export const controlMusic = (command: MusicCommand) => emitMusicAck('music:control', command);

/* ------------------------------------------------------------------ */
/* Kopie zapasowe i pliki wymiany (etap 33)                            */
/* ------------------------------------------------------------------ */

/**
 * Pobranie pliku wymiany.
 *
 * Zwykły `<a href>`, a nie `fetch` + `Blob`: przeglądarka sama przeczyta
 * `Content-Disposition` i zaproponuje nazwę z ogonkami, a zrzut kampanii
 * z czatem nie musi przechodzić przez pamięć karty. Adres jest względny —
 * klient i serwer są tego samego pochodzenia (proxy Vite w dev, Caddy w prod),
 * dokładnie jak `/uploads/...`.
 */
/** Zakładka „Kopie” słucha, kiedy serwer odłożył (albo zrotował) kopię kampanii (57b). */
export const campaignCopyListeners = new Set<() => void>();

export function subscribeCampaignCopies(listener: () => void): () => void {
  campaignCopyListeners.add(listener);
  return () => campaignCopyListeners.delete(listener);
}

export function downloadArchive(path: string): void {
  const link = document.createElement('a');
  link.href = path;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
}

/**
 * Zapisuje skórkę kości tego użytkownika (etap 27d).
 *
 * Jedyne ustawienie wyglądu, które opuszcza przeglądarkę — i musi, bo przy
 * stole widać kości **rzucającego**. Serwer odsyła to, co naprawdę zapisał,
 * więc klient, którego wartości nie przyjęto, i tak kończy zsynchronizowany.
 */
export async function sendDiceSkin(skin: DiceSkinId): Promise<void> {
  const ack = await emitSceneAck<DiceSkinId>('dice:skin', { skin });
  if (ack.ok && ack.data) useSettingsStore.getState().applySkin(ack.data);
}

/**
 * Przełącza aktywną kampanię (MG). Serwer przenosi **wszystkie** podpięte
 * gniazda do nowej kampanii i odsyła każdemu pełny `state:sync` — dlatego to
 * zdarzenie gniazda, a nie kolejna trasa REST: panel MG nie ma jak przestawić
 * cudzego ekranu, a serwer ma.
 */
export const openCampaign = (campaignId: string) =>
  emitSceneAck<CampaignSummary>('campaign:open', { campaignId });

/** „Rozpocznij sesję” (etap 44c): slot i gracze tej kampanii na stół. */
export const startSession = (campaignId: string) =>
  emitSceneAck<CampaignSummary>('session:start', { campaignId });

/** „Zakończ sesję” (etap 44c): slot wolny, gracze wracają do widoku między sesjami. */
export const endSession = (campaignId: string) => emitSceneAck('session:end', { campaignId });

/**
 * MG przesuwa zegar świata (etap 37).
 *
 * Skok jedzie **identyfikatorem**, nie liczbą minut: „+1 h" jest intencją,
 * a arytmetykę robi serwer — ta sama zasada, co przy rzutach kośćmi. Ustawienie
 * daty wprost jest jedynym wejściem, które niesie liczbę, i jedynym, którym da
 * się zegar cofnąć.
 */
export function setGameTime(
  payload: { step: GameTimeStepId } | { minutes: number; start?: boolean },
): Promise<SocketAck<GameTimeAck>> {
  return new Promise((resolve) => {
    if (!socket) {
      resolve({ ok: false, error: 'OFFLINE' });
      return;
    }
    socket.emit('time:set', payload, (ack: SocketAck<GameTimeAck>) => {
      if (ack.ok && ack.data) useGameTimeStore.getState().applyJump(ack.data.time, ack.data.days);
      resolve(ack);
    });
  });
}
