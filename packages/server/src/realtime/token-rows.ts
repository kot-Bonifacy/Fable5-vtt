import type {
  FigureSenses,
  FogShapeView,
  FogState,
  ScenePoint,
  SceneView,
  SessionUser,
  TokenHp,
  TokenSnapScene,
  TokenView,
} from '@vtt/shared';
import {
  ROLE_GM,
  glyphHasNightSight,
  isPointVisible,
  isTokenDisposition,
  isTokenInFog,
  readTokenSightings,
  readTokenSneak,
  sanitizeHeatLevel,
  sanitizeTokenGlyph,
  tokenCentre,
  tokenHiddenFrom,
  tokenHpShareOf,
  tokenSharesVision,
} from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { Scene, Token } from '../generated/prisma/client.js';
import {
  readSheetFearedTokens,
  sheetIsContainer,
  toLinkedSheet,
  type LinkedSheet,
  type SheetRegistry,
} from '../sheets.js';
import { offstageVehicleIds } from './chase-offstage.js';
import { fetchFogState } from './fog-io.js';
import { tokenLightOf } from './lights-io.js';
import { operatedTokenIdsOf } from './net-control.js';
import { RealtimeError, type RealtimeDeps } from './registry.js';
import {
  isPointObservable,
  loadVisionContext,
  usesDarkness,
  usesDynamicVision,
  viewerSightFor,
  type SceneVisionContext,
  type ViewerLighting,
} from './vision.js';

/**
 * Wiersz figury i jego widok (etap 92j) — samo czytanie: kto figurą rządzi, co jest
 * przed graczem zasłonięte i co z figury do niego jedzie. Bez importów z reszty
 * stołu, więc sięga tu każdy moduł; zmiany figur i rozgłoszenia stoją w `tokens/`.
 */

