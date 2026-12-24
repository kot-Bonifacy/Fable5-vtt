import type {
  BotProfileData,
  CpredCharacterData,
  CreatureBrainFigure,
  CreatureBrainState,
  CreatureDecision,
  CreatureSituation,
  ScenePoint,
  SessionUser,
  TokenView,
} from '@vtt/shared';
import {
  CPRED_FANGS_ROW_ID,
  CPRED_MELEE_REACH_M,
  CPRED_WOUND_LABELS,
  CREATURE_FOLLOW_DISTANCE_M,
  CREATURE_TARGET_OWNER,
  TOKEN_PATH_MAX_POINTS,
  WALK_RADIUS_CELLS,
  clipWalkToBudget,
  coverMovementSegments,
  distanceToWall,
  cpredSheetWoundState,
  creatureCompelledAction,
  creatureMemoryKey,
  creatureRecollection,
  fogFloorPassable,
  isPointInRect,
  isSegmentClear,
  laneHitsFigure,
  metresBetweenTokens,
  metresForRules,
  metresPerPixel,
  movementSegments,
  overlapsFigure,
  parseCharacterData,
  planWalk,
  pointInFigure,
  reachableCells,
  readTokenSightings,
  reachMetresBetweenTokens,
  thinWalk,
  tokenCentre,
  tokenDisposition,
  walkGridForScene,
} from '@vtt/shared';
import type { Character, Scene, Token } from '../generated/prisma/client.js';
import { sheetActionBlock, sheetTurnForfeit } from '../sheets.js';
import { statusName } from '../statuses.js';
import { animalBrainOf } from './animal-brain.js';
import { fightAttacks, fightWounders } from './animal-fight.js';
import { heardBy } from './animal-heard.js';
import { walkDogRoute } from './animal-walk.js';
import { performAttackRoll } from './attacks.js';
import type { CombatantRow, CombatRow } from './combat-rows.js';
import { budgetOf, normalizeOffset } from './turn-numbers.js';
import { fetchSceneCovers } from './covers-io.js';
import { fetchFogState } from './fog-io.js';
import { RealtimeError, type RealtimeDeps } from './registry.js';
import { toSceneView } from './scene-rows.js';
import { fetchSceneTokensFor, toTokenView } from './token-rows.js';
import { moveBudgetForCombatant } from './turn-spend.js';
import {
  coverBetween,
  hasLineOfFire,
  isPointObservable,
  loadVisionContext,
  tokenSightFor,
  type SceneVisionContext,
} from './vision.js';
import { fetchSceneWalls } from './walls-io.js';
import { fetchSceneZones } from './zones-io.js';

/**
 * Zmysły i łapy psa (etap 83d, poza walką 83e): co pies widzi, którędy idzie
 * i jak wykonuje decyzję. Kiedy i kto decyduje — `animal-turn.ts` w walce,
 * `animal-roam.ts` poza nią.
 *
 * Pies działa ręką **właściciela**, nie MG: bot z 20b chodzi kontem MG, które
 * `movement.ts` zwalnia z blokad, a pies idzie kontem gracza, więc ściany, mgła,
 * figury, budżet i „Ruch graczy: Stop” pilnują go same. Planer niżej zna te same
 * przeszkody, żeby odmowa była wyjątkiem, a nie drogą.
 */

/** Wszystko, co jeden krok wie o polu walki — albo, bez walki, o okolicy. */
export interface DogScene {
  scene: Scene;
  token: Token;
  view: TokenView;
  card: Character;
  sheet: CpredCharacterData;
  figures: CreatureBrainFigure[];
  /** Figury, które widzi właściciel — także te poza wzrokiem psa. */
  seen: TokenView[];
  ownerToken: TokenView | null;
  /** Czy psu stojącemu w tym miejscu (lewy górny róg) kły sięgną figury. */
  reaches: (from: ScenePoint, target: Pick<TokenView, 'x' | 'y' | 'size'>) => boolean;
  /** Czy pies widzi ten punkt sceny ze swojego miejsca (inicjatywa w spokoju, 88c). */
  sees: (point: ScenePoint) => boolean;
  /** Ściany i osłony sceny — wszystkie, także te, których gracz nie widzi. */
  vision: Pick<SceneVisionContext, 'walls' | 'covers'>;
  /** Miejsce w kolejce i budżet tury; `null` — poza walką (83e). */
  combatant: CombatantRow | null;
  round: number;
  budget: ReturnType<typeof budgetOf> | null;
}

