import type {
  CatalogShoppingBroadcast,
  CompendiumEntry,
  CpredMerchantAssortment,
  CatalogShoppingPayload,
  CpredCharacterData,
  CpredItemRef,
  CpredMerchantBuyLine,
  CpredPriceContext,
  InventoryMoveEntry,
  MerchantAnimalOfferView,
  MerchantAnimalPayload,
  MerchantClosedReason,
  MerchantConfigPayload,
  MerchantConfigResult,
  MerchantDealPayload,
  MerchantDealResult,
  MerchantGoneBroadcast,
  MerchantListItem,
  MerchantListResult,
  MerchantRowOverlays,
  MerchantRowPayload,
  MerchantSettings,
  MerchantShelfRowView,
  MerchantShopsBroadcast,
  MerchantUpdateBroadcast,
  MerchantView,
  MerchantViewPayload,
  MerchantViewResult,
  PurchasedRow,
  SessionUser,
  VehicleEntry,
  VehicleUpgradeEntry,
  AnimalEntry,
  CpredAnimalForSale,
  ShopTier,
  TokenCondition,
} from '@vtt/shared';
import {
  CPRED_MELEE_REACH_M,
  INVENTORY_ITEMS_MAX,
  ROLE_GM,
  cpredAssortmentCovers,
  cpredAssortmentOffers,
  cpredAssortmentVehicleUpgrades,
  CPRED_ANIMAL_STOCK_MAX,
  cpredAnimalOnCounter,
  cpredAnimalQuote,
  isCpredAnimalPrice,
  isCreatureTemperament,
  readCpredAnimalStock,
  cpredAssortmentVehicles,
  cpredMerchantRepairsVehicles,
  cpredVehicleModelDetail,
  cpredVehicleQuote,
  cpredItemLine,
  cpredMerchantDeal,
  cpredMerchantShelf,
  cpredSheetHpMax,
  CPRED_HAGGLE_SKILL_ID,
  CPRED_OPERATOR_ABILITY,
  cpredCounterBonus,
  cpredDebtDue,
  cpredEffectiveStats,
  cpredMerchantSaleCut,
  cpredRoleAbilityRank,
  cpredSkillLevel,
  entryPrice,
  formatEddies,
  isCatalogShopping,
  isCpredItemList,
  isMerchantAccess,
  merchantClosedReason,
  merchantRowKey,
  mergeCharacterData,
  parseCharacterData,
  pruneMerchantRows,
  readCatalogShopping,
  readCpredAssortmentPatch,
  readCpredMerchantAssortment,
  readMerchantRowOverlay,
  readMerchantRows,
  readMerchantSettingsPatch,
  tokenCondition,
  tokenTableName,
} from '@vtt/shared';
import { randomBytes } from 'node:crypto';
import type { Character, Merchant, Prisma } from '../generated/prisma/client.js';
import type { PrismaClient } from '../db.js';
import { stockedPortraitUrls, usedPortraitUrls } from '../portraits.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { refuseAnimalCard } from './animal-guard.js';
import { refuseInCombat } from './combat-lock.js';
import { sheetIsContainer } from '../sheets.js';
import { requireCampaignId } from './combat.js';
import { emitCharacterUpsert, toCharacterView } from './character-io.js';
import { fetchCustomEntries } from './compendium.js';
import { applyBalance } from './economy.js';
import { campaignGameTime } from './gametime.js';
import { campaignShopTierOverrides } from './shop.js';
import {
  conditionsOf,
  findCampaignCharacter,
  metresBetweenPlaced,
  postInventoryCard,
  readItemRefs,
  requireOwnCharacter,
  searchableCondition,
  type PlacedToken,
} from './inventory.js';
import {
  isWatchingMerchant,
  setMerchantCardRefresher,
  unwatchMerchant,
  watchMerchant,
} from './merchant-watch.js';
import { campaignMemberSockets, campaignRoom } from './state.js';
import { emitTokensOfCharacter } from './tokens.js';

/**
 * Handlarze (etap 46a, wzór: *Merchant* z Item Piles).
 *
 * Sklep to karta NPC-a z ustawieniami w tabeli `Merchant`; towarem jest jej
 * ekwipunek. Gracz kupuje i sprzedaje **od ręki**, gdy sklep jest otwarty —
 * bez zgody MG (decyzja 4), także w grze solo z botami. Ceny i przenoszenie
 * liczy czysta funkcja `cpredMerchantDeal`; ten plik pilnuje praw (kto widzi
 * półkę, zasięg, sesja), zapisu w jednej transakcji i rozsyłania.
 *
 * Trzy zasady, których pilnuje:
 *
 *  - **ukryty towar i id karty handlarza nie opuszczają serwera** — półka jest
 *    przycinana per widz (`merchantViewFor`), a uchwytem jest `Merchant.id`;
 *  - **dwa zakupy ostatniej sztuki dają jedną sprzedaż** — transakcje sklepów
 *    kampanii idą jedna po drugiej (`withCampaignLock`), a karty czyta się
 *    wewnątrz `$transaction`;
 *  - **klient wysyła sumę, którą pokazał** — inna suma po stronie serwera to
 *    `QUOTE_CHANGED` (wzór: `OFFER_STALE` z 38c), nigdy cicha zmiana ceny.
 */

/* ------------------------------------------------------------------ *
 * Odczyt sklepu
 * ------------------------------------------------------------------ */

type Db = PrismaClient | Prisma.TransactionClient;

function isGmUser(user: SessionUser): boolean {
  return user.role === ROLE_GM;
}

export function merchantSettingsOf(row: Merchant): MerchantSettings {
  return {
    sign: row.sign,
    open: row.open,
    access: isMerchantAccess(row.access) ? row.access : 'reach',
    betweenSessions: row.betweenSessions,
    priceMul: row.priceMul,
    buyBackPct: row.buyBackPct,
    cashInfinite: row.cashInfinite,
  };
}

/**
 * Katalog kampanii dla sklepów: własne wpisy MG wygrywają z plikami (ta sama
 * reguła co `campaignEntry`), cena to liczba z tabeli albo pasmo
 * (`entryPrice`), a poziom wpisu liczy się z nadpisaniami MG w kampanii.
 */
export interface ShopCatalog {
  entries: CompendiumEntry[];
  entryOf(id: string): CompendiumEntry | undefined;
  overrides: Record<string, ShopTier>;
  priceCtx: CpredPriceContext;
}

