import type { CombatActionLogEntry, RollResult, ScenePoint, SessionUser } from '@vtt/shared';
import {
  CPRED_ACTION_NITRO,
  chaseFreeSpotPastVehicle,
  clampChaseVehicle,
  chaseIsHorizontal,
  CPRED_RAM_DODGE_DV,
  CPRED_RAM_DODGE_SKILL_ID,
  CPRED_RAM_INJURY_NAME,
  chaseBodyHalfExtents,
  chaseFirstContact,
  chaseHitsWithFront,
  chaseObstacleUnbreakable,
  cpredRamContinues,
  cpredRamOutcome,
  cpredRamThrowsOff,
  cpredVehicleHasPlow,
  isCriticalInjuryEntry,
  parseRollNotation,
  readCpredTurn,
  readCpredVehicle,
  rollFormula,
  tokenTableName,
  type ChaseObstacleBox,
} from '@vtt/shared';
import type { PrismaClient } from '../db.js';
import type { ChaseObstacle as ObstacleRow, Scene, Token } from '../generated/prisma/client.js';
import { chatFigure, type ChatFigureRef } from './chat-figure.js';
import { buildCompendiumSync } from './compendium.js';
import { createMixedRng } from './dice-rng.js';
import {
  carryPassengers,
  chaseBodyOf,
  chaseGeometry,
  emitChase,
  exitPosition,
  placedOnScene,
  readDrivers,
  type PlacedVehicle,
} from './chase.js';
import { emitTokensById } from './tokens/emit.js';
import { findCombatantForToken } from './combat.js';
import { logSpentAction } from './combat-log.js';
import { rollServerSkillTest } from './rolls/situation.js';
import { INCLUDE_CHAT_NAMES, deliverRollMessage, toChatMessageView } from './chat-io.js';
import { applyDamageRollTo, giveCriticalInjury } from './damage.js';
import { emitVehicleUpsert } from './vehicles.js';
import type { RealtimeDeps } from './registry.js';
import { alertCruisingVehicles } from './chase-autopilot.js';
import { addTokenStatus } from './grapple-state.js';
import { SHEET_PRONE_STATUS_ID } from '../sheets.js';

/**
 * Taranowanie na scenie pościgu (etap 65d2, s. 192; Pług bojowy s. 164).
 *
 * Auto jedzie w linii prostej jak marsz figury, a `chaseFirstContact` mówi, na
 * co wjedzie po drodze: inne auto w kadrze albo pieszego (figura na jezdni,
 * spoza foteli). Zderzenie rozstrzyga się tu w całości — kości 6k6 lecą
 * jawnie na czacie, obrażenia idą tą samą drogą co „Zastosuj” (z „Cofnij”),
 * a każdy uczestnik wypadku dostaje Ranę Krytyczną z kompendium ran.
 */

type Placed = PlacedVehicle & { scene: Scene };

/** Przeszkoda na drodze: auto z tej sceny, pieszy albo przeszkoda MG (65e). */
export type ChaseObstacle =
  | { kind: 'vehicle'; id: string; vehicle: PlacedVehicle }
  | { kind: 'token'; id: string; token: Token }
  | { kind: 'obstacle'; id: string; obstacle: ObstacleRow };

/** Id pudełka przeszkody MG w geometrii zderzenia — obok id aut i `token:<id>`. */
export function obstacleBoxId(obstacleId: string): string {
  return `obstacle:${obstacleId}`;
}

/**
 * Co stoi na jezdni dla tego auta: inne auta w kadrze (także wraki — kadłub
 * dalej jest na drodze) i jawne figury spoza foteli, które mają kartę albo PW.
 */