/**
 * Pole walki oczami psa. Lista figur zaczyna się od tego, co widzi **właściciel**
 * (atak w figurę niewidoczną dla gracza i tak odpada), a potem zostają te, które
 * widzi sam pies, sąsiedzi i cel rozkazu. Leżących i pojemników pies nie bierze
 * pod uwagę.
 */
export async function lookAround(
  deps: RealtimeDeps,
  owner: SessionUser,
  at: {
    campaignId: string;
    sceneId: string;
    tokenId: string;
    fight: { combat: CombatRow; combatant: CombatantRow } | null;
    /** Pozycja psa z klatki marszu, której baza jeszcze nie zna. */
    live?: ScenePoint;
  },
): Promise<DogScene | null> {
  const prisma = deps.ctx.prisma;
  const [scene, stored] = await Promise.all([
    prisma.scene.findUnique({ where: { id: at.sceneId } }),
    prisma.token.findUnique({ where: { id: at.tokenId } }),
  ]);
  if (!scene || !stored?.characterId) return null;
  const token = at.live ? { ...stored, x: at.live.x, y: at.live.y } : stored;
  if (!token.characterId) return null;
  const card = await prisma.character.findUnique({ where: { id: token.characterId } });
  if (!card) return null;
  const sheet = parseCharacterData(card.data, deps.ctx.cpred);
  const creature = sheet.creature;
  if (!creature) return null;

  const sceneView = toSceneView(scene);
  const view = toTokenView(token, true);
  const [vision, seen, attacks] = await Promise.all([
    loadVisionContext(prisma, scene),
    fetchSceneTokensFor(prisma, deps.ctx.cpred, scene, owner),
    at.fight ? fightAttacks(prisma, at.campaignId, at.fight.combat) : [],
  ]);
  const sight = tokenSightFor(scene, token, vision);
  const ownerToken =
    creature.ownerCharacterId === null
      ? null
      : (seen.find((row) => row.characterId === creature.ownerCharacterId) ?? null);
  const herd = new Set([token.id, ...(ownerToken ? [ownerToken.id] : [])]);
  // Kto zranił pana (88a) — tylko w walce; poza nią atak i tak zakłada starcie.
  const wounders =
    at.fight && ownerToken
      ? await fightWounders(prisma, at.campaignId, at.fight.combat, ownerToken.id)
      : new Set<string>();
  const attackers = new Set(
    attacks
      .filter((attack) => attack.targetTokenIds.some((id) => herd.has(id)))
      .map((attack) => attack.attackerTokenId),
  );
  // Te same pytania, które zada `attack:roll`: zasięg, siatka, ściana, osłona.
  // Sam dystans nie wystarcza — „tuż obok” przez mur kończyło się odmową co turę.
  const bodyWalls = movementSegments(vision.walls);
  const reaches: DogScene['reaches'] = (from, target) => {
    const stand = { ...from, size: token.size };
    if (metresForRules(reachMetresBetweenTokens(stand, target, sceneView)) > CPRED_MELEE_REACH_M) {
      return false;
    }
    const mouth = tokenCentre(stand, sceneView);
    const body = tokenCentre(target, sceneView);
    return (
      isSegmentClear(mouth, body, bodyWalls) &&
      hasLineOfFire(vision, mouth, body) &&
      coverBetween(vision, mouth, body) === null
    );
  };
  const figures: CreatureBrainFigure[] = [];
  for (const other of seen) {
    if (herd.has(other.id) || other.container) continue;
    if (sheetTurnForfeit(other.statuses) !== null) continue;
    const near =
      metresForRules(reachMetresBetweenTokens(view, other, sceneView)) <= CPRED_MELEE_REACH_M;
    const visible = isPointObservable(
      tokenCentre(other, sceneView),
      sight.polygons,
      sight.lighting,
      vision.overrides,
      sight.figurePolygons,
    );
    if (!near && !visible && creature.order?.targetId !== other.id) continue;
    const pack = isPackFigure(other);
    figures.push({
      id: other.id,
      label: other.name,
      distanceM: metresForRules(metresBetweenTokens(view, other, sceneView)),
      adjacent: near && reaches(view, other),
      // Stada pies nie gryzie, nawet gdy ktoś z niego trafił psa albo pana.
      hostile: !pack && attackers.has(other.id),
      foe:
        !pack &&
        tokenDisposition({ disposition: other.disposition, playerControlled: false }) === 'hostile',
      woundedOwner: !pack && wounders.has(other.id),
      pack,
      statuses: other.statuses.map((id) => statusName(deps.ctx.statuses, id)),
    });
  }
  figures.sort((a, b) => a.distanceM - b.distanceM);
  await recallFigures(deps, card, figures);
  const sees: DogScene['sees'] = (point) =>
    isPointObservable(
      point,
      sight.polygons,
      sight.lighting,
      vision.overrides,
      sight.figurePolygons,
    );
  return {
    scene,
    token,
    view,
    card,
    sheet,
    figures,
    seen,
    ownerToken,
    reaches,
    sees,
    vision,
    combatant: at.fight?.combatant ?? null,
    round: at.fight?.combat.round ?? 0,
    budget: at.fight ? budgetOf(at.fight.combatant, at.fight.combat) : null,
  };
}

