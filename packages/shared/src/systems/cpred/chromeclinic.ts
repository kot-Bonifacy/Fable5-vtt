/**
 * Chrom u Medyka (etap 77, zlecenie MG z 03.12.2026).
 *
 * Gracz kupuje chrom jak każdy towar, ale wszczepia go **wyłącznie u Medyka
 * z Chirurgią, stojąc obok jego figury** — u NPC-a, który „Przyjmuje
 * pacjentów” (Doktor Wróbel), albo u postaci gracza z tą Specjalizacją.
 * Ripperdoc to nie osobna Rola, tylko Medyk z Chirurgią (s. 149).
 *
 * Moduł czysty, bliźniak `clinic.ts`: z kart pacjenta i Medyka (i półki, którą
 * podaje serwer z asortymentu sklepu) składa **ofertę** okna „🦾 Cyborgizacje…”,
 * a z wybranej pozycji — **rachunek**. Te same dwie funkcje liczą okno gracza
 * (`chrome:offer`) i zapłatę na serwerze (`chrome:operate`), więc cena w oknie
 * i cena pobrana nie mają jak się rozjechać.
 *
 * Cztery usługi (decyzje MG z 03.12):
 *
 *  - **Z półki** — wszczep ze sklepu Medyka-NPC-a za cenę katalogową × mnożnik
 *    sklepu, operacja w cenie (s. 111). Test montażu z karty Medyka.
 *  - **Z plecaka** — wszczep z Wyposażenia pacjenta za robociznę s. 375
 *    (`CYBERWARE_INSTALL_COST`, cennik domowy), także kupiony w Kompendium.
 *  - **Wyjęcie** — wszczep wraca do Wyposażenia, płaci się tę samą robociznę;
 *    bez Testu, zablokowane, dopóki w podstawie siedzą opcje.
 *  - **Terapia** — tydzień terapii (s. 230), Test Technologii Medycznej
 *    z karty Medyka; Medyk bez tej Umiejętności terapii nie prowadzi.
 */

import type { CpredCharacterData, CpredRegistry, CpredWeaponRow } from './character.js';
import type { CompendiumEntry, CyberwareEntry, ResolvedWeapon } from './compendium.js';
import {
  cpredChromeCarrierCandidates,
  cpredChromeCarrierSpecOf,
  type CpredChromeCarrierKind,
} from './cyberweapons.js';
import { cpredBuildInDeckOptions, cpredIsCyberdeckPiece } from './cyberdeck.js';
import {
  CYBERWARE_BIO_LIMB_LABELS,
  CYBERWARE_BODY_SLOT_LABELS,
  CYBERWARE_INSTALL_COST,
  CYBERWARE_INSTALL_DV,
  CYBERWARE_INSTALL_LABELS,
  HUMANITY_THERAPIES,
  HUMANITY_THERAPY_DEFINITIONS,
  bodySlotsForRow,
  cyberwareAllowsSelfInstall,
  cyberwareCapacity,
  cyberwareChipSockets,
  cyberwareInstallRefusal,
  cyberwareIsBioBox,
  cyberwarePlacedSlot,
  cyberwareSlotFamily,
  cyberwareSlotsTaken,
  humanityMaxWith,
  type CyberwareBodySlot,
  type CyberwareInstall,
  type CyberwareInstallRefusal,
  type CyberwareInstallation,
  type HumanityTherapy,
} from './cyberware.js';
import { cpredOffersMedicalService } from './clinic.js';
import { cpredIsSkillChip } from './chromestats.js';
import { cpredMedicineSkillLevel } from './roleability.js';

/* ------------------------------------------------------------------ *
 * Kto jest Medykiem-chirurgiem
 * ------------------------------------------------------------------ */

/**
 * Czy ta karta wszczepia chrom innym (rozstrzygnięcie 77): Medyk z Chirurgią
 * ≥ 1 (`medicine.surgery` — Umiejętność wyłącznie z Medycyny, więc nikt poza
 * Medykiem jej nie ma). NPC dodatkowo „Przyjmuje pacjentów” (`medicalService`),
 * jak klinika; Medyk gracza — zawsze, gdy ma Chirurgię. Pojemnik nigdy.
 */
export function cpredSurgeonOffers(
  data: CpredCharacterData,
  registry: CpredRegistry,
  owned: boolean,
): boolean {
  if (data.container) return false;
  if (!owned && !cpredOffersMedicalService(data)) return false;
  return cpredMedicineSkillLevel(data, registry, 'medicine.surgery') >= 1;
}

/**
 * Czy gracz montuje i wyjmuje ten wszczep sam, bez Medyka (zmiana decyzji MG
 * z 03.12): wpis albo wiersz „Bez operacji” — czip wkłada się w Gniazdo jak
 * kartę, nie ma PT ani czego oblać. Wiersz sprzed etapu 23a bez miejsca
 * montażu, ale z `chip` — też. Galeria (s. 226) zostaje u Medyka.
 */