export async function chaseObstaclesFor(
  prisma: PrismaClient,
  placed: Placed,
): Promise<{ boxes: ChaseObstacleBox[]; byId: Map<string, ChaseObstacle> }> {
  const { settings } = chaseGeometry(placed.scene);
  const grid = placed.scene.gridSizePx;
  const boxes: ChaseObstacleBox[] = [];
  const byId = new Map<string, ChaseObstacle>();
  for (const other of await placedOnScene(prisma, placed.sceneId)) {
    if (other.id === placed.id || other.status !== 'racing') continue;
    const { hx, hy } = chaseBodyHalfExtents(chaseBodyOf(other.vehicle), settings.direction, grid);
    boxes.push({ id: other.id, centre: { x: other.x, y: other.y }, hx, hy });
    byId.set(other.id, { kind: 'vehicle', id: other.id, vehicle: other });
  }
  const walkers = await prisma.token.findMany({
    where: { sceneId: placed.sceneId, sceneVehicleId: null, hidden: false },
  });
  for (const token of walkers) {
    if (!token.characterId && token.hpMax === null) continue;
    const half = (Math.max(1, token.size) * grid) / 2;
    boxes.push({
      id: `token:${token.id}`,
      centre: { x: token.x + half, y: token.y + half },
      hx: half,
      hy: half,
    });
    byId.set(`token:${token.id}`, { kind: 'token', id: token.id, token });
  }
  // Przeszkody MG (65e) poza kolczatką — po niej się przejeżdża (`chaseSpikesCrossed`).
  const obstacles = await prisma.chaseObstacle.findMany({ where: { sceneId: placed.sceneId } });
  for (const obstacle of obstacles) {
    if (obstacle.kind === 'spikes') continue;
    const { hx, hy } = chaseBodyHalfExtents(obstacle, settings.direction, grid);
    const id = obstacleBoxId(obstacle.id);
    boxes.push({ id, centre: { x: obstacle.x, y: obstacle.y }, hx, hy });
    byId.set(id, { kind: 'obstacle', id: obstacle.id, obstacle });
  }
  return { boxes, byId };
}

/** Pierwsza przeszkoda na drodze `from → to` (pominięte id — już staranowane). */
export async function firstChaseContact(
  prisma: PrismaClient,
  placed: Placed,
  from: ScenePoint,
  to: ScenePoint,
  skip: ReadonlySet<string> = new Set(),
): Promise<{
  centre: ScenePoint;
  obstacle: ChaseObstacle;
  front: boolean;
  axis: 'x' | 'y';
} | null> {
  const { settings } = chaseGeometry(placed.scene);
  const mover = chaseBodyHalfExtents(
    chaseBodyOf(placed.vehicle),
    settings.direction,
    placed.scene.gridSizePx,
  );
  const { boxes, byId } = await chaseObstaclesFor(prisma, placed);
  const contact = chaseFirstContact(
    from,
    to,
    mover,
    boxes.filter((box) => !skip.has(box.id)),
  );
  if (!contact) return null;
  const obstacle = byId.get(contact.id);
  if (!obstacle) return null;
  return {
    centre: contact.centre,
    obstacle,
    front: chaseHitsWithFront(settings.direction, from, to, contact),
    axis: contact.axis,
  };
}

/**
 * Karta rzutu serwera do stołu z kośćmi 3D — Test zwykłej jazdy, Manewr, Unik
 * pieszego przed taranowaniem i kości obrażeń wypadku.
 */
export async function postServerRoll(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  sceneId: string,
  roll: RollResult,
  /** Kto rzucał; kości wypadku nie mają figury. */
  figure: ChatFigureRef = {},
): Promise<number> {
  const stored = await deps.ctx.prisma.chatMessage.create({
    data: {
      campaignId,
      authorId: user.id,
      kind: 'roll',
      text: roll.title ?? '',
      payload: JSON.stringify(roll),
      figure: await chatFigure(deps, figure),
      sceneId,
    },
    include: INCLUDE_CHAT_NAMES,
  });
  await deliverRollMessage(deps, campaignId, user.id, toChatMessageView(stored));
  return stored.id;
}

/** Czy kierowca tego auta odpalił Nitro w tej turze (s. 164: „…był pod działaniem Nitro”). */
export async function driverUsedNitro(prisma: PrismaClient, placed: Placed): Promise<boolean> {
  const driver = await prisma.token.findFirst({
    where: { sceneVehicleId: placed.id, vehicleSeat: 0 },
  });
  if (!driver) return false;
  const found = await findCombatantForToken(prisma, placed.sceneId, driver.id);
  if (!found) return false;
  return readCpredTurn(found.combatant.turnState ?? undefined).action?.id === CPRED_ACTION_NITRO;
}

