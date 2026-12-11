import type {
  ChromeOfferPayload,
  ChromeOfferResult,
  ChromeOperatePayload,
  ChromeOperateResult,
  CpredCharacterData,
  CpredChromeBill,
  CpredChromeBody,
  CpredChromeOffer,
  CpredChromeShelfEntry,
  CyberwareBodySlot,
  CyberwareEntry,
  SessionUser,
  SurgeryRequestEntry,
} from '@vtt/shared';
import {
  CPRED_MELEE_REACH_M,
  ROLE_GM,
  cpredAssortmentCyberware,
  cpredChromeBill,
  cpredChromeBuiltInChoice,
  cpredChromeOffer,
  cpredHarvestable,
  cpredShelfPrice,
  cpredSurgeonOffers,
  cyberwareNeedsSurgeon,
  entryPrice,
  formatEddies,
  isCyberwareBodySlot,
  metresForRules,
  parseCharacterData,
  reachMetresBetweenTokens,
  readCpredMerchantAssortment,
  surgeryHeadline,
  tokenHiddenFrom,
  tokenTableName,
} from '@vtt/shared';
import type { Character, Scene, Token } from '../generated/prisma/client.js';
import { refuseAwaitingGm } from './character-io.js';
import { requireRollableCharacter } from './character-rolls.js';
import { deliverChatMessageTo, insertChatMessage } from './chat-io.js';
import { refuseInCombat } from './combat-lock.js';
import { requireCampaignId } from './combat.js';
import {
  medtechRollFor,
  builtInLookupOf,
  performInstall,
  requireChipSkill,
  performRemoval,
  performHarvest,
  performClean,
  cybertechRollFor,
  performTherapy,
  surgeonRollFor,
  surgeonSkillRoll,
} from './cyberware.js';
import { searchableBody } from './inventory.js';
import { findCampaignCharacter } from './inventory.js';

import { shopCatalogFor, type ShopCatalog } from './merchant.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { refuseAnimal } from './animal-guard.js';
import { toSceneView } from './scenes.js';
import { requireCampaignToken, toTokenView } from './tokens.js';

/**
 * Chrom u Medyka (etap 77, decyzje MG z 03.12.2026; zasady w
 * `shared/systems/cpred/chromeclinic.ts`).
 *
 * Gracz stoi przy figurze Medyka z Chirurgią — NPC-a, który „Przyjmuje
 * pacjentów”, albo postaci innego gracza — i w oknie „🦾 Cyborgizacje…”
 * zamawia jedną z czterech usług: wszczep z półki, montaż z plecaka, wyjęcie
 * albo terapię. Testy rzuca serwer z karty Medyka, pieniądze idą na jego kartę.
 * Bliźniak kliniki (`clinic.ts`): ta sama figura jako uchwyt, ten sam zasięg
 * ręki, ta sama umowa „cena w oknie = cena pobrana” (`expectPrice`).
 *
 * Medyk gracza (decyzja 7) nie operuje sam z siebie: zamówienie pacjenta idzie
 * kartą czatu `surgery` do właściciela jego karty, a ten tylko zatwierdza
 * „Operuję” (`cyberware:respond`, `surgery.ts`). Bez negocjacji ceny — cennik.
 * MG i gracz prowadzący obie karty operują od razu.
 *
 * Sam montaż, wyjęcie i terapia idą **wyłącznie** przez `performInstall`,
 * `performRemoval` i `performTherapy` z `cyberware.ts` — te same karty rzutów
 * i ta sama księga co u MG.
 */

interface ChromeVisit {
  surgeon: Character;
  surgeonData: CpredCharacterData;
  surgeonToken: Token;
  /** Karta Medyka ma właściciela — Medyk gracza (bez półki, z zatwierdzeniem). */
  owned: boolean;
  scene: Scene;
  patient: Character;
  patientData: CpredCharacterData;
}

