/**
 * Płatne leczenie u lekarza-NPC-a (etap 66h2, s. 225).
 *
 * „Idziesz do szpitala i płacisz”: lekarz z karty NPC-a z włączonym
 * `medicalService` robi to, co Medyk drużyny robi kubkiem — Ustabilizowanie
 * i Leczenie Ran Krytycznych — tylko że Test rzuca serwer z jego karty, a gracz
 * płaci z góry. Cena nie jest sumą zabiegów: płaci się wyłącznie za zabieg
 * o najwyższym PT, reszta wizyty jest w cenie (s. 225). Do tego nocleg za noc.
 *
 * Moduł czysty: z kart pacjenta i lekarza składa **ofertę** (co da się zrobić,
 * którą gałęzią zdania i przeciw jakiemu PT), a z zaznaczonych pozycji —
 * **rachunek**. Te same dwie funkcje liczą okno gracza (przez `clinic:offer`)
 * i zapłatę na serwerze (`clinic:treat`), więc cena w oknie i cena pobrana nie
 * mają jak się rozjechać. PT czyta się z ran pacjenta (zdanie z tabeli), a nie
 * od klienta — tak samo jak przy kubku.
 */

import type { CpredCharacterData, CpredRegistry } from './character.js';
import {
  CPRED_FIRST_AID_SKILL_ID,
  CPRED_PARAMEDIC_SKILL_ID,
  CPRED_STABILIZE_DV,
  cpredSheetWoundState,
  planCpredRoll,
  type CpredRollRequest,
} from './rolls.js';
import { cpredSheetHpMax } from './statblock.js';
import { cpredCareRefusal, cpredTreatmentOptions, type CpredCareOption } from './treatment.js';

/**
 * Progi cennika leczenia szpitalnego (s. 225): najwyższe PT zabiegu wizyty →
 * cena. Od najwyższego; PT między progami bierze niższy próg („PT 17 lub
 * wyższy”), a wszystko poniżej PT 13 — najniższy.
 */
export const CPRED_CLINIC_PRICE_TIERS: readonly { dv: number; price: number }[] = [
  { dv: 17, price: 1000 },
  { dv: 15, price: 500 },
  { dv: 13, price: 100 },
  { dv: 0, price: 50 },
];

/** Noc w szpitalu (s. 225) — Premium. */
export const CPRED_CLINIC_NIGHT_PRICE = 100;

/** Cena wizyty z PT jej zabiegów: tylko najwyższe się liczy. Pusta lista — 0. */
export function cpredClinicPrice(dvs: readonly number[]): number {
  if (dvs.length === 0) return 0;
  const top = Math.max(...dvs);
  return CPRED_CLINIC_PRICE_TIERS.find((tier) => top >= tier.dv)!.price;
}

/** Jedna pozycja oferty — Ustabilizowanie albo Leczenie jednej Rany. */
export interface CpredClinicItem {
  /** `stabilize` albo `injury:<id rany>` — tym klient zaznacza pozycję. */
  id: string;
  kind: 'stabilize' | 'treatment';
  /** „Ustabilizowanie” albo nazwa Rany. */
  label: string;
  /** Umiejętność, którą lekarz to zrobi (id rejestru albo `medicine.surgery`). */
  skillId: string;
  skillName: string;
  dv: number;
  /** Id rany na karcie pacjenta — dla `treatment`. */
  injuryId?: string;
}

/** Rana, której ten lekarz nie leczy — z powodem, żeby okno nie milczało. */
export interface CpredClinicSkip {
  label: string;
  reason: string;
}

export interface CpredClinicOffer {
  items: CpredClinicItem[];
  skipped: CpredClinicSkip[];
}

export const CPRED_CLINIC_STABILIZE_ID = 'stabilize';
const INJURY_PREFIX = 'injury:';

/**
 * Czy pacjent potrzebuje Ustabilizowania: ranny i bez rozpoczętego leczenia
 * naturalnego, albo leżący na zerze (wtedy zawsze — s. 222).
 */
function needsStabilizing(patient: CpredCharacterData): boolean {
  if (patient.hpCurrent < 1) return true;
  return patient.hpCurrent < cpredSheetHpMax(patient) && !patient.recovery.stabilized;
}

/** Suma modyfikatorów Testu lekarza — tym porównuje się gałęzie. `null` — nie rzuci. */
function healerBonus(
  doctor: CpredCharacterData,
  registry: CpredRegistry,
  request: CpredRollRequest,
): number | null {
  const planned = planCpredRoll(doctor, registry, request);
  return planned.ok ? planned.plan.modifierTotal : null;
}

/**
 * Co ten lekarz zrobi temu pacjentowi.
 *
 * Ustabilizowanie, gdy potrzebne: PT z progu ran pacjenta, Umiejętność —
 * lepsza z Pierwszej pomocy i Ratownictwa medycznego lekarza (jak kubek bez
 * wskazania). Każda Rana: gałąź zdania z tabeli, którą lekarz ma największy
 * zapas nad PT; przy remisie niższe PT (taniej). Rana bez gałęzi („Nd.”) albo
 * tylko z Chirurgią u lekarza bez niej idzie do `skipped`.
 */