/** Stado właściciela: figury graczy i „oczy drużyny” — jak przy przechodzeniu. */
/**
 * Co pies pamięta o figurach z listy (etap 88b). Klucz osoby to karta, a tej
 * widok gracza nie niesie — stąd osobne pytanie o figury, tylko gdy pies
 * w ogóle kogoś pamięta.
 */
async function recallFigures(
  deps: RealtimeDeps,
  card: Character,
  figures: CreatureBrainFigure[],
): Promise<void> {
  const memory = (await animalBrainOf(deps, card))?.data.animal?.memory ?? [];
  if (memory.length === 0 || figures.length === 0) return;
  const rows = await deps.ctx.prisma.token.findMany({
    where: { id: { in: figures.map((figure) => figure.id) } },
    select: { id: true, characterId: true },
  });
  for (const row of rows) {
    const recollection = creatureRecollection(memory, creatureMemoryKey(row));
    const figure = figures.find((entry) => entry.id === row.id);
    if (figure && recollection) figure.memory = recollection;
  }
}

export function isPackFigure(view: Pick<TokenView, 'ownerId' | 'partyVision'>): boolean {
  return view.ownerId !== null || view.partyVision === true;
}

export function situationOf(dog: DogScene): CreatureSituation {
  const creature = dog.sheet.creature!;
  return {
    temperament: creature.temperament,
    order: creature.order,
    quiet: creature.quiet,
    owner: dog.ownerToken
      ? {
          distanceM: metresForRules(
            metresBetweenTokens(dog.view, dog.ownerToken, toSceneView(dog.scene)),
          ),
        }
      : null,
    figures: dog.figures,
    // Odruch cofa się przed tym, kogo pies się boi, tylko z metrami (88b).
    ...(dog.budget ? { canMove: !dog.budget.moveSpent && (dog.budget.metresLeft ?? 1) > 0 } : {}),
  };
}

export function brainStateOf(
  deps: RealtimeDeps,
  dog: DogScene,
  brain: BotProfileData,
  step: number,
): CreatureBrainState {
  const creature = dog.sheet.creature!;
  const situation = situationOf(dog);
  const order = creature.order;
  return {
    name: dog.card.name,
    species: creature.species,
    temperament: creature.temperament,
    order,
    quiet: creature.quiet,
    condition: CPRED_WOUND_LABELS[cpredSheetWoundState(dog.sheet)] || null,
    statuses: dog.view.statuses.map((id) => statusName(deps.ctx.statuses, id)),
    owner:
      dog.ownerToken && situation.owner
        ? {
            name: dog.ownerToken.name,
            distanceM: situation.owner.distanceM,
            adjacent: situation.owner.distanceM <= CREATURE_FOLLOW_DISTANCE_M,
          }
        : null,
    figures: dog.figures,
    round: dog.round,
    step,
    canMove: dog.budget !== null && !dog.budget.moveSpent && (dog.budget.metresLeft ?? 1) > 0,
    canAct: dog.budget !== null && !dog.budget.actionSpent,
    lessons: brain.lessons.filter((lesson) => lesson.enabled).map((lesson) => lesson.text),
    forced: creatureCompelledAction(situation),
    heard: heardBy(dog.token.id),
    pickTarget: order?.kind === 'attack' && order.obeys && order.targetId === undefined,
  };
}

