import type {
  CpredCharacterData,
  CpredOutsideHands,
  ExchangeCounterpartView,
  ExchangeCounterpartsPayload,
  ExchangeCounterpartsResult,
  SessionUser,
} from '@vtt/shared';
import {
  CPRED_MELEE_REACH_M,
  ROLE_GM,
  characterDataIsCreature,
  compareExchangeCounterparts,
  cpredHasKey,
  cpredBodyChipViews,
  cpredInventoryView,
  exchangeOptionsFor,
  parseCharacterData,
  tokenTableName,
} from '@vtt/shared';
import type { Character } from '../generated/prisma/client.js';
import { defineEvent } from './registry.js';
import { refuseAnimalCard } from './animal-guard.js';
import { outsideHandsOf } from './weapons/rows.js';
import { requireCampaignId } from './combat.js';
import {
  closestMetres,
  metresBetweenPlaced,
  reachSceneOf,
  requireOwnCharacter,
  searchableBody,
  tokensOf,
  type PlacedToken,
} from './inventory.js';
import { merchantsOfCampaign, shopCatalogFor, type ShopCatalog } from './merchant.js';
import { fieldCutViewsFor, isHarvestBody, sceneInCombat } from './field-harvest.js';
import { netDevicesOfToken } from './net-control.js';
import { concealedFrom, concealmentFor, requireCampaignToken } from './tokens.js';
import { teamCardsWhere } from './team-cards.js';

/**
 * `exchange:counterparts` (etap 46a) — z kim mogę teraz coś wymienić.
 *
 * Jedna lista zamiast dwóch (`inventory:sources` z 38b i `trade:partners`
 * z 38c) i jedna reguła rodzaju (`exchangeOptionsFor`): kolega to handel,
 * ciało to łup, handlarz to sklep, a MG ma do tego tryb MG. Warunki zostają
 * te same, co w obu starych listach — zasięg ramienia `CPRED_MELEE_REACH_M`,
 * ukryte figury nie istnieją dla gracza, id karty NPC-a jedzie tylko do MG
 * (#40) — bo odmowy przy wykonaniu (`inventory:take`, `trade:invite`,
 * `merchant:deal`) stoją na nich dalej.
 *
 * Różnica jest jedna: **sklep przy figurze widać także z daleka**, wyszarzony
 * „Za daleko” — gracz ma wiedzieć, że do baru trzeba podejść (E2E 46a.9).
 * Między sesjami nie ma mapy: zostaje drużyna i sklepy oznaczone przez MG.
 */

/** Ile pozycji niesie lista — tyle, ile mieści się w rozwijanym nagłówku okna. */
const COUNTERPARTS_MAX = 24;

function isGmUser(user: SessionUser): boolean {
  return user.role === ROLE_GM;
}

export const exchangeCounterpartsEvent = defineEvent<
  ExchangeCounterpartsPayload,
  ExchangeCounterpartsResult
