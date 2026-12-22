import type {
  ClinicOfferPayload,
  ClinicOfferResult,
  ClinicTreatPayload,
  ClinicTreatResult,
  CpredCharacterData,
  CpredClinicBill,
  CpredRollRequest,
  SessionUser,
} from '@vtt/shared';
import {
  CPRED_CLINIC_NIGHT_PRICE,
  CPRED_MELEE_REACH_M,
  LEDGER_KIND_LABELS,
  ROLE_GM,
  cpredClinicBill,
  cpredClinicOffer,
  cpredOffersMedicalService,
  formatEddies,
  metresForRules,
  parseCharacterData,
  reachMetresBetweenTokens,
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
import { applyBalance, ledgerLine, postEconomyCard } from './economy.js';
import { performRestDay } from './recovery.js';
import { RealtimeError, defineEvent, type RealtimeDeps } from './registry.js';
import { toSceneView } from './scenes.js';
import { requireCampaignToken, toTokenView } from './tokens.js';

/**
 * Płatne leczenie u lekarza-NPC-a (etap 66h2, s. 225; zasady w
 * `shared/systems/cpred/clinic.ts`).
 *
 * Gracz stoi przy figurze lekarza z włączonym `medicalService`, wybiera
 * zabiegi z oferty i płaci z góry — bez zwrotów przy nieudanym Teście
 * (decyzje MG z 28.11). Brak gotówki to odmowa, bez długu i rat. Testy rzuca
 * serwer z karty lekarza **tą samą drogą co kubek** (`performCharacterRoll`
 * kontem MG, jak bot): Ustabilizowanie i Leczenie mają te same karty rzutu,
 * ten sam zapis skutku i ten sam zasięg ramienia. Nocleg to dzień odpoczynku
 * (`performRestDay`) po zabiegach.
 *
 * Co jedzie do gracza: oferta (nazwy zabiegów, Umiejętność lekarza, PT
 * i cena), ale nie poziomy jego Umiejętności ani jego karta.
 */

interface ClinicVisit {
  doctor: Character;
  doctorData: CpredCharacterData;
  doctorToken: Token;
  scene: Scene;
  patient: Character;
  patientData: CpredCharacterData;
  patientToken: Token;
}

/** Wizyta, którą ten użytkownik może zlecić — wszystkie odmowy przed pieniędzmi. */
async function requireVisit(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  payload: ClinicOfferPayload | undefined,
): Promise<ClinicVisit> {
  const prisma = deps.ctx.prisma;
  const tokenId = payload?.doctorTokenId;
  if (typeof tokenId !== 'string' || tokenId.length === 0) throw new RealtimeError('BAD_REQUEST');
  const { token: doctorToken, scene } = await requireCampaignToken(prisma, campaignId, tokenId);
  // Ukryty lekarz nie istnieje dla gracza — jak przy Ustabilizowaniu.
  if (user.role !== ROLE_GM && tokenHiddenFrom(doctorToken, user.id)) {
    throw new RealtimeError('TOKEN_NOT_FOUND');
  }
  const doctor = doctorToken.characterId
    ? await prisma.character.findUnique({ where: { id: doctorToken.characterId } })
    : null;
  if (!doctor || doctor.campaignId !== campaignId) throw new RealtimeError('CLINIC_CLOSED');
  const doctorData = parseCharacterData(doctor.data, deps.ctx.cpred);
  // Klinikę prowadzi NPC MG — karta gracza z polem nie przyjmuje pacjentów.
  if (doctor.ownerId !== null || !cpredOffersMedicalService(doctorData)) {
    throw new RealtimeError('CLINIC_CLOSED');
  }

  const patient = await requireRollableCharacter(deps, campaignId, user, payload?.characterId);
  if (patient.id === doctor.id) throw new RealtimeError('BAD_REQUEST');
  const patientData = parseCharacterData(patient.data, deps.ctx.cpred);
  if (patientData.container) throw new RealtimeError('BAD_REQUEST');

  // Pacjent leży przy lekarzu — figura na tej samej scenie, na wyciągnięcie
  // ręki, mierzona wszystkim, MG włącznie (jak Ustabilizowanie, które zaraz
  // padnie, i jak sklep przy figurze).
  const patientToken = await prisma.token.findFirst({
    where: { characterId: patient.id, sceneId: doctorToken.sceneId },
  });
  if (!patientToken) throw new RealtimeError('CLINIC_NOT_ON_SCENE');
  const metres = metresForRules(
    reachMetresBetweenTokens(
      toTokenView(patientToken, true),
      toTokenView(doctorToken, true),
      toSceneView(scene),
    ),
  );
  if (metres > CPRED_MELEE_REACH_M) throw new RealtimeError('CLINIC_OUT_OF_REACH');
  return { doctor, doctorData, doctorToken, scene, patient, patientData, patientToken };
}

export const clinicOfferEvent = defineEvent<ClinicOfferPayload, ClinicOfferResult>({
  name: 'clinic:offer',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const visit = await requireVisit(deps, campaignId, user, payload);
    const offer = cpredClinicOffer(visit.patientData, visit.doctorData, deps.ctx.cpred);
    return {
      doctorName: tokenTableName(visit.doctorToken, visit.doctorToken.name),
      patientName: visit.patient.name,
      items: offer.items,
      skipped: offer.skipped,
      nightPrice: CPRED_CLINIC_NIGHT_PRICE,
      eddies: visit.patientData.eddies,
    };
  },
});