/** Medyk przy figurze — wszystkie odmowy po jego stronie, przed pacjentem. */
async function requireSurgeonAt(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  tokenId: unknown,
): Promise<Pick<ChromeVisit, 'surgeon' | 'surgeonData' | 'surgeonToken' | 'owned' | 'scene'>> {
  const prisma = deps.ctx.prisma;
  if (typeof tokenId !== 'string' || tokenId.length === 0) throw new RealtimeError('BAD_REQUEST');
  const { token: surgeonToken, scene } = await requireCampaignToken(prisma, campaignId, tokenId);
  // Ukryty Medyk nie istnieje dla gracza — jak lekarz w klinice.
  if (user.role !== ROLE_GM && tokenHiddenFrom(surgeonToken, user.id)) {
    throw new RealtimeError('TOKEN_NOT_FOUND');
  }
  const surgeon = surgeonToken.characterId
    ? await prisma.character.findUnique({ where: { id: surgeonToken.characterId } })
    : null;
  if (!surgeon || surgeon.campaignId !== campaignId) throw new RealtimeError('CHROME_CLOSED');
  const surgeonData = parseCharacterData(surgeon.data, deps.ctx.cpred);
  const owned = surgeon.ownerId !== null;
  if (owned && !surgeon.playReady) throw new RealtimeError('CHROME_CLOSED');
  if (!cpredSurgeonOffers(surgeonData, deps.ctx.cpred, owned)) {
    throw new RealtimeError('CHROME_CLOSED');
  }
  return { surgeon, surgeonData, surgeonToken, owned, scene };
}

/**
 * Pacjent przy Medyku: figura na tej samej scenie, na wyciągnięcie ręki,
 * mierzona wszystkim — MG włącznie (jak klinika i sklep przy figurze).
 */
async function requirePatientInReach(
  deps: RealtimeDeps,
  surgeon: Pick<ChromeVisit, 'surgeonToken' | 'scene'>,
  patient: Character,
): Promise<CpredCharacterData> {
  const patientData = parseCharacterData(patient.data, deps.ctx.cpred);
  if (patientData.container) throw new RealtimeError('BAD_REQUEST');
  // Etap 83c1: psa żaden Medyk nie schromuje (zlecenie MG z 11.12).
  refuseAnimal(patientData, 'chrome');
  const patientToken = await deps.ctx.prisma.token.findFirst({
    where: { characterId: patient.id, sceneId: surgeon.surgeonToken.sceneId },
  });
  if (!patientToken) throw new RealtimeError('CHROME_NOT_ON_SCENE');
  const metres = metresForRules(
    reachMetresBetweenTokens(
      toTokenView(patientToken, true),
      toTokenView(surgeon.surgeonToken, true),
      toSceneView(surgeon.scene),
    ),
  );
  if (metres > CPRED_MELEE_REACH_M) throw new RealtimeError('CHROME_OUT_OF_REACH');
  return patientData;
}

/** Wizyta, którą ten użytkownik może zamówić dla swojej karty (MG — dowolnej). */
async function requireVisit(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  payload: ChromeOfferPayload | undefined,
): Promise<ChromeVisit> {
  const at = await requireSurgeonAt(deps, campaignId, user, payload?.surgeonTokenId);
  const patient = await requireRollableCharacter(deps, campaignId, user, payload?.characterId);
  // Sam sobie (s. 226): oferta zostawia wyłącznie wszczepy z galerii.
  const patientData = await requirePatientInReach(deps, at, patient);
  return { ...at, patient, patientData };
}

/**
 * Półka chromu Medyka-NPC-a (decyzja 9): jego otwarty sklep z kategorią
 * „Cyborgizacje” w asortymencie; cena — katalog × mnożnik sklepu (MG 03.12).
 * Medyk gracza półki nie ma. Wpis bez ceny na półkę nie trafia.
 */
async function shelfOf(
  deps: RealtimeDeps,
  visit: ChromeVisit,
  catalog: ShopCatalog,
): Promise<CpredChromeShelfEntry[]> {
  if (visit.owned) return [];
  const merchant = await deps.ctx.prisma.merchant.findUnique({
    where: { characterId: visit.surgeon.id },
  });
  if (!merchant || !merchant.open) return [];
  const entries = cpredAssortmentCyberware(
    catalog.entries,
    readCpredMerchantAssortment(merchant.assortment),
    { overrides: catalog.overrides },
  );
  return entries.flatMap((entry) => {
    const price = cpredShelfPrice(entryPrice(entry), undefined, merchant.priceMul);
    return price === null ? [] : [{ entry, price }];
  });
}