/**
 * Kości obrażeń wypadku jako karta obrażeń wymierzona w auto albo pieszego,
 * rozliczona od razu drogą „Zastosuj” — „Cofnij” zdejmuje ją jak każdą inną.
 * Kolczatka (65e) bije w słaby punkt: znacznik `vehicleWeakSpot` stawia tylko
 * serwer (karta gracza nie ma jak go nieść), a rozliczenie mnoży po OB ×2.
 */
export async function rollRamDamage(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  scene: Scene,
  notation: string,
  title: string,
  target: { vehicleId: string } | { tokenId: string },
  source: { name: string; weakSpot?: boolean } = { name: 'Taranowanie' },
): Promise<void> {
  const parsed = parseRollNotation(notation);
  if (!parsed.ok) return;
  const roll = rollFormula(parsed.formula, createMixedRng());
  roll.title = title;
  roll.actor = source.name;
  roll.damage = {
    location: 'body',
    locationLabel: source.weakSpot ? 'słaby punkt pojazdu' : source.name.toLocaleLowerCase('pl'),
    weaponName: source.name,
    ...('vehicleId' in target
      ? { targetVehicleId: target.vehicleId }
      : { targetTokenId: target.tokenId }),
    ...(source.weakSpot ? { system: { vehicleWeakSpot: true } } : {}),
  };
  const messageId = await postServerRoll(deps, campaignId, user, scene.id, roll);
  await applyDamageRollTo(
    deps,
    campaignId,
    user,
    'vehicleId' in target
      ? { messageId, vehicleId: target.vehicleId }
      : { messageId, tokenId: target.tokenId, location: 'body' },
    messageId,
  );
}

/** „Odgięciowy uraz kręgosłupa szyjnego” dla figur z kartą; wpisu w kompendium brak — nic. */
async function injureParticipants(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  tokens: readonly Token[],
): Promise<void> {
  if (tokens.length === 0) return;
  const compendium = await buildCompendiumSync(deps, campaignId);
  const wanted = CPRED_RAM_INJURY_NAME.toLocaleLowerCase('pl');
  const entry = compendium.entries.find(
    (row) => isCriticalInjuryEntry(row) && row.name.toLocaleLowerCase('pl') === wanted,
  );
  if (!entry) return;
  const seen = new Set<string>();
  for (const token of tokens) {
    if (!token.characterId || seen.has(token.characterId)) continue;
    seen.add(token.characterId);
    const character = await deps.ctx.prisma.character.findUnique({
      where: { id: token.characterId },
    });
    if (!character) continue;
    await giveCriticalInjury(deps, campaignId, user.id, character, entry.id, 'Taranowanie.');
  }
}

async function passengersOf(prisma: PrismaClient, sceneVehicleId: string): Promise<Token[]> {
  return prisma.token.findMany({ where: { sceneVehicleId } });
}

/**
 * Zderzenie zrzuca jadących motocyklem (zasada domowa MG z 28.11.2026,
 * `cpredRamThrowsOff`): każda figura z siodełek i kosza ląduje na jezdni obok
 * swojego fotela (`exitPosition`, jak wysiadka) i jest Powalona. Figura, dla
 * której nie ma miejsca obok motocykla, zostaje w fotelu — wysadzi ją MG ręką.
 * Rana z taranowania przychodzi osobno (`injureParticipants`).
 */