/** Wizyta w toku, po karcie pacjenta — drugie „Zapłać” nie pobierze dwa razy. */
const inFlight = new Set<string>();

/** „Ustabilizowanie (Pierwsza pomoc PT 13)” — wiersz rachunku. */
function billLine(item: CpredClinicBill['items'][number]): string {
  return `${item.label} — ${item.skillName} PT ${item.dv}`;
}

export const clinicTreatEvent = defineEvent<ClinicTreatPayload, ClinicTreatResult>({
  name: 'clinic:treat',
  handler: async ({ deps, socket, user, payload }) => {
    const campaignId = requireCampaignId(socket.data);
    const prisma = deps.ctx.prisma;
    // Jak zakupy (21.10): w walce gracz nie kupuje i nie idzie do lekarza.
    await refuseInCombat(prisma, campaignId, user);
    const selected = payload?.items;
    if (
      !Array.isArray(selected) ||
      selected.length > 16 ||
      !selected.every((id) => typeof id === 'string')
    ) {
      throw new RealtimeError('BAD_REQUEST');
    }
    const night = payload?.night === true;
    const expectTotal = payload?.expectTotal;
    if (typeof expectTotal !== 'number' || !Number.isInteger(expectTotal)) {
      throw new RealtimeError('BAD_REQUEST');
    }

    const visit = await requireVisit(deps, campaignId, user, payload);
    if (inFlight.has(visit.patient.id)) throw new RealtimeError('CLINIC_BUSY');
    inFlight.add(visit.patient.id);
    try {
      return await treat(deps, campaignId, user, visit, selected, night, expectTotal);
    } finally {
      inFlight.delete(visit.patient.id);
    }
  },
});