export async function shopCatalogFor(deps: RealtimeDeps, campaignId: string): Promise<ShopCatalog> {
  const custom = await fetchCustomEntries(deps.ctx.prisma, campaignId);
  const byId = new Map(custom.map((entry) => [entry.id, entry]));
  const entryOf = (id: string) => byId.get(id) ?? deps.ctx.compendium.entryById.get(id);
  const entries = [
    ...deps.ctx.compendium.entries.filter((entry) => !byId.has(entry.id)),
    ...custom,
  ];
  return {
    entries,
    entryOf,
    overrides: await campaignShopTierOverrides(deps.ctx.prisma, campaignId),
    priceCtx: {
      priceOf: (id) => {
        const entry = entryOf(id);
        return entry ? entryPrice(entry) : null;
      },
    },
  };
}

/** Ceny i — przy asortymencie — skup ograniczony do zakresu handlarza. */
interface MerchantPricing {
  ctx: CpredPriceContext;
  /** Wiersze z kompendium na półce; pusto bez asortymentu. */
  catalog: PurchasedRow[];
  /** Salon (etap 67): modele aut z zakresu „Pojazdy”; pusto bez tej kategorii. */
  vehicles: (VehicleEntry & { art: string })[];
  /** Warsztat (etap 68): ulepszenia z zakresu „Ulepszenia pojazdów”. */
  vehicleUpgrades: VehicleUpgradeEntry[];
  /** Wpis zwierzęcia z katalogu (etap 87) — gatunek i cena egzemplarza z lady. */
  animalEntryOf: (id: string) => AnimalEntry | undefined;
  /** Nadpisania poziomów — czy egzemplarz mieści się w poziomie „Zwierzęta”. */
  tiers: { overrides: Record<string, ShopTier> };
  /** Nazwa klasy modelu do wiersza „Supersamochód · 2 fotele…”. */
  classNameOf: (id: string | undefined) => string | undefined;
}

function merchantPricing(
  deps: RealtimeDeps,
  catalog: ShopCatalog,
  assortment: CpredMerchantAssortment | null,
): MerchantPricing {
  const classNameOf = (id: string | undefined) => (id ? catalog.entryOf(id)?.name : undefined);
  const animalEntryOf = (id: string) => {
    const entry = catalog.entryOf(id);
    return entry?.category === 'animal' ? entry : undefined;
  };
  if (!assortment) {
    return {
      ctx: catalog.priceCtx,
      catalog: [],
      vehicles: [],
      vehicleUpgrades: [],
      animalEntryOf,
      tiers: { overrides: catalog.overrides },
      classNameOf,
    };
  }
  const context = { overrides: catalog.overrides };
  return {
    vehicles: cpredAssortmentVehicles(catalog.entries, assortment, context),
    vehicleUpgrades: cpredAssortmentVehicleUpgrades(catalog.entries, assortment, context),
    animalEntryOf,
    tiers: context,
    classNameOf,
    ctx: {
      ...catalog.priceCtx,
      buysBack: (id) => {
        const entry = catalog.entryOf(id);
        return entry !== undefined && cpredAssortmentCovers(entry, assortment, context);
      },
    },
    catalog: cpredAssortmentOffers(catalog.entries, assortment, deps.ctx.compendium, context),
  };
}

async function placedTokens(db: Db, characterId: string): Promise<PlacedToken[]> {
  const rows = await db.token.findMany({ where: { characterId }, include: { scene: true } });
  return rows.map((row) => {
    const { scene, ...token } = row;
    return { token, scene };
  });
}

/** Sklep z kartą, figurami i stanem handlarza — wszystko, o co pytają zdarzenia. */
interface LoadedMerchant {
  row: Merchant;
  settings: MerchantSettings;
  overlays: MerchantRowOverlays;
  /** Asortyment z kompendium; `null` — półka to wyłącznie ekwipunek karty. */
  assortment: CpredMerchantAssortment | null;
  /** Zwierzęta na ladzie (etap 87) — egzemplarze, kupiony znika. */
  animals: CpredAnimalForSale[];
  card: Character;
  data: CpredCharacterData;
  placed: PlacedToken[];
  closed: MerchantClosedReason | null;
  /** Szyld albo nazwa figury przy stole (alias, umowa `czat`). */
  name: string;
  /** Etap 71e (FIX-14): cięcie skupu handlarza-Fixera w procentach (0 — nie jest Fixerem). */
  saleCut: number;
}

/**
 * Etap 71e (G20): druga strona targu przy ladzie — CHA + Handel + Znajomości
 * z karty handlarza (CHA efektywna, jak w każdym Teście).
 */
export function merchantCounterSide(
  deps: RealtimeDeps,
  data: CpredCharacterData,
): { cool: number; trading: number; operator: number } {
  return {
    cool: cpredEffectiveStats(data).cool,
    trading: cpredSkillLevel(data, CPRED_HAGGLE_SKILL_ID),
    operator: cpredRoleAbilityRank(data, deps.ctx.cpred, CPRED_OPERATOR_ABILITY) ?? 0,
  };
}

export function merchantCounterBonus(deps: RealtimeDeps, data: CpredCharacterData): number {
  return cpredCounterBonus(merchantCounterSide(deps, data));
}

/**
 * Stan handlarza: gorsze z tego, co mówią jego figury — a sklep zdalny bez
 * figury z samych punktów życia. Ta sama arytmetyka, którą łup rozstrzyga
 * „leży albo nie żyje”, więc martwy handlarz jest w tej samej chwili
 * zamkniętym sklepem i ciałem do przeszukania.
 */
function keeperCondition(
  deps: RealtimeDeps,
  data: CpredCharacterData,
  placed: PlacedToken[],
): TokenCondition {
  const conditions = conditionsOf(deps.ctx.statuses.list);
  if (placed.length === 0) {
    return tokenCondition(
      { statuses: [], hp: { current: data.hpCurrent, max: cpredSheetHpMax(data) } },
      conditions,
    );
  }
  const order: TokenCondition[] = ['ok', 'wounded', 'down', 'dead'];
  let worst: TokenCondition = 'ok';
  for (const stand of placed) {
    const condition = searchableCondition(stand.token, data, conditions);
    if (order.indexOf(condition) > order.indexOf(worst)) worst = condition;
  }
  return worst;
}

