import type {
  CpredCharacterData,
  CpredRepairShopArmorInput,
  CpredRepairShopItem,
  CpredRollRequest,
  RepairShopOfferPayload,
  RepairShopOfferResult,
  RepairShopRepairPayload,
  RepairShopRepairResult,
  RollResult,
  SessionUser,
} from '@vtt/shared';
import {
  CPRED_MELEE_REACH_M,
  CPRED_REPAIR_SHOP_ATTEMPTS,
  CPRED_REPAIR_SHOP_UNKNOWN_CATEGORY,
  LEDGER_KIND_LABELS,
  ROLE_GM,
  cpredOffersRepairService,
  cpredRepairShopBill,
  cpredRepairShopOffer,
  entryPrice,
  formatEddies,
  metresForRules,
  parseCharacterData,
  reachMetresBetweenTokens,
  readCpredVehicle,
  tokenHiddenFrom,
  tokenTableName,
} from '@vtt/shared';
import type { Character, Scene, Token } from '../generated/prisma/client.js';
import { toSessionUser } from '../auth/sessions.js';
import { campaignGmUser } from './campaign-gm.js';
import { performCharacterRoll } from './character-rolls.js';
import { requireRollableCharacter } from './rolls/roller.js';
import { refuseInCombat } from './combat-lock.js';
import { requireCampaignId } from './combat.js';
import { campaignEntry } from './compendium.js';
import { applyBalance, ledgerLine, postEconomyCard } from './economy.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { toSceneView } from './scenes.js';
import { requireCampaignToken, toTokenView } from './tokens.js';

/**
 * Płatna naprawa u technika-NPC-a (29.11.2026; zasady i decyzje MG
 * w `shared/systems/cpred/repairshop.ts`).
 *
 * Bliźniak kliniki (`clinic.ts`): gracz stoi przy figurze technika
 * z włączonym `repairService`, zaznacza starte sztuki pancerza i uszkodzone
 * auta, płaci z góry, a Testy rzuca serwer z karty technika **tą samą drogą
 * co kubek Technika drużyny** (`performCharacterRoll` kontem MG, żądanie
 * `repair` z `repairTarget`): ten sam planer, ta sama karta rzutu, ten sam
 * zapis skutku (`settleWork`) i ta sama propozycja zegara dla MG na każdej
 * karcie. Oblany Test — rzut od nowa, najwyżej `CPRED_REPAIR_SHOP_ATTEMPTS`
 * razy; potem zwrot ceny tej rzeczy.
 *
 * Co jedzie do gracza: oferta (rzecz, stan, Umiejętność technika, PT, czas
 * i cena), ale nie poziomy jego Umiejętności ani jego karta.
 */

interface RepairVisit {
  tech: Character;
  techData: CpredCharacterData;
  techToken: Token;
  scene: Scene;
  client: Character;
  clientData: CpredCharacterData;
}

/** Zlecenie, które ten użytkownik może złożyć — wszystkie odmowy przed pieniędzmi. */
async function requireVisit(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  payload: RepairShopOfferPayload | undefined,
): Promise<RepairVisit> {
  const prisma = deps.ctx.prisma;
  const tokenId = payload?.techTokenId;
  if (typeof tokenId !== 'string' || tokenId.length === 0) throw new RealtimeError('BAD_REQUEST');
  const { token: techToken, scene } = await requireCampaignToken(prisma, campaignId, tokenId);
  if (user.role !== ROLE_GM && tokenHiddenFrom(techToken, user.id)) {
    throw new RealtimeError('TOKEN_NOT_FOUND');
  }
  const tech = techToken.characterId
    ? await prisma.character.findUnique({ where: { id: techToken.characterId } })
    : null;
  if (!tech || tech.campaignId !== campaignId) throw new RealtimeError('REPAIR_SHOP_CLOSED');
  const techData = parseCharacterData(tech.data, deps.ctx.cpred);
  if (tech.ownerId !== null || !cpredOffersRepairService(techData)) {
    throw new RealtimeError('REPAIR_SHOP_CLOSED');
  }

  const client = await requireRollableCharacter(deps, campaignId, user, payload?.characterId);
  if (client.id === tech.id) throw new RealtimeError('BAD_REQUEST');
  const clientData = parseCharacterData(client.data, deps.ctx.cpred);
  if (clientData.container) throw new RealtimeError('BAD_REQUEST');

  // Klient stoi przy techniku — na wyciągnięcie ręki, jak w klinice i przy ladzie.
  const clientToken = await prisma.token.findFirst({
    where: { characterId: client.id, sceneId: techToken.sceneId },
  });
  if (!clientToken) throw new RealtimeError('REPAIR_SHOP_NOT_ON_SCENE');
  const metres = metresForRules(
    reachMetresBetweenTokens(
      toTokenView(clientToken, true),
      toTokenView(techToken, true),
      toSceneView(scene),
    ),
  );
  if (metres > CPRED_MELEE_REACH_M) throw new RealtimeError('REPAIR_SHOP_OUT_OF_REACH');
  return { tech, techData, techToken, scene, client, clientData };
}

