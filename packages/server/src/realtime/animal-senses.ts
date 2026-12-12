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
  clipWalkToBudget,
  coverMovementSegments,
  cpredSheetWoundState,
  creatureOrderedAction,
  fogFloorPassable,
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
  reachMetresBetweenTokens,
  thinWalk,
  tokenCentre,
  walkGridForScene,
} from '@vtt/shared';
import type { Character, Scene, Token } from '../generated/prisma/client.js';
import { sheetTurnForfeit } from '../sheets.js';
import { statusName } from '../statuses.js';
import { fightAttacks } from './animal-fight.js';
import { performAttackRoll } from './attacks.js';
import { budgetOf, normalizeOffset } from './bot-combat.js';
import { moveBudgetForCombatant, type CombatRow, type CombatantRow } from './combat.js';
import { fetchSceneCovers } from './covers-io.js';
import { fetchFogState } from './fog-io.js';
import { RealtimeError, type RealtimeDeps } from './registry.js';
import { toSceneView } from './scenes.js';
import { fetchSceneTokensFor, performTokenMove, toTokenView } from './tokens.js';
import { isPointObservable, loadVisionContext, tokenSightFor } from './vision.js';
import { fetchSceneWalls } from './walls-io.js';

/**
 * Zmysły i łapy psa w walce (etap 83d): co pies widzi i jak wykonuje decyzję.
 * Kiedy i kto decyduje — `animal-turn.ts`.
 *
 * Pies działa ręką **właściciela**, nie MG: bot z 20b chodzi kontem MG, które
 * `movement.ts` zwalnia z blokad, a pies idzie kontem gracza, więc ściany, mgła,
 * figury, budżet i „Ruch graczy: Stop” pilnują go same. Planer niżej zna te same
 * przeszkody, żeby odmowa była wyjątkiem, a nie drogą.
 */

/** Wszystko, co jeden krok wie o polu walki. */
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
  combatant: CombatantRow;
  round: number;
  budget: ReturnType<typeof budgetOf>;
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
    combat: CombatRow;
    combatant: CombatantRow;
  },
): Promise<DogScene | null> {
  const prisma = deps.ctx.prisma;
  const [scene, token] = await Promise.all([
    prisma.scene.findUnique({ where: { id: at.sceneId } }),
    prisma.token.findUnique({ where: { id: at.tokenId } }),
  ]);
  if (!scene || !token?.characterId) return null;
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
    fightAttacks(prisma, at.campaignId, at.combat),
  ]);
  const sight = tokenSightFor(scene, token, vision);
  const ownerToken =
    creature.ownerCharacterId === null
      ? null
      : (seen.find((row) => row.characterId === creature.ownerCharacterId) ?? null);
  const herd = new Set([token.id, ...(ownerToken ? [ownerToken.id] : [])]);
  const attackers = new Set(
    attacks
      .filter((attack) => attack.targetTokenIds.some((id) => herd.has(id)))
      .map((attack) => attack.attackerTokenId),
  );
  const figures: CreatureBrainFigure[] = [];
  for (const other of seen) {
    if (herd.has(other.id) || other.container) continue;
    if (sheetTurnForfeit(other.statuses) !== null) continue;
    const adjacent =
      metresForRules(reachMetresBetweenTokens(view, other, sceneView)) <= CPRED_MELEE_REACH_M;
    const visible = isPointObservable(
      tokenCentre(other, sceneView),
      sight.polygons,
      sight.lighting,
      vision.overrides,
      sight.figurePolygons,
    );
    if (!adjacent && !visible && creature.order?.targetId !== other.id) continue;
    const pack = isPackFigure(other);
    figures.push({
      id: other.id,
      label: other.name,
      distanceM: metresForRules(metresBetweenTokens(view, other, sceneView)),
      adjacent,
      // Stada pies nie gryzie, nawet gdy ktoś z niego trafił psa albo pana.
      hostile: !pack && attackers.has(other.id),
      pack,
      statuses: other.statuses.map((id) => statusName(deps.ctx.statuses, id)),
    });
  }
  figures.sort((a, b) => a.distanceM - b.distanceM);
  return {
    scene,
    token,
    view,
    card,
    sheet,
    figures,
    seen,
    ownerToken,
    combatant: at.combatant,
    round: at.combat.round,
    budget: budgetOf(at.combatant, at.combat),
  };
}

/** Stado właściciela: figury graczy i „oczy drużyny” — jak przy przechodzeniu. */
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
    canMove: !dog.budget.moveSpent && (dog.budget.metresLeft ?? 1) > 0,
    canAct: !dog.budget.actionSpent,
    lessons: brain.lessons.filter((lesson) => lesson.enabled).map((lesson) => lesson.text),
    forced: creatureOrderedAction(situation),
    pickTarget: order?.kind === 'attack' && order.obeys && order.targetId === undefined,
  };
}

