/**
 * Czy chrom pasuje do ciała — przed zakupem (etap 78a, zlecenie MG z 04.12.2026).
 *
 * Gracz kupił w Kompendium Cyberdek, a dopiero u Medyka usłyszał, że nie ma
 * cyberręki, w którą dałoby się go wszczepić. Ten moduł odpowiada na to samo
 * pytanie co okno Medyka (`cyberwareInstallRefusal` w `cpredChromeOffer`), ale
 * **zanim pieniądze zejdą z konta**, i mówi, czego brakuje.
 *
 * Trzy rzeczy, które ten moduł trzyma (decyzje MG z 04.12):
 *
 *  - **werdykt liczy ciało tak, jakby podstawy i Gniazda czipów z Wyposażenia
 *    już w nim siedziały** — zakup w kolejności „Cyberręka, potem Cyberdek”
 *    nie ostrzega. Opcji z plecaka nie liczy (decyzja MG z 04.12, etap 78a);
 *  - **potwierdzenia („Kup mimo to”) wymaga wyłącznie brak podstawy** — brak
 *    gniazd, limit 7, brak Gniazda czipów, zajęte miejsce i brak pary są
 *    ostrzeżeniem bez drugiego kliknięcia (decyzja MG z 04.12, etap 78a);
 *  - **bez pudełka** (zakup nie wie jeszcze, które oko) werdykt bierze
 *    najlepsze pudełko rodziny — to samo, które Medyk zaproponuje pierwsze.
 *
 * Zasady nie zmieniają się: `economy:buy` kupuje jak dotąd, a o montażu
 * rozstrzyga Medyk. Werdykt jest podpowiedzią dla UI.
 */

import { cpredChromeSpeedwareClash } from './chromestats.js';
import type { CompendiumEntry, CyberwareEntry } from './compendium.js';
import {
  CYBERWARE_FOUNDATION_TYPES,
  CYBERWARE_POOL_LIMIT,
  CYBERWARE_POOL_TYPES,
  bodySlotsForRow,
  cyberwareInstallRefusal,
  cyberwareSlotFamily,
  cyberwareSlotsTaken,
  type CyberwareBodySlot,
  type CyberwareInstallRefusal,
  type CyberwareInstallation,
  type CyberwareLimb,
  type CyberwareSlotFields,
  type CyberwareType,
} from './cyberware.js';

/* ------------------------------------------------------------------ *
 * Werdykt
 * ------------------------------------------------------------------ */

export const CPRED_CHROME_FIT_VERDICTS = [
  'fits',
  'fitsAfterGear',
  'missingFoundation',
  'noSlots',
  'poolFull',
  'noChipSocket',
  'placeTaken',
  'needsPair',
  'speedwareTaken',
] as const;
export type CpredChromeFitVerdict = (typeof CPRED_CHROME_FIT_VERDICTS)[number];

/** Wpis Kompendium, do którego werdykt odsyła („Najpierw kup Cyberrękę →”). */
export interface CpredChromeFitLink {
  entryId: string;
  name: string;
}

export interface CpredChromeFit {
  verdict: CpredChromeFitVerdict;
  /** Da się to wszczepić (od razu albo po podstawach z plecaka) — znaczek ✓. */
  ok: boolean;
  /** Zakup wymaga drugiego kliknięcia „Kup mimo to” — tylko brak podstawy. */
  confirm: boolean;
  /** Zdanie dla gracza, gotowe do linii nad przyciskami i dymku znaczka. */
  message: string;
  /** Nazwy podstaw i Gniazd czipów z Wyposażenia, dzięki którym to pasuje. */
  viaGear: string[];
  /** Co dokupić najpierw — w kolejności Kompendium. */
  links: CpredChromeFitLink[];
}

