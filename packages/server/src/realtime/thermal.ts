import { createHmac, randomBytes } from 'node:crypto';
import {
  ROLE_GM,
  type SessionUser,
  fogOverrideAt,
  heatOfToken,
  isPointVisible,
  isWreck,
  sanitizeHeatLevel,
  sanitizeTokenGlyph,
  thermalBlipSizeOf,
  tokenCentre,
  tokenHiddenFrom,
  type HeatLevel,
  type ThermalBlip,
  type ThermalSyncBroadcast,
  type ThermalTokenHeat,
} from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { Character, Scene, Token } from '../generated/prisma/client.js';
import { readSheetHpCurrent, sheetIsContainer } from '../sheets.js';
import { operatedTokenIdsOf } from './net-control.js';
import type { RealtimeDeps } from './registry.js';
import { campaignRoom } from './state.js';
import { concealedFrom, controllerIds, sharesVision, type Concealment } from './token-rows.js';
import {
  loadVisionContext,
  toMeasureScene,
  usesDarkness,
  viewerSightFor,
  type SceneVisionContext,
  type ViewerSight,
} from './vision.js';

/**
 * Termowizja (etap 75b) — sygnatury ciepła dla gracza, który **sam prowadzi**
 * figurę z termowizją (decyzja MG 3 z 29.11: kolega przy „Gracze dzielą się
 * widokiem” nie dostaje nic).
 *
 * Sygnatura to figura, która jest w polu widzenia termowizji (zasięg dzienny
 * figury, ściany zatrzymują), a której widz nie widzi wprost **wyłącznie
 * z powodu ciemności**. Nie dostaje jej: figura ukryta przez MG (a niezauważona
 * przez tego widza), pod pędzlem MG „ukryj”, za zasłoną figur, zimna, figura
 * drużyny i figura w fotelu auta. Widz nie dostaje nazwy ani id — tylko środek,
 * rozmiar i ciepło, a id sygnatury to skrót id figury z sekretem procesu
 * i kontem widza.
 *
 * Do figur, które widz widzi wprost, termowizja dokłada ciepło (`heat`) — pod
 * obwódkę podstawki. Też tylko dla niego.
 */

/** Sekret procesu do id sygnatur — nowy po każdym starcie serwera. */
const BLIP_SECRET = randomBytes(32);

/** Nieprzezroczyste, stałe dla pary widz–figura id sygnatury. */
export function thermalBlipId(userId: string, tokenId: string): string {
  return createHmac('sha256', BLIP_SECRET)
    .update(`${userId}\u0000${tokenId}`)
    .digest('base64url')
    .slice(0, 16);
}

/**
 * Obraz termowizji jednego widza albo `null`, gdy go nie ma: MG, scena nie
 * jest ciemna i Dynamiczna, widz nie prowadzi żadnej figury z termowizją.
 */