/**
 * Marsz psa: A-gwiazdka po terenie, który zna **gracz** — odsłonięta podłoga,
 * ściany i osłony, figury jako przeszkody — przycięta do metrów tury. Trasa nie
 * kończy się na zajętym polu: cofa się do ostatniego wolnego.
 */
async function walkDog(
  deps: RealtimeDeps,
  owner: SessionUser,
  dog: DogScene,
  goal: TokenView,
  away: boolean,
): Promise<void> {
  const { scene, token } = dog;
  const sceneView = toSceneView(scene);
  const cell = scene.gridSizePx;
  const perPixel = metresPerPixel(sceneView);
  if (cell <= 0 || perPixel <= 0) throw new RealtimeError('SCENE_HAS_NO_SCALE');
  const allowance = await moveBudgetForCombatant(deps, dog.combatant);
  const metresLeft =
    dog.budget.metresLeft ?? (dog.budget.moveSpent ? 0 : (allowance?.metresPerMove ?? 0));
  if (metresLeft <= 0) throw new RealtimeError('NO_MOVE_LEFT');

  const [walls, covers, fog] = await Promise.all([
    fetchSceneWalls(deps.ctx.prisma, scene.id),
    fetchSceneCovers(deps.ctx.prisma, scene.id),
    fetchFogState(deps.ctx.prisma, scene),
  ]);
  const solid = [...movementSegments(walls), ...coverMovementSegments(covers)];
  const start = { x: token.x, y: token.y };
  const extent = token.size * cell;
  const figures = dog.seen.filter(
    (row) => row.id !== token.id && !row.container && !overlapsFigure(start, token.size, cell, row),
  );
  const onFloor =
    scene.visibility === 'fog' ? fogFloorPassable(fog, () => ({ ...start, extent })) : () => true;

  const here = tokenCentre(dog.view, sceneView);
  const there = tokenCentre(goal, sceneView);
  const dx = here.x - there.x;
  const dy = here.y - there.y;
  const length = Math.hypot(dx, dy) || 1;
  const reachPx = metresLeft / perPixel;
  const gap = extent / 2 + (goal.size * cell) / 2;
  const aim: ScenePoint = away
    ? { x: here.x + (dx / length) * reachPx, y: here.y + (dy / length) * reachPx }
    : { x: there.x + (dx / length) * gap, y: there.y + (dy / length) * gap };
  const half = extent / 2;
  const plan = planWalk(
    start,
    { x: aim.x - half, y: aim.y - half },
    {
      grid: walkGridForScene(
        sceneView,
        normalizeOffset(scene.gridOffsetX, cell),
        normalizeOffset(scene.gridOffsetY, cell),
      ),
      isPassable: (centre) =>
        onFloor(centre) && !figures.some((figure) => pointInFigure(centre, figure, cell)),
      canStep: (from, to) =>
        isSegmentClear(from, to, solid) &&
        !figures.some((figure) => laneHitsFigure(from, to, figure, cell)),
      size: token.size,
      radiusCells: Math.max(1, Math.ceil(metresLeft / (cell * perPixel)) + 1),
      smooth: false,
    },
  );
  if (!plan || plan.points.length < 2) throw new RealtimeError('NO_ROUTE');
  const clipped = clipWalkToBudget(plan.points, sceneView, {
    metresLeft,
    costFactor: dog.budget.costFactor,
  });
  const route = [...clipped.points];
  while (
    route.length > 1 &&
    figures.some((figure) => overlapsFigure(route.at(-1)!, token.size, cell, figure))
  ) {
    route.pop();
  }
  const points = thinWalk(route, TOKEN_PATH_MAX_POINTS);
  const last = points.at(-1);
  if (!last || points.length < 2) throw new RealtimeError('NO_ROUTE_BUDGET');
  await performTokenMove(deps, {
    campaignId: scene.campaignId,
    user: owner,
    payload: { tokenId: token.id, x: last.x, y: last.y, final: true, path: points },
  });
}

/** Wykonuje decyzję ręką właściciela. Odmowa zasad leci wyjątkiem do śladu MG. */
export async function actAsDog(
  deps: RealtimeDeps,
  owner: SessionUser,
  dog: DogScene,
  decision: CreatureDecision,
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
      await walkDog(deps, owner, dog, target, decision.action === 'retreat');
      return;
    case 'follow':
    case 'guard': {
      const beside = target ?? dog.ownerToken;
      if (!beside) return;
      const away = metresForRules(metresBetweenTokens(dog.view, beside, toSceneView(dog.scene)));
      if (away > CREATURE_FOLLOW_DISTANCE_M) await walkDog(deps, owner, dog, beside, false);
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