async function throwOffMotorcycles(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  scene: Scene,
  crashed: readonly { sceneVehicleId: string; hurt: boolean }[],
): Promise<void> {
  const prisma = deps.ctx.prisma;
  let thrown = false;
  for (const { sceneVehicleId, hurt } of crashed) {
    const placedAll = await placedOnScene(prisma, scene.id);
    const own = placedAll.find((row) => row.id === sceneVehicleId);
    if (!own || !cpredRamThrowsOff(readCpredVehicle(own.vehicle.system), hurt)) continue;
    const riders = await prisma.token.findMany({
      where: { sceneVehicleId },
      orderBy: { vehicleSeat: 'asc' },
    });
    for (const rider of riders) {
      const at = exitPosition(scene, placedAll, own, rider);
      if (!at) continue;
      await prisma.token.update({
        where: { id: rider.id },
        data: { sceneVehicleId: null, vehicleSeat: null, x: at.x, y: at.y },
      });
      await emitTokensById(deps, campaignId, [rider.id], { moved: true });
      await addTokenStatus(deps, campaignId, rider.id, SHEET_PRONE_STATUS_ID);
      const line: CombatActionLogEntry = {
        combatantId: '',
        actorName: tokenTableName(rider, rider.name),
        actionId: 'chase-thrown-off',
        actionName: 'Zrzucony z motocykla',
        note: `${own.vehicle.name} — leży na jezdni (Powalony)`,
      };
      await logSpentAction(deps, campaignId, user, line, { tokenId: rider.id });
      thrown = true;
    }
  }
  // Kierowca, drużyna i prędkość auta zależą od foteli (`vehicleMotion`).
  if (thrown) await emitChase(deps, campaignId, scene.id);
}

/**
 * Zderzenie taranującego auta z przeszkodą (s. 192). Zwraca, czy taranujący
 * jedzie dalej: po pieszym zawsze, po aucie — gdy jego PUK spadły do zera.
 */
export async function resolveRam(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  rammer: Placed,
  obstacle: ChaseObstacle,
  front: boolean,
): Promise<boolean> {
  const prisma = deps.ctx.prisma;
  const scene = rammer.scene;
  const rammerStats = readCpredVehicle(rammer.vehicle.system);
  const outcome = cpredRamOutcome({
    plow: cpredVehicleHasPlow(rammerStats),
    front,
    nitro: await driverUsedNitro(prisma, rammer),
    pedestrian: obstacle.kind === 'token',
  });
  const struckName =
    obstacle.kind === 'vehicle'
      ? obstacle.vehicle.vehicle.name
      : obstacle.kind === 'obstacle'
        ? obstacle.obstacle.name
        : tokenTableName(obstacle.token, obstacle.token.name);
  const line: CombatActionLogEntry = {
    combatantId: '',
    actorName: rammer.vehicle.name,
    actionId: 'chase-ram',
    actionName: 'Taranowanie',
    note: outcome.rammerDamage ? `wjeżdża w: ${struckName}` : `wjeżdża pługiem w: ${struckName}`,
  };
  await logSpentAction(deps, campaignId, user, line);
  // Taran to też atak — auto, które „Jechało spokojnie”, ucieka (MG 21.11).
  if (obstacle.kind !== 'obstacle') {
    await alertCruisingVehicles(deps, campaignId, scene.id, {
      vehicleIds: obstacle.kind === 'vehicle' ? [obstacle.id] : [],
      tokenIds: obstacle.kind === 'token' ? [obstacle.id] : [],
      attackerVehicleId: rammer.id,
    });
  }

  // „…pieszy musi wykonać udany Test ZW + Unik + 1k10 przeciw PT 13” — serwer
  // rzuca za niego od razu, jak auto-unik (63b): auto nie czeka na decyzję.
  if (obstacle.kind === 'token') {
    const dodge = await rollServerSkillTest(
      deps,
      obstacle.token,
      CPRED_RAM_DODGE_SKILL_ID,
      CPRED_RAM_DODGE_DV,
    );
    if (dodge) {
      dodge.title = `Unik przed taranowaniem: ${dodge.title ?? ''}`.trim();
      await postServerRoll(deps, campaignId, user, scene.id, dodge, {
        tokenId: obstacle.token.id,
      });
      if (dodge.outcome?.success === true) return true;
    }
  }

  // Beton (decyzja MG z 04.11.2026): przeszkoda nic nie bierze, auto jest od
  // razu wrakiem, a jadący dostają Ranę Krytyczną — także z Pługiem.
  if (obstacle.kind === 'obstacle' && chaseObstacleUnbreakable(obstacle.obstacle.kind)) {
    await crashIntoConcrete(deps, campaignId, user, rammer, obstacle.obstacle);
    return false;
  }

  const title = `Taranowanie: ${rammer.vehicle.name} → ${struckName}`;
  let obstacleBroken = false;
  if (obstacle.kind === 'obstacle') {
    obstacleBroken = await ramObstacle(deps, campaignId, user, scene, obstacle.obstacle, {
      notation: outcome.struckDamage,
      title,
    });
  } else {
    await rollRamDamage(
      deps,
      campaignId,
      user,
      scene,
      outcome.struckDamage,
      title,
      obstacle.kind === 'vehicle' ? { vehicleId: obstacle.id } : { tokenId: obstacle.id },
    );
  }
  if (outcome.rammerDamage) {
    await rollRamDamage(
      deps,
      campaignId,
      user,
      scene,
      outcome.rammerDamage,
      `Taranowanie: ${struckName} → ${rammer.vehicle.name}`,
      { vehicleId: rammer.id },
    );
  }

  const injured: Token[] = [];
  if (outcome.rammerInjured) injured.push(...(await passengersOf(prisma, rammer.id)));
  if (obstacle.kind === 'vehicle') injured.push(...(await passengersOf(prisma, obstacle.id)));
  else if (obstacle.kind === 'token') {
    const fresh = await prisma.token.findUnique({ where: { id: obstacle.id } });
    if (fresh) injured.push(fresh);
  }
  await injureParticipants(deps, campaignId, user, injured);
  await throwOffMotorcycles(deps, campaignId, user, scene, [
    { sceneVehicleId: rammer.id, hurt: outcome.rammerInjured },
    ...(obstacle.kind === 'vehicle' ? [{ sceneVehicleId: obstacle.id, hurt: true }] : []),
  ]);

  if (obstacle.kind === 'token') return true;
  if (obstacle.kind === 'obstacle') return obstacleBroken;
  const struck = await prisma.vehicle.findUnique({ where: { id: obstacle.vehicle.vehicleId } });
  return cpredRamContinues({
    pedestrian: false,
    hpAfter: struck ? readCpredVehicle(struck.system).hp : 0,
  });
}

