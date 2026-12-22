import type {
  CoverUpdatePayload,
  CoverView,
  DefenseZoneCreatePayload,
  DefenseZoneDisarmResult,
  DefenseZoneUpdatePayload,
  DefenseZoneView,
  DrawingShape,
  DrawingStyle,
  DrawingUpdatePayload,
  DrawingView,
  FogShape,
  LightPatch,
  LightView,
  MapNoteView,
  MapPingPayload,
  NotePatch,
  OpeningLockConfigPayload,
  OpeningPickPayload,
  OpeningPickResult,
  RulerClearPayload,
  RulerUpdatePayload,
  ScenePoint,
  SceneView,
  SceneVisibility,
  TokenView,
  WallKind,
  WallUpdatePayload,
  WallView,
} from '@vtt/shared';
import { showLocalPing } from '../map-ping.js';
import { useAuthStore } from '../stores/authStore.js';
import { emitSceneAck, socket } from './connection.js';
import { CHARACTER_AWAITING_GM_TEXT } from './refusal-texts.js';

/** To, co leży na mapie: linijka, pingi, mgła, notatki, rysunki, ściany, osłony, strefy, światła. */

/** Ruler updates per second while dragging — presentation, not state. */
const RULER_RATE_HZ = 20;
let lastRulerSentAt = 0;

/**
 * Streams the ruler while it is being dragged. Throttled like token drags —
 * a measurement is presentation, not state, and nobody needs 120 Hz of it.
 */
export function sendRuler(sceneId: string, points: ScenePoint[], isPrivate: boolean): void {
  const now = Date.now();
  if (now - lastRulerSentAt < 1000 / RULER_RATE_HZ) return;
  lastRulerSentAt = now;
  const payload: RulerUpdatePayload = {
    sceneId,
    points,
    ...(isPrivate ? { private: true } : {}),
  };
  socket?.emit('ruler:update', payload);
}

/**
 * Ping mapy (etap 35): kółko z imieniem w tym miejscu, u każdego, kto ogląda
 * tę scenę. Bez potwierdzenia i bez czekania — jak `ruler:update`, bo to jest
 * gest, a nie zmiana stanu. Kółko u siebie rysuje wołający (serwer pomija
 * nadawcę), więc dokładamy je tutaj od razu.
 */
export function sendPing(sceneId: string, x: number, y: number, pull: boolean): void {
  const payload: MapPingPayload = { sceneId, x, y, ...(pull ? { pull: true } : {}) };
  socket?.emit('map:ping', payload);
  // Własne kółko od razu: serwer rozsyła ping przez `socket.to`, więc do
  // nadawcy nie wraca. Bez tej linijki pingujący jako jedyny nic nie widzi.
  showLocalPing(sceneId, x, y, useAuthStore.getState().user?.name ?? 'Ja');
}

/** Tells the other viewers the measurement is over. */
export function clearRuler(sceneId: string): void {
  lastRulerSentAt = 0;
  const payload: RulerClearPayload = { sceneId };
  socket?.emit('ruler:clear', payload);
}

/* Fog of war and the GM layer (stage 17) — GM-only calls; the server rejects
   them for a player regardless of what the UI shows. */

export const paintFog = (sceneId: string, shape: FogShape) =>
  emitSceneAck('fog:paint', { sceneId, shape });

export const resetFog = (sceneId: string, mode: 'reveal' | 'hide' | 'clear') =>
  emitSceneAck('fog:reset', { sceneId, mode });

export const undoFog = (sceneId: string) => emitSceneAck('fog:undo', { sceneId });

export const setSceneVisibility = (sceneId: string, visibility: SceneVisibility) =>
  emitSceneAck<SceneVisibility>('scene:visibility', { sceneId, visibility });

/* Exploration memory (stage 18c) — GM-only. */

export const setSceneExplore = (sceneId: string, explore: boolean) =>
  emitSceneAck<SceneView>('scene:explore', { sceneId, explore });

/** „Gracze dzielą się widokiem” (30.10.2026) — patrz `Scene.partySight`. */
export const setScenePartySight = (sceneId: string, partySight: boolean) =>
  emitSceneAck<SceneView>('scene:party-sight', { sceneId, partySight });