/** Ciało przy Medyku z kartą — do pozyskania chromu (etap 79h2, G14). */
interface ChromeBodyAt extends CpredChromeBody {
  character: Character;
}

/**
 * Ciała z chromem na wyciągnięcie ręki Medyka (decyzje MG z 05.12): NPC-e
 * (karta bez właściciela, nie pojemnik), którzy leżą albo nie żyją — to samo
 * „leży otworem” co Przeszukanie. Pacjent i sam Medyk ciałem nie są. Ukrytej
 * figury gracz nie dostaje.
 */
async function bodiesAt(
  deps: RealtimeDeps,
  visit: ChromeVisit,
  user: SessionUser,
): Promise<ChromeBodyAt[]> {
  const prisma = deps.ctx.prisma;
  const tokens = await prisma.token.findMany({
    where: { sceneId: visit.surgeonToken.sceneId, characterId: { not: null } },
    orderBy: { createdAt: 'asc' },
  });
  const sceneView = toSceneView(visit.scene);
  const bodies: ChromeBodyAt[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    const characterId = token.characterId!;
    if (characterId === visit.surgeon.id || characterId === visit.patient.id) continue;
    if (seen.has(characterId)) continue;
    if (user.role !== ROLE_GM && tokenHiddenFrom(token, user.id)) continue;
    const metres = metresForRules(
      reachMetresBetweenTokens(
        toTokenView(token, true),
        toTokenView(visit.surgeonToken, true),
        sceneView,
      ),
    );
    if (metres > CPRED_MELEE_REACH_M) continue;
    const character = await prisma.character.findUnique({ where: { id: characterId } });
    if (!character || character.ownerId !== null || character.heldOwnerId !== null) continue;
    const data = parseCharacterData(character.data, deps.ctx.cpred);
    if (data.container || !data.cyberware.some(cpredHarvestable)) continue;
    if (!searchableBody(token, data, deps.ctx.statuses.list)) continue;
    seen.add(characterId);
    bodies.push({ tokenId: token.id, name: tokenTableName(token, token.name), data, character });
  }
  return bodies;
}

async function offerFor(
  deps: RealtimeDeps,
  campaignId: string,
  visit: ChromeVisit,
  user: SessionUser,
): Promise<{ offer: CpredChromeOffer; catalog: ShopCatalog; bodies: ChromeBodyAt[] }> {
  const catalog = await shopCatalogFor(deps, campaignId);
  const shelf = await shelfOf(deps, visit, catalog);
  const bodies = await bodiesAt(deps, visit, user);
  const offer = cpredChromeOffer(
    visit.patientData,
    visit.surgeonData,
    shelf,
    deps.ctx.cpred,
    catalog.entryOf,
    {
      selfInstall: visit.patient.id === visit.surgeon.id,
      // Etap 79e2: broń z listy pacjenta, którą Medyk może wbudować w rękę.
      resolveWeaponRow: builtInLookupOf(deps, catalog.entryOf).resolveWeaponRow,
      bodies,
    },
  );
  return { offer, catalog, bodies };
}

/** Czy zamówienie musi czekać na „Operuję” właściciela karty Medyka. */
function needsApproval(visit: ChromeVisit, user: SessionUser): boolean {
  return visit.owned && user.role !== ROLE_GM && visit.surgeon.ownerId !== user.id;
}

function surgeonName(visit: ChromeVisit): string {
  return tokenTableName(visit.surgeonToken, visit.surgeonToken.name);
}

export const chromeOfferEvent = defineEvent<ChromeOfferPayload, ChromeOfferResult>({
  name: 'chrome:offer',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const visit = await requireVisit(deps, campaignId, user, payload);
    const { offer } = await offerFor(deps, campaignId, visit, user);
    return {
      surgeonName: surgeonName(visit),
      patientName: visit.patient.name,
      items: offer.items,
      eddies: visit.patientData.eddies,
      approval: needsApproval(visit, user),
    };
  },
});

/** Pacjent w trakcie zabiegu — drugie „Operuj” nie pobierze dwa razy. */
const inFlight = new Set<string>();

