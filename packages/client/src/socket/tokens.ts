import type {
  ScenePoint,
  SocketAck,
  TokenAssetDeleteResult,
  TokenCombatProfile,
  TokenCreatePayload,
  TokenJumpOptionsView,
  TokenPatch,
  TokenTargetBroadcast,
  TokenView,
} from '@vtt/shared';
import { TOKEN_AIM_INTERVAL_MS, TOKEN_MOVE_RATE_HZ, TOKEN_PATH_MAX_POINTS } from '@vtt/shared';
import { useTargetStore } from '../stores/targetStore.js';
import { emitSceneAck, socket } from './connection.js';

/** Figury: zakładanie, ruch, skok, zwrot, celownik i efekty. */

export const createToken = (payload: TokenCreatePayload) =>
  emitSceneAck<TokenView>('token:create', payload);

export const updateToken = (tokenId: string, patch: TokenPatch) =>
  emitSceneAck<TokenView>('token:update', { tokenId, patch });

/**
 * Sześć pól szybkiego edytora (etap 38a) — zakłada figurze kartę albo poprawia
 * tę, którą już ma. Osobne zdarzenie, nie łata żetonu: karta i podpięcie muszą
 * powstać razem, inaczej pierwszy zerwany krok zostawia figurę bez statystyk.
 */
export const statToken = (tokenId: string, quick: TokenCombatProfile) =>
  emitSceneAck<TokenView>('token:stat', { tokenId, quick });

/**
 * Kasowanie figury; `deleteCharacter` zabiera przy okazji jej kartę.
 *
 * Pyta o to menu figury, a nie serwer — i wyłącznie wtedy, gdy karta nie ma
 * właściciela i nie stoi na żadnej innej scenie (etap 38a).
 */
export const deleteToken = (tokenId: string, deleteCharacter = false) =>
  emitSceneAck('token:delete', { tokenId, deleteCharacter });

/**
 * Trwały cel figury (etap 50c): `targetId` — w kogo mierzy, null — zdejmuje.
 * Odpowiedź od razu wpisuje się do magazynu; rozgłoszenie do reszty stołu
 * przyniesie to samo.
 */
export async function setTokenTarget(
  tokenId: string,
  targetId: string | null,
): Promise<SocketAck<TokenTargetBroadcast>> {
  const ack = await emitSceneAck<TokenTargetBroadcast>('token:target', { tokenId, targetId });
  if (ack.ok && ack.data) useTargetStore.getState().apply(ack.data);
  return ack;
}

/**
 * Kopia figury obok oryginału (etap 35). Numer, profil bojowy statysty i pełne
 * PW rozstrzyga serwer — patrz `token:duplicate`.
 */
export const duplicateToken = (tokenId: string, x?: number, y?: number) =>
  emitSceneAck<TokenView>('token:duplicate', { tokenId, x, y });

/**
 * Zdejmuje grafikę z biblioteki żetonów (MG). Ack mówi, ile figur na mapie
 * wróciło przez to do krążka — panel powtarza tę liczbę, bo kosz biblioteki
 * potrafi zmienić scenę, a nie tylko listę.
 */
export const deleteTokenAsset = (assetId: string) =>
  emitSceneAck<TokenAssetDeleteResult>('token:asset-delete', { assetId });

/**
 * Periodic effects (stage 14e). The GM says „pali się, i to mocno"; what that
 * costs per turn is the server's business, and even the intensity is validated
 * there — a status the rules compute themselves ignores the number entirely.
 */
export const setTokenEffect = (
  tokenId: string,
  statusId: string,
  active: boolean,
  damage?: number | null,
) =>
  emitSceneAck<{ statuses: string[] }>('token:effect', {
    tokenId,
    statusId,
    active,
    ...(damage !== undefined ? { damage } : {}),
  });

let lastMoveSentAt = 0;

type AimReport = { tokenId: string; facing: number | null };
/** Ostatni grot, który poszedł do serwera; null — nic nie wisi u stołu. */
let aimSent: AimReport | null = null;
let aimPending: AimReport | null = null;
let aimSentAt = 0;
let aimTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Grot celowania do reszty stołu (03.10, zlecenie MG) — najwyżej jeden
 * `token:aim` na `TOKEN_AIM_INTERVAL_MS`. Pierwsza zmiana idzie od razu,
 * następne zbierają się w jedną wysyłkę na końcu okna: stół widzi obrót bez
 * zwłoki, a przeciągnięcie kursora przez tłum to jedna wiadomość, nie dziesięć.
 * Liczy się tylko ostatni stan — gniazdo ma jeden celownik, a serwer sam
 * zdejmuje stary grot, gdy przychodzi nowa figura.
 */