export function cyberwarePlayerPlugsIn(item: {
  install?: CyberwareInstall;
  chip?: boolean;
}): boolean {
  return item.install === 'none' || (item.install === undefined && item.chip === true);
}

/** Czy ten Medyk prowadzi terapię Człowieczeństwa — Technologia Medyczna ≥ 1 (decyzja MG 03.12). */
export function cpredSurgeonTreatsHumanity(
  data: CpredCharacterData,
  registry: CpredRegistry,
): boolean {
  return cpredMedicineSkillLevel(data, registry, 'medicine.medtech') >= 1;
}

/* ------------------------------------------------------------------ *
 * Wyjęcie: najpierw opcje, potem podstawa
 * ------------------------------------------------------------------ */

/**
 * Czy ten wiersz da się wyjąć, nie zostawiając opcji bez podstawy (rozstrzygnięcie
 * 77: „najpierw wyjmuje się opcje”). Odmowa `HAS_OPTIONS`, gdy po wyjęciu:
 *
 *  - w pudełku podstawy zostałaby jakakolwiek opcja jej rodziny (cyberręka
 *    z Pazurami, Sprzęg z Gniazdem czipów);
 *  - rodzinie zabrakłoby gniazd na to, co w niej siedzi (podstawa bez pudełka);
 *  - czipy nie zmieściłyby się w pozostałych Gniazdach czipów.
 *
 * `null` — wolno. Nieznany wiersz też `null`; brak wiersza rozstrzyga wołający.
 */
export function cyberwareRemovalBlock(
  rows: readonly (CyberwareInstallation & { id: string; bodySlot?: CyberwareBodySlot })[],
  rowId: string,
): 'HAS_OPTIONS' | null {
  const row = rows.find((entry) => entry.id === rowId);
  if (!row) return null;
  const rest = rows.filter((entry) => entry.id !== rowId);

  // Czipy blokują tylko wyjęcie tego, co daje im Gniazda (etap 79h2: statysta
  // MG z czipem bez Gniazda nie zamyka wyjęcia reszty chromu).
  const chipsAfter = cyberwareChipSockets(rest);
  if (
    chipsAfter.used > chipsAfter.capacity &&
    chipsAfter.capacity < cyberwareChipSockets(rows).capacity
  ) {
    return 'HAS_OPTIONS';
  }
  // Etap 79d1 (B5): bez Systemu nasłuchowego cyberaudio traci jego gniazda.
  if (row.extraSlotsFamily && (row.extraSlots ?? 0) > 0) {
    const after = cyberwareCapacity(rest).find((entry) => entry.type === row.extraSlotsFamily);
    if (after && after.used > after.capacity) return 'HAS_OPTIONS';
  }
  if (row.foundation !== true) return null;

  const family = cyberwareSlotFamily(row);
  if (!family) return null;
  const options = rest.filter(
    (entry) => entry.foundation !== true && cyberwareSlotFamily(entry) === family,
  );
  if (options.length === 0) return null;
  const slot = cyberwarePlacedSlot(row);
  if (slot !== null && options.some((entry) => cyberwarePlacedSlot(entry) === slot)) {
    return 'HAS_OPTIONS';
  }
  const foundations = rest.filter(
    (entry) => entry.foundation === true && cyberwareSlotFamily(entry) === family,
  );
  if (foundations.length === 0) return 'HAS_OPTIONS';
  const capacity = foundations.reduce((sum, entry) => sum + (entry.slots ?? 0), 0);
  const used = options.reduce((sum, entry) => sum + cyberwareSlotsTaken(entry), 0);
  return used > capacity ? 'HAS_OPTIONS' : null;
}

/* ------------------------------------------------------------------ *
 * Oferta
 * ------------------------------------------------------------------ */

export const CPRED_CHROME_SERVICES = [
  'shelf',
  'backpack',
  'clean',
  'remove',
  'therapy',
  'harvest',
] as const;
export type CpredChromeService = (typeof CPRED_CHROME_SERVICES)[number];

export const CPRED_CHROME_SERVICE_LABELS: Record<CpredChromeService, string> = {
  shelf: 'Z półki',
  backpack: 'Z plecaka',
  clean: 'Oczyszczenie',
  remove: 'Wyjęcie',
  therapy: 'Terapia',
  harvest: 'Z ciała',
};

/**
 * Dlaczego pozycja oferty stoi wyszarzona: odmowy gniazd z s. 111, opcje
 * w podstawie, Człowieczeństwo już maksymalne, Medyk bez Technologii Medycznej,
 * wszczep, którego sam sobie nie wszczepisz (s. 226).
 */