/**
 * Ciało, w które się patrzy: to, co w nim siedzi, i to, co by w nim siedziało
 * po wszczepieniu podstaw z plecaka. Liczone raz na postać, a nie raz na wpis —
 * lista Kompendium pyta o każdy wpis chromu z osobna.
 */
export interface CpredChromeFitBody {
  installed: readonly (CyberwareInstallation & { name?: string; compendiumId?: string })[];
  /** `installed` plus podstawy i Gniazda czipów z Wyposażenia, każde w swoim pudełku. */
  withGear: readonly (CyberwareInstallation & { gearName?: string })[];
  /** Podstawy i Gniazda czipów z katalogu — do odsyłaczy. */
  catalog: readonly CyberwareEntry[];
}

/** Wiersz Wyposażenia, jak go widzi werdykt (`CpredGearRow` w tym kształcie). */
export interface CpredChromeFitGearRow {
  compendiumId?: string;
  qty: number;
  ammo?: unknown;
}

/** Sztuk jednego wiersza, które warto rozłożyć po ciele — więcej niż dwie ręce się nie zmieści. */
const GEAR_PIECES_MAX = 4;

function isCyberwareEntry(entry: CompendiumEntry | undefined): entry is CyberwareEntry {
  return entry !== undefined && entry.category === 'cyberware';
}

/** Daje miejsca na czipy, sam nie będąc podstawą — Gniazdo czipów. */
function isChipSocketProvider(entry: CyberwareSlotFields): boolean {
  return entry.foundation !== true && (entry.chipSockets ?? 0) > 0;
}

function slotFieldsOf(entry: CyberwareEntry): CyberwareInstallation {
  return {
    ...(entry.type ? { type: entry.type } : {}),
    ...(entry.foundation ? { foundation: true } : {}),
    ...(entry.slots !== undefined ? { slots: entry.slots } : {}),
    ...(entry.slotCost !== undefined ? { slotCost: entry.slotCost } : {}),
    ...(entry.limb ? { limb: entry.limb } : {}),
    ...(entry.chip ? { chip: true } : {}),
    ...(entry.chipSockets !== undefined ? { chipSockets: entry.chipSockets } : {}),
    ...(entry.slotFamily ? { slotFamily: entry.slotFamily } : {}),
    ...(entry.paired ? { paired: true } : {}),
    ...(entry.bioLimb ? { bioLimb: true } : {}),
    ...(entry.extraSlots !== undefined && entry.extraSlotsFamily
      ? { extraSlots: entry.extraSlots, extraSlotsFamily: entry.extraSlotsFamily }
      : {}),
  };
}

/**
 * Wstawia wpis w pierwsze pudełko, które go przyjmie (albo w rodzinę bez
 * pudełka). `null` — nie ma gdzie, i wtedy plecak tego nie liczy.
 */
function placeInto(
  rows: readonly CyberwareInstallation[],
  entry: CyberwareEntry,
): CyberwareInstallation | null {
  const fields = slotFieldsOf(entry);
  const boxes = bodySlotsForRow(fields);
  if (boxes.length === 0) {
    return cyberwareInstallRefusal(rows, fields) === null ? fields : null;
  }
  const box = boxes.find((slot) => cyberwareInstallRefusal(rows, fields, slot) === null);
  return box ? { ...fields, bodySlot: box } : null;
}

/**
 * Ciało postaci do werdyktów: wszczepy plus to, co z Wyposażenia liczy się jak
 * wszczepione (decyzja MG z 04.12): najpierw podstawy, potem Gniazda czipów,
 * każda sztuka w pierwszym pudełku, które ją przyjmie. Trzecia cyberręka
 * z plecaka nie ma pudełka i się nie liczy.
 */