/** Figura zagradza drogę — ta sama lista co `refuseWalkThroughFigures`. */
function standsInTheWay(view: TokenView): boolean {
  return !isPackFigure(view) && sheetActionBlock(view.statuses) === null;
}

/** Punkt (środek), przy którym pies staje obok figury — od swojej strony. */
export function besideFigure(
  dog: Pick<DogScene, 'scene' | 'view'>,
  goal: Pick<TokenView, 'x' | 'y' | 'size'>,
): ScenePoint {
  const sceneView = toSceneView(dog.scene);
  const here = tokenCentre(dog.view, sceneView);
  const there = tokenCentre(goal, sceneView);
  const dx = here.x - there.x;
  const dy = here.y - there.y;
  const length = Math.hypot(dx, dy) || 1;
  const gap = ((dog.view.size + goal.size) * dog.scene.gridSizePx) / 2;
  return { x: there.x + (dx / length) * gap, y: there.y + (dy / length) * gap };
}

/**
 * Droga psa: A-gwiazdka po terenie, który zna **gracz** — odsłonięta podłoga,
 * ściany i osłony, obce figury jako przeszkody, zauważone strefy bronione
 * omijane (83e). Stado przepuszcza, ale na nikim pies nie staje. Zwraca łamaną
 * od pola, na którym stoi (lewe górne rogi, pole po polu), albo `null`.
 *
 * Z `prey` droga kończy się tam, skąd kły sięgają figury. Planer sam oddaje pole
 * najbliższe w linii prostej, a to bywa po złej stronie kanapy albo siatki (MG
 * 12.12.2026) — wtedy szuka się najtańszego dostępnego pola z zasięgiem. Gdy
 * żadnego nie ma, pies podbiega najbliżej, jak się da.
 */