async function withPatient<T>(patientId: string, run: () => Promise<T>): Promise<T> {
  if (inFlight.has(patientId)) throw new RealtimeError('CHROME_BUSY');
  inFlight.add(patientId);
  try {
    return await run();
  } finally {
    inFlight.delete(patientId);
  }
}

function readBodySlot(raw: unknown): CyberwareBodySlot | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!isCyberwareBodySlot(raw)) throw new RealtimeError('BAD_REQUEST');
  return raw;
}

/** Rachunek z oferty złożonej teraz — wszystkie odmowy przed pieniędzmi. */
function billFor(
  visit: ChromeVisit,
  offer: CpredChromeOffer,
  itemId: string,
  bodySlot: CyberwareBodySlot | undefined,
  expectPrice: number,
): CpredChromeBill {
  const billed = cpredChromeBill(offer, itemId, bodySlot);
  if (!billed.ok) throw new RealtimeError(billed.error);
  // Okno pokazało inną cenę (MG zmienił mnożnik, wpis zszedł z półki) — pacjent
  // płaci tyle, ile widział, albo wcale.
  if (billed.bill.price !== expectPrice) throw new RealtimeError('QUOTE_CHANGED');
  if (visit.patientData.eddies < billed.bill.price) throw new RealtimeError('NOT_ENOUGH_EDDIES');
  return billed.bill;
}

export const chromeOperateEvent = defineEvent<ChromeOperatePayload, ChromeOperateResult>({
  name: 'chrome:operate',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    // Jak zakupy i klinika (21.10): w walce się nie operuje.
    await refuseInCombat(deps.ctx.prisma, campaignId, user);
    const itemId = payload?.itemId;
    if (typeof itemId !== 'string' || itemId.length === 0) throw new RealtimeError('BAD_REQUEST');
    const expectPrice = payload?.expectPrice;
    if (typeof expectPrice !== 'number' || !Number.isInteger(expectPrice)) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const bodySlot = readBodySlot(payload?.bodySlot);

    const visit = await requireVisit(deps, campaignId, user, payload);
    return withPatient(visit.patient.id, async () => {
      const { offer, catalog, bodies } = await offerFor(deps, campaignId, visit, user);
      const bill = billFor(visit, offer, itemId, bodySlot, expectPrice);
      const skillId = chipSkillFor(deps, user, visit, bill, catalog, payload?.skillId);
      const builtInRowId = builtInFor(bill, payload?.builtInRowId);
      if (needsApproval(visit, user)) {
        const messageId = await postRequest(
          deps,
          campaignId,
          user,
          visit,
          bill,
          skillId,
          builtInRowId,
        );
        return { pending: true, messageId };
      }
      const { messageId } = await performService(
        deps,
        campaignId,
        user,
        visit,
        bill,
        catalog,
        bodies,
        skillId,
        builtInRowId,
      );
      return { pending: false, messageId };
    });
  },
});

/** Karta zamówienia do Medyka gracza — stan na karcie czatu, decyzja po jego stronie. */
async function postRequest(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  visit: ChromeVisit,
  bill: CpredChromeBill,
  skillId: string | undefined,
  builtInRowId: string | undefined,
): Promise<number> {
  const { item } = bill;
  const entry: SurgeryRequestEntry = {
    patientId: visit.patient.id,
    patientName: visit.patient.name,
    patientOwnerId: visit.patient.ownerId,
    surgeonId: visit.surgeon.id,
    surgeonName: visit.surgeon.name,
    surgeonOwnerId: visit.surgeon.ownerId,
    surgeonTokenId: visit.surgeonToken.id,
    itemId: item.id,
    service: item.service,
    price: bill.price,
    entryName: item.label,
    dv: item.dv,
    place: item.place ?? '',
    ...(bill.bodySlot ? { bodySlot: bill.bodySlot } : {}),
    ...(skillId ? { skillId } : {}),
    ...(builtInRowId ? { builtInRowId } : {}),
  };
  const message = await insertChatMessage(deps.ctx.prisma, {
    campaignId,
    authorId: user.id,
    kind: 'surgery',
    text: surgeryHeadline(entry),
    recipientId: visit.surgeon.ownerId,
    payload: JSON.stringify(entry),
  });
  await deliverChatMessageTo(
    deps,
    campaignId,
    message,
    [visit.patient.ownerId, visit.surgeon.ownerId, user.id],
    true,
  );
  return message.id;
}