export type CpredChromeBlock =
  | CyberwareInstallRefusal
  | 'HAS_OPTIONS'
  | 'HUMANITY_FULL'
  | 'NO_MEDTECH_SKILL'
  | 'SELF_INSTALL'
  /** Etap 79e2 (G3a, REK-03): w Wyposażeniu nie ma czego wbudować. */
  | 'NO_MELEE_TO_BUILD_IN'
  | 'NO_RANGED_TO_BUILD_IN'
  | 'NO_DECK_TO_BUILD_IN';

export const CPRED_CHROME_BLOCK_MESSAGES: Record<
  Exclude<CpredChromeBlock, CyberwareInstallRefusal>,
  string
> = {
  HAS_OPTIONS: 'Najpierw trzeba wyjąć opcje, które w tym siedzą.',
  HUMANITY_FULL: 'Człowieczeństwo jest już maksymalne — terapia nic nie przywróci.',
  NO_MEDTECH_SKILL: 'Ten Medyk nie ma Technologii Medycznej — terapii nie poprowadzi.',
  SELF_INSTALL: 'Sam sobie tego nie wszczepisz — poza galerią potrzebny jest ktoś drugi (s. 226).',
  NO_MELEE_TO_BUILD_IN:
    'Najpierw kup jednoręczną broń białą (lekką, średnią albo dużą) — Medyk wbuduje ją w rękę.',
  NO_RANGED_TO_BUILD_IN:
    'Najpierw kup jednoręczną broń dystansową — Medyk wbuduje ją w rękę razem z dodatkami.',
  NO_DECK_TO_BUILD_IN: 'Najpierw kup cyberdek — Medyk wbuduje go w rękę (dek nie jest w cenie).',
};

/** Co wszczep wbudowuje w rękę (etap 79e2): broń białą, dystansową albo dek. */
export type CpredChromeBuiltInKind = CpredChromeCarrierKind | 'deck';

/**
 * Wybór przed zapłatą przy wszczepie, który niesie rzecz pacjenta (etap 79e2,
 * decyzje MG z 05.12): broń z Wyposażenia (Wysuwana broń biała / dystansowa)
 * albo dek (Cyberdek — z plecaka albo podpięty). Wybór jest obowiązkowy.
 */
export interface CpredChromeBuiltIn {
  kind: CpredChromeBuiltInKind;
  /** `id` — wiersz broni, wiersz Wyposażenia z dekiem albo `CPRED_PLUGGED_DECK_SOURCE`. */
  options: { id: string; label: string }[];
}

/** Katalog wołającego dla rzeczy, które wszczep wbudowuje. */
export interface CpredChromeBuiltInLookup {
  entryOf: (id: string) => CompendiumEntry | undefined;
  /** Broń wiersza tak, jak ją widzi stół (`cpredRowWeapon`); `null` — bez wpisu. */
  resolveWeaponRow: (row: CpredWeaponRow) => ResolvedWeapon | null;
}

/** Czy ten wszczep coś wbudowuje — i co da się wbudować w rękę tego pacjenta. */
export function cpredChromeBuiltInFor(
  patient: CpredCharacterData,
  entry: Pick<CyberwareEntry, 'id' | 'name'>,
  lookup: CpredChromeBuiltInLookup,
): CpredChromeBuiltIn | null {
  const piece = { compendiumId: entry.id, name: entry.name };
  const carrier = cpredChromeCarrierSpecOf(piece);
  if (carrier) {
    return {
      kind: carrier.carries,
      options: cpredChromeCarrierCandidates(
        patient.weapons,
        carrier.carries,
        lookup.resolveWeaponRow,
      ).map((row) => ({ id: row.id, label: row.name })),
    };
  }
  if (cpredIsCyberdeckPiece(piece)) {
    return {
      kind: 'deck',
      options: cpredBuildInDeckOptions(patient, lookup.entryOf).map((option) => ({
        id: option.source,
        label: option.label,
      })),
    };
  }
  return null;
}

const BUILT_IN_EMPTY: Record<CpredChromeBuiltInKind, CpredChromeBlock> = {
  melee: 'NO_MELEE_TO_BUILD_IN',
  ranged: 'NO_RANGED_TO_BUILD_IN',
  deck: 'NO_DECK_TO_BUILD_IN',
};

/**
 * Wybrana rzecz do wbudowania (etap 79e2): pozycja bez `builtIn` nie bierze
 * niczego (`undefined`), z `builtIn` — wymaga jednej z jej opcji.
 */
export function cpredChromeBuiltInChoice(
  builtIn: CpredChromeBuiltIn | null | undefined,
  raw: unknown,
):
  | { ok: true; source: string | undefined }
  | { ok: false; error: 'BUILT_IN_REQUIRED' | 'BUILT_IN_MISMATCH' } {
  const given = typeof raw === 'string' && raw.length > 0 ? raw : undefined;
  if (!builtIn) {
    return given === undefined
      ? { ok: true, source: undefined }
      : { ok: false, error: 'BUILT_IN_MISMATCH' };
  }
  if (given === undefined) return { ok: false, error: 'BUILT_IN_REQUIRED' };
  if (!builtIn.options.some((option) => option.id === given)) {
    return { ok: false, error: 'BUILT_IN_MISMATCH' };
  }
  return { ok: true, source: given };
}

