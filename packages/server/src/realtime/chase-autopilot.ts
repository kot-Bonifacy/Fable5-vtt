import type { ChaseAutopilotPayload, ChaseIntentPayload, ChaseSettings } from '@vtt/shared';
import { ROLE_GM, chaseIntentNeedsTarget, isChaseIntent } from '@vtt/shared';
import type { Scene } from '../generated/prisma/client.js';
import { requirePlaced } from './chase.js';
import { alongSq } from './chase-pilot.js';
import { chaseGeometry } from './chase-rows.js';
import { emitChase } from './chase-view.js';
import { RealtimeError, defineEvent, requireCampaignId, type RealtimeDeps } from './registry.js';
import { emitSceneView } from './scene-emit.js';
import { requireCampaignScene } from './scene-rows.js';

/**
 * Autopilot aut NPC-ów w pościgu (etap 72e, decyzje MG z 15.11 i 20.11).
 *
 * MG nadaje autu zamiar (`chase:intent`), a w turze kierowcy-NPC-a serwer
 * liczy plan — pedał i pas (`cpredChaseAutopilot`) — i wysyła go **tylko MG**
 * w widoku auta (`ChaseIntentView.plan`): kokpit MG ma go od razu wybrany,
 * a mapa pokazuje ducha. Bez „Jedź” auto jedzie tak na koniec tury
 * (`chaseTurnEnd` → `autopilotOrder`), w miejsce jazdy prosto; MG może plan
 * nadpisać kokpitem. Hamulec całej sceny — `chase:autopilot`.
 *
 * Autopilot prowadzi tylko auto z kierowcą-NPC-em (figura bez właściciela),
 * zdolnym do działania, z pracującym silnikiem i kontrolą, w turze tego
 * kierowcy, póki auto nie jechało. Na przeszkodę przed zderzakiem nie
 * odpowiada — to wybór MG — i nie odpala Nitro ani Manewrów.
 */

/**
 * Odstęp, który trzyma „Trzymaj dystans” (72e): różnica położeń wzdłuż drogi
 * w kratkach z chwili nadania zamiaru — `chase:intent` i wzorzec sceny (72f1).
 */
export function chaseKeepGapSq(
  self: { x: number; y: number },
  target: { x: number; y: number },
  scene: Pick<Scene, 'width' | 'height' | 'gridSizePx'>,
  settings: Pick<ChaseSettings, 'direction'>,
): number {
  return alongSq(self, scene, settings) - alongSq(target, scene, settings);
}

// ───────────────────────── Zdarzenia MG ─────────────────────────

/**
 * MG: `chase:intent` — zamiar auta NPC-a. Cel musi być innym autem w kadrze
 * tej sceny; „Trzymaj dystans” zapamiętuje odstęp środków z tej chwili.
 * Auto z figurą gracza za kierownicą zamiaru nie dostaje (`PLAYER_DRIVES`).
 */
export const chaseIntentEvent = defineEvent<ChaseIntentPayload, { ok: true }>({
  name: 'chase:intent',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const prisma = deps.ctx.prisma;
    const placed = await requirePlaced(prisma, campaignId, payload?.sceneVehicleId);
    if (placed.scene.kind !== 'chase') throw new RealtimeError('NOT_A_CHASE');
    const intent = payload?.intent;
    if (!isChaseIntent(intent)) throw new RealtimeError('BAD_REQUEST');
    if (intent !== 'manual') {
      const driver = await prisma.token.findFirst({
        where: { sceneVehicleId: placed.id, vehicleSeat: 0 },
        select: { ownerId: true },
      });
      if (driver && driver.ownerId !== null) throw new RealtimeError('PLAYER_DRIVES');
    }
    let targetId: string | null = null;
    let gapSq: number | null = null;
    if (chaseIntentNeedsTarget(intent)) {
      if (typeof payload?.targetId !== 'string' || payload.targetId === placed.id) {
        throw new RealtimeError('INTENT_TARGET_NEEDED');
      }
      const target = await prisma.sceneVehicle.findUnique({ where: { id: payload.targetId } });
      if (!target || target.sceneId !== placed.sceneId || target.status !== 'racing') {
        throw new RealtimeError('INTENT_TARGET_NEEDED');
      }
      targetId = target.id;
      if (intent === 'keep') {
        const { settings } = chaseGeometry(placed.scene);
        gapSq = chaseKeepGapSq(placed, target, placed.scene, settings);
      }
    }
    await prisma.sceneVehicle.update({
      where: { id: placed.id },
      data: { intent, intentTargetId: targetId, intentGapSq: gapSq },
    });
    await emitChase(deps, campaignId, placed.sceneId);
    return { ok: true };
  },
});

/**
 * Atak budzi auto, które „Jedzie spokojnie” (MG 21.11): trafiony czy nie,
 * kto strzela w auto albo w kogoś w jego fotelu, przełącza jego zamiar na
 * „Uciekaj” — w następnej turze kierowcy autopilot wciska gaz. Atak z fotela
 * tego samego auta go nie budzi (atakujący sam wie, że jest pościg).
 */
export async function alertCruisingVehicles(
  deps: RealtimeDeps,
  campaignId: string,
  sceneId: string,
  hit: {
    vehicleIds: readonly string[];
    tokenIds: readonly string[];
    attackerVehicleId: string | null;
  },
): Promise<void> {
  const prisma = deps.ctx.prisma;
  const seated =
    hit.tokenIds.length > 0
      ? await prisma.token.findMany({
          where: { id: { in: [...hit.tokenIds] }, sceneVehicleId: { not: null } },
          select: { sceneVehicleId: true },
        })
      : [];
  const ids = [
    ...new Set([...hit.vehicleIds, ...seated.map((token) => token.sceneVehicleId!)]),
  ].filter((id) => id !== hit.attackerVehicleId);
  if (ids.length === 0) return;
  const { count } = await prisma.sceneVehicle.updateMany({
    where: { id: { in: ids }, sceneId, intent: 'cruise' },
    data: { intent: 'flee', intentTargetId: null, intentGapSq: null },
  });
  if (count > 0) await emitChase(deps, campaignId, sceneId);
}

/** MG: `chase:autopilot` — hamulec autopilota całej sceny. */
export const chaseAutopilotEvent = defineEvent<ChaseAutopilotPayload, { ok: true }>({
  name: 'chase:autopilot',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const prisma = deps.ctx.prisma;
    const scene = await requireCampaignScene(prisma, campaignId, payload?.sceneId);
    if (scene.kind !== 'chase') throw new RealtimeError('NOT_A_CHASE');
    if (typeof payload?.on !== 'boolean') throw new RealtimeError('BAD_REQUEST');
    await prisma.scene.update({ where: { id: scene.id }, data: { chaseAutopilot: payload.on } });
    await emitSceneView(deps, campaignId, scene.id);
    await emitChase(deps, campaignId, scene.id);
    return { ok: true };
  },
});