async function loadMerchant(
  deps: RealtimeDeps,
  row: Merchant,
  db: Db = deps.ctx.prisma,
): Promise<LoadedMerchant> {
  const card = await db.character.findUnique({ where: { id: row.characterId } });
  if (!card) throw new RealtimeError('MERCHANT_NOT_FOUND');
  const data = parseCharacterData(card.data, deps.ctx.cpred);
  const placed = await placedTokens(db, card.id);
  const settings = merchantSettingsOf(row);
  const figure = placed[0]?.token;
  return {
    row,
    settings,
    overlays: readMerchantRows(row.rows),
    assortment: readCpredMerchantAssortment(row.assortment),
    animals: readCpredAnimalStock(row.animals),
    card,
    data,
    placed,
    closed: merchantClosedReason(settings, keeperCondition(deps, data, placed)),
    name: settings.sign || (figure ? tokenTableName(figure, figure.name) : card.name),
    saleCut: cpredMerchantSaleCut(
      cpredRoleAbilityRank(data, deps.ctx.cpred, CPRED_OPERATOR_ABILITY),
    ),
  };
}

async function requireMerchantRow(
  db: Db,
  campaignId: string,
  merchantId: unknown,
): Promise<Merchant> {
  if (typeof merchantId !== 'string' || merchantId.length === 0) {
    throw new RealtimeError('BAD_REQUEST');
  }
  const row = await db.merchant.findUnique({ where: { id: merchantId } });
  // Sklep innej kampanii nie istnieje — ten sam kod co sklep, którego nie ma.
  if (!row || row.campaignId !== campaignId) throw new RealtimeError('MERCHANT_NOT_FOUND');
  return row;
}

/* ------------------------------------------------------------------ *
 * Kto widzi który sklep
 * ------------------------------------------------------------------ */

/** Co patrzący wie o sobie: rola, czy siedzi przy stole i gdzie stoją jego figury. */
interface Viewer {
  user: SessionUser;
  isGm: boolean;
  /** Gracz między sesjami siedzi w poczekalni (44c); MG zawsze przy stole. */
  atTable: boolean;
}

function viewerOf(socket: { data: { user: SessionUser; atTable?: boolean } }): Viewer {
  const user = socket.data.user;
  return { user, isGm: isGmUser(user), atTable: socket.data.atTable === true };
}

/** Sceny, na których stoją figury kart tego gracza. */
async function playerSceneIds(db: Db, campaignId: string, userId: string): Promise<Set<string>> {
  const tokens = await db.token.findMany({
    where: { character: { campaignId, ownerId: userId } },
    select: { sceneId: true },
  });
  return new Set(tokens.map((token) => token.sceneId));
}

/**
 * Czy gracz może otworzyć półkę. Między sesjami — wyłącznie sklep oznaczony
 * przez MG (decyzja 9, bez mapy i zasięgu). Przy stole: zdalny zawsze (zamknięty
 * pokaże „Zamknięte”), przy figurze — gdy handlarz stoi jawnie na scenie,
 * na której stoi któraś z figur gracza. Odmowa to `MERCHANT_NOT_FOUND`:
 * sklepu, do którego nie ma się dostępu, nie ma.
 */
async function mayOpenMerchant(db: Db, viewer: Viewer, merchant: LoadedMerchant): Promise<boolean> {
  if (viewer.isGm) return true;
  if (!viewer.atTable) return merchant.settings.betweenSessions;
  if (merchant.settings.access === 'remote') return true;
  const scenes = await playerSceneIds(db, merchant.row.campaignId, viewer.user.id);
  return merchant.placed.some((stand) => !stand.token.hidden && scenes.has(stand.scene.id));
}

/**
 * Odmowa dla zdarzeń gracza na konkretnym sklepie. Między sesjami sklep bez
 * znacznika MG mówi wprost `SESSION_NOT_RUNNING` (jak każde zdarzenie stołu
 * poza białą listą), reszta braku dostępu — `MERCHANT_NOT_FOUND`.
 */
async function requireMerchantAccess(
  db: Db,
  viewer: Viewer,
  merchant: LoadedMerchant,
): Promise<void> {
  if (!viewer.isGm && !viewer.atTable && !merchant.settings.betweenSessions) {
    throw new RealtimeError('SESSION_NOT_RUNNING');
  }
  if (!(await mayOpenMerchant(db, viewer, merchant))) {
    throw new RealtimeError('MERCHANT_NOT_FOUND');
  }
}

/** Pozycja doku: gracz przy stole widzi zdalne otwarte, między sesjami — oznaczone. */
function listedFor(viewer: Viewer, merchant: LoadedMerchant): boolean {
  if (viewer.isGm) return true;
  if (merchant.closed !== null) return false;
  if (!viewer.atTable) return merchant.settings.betweenSessions;
  return merchant.settings.access === 'remote';
}

function listItemFor(viewer: Viewer, merchant: LoadedMerchant): MerchantListItem {
  return {
    id: merchant.row.id,
    name: merchant.name,
    access: merchant.settings.access,
    ...(merchant.closed ? { closed: merchant.closed } : {}),
    betweenSessions: merchant.settings.betweenSessions,
    ...(viewer.isGm ? { open: merchant.settings.open, characterId: merchant.card.id } : {}),
  };
}

/**
 * Półka dla jednego patrzącego. Gracz nie dostaje ukrytych wierszy, wierszy
 * bez ceny, ceny wpisanej ręką ani id karty — składane jawnie pole po polu,
 * żeby nowe pole wiersza nie pojechało do gracza samo.
 */
