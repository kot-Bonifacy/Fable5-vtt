import type { RouteProjection, ScenePoint } from '@vtt/shared';
import {
  clampTokenPosition,
  projectOntoRoute,
  routeWaypointsBefore,
  sanitizeTokenPath,
  snapTokenPosition,
  WALK_LANDING_SLACK_CELLS,
} from '@vtt/shared';
import { hiddenNoticeDue, rollHiddenNotice, type HiddenSpot } from '../hidden-notice.js';
import { MOVE_HALTED, MOVE_NOT_PLANNED, validateTokenMove } from '../movement.js';
import { RealtimeError } from '../registry.js';
import { toSnapScene } from '../token-rows.js';
import {
  activeWalk,
  endWalk,
  isCurrentWalk,
  markWalkHalted,
  walkHaltedRecently,
  type ApprovedWalk,
} from '../walks.js';
import type { MoveAsk } from './hand.js';

/** Gdzie klatka stawia figurę i jak do tego doszło (etap 92k). */
export interface MoveStep {
  x: number;
  y: number;
  /** Lądowanie — także klatka marszu zatrzymana przy ukrytej rzeczy (58a). */
  final: boolean;
  /**
   * Łamana, po której figura szła — do rachunku metrów, kierunku i stref.
   * Z ręki klienta tylko u MG i przy lądowaniu bez zatwierdzonej trasy.
   */
  path: ScenePoint[] | null;
  walk: ApprovedWalk | null;
  /** Lądowanie kończy marsz po zatwierdzonej trasie — puli nie płaci (24.10). */
  marched: boolean;
  /** Klatka marszu, która stała się lądowaniem przy ukrytej rzeczy (58a). */
  noticeHalt: boolean;
  /** Zdane ukryte Testy Percepcji — pokażą się po lądowaniu (24.10). */
  spots: HiddenSpot[];
}

/**
 * Figury, za które klatka marszu właśnie rzuca ukrytą Percepcję (24.10) —
 * równoległa klatka nie pyta drugi raz, zanim pierwsza zapisze próby.
 */
const noticeRolling = new Set<string>();

/**
 * Etap 52: klatka pośrednia gracza to krok marszu po trasie zatwierdzonej
 * `token:walk`, a jej pozycja jest **rzutowana na tę trasę** — z niej
 * liczy się widzenie i pamięć odkrytego, więc gracz nie zobaczy niczego
 * poza drogą, którą wolno mu przejść. Bez trasy klatka pośrednia nie
 * istnieje (przeciąganie przez mur odsłaniało pokój za nim). Lądowanie
 * bez trasy zostaje: sprawdza je w całości `validateTokenMove`, a widzenie
 * liczy się dopiero z pozycji, którą przyjęło.
 */
export async function placeStep(ask: MoveAsk): Promise<MoveStep> {
  const { payload, token, scene, user, isGm, judged } = ask;
  const final = payload.final === true;
  const snapScene = toSnapScene(scene);
  const at = final
    ? snapTokenPosition(payload.x, payload.y, token.size, snapScene)
    : clampTokenPosition(payload.x, payload.y, token.size, snapScene);
  const walk = isGm || judged ? null : activeWalk(token.id, user.id, scene.id, token);
  if (!isGm && !final && !walk) throw new RealtimeError(MOVE_NOT_PLANNED);
  // Etap 58a: klient dobiegł do celu, zanim doszło do niego `token:halt` —
  // jego lądowanie bez trasy poniosłoby figurę dalej, na to, przed czym stanęła.
  if (!isGm && !judged && final && !walk && walkHaltedRecently(token.id, user.id)) {
    throw new RealtimeError(MOVE_HALTED);
  }
  const step: MoveStep = {
    x: at.x,
    y: at.y,
    final,
    path: sanitizeTokenPath(payload.path),
    walk,
    marched: false,
    noticeHalt: false,
    spots: [],
  };
  if (!walk) return step;
  const hit = projectOntoRoute(walk.route, at);
  return final ? marchLanding(ask, step, walk, hit) : marchFrame(ask, step, walk, hit);
}