export const forgetExploration = (sceneId: string) => emitSceneAck('explore:forget', { sceneId });

export const createNote = (sceneId: string, x: number, y: number, text: string, icon?: string) =>
  emitSceneAck<MapNoteView>('note:create', { sceneId, x, y, text, icon });

export const updateNote = (noteId: string, patch: NotePatch) =>
  emitSceneAck<MapNoteView>('note:update', { noteId, patch });

export const deleteNote = (noteId: string) => emitSceneAck('note:delete', { noteId });

/* Map drawings (stage 17b) — open to players too; the server enforces both the
   GM layer and „your own lines are yours". */

export const createDrawing = (
  sceneId: string,
  shape: DrawingShape,
  style: DrawingStyle,
  gmOnly: boolean,
) => emitSceneAck<DrawingView>('drawing:create', { sceneId, shape, style, gmOnly });

/** Karta rysunku (etap 27l): kolor, grubość, wypełnienie, warstwa, kształt. */
export const updateDrawing = (drawingId: number, patch: DrawingUpdatePayload['patch']) =>
  emitSceneAck<DrawingView>('drawing:update', { drawingId, patch });

export const deleteDrawing = (drawingId: number) => emitSceneAck('drawing:delete', { drawingId });

export const clearDrawings = (sceneId: string, scope: 'mine' | 'all') =>
  emitSceneAck('drawing:clear', { sceneId, scope });

/* Walls, doors and windows (stage 18a). Everything here is GM-only except
   `toggleOpening`, which a player may use on a door or window the GM flagged —
   and only from arm's reach, while they can see it and it is not bolted; the
   server checks all of it, whatever the UI offers. */

export const createWalls = (
  sceneId: string,
  points: ScenePoint[],
  kind: WallKind,
  playerToggle: boolean,
  /** Barriers and gates only (stage 42b); the server keeps it nowhere else. */
  armor?: number,
  hidesFigures?: boolean,
  concealPenalty?: number,
) =>
  emitSceneAck<WallView[]>('wall:create', {
    sceneId,
    points,
    kind,
    playerToggle,
    ...(armor !== undefined ? { armor } : {}),
    hidesFigures,
    concealPenalty,
  });

export const updateWall = (wallId: number, patch: WallUpdatePayload['patch']) =>
  emitSceneAck<WallView>('wall:update', { wallId, patch });

export const deleteWall = (wallId: number) => emitSceneAck('wall:delete', { wallId });

export const clearWalls = (sceneId: string) => emitSceneAck('wall:clear', { sceneId });

export const toggleOpening = (wallId: number, open?: boolean) =>
  emitSceneAck<WallView>('opening:toggle', { wallId, open });

/** Wytrych po „zamknięte na klucz” (58c) — klucz otwiera, inaczej wezwanie do Testu zamka. */
export const pickOpening = (payload: OpeningPickPayload) =>
  emitSceneAck<OpeningPickResult>('opening:pick', payload);

/** Zamek otworu u MG (58c): PT, Umiejętności, klucz, nowe próby. */
export const configOpeningLock = (payload: OpeningLockConfigPayload) =>
  emitSceneAck('opening:lock-config', payload);

/* Cover (stage 16c). GM-only to edit; visible to everybody unless the GM hid
   it (21.10.2026), when only the GM gets the row. */

export const createCover = (
  sceneId: string,
  hpMax: number,
  hidden: boolean,
  rect: { x: number; y: number; width: number; height: number },
) => emitSceneAck<CoverView>('cover:create', { sceneId, hpMax, hidden, ...rect });

export const updateCover = (coverId: number, patch: CoverUpdatePayload['patch']) =>
  emitSceneAck<CoverView>('cover:update', { coverId, patch });

export const deleteCover = (coverId: number) => emitSceneAck('cover:delete', { coverId });

export const clearCovers = (sceneId: string) => emitSceneAck('cover:clear', { sceneId });

/* Strefy bronione (etap 26f). Tylko MG je stawia; liczby — PW, Wartość bojowa,
   efekt — czyta serwer z kompendium, więc klient wysyła wyłącznie prostokąt
   i wpis, dokładnie tak jak przy osłonie wyżej. */