export const CPRED_CHROME_BUILT_IN_MESSAGES: Record<
  'BUILT_IN_REQUIRED' | 'BUILT_IN_MISMATCH',
  string
> = {
  BUILT_IN_REQUIRED: 'Wybierz, co Medyk wbuduje w rękę — broń albo dek z Wyposażenia.',
  BUILT_IN_MISMATCH: 'Tej rzeczy nie da się wbudować w ten wszczep — wybierz z listy.',
};

/** Pudełko sylwetki do wyboru przy montażu — z odmową s. 111 w tym miejscu albo bez. */
export interface CpredChromeSlotChoice {
  slot: CyberwareBodySlot;
  refusal: CyberwareInstallRefusal | null;
  /** Etap 79d1 (B3): opcja idzie w rękę albo nogę biologiczną (pudełko bez podstawy). */
  bio?: boolean;
}

/** „Prawa cyberręka” albo „Prawa ręka (biologiczna)” — pole „Miejsce” okna Medyka. */
export function cpredChromeSlotLabel(choice: CpredChromeSlotChoice): string {
  return (
    (choice.bio ? CYBERWARE_BIO_LIMB_LABELS[choice.slot] : undefined) ??
    CYBERWARE_BODY_SLOT_LABELS[choice.slot]
  );
}

/** Jedna pozycja okna „🦾 Cyborgizacje…”. */
export interface CpredChromeItem {
  /**
   * `shelf:<wpis>`, `gear:<wpis>`, `clean:<wiersz Wyposażenia>`,
   * `remove:<wiersz>`, `therapy:<rodzaj>` —
   * tym klient wybiera pozycję. Plecak liczy się po wpisie, nie po wierszu:
   * montaż zdejmuje sztukę wpisu (ulepszoną pierwszą), jak „Znaleziony”.
   */
  id: string;
  service: CpredChromeService;
  /** Nazwa wszczepu albo terapii. */
  label: string;
  /** Wpis Kompendium wszczepu (półka, plecak, wyjęcie wiersza z wpisem). */
  entryId?: string;
  /** Wiersz cyborgizacji pacjenta — przy wyjęciu; ciała — przy pozyskaniu (79h2). */
  rowId?: string;
  /** Etap 79h2 (G14): figura ciała, z którego Medyk wyjmuje chrom. */
  bodyTokenId?: string;
  /** Etap 79h2 (G14): nazwa ciała przy stole — nagłówek grupy w oknie. */
  bodyName?: string;
  therapy?: HumanityTherapy;
  /** Sztuk w plecaku. */
  qty?: number;
  price: number;
  /**
   * PT Testu z karty Medyka; `null` — bez Testu (wyjęcie, „Bez operacji”).
   * Pozyskanie z ciała ma PT montażu (s. 226).
   */
  dv: number | null;
  /** Miejsce montażu („Klinika”) — przy montażu i wyjęciu. */
  place?: string;
  /** Montaż: pudełka do wyboru; puste — wszczep bez miejsca na sylwetce. */
  slots?: CpredChromeSlotChoice[];
  /** Powód wyszarzenia; brak — można zamawiać. */
  blocked?: CpredChromeBlock;
  /**
   * Etap 79d2 (B8, #95): Czip Umiejętności — Umiejętność wybiera się przed
   * zapłatą. `recorded` — Umiejętności nagrane na czipach tego wpisu
   * w Wyposażeniu (wyjęte wcześniej), `blank` — czy jest czip jeszcze bez
   * Umiejętności (na półce zawsze). Brak pola — to nie Czip Umiejętności.
   */
  chipSkill?: { recorded: string[]; blank: boolean };
  /**
   * Etap 79e2 (G3a, REK-03): broń albo dek z Wyposażenia, które Medyk wbuduje
   * w rękę — wybór obowiązkowy przed zapłatą. Brak pola — wszczep nic nie niesie.
   */
  builtIn?: CpredChromeBuiltIn;
}

export interface CpredChromeOffer {
  items: CpredChromeItem[];
}

/** Wszczep na półce Medyka z ceną już policzoną przez serwer (katalog × mnożnik sklepu). */
export interface CpredChromeShelfEntry {
  entry: CyberwareEntry;
  price: number;
}

const SHELF = 'shelf:';
const GEAR = 'gear:';
const REMOVE = 'remove:';
const THERAPY = 'therapy:';
const HARVEST = 'harvest:';
const CLEAN = 'clean:';

/**
 * Ciało przy Medyku (etap 79h2, G14): figura NPC-a, który leży albo nie żyje,
 * w zasięgu ręki Medyka. Listę zbiera serwer — on wie, kto leży i gdzie stoi.
 */