/**
 * „Operuję” na karcie zamówienia (`cyberware:respond`): wszystko czytane od
 * nowa — Medyk przy figurze, pacjent w zasięgu, oferta i cena. Pozycja, która
 * zniknęła albo zmieniła cenę, to odmowa, a nie operacja za inne pieniądze.
 */
export async function operateRequest(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  entry: SurgeryRequestEntry,
): Promise<'operated' | 'failed'> {
  if (!entry.itemId || entry.price === undefined || !entry.surgeonTokenId) {
    throw new RealtimeError('SURGERY_CLOSED');
  }
  const at = await requireSurgeonAt(deps, campaignId, user, entry.surgeonTokenId);
  if (at.surgeon.id !== entry.surgeonId) throw new RealtimeError('CHROME_CLOSED');
  const patient = await findCampaignCharacter(deps.ctx.prisma, campaignId, entry.patientId);
  refuseAwaitingGm(patient, user);
  const patientData = await requirePatientInReach(deps, at, patient);
  const visit: ChromeVisit = { ...at, patient, patientData };
  return withPatient(patient.id, async () => {
    // Ciała liczone od strony zamawiającego — tak, jak widział je w oknie.
    const { offer, catalog, bodies } = await offerFor(deps, campaignId, visit, {
      ...user,
      role: ROLE_GM,
    });
    const bill = billFor(visit, offer, entry.itemId!, entry.bodySlot, entry.price!);
    // Umiejętność czipu wybrał zamawiający — Medyk gracza tylko „Operuję”.
    const skillId = chipSkillFor(
      deps,
      { ...user, role: ROLE_GM },
      visit,
      bill,
      catalog,
      entry.skillId,
    );
    // Broń albo dek wybrał zamawiający — oferta czytana od nowa musi je mieć.
    const builtInRowId = builtInFor(bill, entry.builtInRowId);
    const { failed } = await performService(
      deps,
      campaignId,
      user,
      visit,
      bill,
      catalog,
      bodies,
      skillId,
      builtInRowId,
    );
    return failed ? 'failed' : 'operated';
  });
}

/**
 * Umiejętność Czipu Umiejętności przy montażu z okna Medyka (etap 79d2, B8) —
 * te same odmowy co „Włóż z Wyposażenia” (`requireChipSkill`), przed
 * pieniędzmi. Pozycja, która nie jest montażem, Umiejętności nie bierze.
 */
function chipSkillFor(
  deps: RealtimeDeps,
  user: SessionUser,
  visit: ChromeVisit,
  bill: CpredChromeBill,
  catalog: ShopCatalog,
  raw: unknown,
): string | undefined {
  const { item } = bill;
  if (item.service !== 'shelf' && item.service !== 'backpack') return undefined;
  const entry = cyberwareEntryOf(catalog, item.entryId);
  return requireChipSkill(deps, user, visit.patientData, entry, raw, item.service === 'backpack');
}

/**
 * Broń albo dek do wbudowania (etap 79e2, decyzja MG z 05.12: obowiązkowe) —
 * jedna z opcji pozycji oferty, przed pieniędzmi.
 */
function builtInFor(bill: CpredChromeBill, raw: unknown): string | undefined {
  const choice = cpredChromeBuiltInChoice(bill.item.builtIn, raw);
  if (!choice.ok) throw new RealtimeError(choice.error);
  return choice.source;
}

/** Wpis Kompendium pozycji montażu — katalog kampanii, z własnymi wpisami MG. */
function cyberwareEntryOf(catalog: ShopCatalog, entryId: string | undefined): CyberwareEntry {
  const entry = entryId ? catalog.entryOf(entryId) : undefined;
  if (!entry || entry.category !== 'cyberware') throw new RealtimeError('ENTRY_NOT_FOUND');
  return entry;
}