export async function thermalViewFor(
  prisma: PrismaClient,
  scene: Scene,
  user: SessionUser,
  context: SceneVisionContext,
  options: {
    sight?: ViewerSight;
    live?: { tokenId: string; x: number; y: number };
  } = {},
): Promise<ThermalSyncBroadcast | null> {
  if (user.role === ROLE_GM || !usesDarkness(scene)) return null;
  if (![...context.senses.values()].some((senses) => senses.thermal)) return null;
  const sight =
    options.sight ?? (await viewerSightFor(prisma, scene, user.id, context, options.live));
  const thermal = sight.thermalPolygons ?? [];
  if (thermal.length === 0) return null;

  const rows = await prisma.token.findMany({
    where: { sceneId: scene.id },
    include: { character: { select: { ownerId: true, data: true } } },
    orderBy: { createdAt: 'asc' },
  });
  const operated = await operatedTokenIdsOf(prisma, scene.campaignId, user.id);
  const round = await combatRoundOf(prisma, scene.id);
  const concealment: Concealment = {
    kind: 'vision',
    polygons: sight.polygons,
    lighting: sight.lighting,
    overrides: context.overrides,
    figurePolygons: sight.figurePolygons,
  };
  const measure = toMeasureScene(scene);
  const blips: ThermalBlip[] = [];
  const heat: ThermalTokenHeat[] = [];
  for (const stored of rows) {
    const row =
      options.live?.tokenId === stored.id
        ? { ...stored, x: options.live.x, y: options.live.y }
        : stored;
    // Auta i pościg są poza etapem; figura w fotelu jedzie z autem.
    if (row.sceneVehicleId !== null) continue;
    if (tokenHiddenFrom(row, user.id)) continue;
    // Figura ukryta, ale zauważona przez tego widza (58d), jest dla niego zwykła.
    const plain = row.hidden ? { ...row, hidden: false } : row;
    const owner = row.character ? { ownerId: row.character.ownerId } : null;
    // `controllerIds` i `sharesVision` czytają z karty tylko właściciela.
    const linked = owner as Parameters<typeof controllerIds>[1];
    // Własne figury i figury drużyny — termowizja nie ma czego o nich mówić.
    if (controllerIds(plain, linked).size > 0 || sharesVision(plain, linked, scene)) continue;
    const glyph = sanitizeTokenGlyph(row.glyph) ?? null;
    const level = heatLevelOf(row, round);
    const seen = operated.has(row.id) || !concealedFrom(plain, scene, concealment, linked, user.id);
    if (level === 'cold') continue;
    if (seen) {
      heat.push({ tokenId: row.id, level });
      continue;
    }
    const centre = tokenCentre(row, measure);
    if (sight.figurePolygons && !isPointVisible(centre, sight.figurePolygons)) continue;
    if (context.overrides.length > 0 && fogOverrideAt(centre, context.overrides) === 'hide')
      continue;
    if (!isPointVisible(centre, thermal)) continue;
    blips.push({
      id: thermalBlipId(user.id, row.id),
      x: centre.x,
      y: centre.y,
      size: thermalBlipSizeOf({ size: row.size, glyph }),
      heat: level,
    });
  }
  return { sceneId: scene.id, blips, heat };
}

/** Gorące ślady (etap 75c) liczą się w rundach walki tej sceny; `null` — nie ma walki. */
async function combatRoundOf(prisma: PrismaClient, sceneId: string): Promise<number | null> {
  const combat = await prisma.combat.findUnique({ where: { sceneId }, select: { round: true } });
  return combat?.round ?? null;
}

/** Ciepło figury z wiersza bazy i jej karty. */
function heatLevelOf(
  row: Pick<Token, 'glyph' | 'heat' | 'hotUntilRound' | 'hpCurrent'> & {
    character: Pick<Character, 'data'> | null;
  },
  round: number | null,
): HeatLevel {
  const glyph = sanitizeTokenGlyph(row.glyph) ?? null;
  return heatOfToken({
    heat: sanitizeHeatLevel(row.heat) ?? null,
    glyph,
    container: row.character ? sheetIsContainer(row.character) : false,
    hotUntilRound: row.hotUntilRound,
    round,
    wreck: isWreck({
      glyph,
      hpCurrent: row.character ? readSheetHpCurrent(row.character) : row.hpCurrent,
    }),
  });
}

/**
 * Figury, które termowizja NPC-a może zobaczyć (etap 86) — id wszystkich poza
 * zimnymi i poza jadącymi autem, jak przy sygnaturach gracza. Pusty zbiór bez
 * zapytania, gdy nikt na scenie termowizją nie patrzy.
 */
export async function warmTokenIds(
  prisma: PrismaClient,
  sceneId: string,
  context: Pick<SceneVisionContext, 'senses'>,
): Promise<Set<string>> {
  if (![...context.senses.values()].some((senses) => senses.thermal)) return new Set();
  const rows = await prisma.token.findMany({
    where: { sceneId, sceneVehicleId: null },
    include: { character: { select: { data: true } } },
  });
  const round = await combatRoundOf(prisma, sceneId);
  return new Set(rows.filter((row) => heatLevelOf(row, round) !== 'cold').map((row) => row.id));
}

/** Gniazda (id), które dostały niepusty obraz termowizji — żeby wiedzieć, komu go zgasić. */
const shownTo = new Set<string>();