export function merchantViewFor(
  merchant: LoadedMerchant,
  pricing: MerchantPricing,
  isGm: boolean,
): MerchantView {
  const rows: MerchantShelfRowView[] = cpredMerchantShelf(
    merchant.data,
    merchant.overlays,
    merchant.settings.priceMul,
    pricing.ctx,
    { forGm: isGm, catalog: pricing.catalog },
  ).map((row) => ({
    list: row.list,
    rowId: row.rowId,
    name: row.name,
    detail: row.detail,
    qty: row.qty,
    stackable: row.stackable,
    ...(row.compendiumId ? { compendiumId: row.compendiumId } : {}),
    ...(row.armorLocation ? { armorLocation: row.armorLocation } : {}),
    ...(row.coversHead ? { coversHead: true as const } : {}),
    ...(row.sp !== undefined ? { sp: row.sp } : {}),
    // Etap 80: odkupiony brudny chrom zostaje brudny (i za połowę) na półce.
    ...(row.dirty ? { dirty: true as const } : {}),
    ...(row.fittingPaid ? { fittingPaid: true as const } : {}),
    price: row.price,
    infinite: row.infinite,
    ...(isGm ? { hidden: row.hidden } : {}),
    ...(isGm && row.priceOverride !== undefined ? { priceOverride: row.priceOverride } : {}),
    ...(row.catalog ? { catalog: true as const } : {}),
  }));
  return {
    id: merchant.row.id,
    name: merchant.name,
    access: merchant.settings.access,
    ...(merchant.closed ? { closed: merchant.closed } : {}),
    betweenSessions: merchant.settings.betweenSessions,
    priceMul: merchant.settings.priceMul,
    buyBackPct: merchant.settings.buyBackPct,
    ...(merchant.saleCut > 0 ? { saleCut: merchant.saleCut } : {}),
    cash: merchant.settings.cashInfinite ? null : merchant.data.eddies,
    assortment: merchant.assortment,
    rows,
    vehicles: pricing.vehicles.flatMap((entry) => {
      const quote = cpredVehicleQuote(entry, { priceMul: merchant.settings.priceMul });
      if (!quote) return [];
      return [
        {
          entryId: entry.id,
          name: entry.name,
          art: entry.art,
          detail: cpredVehicleModelDetail(entry, pricing.classNameOf(entry.classId)),
          price: quote.listed,
        },
      ];
    }),
    vehicleUpgrades: pricing.vehicleUpgrades.flatMap((entry) => {
      const quote = cpredVehicleQuote(entry, { priceMul: merchant.settings.priceMul });
      if (!quote) return [];
      return [
        {
          entryId: entry.id,
          upgradeId: entry.upgradeId,
          name: entry.name,
          text: entry.description ?? '',
          price: quote.listed,
        },
      ];
    }),
    ...(cpredMerchantRepairsVehicles(merchant.assortment)
      ? { repairsVehicles: true as const }
      : {}),
    animals: animalOffersFor(merchant, pricing, isGm),
    ...(isGm ? { characterId: merchant.card.id, settings: merchant.settings } : {}),
  };
}

/**
 * Zwierzęta na ladzie (etap 87). Gracz dostaje tylko to, co handlarz może mu
 * sprzedać; MG widzi też egzemplarz ponad poziom „Zwierzęta” (`belowTier`),
 * żeby wiedzieć, czemu gracze go nie widzą.
 */
function animalOffersFor(
  merchant: LoadedMerchant,
  pricing: MerchantPricing,
  isGm: boolean,
): MerchantAnimalOfferView[] {
  return merchant.animals.flatMap((animal) => {
    const entry = pricing.animalEntryOf(animal.entryId);
    const quote = entry
      ? cpredAnimalQuote(entry, animal, { priceMul: merchant.settings.priceMul })
      : null;
    if (!entry || !quote) return [];
    const offered = cpredAnimalOnCounter(entry, merchant.assortment, pricing.tiers);
    if (!offered && !isGm) return [];
    return [
      {
        id: animal.id,
        entryId: entry.id,
        name: entry.name,
        species: entry.species,
        text: entry.description ?? '',
        temperament: animal.temperament,
        portraitUrl: animal.portraitUrl,
        price: quote.listed,
        ...(isGm && animal.price !== undefined ? { ownPrice: animal.price } : {}),
        ...(offered ? {} : { belowTier: true as const }),
      },
    ];
  });
}

/* ------------------------------------------------------------------ *
 * Rozsyłanie
 * ------------------------------------------------------------------ */

/**
 * Półka po zmianie — każdemu, kto ją ogląda, w jego własnym przycięciu. Kto
 * stracił prawo (MG zamknął sklep zdalny między sesjami, figura zniknęła
 * ze sceny), dostaje `merchant:gone`, a nie ostatnią półkę.
 */
export async function emitMerchantUpdate(
  deps: RealtimeDeps,
  campaignId: string,
  merchantId: string,
): Promise<void> {
  const sockets = (await campaignMemberSockets(deps.io, campaignId)).filter((socket) =>
    isWatchingMerchant(socket.id, merchantId),
  );
  if (sockets.length === 0) return;
  const row = await deps.ctx.prisma.merchant.findUnique({ where: { id: merchantId } });
  const merchant = row ? await loadMerchant(deps, row).catch(() => null) : null;
  const pricing = merchant
    ? merchantPricing(deps, await shopCatalogFor(deps, campaignId), merchant.assortment)
    : null;
  for (const socket of sockets) {
    const viewer = viewerOf(socket as never);
    if (!merchant || !(await mayOpenMerchant(deps.ctx.prisma, viewer, merchant))) {
      unwatchMerchant(socket.id, merchantId);
      const gone: MerchantGoneBroadcast = { merchantId };
      socket.emit('merchant:gone', gone);
      continue;
    }
    const payload: MerchantUpdateBroadcast = {
      merchant: merchantViewFor(merchant, pricing!, viewer.isGm),
    };
    socket.emit('merchant:update', payload);
  }
}

async function merchantListFor(deps: RealtimeDeps, campaignId: string, viewer: Viewer) {
  const rows = await deps.ctx.prisma.merchant.findMany({
    where: { campaignId },
    orderBy: { createdAt: 'asc' },
  });
  const list: MerchantListItem[] = [];
  for (const row of rows) {
    const merchant = await loadMerchant(deps, row).catch(() => null);
    if (merchant && listedFor(viewer, merchant)) list.push(listItemFor(viewer, merchant));
  }
  return list;
}

/** Lista sklepów dla doku — każdemu członkowi kampanii jego własna, po zmianie ustawień. */
export async function emitMerchantShops(deps: RealtimeDeps, campaignId: string): Promise<void> {
  for (const socket of await campaignMemberSockets(deps.io, campaignId)) {
    const viewer = viewerOf(socket as never);
    const payload: MerchantShopsBroadcast = {
      merchants: await merchantListFor(deps, campaignId, viewer),
    };
    socket.emit('merchant:shops', payload);
  }
}

// Zapis karty handlarza (towar dopisany przez MG, handel, łup) odświeża półkę,
// a dok sklepów — bo handlarz, który właśnie padł (PW na karcie), zamyka sklep
// zdalny i ten ma zniknąć z „Sklepy (N)” bez czekania na zmianę ustawień (46a2).
setMerchantCardRefresher(async (deps, campaignId, characterId) => {
  const row = await deps.ctx.prisma.merchant.findUnique({ where: { characterId } });
  if (!row || row.campaignId !== campaignId) return;
  await emitMerchantUpdate(deps, campaignId, row.id);
  await emitMerchantShops(deps, campaignId);
});

/* ------------------------------------------------------------------ *
 * Kolejka transakcji
 * ------------------------------------------------------------------ */

const campaignLocks = new Map<string, Promise<unknown>>();

