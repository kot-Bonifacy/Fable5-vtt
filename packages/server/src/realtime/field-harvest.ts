import type { InventoryMoveEntry, SessionUser } from '@vtt/shared';
import {
  CPRED_FIELD_CUT_SKILL_ID,
  CPRED_MELEE_REACH_M,
  ROLE_GM,
  cpredFieldCutApply,
  cpredFieldCutCheck,
  cpredFieldCutFailed,
  cpredFieldCutViews,
  mergeCharacterData,
  parseCharacterData,
  tokenTableName,
  type CompendiumEntry,
  type CpredCharacterData,
  type CpredFieldCutView,
} from '@vtt/shared';
import type { Character, Token } from '../generated/prisma/client.js';
import type { PrismaClient } from '../db.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { refuseAnimalCard } from './animal-guard.js';
import { requireCampaignId } from './combat.js';
import { emitCharacterUpsert, toCharacterView } from './character-io.js';
import { createCheckCall, type CheckFrame } from './checks.js';
import {
  findCampaignCharacter,
  inventoryActorName,
  metresBetweenPlaced,
  postInventoryCard,
  requireOwnCharacter,
  searchableBody,
  tokensOf,
} from './inventory.js';
import { requireCampaignToken } from './token-rows.js';
import { emitTokensOfCharacter } from './tokens/emit.js';
import { shopCatalogFor } from './merchant.js';

/**
 * Chrom wycięty w terenie (etap 80, decyzje MG z 09.12.2026) — „🔪 Wytnij”
 * w oknie Przeszukania. Zasady: `shared/systems/cpred/fieldharvest.ts`.
 *
 * Droga jest drogą Testu zamka pojemnika (46b): `chrome:cut` sprawdza ciało,
 * zasięg i walkę, a potem **wzywa** wycinającego do Testu WOLA + Koncentracja
 * o PT montażu. Gracz rzuca kubkiem z karty wezwania, a werdykt rozlicza
 * `settleFieldCut` z `rolls/called.ts` — adres ciała i wszczepu czyta się
 * wyłącznie z zapisanego wezwania (`fieldCut`), nigdy z żądania.
 */

export interface ChromeCutPayload {
  /** Karta wycinającego — gracz swoją, MG dowolną. */
  characterId: string;
  /** Figura ciała. */
  tokenId: string;
  /** Wiersz cyborgizacji ciała. */
  rowId: string;
}

export interface ChromeCutResult {
  /** Wezwanie do Testu — klient otwiera z niego kubek. */
  callMessageId: number;
}

/** Adres w zapisanym wezwaniu: ciało, wiersz i nazwa (do karty rzutu i zegara). */
export interface FieldCutAddress {
  tokenId: string;
  rowId: string;
  name: string;
}

export function isFieldCutAddress(value: unknown): value is FieldCutAddress {
  if (typeof value !== 'object' || value === null) return false;
  const address = value as Record<string, unknown>;
  return (
    typeof address.tokenId === 'string' &&
    typeof address.rowId === 'string' &&
    typeof address.name === 'string'
  );
}

/** Trwa walka na scenie ciała — wycina się dopiero po niej. */
export async function sceneInCombat(prisma: PrismaClient, sceneId: string): Promise<boolean> {
  return (await prisma.combat.count({ where: { sceneId } })) > 0;
}

/**
 * Ciało NPC-a do wycięcia — karta bez właściciela, która leży otworem
 * (to samo co Przeszukanie, `searchableBody`). Ciał graczy nikt nie patroszy.
 */
export function isHarvestBody(
  deps: RealtimeDeps,
  token: Token,
  card: Pick<Character, 'ownerId' | 'heldOwnerId'>,
  data: CpredCharacterData,
): boolean {
  return (
    card.ownerId === null &&
    card.heldOwnerId === null &&
    !data.container &&
    searchableBody(token, data, deps.ctx.statuses.list)
  );
}

/** Lista „Chrom w ciele” dla okna Przeszukania — tę samą liczy `chrome:cut`. */
export function fieldCutViewsFor(
  deps: RealtimeDeps,
  data: CpredCharacterData,
  cutterId: string,
  inCombat: boolean,
  entryOf: (id: string) => CompendiumEntry | undefined,
): CpredFieldCutView[] {
  return cpredFieldCutViews(data, cutterId, {
    inCombat,
    entryOf,
    skillName: (id) => deps.ctx.cpred.skills.find((skill) => skill.id === id)?.name,
  });
}

/** Otwarte wezwanie tej postaci do wycięcia z tego ciała — drugie „Wytnij” go nie dubluje. */
async function openCutCall(
  prisma: PrismaClient,
  campaignId: string,
  characterId: string,
  tokenId: string,
): Promise<number | null> {
  const rows = await prisma.chatMessage.findMany({
    where: { campaignId, kind: 'check' },
    select: { id: true, payload: true },
    orderBy: { id: 'desc' },
    take: 50,
  });
  for (const row of rows) {
    if (!row.payload) continue;
    const entry = JSON.parse(row.payload) as {
      characterId?: string;
      resolved?: unknown;
      cancelled?: unknown;
      system?: { fieldCut?: { tokenId?: string } };
    };
    if (entry.characterId !== characterId || entry.system?.fieldCut?.tokenId !== tokenId) continue;
    if (entry.resolved === undefined && entry.cancelled === undefined) return row.id;
  }
  return null;
}

