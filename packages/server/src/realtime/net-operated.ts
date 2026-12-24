import { netDeviceFigureProfile, netDeviceUse, ROLE_GM, type SessionUser } from '@vtt/shared';
import { findCombatantForToken, loadCombat } from './combat-rows.js';
import { operatorOf, type NetDeviceGrant } from './net-control.js';
import { deviceWeaponRowId, netDeviceCombatValue, netDeviceMoveMetres } from './net-figures.js';
import { roundOfScene } from './net-run.js';
import { spendNetAction } from './netcombat.js';
import type { FullRunState } from './netice.js';
import {
  controlsRun,
  emitRuns,
  loadRunRow,
  netActionsForRun,
  readFullRun,
  saveRunState,
} from './netrun-io.js';
import { RealtimeError, type RealtimeDeps } from './registry.js';
import { requireCampaignToken } from './token-rows.js';
import { spendTurnForCombatant } from './turn-spend.js';

/**
 * Netrunner prowadzi przejęte urządzenie (etap 92p): czy wolno mu teraz ruszyć nim
 * albo strzelić i ile to kosztuje. Zdarzenia urządzeń i strzał Demona stoją wyżej,
 * w `netdevices.ts`.
 */

/**
 * Strzał przejętej figury, zanim padnie rzut — wszystko, co ścieżka ataku
 * musi wiedzieć, żeby potraktować go jak strzał z mapy.
 */
export interface OperatedShot {
  grant: NetDeviceGrant;
  /**
   * Czym rzuca urządzenie (decyzja MG nr 7 z 11.11, wbrew s. 213): własną
   * Wartością bojową, nie Umiejętnością netrunnera. `combatValue` z wpisu
   * systemu obronnego, gdy go ma; inaczej rozstrzyga karta figury, a jej
   * brak liczb kończy się odmową (`requireValue`).
   */
  hands: { combatValue?: number; requireValue: true; operatorUserId: string };
  /** Lufa — netrunner jej nie wybiera (`deviceWeaponRowId`). */
  weaponRowId: string;
  /**
   * Księguje czynność: pierwsza w rundzie aktywuje urządzenie (Akcja Sieciowa
   * netrunnera, znacznik węzła), kolejna idzie z budżetu aktywacji. Wołana
   * tam, gdzie strzelec przy mapie płaci Akcją — po wszystkich odmowach
   * i po pytaniu o osłonę.
   */
  bill: () => Promise<void>;
}

/**
 * Czy ten strzał oddaje figura przejęta w Sieci — a jeśli tak, na jakich
 * warunkach. Null dla każdej innej figury (zwykła ścieżka statysty).
 *
 * Odmowy, które nie potrzebują geometrii, padają tutaj: urządzenie, które nie
 * strzela, węzeł zużyty w tej Turze, czynność już wykonana. Nic nie jest
 * jeszcze zapłacone.
 */
export async function operatedShotFor(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  attackerTokenId: unknown,
): Promise<OperatedShot | null> {
  if (user.role === ROLE_GM) return null;
  const grant = await operatorOf(deps.ctx.prisma, campaignId, attackerTokenId, user);
  if (!grant) return null;
  if (!netDeviceFigureProfile(grant.deviceKind).verbs.includes('fire')) {
    throw new RealtimeError('NET_DEVICE_WRONG_OPERATION');
  }
  const probe = await operatedUse(deps, campaignId, grant, user);
  if (!probe.use.ok) throw new RealtimeError(probe.use.error);
  const combatValue = await netDeviceCombatValue(deps, campaignId, grant);
  return {
    grant,
    hands: {
      ...(combatValue !== undefined ? { combatValue } : {}),
      requireValue: true,
      operatorUserId: user.id,
    },
    weaponRowId: await deviceWeaponRowId(deps, campaignId, grant.tokenId),
    bill: () => billOperatedUse(deps, campaignId, grant, user, 'strzał'),
  };
}

/**
 * Marsz przejętej figury (etap 70c) — to, czym ścieżka ruchu zastępuje budżet
 * Tury figury: metry z aktywacji urządzenia (`netDeviceUse` z `use: 'move'`),
 * a pierwsza czynność w rundzie płaci Akcją Sieciową netrunnera. Przekazywane
 * do `validateTokenMove` jako `intent.operated`.
 */
export interface OperatedMove {
  grant: NetDeviceGrant;
  /** Na sucho (`token:walk`): czy trasa się zmieści i czy jest czym zapłacić. */
  check: (metres: number) => Promise<void>;
  /** Lądowanie: księguje metry (i Akcję Sieciową przy aktywacji). */
  bill: (metres: number) => Promise<void>;
}

/**
 * Czy ten ruch to marsz figury przejętej w Sieci — a jeśli tak, na jakich
 * warunkach. Null dla każdej figury, której to konto przez węzeł nie prowadzi
 * (i zawsze u MG). Przejęta figura, która nie jeździ, odmawia od razu:
 * operator ją widzi, więc „nie wolno” byłoby nieprawdą.
 */
