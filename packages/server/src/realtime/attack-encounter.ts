import type { CombatAttackSighting, CombatJoinedBroadcast, CombatSightingView } from '@vtt/shared';
import { MAX_COMBATANTS, tokenDisposition, type TokenDisposition } from '@vtt/shared';
import type { Scene, Token } from '../generated/prisma/client.js';
import { sheetTurnForfeit } from '../sheets.js';
import type { RealtimeDeps } from './registry.js';
import { offstageVehicleIds } from './chase-offstage.js';
import { loadCombat, readTokenStatuses } from './combat-rows.js';
import { emitReloaded, readCombatSighting } from './combat-view.js';
import { foundEncounter, rollJoinedInitiative } from './combat.js';
import { containerTokenIds } from './token-rows.js';
import { encounterCanStart, haltPartyMarches } from './foe-sighting.js';
import { netSilencedOnScene } from './net-control.js';
import { gmRoom } from './state.js';
import { emitTokenUpsert } from './tokens/emit.js';

/**
 * Atak poza walką zakłada starcie (etap 82, decyzja MG z 10.12).
 *
 * Śmiertelnie Ranny rzuca Test Przeżywalności „na początku każdej swojej Tury”
 * — poza walką Tur nie ma, więc trafiony poza nią NPC zbierał Rany Krytyczne
 * i kary do Testu, a nie umierał. Atak na figurę zaczyna więc walkę tak samo
 * jak zauważenie wroga (etap 56): runda 0 „Przed walką” z atakującym, celami
 * i drużyną, drużyna staje, MG dostaje pasek „⚔ Rozpocznij walkę / Odwołaj”
 * (`CombatSightingView.attacks`). Sam atak rozstrzyga się wcześniej i normalnie.
 *
 * W trwającej walce atakujący albo cel spoza kolejki dołącza z inicjatywą od
 * serwera, jak zauważony wróg. Postawa: Neutralny NPC trafiony przez drużynę
 * i Neutralny NPC strzelający w drużynę stają się Wrogami.
 *
 * Tylko na aktywnej scenie trwającej sesji (`encounterCanStart`): przygotowanie
 * MG niczego nie zakłada. Błąd tutaj nie cofa ataku — karta już leży na czacie.
 */
export async function bringAttackIntoFight(
  deps: RealtimeDeps,
  input: {
    campaignId: string;
    scene: Scene;
    /** `null` — strzał z urządzenia w cudzych rękach: do starcia idzie sam cel. */
    attackerTokenId: string | null;
    targetTokenIds: readonly string[];
  },
): Promise<void> {
  try {
    await bringIntoFight(deps, input);
  } catch (error) {
    deps.log.warn({ err: error, sceneId: input.scene.id }, 'attack encounter failed');
  }
}

async function bringIntoFight(
  deps: RealtimeDeps,
  input: {
    campaignId: string;
    scene: Scene;
    attackerTokenId: string | null;
    targetTokenIds: readonly string[];
  },
): Promise<void> {
  const { campaignId, scene, attackerTokenId } = input;
  const prisma = deps.ctx.prisma;
  const targetIds = [...new Set(input.targetTokenIds)].filter((id) => id !== attackerTokenId);
  if (targetIds.length === 0) return;
  if (!(await encounterCanStart(deps, campaignId, scene))) return;

  const ids = attackerTokenId ? [attackerTokenId, ...targetIds] : targetIds;
  const rows = await fightersOf(deps, scene.id, ids);
  const targets = rows.filter((row) => targetIds.includes(row.token.id));
  // Strzał w trupa, kamerę albo skrzynię walki nie zaczyna.
  if (targets.length === 0) return;
  const attacker = rows.find((row) => row.token.id === attackerTokenId) ?? null;

  if (attacker) await rouse(deps, campaignId, scene, attacker, targets);

  const note: CombatAttackSighting = {
    attackerId: attacker?.token.id ?? null,
    targetIds: targets.map((row) => row.token.id),
  };
  const joiners = [...(attacker ? [attacker.token.id] : []), ...note.targetIds];
  const combat = await loadCombat(prisma, scene.id);

  if (!combat) {
    const sighting: CombatSightingView = { spotterIds: [], foeIds: [], attacks: [note] };
    try {
      await foundEncounter(prisma, scene.id, joiners, sighting);
    } catch (error) {
      // Równoległe zauważenie zdążyło założyć starcie — wtedy nic tu po nas.
      deps.log.warn({ err: error, sceneId: scene.id }, 'attack encounter: founding raced');
    }
    const founded = await loadCombat(prisma, scene.id);
    if (!founded) return;
    await haltPartyMarches(deps, campaignId, scene);
    await emitReloaded(deps, campaignId, scene, founded.id);
    return;
  }

  const inFight = new Set(combat.combatants.map((row) => row.tokenId));
  const room = Math.max(0, MAX_COMBATANTS - combat.combatants.length);
  const fresh = joiners.filter((id) => !inFight.has(id)).slice(0, room);
  let order = combat.combatants.length;
  for (const tokenId of fresh) {
    await prisma.combatant.create({ data: { combatId: combat.id, tokenId, order: order++ } });
  }

  if (combat.round === 0) {
    // Starcie jeszcze czeka: pasek MG rośnie o atak, drużyna staje — także
    // w starciu założonym ręką MG („⚔ Do starcia”).
    const before = readCombatSighting(combat.sighting);
    const sighting: CombatSightingView = {
      ...(before ?? { spotterIds: [], foeIds: [] }),
      attacks: [...(before?.attacks ?? []), note],
    };
    await prisma.combat.update({
      where: { id: combat.id },
      data: { sighting: JSON.stringify(sighting) },
    });
    await haltPartyMarches(deps, campaignId, scene);
  } else {
    if (fresh.length === 0) return;
    await rollJoinedInitiative(deps, combat.id, fresh);
    deps.io.to(gmRoom(campaignId)).emit('combat:joined', {
      sceneId: scene.id,
      tokenIds: fresh,
    } satisfies CombatJoinedBroadcast);
  }
  await emitReloaded(deps, campaignId, scene, combat.id);
}