export const chromeCutEvent = defineEvent<ChromeCutPayload, ChromeCutResult>({
  name: 'chrome:cut',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const prisma = deps.ctx.prisma;
    const cutter = await requireOwnCharacter(prisma, campaignId, user, payload?.characterId);
    // Etap 83c1: pies niczego nie nosi, nie handluje i nie wycina chromu.
    refuseAnimalCard(deps.ctx.cpred, cutter, 'chrome');
    const { token, scene } = await requireCampaignToken(prisma, campaignId, payload?.tokenId);
    if (user.role !== ROLE_GM && token.hidden) throw new RealtimeError('TOKEN_NOT_FOUND');
    if (!token.characterId || token.characterId === cutter.id) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const body = await findCampaignCharacter(prisma, campaignId, token.characterId);
    const data = parseCharacterData(body.data, deps.ctx.cpred);
    if (!isHarvestBody(deps, token, body, data)) throw new RealtimeError('STILL_STANDING');

    // Czynność przy ciele — jak Przeszukanie, bez furtki „brak wspólnej sceny”.
    const stands = (await tokensOf(prisma, cutter.id)).filter(
      (placed) => placed.scene.id === scene.id,
    );
    if (stands.length === 0) throw new RealtimeError('NOT_ON_SCENE');
    const metres = Math.min(...stands.map((stand) => metresBetweenPlaced(stand, { token, scene })));
    if (metres > CPRED_MELEE_REACH_M) throw new RealtimeError('OUT_OF_REACH');

    const catalog = await shopCatalogFor(deps, campaignId);
    const checked = cpredFieldCutCheck(data, String(payload?.rowId ?? ''), cutter.id, {
      inCombat: await sceneInCombat(prisma, scene.id),
      entryOf: catalog.entryOf,
      skillName: (id) => deps.ctx.cpred.skills.find((skill) => skill.id === id)?.name,
    });
    if (!checked.ok) throw new RealtimeError(checked.error);

    const pending = await openCutCall(prisma, campaignId, cutter.id, token.id);
    if (pending !== null) return { callMessageId: pending };

    const bodyName = tokenTableName(token, token.name);
    const frame: CheckFrame = { dv: checked.view.dv, modifier: 0, visibility: 'public' };
    const created = await createCheckCall(deps, {
      campaignId,
      user,
      characterId: cutter.id,
      request: { kind: 'skill', skillId: CPRED_FIELD_CUT_SKILL_ID },
      frame,
      prompt: `Wycięcie chromu: ${checked.view.name} — ${bodyName}`,
      fieldCut: { tokenId: token.id, rowId: checked.view.rowId, name: checked.view.name },
      calledByName: bodyName,
    });
    return { callMessageId: created.messageId };
  },
});

/**
 * Rozliczenie Testu wycięcia — woła je rzut na wezwanie z `fieldCut`. Zdany:
 * wiersz schodzi z ciała, a do Wyposażenia wycinającego trafia brudna sztuka
 * (karta łupu na czacie). Niezdany: ciało zapamiętuje tę postać. Ciało, które
 * w międzyczasie wstało, zniknęło albo straciło ten wszczep — nic się nie dzieje.
 */
export async function settleFieldCut(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  address: FieldCutAddress,
  cutterId: string,
  success: boolean,
): Promise<void> {
  const prisma = deps.ctx.prisma;
  const token = await prisma.token.findUnique({
    where: { id: address.tokenId },
    include: { scene: true },
  });
  if (!token?.characterId || token.scene.campaignId !== campaignId) return;
  const body = await prisma.character.findUnique({ where: { id: token.characterId } });
  const cutter = await prisma.character.findUnique({ where: { id: cutterId } });
  if (!body || !cutter || cutter.campaignId !== campaignId) return;
  const bodyData = parseCharacterData(body.data, deps.ctx.cpred);
  if (!isHarvestBody(deps, token, body, bodyData)) return;

  if (!success) {
    await saveCard(deps, campaignId, body, cpredFieldCutFailed(bodyData, cutterId));
    return;
  }
  const cutterData = parseCharacterData(cutter.data, deps.ctx.cpred);
  const applied = cpredFieldCutApply(
    bodyData,
    cutterData,
    address.rowId,
    (id) => deps.ctx.cpred.skills.find((skill) => skill.id === id)?.name,
    () => Math.random().toString(36).slice(2, 10),
  );
  if (!applied.ok) return;
  // Normalizacja ciała: broń wbudowana wraca do broni, schowek wypada do łupu.
  await saveCard(
    deps,
    campaignId,
    body,
    mergeCharacterData(applied.body, { cyberware: applied.body.cyberware }),
  );
  await saveCard(deps, campaignId, cutter, applied.cutter);

  const bodyName = tokenTableName(token, token.name);
  const entry: InventoryMoveEntry = {
    kind: 'take',
    fromCharacterId: body.id,
    fromName: bodyName,
    toCharacterId: cutter.id,
    toName: cutter.name,
    toOwnerId: cutter.ownerId,
    actorName: inventoryActorName(user, cutter),
    lines: [`${applied.name} (brudny chrom — do oczyszczenia u Medyka)`],
    note: 'wycięte z ciała w terenie',
    system: {},
    resolution: { kind: 'accepted', byName: inventoryActorName(user, cutter) },
  };
  await postInventoryCard(deps, campaignId, user, entry, [cutter.ownerId], null);
}

async function saveCard(
  deps: RealtimeDeps,
  campaignId: string,
  card: Character,
  data: CpredCharacterData,
): Promise<void> {
  const saved = await deps.ctx.prisma.character.update({
    where: { id: card.id },
    data: { data: JSON.stringify(data) },
  });
  await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
  await emitTokensOfCharacter(deps, campaignId, saved);
}