export function parseStatuses(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Maps a DB row to the wire view. `includePrivate` controls whether the `hp`
 * and `characterId` keys exist at all — clients merge upserts with spread, so
 * an absent key means "no change / not for you" and never overwrites a
 * previously delivered value.
 *
 * A linked token's HP comes from the sheet (the single source of truth); the
 * token's own pair is only used while it is standalone.
 *
 * `partyVision` zależy od sceny (`Scene.partySight`, 30.10), więc jedzie tylko
 * z widokiem zbudowanym ze sceną — rachunki geometrii jej nie podają, a brak
 * klucza zostawia u klienta wartość z ostatniej pełnej listy.
 */
export function toTokenView(
  token: Token,
  includePrivate: boolean,
  linked?: LinkedSheet | null,
  scene?: Pick<Scene, 'partySight' | 'visibility' | 'dark'>,
): TokenView {
  const view: TokenView = {
    id: token.id,
    sceneId: token.sceneId,
    // „Snajper Arasaki" is the GM's name for the figure; the table gets
    // `publicName` when the GM set one, and only then learns the real one by
    // being told. Filtered here rather than at the label, for the same reason
    // hidden tokens and unrevealed fog are: a secret that travels is not a
    // secret. Null — the overwhelming majority — means the two are the same.
    name: includePrivate ? token.name : (token.publicName ?? token.name),
    imageUrl: token.imageUrl,
    // Ikona urządzenia jest publiczna jak obrazek — kto widzi figurę, widzi kamerę.
    glyph: sanitizeTokenGlyph(token.glyph) ?? null,
    x: token.x,
    y: token.y,
    size: token.size,
    ownerId: token.ownerId,
    hidden: token.hidden,
    statuses: parseStatuses(token.statuses),
    // Public on purpose (stage 27j): a sentry looking the wrong way is
    // information the table is meant to be able to use.
    facing: token.facing,
    // „Oczy drużyny" (etap 45) jadą do wszystkich: każdy gracz ma tę figurę
    // widzieć zawsze i rysować wokół niej okienko w mgle.
    ...(scene ? { partyVision: sharesVision(token, linked, scene) } : {}),
    // Skradanie (etap 61) jedzie do wszystkich: figurę w trybie każdy rysuje
    // półprzezroczystą. Zawsze, także `false` — klient scala widoki spreadem.
    sneaking: readTokenSneak(token.sneak) !== null,
    // Fotel w aucie (etap 65b) jedzie do wszystkich: figurę w aucie widać.
    vehicleSeat:
      token.sceneVehicleId !== null && token.vehicleSeat !== null
        ? { sceneVehicleId: token.sceneVehicleId, seat: token.vehicleSeat }
        : null,
  };
  // Rany figury z kartą jadą **publicznie** (31.08): przy stole widać, że ktoś
  // ma odciętą dłoń, a Medyk gracza ma mieć co załatać. Do 38a czytało się je
  // z profilu bojowego żetonu; teraz z karty, bo profilu nie ma. Od 71h2 (#88)
  // także karta z właścicielem: Medyk drużyny nie otworzy cudzej karty, więc
  // ranę kolegi leczy z podglądu figury. Kto figury nie widzi, nie dostaje jej
  // widoku wcale. Zawsze, także pusta lista: klient scala widoki spreadem, więc
  // brak klucza zostawiłby u gracza ranę, którą przed chwilą wyleczył.
  if (linked && !linked.container) view.injuries = linked.injuries;
  // Pojemnik (46b): stan zamka jedzie do wszystkich, a pasek PW nie jedzie
  // nikomu — skrzynia nie jest ranna, a jej domyślne Cechy nic nie znaczą.
  if (linked?.container) view.container = linked.container;
  // Płatne leczenie (66h2) jedzie do wszystkich: gracz otwiera je z menu figury.
  if (linked && !linked.container) view.clinic = linked.clinic;
  if (linked && !linked.container) view.repairShop = linked.repairShop;
  // Etap 77: chrom u Medyka — „🦾 Cyborgizacje…” w menu jego figury.
  if (linked && !linked.container) view.chromeClinic = linked.chromeClinic;
  // A link to a deleted/unreadable sheet falls back to the token's own HP.
  const hp: TokenHp | null = linked
    ? linked.container
      ? null
      : linked.hp
    : token.hpMax === null
      ? null
      : { current: token.hpCurrent ?? 0, max: token.hpMax };
  // Postawa (etap 56) jedzie do całego stołu od 26.11.2026 (decyzja MG):
  // obwódka figury u gracza mówi Wroga / Neutralna / Przyjazna jak u MG, bo
  // jednolita czerwień każdego NPC-a myliła handlarza z wrogiem. Zasadzki to
  // nie zdradza — figury, której gracz nie widzi, nie dostaje wcale, a wroga
  // zauważona i tak od razu zakłada starcie.
  view.disposition = isTokenDisposition(token.disposition) ? token.disposition : null;
  if (includePrivate) {
    // The alias itself is private: the editor needs it to show what the table
    // is being told, and a player who could read it would learn there *is* a
    // second name.
    if (token.publicName !== null) view.publicName = token.publicName;
    view.characterId = token.characterId;
    view.visionRange = token.visionRange;
    // Kogo ta figura się boi (23c) — bez tej listy naklejka „Onieśmielony"
    // w menu żetonu nie miała jak pokazać, czy w ogóle nakłada karę.
    view.feared = readSheetFearedTokens(token.statusData);
    // The lamp itself is private (the GM configures it, the controller flips
    // it); what everybody else gets is the lit corridor it produces.
    view.light = tokenLightOf(token);
    // Noktowizja i termowizja (etap 75) — znaczek gogli tylko u właściciela i MG.
    // Optyka NPC-a i urządzenia (etap 86) włącza się sama na ciemnej scenie;
    // ta część widoku nie jedzie do graczy, więc nie wiedzą, czym patrzy wróg.
    view.senses = figureSensesView(token, linked, scene);
    // Ciepło dla termowizji (etap 75b) — surowa kolumna pod menu MG.
    view.heat = sanitizeHeatLevel(token.heat) ?? null;
    view.hp = hp;
    view.sharedVision = token.sharedVision;
    // Pula Eksploracji (etap 45) — prywatna jak PW: ile mieści, gdy pełna.
    view.paceCapM = linked ? linked.moveM : null;
    // Ukryta figura (58d): PT dla figury bez karty i ilu graczy ją zauważyło.
    view.spotDv = token.spotDv;
    // Zawsze, także 0: klient scala widoki spreadem, więc brak klucza zostawiłby
    // u MG stare „zauważona” po ruchu figury.
    view.spottedBy = token.hidden ? readTokenSightings(token.sightings).users.length : 0;
    // Próg skradania (etap 61) — właściciel zna go z karty rzutu.
    view.sneakDv = readTokenSneak(token.sneak)?.dv ?? null;
  } else {
    // Etap 43a, decyzja MG z 26.09: ile figurze zostało, widzi cały stół —
    // ułamek i szczebel, nigdy same liczby.
    view.hpShare = hp && hp.max > 0 ? tokenHpShareOf(hp) : null;
  }
  return view;
}

/**
 * Czym figura patrzy w ciemności — znaczek gogli dla właściciela i MG. Optyka,
 * która włącza się sama (NPC, urządzenie — etap 86), świeci tylko na ciemnej
 * scenie; wywołanie bez sceny (rachunki geometrii) jej nie zna.
 */
function figureSensesView(
  token: Pick<Token, 'glyph'>,
  linked: LinkedSheet | null | undefined,
  scene: Pick<Scene, 'visibility' | 'dark'> | undefined,
): FigureSenses | null {
  const device = glyphHasNightSight(token.glyph);
  const dark = scene !== undefined && usesDarkness(scene);
  if (linked) return linked.container ? null : linked.sensesAs({ device, dark });
  return device ? { night: dark, thermal: false } : null;
}

/** Loads the sheets linked by the given tokens, keyed by character id. */
export async function loadLinkedSheets(
  prisma: PrismaClient,
  registry: SheetRegistry,
  tokens: { characterId: string | null }[],
): Promise<Map<string, LinkedSheet>> {
  const ids = [...new Set(tokens.map((t) => t.characterId).filter((id): id is string => !!id))];
  if (ids.length === 0) return new Map();
  const characters = await prisma.character.findMany({ where: { id: { in: ids } } });
  return new Map(characters.map((c) => [c.id, toLinkedSheet(c, registry)]));
}

/** Who controls a token: its owner, or the owner of the sheet it is bound to. */
export function controllerIds(
  token: Pick<Token, 'ownerId'>,
  linked: LinkedSheet | undefined | null,
): Set<string> {
  const ids = new Set<string>();
  if (token.ownerId) ids.add(token.ownerId);
  if (linked?.ownerId) ids.add(linked.ownerId);
  return ids;
}

/**
 * Czy figura jest „oczami drużyny" (etap 45, Observer z Foundry) — jedno
 * pytanie dla widoku, zasłony i klatek ruchu. Reguła w `tokenSharesVision`;
 * od 30.10 figura gracza dzieli wzrok tylko na scenie z `partySight`.
 */
export function sharesVision(
  token: Pick<Token, 'ownerId' | 'hidden' | 'sharedVision'>,
  linked: LinkedSheet | undefined | null,
  scene: Pick<Scene, 'partySight'>,
): boolean {
  return tokenSharesVision({
    sharedVision: token.sharedVision,
    hidden: token.hidden,
    playerControlled: controllerIds(token, linked).size > 0,
    partySight: scene.partySight,
  });
}

/**
 * May this viewer see the token's private fields (HP, sheet link)? The GM
 * always can; a player only for tokens they own or tokens bound to their own
 * character.
 */
function seesPrivate(token: Token, linked: LinkedSheet | undefined, user: SessionUser): boolean {
  if (user.role === ROLE_GM) return true;
  if (token.ownerId === user.id) return true;
  return linked?.ownerId === user.id;
}

/** Just the grid, which is all the fog geometry needs off a scene row. */
export function toGridScene(scene: Scene): Pick<SceneView, 'grid'> {
  return {
    grid: {
      sizePx: scene.gridSizePx,
      offsetX: scene.gridOffsetX,
      offsetY: scene.gridOffsetY,
      color: scene.gridColor,
      alpha: scene.gridAlpha,
      visible: scene.gridVisible,
      players: scene.gridPlayers,
    },
  };
}

/**
 * What hides tokens from one player on this scene (stages 17a, 18a, 18b).
 *
 * A scene chooses one map-visibility mode. Figure barriers (42c) add a second
 * polygon mask in every mode, independently of that map: revealing the ground
 * does not reveal people behind a screen.
 *
 * The `vision` variant carries the lighting alongside the polygons rather than
 * as a fourth kind: darkness is not a different way of hiding, it is a second
 * condition on the same one. „In view but unlit" has to be as hidden as „behind
 * a wall", and one variant holding both keeps that impossible to forget.
 */
export type Concealment = { figurePolygons?: ScenePoint[][] | null } & (
  | { kind: 'none' }
  | { kind: 'fog'; fog: FogState }
  | {
      kind: 'vision';
      polygons: ScenePoint[][];
      lighting: ViewerLighting | null;
      /** The GM's brush over this scene (stage 18c); it outranks both above. */
      overrides: FogShapeView[];
    }
);

/**
 * Builds the concealment one viewer is subject to. The GM is subject to none of
 * it and therefore never pays for the query — neither the fog nor the raycast.
 */
export async function concealmentFor(
  prisma: PrismaClient,
  scene: Scene,
  user: SessionUser,
  context?: SceneVisionContext,
  liveOverride?: { tokenId: string; x: number; y: number },
  /** `borrowed: false` — without a held camera's eyes (`viewerSightFor`). */
  options: { borrowed?: boolean } = {},
): Promise<Concealment> {
  if (user.role === ROLE_GM) return { kind: 'none' };
  const ctx = context ?? (await loadVisionContext(prisma, scene));
  const sight = await viewerSightFor(prisma, scene, user.id, ctx, liveOverride, options);
  const figurePolygons = sight.figurePolygons;
  if (scene.visibility === 'fog')
    return { kind: 'fog', fog: await fetchFogState(prisma, scene), figurePolygons };
  if (usesDynamicVision(scene)) {
    return {
      figurePolygons,
      kind: 'vision',
      polygons: sight.polygons,
      lighting: sight.lighting,
      overrides: ctx.overrides,
    };
  }
  return { kind: 'none', figurePolygons };
}

/**
 * Is the token concealed from *this player* right now?
 *
 * Whoever controls the token is exempt, under every regime: a player must never
 * lose their own character off the map because the GM has not lit that corridor
 * yet, because the character walked behind its own wall, or because they put
 * their own torch out. Losing sight of your own token reads as a bug, not as
 * suspense — and the position is hardly a secret from the person moving it.
 */
export function concealedFrom(
  token: Pick<Token, 'x' | 'y' | 'size' | 'ownerId' | 'hidden' | 'sharedVision'>,
  scene: Scene,
  concealment: Concealment,
  linked: LinkedSheet | undefined | null,
  userId: string,
): boolean {
  if (controllerIds(token, linked).has(userId)) return false;
  // „Oczy drużyny" (etap 45): figurę kolegi gracz widzi zawsze — w czerni mgły,
  // za ścianą, w ciemności i za zasłoną, tak jak własną. Pozycja kolegi nie
  // jest tajemnicą przed drużyną, a zniknięcie go z mapy czytało się jak błąd.
  if (sharesVision(token, linked, scene)) return false;
  if (
    concealment.figurePolygons &&
    !isPointVisible(tokenCentre(token, toGridScene(scene)), concealment.figurePolygons)
  )
    return true;
  if (concealment.kind === 'none') return false;
  if (concealment.kind === 'fog') {
    if (!concealment.fog.enabled) return false;
    return isTokenInFog(token, toGridScene(scene), concealment.fog);
  }
  // Measured at the token's centre, like the fog and the ruler: „where a token
  // is" has to mean one thing across the whole VTT. On a dark scene being in
  // view is not enough — something has to be shining on it.
  return !isPointObservable(
    tokenCentre(token, toGridScene(scene)),
    concealment.polygons,
    concealment.lighting,
    concealment.overrides,
  );
}

/**
 * Tokens of a scene as one viewer sees them: players never get hidden ones,
 * foreign HP, or anything the fog or a wall is keeping from them. The GM sees
 * everything and therefore never pays for the visibility query.
 */
export async function fetchSceneTokensFor(
  prisma: PrismaClient,
  registry: SheetRegistry,
  scene: Scene,
  user: SessionUser,
  context?: SceneVisionContext,
  liveOverride?: { tokenId: string; x: number; y: number },
): Promise<TokenView[]> {
  const isGm = user.role === ROLE_GM;
  // Figura urządzenia przejęta w Sieci (etap 70b) jedzie do swojego operatora
  // zawsze — ukryta, za ścianą, w ciemności: prowadzi ją, więc jej miejsce
  // i tak zna (widok urządzenia niósł `at` od 20.10).
  const operated = isGm
    ? new Set<string>()
    : await operatedTokenIdsOf(prisma, scene.campaignId, user.id);
  // Ukryta figura jedzie tylko do kont, które ją zauważyły (58d) — i to jako
  // zwykła, bo gracz nie dostaje widoków z `hidden: true`.
  const rows = (
    await prisma.token.findMany({
      where: { sceneId: scene.id },
      orderBy: { createdAt: 'asc' },
    })
  )
    .filter((row) => isGm || operated.has(row.id) || !tokenHiddenFrom(row, user.id))
    .map((row) => (isGm || !row.hidden ? row : { ...row, hidden: false }));
  const sheets = await loadLinkedSheets(prisma, registry, rows);
  const concealment = await concealmentFor(prisma, scene, user, context, liveOverride);
  // Załoga auta poza pościgiem (66c) — gracz zna tylko własne figury z takiego auta.
  const offstage =
    isGm || scene.kind !== 'chase' ? new Set<string>() : await offstageVehicleIds(prisma, scene.id);
  const views: TokenView[] = [];
  for (const stored of rows) {
    const row =
      liveOverride?.tokenId === stored.id
        ? { ...stored, x: liveOverride.x, y: liveOverride.y }
        : stored;
    const linked = row.characterId ? sheets.get(row.characterId) : undefined;
    if (
      row.sceneVehicleId !== null &&
      offstage.has(row.sceneVehicleId) &&
      !controllerIds(row, linked).has(user.id)
    ) {
      continue;
    }
    if (!operated.has(row.id) && concealedFrom(row, scene, concealment, linked, user.id)) continue;
    views.push(toTokenView(row, seesPrivate(row, linked, user), linked, scene));
  }
  return views;
}

export function toSnapScene(scene: Scene): TokenSnapScene {
  return {
    width: scene.width,
    height: scene.height,
    gridMode: scene.gridMode === 'gridless' ? 'gridless' : 'grid',
    grid: { sizePx: scene.gridSizePx, offsetX: scene.gridOffsetX, offsetY: scene.gridOffsetY },
  };
}

export async function requireCampaignToken(
  prisma: PrismaClient,
  campaignId: string,
  tokenId: unknown,
): Promise<{ token: Token; scene: Scene }> {
  if (typeof tokenId !== 'string' || tokenId.length === 0) throw new RealtimeError('BAD_REQUEST');
  const token = await prisma.token.findUnique({ where: { id: tokenId }, include: { scene: true } });
  if (!token || token.scene.campaignId !== campaignId) throw new RealtimeError('TOKEN_NOT_FOUND');
  const { scene, ...row } = token;
  return { token: row as Token, scene };
}

/**
 * The player holds this figure — owns the token or the sheet it carries. The GM
 * holds every one. Shared by the two ways of turning a figure: by hand
 * (`token:facing`) and by aiming (`token:aim`).
 */
export async function requireTokenControl(
  prisma: PrismaClient,
  user: SessionUser,
  token: Token,
): Promise<void> {
  if (user.role === ROLE_GM) return;
  // A hidden token is refused the way an unseen one is: the rejection must
  // not become a way to learn the token is there.
  if (token.hidden) throw new RealtimeError('TOKEN_NOT_FOUND');
  const character = token.characterId
    ? await prisma.character.findUnique({ where: { id: token.characterId } })
    : null;
  const controls = token.ownerId === user.id || character?.ownerId === user.id;
  if (!controls) throw new RealtimeError('FORBIDDEN');
}

/** Czy figura jest pojemnikiem — jedno pytanie dla wszystkich list figur (ryzyko 8). */
export async function containerTokenIds(
  prisma: PrismaClient,
  tokens: readonly Pick<Token, 'id' | 'characterId'>[],
): Promise<Set<string>> {
  const ids = [...new Set(tokens.map((t) => t.characterId).filter((id): id is string => !!id))];
  if (ids.length === 0) return new Set();
  const cards = await prisma.character.findMany({
    where: { id: { in: ids } },
    select: { id: true, data: true },
  });
  const containers = new Set(cards.filter((card) => sheetIsContainer(card)).map((card) => card.id));
  return new Set(
    tokens.filter((t) => t.characterId && containers.has(t.characterId)).map((t) => t.id),
  );
}

/** To samo dla jednej figury. */
export async function isContainerToken(
  prisma: PrismaClient,
  token: Pick<Token, 'id' | 'characterId'>,
): Promise<boolean> {
  return (await containerTokenIds(prisma, [token])).has(token.id);
}

/** Kto prowadzi tę figurę: jej właściciel albo właściciel jej karty; bez obu — sam MG. */
export async function controllerOf(deps: RealtimeDeps, token: Token): Promise<string | null> {
  if (token.ownerId) return token.ownerId;
  if (!token.characterId) return null;
  const character = await deps.ctx.prisma.character.findUnique({
    where: { id: token.characterId },
    select: { ownerId: true },
  });
  return character?.ownerId ?? null;
}