export function cpredChromeFitBody(
  installed: readonly (CyberwareInstallation & { name?: string; compendiumId?: string })[],
  gear: readonly CpredChromeFitGearRow[],
  catalog: readonly CompendiumEntry[],
): CpredChromeFitBody {
  const byId = new Map<string, CyberwareEntry>();
  const chromeCatalog: CyberwareEntry[] = [];
  for (const entry of catalog) {
    if (!isCyberwareEntry(entry)) continue;
    byId.set(entry.id, entry);
    if (entry.foundation === true || isChipSocketProvider(entry)) chromeCatalog.push(entry);
  }

  const pieces: CyberwareEntry[] = [];
  for (const row of gear) {
    if (!row.compendiumId || row.ammo) continue;
    const entry = byId.get(row.compendiumId);
    if (!entry || !(entry.foundation === true || isChipSocketProvider(entry))) continue;
    const qty = Math.min(Math.max(0, Math.floor(row.qty)), GEAR_PIECES_MAX);
    for (let i = 0; i < qty; i += 1) pieces.push(entry);
  }
  // Podstawy przed Gniazdami — Gniazdo czipów z plecaka potrzebuje Sprzęgu,
  // który może leżeć w tym samym plecaku niżej.
  pieces.sort((a, b) => Number(b.foundation === true) - Number(a.foundation === true));

  const withGear: (CyberwareInstallation & { gearName?: string })[] = [...installed];
  for (const entry of pieces) {
    const placed = placeInto(withGear, entry);
    if (placed) withGear.push({ ...placed, gearName: entry.name });
  }
  return { installed, withGear, catalog: chromeCatalog };
}

/**
 * Odmowa Medyka dla tego wpisu w najlepszym pudełku: `null`, gdy któreś
 * przyjmie; inaczej odmowa najbardziej konkretna — „brak gniazd” w ręce,
 * która jest, mówi więcej niż „brak podstawy” w ręce, której nie ma.
 */
function bestRefusal(
  rows: readonly CyberwareInstallation[],
  entry: CyberwareSlotFields,
): CyberwareInstallRefusal | null {
  const boxes = bodySlotsForRow(entry);
  if (boxes.length === 0) return cyberwareInstallRefusal(rows, entry);
  const refusals = boxes.map((slot) => cyberwareInstallRefusal(rows, entry, slot));
  if (refusals.some((refusal) => refusal === null)) return null;
  return refusals.find((refusal) => refusal !== 'MISSING_FOUNDATION') ?? refusals[0]!;
}

const REFUSAL_VERDICTS: Record<CyberwareInstallRefusal, CpredChromeFitVerdict> = {
  MISSING_FOUNDATION: 'missingFoundation',
  NO_SLOTS: 'noSlots',
  NO_SLOTS_HERE: 'noSlots',
  POOL_FULL: 'poolFull',
  PLACE_TAKEN: 'placeTaken',
  NO_CHIP_SOCKET: 'noChipSocket',
  BIO_LIMB_FULL: 'noSlots',
  // Werdykt przed zakupem nie patrzy na rany (mijają) — gałąź dla kompletu typu.
  CRITICAL_INJURY: 'placeTaken',
  // Etap 79f (G5): drugi rodzaj dopalacza prędkości.
  SPEEDWARE_TAKEN: 'speedwareTaken',
};

/** Pudełka, w których podstawa tej rodziny pasuje do opcji (ręka do Pazurów). */
function sharesBox(foundation: CyberwareEntry, boxes: readonly CyberwareBodySlot[]): boolean {
  return bodySlotsForRow(foundation).some((slot) => boxes.includes(slot));
}

function link(entry: CyberwareEntry): CpredChromeFitLink {
  return { entryId: entry.id, name: entry.name };
}

/* ------------------------------------------------------------------ *
 * Nazwy podstaw
 * ------------------------------------------------------------------ */

type FoundationFamily = 'neuralware' | 'cyberoptics' | 'cyberaudio' | 'cyberlimb';