export function reportTokenAim(tokenId: string, facing: number | null): void {
  aimPending = { tokenId, facing };
  if (aimTimer) return;
  const wait = aimSentAt + TOKEN_AIM_INTERVAL_MS - Date.now();
  if (wait <= 0) flushTokenAim();
  else aimTimer = setTimeout(flushTokenAim, wait);
}

function flushTokenAim(): void {
  aimTimer = null;
  const next = aimPending;
  aimPending = null;
  if (!next || !socket?.connected) return;
  if (next.facing === null) {
    // Zdjęcie celownika zdejmuje to, co wisi — a gdy nic nie wisi, nie ma o czym mówić.
    if (!aimSent || aimSent.facing === null) return;
    next.tokenId = aimSent.tokenId;
  } else if (aimSent && aimSent.tokenId === next.tokenId && aimSent.facing === next.facing) {
    return;
  }
  socket.emit('token:aim', next);
  aimSent = next;
  aimSentAt = Date.now();
}

export function resetTokenAim(): void {
  if (aimTimer) clearTimeout(aimTimer);
  aimTimer = null;
  aimPending = null;
  aimSent = null;
}

/**
 * Streams drag positions, throttled to TOKEN_MOVE_RATE_HZ; the final position
 * always goes out and resolves with the server-snapped coordinates.
 */
export function sendTokenMove(
  tokenId: string,
  x: number,
  y: number,
  final: boolean,
  path?: ScenePoint[],
  extra?: boolean,
  dragged?: boolean,
): Promise<SocketAck<{ x: number; y: number }>> | null {
  if (!final) {
    const now = Date.now();
    if (now - lastMoveSentAt < 1000 / TOKEN_MOVE_RATE_HZ) return null;
    lastMoveSentAt = now;
    socket?.emit('token:move', { tokenId, x, y, final: false });
    return null;
  }
  // The route rides on the drop only (stage 14c): the server charges movement
  // by its length, and intermediate frames are a hand in motion, not a walk.
  return emitSceneAck<{ x: number; y: number }>('token:move', {
    tokenId,
    x,
    y,
    final: true,
    ...(path && path.length > 0 ? { path: path.slice(0, TOKEN_PATH_MAX_POINTS) } : {}),
    // Etap 54: marsz w drugi pas zasięgu prosi o handel (CP RED — Bieg).
    ...(extra === true ? { extra: true } : {}),
    // 05.11.2026 (MG): ręka MG jest darmowa — serwer musi wiedzieć, że to ręka.
    ...(dragged === true ? { dragged: true } : {}),
  });
}

/**
 * „Idę tędy” (etap 52) — trasa marszu gracza do zatwierdzenia przed pierwszym
 * krokiem. Bez niej serwer nie przyjmie klatek marszu (`MOVE_NOT_PLANNED`).
 */
export const requestTokenWalk = (tokenId: string, route: ScenePoint[], extra = false) =>
  emitSceneAck<{ tokenId: string }>('token:walk', {
    tokenId,
    route: route.slice(0, TOKEN_PATH_MAX_POINTS),
    ...(extra ? { extra: true } : {}),
  });

/**
 * Skok (19.10.2026): pola, na które ta figura może teraz skoczyć — serwer zna
 * rodzaj każdej ściany, klient gracza nie, więc to on rozstrzyga, co jest
 * barierą do przeskoczenia.
 */
export const requestJumpOptions = (tokenId: string) =>
  emitSceneAck<TokenJumpOptionsView>('token:jump-options', { tokenId });

/** Skok tej figury w jednym z ośmiu kierunków — odpowiedź to pole lądowania. */
export const sendTokenJump = (tokenId: string, dx: number, dy: number) =>
  emitSceneAck<{ x: number; y: number }>('token:jump', { tokenId, dx, dy });

/**
 * Turns a figure by hand (stage 27j) — the rotation knob on the selection ring.
 *
 * Its own event rather than a `token:update` patch for the reason the light
 * switch has one: `token:update` is GM-only, and which way you are looking is a
 * decision the person holding the figure makes during a fight.
 */
export const setTokenFacing = (tokenId: string, facing: number | null) =>
  emitSceneAck<TokenView>('token:facing', { tokenId, facing });

/**
 * Names whom a figure backed down from (stage 23c), so the „Onieśmielony"
 * sticker the GM ticked by hand actually costs its −2.
 *
 * Separate from `token:update` because that event never writes `statusData`,
 * which is where the rule looks — the sticker alone has always been half the
 * condition, and until 22.08 the other half had no door.
 */
export const setTokenFeared = (tokenId: string, fearedTokenIds: string[]) =>
  emitSceneAck<TokenView>('token:feared', { tokenId, fearedTokenIds });