/**
 * Transakcje sklepów jednej kampanii jedna po drugiej. SQLite i tak pisze
 * jednym pisarzem, ale dwie transakcje, które najpierw czytają, a potem chcą
 * pisać, potrafią się nawzajem zablokować (`SQLITE_BUSY`) — a „ostatnia
 * sztuka” ma się skończyć jedną sprzedażą i `OUT_OF_STOCK`, nie awarią. Skala
 * projektu (kilku graczy) nie odczuje kolejki.
 */
async function withCampaignLock<T>(campaignId: string, run: () => Promise<T>): Promise<T> {
  const previous = campaignLocks.get(campaignId) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(run);
  campaignLocks.set(campaignId, next);
  try {
    return await next;
  } finally {
    if (campaignLocks.get(campaignId) === next) campaignLocks.delete(campaignId);
  }
}

/* ------------------------------------------------------------------ *
 * merchant:list i merchant:view
 * ------------------------------------------------------------------ */

export const merchantListEvent = defineEvent<void, MerchantListResult>({
  name: 'merchant:list',
  handler: async ({ deps, socket }) => {
    const campaignId = requireCampaignId(socket.data);
    return { merchants: await merchantListFor(deps, campaignId, viewerOf(socket as never)) };
  },
});

export const merchantViewEvent = defineEvent<MerchantViewPayload, MerchantViewResult>({
  name: 'merchant:view',
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const row = await requireMerchantRow(deps.ctx.prisma, campaignId, payload?.merchantId);
    const merchant = await loadMerchant(deps, row);
    const viewer = viewerOf(socket as never);
    await requireMerchantAccess(deps.ctx.prisma, viewer, merchant);
    watchMerchant(socket.id, row.id);
    const pricing = merchantPricing(
      deps,
      await shopCatalogFor(deps, campaignId),
      merchant.assortment,
    );
    return { merchant: merchantViewFor(merchant, pricing, viewer.isGm) };
  },
});

/* ------------------------------------------------------------------ *
 * merchant:deal — „Zapłać”
 * ------------------------------------------------------------------ */

/** Najwięcej sztuk jednej pozycji koszyka — powyżej to literówka, nie zakup. */
const BUY_QTY_MAX = 999;

function readBuyLines(raw: unknown): CpredMerchantBuyLine[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > INVENTORY_ITEMS_MAX) {
    throw new RealtimeError('BAD_REQUEST');
  }
  return raw.map((entry) => {
    const line = entry as Record<string, unknown> | null;
    if (typeof line !== 'object' || line === null) throw new RealtimeError('BAD_REQUEST');
    if (!isCpredItemList(line.list)) throw new RealtimeError('BAD_REQUEST');
    if (typeof line.rowId !== 'string' || line.rowId.length === 0) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const qty = line.qty;
    if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1 || qty > BUY_QTY_MAX) {
      throw new RealtimeError('BAD_QTY');
    }
    return { list: line.list, rowId: line.rowId, qty };
  });
}

/** Najmniejsza odległość figur kupującego i handlarza na wspólnej scenie; `null` — brak sceny. */
function closestBetween(a: PlacedToken[], b: PlacedToken[]): number | null {
  let best: number | null = null;
  for (const left of a) {
    for (const right of b) {
      if (left.scene.id !== right.scene.id) continue;
      const metres = metresBetweenPlaced(left, right);
      if (best === null || metres < best) best = metres;
    }
  }
  return best;
}

/** Linijki jednej strony transakcji; pusta strona mówi to wprost. */
function dealLines(items: string[], eddies: number): string[] {
  const lines = [...items];
  if (eddies > 0) lines.push(`Gotówka: ${formatEddies(eddies)} ed`);
  return lines.length > 0 ? lines : ['nic'];
}