async function treat(
  deps: RealtimeDeps,
  campaignId: string,
  user: SessionUser,
  visit: ClinicVisit,
  selected: string[],
  night: boolean,
  expectTotal: number,
): Promise<ClinicTreatResult> {
  const prisma = deps.ctx.prisma;
  const offer = cpredClinicOffer(visit.patientData, visit.doctorData, deps.ctx.cpred);
  const billed = cpredClinicBill(offer, selected, night);
  if (!billed.ok) throw new RealtimeError(billed.error);
  const { bill } = billed;
  // Okno pokazało inną sumę (rana zeszła, ktoś ustabilizował pacjenta) — gracz
  // płaci tyle, ile widział, albo wcale.
  if (bill.total !== expectTotal) throw new RealtimeError('QUOTE_CHANGED');
  // Decyzja MG z 28.11: brak gotówki to odmowa, bez długu i rat.
  if (visit.patientData.eddies < bill.total) throw new RealtimeError('NOT_ENOUGH_EDDIES');

  // Testy rzuca konto MG kampanii — karta lekarza to NPC MG (jak bot).
  const gmRow = await campaignGmUser(prisma, campaignId);
  if (!gmRow) throw new RealtimeError('CLINIC_CLOSED');
  const gm = toSessionUser(gmRow);
  const doctorName = tokenTableName(visit.doctorToken, visit.doctorToken.name);

  // Zapłata przed zabiegiem (decyzja MG z 28.11) — i bez zwrotów.
  const label = `${LEDGER_KIND_LABELS.medical} u: ${doctorName}`;
  const paid = await applyBalance(
    deps,
    campaignId,
    visit.patient,
    visit.patientData,
    { kind: 'medical', amount: -bill.total, label, counterpartyId: visit.doctor.id },
    user.id,
  );
  await applyBalance(
    deps,
    campaignId,
    visit.doctor,
    visit.doctorData,
    {
      kind: 'medical',
      amount: bill.total,
      label: `od: ${visit.patient.name}`,
      counterpartyId: visit.patient.id,
    },
    user.id,
  );
  await postEconomyCard(
    deps,
    campaignId,
    user,
    {
      title: `${LEDGER_KIND_LABELS.medical} — ${doctorName}`,
      lines: [
        ledgerLine(visit.patient.name, label, -bill.total, paid.eddies),
        ...bill.items.map(billLine),
        ...(bill.night ? [`Nocleg — ${formatEddies(bill.nightPrice)} ed`] : []),
      ],
      summary:
        bill.topDv === null
          ? 'Sama noc w klinice.'
          : `Cena wg najtrudniejszego zabiegu (PT ${bill.topDv}): ${formatEddies(bill.carePrice)} ed — reszta w cenie, bez zwrotów.`,
    },
    [user.id, visit.patient.ownerId],
  );

  // Zabiegi po kolei, Ustabilizowanie pierwsze. Zegar: jedna propozycja na
  // całą wizytę (leczenie ambulatoryjne, „najwyżej 4 godziny”, s. 225), przy
  // ostatniej karcie Leczenia.
  const lastTreatment = bill.items.map((item) => item.kind).lastIndexOf('treatment');
  for (const [index, item] of bill.items.entries()) {
    const request: CpredRollRequest =
      item.kind === 'stabilize'
        ? { kind: 'stabilize', skillId: item.skillId, stabilizeTokenId: visit.patientToken.id }
        : {
            kind: 'treatInjury',
            treatMode: 'treatment',
            treatTokenId: visit.patientToken.id,
            treatInjuryId: item.injuryId!,
            treatSkillId: item.skillId,
          };
    await performCharacterRoll(deps, {
      campaignId,
      user: gm,
      sceneId: visit.scene.id,
      payload: { characterId: visit.doctor.id, request, visibility: 'public' },
      clock:
        item.kind === 'treatment' && index === lastTreatment
          ? { minutes: 240, label: `Wizyta u: ${doctorName} → ${visit.patient.name}` }
          : null,
    });
  }

  if (bill.night) {
    // Karta czytana od nowa: Ustabilizowanie sprzed chwili otworzyło leczenie.
    const fresh = await prisma.character.findUnique({ where: { id: visit.patient.id } });
    if (fresh) {
      await performRestDay(deps, campaignId, user, fresh, {
        sceneId: visit.scene.id,
        title: 'Noc w klinice',
        lead: `Łóżko u: ${doctorName}`,
      });
    }
  }
  return { total: bill.total };
}