export const createZone = (
  sceneId: string,
  entryId: string,
  rect: { x: number; y: number; width: number; height: number },
  options: {
    name?: string;
    hidden?: boolean;
    spotDv?: number;
    disarmDv?: number;
    /** Obszar straży tej figury urządzenia (70d). */
    tokenId?: string;
  } = {},
) =>
  emitSceneAck<DefenseZoneView>('zone:create', {
    sceneId,
    entryId,
    ...rect,
    ...options,
  } satisfies DefenseZoneCreatePayload);

export const updateZone = (zoneId: number, patch: DefenseZoneUpdatePayload['patch']) =>
  emitSceneAck<DefenseZoneView>('zone:update', { zoneId, patch });

export const deleteZone = (zoneId: number) => emitSceneAck('zone:delete', { zoneId });

/** „Postaw figurę urządzenia” na starej strefie drona albo stanowiska (70d). */
export const zoneFigure = (zoneId: number) =>
  emitSceneAck<DefenseZoneView>('zone:figure', { zoneId });

export const clearZones = (sceneId: string) => emitSceneAck('zone:clear', { sceneId });

/** „Odpal system" i „Tura systemu" — ten sam przycisk, bo to ten sam akt. */
export const fireZone = (zoneId: number, tokenId?: string) =>
  emitSceneAck<{ summary: string }>('zone:fire', { zoneId, ...(tokenId ? { tokenId } : {}) });

/** Gracz rozbraja zauważoną strefę (58b) — serwer wystawia wezwanie do Testu. */
export const disarmZone = (zoneId: number, characterId: string) =>
  emitSceneAck<DefenseZoneDisarmResult>('zone:disarm', { zoneId, characterId });

/** Polskie odmowy `zone:disarm` (58b). */
export function zoneDisarmErrorText(code: string): string {
  if (code === 'CHARACTER_AWAITING_GM') return CHARACTER_AWAITING_GM_TEXT;
  switch (code) {
    case 'ZONE_NOT_FOUND':
      return 'Tej strefy już nie ma — odśwież stronę.';
    case 'NOT_ON_SCENE':
      return 'Twoja figura nie stoi na tej scenie.';
    case 'OUT_OF_REACH':
      return 'Za daleko — podejdź do krawędzi strefy (na jedną kratkę).';
    case 'ZONE_NO_DISARM':
      return 'Tego systemu nie rozbroisz ręką — wyłącza go węzeł w Sieci albo zniszczenie.';
    case 'DISARM_IN_COMBAT':
      return 'Rozbrajanie trwa minuty — w trakcie walki nie ma na nie czasu.';
    case 'DISARM_TRIED':
      return 'Ta postać już próbowała i się nie udało. Spróbować znowu pozwala MG.';
    case 'CHARACTER_NOT_FOUND':
      return 'Nie ma takiej karty w tej kampanii.';
    default:
      return `Nie udało się: ${code}`;
  }
}

/* Lights and darkness (stage 18b). GM-only except `toggleTokenLight`, which the
   controller of a token may use on their own torch — the server checks that,
   whatever the UI offers. */

export const createLight = (
  sceneId: string,
  x: number,
  y: number,
  spec: { brightM: number; dimM: number; color: string; flicker: boolean; fitRoom?: boolean },
) => emitSceneAck<LightView>('light:create', { sceneId, x, y, ...spec });

export const updateLight = (lightId: number, patch: LightPatch, fitRoom?: boolean) =>
  emitSceneAck<LightView>('light:update', { lightId, patch, fitRoom });

export const deleteLight = (lightId: number) => emitSceneAck('light:delete', { lightId });

/** Kosz warstwy świateł (etap 27k) — jak `clearWalls`, cofalny jednym `Ctrl+Z`. */
export const clearLights = (sceneId: string) => emitSceneAck('light:clear', { sceneId });

/** Zapal/zgaś — the one light action a player performs, on a token they control. */
export const toggleTokenLight = (tokenId: string, on?: boolean) =>
  emitSceneAck<TokenView>('token:light', { tokenId, on });

export const setSceneLighting = (sceneId: string, patch: { dark?: boolean; darkSightM?: number }) =>
  emitSceneAck<SceneView>('scene:lighting', { sceneId, ...patch });