interface Fighter {
  token: Token;
  /** Figura gracza albo Przyjazny NPC — strona drużyny. */
  party: boolean;
  /** Postawa z „samo” rozwiniętym (`tokenDisposition`). */
  disposition: TokenDisposition;
  playerControlled: boolean;
}

/**
 * Figury, które mogą stanąć w starciu — ta sama miara co wrogowie, którzy
 * mogą zostać zauważeni (`eligibleFoes`): nie pojemnik, nie urządzenie
 * wyłączone ani przejęte w Sieci, nie załoga auta poza pościgiem, zdolne do
 * działania. Ukrycie nie wyklucza: kto strzelił albo oberwał, ten walczy.
 */
async function fightersOf(
  deps: RealtimeDeps,
  sceneId: string,
  ids: readonly string[],
): Promise<Fighter[]> {
  const prisma = deps.ctx.prisma;
  const rows = await prisma.token.findMany({
    where: { id: { in: [...ids] }, sceneId },
    include: { character: { select: { ownerId: true } } },
  });
  if (rows.length === 0) return [];
  const containers = await containerTokenIds(prisma, rows);
  const offstage = await offstageVehicleIds(prisma, sceneId);
  const silenced = await netSilencedOnScene(prisma, sceneId);
  return rows
    .filter(
      (row) =>
        !containers.has(row.id) &&
        !silenced.has(row.id) &&
        !(row.sceneVehicleId !== null && offstage.has(row.sceneVehicleId)) &&
        sheetTurnForfeit(readTokenStatuses(row.statuses)) === null,
    )
    .map(({ character, ...token }) => {
      const playerControlled = Boolean(token.ownerId ?? character?.ownerId);
      const disposition = tokenDisposition({
        disposition: token.disposition as TokenDisposition | null,
        playerControlled,
      });
      return {
        token: token as Token,
        party: playerControlled || disposition === 'friendly',
        disposition,
        playerControlled,
      };
    });
}

/**
 * Kto oberwał od drużyny, ten walczy (decyzja MG z 10.12): Neutralny NPC
 * trafiony przez drużynę staje się Wrogiem. W drugą stronę tak samo —
 * Neutralny NPC, który zaatakował drużynę. NPC na NPC-a i strzał
 * w Przyjaznego postaw nie ruszają; MG przełącza je ręką.
 */
async function rouse(
  deps: RealtimeDeps,
  campaignId: string,
  scene: Scene,
  attacker: Fighter,
  targets: readonly Fighter[],
): Promise<void> {
  const roused: Fighter[] = [];
  if (attacker.party) {
    roused.push(...targets.filter((row) => !row.playerControlled && row.disposition === 'neutral'));
  } else if (
    !attacker.playerControlled &&
    attacker.disposition === 'neutral' &&
    targets.some((row) => row.party)
  ) {
    roused.push(attacker);
  }
  for (const row of roused) {
    const updated = await deps.ctx.prisma.token.update({
      where: { id: row.token.id },
      data: { disposition: 'hostile' },
    });
    await emitTokenUpsert(deps, campaignId, scene, updated);
  }
}