/** Podstawa rodziny w mianowniku — do „Wymaga”. Kończyna zależy od `limb`. */
const FOUNDATION_NAMES: Record<Exclude<FoundationFamily, 'cyberlimb'>, string> = {
  neuralware: 'Sprzęg neuralny',
  cyberoptics: 'Cyberoko',
  cyberaudio: 'Zestaw cyberaudio',
};
const LIMB_FOUNDATION_NAMES: Record<CyberwareLimb, string> = {
  arm: 'Cyberręka',
  leg: 'Cybernoga',
  any: 'Cyberręka lub cybernoga',
};

/** To samo w bierniku — do „najpierw kup …”. */
const FOUNDATION_ACCUSATIVE: Record<Exclude<FoundationFamily, 'cyberlimb'>, string> = {
  neuralware: 'Sprzęg neuralny',
  cyberoptics: 'Cyberoko',
  cyberaudio: 'Zestaw cyberaudio',
};
const LIMB_FOUNDATION_ACCUSATIVE: Record<CyberwareLimb, string> = {
  arm: 'Cyberrękę',
  leg: 'Cybernogę',
  any: 'Cyberrękę albo Cybernogę',
};

function isFoundationFamily(type: CyberwareType | undefined): type is FoundationFamily {
  return type !== undefined && CYBERWARE_FOUNDATION_TYPES.includes(type);
}

function foundationName(family: FoundationFamily, limb: CyberwareLimb | undefined): string {
  return family === 'cyberlimb' ? LIMB_FOUNDATION_NAMES[limb ?? 'any'] : FOUNDATION_NAMES[family];
}

function foundationAccusative(family: FoundationFamily, limb: CyberwareLimb | undefined): string {
  return family === 'cyberlimb'
    ? LIMB_FOUNDATION_ACCUSATIVE[limb ?? 'any']
    : FOUNDATION_ACCUSATIVE[family];
}

/** Kończyna opcji, jak ją widzi rodzina gniazd — Uchwyt podskórny siedzi w Sprzęgu. */
function limbOf(entry: CyberwareSlotFields): CyberwareLimb | undefined {
  return cyberwareSlotFamily(entry) === 'cyberlimb' ? entry.limb : undefined;
}

const CHIP_SOCKET_NAME = 'Gniazdo czipów';

/* ------------------------------------------------------------------ *
 * Werdykt jednego wpisu
 * ------------------------------------------------------------------ */

/**
 * Czy ten wpis Kompendium da się wszczepić tej postaci — i czego brakuje.
 *
 * `null` — werdyktu nie ma: wpis spoza chromu, bez rodziny (wpis MG sprzed
 * etapu 23a) albo Borgizacja, której wymagań (BC, przeszczep splotu) VTT nie
 * liczy, więc „pasuje” byłoby obietnicą bez pokrycia.
 */