function hasThermal(view: ThermalSyncBroadcast | null): view is ThermalSyncBroadcast {
  return view !== null && (view.blips.length > 0 || view.heat.length > 0);
}

/** Zrzut stanu niesie obraz termowizji sam — gniazdo trzeba zapamiętać tak samo. */
export function rememberThermalShown(socketId: string, view: ThermalSyncBroadcast | null): void {
  if (hasThermal(view)) shownTo.add(socketId);
  else shownTo.delete(socketId);
}

/**
 * Wysyła jednemu gniazdu jego obraz termowizji. Bez obrazu nic nie idzie —
 * chyba że gniazdo dostało go wcześniej: wtedy puste listy, żeby zgasły.
 */
export function emitThermalTo(
  member: { id: string; emit: (event: 'thermal:sync', payload: ThermalSyncBroadcast) => unknown },
  sceneId: string,
  view: ThermalSyncBroadcast | null,
): void {
  const key = member.id;
  if (hasThermal(view)) {
    shownTo.add(key);
    member.emit('thermal:sync', view satisfies ThermalSyncBroadcast);
    return;
  }
  if (!shownTo.has(key)) return;
  shownTo.delete(key);
  member.emit('thermal:sync', { sceneId, blips: [], heat: [] } satisfies ThermalSyncBroadcast);
}

/** Co ile ms najwyżej idzie obraz termowizji w trakcie marszu (jak `emitDragVision`). */
const DRAG_THERMAL_INTERVAL_MS = 100;
/** socketId:sceneId → kiedy ostatnio poszła klatka marszu. */
const lastDragThermal = new Map<string, number>();

/**
 * Klatka marszu (etap 75b): każdy gracz oglądający scenę, który sam prowadzi
 * figurę z termowizją, dostaje sygnatury policzone z pozycją przeciąganej
 * figury — swojej (sygnatury idą za nim) albo cudzej (plama sunie w mroku).
 * Najwyżej dziesięć razy na sekundę; upuszczenie godzi wszystko przez
 * `emitSceneTokensToPlayers`.
 */
export async function emitDragThermalFrames(
  prisma: PrismaClient,
  sockets: readonly {
    id: string;
    data: unknown;
    emit: (event: 'thermal:sync', payload: ThermalSyncBroadcast) => unknown;
  }[],
  scene: Scene,
  context: SceneVisionContext,
  live: { tokenId: string; x: number; y: number },
): Promise<void> {
  if (!usesDarkness(scene)) return;
  if (![...context.senses.values()].some((senses) => senses.thermal)) return;
  const now = Date.now();
  for (const member of sockets) {
    const data = member.data as { user: SessionUser; viewedSceneId: string | null };
    if (data.user.role === ROLE_GM || data.viewedSceneId !== scene.id) continue;
    const key = `${member.id}:${scene.id}`;
    if (now - (lastDragThermal.get(key) ?? 0) < DRAG_THERMAL_INTERVAL_MS) continue;
    lastDragThermal.set(key, now);
    emitThermalTo(
      member,
      scene.id,
      await thermalViewFor(prisma, scene, data.user, context, { live }),
    );
  }
}

/**
 * Sam obraz termowizji (etap 75b) dla graczy oglądających scenę — tam, gdzie
 * lista figur się nie zmienia u nikogo poza MG (ukrycie, skasowanie), a plama
 * musi zniknąć. Na scenie bez ciemności nic nie liczy.
 */
export async function emitThermalToPlayers(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
): Promise<void> {
  if (!scene.active || !usesDarkness(scene)) return;
  const context = await loadVisionContext(deps.ctx.prisma, scene);
  if (![...context.senses.values()].some((senses) => senses.thermal)) return;
  const sockets = await deps.io.in(campaignRoom(campaignId)).fetchSockets();
  for (const member of sockets) {
    const data = member.data as { user: SessionUser; viewedSceneId: string | null };
    if (data.user.role === ROLE_GM || data.viewedSceneId !== scene.id) continue;
    emitThermalTo(
      member,
      scene.id,
      await thermalViewFor(deps.ctx.prisma, scene, data.user, context),
    );
  }
}