export interface CpredChromeBody {
  tokenId: string;
  /** Nazwa przy stole (alias NPC-a), nie nazwa karty. */
  name: string;
  data: CpredCharacterData;
}

/**
 * Czy ten wszczep wyjmuje się z ciała u Medyka (G14). Czip „Bez operacji” — nie:
 * podręcznik daje go każdemu za Akcję (s. 226), więc bierze się go
 * w Przeszukaniu (`cpredBodyChipViews`, decyzja MG z 05.12).
 */
export function cpredHarvestable(row: { install?: CyberwareInstall; chip?: boolean }): boolean {
  return !cyberwarePlayerPlugsIn(row);
}

/** Robocizna s. 375 za montaż albo wyjęcie z tego miejsca (cennik domowy). „Bez operacji” — 0. */
export function cpredChromeLabourPrice(install: CyberwareInstall | undefined): number {
  return install ? CYBERWARE_INSTALL_COST[install] : 0;
}

function installDv(install: CyberwareInstall | undefined): number | null {
  return install ? CYBERWARE_INSTALL_DV[install] : null;
}

/**
 * Montaż jednego wpisu w to ciało: pudełka do wyboru z odmową w każdym i odmowa
 * pozycji — rodzinna, gdy pudełek nie ma, albo pierwsza, gdy żadne nie przyjmie.
 */
function installChoice(
  patient: CpredCharacterData,
  entry: CyberwareEntry,
  selfInstall: boolean,
  lookup?: CpredChromeBuiltInLookup,
): Pick<CpredChromeItem, 'slots' | 'blocked' | 'builtIn'> {
  if (selfInstall && !cyberwareAllowsSelfInstall(entry.install)) {
    return { slots: [], blocked: 'SELF_INSTALL' };
  }
  const placed = installSlots(patient, entry);
  // Etap 79e2: wszczep z bronią albo dekiem pacjenta stoi, dopóki nie ma czego wbudować.
  const builtIn = lookup ? cpredChromeBuiltInFor(patient, entry, lookup) : null;
  if (!builtIn) return placed;
  if (!placed.blocked && builtIn.options.length === 0) {
    return { ...placed, builtIn, blocked: BUILT_IN_EMPTY[builtIn.kind] };
  }
  return { ...placed, builtIn };
}

function installSlots(
  patient: CpredCharacterData,
  entry: CyberwareEntry,
): Pick<CpredChromeItem, 'slots' | 'blocked'> {
  // Etap 79d1 (G8): Rana Krytyczna zamyka swoje pudełko do wyleczenia.
  const slots: CpredChromeSlotChoice[] = bodySlotsForRow(entry).map((slot) => ({
    slot,
    refusal: cyberwareInstallRefusal(patient.cyberware, entry, slot, patient.criticalInjuries),
    ...(entry.bioLimb === true && cyberwareIsBioBox(patient.cyberware, slot) ? { bio: true } : {}),
  }));
  if (slots.length === 0) {
    const refusal = cyberwareInstallRefusal(patient.cyberware, entry);
    return refusal ? { slots, blocked: refusal } : { slots };
  }
  const open = slots.find((choice) => choice.refusal === null);
  return open ? { slots } : { slots, blocked: slots[0]!.refusal! };
}

/** Czip Umiejętności z Wyposażenia: nagrana Umiejętność albo „jeszcze pusty”. */
function addChipSkill(
  chipSkill: NonNullable<CpredChromeItem['chipSkill']>,
  skillId: string | undefined,
): void {
  if (!skillId) chipSkill.blank = true;
  else if (!chipSkill.recorded.includes(skillId)) chipSkill.recorded.push(skillId);
}

/**
 * Co ten Medyk zrobi temu pacjentowi.
 *
 * Kolejność okna: półka (kolejność katalogu), plecak (kolejność Wyposażenia),
 * wyjęcie (kolejność karty), terapie. Wszystkie pozycje są w ofercie także
 * wtedy, gdy nie da się ich zamówić — z powodem w `blocked`, żeby okno nie
 * milczało. Pacjent będący Medykiem (sam sobie) dostaje wyłącznie wszczepy
 * z galerii (s. 226) — wyjęcia i terapii sam sobie nie zrobi.
 */