export async function planDogRoute(
  deps: RealtimeDeps,
  owner: SessionUser,
  dog: DogScene,
  /** Dokąd — środek figury psa u celu. */
  aim: ScenePoint,
  options: {
    metresLeft?: number;
    costFactor?: number;
    /** Dodatkowe zajęte pola: skąd właściciel właśnie wyszedł (baza jeszcze nie wie). */
    occupied?: readonly Pick<TokenView, 'x' | 'y' | 'size'>[];
    /** Figura do ugryzienia: droga ma skończyć się w zasięgu kłów. */
    prey?: Pick<TokenView, 'x' | 'y' | 'size'>;
  } = {},
): Promise<ScenePoint[] | null> {
  const { scene, token } = dog;
  const sceneView = toSceneView(scene);
  const cell = scene.gridSizePx;
  const perPixel = metresPerPixel(sceneView);
  if (cell <= 0 || perPixel <= 0) throw new RealtimeError('SCENE_HAS_NO_SCALE');
  const [walls, covers, fog, zones] = await Promise.all([
    fetchSceneWalls(deps.ctx.prisma, scene.id),
    fetchSceneCovers(deps.ctx.prisma, scene.id),
    fetchFogState(deps.ctx.prisma, scene),
    fetchSceneZones(deps.ctx.prisma, scene.id),
  ]);
  const solid = [...movementSegments(walls), ...coverMovementSegments(covers)];
  const start = { x: token.x, y: token.y };
  const half = (token.size * cell) / 2;
  const others = dog.seen.filter(
    (row) => row.id !== token.id && !row.container && !overlapsFigure(start, token.size, cell, row),
  );
  const blocking = others.filter(standsInTheWay);
  const taken = [...others, ...(options.occupied ?? [])];
  // Przy celu zajęte pole liczy się jak ściana — planer sam znajdzie wolne obok.
  const nearGoal = (centre: ScenePoint) =>
    Math.hypot(centre.x - aim.x, centre.y - aim.y) <= cell * 1.5;
  const avoided = zones.filter(
    (zone) =>
      zone.armed &&
      (!zone.hidden || readTokenSightings(zone.sightings).users.includes(owner.id)) &&
      !isPointInRect(zone, { x: start.x + half, y: start.y + half }),
  );
  const onFloor =
    scene.visibility === 'fog'
      ? fogFloorPassable(fog, () => ({ ...start, extent: half * 2 }))
      : () => true;
  const floor = (centre: ScenePoint) =>
    onFloor(centre) && !avoided.some((zone) => isPointInRect(zone, centre));
  const terrain = {
    grid: walkGridForScene(
      sceneView,
      normalizeOffset(scene.gridOffsetX, cell),
      normalizeOffset(scene.gridOffsetY, cell),
    ),
    canStep: (from: ScenePoint, to: ScenePoint) =>
      isSegmentClear(from, to, solid) &&
      !blocking.some((figure) => laneHitsFigure(from, to, figure, cell)),
    size: token.size,
    // Do ofiary planuje się całą drogę, choćby na kilka tur: w promieniu jednej
    // tury pies wchodziłby w ślepy zaułek i tam zostawał.
    ...(options.metresLeft === undefined || options.prey
      ? {}
      : { radiusCells: Math.max(1, Math.ceil(options.metresLeft / (cell * perPixel)) + 1) }),
  };
  let plan = planWalk(
    start,
    { x: aim.x - half, y: aim.y - half },
    {
      ...terrain,
      isPassable: (centre) =>
        floor(centre) &&
        !(nearGoal(centre) ? taken : blocking).some((row) => pointInFigure(centre, row, cell)),
      smooth: false,
    },
  );
  const { prey } = options;
  if (prey && !(plan && dog.reaches(plan.points.at(-1)!, prey))) {
    const open = {
      ...terrain,
      isPassable: (centre: ScenePoint) =>
        floor(centre) && !blocking.some((row) => pointInFigure(centre, row, cell)),
    };
    // Pole, na którym pies wtopiłby się w ścianę, kosztuje dwa kroki więcej:
    // za oparciem kanapy stanie dopiero wtedy, gdy obok nie ma nic lepszego.
    const price = (at: { x: number; y: number; cost: number }) =>
      at.cost +
      (solid.some((line) => distanceToWall({ x: at.x + half, y: at.y + half }, line) < half * 0.8)
        ? 2
        : 0);
    const spot = reachableCells(start, { ...open, budgetCells: WALK_RADIUS_CELLS * 2 })
      .filter(
        (at) =>
          dog.reaches(at, prey) && !taken.some((row) => overlapsFigure(at, token.size, cell, row)),
      )
      .sort((a, b) => price(a) - price(b))[0];
    if (spot) plan = planWalk(start, spot, { ...open, smooth: false });
  }
  if (!plan || plan.points.length < 2) return null;
  const route =
    options.metresLeft === undefined
      ? [...plan.points]
      : [
          ...clipWalkToBudget(plan.points, sceneView, {
            metresLeft: options.metresLeft,
            costFactor: options.costFactor ?? 1,
          }).points,
        ];
  while (
    route.length > 1 &&
    taken.some((figure) => overlapsFigure(route.at(-1)!, token.size, cell, figure))
  ) {
    route.pop();
  }
  return thinWalk(route, TOKEN_PATH_MAX_POINTS);
}

/** Marsz psa w jego turze — przycięty do metrów, które mu zostały. */
async function walkDog(
  deps: RealtimeDeps,
  owner: SessionUser,
  dog: DogScene,
  goal: TokenView,
  /** `prey` — w zasięg kłów, `beside` — do nogi, `away` — byle dalej. */
  how: 'prey' | 'beside' | 'away',
  signal?: AbortSignal,
): Promise<void> {
  const { scene, budget, combatant } = dog;
  if (!budget || !combatant) throw new RealtimeError('NO_MOVE_LEFT');
  const sceneView = toSceneView(scene);
  const perPixel = metresPerPixel(sceneView);
  if (scene.gridSizePx <= 0 || perPixel <= 0) throw new RealtimeError('SCENE_HAS_NO_SCALE');
  const allowance = await moveBudgetForCombatant(deps, combatant);
  const metresLeft = budget.metresLeft ?? (budget.moveSpent ? 0 : (allowance?.metresPerMove ?? 0));
  if (metresLeft <= 0) throw new RealtimeError('NO_MOVE_LEFT');

  let aim = besideFigure(dog, goal);
  if (how === 'away') {
    const here = tokenCentre(dog.view, sceneView);
    const there = tokenCentre(goal, sceneView);
    const length = Math.hypot(here.x - there.x, here.y - there.y) || 1;
    const reachPx = metresLeft / perPixel;
    aim = {
      x: here.x + ((here.x - there.x) / length) * reachPx,
      y: here.y + ((here.y - there.y) / length) * reachPx,
    };
  }
  const points = await planDogRoute(deps, owner, dog, aim, {
    metresLeft,
    costFactor: budget.costFactor,
    ...(how === 'prey' ? { prey: goal } : {}),
  });
  if (!points) throw new RealtimeError('NO_ROUTE');
  if (points.length < 2) throw new RealtimeError('NO_ROUTE_BUDGET');
  await walkDogRoute(deps, owner, dog, points, { interrupted: () => signal?.aborted === true });
}