export function cpredClinicOffer(
  patient: CpredCharacterData,
  doctor: CpredCharacterData,
  registry: CpredRegistry,
): CpredClinicOffer {
  const items: CpredClinicItem[] = [];
  const skipped: CpredClinicSkip[] = [];

  if (needsStabilizing(patient)) {
    const state = cpredSheetWoundState(patient);
    const dv = CPRED_STABILIZE_DV[state];
    let best: { skillId: string; name: string; bonus: number } | null = null;
    for (const skillId of [CPRED_FIRST_AID_SKILL_ID, CPRED_PARAMEDIC_SKILL_ID]) {
      const skill = registry.skills.find((entry) => entry.id === skillId);
      if (!skill) continue;
      const bonus = healerBonus(doctor, registry, {
        kind: 'stabilize',
        skillId,
        stabilizeDv: dv,
        stabilizeTokenId: 'clinic',
      });
      if (bonus === null) continue;
      if (!best || bonus > best.bonus) best = { skillId, name: skill.name, bonus };
    }
    if (best) {
      items.push({
        id: CPRED_CLINIC_STABILIZE_ID,
        kind: 'stabilize',
        label: 'Ustabilizowanie',
        skillId: best.skillId,
        skillName: best.name,
        dv,
      });
    }
  }

  for (const injury of patient.criticalInjuries) {
    const options = cpredTreatmentOptions(injury);
    if (options.length === 0) {
      skipped.push({ label: injury.name, reason: 'Tej Rany nie leczy żaden zabieg z tabeli.' });
      continue;
    }
    let best: { option: CpredCareOption; margin: number } | null = null;
    let refusal: string | null = null;
    for (const option of options) {
      const refused = cpredCareRefusal(option, doctor, registry);
      if (refused) {
        refusal = refused;
        continue;
      }
      const bonus = healerBonus(doctor, registry, {
        kind: 'treatInjury',
        treatDv: option.dv,
        treatTokenId: 'clinic',
        treatInjuryId: injury.id,
        treatSkillId: option.skillId,
      });
      if (bonus === null) continue;
      const margin = bonus - option.dv;
      if (!best || margin > best.margin || (margin === best.margin && option.dv < best.option.dv)) {
        best = { option, margin };
      }
    }
    if (!best) {
      skipped.push({
        label: injury.name,
        reason: refusal ?? 'Ten lekarz nie ma Umiejętności, której wymaga ta Rana.',
      });
      continue;
    }
    items.push({
      id: `${INJURY_PREFIX}${injury.id}`,
      kind: 'treatment',
      label: injury.name,
      skillId: best.option.skillId,
      skillName: best.option.name,
      dv: best.option.dv,
      injuryId: injury.id,
    });
  }
  return { items, skipped };
}

export type CpredClinicProblem = 'NOTHING_SELECTED' | 'UNKNOWN_CLINIC_ITEM';

export interface CpredClinicBill {
  items: CpredClinicItem[];
  night: boolean;
  /** Najwyższe PT zaznaczonych zabiegów; `null` — sam nocleg. */
  topDv: number | null;
  /** Cena zabiegów wg najwyższego PT. */
  carePrice: number;
  nightPrice: number;
  total: number;
}

/**
 * Rachunek za zaznaczone pozycje oferty i ewentualny nocleg. Pozycja spoza
 * oferty to odmowa (oferta mogła się zmienić między oknem a zapłatą — klient
 * pyta wtedy od nowa), pusta wizyta też.
 */
export function cpredClinicBill(
  offer: CpredClinicOffer,
  selected: readonly string[],
  night: boolean,
): { ok: true; bill: CpredClinicBill } | { ok: false; error: CpredClinicProblem } {
  const unique = [...new Set(selected)];
  const items: CpredClinicItem[] = [];
  for (const id of unique) {
    const item = offer.items.find((entry) => entry.id === id);
    if (!item) return { ok: false, error: 'UNKNOWN_CLINIC_ITEM' };
    items.push(item);
  }
  if (items.length === 0 && !night) return { ok: false, error: 'NOTHING_SELECTED' };
  // Kolejność zabiegów jest kolejnością oferty: najpierw Ustabilizowanie.
  items.sort((a, b) => offer.items.indexOf(a) - offer.items.indexOf(b));
  const dvs = items.map((item) => item.dv);
  const carePrice = cpredClinicPrice(dvs);
  const nightPrice = night ? CPRED_CLINIC_NIGHT_PRICE : 0;
  return {
    ok: true,
    bill: {
      items,
      night,
      topDv: dvs.length > 0 ? Math.max(...dvs) : null,
      carePrice,
      nightPrice,
      total: carePrice + nightPrice,
    },
  };
}

/** Czy karta przyjmuje pacjentów — pole `medicalService`, brak znaczy nie. */
export function cpredOffersMedicalService(
  data: Pick<CpredCharacterData, 'medicalService' | 'container'>,
): boolean {
  return data.medicalService === true && !data.container;
}

/* ------------------------------------------------------------------ *
 * Protokół (`clinic:offer`, `clinic:treat`)
 * ------------------------------------------------------------------ */

/** Klient → serwer: co ten lekarz zrobi tej postaci i za ile. */
export interface ClinicOfferPayload {
  /** Figura lekarza — uchwytem jest żeton, bo karty NPC-a gracz nie ma. */
  doctorTokenId: string;
  /** Karta pacjenta: własna gracza (MG — dowolna przy lekarzu). */
  characterId: string;
}

export interface ClinicOfferResult {
  doctorName: string;
  patientName: string;
  items: CpredClinicItem[];
  skipped: CpredClinicSkip[];
  nightPrice: number;
  /** Gotówka pacjenta — okno wyszarza „Zapłać”, gdy nie starcza. */
  eddies: number;
}

/** Klient → serwer: „Zapłać i lecz”. */
export interface ClinicTreatPayload extends ClinicOfferPayload {
  /** Id zaznaczonych pozycji oferty. */
  items: string[];
  night: boolean;
  /** Suma, którą pokazało okno — inna po stronie serwera to `QUOTE_CHANGED`. */
  expectTotal: number;
}

export interface ClinicTreatResult {
  total: number;
}