>({
  name: 'exchange:counterparts',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const prisma = deps.ctx.prisma;
    const isGm = isGmUser(user);
    const atTable = isGm || socket.data.atTable === true;
    const reachScene = reachSceneOf(socket.data);
    const anchor = await requireOwnCharacter(prisma, campaignId, user, payload?.characterId);
    // Etap 83c1: pies niczego nie nosi, nie handluje i nie wycina chromu.
    refuseAnimalCard(deps.ctx.cpred, anchor, 'gear');
    // Kto prowadzi kartę: gracz swoją, MG — NPC-a. Z kartą, którą prowadzę
    // sam, nie ma z kim handlować (`SAME_OPERATOR` w `trade:invite`).
    const operates = (card: Character) => (card.ownerId === null ? isGm : card.ownerId === user.id);

    const targets = await prisma.character.findMany({
      where: {
        AND: [
          { campaignId, id: { not: anchor.id } },
          await teamCardsWhere(prisma, campaignId, user),
        ],
      },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });

    const merchants = await merchantsOfCampaign(deps, campaignId);
    const found = new Map<string, ExchangeCounterpartView>();
    const add = (view: ExchangeCounterpartView) => {
      const known = found.get(view.key);
      if (known && (known.metres ?? Infinity) <= (view.metres ?? Infinity)) return;
      found.set(view.key, view);
    };

    /* ----- Figury na scenach, na których stoję ----- */

    const listedCards = new Set<string>();
    const anchorData = parseCharacterData(anchor.data, deps.ctx.cpred);
    const concealments = new Map<string, Awaited<ReturnType<typeof concealmentFor>>>();
    const concealedFor = async (placed: PlacedToken): Promise<boolean> => {
      let concealment = concealments.get(placed.scene.id);
      if (!concealment) {
        concealment = await concealmentFor(prisma, placed.scene, user);
        concealments.set(placed.scene.id, concealment);
      }
      return concealedFrom(placed.token, placed.scene, concealment, null, user.id);
    };
    if (atTable) {
      // Tylko scena, którą oglądam: postać zostawia figury na starych scenach,
      // a lista nie może zdradzać, kto i jaki sklep stoi gdzie indziej ani jak
      // daleko (28.11 — w klinice gracz widział „U Piotra · 4 m” i apteczkę).
      const viewed = reachScene;
      const mine = (await tokensOf(prisma, anchor.id)).filter((stand) => stand.scene.id === viewed);
      const candidates = new Map<string, PlacedToken>();
      for (const stand of mine) {
        const neighbours = await prisma.token.findMany({
          where: {
            sceneId: stand.scene.id,
            characterId: { not: null },
            id: { not: stand.token.id },
          },
        });
        for (const token of neighbours) candidates.set(token.id, { token, scene: stand.scene });
      }
      // Figura wskazana z menu żetonu — u MG także spoza moich scen.
      if (typeof payload?.tokenId === 'string' && payload.tokenId.length > 0) {
        const { token, scene } = await requireCampaignToken(prisma, campaignId, payload.tokenId);
        candidates.set(token.id, { token, scene });
      }

      // Najbliższa figura każdej karty (umowa `ekwipunek`: karta potrafi stać
      // dwiema figurami, a serwer mierzy zasięg po najbliższej parze).
      // Wyjątek: figura wskazana klikiem zawsze mówi za swoją kartę. Postać gracza
      // stoi zwykle na kilku scenach, a stan (Ogłuszony, Pochwycony) jest naklejką
      // **figury** — najbliższa para ze starej sceny dawała handel zamiast łupu,
      // a klient, szukając wpisu po id klikniętej figury, nie znajdował nic (31.10).
      const pointed = typeof payload?.tokenId === 'string' ? payload.tokenId : null;
      const nearest = new Map<string, { placed: PlacedToken; metres: number | null }>();
      for (const placed of candidates.values()) {
        const characterId = placed.token.characterId;
        if (!characterId || characterId === anchor.id) continue;
        if (!isGm && placed.token.hidden) continue;
        const distances = mine
          .filter((stand) => stand.scene.id === placed.scene.id)
          .map((stand) => metresBetweenPlaced(stand, placed));
        const metres = distances.length > 0 ? Math.min(...distances) : null;
        const known = nearest.get(characterId);
        if (known && known.placed.token.id === pointed) continue;
        if (
          known &&
          placed.token.id !== pointed &&
          (known.metres ?? Infinity) <= (metres ?? Infinity)
        ) {
          continue;
        }
        nearest.set(characterId, { placed, metres });
      }

      // Granaty spoza limitu rąk — katalog kampanii czytany raz na żądanie,
      // dopiero gdy któraś karta pokazuje zawartość (znaczek „w rękach” na
      // kaflu, 03.11.2026). Wynik nie zależy od karty, tylko od katalogu.
      let grenades: Promise<CpredOutsideHands> | null = null;
      let catalog: ShopCatalog | undefined;
      const skillNameOf = (id: string) =>
        deps.ctx.cpred.skills.find((skill) => skill.id === id)?.name;
      const itemsOf = async (data: CpredCharacterData) =>
        cpredInventoryView(
          data,
          data.weapons.some((row) => row.compendiumId)
            ? await (grenades ??= outsideHandsOf(deps, campaignId, data))
            : undefined,
        );

      for (const [characterId, { placed, metres }] of nearest) {
        const card = await prisma.character.findUnique({ where: { id: characterId } });
        if (!card || card.campaignId !== campaignId) continue;
        const data = parseCharacterData(card.data, deps.ctx.cpred);
        // Etap 83c1: pies niczego nie nosi — z nim nie ma handlu ani łupu.
        if (data.creature) continue;
        const merchant = merchants.get(card.id) ?? null;
        const token = placed.token;
        const container = data.container;
        // Pojemnik pod mgłą albo za ścianą gracz omija tak samo jak każdą figurę
        // (`concealedFrom`) — stoi obok, ale go nie widzi, więc go nie ma.
        if (container && !isGm && (await concealedFor(placed))) continue;
        const options = exchangeOptionsFor({
          isGm,
          anchorOwnerId: anchor.ownerId,
          ownerId: card.ownerId,
          searchable: searchableBody(token, data, deps.ctx.statuses.list),
          merchant: merchant ? { closed: merchant.closed } : null,
          container: container ? { lock: container.lock } : null,
        });
        const looted = options.some((option) => option.kind === 'loot');
        const items =
          looted || (container && (container.lock === 'open' || isGm)) ? await itemsOf(data) : [];
        // Etap 79h2 (G13): schowka w ciele przeszukanie nie widzi nigdy — MG tak
        // (znaczek „w schowku” niesie widok). Czipy z Gniazd ciała NPC-a bierze
        // każdy (s. 226), więc stoją w łupie jak rzeczy.
        const lootItems = looted
          ? [
              ...(isGm ? items : items.filter((item) => item.stash === undefined)),
              ...(card.ownerId === null && card.heldOwnerId === null
                ? cpredBodyChipViews(data, skillNameOf)
                : []),
            ]
          : items;
        // Etap 80: chrom ciała NPC-a do wycięcia w terenie — lista liczona dla
        // postaci, która patrzy (jej nieudana próba wyszarza „Wytnij”).
        const chrome =
          looted && isHarvestBody(deps, token, card, data)
            ? fieldCutViewsFor(
                deps,
                data,
                anchor.id,
                await sceneInCombat(prisma, placed.scene.id),
                (catalog ??= await shopCatalogFor(deps, campaignId)).entryOf,
              )
            : [];
        // Wyłączony dron albo zniszczona wieżyczka to nie ciało (zaległość 14.11, pkt 5).
        const device =
          options.some((option) => option.kind === 'loot') &&
          (await netDevicesOfToken(prisma, campaignId, token.id)).length > 0;
        const far = metres === null || metres > CPRED_MELEE_REACH_M;
        const tableName =
          card.ownerId !== null ? card.name : isGm ? token.name : tokenTableName(token, token.name);
        for (const option of options) {
          if (option.kind === 'trade' && operates(card)) continue;
          // Gracz nie dostaje handlu ani łupu poza zasięgiem — jak w starych
          // listach; sklep przy figurze widać wyszarzony.
          if (
            !isGm &&
            far &&
            (option.kind === 'trade' || option.kind === 'loot' || option.kind === 'container')
          )
            continue;
          const shop = option.kind === 'merchant' && merchant;
          const unavailable =
            option.unavailable ??
            (far && (option.kind === 'trade' || (shop && merchant.settings.access === 'reach'))
              ? 'OUT_OF_REACH'
              : undefined);
          add({
            kind: option.kind,
            key: shop ? `merchant:${merchant.row.id}` : `${option.kind}:${token.id}`,
            name: shop ? merchant.name : tableName,
            ...(metres === null ? {} : { metres }),
            tokenId: token.id,
            ...(shop ? { merchantId: merchant.row.id } : {}),
            ...(isGm || card.ownerId !== null ? { characterId: card.id } : {}),
            ...(unavailable ? { unavailable } : {}),
            ...(option.kind === 'loot'
              ? {
                  items: lootItems,
                  eddies: data.eddies,
                  ...(device ? { device: true } : {}),
                  ...(chrome.length > 0 ? { chrome } : {}),
                }
              : {}),
            // Zawartość pojemnika jedzie wyłącznie otwartego (decyzja MG 14);
            // MG widzi ją zawsze — to jego skrzynia.
            ...(option.kind === 'container' && container
              ? {
                  lock: container.lock,
                  ...(container.lock === 'open' || isGm ? { items, eddies: data.eddies } : {}),
                  ...(container.lock === 'locked'
                    ? {
                        lockSkills: [...container.skills],
                        ...(container.tried.includes(anchor.id) ? { lockTried: true } : {}),
                        ...(cpredHasKey(anchorData, container.keyId) ? { hasKey: true } : {}),
                      }
                    : {}),
                }
              : {}),
          });
        }
        listedCards.add(card.id);
      }
    }

    /* ----- Drużyna poza wspólną sceną ----- */

    // Karty graczy, z którymi nie stoję na żadnej wspólnej scenie — warunku
    // zasięgu wtedy nie ma (przerwa między scenami, jak przy przekazaniu z 38b).
    // MG handluje NPC-em wyłącznie z graczami, nigdy za gracza.
    if (!isGm || anchor.ownerId === null) {
      const players = await prisma.character.findMany({
        where: { campaignId, ownerId: { not: null }, id: { not: anchor.id } },
        orderBy: { name: 'asc' },
      });
      for (const card of players) {
        if (listedCards.has(card.id) || operates(card)) continue;
        if (characterDataIsCreature(card.data)) continue;
        // Odległość tylko z oglądanej sceny — a kto na niej stoi, jest już na
        // liście z figur; reszta drużyny to przerwa między scenami, bez metrów.
        const metres = await closestMetres(prisma, anchor.id, card.id, reachScene);
        if (metres !== null && atTable) continue;
        add({
          kind: 'trade',
          key: `trade:card:${card.id}`,
          name: card.name,
          characterId: card.id,
          ...(metres !== null && metres > CPRED_MELEE_REACH_M
            ? { metres, unavailable: 'OUT_OF_REACH' as const }
            : {}),
        });
      }
    }

    /* ----- Sklepy zdalne i sklepy „między sesjami” ----- */

    for (const merchant of merchants.values()) {
      if (merchant.card.id === anchor.id || found.has(`merchant:${merchant.row.id}`)) continue;
      const usable = atTable
        ? merchant.settings.access === 'remote'
        : merchant.settings.betweenSessions;
      if (!isGm && (!usable || merchant.closed !== null)) continue;
      if (isGm && merchant.closed !== null) continue;
      add({
        kind: 'merchant',
        key: `merchant:${merchant.row.id}`,
        name: merchant.name,
        merchantId: merchant.row.id,
        ...(isGm ? { characterId: merchant.card.id } : {}),
        ...(isGm && atTable && merchant.settings.access === 'reach'
          ? { unavailable: 'OUT_OF_REACH' as const }
          : {}),
      });
    }

    const counterparts = [...found.values()]
      .sort(compareExchangeCounterparts)
      .slice(0, COUNTERPARTS_MAX);
    return { counterparts, targets };
  },
});