export const merchantDealEvent = defineEvent<MerchantDealPayload, MerchantDealResult>({
  name: 'merchant:deal',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const prisma = deps.ctx.prisma;
    const viewer = viewerOf(socket as never);
    const buyer = await requireOwnCharacter(prisma, campaignId, user, payload?.characterId);
    // Etap 83c1: pies niczego nie nosi, nie handluje i nie wycina chromu.
    refuseAnimalCard(deps.ctx.cpred, buyer, 'gear');
    // 21.10.2026 (zlecenie MG): w walce gracz nie handluje.
    await refuseInCombat(prisma, campaignId, user);
    const buy = readBuyLines(payload?.buy);
    const sell: CpredItemRef[] = readItemRefs(payload?.sell ?? [], true);
    const expectTotal = payload?.expectTotal;
    if (typeof expectTotal !== 'number' || !Number.isInteger(expectTotal)) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const catalog = await shopCatalogFor(deps, campaignId);
    // Etap 71e (G23): termin raty liczy się od tej chwili zegara świata.
    const nowMinutes = (await campaignGameTime(prisma, campaignId)).minutes;

    const outcome = await withCampaignLock(campaignId, () =>
      prisma.$transaction(async (tx) => {
        const row = await requireMerchantRow(tx, campaignId, payload?.merchantId);
        if (row.characterId === buyer.id) throw new RealtimeError('BAD_REQUEST');
        const merchant = await loadMerchant(deps, row, tx);
        await requireMerchantAccess(tx, viewer, merchant);
        if (merchant.closed) throw new RealtimeError('MERCHANT_CLOSED');

        // Karta kupującego czytana tu, w transakcji — nie ta z początku obsługi.
        const buyerCard = await tx.character.findUnique({ where: { id: buyer.id } });
        if (!buyerCard || buyerCard.campaignId !== campaignId) {
          throw new RealtimeError('CHARACTER_NOT_FOUND');
        }
        // Sklep przy figurze sprzedaje temu, kto przy nim stoi — bez furtki
        // „brak wspólnej sceny”, bo sklep przy figurze stoi przy figurze.
        // Między sesjami nie ma mapy, więc nie ma i zasięgu (decyzja 9).
        if (viewer.atTable && merchant.settings.access === 'reach') {
          const metres = closestBetween(await placedTokens(tx, buyerCard.id), merchant.placed);
          if (metres === null || metres > CPRED_MELEE_REACH_M) {
            throw new RealtimeError('OUT_OF_REACH');
          }
        }

        const buyerData = parseCharacterData(buyerCard.data, deps.ctx.cpred);
        // Asortyment czytany z wiersza w transakcji — MG mógł go właśnie zmienić.
        const pricing = merchantPricing(deps, catalog, merchant.assortment);
        const deal = cpredMerchantDeal({
          buyer: buyerData,
          merchant: merchant.data,
          overlays: merchant.overlays,
          priceMul: merchant.settings.priceMul,
          buyBackPct: merchant.settings.buyBackPct,
          cashInfinite: merchant.settings.cashInfinite,
          buy,
          sell,
          ctx: pricing.ctx,
          catalog: pricing.catalog,
          merchantId: row.id,
          saleCut: merchant.saleCut,
        });
        if (!deal.ok) throw new RealtimeError(deal.error);
        const { quote } = deal.result;
        if (quote.total !== expectTotal) throw new RealtimeError('QUOTE_CHANGED');

        const paid = quote.paid;
        const counterparty = merchant.card.id;
        // Etap 71e (G23): „pół teraz, pół za miesiąc” — druga połowa wisi na
        // karcie jako rata z terminem miesiąca kalendarza świata.
        const debts =
          quote.deferred > 0
            ? [
                ...buyerData.debts,
                {
                  id: `rata-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
                  creditor: merchant.name,
                  label: deal.result.bought.map(cpredItemLine).join(', ').slice(0, 160),
                  amount: quote.deferred,
                  dueAtMinute: cpredDebtDue(nowMinutes),
                },
              ]
            : buyerData.debts;
        let nextBuyer = mergeCharacterData(buyerData, {
          weapons: deal.result.buyer.weapons,
          armor: deal.result.buyer.armor,
          gear: deal.result.buyer.gear,
          haggle: deal.result.buyer.haggle,
          counterHaggle: deal.result.buyer.counterHaggle,
          debts,
        });
        const buyerFlows = [
          { kind: 'purchase' as const, amount: -paid, label: `${merchant.name}: zakup` },
          { kind: 'sale' as const, amount: quote.sell, label: `${merchant.name}: sprzedaż` },
        ].filter((flow) => flow.amount !== 0);
        for (const flow of buyerFlows) {
          nextBuyer = await applyBalance(
            deps,
            campaignId,
            buyerCard,
            nextBuyer,
            { ...flow, counterpartyId: counterparty },
            user.id,
            { tx, emit: false },
          );
        }
        if (buyerFlows.length === 0) {
          await tx.character.update({
            where: { id: buyerCard.id },
            data: { data: JSON.stringify(nextBuyer) },
          });
        }

        // Lustro u handlarza; kasa „bez dna” nie zapisuje ruchów gotówki.
        let nextMerchant = mergeCharacterData(merchant.data, {
          weapons: deal.result.merchant.weapons,
          armor: deal.result.merchant.armor,
          gear: deal.result.merchant.gear,
        });
        const merchantFlows = merchant.settings.cashInfinite
          ? []
          : [
              { kind: 'sale' as const, amount: paid, label: `sprzedaż: ${buyerCard.name}` },
              { kind: 'purchase' as const, amount: -quote.sell, label: `skup: ${buyerCard.name}` },
            ].filter((flow) => flow.amount !== 0);
        for (const flow of merchantFlows) {
          nextMerchant = await applyBalance(
            deps,
            campaignId,
            merchant.card,
            nextMerchant,
            { ...flow, counterpartyId: buyerCard.id },
            user.id,
            { tx, emit: false },
          );
        }
        if (merchantFlows.length === 0) {
          await tx.character.update({
            where: { id: merchant.card.id },
            data: { data: JSON.stringify(nextMerchant) },
          });
        }
        await tx.merchant.update({
          where: { id: row.id },
          data: { rows: JSON.stringify(deal.result.overlays) },
        });

        return {
          buyerCard,
          merchant,
          balance: nextBuyer.eddies,
          quote,
          bought: deal.result.bought,
          sold: deal.result.sold,
        };
      }),
    );

    // Emisje dopiero po transakcji: karty obu stron (zapis karty handlarza
    // odświeża też półkę u oglądających — `notifyMerchantCard`).
    for (const id of [outcome.buyerCard.id, outcome.merchant.card.id]) {
      const saved = await prisma.character.findUniqueOrThrow({ where: { id } });
      await emitCharacterUpsert(deps, campaignId, toCharacterView(saved, deps.ctx.cpred));
      await emitTokensOfCharacter(deps, campaignId, saved);
    }

    // Karta czatu u kupującego i MG (decyzja z 08.10): co oddał, co dostał.
    const { quote } = outcome;
    const entry: InventoryMoveEntry = {
      kind: 'shop',
      fromCharacterId: outcome.buyerCard.id,
      fromName: outcome.buyerCard.name,
      toCharacterId: outcome.merchant.card.id,
      toName: outcome.merchant.name,
      toOwnerId: null,
      actorName: user.name,
      lines: dealLines(outcome.sold.map(cpredItemLine), Math.max(0, quote.total)),
      returnLines: dealLines(outcome.bought.map(cpredItemLine), Math.max(0, -quote.total)),
      system: {},
      resolution: { kind: 'accepted', byName: user.name },
    };
    await postInventoryCard(
      deps,
      campaignId,
      user,
      entry,
      [outcome.buyerCard.ownerId],
      outcome.buyerCard.ownerId,
    );
    return { total: quote.total, balance: outcome.balance };
  },
});

/* ------------------------------------------------------------------ *
 * Salon — auto u lady (etap 67, `vehicle:buy` w `vehicle-shop.ts`)
 * ------------------------------------------------------------------ */

/**
 * Lada, przy której gracz kupuje auto: te same bramki co „Zapłać” (dostęp,
 * otwarty sklep, zasięg przy figurze), a do tego model w zakresie „Pojazdy”
 * handlarza. Wołane w transakcji pod `withCampaignLock` — zwraca handlarza
 * (karta do lustra kasy) i jego mnożnik ceny.
 *
 * Etap 68 — ta sama lada w warsztacie: ulepszenie musi być w zakresie
 * „Ulepszenia pojazdów”, a `'repair'` (naprawa auta) — sama ta kategoria.
 */
export async function requireVehicleCounter(
  deps: RealtimeDeps,
  tx: Db,
  socket: unknown,
  campaignId: string,
  merchantId: unknown,
  buyerCardId: string,
  entry: CompendiumEntry | 'repair',
): Promise<VehicleCounter> {
  const merchant = await requireOpenCounter(deps, tx, socket, campaignId, merchantId, buyerCardId);
  if (entry === 'repair') {
    if (!cpredMerchantRepairsVehicles(merchant.assortment)) {
      throw new RealtimeError('NOT_IN_RANGE');
    }
  } else {
    const catalog = await shopCatalogFor(deps, campaignId);
    const pricing = merchantPricing(deps, catalog, merchant.assortment);
    const offers: readonly { id: string }[] =
      entry.category === 'vehicleUpgrade' ? pricing.vehicleUpgrades : pricing.vehicles;
    if (!offers.some((offer) => offer.id === entry.id)) throw new RealtimeError('NOT_IN_RANGE');
  }
  return counterOf(merchant);
}

/** Handlarz po bramkach lady: karta do lustra kasy, mnożnik ceny i uchwyt sklepu. */
interface VehicleCounter {
  card: Character;
  data: CpredCharacterData;
  name: string;
  priceMul: number;
  cashInfinite: boolean;
  /** Etap 71e: id lady — targ dobity przy niej działa tylko tu. */
  merchantId: string;
}

function counterOf(merchant: LoadedMerchant): VehicleCounter {
  return {
    card: merchant.card,
    data: merchant.data,
    name: merchant.name,
    priceMul: merchant.settings.priceMul,
    cashInfinite: merchant.settings.cashInfinite,
    merchantId: merchant.row.id,
  };
}

/**
 * Zdejmuje zwierzę z lady (etap 87) — te same bramki co auto, a do tego
 * konkretny egzemplarz. Wołane w transakcji pod `withCampaignLock`, więc z dwóch
 * graczy klikających naraz psa dostaje jeden, a drugi `ANIMAL_SOLD`; nieudana
 * zapłata cofa całość i zwierzę zostaje na ladzie.
 */
export async function takeAnimalFromCounter(
  deps: RealtimeDeps,
  tx: Db,
  socket: unknown,
  campaignId: string,
  merchantId: unknown,
  buyerCardId: string,
  animalId: unknown,
): Promise<{ counter: VehicleCounter; animal: CpredAnimalForSale; entry: AnimalEntry }> {
  const merchant = await requireOpenCounter(deps, tx, socket, campaignId, merchantId, buyerCardId);
  const animal = merchant.animals.find((row) => row.id === animalId);
  if (!animal) throw new RealtimeError('ANIMAL_SOLD');
  const catalog = await shopCatalogFor(deps, campaignId);
  const pricing = merchantPricing(deps, catalog, merchant.assortment);
  const entry = pricing.animalEntryOf(animal.entryId);
  if (!entry || !cpredAnimalOnCounter(entry, merchant.assortment, pricing.tiers)) {
    throw new RealtimeError('NOT_IN_RANGE');
  }
  await tx.merchant.update({
    where: { id: merchant.row.id },
    data: { animals: JSON.stringify(merchant.animals.filter((row) => row.id !== animal.id)) },
  });
  return { counter: counterOf(merchant), animal, entry };
}

/** Bramki każdej lady: dostęp, otwarty sklep, zasięg przy figurze, nie ta sama karta. */
async function requireOpenCounter(
  deps: RealtimeDeps,
  db: Db,
  socket: unknown,
  campaignId: string,
  merchantId: unknown,
  buyerCardId: string,
): Promise<LoadedMerchant> {
  const viewer = viewerOf(socket as never);
  const row = await requireMerchantRow(db, campaignId, merchantId);
  if (row.characterId === buyerCardId) throw new RealtimeError('BAD_REQUEST');
  const merchant = await loadMerchant(deps, row, db);
  await requireMerchantAccess(db, viewer, merchant);
  if (merchant.closed) throw new RealtimeError('MERCHANT_CLOSED');
  if (viewer.atTable && merchant.settings.access === 'reach') {
    const metres = closestBetween(await placedTokens(db, buyerCardId), merchant.placed);
    if (metres === null || metres > CPRED_MELEE_REACH_M) throw new RealtimeError('OUT_OF_REACH');
  }
  return merchant;
}

/**
 * Etap 71e (G20): lada, przy której się targuje — te same bramki co „Zapłać”
 * (dostęp, otwarty sklep, zasięg przy figurze). Zwraca handlarza z kartą.
 */
export async function requireHaggleCounter(
  deps: RealtimeDeps,
  socket: unknown,
  campaignId: string,
  merchantId: unknown,
  buyerCardId: string,
): Promise<LoadedMerchant> {
  return requireOpenCounter(deps, deps.ctx.prisma, socket, campaignId, merchantId, buyerCardId);
}

export { withCampaignLock };

/* ------------------------------------------------------------------ *
 * MG: merchant:config, merchant:row, merchant:animal, campaign:catalog-shopping
 * ------------------------------------------------------------------ */

export const merchantConfigEvent = defineEvent<MerchantConfigPayload, MerchantConfigResult>({
  name: 'merchant:config',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const prisma = deps.ctx.prisma;
    const card = await findCampaignCharacter(prisma, campaignId, payload?.characterId);
    const existing = await prisma.merchant.findUnique({ where: { characterId: card.id } });

    if (payload?.merchant === null) {
      if (!existing) return {};
      await prisma.merchant.delete({ where: { id: existing.id } });
      await emitMerchantUpdate(deps, campaignId, existing.id);
      await emitMerchantShops(deps, campaignId);
      return {};
    }

    // Sklepem jest karta NPC-a: karta gracza ma właściciela, który o swoim
    // ekwipunku decyduje sam.
    if (card.ownerId !== null) throw new RealtimeError('NOT_NPC');
    // Skrzynia nie zostaje sklepem (46b): towar wykłada handlarz, nie bagażnik.
    if (sheetIsContainer(card)) throw new RealtimeError('NOT_NPC');
    const patch = readMerchantSettingsPatch(payload?.merchant);
    if (!patch) throw new RealtimeError('BAD_REQUEST');
    // Asortyment z kompendium (02.11.2026): `undefined` — bez zmian, `null` — wyłączony.
    const assortment =
      payload?.assortment === undefined ? undefined : readCpredAssortmentPatch(payload.assortment);
    if (payload?.assortment !== undefined && assortment === undefined) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const data = {
      ...patch,
      ...(assortment !== undefined
        ? { assortment: assortment === null ? null : JSON.stringify(assortment) }
        : {}),
    };
    const saved = existing
      ? await prisma.merchant.update({ where: { id: existing.id }, data })
      : await prisma.merchant.create({ data: { campaignId, characterId: card.id, ...data } });
    await emitMerchantUpdate(deps, campaignId, saved.id);
    await emitMerchantShops(deps, campaignId);
    return { merchantId: saved.id };
  },
});

export const merchantRowEvent = defineEvent<MerchantRowPayload, void>({
  name: 'merchant:row',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const prisma = deps.ctx.prisma;
    if (!isCpredItemList(payload?.list) || typeof payload?.rowId !== 'string') {
      throw new RealtimeError('BAD_REQUEST');
    }
    const list = payload.list;
    const rowId = payload.rowId;
    const overlay = payload.overlay === null ? null : readMerchantRowOverlay(payload.overlay);
    if (payload.overlay !== null && overlay === null) throw new RealtimeError('BAD_REQUEST');

    const merchantId = await withCampaignLock(campaignId, () =>
      prisma.$transaction(async (tx) => {
        const row = await requireMerchantRow(tx, campaignId, payload.merchantId);
        const card = await tx.character.findUnique({ where: { id: row.characterId } });
        if (!card) throw new RealtimeError('MERCHANT_NOT_FOUND');
        const data = parseCharacterData(card.data, deps.ctx.cpred);
        const existing = new Set<string>();
        for (const name of ['weapons', 'armor', 'gear'] as const) {
          for (const item of data[name]) existing.add(merchantRowKey(name, item.id));
        }
        const key = merchantRowKey(list, rowId);
        if (!existing.has(key)) throw new RealtimeError('ROW_NOT_FOUND');
        const overlays = pruneMerchantRows(readMerchantRows(row.rows), existing);
        if (overlay) overlays[key] = overlay;
        else delete overlays[key];
        await tx.merchant.update({
          where: { id: row.id },
          data: { rows: JSON.stringify(overlays) },
        });
        return row.id;
      }),
    );
    await emitMerchantUpdate(deps, campaignId, merchantId);
  },
});

/**
 * MG układa zwierzęta na ladzie (etap 87): dokłada egzemplarz, zmienia charakter,
 * portret albo cenę, zdejmuje z lady. Portret musi leżeć w puli kampanii i nie
 * może go mieć nikt inny — ani drugie zwierzę na sprzedaż, ani żadna karta —
 * bo zwierzę poznaje się po nim przed zakupem.
 */
export const merchantAnimalEvent = defineEvent<MerchantAnimalPayload, void>({
  name: 'merchant:animal',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const change = payload?.animal;
    if (change === undefined || typeof change !== 'object') throw new RealtimeError('BAD_REQUEST');
    const temperament: unknown = change?.temperament;
    if (temperament !== undefined && !isCreatureTemperament(temperament)) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const price: unknown = change?.price;
    if (price !== undefined && price !== null && !isCpredAnimalPrice(price)) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const catalog = await shopCatalogFor(deps, campaignId);

    const merchantId = await withCampaignLock(campaignId, () =>
      deps.ctx.prisma.$transaction(async (tx) => {
        const row = await requireMerchantRow(tx, campaignId, payload.merchantId);
        const stock = readCpredAnimalStock(row.animals);
        const index = stock.findIndex((animal) => animal.id === payload.animalId);
        if (payload.animalId !== undefined && index < 0) throw new RealtimeError('ANIMAL_SOLD');
        const current = stock[index];
        if (change === null) {
          if (!current) throw new RealtimeError('BAD_REQUEST');
          stock.splice(index, 1);
        } else {
          const entryId = change.entryId ?? current?.entryId;
          if (typeof entryId !== 'string' || catalog.entryOf(entryId)?.category !== 'animal') {
            throw new RealtimeError('ENTRY_NOT_FOUND');
          }
          if (!current && stock.length >= CPRED_ANIMAL_STOCK_MAX) {
            throw new RealtimeError('TOO_MANY_ANIMALS');
          }
          const portraitUrl = change.portraitUrl ?? current?.portraitUrl ?? null;
          if (!current || portraitUrl !== current.portraitUrl) {
            await requireFreeAnimalPortrait(tx, campaignId, portraitUrl);
          }
          const ownPrice = price === undefined ? current?.price : price;
          const next: CpredAnimalForSale = {
            id: current?.id ?? randomBytes(9).toString('base64url'),
            entryId,
            temperament: temperament ?? current?.temperament ?? 'alert',
            portraitUrl,
            ...(typeof ownPrice === 'number' ? { price: ownPrice } : {}),
          };
          if (current) stock[index] = next;
          else stock.push(next);
        }
        await tx.merchant.update({
          where: { id: row.id },
          data: { animals: JSON.stringify(stock) },
        });
        return row.id;
      }),
    );
    await emitMerchantUpdate(deps, campaignId, merchantId);
  },
});

/** Portret z puli tej kampanii, którego nikt jeszcze nie ma — ani karta, ani inne zwierzę. */
async function requireFreeAnimalPortrait(
  tx: Prisma.TransactionClient,
  campaignId: string,
  url: unknown,
): Promise<void> {
  if (
    typeof url !== 'string' ||
    !(await tx.portraitAsset.findFirst({ where: { campaignId, url }, select: { id: true } }))
  ) {
    throw new RealtimeError('BAD_REQUEST');
  }
  if (
    (await usedPortraitUrls(tx, campaignId)).has(url) ||
    (await stockedPortraitUrls(tx, campaignId)).has(url)
  ) {
    throw new RealtimeError('PORTRAIT_TAKEN');
  }
}

export const catalogShoppingEvent = defineEvent<CatalogShoppingPayload, CatalogShoppingPayload>({
  name: 'campaign:catalog-shopping',
  role: ROLE_GM,
  handler: async ({ deps, socket, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const mode = payload?.mode;
    if (!isCatalogShopping(mode)) throw new RealtimeError('BAD_REQUEST');
    await deps.ctx.prisma.campaign.update({
      where: { id: campaignId },
      data: { catalogShopping: mode },
    });
    const room = campaignRoom(campaignId);
    const broadcast: CatalogShoppingBroadcast = { seq: deps.seqs.next(room), mode };
    deps.io.to(room).emit('campaign:catalog-shopping', broadcast);
    return { mode };
  },
});

/** Przełącznik kampanii — `economy:buy` gracza pyta o niego przed portfelem. */
export async function campaignCatalogShopping(prisma: PrismaClient, campaignId: string) {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: { catalogShopping: true },
  });
  return readCatalogShopping(campaign?.catalogShopping);
}

/** Sklep karty, jeśli ta karta jest handlarzem — dla `exchange:counterparts`. */
export async function merchantsOfCampaign(
  deps: RealtimeDeps,
  campaignId: string,
): Promise<Map<string, LoadedMerchant>> {
  const rows = await deps.ctx.prisma.merchant.findMany({ where: { campaignId } });
  const byCharacter = new Map<string, LoadedMerchant>();
  for (const row of rows) {
    const merchant = await loadMerchant(deps, row).catch(() => null);
    if (merchant) byCharacter.set(row.characterId, merchant);
  }
  return byCharacter;
}

export type { LoadedMerchant };