/** Oferta z kart i aut tak, jak leżą teraz w bazie — ta sama dla okna i zapłaty. */
async function offerFor(deps: RealtimeDeps, campaignId: string, visit: RepairVisit) {
  const armor: CpredRepairShopArmorInput[] = [];
  for (const row of visit.clientData.armor) {
    const entry = row.compendiumId
      ? await campaignEntry(deps, campaignId, row.compendiumId)
      : undefined;
    const category = entry?.costCategory ?? null;
    const price =
      (entry ? entryPrice(entry) : null) ??
      entryPrice({
        cost: null,
        costCategory: category ?? CPRED_REPAIR_SHOP_UNKNOWN_CATEGORY,
        category: 'armor',
      }) ??
      0;
    armor.push({ row, category, price });
  }
  const vehicles = await deps.ctx.prisma.vehicle.findMany({
    where: { campaignId, ownerCharacterId: visit.client.id },
    orderBy: { name: 'asc' },
  });
  const merchant = await deps.ctx.prisma.merchant.findUnique({
    where: { characterId: visit.tech.id },
  });
  return cpredRepairShopOffer(
    {
      armor,
      vehicles: vehicles.map((vehicle) => ({
        id: vehicle.id,
        name: vehicle.name,
        stats: readCpredVehicle(vehicle.system),
      })),
      ...(merchant ? { priceMul: merchant.priceMul } : {}),
    },
    deps.ctx.cpred,
  );
}

export const repairShopOfferEvent = defineEvent<RepairShopOfferPayload, RepairShopOfferResult>({
  name: 'repairshop:offer',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const visit = await requireVisit(deps, campaignId, user, payload);
    const offer = await offerFor(deps, campaignId, visit);
    return {
      techName: tokenTableName(visit.techToken, visit.techToken.name),
      clientName: visit.client.name,
      items: offer.items,
      eddies: visit.clientData.eddies,
    };
  },
});

/** Zlecenie w toku, po karcie klienta — drugie „Zapłać” nie pobierze dwa razy. */
const inFlight = new Set<string>();

export const repairShopRepairEvent = defineEvent<RepairShopRepairPayload, RepairShopRepairResult>({
  name: 'repairshop:repair',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    // Jak zakupy i klinika: w walce gracz nie oddaje rzeczy do naprawy.
    await refuseInCombat(deps.ctx.prisma, campaignId, user);
    const selected = payload?.items;
    if (
      !Array.isArray(selected) ||
      selected.length > 32 ||
      !selected.every((id) => typeof id === 'string')
    ) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const expectTotal = payload?.expectTotal;
    if (typeof expectTotal !== 'number' || !Number.isInteger(expectTotal)) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const visit = await requireVisit(deps, campaignId, user, payload);
    if (inFlight.has(visit.client.id)) throw new RealtimeError('REPAIR_SHOP_BUSY');
    inFlight.add(visit.client.id);
    try {
      return await repair(deps, campaignId, user, visit, selected, expectTotal);
    } finally {
      inFlight.delete(visit.client.id);
    }
  },
});

function billLine(item: CpredRepairShopItem): string {
  return `${item.label} (${item.state}) — ${item.skillName} PT ${item.dv} · ${formatEddies(item.price)} ed`;
}