/**
 * Auto wjechało w beton (04.11.2026): PUK 0 (wrak — gaśnie i odpada dryfem),
 * Rana Krytyczna dla jadących, a przeszkoda zostaje na drodze bez wezwania
 * i tego auta drugi raz nie zatrzyma (`passed`).
 */
async function crashIntoConcrete(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  rammer: Placed,
  obstacle: ObstacleRow,
): Promise<void> {
  const prisma = deps.ctx.prisma;
  const vehicle = await prisma.vehicle.findUnique({ where: { id: rammer.vehicleId } });
  if (vehicle) {
    const stats = readCpredVehicle(vehicle.system);
    const saved = await prisma.vehicle.update({
      where: { id: vehicle.id },
      data: { system: JSON.stringify({ ...stats, hp: 0 }) },
    });
    await emitVehicleUpsert(deps, campaignId, saved);
  }
  const line: CombatActionLogEntry = {
    combatantId: '',
    actorName: rammer.vehicle.name,
    actionId: 'chase-concrete-crash',
    actionName: 'Rozbite na betonie',
    note: `${obstacle.name} nie ustępuje — auto to wrak`,
  };
  await logSpentAction(deps, campaignId, user, line);
  await injureParticipants(deps, campaignId, user, await passengersOf(prisma, rammer.id));
  await throwOffMotorcycles(deps, campaignId, user, rammer.scene, [
    { sceneVehicleId: rammer.id, hurt: true },
  ]);
  const fresh = await prisma.chaseObstacle.findUnique({ where: { id: obstacle.id } });
  if (fresh) {
    const passed = new Set(readDrivers(fresh.passed));
    passed.add(rammer.id);
    await prisma.chaseObstacle.update({
      where: { id: fresh.id },
      data: { blockingId: null, passed: JSON.stringify([...passed]) },
    });
  }
  await emitChase(deps, campaignId, rammer.scene.id);
}

/**
 * Kości uderzonej przeszkody MG (65e): jawna karta rzutu, a suma schodzi z PW
 * jak przy osłonie (s. 179, bez OB i bez „Cofnij” — przeszkoda to chwilowa
 * dekoracja walki). PW 0 — przeszkoda rozbita i znika z drogi. Zwraca, czy
 * się rozbiła.
 */