export function cpredChromeOffer(
  patient: CpredCharacterData,
  surgeon: CpredCharacterData,
  shelf: readonly CpredChromeShelfEntry[],
  registry: CpredRegistry,
  entryOf: (id: string) => CompendiumEntry | undefined,
  options: {
    selfInstall?: boolean;
    /** Etap 79e2: broń wiersza karty — bez niej broni wniesionej nie widać w ofercie. */
    resolveWeaponRow?: (row: CpredWeaponRow) => ResolvedWeapon | null;
    /** Etap 79h2 (G14): ciała z chromem przy Medyku — zakładka „Z ciała”. */
    bodies?: readonly CpredChromeBody[];
  } = {},
): CpredChromeOffer {
  const selfInstall = options.selfInstall === true;
  const lookup: CpredChromeBuiltInLookup = {
    entryOf,
    resolveWeaponRow: options.resolveWeaponRow ?? (() => null),
  };
  const items: CpredChromeItem[] = [];

  for (const { entry, price } of shelf) {
    items.push({
      id: `${SHELF}${entry.id}`,
      service: 'shelf',
      label: entry.name,
      entryId: entry.id,
      price,
      dv: installDv(entry.install),
      ...(entry.install ? { place: CYBERWARE_INSTALL_LABELS[entry.install] } : {}),
      ...installChoice(patient, entry, selfInstall, lookup),
      ...(cpredIsSkillChip(entry) ? { chipSkill: { recorded: [], blank: true } } : {}),
    });
  }

  const seen = new Map<string, CpredChromeItem>();
  for (const row of patient.gear) {
    // Etap 80: brudny chrom wszczepia się dopiero po „Oczyszczeniu”.
    if (!row.compendiumId || row.ammo || row.dirty) continue;
    const known = seen.get(row.compendiumId);
    if (known) {
      known.qty = (known.qty ?? 0) + row.qty;
      if (known.chipSkill) addChipSkill(known.chipSkill, row.skillId);
      continue;
    }
    const entry = entryOf(row.compendiumId);
    if (!entry || entry.category !== 'cyberware') continue;
    const item: CpredChromeItem = {
      id: `${GEAR}${entry.id}`,
      service: 'backpack',
      label: entry.name,
      entryId: entry.id,
      qty: row.qty,
      price: cpredChromeLabourPrice(entry.install),
      dv: installDv(entry.install),
      ...(entry.install ? { place: CYBERWARE_INSTALL_LABELS[entry.install] } : {}),
      ...installChoice(patient, entry, selfInstall, lookup),
    };
    if (cpredIsSkillChip(entry)) {
      item.chipSkill = { recorded: [], blank: false };
      addChipSkill(item.chipSkill, row.skillId);
    }
    seen.set(entry.id, item);
    items.push(item);
  }

  // Etap 80 (MG 09.12): chrom wycięty w terenie — oczyszczenie i aktywacja.
  // Test TECHNIKA + Cyberinżynieria o PT montażu, robocizna jak montaż;
  // Medyk czyści swój własny za darmo (to nie operacja na sobie).
  for (const row of patient.gear) {
    if (!row.dirty || !row.compendiumId) continue;
    const entry = entryOf(row.compendiumId);
    if (!entry || entry.category !== 'cyberware') continue;
    items.push({
      id: `${CLEAN}${row.id}`,
      service: 'clean',
      label: row.name,
      entryId: entry.id,
      rowId: row.id,
      qty: row.qty,
      price: selfInstall ? 0 : cpredChromeLabourPrice(entry.install),
      dv: installDv(entry.install),
      ...(entry.install ? { place: CYBERWARE_INSTALL_LABELS[entry.install] } : {}),
    });
  }

  for (const row of patient.cyberware) {
    const entry = row.compendiumId ? entryOf(row.compendiumId) : undefined;
    const install = row.install ?? (entry?.category === 'cyberware' ? entry.install : undefined);
    const blocked: CpredChromeBlock | null = selfInstall
      ? 'SELF_INSTALL'
      : cyberwareRemovalBlock(patient.cyberware, row.id);
    // Etap 79d2 (B8): dwa Czipy Umiejętności odróżnia dopiero Umiejętność.
    const skill = row.skillId
      ? registry.skills.find((candidate) => candidate.id === row.skillId)?.name
      : undefined;
    items.push({
      id: `${REMOVE}${row.id}`,
      service: 'remove',
      label: skill ? `${row.name} (${skill})` : row.name,
      rowId: row.id,
      ...(row.compendiumId ? { entryId: row.compendiumId } : {}),
      price: cpredChromeLabourPrice(install),
      dv: null,
      ...(install ? { place: CYBERWARE_INSTALL_LABELS[install] } : {}),
      ...(blocked ? { blocked } : {}),
    });
  }

  const treats = cpredSurgeonTreatsHumanity(surgeon, registry);
  const full = patient.humanityCurrent >= humanityMaxWith(patient.stats, patient.cyberware);
  for (const therapy of HUMANITY_THERAPIES) {
    const definition = HUMANITY_THERAPY_DEFINITIONS[therapy];
    const blocked: CpredChromeBlock | null = selfInstall
      ? 'SELF_INSTALL'
      : !treats
        ? 'NO_MEDTECH_SKILL'
        : full
          ? 'HUMANITY_FULL'
          : null;
    items.push({
      id: `${THERAPY}${therapy}`,
      service: 'therapy',
      label: definition.label,
      therapy,
      price: definition.cost,
      dv: definition.dv,
      ...(blocked ? { blocked } : {}),
    });
  }

  // Etap 79h2 (G14): pozyskanie z ciała — PT montażu, najpierw opcje (jak
  // wyjęcie u żywego), robocizna jak montaż; Medyk sam dla siebie — za darmo.
  for (const body of options.bodies ?? []) {
    for (const row of body.data.cyberware) {
      if (!cpredHarvestable(row)) continue;
      const entry = row.compendiumId ? entryOf(row.compendiumId) : undefined;
      const install = row.install ?? (entry?.category === 'cyberware' ? entry.install : undefined);
      const blocked = cyberwareRemovalBlock(body.data.cyberware, row.id);
      const skill = row.skillId
        ? registry.skills.find((candidate) => candidate.id === row.skillId)?.name
        : undefined;
      items.push({
        id: `${HARVEST}${body.tokenId}:${row.id}`,
        service: 'harvest',
        label: skill ? `${row.name} (${skill})` : row.name,
        rowId: row.id,
        bodyTokenId: body.tokenId,
        bodyName: body.name,
        ...(row.compendiumId ? { entryId: row.compendiumId } : {}),
        price: selfInstall ? 0 : cpredChromeLabourPrice(install),
        dv: installDv(install),
        ...(install ? { place: CYBERWARE_INSTALL_LABELS[install] } : {}),
        ...(blocked ? { blocked } : {}),
      });
    }
  }
  return { items };
}