/**
 * Przerwany marsz ląduje na polu, w które figura wchodziła — najwyżej
 * kratkę od trasy. Dalej to już nie ten marsz: trasa przepada, a
 * lądowanie ocenia się samo, jak każde bez trasy.
 * Płaci się do najdalszego punktu, do którego doszły klatki — marsz
 * pokazany stołowi do końca i „cofnięty” na start nie jest darmowy.
 */
function marchLanding(
  ask: MoveAsk,
  step: MoveStep,
  walk: ApprovedWalk,
  hit: RouteProjection,
): MoveStep {
  if (hit.offset > WALK_LANDING_SLACK_CELLS * ask.scene.gridSizePx + 1) {
    endWalk(ask.token.id);
    return step;
  }
  const path = routeWaypointsBefore(walk.route, Math.max(walk.reached, hit.distance));
  return { ...step, marched: true, path };
}

/**
 * Etap 58a (ukryty rzut od 24.10): pierwsze pole marszu w zasięgu
 * ukrytej rzeczy, której ta postać jeszcze nie sprawdzała — serwer
 * rzuca tu Percepcję w ukryciu. Porażka nie zatrzymuje, sukces
 * zamienia klatkę w lądowanie, więc figura płaci za przebyty kawałek
 * jak każda (Tura w walce; poza nią nic, 24.10) i nie wchodzi w to, co
 * zauważyła. Na polu, na którym nie wolno stanąć, nikt nie rzuca —
 * następna klatka spróbuje jeszcze raz.
 */
async function marchFrame(
  ask: MoveAsk,
  step: MoveStep,
  walk: ApprovedWalk,
  hit: RouteProjection,
): Promise<MoveStep> {
  const { deps, campaignId, user, token, scene } = ask;
  walk.reached = Math.max(walk.reached, hit.distance);
  const snapScene = toSnapScene(scene);
  const at = clampTokenPosition(hit.point.x, hit.point.y, token.size, snapScene);
  const frame: MoveStep = { ...step, x: at.x, y: at.y };
  const stand = snapTokenPosition(at.x, at.y, token.size, snapScene);
  // Przejęty dron (70c) nie rzuca Percepcji w drodze — to nie postać.
  if (
    ask.operated ||
    noticeRolling.has(token.id) ||
    !(await hiddenNoticeDue(deps, campaignId, scene, token, stand))
  ) {
    return frame;
  }
  noticeRolling.add(token.id);
  try {
    const passed = routeWaypointsBefore(walk.route, hit.distance);
    if (!(await mayStandAt(ask, walk, stand, passed))) return frame;
    const spots = await rollHiddenNotice(deps, { campaignId, user, scene, token, stand });
    // Równoległa klatka mogła już zatrzymać ten marsz — wygrywa pierwsza.
    if (spots.length === 0 || !isCurrentWalk(token.id, walk)) return { ...frame, spots };
    endWalk(token.id);
    markWalkHalted(token.id, user.id);
    return {
      ...frame,
      x: stand.x,
      y: stand.y,
      final: true,
      path: passed,
      marched: true,
      noticeHalt: true,
      spots,
    };
  } finally {
    noticeRolling.delete(token.id);
  }
}

/** Czy figura mogłaby skończyć marsz na tym polu — na sucho, bez płacenia. */
async function mayStandAt(
  ask: MoveAsk,
  walk: ApprovedWalk,
  stand: ScenePoint,
  passed: ScenePoint[],
): Promise<boolean> {
  const { deps, campaignId, user, token, scene } = ask;
  return validateTokenMove(
    deps,
    campaignId,
    user,
    {
      scene,
      token,
      from: { x: token.x, y: token.y },
      to: stand,
      path: passed,
      marched: true,
      ...(walk.extra === true ? { extra: true } : {}),
    },
    { dryRun: true },
  ).then(
    () => true,
    () => false,
  );
}