async function ramObstacle(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  scene: Scene,
  obstacle: ObstacleRow,
  dice: { notation: string; title: string },
): Promise<boolean> {
  const prisma = deps.ctx.prisma;
  const parsed = parseRollNotation(dice.notation);
  if (!parsed.ok) return false;
  const roll = rollFormula(parsed.formula, createMixedRng());
  roll.title = dice.title;
  roll.actor = 'Taranowanie';
  // Dwie szóstki ranią ciało, nie przeszkodę (zaległość 66c z 04.11): bez tego
  // karta obiecywała „Rana krytyczna!”, która niczego nie robi.
  roll.criticalDamage = false;
  await postServerRoll(deps, campaignId, user, scene.id, roll);
  const fresh = await prisma.chaseObstacle.findUnique({ where: { id: obstacle.id } });
  if (!fresh) return true;
  const hp = Math.max(0, fresh.hp - Math.max(0, Math.round(roll.total)));
  if (hp > 0) {
    await prisma.chaseObstacle.update({ where: { id: fresh.id }, data: { hp } });
    await emitChase(deps, campaignId, scene.id);
    return false;
  }
  await prisma.chaseObstacle.delete({ where: { id: fresh.id } });
  const line: CombatActionLogEntry = {
    combatantId: '',
    actorName: fresh.name,
    actionId: 'chase-obstacle-broken',
    actionName: 'Przeszkoda rozbita',
    note: 'znika z drogi',
  };
  await logSpentAction(deps, campaignId, user, line);
  await emitChase(deps, campaignId, scene.id);
  return true;
}

/**
 * Auto, które po zderzeniu zostało z tyłu (wrak, przez który taranujący
 * przejechał, albo stojące auto po Gwałtownym skręcie lub taranowaniu), staje
 * tuż za tylnym zderzakiem `pastId` w tym samym miejscu w poprzek — jak
 * przeszkoda z 65e (decyzja MG z 03.11). Figury w fotelach jadą z nim. Za tylną
 * krawędź wypada dryfem następnej rundy.
 */
export async function pushVehicleBehind(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  sceneVehicleId: string,
  pastId: string,
): Promise<void> {
  const prisma = deps.ctx.prisma;
  const moving = await prisma.sceneVehicle.findUnique({
    where: { id: sceneVehicleId },
    include: { vehicle: true },
  });
  const past = await prisma.sceneVehicle.findUnique({
    where: { id: pastId },
    include: { vehicle: true },
  });
  if (!moving || !past) return;
  const { settings, frame } = chaseGeometry(scene);
  const body = chaseBodyOf(moving.vehicle);
  // Auta jadące tuż za taranującym — wrak nie może wylądować na żadnym z nich
  // (zaległość z 04.11); za nimi szuka wolnego miejsca dalej w tył.
  const others = await prisma.sceneVehicle.findMany({
    where: {
      sceneId: scene.id,
      id: { notIn: [moving.id, past.id] },
      status: { in: ['racing', 'wrecked'] },
    },
    include: { vehicle: true },
  });
  const behind = chaseFreeSpotPastVehicle(
    { x: moving.x, y: moving.y, ...body },
    { x: past.x, y: past.y, ...chaseBodyOf(past.vehicle) },
    others.map((other) => ({ x: other.x, y: other.y, ...chaseBodyOf(other.vehicle) })),
    settings.direction,
    scene.gridSizePx,
  );
  const across = clampChaseVehicle(behind, body, settings, frame);
  const centre = chaseIsHorizontal(settings.direction)
    ? { x: behind.x, y: across.y }
    : { x: across.x, y: behind.y };
  const updated = await prisma.sceneVehicle.update({
    where: { id: moving.id },
    data: { ...centre, blockingId: null },
  });
  const carried = await carryPassengers(prisma, scene, { ...updated, vehicle: moving.vehicle });
  await emitTokensById(deps, campaignId, carried, { moved: true });
  await emitChase(deps, campaignId, scene.id);
}