async function repair(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  visit: RepairVisit,
  selected: string[],
  expectTotal: number,
): Promise<RepairShopRepairResult> {
  const prisma = deps.ctx.prisma;
  const billed = cpredRepairShopBill(await offerFor(deps, campaignId, visit), selected);
  if (!billed.ok) throw new RealtimeError(billed.error);
  const { bill } = billed;
  if (bill.total !== expectTotal) throw new RealtimeError('QUOTE_CHANGED');
  if (visit.clientData.eddies < bill.total) throw new RealtimeError('NOT_ENOUGH_EDDIES');

  const gmRow = await campaignGmUser(prisma, campaignId);
  if (!gmRow) throw new RealtimeError('REPAIR_SHOP_CLOSED');
  const gm = toSessionUser(gmRow);
  const techName = tokenTableName(visit.techToken, visit.techToken.name);

  // Zapłata z góry; zwrot tylko za rzecz, przy której technik się podda.
  const label = `${LEDGER_KIND_LABELS.repair} u: ${techName}`;
  const paid = await applyBalance(
    deps,
    campaignId,
    visit.client,
    visit.clientData,
    { kind: 'repair', amount: -bill.total, label, counterpartyId: visit.tech.id },
    user.id,
  );
  await applyBalance(
    deps,
    campaignId,
    visit.tech,
    visit.techData,
    {
      kind: 'repair',
      amount: bill.total,
      label: `od: ${visit.client.name}`,
      counterpartyId: visit.client.id,
    },
    user.id,
  );
  await postEconomyCard(
    deps,
    campaignId,
    user,
    {
      title: `${LEDGER_KIND_LABELS.repair} — ${techName}`,
      lines: [
        ledgerLine(visit.client.name, label, -bill.total, paid.eddies),
        ...bill.items.map(billLine),
      ],
      summary: `Fachowiec poprawia do skutku — najwyżej ${CPRED_REPAIR_SHOP_ATTEMPTS} podejść na rzecz, potem zwrot.`,
    },
    [user.id, visit.client.ownerId],
  );

  const gaveUp: CpredRepairShopItem[] = [];
  for (const item of bill.items) {
    const request: CpredRollRequest = {
      kind: 'repair',
      repairTarget:
        item.kind === 'armor'
          ? { kind: 'armor', characterId: visit.client.id, armorRowId: item.targetId }
          : { kind: 'vehicle', vehicleId: item.targetId },
    };
    let done = false;
    for (let attempt = 0; attempt < CPRED_REPAIR_SHOP_ATTEMPTS && !done; attempt += 1) {
      let messageId: number;
      try {
        ({ messageId } = await performCharacterRoll(deps, {
          campaignId,
          user: gm,
          sceneId: visit.scene.id,
          payload: { characterId: visit.tech.id, request, visibility: 'public' },
        }));
      } catch (error) {
        // Planer odmówił (rzecz zniknęła, auto sprzedane) — pieniądze już
        // poszły, więc ta rzecz idzie do zwrotu zamiast wywracać zlecenie.
        deps.log.warn({ err: error, item: item.id }, 'repairshop roll refused');
        break;
      }
      const card = await prisma.chatMessage.findUnique({ where: { id: messageId } });
      const result = card?.payload ? (JSON.parse(card.payload) as RollResult) : null;
      // Brak skutku (rzecz zniknęła z karty w trakcie) też kończy pracę.
      done = result?.outcome?.success !== false;
    }
    if (!done) gaveUp.push(item);
  }

  const refunded = gaveUp.reduce((sum, item) => sum + item.price, 0);
  if (refunded > 0) {
    const [client, tech] = await Promise.all([
      prisma.character.findUnique({ where: { id: visit.client.id } }),
      prisma.character.findUnique({ where: { id: visit.tech.id } }),
    ]);
    if (client && tech) {
      const back = await applyBalance(
        deps,
        campaignId,
        client,
        parseCharacterData(client.data, deps.ctx.cpred),
        {
          kind: 'repair',
          amount: refunded,
          label: `Zwrot u: ${techName}`,
          counterpartyId: tech.id,
        },
        user.id,
      );
      await applyBalance(
        deps,
        campaignId,
        tech,
        parseCharacterData(tech.data, deps.ctx.cpred),
        {
          kind: 'repair',
          amount: -refunded,
          label: `zwrot dla: ${client.name}`,
          counterpartyId: client.id,
        },
        user.id,
      );
      await postEconomyCard(
        deps,
        campaignId,
        user,
        {
          title: `${LEDGER_KIND_LABELS.repair} — ${techName} się poddaje`,
          lines: [
            ledgerLine(client.name, `Zwrot u: ${techName}`, refunded, back.eddies),
            ...gaveUp.map(
              (item) => `${item.label} — ${CPRED_REPAIR_SHOP_ATTEMPTS} nieudanych podejść`,
            ),
          ],
        },
        [user.id, visit.client.ownerId],
      );
    }
  }
  return { total: bill.total, gaveUp: gaveUp.map((item) => item.id), refunded };
}