/** Zabieg po wszystkich odmowach: jedna pozycja, pieniądze na kartę Medyka. */
async function performService(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  visit: ChromeVisit,
  bill: CpredChromeBill,
  catalog: ShopCatalog,
  /** Etap 79h2 (G14): ciała przy Medyku z tej samej oferty. */
  bodies: readonly ChromeBodyAt[],
  /** Etap 79d2 (B8): Umiejętność Czipu Umiejętności z okna, przed zapłatą. */
  skillId?: string,
  /** Etap 79e2: broń albo dek do wbudowania, wybrane w oknie. */
  builtInRowId?: string,
): Promise<{ messageId: number; failed: boolean }> {
  const { item } = bill;
  const name = surgeonName(visit);
  // Karta Medyka czytana od nowa przy przelewie (`payBill`) — tu tylko uchwyt.
  const payee = visit.surgeon;
  switch (item.service) {
    case 'shelf':
    case 'backpack': {
      const entry = cyberwareEntryOf(catalog, item.entryId);
      // Na karcie rzutu Medyk występuje pod imieniem z figury — alias NPC-a
      // nie zdradza jego karty.
      const surgeon = cyberwareNeedsSurgeon(entry.install)
        ? { ...surgeonRollFor(deps, visit.surgeon, visit.patient, entry), label: name }
        : null;
      const label =
        item.service === 'shelf'
          ? `${entry.name} — ${formatEddies(bill.price)} ed (operacja w cenie): ${name}`
          : `${entry.name} — montaż${item.place ? ` (${item.place})` : ''}: ${name}`;
      return performInstall(deps, campaignId, user, visit.patient, visit.patientData, {
        entry,
        surgeon,
        bill: { cost: bill.price, label, ...(bill.price > 0 ? { payee } : {}) },
        gesture: undefined,
        refusal: null,
        fromGear: item.service === 'backpack',
        ...(bill.bodySlot ? { bodySlot: bill.bodySlot } : {}),
        ...(skillId ? { skillId } : {}),
        ...(builtInRowId
          ? { builtIn: { source: builtInRowId, lookup: builtInLookupOf(deps, catalog.entryOf) } }
          : {}),
      });
    }
    case 'remove': {
      const { messageId } = await performRemoval(
        deps,
        campaignId,
        user,
        visit.patient,
        visit.patientData,
        item.rowId,
        {
          toGear: true,
          bill: {
            cost: bill.price,
            label: `${item.label} — wyjęcie${item.place ? ` (${item.place})` : ''}: ${name}`,
            payee,
          },
        },
      );
      return { messageId, failed: false };
    }
    case 'harvest': {
      const body = bodies.find((candidate) => candidate.tokenId === item.bodyTokenId);
      if (!body || !item.rowId) throw new RealtimeError('UNKNOWN_CHROME_ITEM');
      return performHarvest(deps, campaignId, user, {
        body: body.character,
        bodyName: body.name,
        bodyRowId: item.rowId,
        recipient: visit.patient,
        recipientData: visit.patientData,
        surgeon: { ...surgeonSkillRoll(deps, visit.surgeon), label: name },
        dv: item.dv,
        place: item.place,
        bill: {
          cost: bill.price,
          label: `${item.label} — pozyskanie z ciała (${body.name}): ${name}`,
          ...(bill.price > 0 ? { payee } : {}),
        },
      });
    }
    case 'clean': {
      if (!item.rowId) throw new RealtimeError('UNKNOWN_CHROME_ITEM');
      return performClean(deps, campaignId, user, {
        patient: visit.patient,
        patientData: visit.patientData,
        gearRowId: item.rowId,
        surgeon: { ...cybertechRollFor(deps, visit.surgeon), label: name },
        dv: item.dv,
        place: item.place,
        bill: {
          cost: bill.price,
          label: `${item.label} — oczyszczenie: ${name}`,
          ...(bill.price > 0 ? { payee } : {}),
        },
      });
    }
    case 'therapy': {
      if (!item.therapy) throw new RealtimeError('BAD_REQUEST');
      return performTherapy(deps, campaignId, user, visit.patient, visit.patientData, {
        therapy: item.therapy,
        bill: { cost: bill.price, label: `${item.label}: ${name}`, kind: 'therapy', payee },
        test: { ...medtechRollFor(deps, visit.surgeon, visit.patient), label: name },
        gesture: undefined,
      });
    }
  }
}