/* ------------------------------------------------------------------ *
 * Rachunek
 * ------------------------------------------------------------------ */

export type CpredChromeProblem =
  'UNKNOWN_CHROME_ITEM' | 'BODY_SLOT_MISMATCH' | 'BODY_SLOT_REQUIRED' | CpredChromeBlock;

export interface CpredChromeBill {
  item: CpredChromeItem;
  /** Pudełko montażu — wybrane albo jedyne możliwe. */
  bodySlot?: CyberwareBodySlot;
  price: number;
}

/**
 * Rachunek za jedną pozycję oferty. Pozycja spoza oferty to odmowa (oferta
 * mogła się zmienić między oknem a zapłatą — klient pyta wtedy od nowa),
 * wyszarzona — odmowa jej powodem. Montaż z kilkoma pudełkami do wyboru
 * wymaga wskazania jednego; z jednym — bierze je sam.
 */
export function cpredChromeBill(
  offer: CpredChromeOffer,
  itemId: string,
  bodySlot?: CyberwareBodySlot,
): { ok: true; bill: CpredChromeBill } | { ok: false; error: CpredChromeProblem } {
  const item = offer.items.find((entry) => entry.id === itemId);
  if (!item) return { ok: false, error: 'UNKNOWN_CHROME_ITEM' };
  if (item.blocked) return { ok: false, error: item.blocked };
  const installs = item.service === 'shelf' || item.service === 'backpack';
  if (!installs) {
    if (bodySlot !== undefined) return { ok: false, error: 'BODY_SLOT_MISMATCH' };
    return { ok: true, bill: { item, price: item.price } };
  }
  const slots = item.slots ?? [];
  if (slots.length === 0) {
    if (bodySlot !== undefined) return { ok: false, error: 'BODY_SLOT_MISMATCH' };
    return { ok: true, bill: { item, price: item.price } };
  }
  let chosen: CpredChromeSlotChoice | undefined;
  if (bodySlot === undefined) {
    if (slots.length > 1) return { ok: false, error: 'BODY_SLOT_REQUIRED' };
    chosen = slots[0];
  } else {
    chosen = slots.find((choice) => choice.slot === bodySlot);
    if (!chosen) return { ok: false, error: 'BODY_SLOT_MISMATCH' };
  }
  if (chosen!.refusal) return { ok: false, error: chosen!.refusal };
  return { ok: true, bill: { item, bodySlot: chosen!.slot, price: item.price } };
}

/* ------------------------------------------------------------------ *
 * Protokół (`chrome:offer`, `chrome:operate`)
 * ------------------------------------------------------------------ */

/** Klient → serwer: co ten Medyk zrobi tej postaci i za ile. */
export interface ChromeOfferPayload {
  /** Figura Medyka — uchwytem jest żeton, bo karty NPC-a gracz nie ma. */
  surgeonTokenId: string;
  /** Karta pacjenta: własna gracza (MG — dowolna przy Medyku). */
  characterId: string;
}

export interface ChromeOfferResult {
  surgeonName: string;
  patientName: string;
  items: CpredChromeItem[];
  /** Gotówka pacjenta — okno wyszarza zamówienie, gdy nie starcza. */
  eddies: number;
  /**
   * Medyk gracza, którego trzeba zapytać: zamówienie idzie kartą czatu do
   * właściciela jego karty, a ten zatwierdza „Operuję”. `false` — NPC albo
   * zamawiający prowadzi obie karty (MG, własny Medyk).
   */
  approval: boolean;
}