/**
 * Wykonuje decyzję ręką właściciela. Odmowa zasad leci wyjątkiem do śladu MG,
 * a `signal` („Wstrzymaj”) zatrzymuje psa w drodze na najbliższym wolnym polu.
 */
export async function actAsDog(
  deps: RealtimeDeps,
  owner: SessionUser,
  dog: DogScene,
  decision: CreatureDecision,
  signal?: AbortSignal,
): Promise<void> {
  const target =
    decision.target === CREATURE_TARGET_OWNER
      ? dog.ownerToken
      : (dog.seen.find((row) => row.id === decision.target) ?? null);
  switch (decision.action) {
    case 'bite': {
      if (!target || isPackFigure(target)) throw new RealtimeError('TARGET_NOT_FOUND');
      const result = await performAttackRoll(deps, {
        campaignId: dog.scene.campaignId,
        user: owner,
        // Kły samodzielnego psa rzuca serwer od ataku po obrażenia (projekt 83).
        autoDamage: true,
        payload: {
          characterId: dog.card.id,
          attackerTokenId: dog.token.id,
          targetTokenId: target.id,
          request: { weaponRowId: CPRED_FANGS_ROW_ID, mode: 'single' },
        },
      });
      if ('blocked' in result && result.blocked) throw new RealtimeError('MELEE_BLOCKED');
      return;
    }
    case 'approach':
    case 'retreat':
      if (!target) throw new RealtimeError('TARGET_NOT_FOUND');
      await walkDog(
        deps,
        owner,
        dog,
        target,
        decision.action === 'retreat' ? 'away' : 'prey',
        signal,
      );
      return;
    case 'follow':
    case 'guard': {
      const beside = target ?? dog.ownerToken;
      if (!beside) return;
      const away = metresForRules(metresBetweenTokens(dog.view, beside, toSceneView(dog.scene)));
      if (away > CREATURE_FOLLOW_DISTANCE_M)
        await walkDog(deps, owner, dog, beside, 'beside', signal);
      return;
    }
    default:
      return;
  }
}

/** Dlaczego pies nie zrobił tego, co chciał — zdanie do śladu MG. */
const REFUSALS: Record<string, string> = {
  MOVE_LOCKED: 'Ruch graczy jest zatrzymany.',
  MOVE_REFUSED: 'Stan psa albo zasady nie pozwalają mu się ruszyć.',
  MOVE_INTO_FOG: 'Tam jeszcze nic nie widać.',
  NO_ROUTE: 'Droga jest zablokowana.',
  NO_ROUTE_BUDGET: 'Za mało metrów ruchu.',
  NO_MOVE_LEFT: 'Pies nie ma już metrów ruchu.',
  IN_VEHICLE: 'Pies siedzi w aucie.',
  MELEE_BLOCKED: 'Między psem a celem stoi przeszkoda.',
  TARGET_NOT_FOUND: 'Celu już tam nie ma.',
  STATUS_BLOCKED: 'Stan psa nie pozwala na tę akcję.',
  SCENE_HAS_NO_SCALE: 'Na tej scenie nie da się zmierzyć odległości.',
};

export function dogRefusalText(code: string): string {
  return REFUSALS[code] ?? `Serwer odrzucił tę akcję (${code}).`;
}
