import type { CyberwareBodySlot } from './systems/cpred/cyberware.js';
import type { CpredChromeService } from './systems/cpred/chromeclinic.js';
import { formatEddies } from './systems/cpred/pricing.js';

/**
 * Zamówienie u Medyka gracza (etap 77, decyzja MG z 03.12.2026; do 03.12 —
 * prośba o operację z negocjacją ceny, #41).
 *
 * Pacjent stoi przy figurze Medyka gracza i wybiera w oknie „🦾 Cyborgizacje…”
 * to samo, co u NPC-a: montaż z plecaka, wyjęcie albo terapię, po cenniku, bez
 * negocjacji. Zamówienie trafia kartą czatu do właściciela karty Medyka, a ten
 * tylko zatwierdza „Operuję” albo odmawia; pacjent może wycofać. Pieniądze
 * schodzą i Testy padają dopiero po „Operuję” — z karty Medyka, przez tę samą
 * drogę co u NPC-a (`realtime/chrome-clinic.ts`).
 *
 * Karta czatu rodzaju `surgery` jest **jedynym** źródłem prawdy o tym, co ma się
 * stać — serwer czyta z niej pacjenta, Medyka, figurę, pozycję oferty, pudełko
 * i cenę, a klient podaje wyłącznie decyzję. Przy „Operuję” serwer składa
 * ofertę od nowa: inna cena albo pozycja, która zniknęła, to odmowa, a nie
 * operacja za inne pieniądze.
 */
export interface SurgeryRequestEntry {
  patientId: string;
  patientName: string;
  patientOwnerId: string | null;
  surgeonId: string;
  surgeonName: string;
  surgeonOwnerId: string | null;
  /** Etap 77: figura Medyka — zasięg ręki liczy się od nowa przy „Operuję”. */
  surgeonTokenId?: string;
  /** Etap 77: pozycja oferty (`CpredChromeItem.id`). Brak — karta #41 sprzed 03.12. */
  itemId?: string;
  service?: CpredChromeService;
  /** Etap 77: cena z cennika, bez negocjacji. */
  price?: number;
  /** Nazwa wszczepu albo terapii. */
  entryName: string;
  /** PT Testu z karty Medyka (s. 226, s. 230); `null` — bez Testu. */
  dv: number | null;
  /** Miejsce montażu („Klinika”) — do zdania na karcie. */
  place: string;
  /** Pudełko sylwetki przy montażu. */
  bodySlot?: CyberwareBodySlot;
  /** Etap 79d2 (B8): Umiejętność Czipu Umiejętności wybrana przed zapłatą. */
  skillId?: string;
  /** Etap 79e2: broń albo dek, które Medyk wbuduje w rękę — wybór zamawiającego. */
  builtInRowId?: string;
  /** #41 (do 03.12): wpis, rodzaj płatności, cena domyślna, Chirurgia i wycena. */
  entryId?: string;
  payment?: 'full' | 'installOnly';
  defaultPrice?: number;
  surgery?: number;
  quote?: number;
  /** Wypełniane, gdy sprawa jest zamknięta. `price` — ile naprawdę zapłacono. */
  resolution?: { kind: SurgeryResolutionKind; byName: string; price?: number };
}

/**
 * `failed` — Medyk operował, ale Test montażu nie wyszedł: wszczep zniszczony
 * (s. 226), pieniądze i tak zeszły (31.10.2026, oględziny netrunnerki).
 */
export type SurgeryResolutionKind = 'operated' | 'failed' | 'declined' | 'cancelled';

export const SURGERY_RESOLUTION_LABELS: Record<SurgeryResolutionKind, string> = {
  operated: 'Zoperowane',
  failed: 'Nieudana, wszczep zniszczony',
  declined: 'Medyk odmówił',
  cancelled: 'Wycofane',
};

export function isSurgeryOpen(entry: SurgeryRequestEntry): boolean {
  return entry.resolution === undefined;
}

/**
 * Strona Medyka: „Operuję" / „Odmawiam". MG w zastępstwie, jak przy przekazaniu
 * (`mayAnswerInventoryMove`) — stół nie ma stać, bo ktoś wyszedł po kawę.
 */
export function maySurgeonAnswer(
  entry: SurgeryRequestEntry,
  userId: string,
  isGm: boolean,
): boolean {
  if (!isSurgeryOpen(entry)) return false;
  return isGm || entry.surgeonOwnerId === userId;
}

/** Strona pacjenta: „Wycofaj". */
export function mayPatientAnswer(
  entry: SurgeryRequestEntry,
  userId: string,
  isGm: boolean,
): boolean {
  if (!isSurgeryOpen(entry)) return false;
  return isGm || entry.patientOwnerId === userId;
}

/** „Kowal → Iskra: Cyberoko" — nagłówek karty i tekst wiersza czatu. */
export function surgeryHeadline(entry: SurgeryRequestEntry): string {
  return `${entry.patientName} → ${entry.surgeonName}: ${entry.entryName}`;
}

/** Etap 77: wyjęcie i terapia nie są „operacją” — plakietka mówi, co się stało. */
const SERVICE_RESOLUTION_LABELS: Partial<
  Record<CpredChromeService, Partial<Record<SurgeryResolutionKind, string>>>
> = {
  remove: { operated: 'Wyjęte do Wyposażenia' },
  therapy: { operated: 'Terapia udana', failed: 'Terapia nieudana' },
  harvest: { operated: 'Wyjęte z ciała', failed: 'Wszczep zniszczony' },
  clean: { operated: 'Oczyszczone', failed: 'Wszczep zniszczony' },
};

/** Plakietka zamkniętej karty: „Zoperowane — 5 000 ed", „Wycofane". */
export function surgeryResolutionLabel(entry: SurgeryRequestEntry): string {
  const resolution = entry.resolution;
  if (!resolution) return '';
  const label =
    (entry.service && SERVICE_RESOLUTION_LABELS[entry.service]?.[resolution.kind]) ??
    SURGERY_RESOLUTION_LABELS[resolution.kind];
  // 0 ed — montaż opłacony przy zakupie albo Oczyszczeniu (MG 13.12): sama decyzja.
  return !resolution.price ? label : `${label} — ${formatEddies(resolution.price)} ed`;
}