/** Klient → serwer: „Operuj” / „Poproś Medyka”. */
export interface ChromeOperatePayload extends ChromeOfferPayload {
  itemId: string;
  /** Pudełko sylwetki przy montażu — wymagane, gdy wpis ma kilka do wyboru. */
  bodySlot?: CyberwareBodySlot;
  /**
   * Etap 79d2 (B8): Umiejętność Czipu Umiejętności (`chipSkill` pozycji).
   * Gracz musi ją podać, chyba że wkłada czip z nagraną już Umiejętnością.
   */
  skillId?: string;
  /**
   * Etap 79e2 (G3a, REK-03): co Medyk wbuduje w rękę — jedna z opcji
   * `builtIn` pozycji. Obowiązkowe, gdy pozycja je ma.
   */
  builtInRowId?: string;
  /** Cena, którą pokazało okno — inna po stronie serwera to `QUOTE_CHANGED`. */
  expectPrice: number;
}

export interface ChromeOperateResult {
  /** Zamówienie czeka na „Operuję” Medyka gracza (karta czatu `surgery`). */
  pending: boolean;
  /** Karta prośby albo karta wyniku; `null` — gdy nie było czego pokazać. */
  messageId: number | null;
}

/* ------------------------------------------------------------------ *
 * Czipy z ciała w Przeszukaniu (etap 79h2, decyzja MG z 05.12)
 * ------------------------------------------------------------------ */

/**
 * Czip wyjmuje z ciała każdy, za Akcję i bez Medyka (s. 226) — czip
 * z Gniazda ciała NPC-a bierze się w Przeszukaniu, bez Testu (w walce za
 * Akcję). W łupie stoi jako wiersz Wyposażenia o id
 * `chip:<id wiersza wszczepu>`; serwer przy wzięciu wyjmuje go z ciała
 * (`cpredPullBodyChips`), a dalej jedzie jak każda rzecz.
 */
export const CPRED_BODY_CHIP_PREFIX = 'chip:';

export function cpredIsBodyChipRef(rowId: string): boolean {
  return rowId.startsWith(CPRED_BODY_CHIP_PREFIX);
}

/** Nazwa czipu z ciała — Czip Umiejętności z Umiejętnością, jak po wyjęciu u Medyka. */
function bodyChipName(
  row: { name: string; skillId?: string },
  skillName: (id: string) => string | undefined,
): string {
  const skill = row.skillId ? skillName(row.skillId) : undefined;
  return skill ? `${row.name} (${skill})` : row.name;
}

/** Czipy ciała jako rzeczy łupu — tylko te, które wyjmuje się bez Medyka. */
export function cpredBodyChipViews(
  data: Pick<CpredCharacterData, 'cyberware'>,
  skillName: (id: string) => string | undefined,
): {
  list: 'gear';
  rowId: string;
  name: string;
  detail: string;
  qty: number;
  stackable: false;
  compendiumId?: string;
}[] {
  return data.cyberware
    .filter((row) => !cpredHarvestable(row))
    .map((row) => ({
      list: 'gear' as const,
      rowId: `${CPRED_BODY_CHIP_PREFIX}${row.id}`,
      name: bodyChipName(row, skillName),
      detail: 'czip w Gnieździe — wyjęcie za Akcję',
      qty: 1,
      stackable: false as const,
      ...(row.compendiumId ? { compendiumId: row.compendiumId } : {}),
    }));
}

/**
 * Wyjmuje wskazane czipy z ciała do jego Wyposażenia i mówi, pod jakimi id
 * wierszy leżą — `inventory:take` przenosi je stamtąd zwykłą drogą. Nieznany
 * albo nie-czip — `null` (odmowa `ITEM_NOT_FOUND`).
 */
export function cpredPullBodyChips(
  data: CpredCharacterData,
  refs: readonly string[],
  skillName: (id: string) => string | undefined,
  makeId: () => string,
): { data: CpredCharacterData; ids: Map<string, string> } | null {
  const ids = new Map<string, string>();
  const taken = new Set(data.gear.map((row) => row.id));
  const gear = [...data.gear];
  let cyberware = data.cyberware;
  for (const ref of refs) {
    if (!cpredIsBodyChipRef(ref) || ids.has(ref)) return null;
    const rowId = ref.slice(CPRED_BODY_CHIP_PREFIX.length);
    const row = cyberware.find((entry) => entry.id === rowId);
    if (!row || cpredHarvestable(row)) return null;
    let id = makeId();
    while (taken.has(id)) id = makeId();
    taken.add(id);
    ids.set(ref, id);
    cyberware = cyberware.filter((entry) => entry.id !== rowId);
    gear.push({
      id,
      name: bodyChipName(row, skillName),
      notes: '',
      qty: 1,
      ...(row.compendiumId ? { compendiumId: row.compendiumId } : {}),
      ...(row.upgrade ? { upgrade: row.upgrade } : {}),
      ...(row.skillId ? { skillId: row.skillId } : {}),
    });
  }
  return { data: { ...data, cyberware, gear }, ids };
}