export async function operatedMoveFor(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  tokenId: string,
): Promise<OperatedMove | null> {
  if (user.role === ROLE_GM) return null;
  const grant = await operatorOf(deps.ctx.prisma, campaignId, tokenId, user);
  if (!grant) return null;
  if (!netDeviceFigureProfile(grant.deviceKind).moves) {
    throw new RealtimeError('NET_DEVICE_STATIONARY');
  }
  if ((await netDeviceMoveMetres(deps, campaignId, grant)) <= 0) {
    throw new RealtimeError('NET_DEVICE_NO_MOVE');
  }
  return {
    grant,
    check: (metres) => checkOperatedUse(deps, campaignId, grant, user, metres),
    bill: (metres) => billOperatedUse(deps, campaignId, grant, user, 'ruch', metres),
  };
}

/**
 * Stan runu trzymającego figurę i to, co księga powie o następnej czynności
 * (`spendM` — o ruchu tylu metrów). Urządzenie, które jeździ, dostaje przy
 * aktywacji swój RUCH niezależnie od tego, czym zaczęło: dron, który najpierw
 * strzelił, dalej może podjechać (70c).
 */
async function operatedUse(
  deps: RealtimeDeps,
  campaignId: string,
  grant: NetDeviceGrant,
  user: SessionUser,
  spendM?: number,
) {
  const row = await loadRunRow(deps.ctx.prisma, campaignId, grant.runId);
  const state = row ? readFullRun(row.data) : null;
  if (!row || !state || !controlsRun(row, user)) throw new RealtimeError('FORBIDDEN');
  const { scene, token } = await requireCampaignToken(deps.ctx.prisma, campaignId, row.tokenId);
  const round = await roundOfScene(deps, scene.id);
  const moveM = netDeviceFigureProfile(grant.deviceKind).moves
    ? await netDeviceMoveMetres(deps, campaignId, grant)
    : 0;
  const use = netDeviceUse(state, {
    floorId: grant.floorId,
    deviceId: grant.deviceId,
    round,
    ...(spendM === undefined ? { use: 'action' as const } : { use: 'move' as const, spendM }),
    moveM,
  });
  return { row, state, scene, token, round, use };
}

/** Czy netrunner jest teraz w swojej Turze — budżet aktywacji gaśnie z jej końcem. */
async function requireRunnerTurn(deps: RealtimeDeps, sceneId: string, runnerTokenId: string) {
  const combat = await loadCombat(deps.ctx.prisma, sceneId);
  const active = combat?.combatants.find((entry) => entry.id === combat.activeCombatantId);
  if (active?.tokenId !== runnerTokenId) throw new RealtimeError('NOT_YOUR_TURN');
}

/**
 * Marsz na sucho (`token:walk`, 70c): ta sama księga co przy lądowaniu, a przy
 * aktywacji — czy netrunner ma czym zapłacić (`requireTurnSpend` na sucho),
 * żeby dron nie przejechał pół mapy i nie wrócił skokiem z odmową.
 */
async function checkOperatedUse(
  deps: RealtimeDeps,
  campaignId: string,
  grant: NetDeviceGrant,
  user: SessionUser,
  metres: number,
): Promise<void> {
  const { row, state, scene, token, round, use } = await operatedUse(
    deps,
    campaignId,
    grant,
    user,
    metres,
  );
  if (!use.ok) throw new RealtimeError(use.error);
  if (round === null) return;
  if (!use.charge) {
    await requireRunnerTurn(deps, scene.id, token.id);
    return;
  }
  const found = await findCombatantForToken(deps.ctx.prisma, scene.id, token.id);
  if (!found) return;
  const { actions } = await netActionsForRun(
    deps.ctx.prisma,
    deps.ctx.cpred,
    row.characterId,
    state.netActionDebt,
  );
  const outcome = await spendTurnForCombatant(
    deps,
    found.combat,
    found.combatant,
    { kind: 'net', label: `${grant.deviceName}: ruch`, max: Math.max(1, actions) },
    user,
    { dryRun: true },
  );
  if (outcome.kind === 'refused') throw new RealtimeError(outcome.error);
}

/**
 * Jedna czynność albo jeden ruch przejętej figury zaksięgowany w runie:
 * aktywacja płaci Akcją Sieciową netrunnera (`spendNetAction` — a więc tylko
 * w jego Turze), kolejna czynność aktywowanego urządzenia wymaga, żeby ta Tura
 * dalej trwała. `spendM` — ruch tylu metrów zamiast czynności (70c).
 */
async function billOperatedUse(
  deps: RealtimeDeps,
  campaignId: string,
  grant: NetDeviceGrant,
  user: SessionUser,
  what: string,
  spendM?: number,
): Promise<void> {
  const { row, state, scene, token, round, use } = await operatedUse(
    deps,
    campaignId,
    grant,
    user,
    spendM,
  );
  if (!use.ok) throw new RealtimeError(use.error);
  let next: FullRunState = state;
  if (use.charge) {
    next = await spendNetAction(deps, {
      campaignId,
      scene,
      tokenId: token.id,
      user,
      label: `${grant.deviceName}: ${what}`,
      characterId: row.characterId,
      state,
    });
  } else if (round !== null) {
    // Budżet aktywacji gaśnie z końcem Tury netrunnera, nie dopiero z rundą.
    await requireRunnerTurn(deps, scene.id, token.id);
  }
  await saveRunState(deps.ctx.prisma, row.id, {
    ...next,
    nodeUse: use.nodeUse,
    deviceTurns: use.deviceTurns,
  });
  await emitRuns(deps, campaignId);
}