export function cpredChromeFit(
  body: CpredChromeFitBody,
  entry: CompendiumEntry,
): CpredChromeFit | null {
  if (!isCyberwareEntry(entry)) return null;
  // Nazwa i wpis jadą z polami — odmowa dopalacza prędkości (79f) patrzy po nich.
  const fields = { ...slotFieldsOf(entry), id: entry.id, name: entry.name };
  const family = cyberwareSlotFamily(fields);
  if (!family) return null;
  const pool = CYBERWARE_POOL_TYPES.includes(family);
  if (!pool && !isFoundationFamily(family)) return null;

  const boxes = bodySlotsForRow(fields);
  const now = bestRefusal(body.installed, fields);
  const later = bestRefusal(body.withGear, fields);

  if (later !== null) {
    const verdict = REFUSAL_VERDICTS[later];
    return {
      verdict,
      ok: false,
      confirm: verdict === 'missingFoundation',
      message: refusalMessage(verdict, fields, body),
      viaGear: [],
      links: refusalLinks(verdict, fields, body, boxes),
    };
  }

  // Para (s. 111: „wymaga dwojga cyberoczu”): po sztuce w każdym pudełku,
  // więc liczą się pudełka z podstawą — w ciele i po plecaku.
  const pairs = fields.paired === true && fields.foundation !== true;
  const based = (rows: readonly CyberwareInstallation[]) =>
    boxes.filter((slot) => rows.some((row) => row.foundation === true && row.bodySlot === slot))
      .length;
  const needsGear = now !== null || (pairs && based(body.installed) < 2);
  const viaGear = needsGear
    ? unique(
        body.withGear
          .filter((row) => row.gearName !== undefined)
          .filter((row) =>
            boxes.length === 0
              ? cyberwareSlotFamily(row) === family
              : row.bodySlot !== undefined && boxes.includes(row.bodySlot),
          )
          .map((row) => row.gearName!),
      )
    : [];

  if (pairs && isFoundationFamily(family) && based(body.withGear) < 2) {
    return {
      verdict: 'needsPair',
      ok: false,
      confirm: false,
      message: pairMessage(family, limbOf(fields)),
      viaGear,
      links: foundationLinks(body, family, boxes),
    };
  }

  return {
    verdict: needsGear ? 'fitsAfterGear' : 'fits',
    ok: true,
    confirm: false,
    message: needsGear
      ? `Pasuje, gdy Medyk wszczepi z plecaka: ${viaGear.join(', ')}.`
      : 'Pasuje — jest gdzie to wszczepić.',
    viaGear,
    links: [],
  };
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function foundationLinks(
  body: CpredChromeFitBody,
  family: FoundationFamily,
  boxes: readonly CyberwareBodySlot[],
): CpredChromeFitLink[] {
  return body.catalog
    .filter(
      (entry) =>
        entry.foundation === true &&
        entry.type === family &&
        (boxes.length === 0 || sharesBox(entry, boxes)),
    )
    .map(link);
}

function chipSocketLinks(body: CpredChromeFitBody): CpredChromeFitLink[] {
  return body.catalog.filter(isChipSocketProvider).map(link);
}

/** Czip bez Sprzęgu potrzebuje dwóch rzeczy: Sprzęgu i Gniazda czipów. */
function chipNeedsSocket(body: CpredChromeFitBody): boolean {
  return !body.withGear.some((row) => (row.chipSockets ?? 0) > 0);
}

function refusalLinks(
  verdict: CpredChromeFitVerdict,
  fields: CyberwareSlotFields,
  body: CpredChromeFitBody,
  boxes: readonly CyberwareBodySlot[],
): CpredChromeFitLink[] {
  const family = cyberwareSlotFamily(fields);
  if (verdict === 'noChipSocket') return chipSocketLinks(body);
  if (verdict !== 'missingFoundation' || !isFoundationFamily(family)) return [];
  const foundations = foundationLinks(body, family, boxes);
  return fields.chip === true && chipNeedsSocket(body)
    ? [...foundations, ...chipSocketLinks(body)]
    : foundations;
}

function slotsPhrase(count: number): string {
  if (count === 0) return 'bez gniazda';
  if (count === 1) return '1 gniazdo';
  const lastTwo = count % 100;
  const last = count % 10;
  const few = last >= 2 && last <= 4 && !(lastTwo >= 12 && lastTwo <= 14);
  return `${count} ${few ? 'gniazda' : 'gniazd'}`;
}

function refusalMessage(
  verdict: CpredChromeFitVerdict,
  fields: CyberwareSlotFields & { name?: string; id?: string },
  body: CpredChromeFitBody,
): string {
  const family = cyberwareSlotFamily(fields);
  switch (verdict) {
    case 'missingFoundation': {
      if (!isFoundationFamily(family)) return 'Nie ma w co tego wszczepić (s. 111).';
      const base = foundationAccusative(family, limbOf(fields));
      const what =
        fields.chip === true && chipNeedsSocket(body) ? `${base} i ${CHIP_SOCKET_NAME}` : base;
      return `Nie ma w co tego wszczepić — najpierw kup ${what} (s. 111).`;
    }
    case 'noSlots':
      return `Za mało wolnych gniazd — to zajmuje ${slotsPhrase(cyberwareSlotsTaken(fields))} (s. 111).`;
    case 'poolFull':
      return `Ciało mieści tylko ${CYBERWARE_POOL_LIMIT} cyborgizacji tej rodziny (s. 111).`;
    case 'noChipSocket':
      return `Brak wolnego Gniazda czipów — dokup ${CHIP_SOCKET_NAME}.`;
    case 'placeTaken':
      return 'Na ciele nie ma już wolnego miejsca na tę cyborgizację podstawową.';
    case 'speedwareTaken': {
      const other = cpredChromeSpeedwareClash(body.installed, fields);
      return `W ciele jest już ${other?.label ?? 'inny dopalacz prędkości'} — naraz tylko jeden rodzaj dopalacza prędkości (s. 359).`;
    }
    default:
      return '';
  }
}

function pairMessage(family: FoundationFamily, limb: CyberwareLimb | undefined): string {
  if (family === 'cyberlimb' && limb !== 'arm') {
    return 'Działa dopiero przy dwóch cybernogach — dokup drugą Cybernogę.';
  }
  return 'Działa dopiero przy dwojgu cyberoczu — dokup drugie Cyberoko.';
}

/* ------------------------------------------------------------------ *
 * „Wymaga” z pól wpisu
 * ------------------------------------------------------------------ */

/**
 * „Wymaga” złożone z pól wpisu zamiast surowego tekstu importu („cyberręki
 * i zajmuje 3 gniazda modyfikacji”):
 *
 *  - opcja — „Cyberręka (podstawa) · 3 gniazda”, „Zestaw cyberaudio (podstawa) · 1 gniazdo”;
 *  - para — „Para cyberoczu · 1 gniazdo w każdym”;
 *  - czip — „Gniazdo czipów”.
 *
 * Podstawa nie wymaga niczego (`null`). Rodziny bez podstawy, Borgizacje
 * i wpisy bez rodziny zostają przy surowym `requires`, bo ich wymagań
 * (BC, przeszczep) z pól odczytać się nie da.
 */
export function cpredChromeRequirementText(entry: CyberwareEntry): string | null {
  const raw = entry.requires?.trim() ? entry.requires.trim() : null;
  const fields = slotFieldsOf(entry);
  const family = cyberwareSlotFamily(fields);
  if (!isFoundationFamily(family)) return raw;
  if (fields.foundation === true) return null;
  if (fields.chip === true) return CHIP_SOCKET_NAME;
  const slots = slotsPhrase(cyberwareSlotsTaken(fields));
  const limb = limbOf(fields);
  if (fields.paired === true) {
    if (family === 'cyberoptics') return `Para cyberoczu · ${slots} w każdym`;
    if (family === 'cyberlimb' && limb === 'leg') return `Para cybernóg · ${slots} w każdej`;
  }
  return `${foundationName(family, limb)} (podstawa) · ${slots}`;
}

/**
 * Wymagania spoza gniazd, które VTT tylko pokazuje (decyzja MG 3 z 04.12):
 * montażu nie blokują. Klucz — id wpisu Kompendium.
 */
export const CPRED_CHROME_EXTRA_REQUIREMENTS: Readonly<Record<string, readonly string[]>> = {
  // Cyberdek (s. 364): wbudowuje się w rękę zwykły dek, a łączy przez Złącza.
  'cyberware.cyberdek': [
    'Na montaż przynieś zwykły cyberdek — Medyk wbudowuje go w rękę.',
    'Do działania potrzebne są Złącza interfejsu i Sprzęg neuralny.',
  ],
};

export function cpredChromeExtraRequirements(entryId: string): readonly string[] {
  return CPRED_CHROME_EXTRA_REQUIREMENTS[entryId] ?? [];
}
