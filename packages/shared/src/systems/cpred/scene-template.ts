/**
 * Część CP RED wzorca sceny (etap 66) — pola `system` auta i figury
 * z `SceneTemplate` (rdzeń w `scene-templates.ts`).
 *
 * Wzorzec leży w publicznym repo, więc nie niesie treści podręcznika: auto to
 * id wpisu katalogu plus ulepszenia z listy, NPC to statblok (Cechy,
 * Umiejętności) i id broni oraz pancerza. Każde id ma **alternatywy** — lista
 * idzie od najlepszego dopasowania, a pierwsze, które kompendium kampanii zna,
 * wygrywa. Dzięki temu ten sam wzorzec stawia się na VPS z katalogiem
 * z `data/private` i na świeżej kopii repo z samą próbką z `data/public`.
 * Czego nie ma w żadnej postaci, trafia na listę `missing` dla MG.
 */

import {
  CPRED_VEHICLE_UPGRADE_IDS,
  cpredVehicleFromCatalog,
  cpredVehicleUpgradesProblem,
  readCpredVehicle,
  type CpredVehicleStats,
  type CpredVehicleUpgradeId,
} from './vehicles.js';
import type { CompendiumEntry, CyberwareEntry, VehicleEntry } from './compendium.js';
import {
  HUMANITY_MIN,
  cyberwareFitsBodySlot,
  cyberwareInstallationFrom,
  humanityMaxWith,
  isCyberwareBodySlot,
  type CyberwareBodySlot,
} from './cyberware.js';
import {
  cpredDeckInstallOf,
  cpredDeckSlotsOf,
  cpredInstallFromGear,
  cpredPlugDeck,
} from './cyberdeck.js';
import { readCpredAssortmentPatch, type CpredMerchantAssortment } from './assortment.js';
import { CPRED_ANIMAL_STOCK_MAX, isCpredAnimalPrice } from './animalstock.js';
import { CPRED_DOG_ENTRY_ID } from './animals.js';
import { isCreatureTemperament, type CreatureTemperament } from '../../creatures/index.js';
import { CHECK_CALL_DV_MAX, CHECK_CALL_DV_MIN } from '../../checks.js';
import { isContainerLock, type ContainerLock } from '../../containers.js';
import { SAMPLE_PORTRAIT_FILE_PATTERN, type SceneTemplate } from '../../scene-templates.js';
import { createContainerSheet } from './containercard.js';
import { isCpredLockSkill, readCpredLock, type CpredLock, type CpredLockSkill } from './lock.js';
import { purchasedSheetRow, type PurchasedRow } from './shopping.js';
import type { TokenGlyph } from '../../tokens.js';
import {
  CYBERDECK_SLOTS_MAX,
  type CpredCharacterData,
  type CpredCriticalInjuryRow,
  type CpredCyberwareRow,
} from './character.js';
import type { CpredNetDeviceState } from './netdevices.js';
import {
  NET_ARCHITECTURE_NAME_MAX,
  NET_DEVICE_NAME_MAX,
  NET_DEVICES_PER_NODE_MAX,
  NET_DIFFICULTIES,
  NET_FLOOR_DV_MAX,
  NET_FLOOR_DV_MIN,
  NET_FLOOR_KINDS,
  NET_FLOOR_KINDS_WITH_DV,
  NET_FLOOR_KINDS_WITH_PROGRAMS,
  NET_FLOOR_KIND_LABELS,
  NET_FLOOR_LABEL_MAX,
  NET_FLOORS_MAX,
  NET_NOTES_MAX,
  validateNetArchitecture,
  type CpredNetArchitecture,
  type CpredNetDevice,
  type NetDifficulty,
  type NetFloorKind,
} from './netrunning.js';
import { NET_DEVICE_KIND_BY_GLYPH } from './netscene.js';
import { cpredSheetHpMax, sanitizeStatBlock } from './statblock.js';
import { cpredCasingRow } from './casing.js';
import { ARMOR_SP_MAX } from './locations.js';
import { CPRED_ITEM_LISTS } from './inventory.js';
import { merchantRowKey, type MerchantRowOverlays } from '../../merchants.js';
import {
  CPRED_COMBAT_AWARENESS_IDS,
  CPRED_FABRICATION_IDS,
  CPRED_MEDICINE_IDS,
  cpredCombatAwarenessProblem,
  cpredFabricationProblem,
  cpredMedicineProblem,
  readCpredCombatAwareness,
  readCpredFabrication,
  readCpredMedicine,
  type CpredCombatAwareness,
  type CpredFabrication,
  type CpredMedicine,
} from './roleability.js';
import { cpredLegacyPharmaPicks } from './pharma.js';

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Alternatywy jednego id: napis albo lista napisów, pusta lista — brak. */
function alternatives(raw: unknown): string[] {
  if (typeof raw === 'string') return raw ? [raw] : [];
  if (!Array.isArray(raw)) return [];
  return raw.filter((id): id is string => typeof id === 'string' && id.length > 0);
}

/* ───────────────────────── auto ───────────────────────── */

export interface CpredTemplateVehicle {
  catalogIds: string[];
  upgrades: CpredVehicleUpgradeId[];
}

export function readCpredTemplateVehicle(raw: unknown): CpredTemplateVehicle {
  const input = isObj(raw) ? raw : {};
  const upgrades = Array.isArray(input.upgrades)
    ? input.upgrades.filter((id): id is CpredVehicleUpgradeId =>
        (CPRED_VEHICLE_UPGRADE_IDS as readonly unknown[]).includes(id),
      )
    : [];
  return { catalogIds: alternatives(input.catalogIds), upgrades };
}

/**
 * Liczby auta: pierwszy znany wpis katalogu (pełne PUK) z ulepszeniami
 * wzorca. Bez żadnego wpisu — kompakt zastępczy, jak przy Taborze bez
 * katalogu (`cpredVehicleFromCatalog(null)`), a pierwsze id idzie do `missing`.
 * Ulepszenia, których auto nie przyjmie, wypadają (też do `missing`).
 */
export function cpredTemplateVehicleStats(
  spec: CpredTemplateVehicle,
  findEntry: (id: string) => VehicleEntry | undefined,
): { stats: CpredVehicleStats; missing: string[] } {
  const missing: string[] = [];
  const entry = spec.catalogIds.map(findEntry).find((found) => found !== undefined) ?? null;
  if (!entry && spec.catalogIds.length > 0) missing.push(spec.catalogIds[0]!);
  const base = cpredVehicleFromCatalog(entry);
  const rows = spec.upgrades.map((upgradeId, index) => ({
    id: `tpl-${index + 1}`,
    upgradeId,
    notes: '',
  }));
  const fits = cpredVehicleUpgradesProblem(base.kind, rows) === null;
  if (!fits && rows.length > 0) missing.push(...spec.upgrades.map((id) => `upgrade:${id}`));
  // Odczyt jeszcze raz: PUK bieżące liczą się od sufitu z ulepszeniami
  // (Wzmocniona konstrukcja to +20), a auto ze wzorca wyjeżdża całe.
  const stats = readCpredVehicle({ ...base, upgrades: fits ? rows : [], hp: undefined });
  return { stats, missing };
}

/* ───────────────────────── NPC ───────────────────────── */

export interface CpredTemplateNpc {
  roleId: string | null;
  stats: unknown;
  hpMax: number | null;
  skills: unknown;
  /** Każdy slot broni z alternatywami. */
  weapons: string[][];
  armorHead: string[];
  armorBody: string[];
  armorShield: string[];
  roleRank: number | null;
}

export function readCpredTemplateNpc(raw: unknown): CpredTemplateNpc {
  const input = isObj(raw) ? raw : {};
  return {
    roleId: typeof input.roleId === 'string' ? input.roleId : null,
    stats: input.stats ?? null,
    hpMax: typeof input.hpMax === 'number' ? input.hpMax : null,
    skills: input.skills ?? null,
    weapons: Array.isArray(input.weapons)
      ? input.weapons.map(alternatives).filter((slot) => slot.length > 0)
      : [],
    armorHead: alternatives(input.armorHead),
    armorBody: alternatives(input.armorBody),
    armorShield: alternatives(input.armorShield),
    roleRank: typeof input.roleRank === 'number' ? input.roleRank : null,
  };
}

/** Wszystkie id, o które wzorzec NPC-a pyta kompendium — serwer sprawdza je naraz. */
export function cpredTemplateNpcEntryIds(npc: CpredTemplateNpc): string[] {
  return [...npc.weapons.flat(), ...npc.armorHead, ...npc.armorBody, ...npc.armorShield];
}

/**
 * Wejście statbloku (`CpredNpcInput` przed `sanitizeNpcInput`) z pierwszymi
 * znanymi alternatywami. Slot bez żadnej znanej — do `missing` (pierwsze id).
 */
export function cpredTemplateNpcInput(
  npc: CpredTemplateNpc,
  known: (id: string) => boolean,
): { input: Record<string, unknown>; missing: string[] } {
  const missing: string[] = [];
  const pick = (slot: string[]): string | null => {
    if (slot.length === 0) return null;
    const found = slot.find(known) ?? null;
    if (!found) missing.push(slot[0]!);
    return found;
  };
  const weaponIds = npc.weapons.map(pick).filter((id): id is string => id !== null);
  return {
    input: {
      roleId: npc.roleId,
      stats: npc.stats,
      hpMax: npc.hpMax,
      skills: npc.skills,
      weaponIds,
      armorHeadId: pick(npc.armorHead),
      armorBodyId: pick(npc.armorBody),
      armorShieldId: pick(npc.armorShield),
      roleRank: npc.roleRank,
    },
    missing,
  };
}

/* ───────────────── NPC: ekwipunek i Wartość bojowa (etap 66b) ───────────────── */

/** Rzecz w plecaku NPC-a ze wzorca — własny wiersz, nie wpis kompendium (drzazga z danymi). */
export interface CpredTemplateGear {
  name: string;
  notes: string;
  qty: number;
  /** Wpis kompendium, gdy rzecz ma działać, a nie tylko leżeć (gogle, etap 86). */
  compendiumId?: string;
  /** Założona od początku — jak „Załóż” na karcie. */
  worn?: boolean;
}

/**
 * Dodatki karty NPC-a, których okno „Nowa postać” nie zna: wiersze plecaka
 * i liczby statbloku poza PW (dron z tabeli s. 213 ma Wartość bojową, nie
 * Umiejętności). Puste — karta zostaje dokładnie taka, jak z `npcSheetFrom`.
 */
export interface CpredTemplateNpcExtras {
  gear: CpredTemplateGear[];
  statBlock: { combatValue: number | null; weaponSkill: number | null; noBulletDodge: boolean };
  /** Gotówka przy NPC-u (66e: utarg Kucharza) — do łupu jak z każdej karty; 0 — bez. */
  eddies: number;
  /**
   * Punkty Twórcy Technika (`fabrication`, 25.11.2026, „Sklep Piotrówny”) —
   * okno „Nowa postać” daje Rangę, ale nie rozdziela jej na Specjalizacje.
   * Puste — nic nie rozdzielone; zły przydział łapie {@link cpredTemplateProblems}.
   */
  fabrication: CpredFabrication;
  /**
   * Zmysł Walki Solo (`system.combatAwareness`, 09.12.2026, „Kryjówka
   * Maelstromu”) — lustro `fabrication`: okno „Nowa postać” daje Rangę, ale
   * punktów nie rozdziela. Puste — nic nie rozdzielone.
   */
  combatAwareness: CpredCombatAwareness;
  /**
   * OB pancernej obudowy maszyny (`system.casing`, 26.11.2026, `casing.ts`) —
   * wieżyczka i dron zamiast ludzkiego pancerza. 0 — bez obudowy.
   */
  casing: number;
  /**
   * Punkty Medycyny Medyka (`system.medicine`, 28.11.2026, „Klinika
   * weterynaryjna”) — jak `fabrication` u Technika: okno „Nowa postać” daje
   * Rangę, ale nie rozdziela Chirurgii, Farmaceutyków i kriosystemów. Środki za
   * punkty Farmaceutyków idą w kolejności tabeli (`cpredLegacyPharmaPicks`).
   */
  medicine: CpredMedicine;
  /**
   * PW na starcie (`system.hpCurrent`, 28.11) — ranny NPC wzorca (pacjent na
   * stole operacyjnym). `null` — pełne PW; więcej niż maksimum przycina się
   * w {@link cpredTemplateNpcFinish}.
   */
  hpCurrent: number | null;
  /**
   * Rany Krytyczne na starcie (`system.injuries`, 28.11) — każdy wpis
   * z alternatywami id kompendium, jak broń. Serwer zamienia je na wiersze
   * „nadane” (`namedCriticalInjuryRow`); nieznane idą do `missing`.
   */
  injuries: string[][];
  /**
   * Płatne leczenie u tego NPC-a (`system.medicalService: true`, etap 66h2) —
   * lekarz kliniki przyjmuje pacjentów od startu sceny (`clinic.ts`).
   */
  medicalService: boolean;
  /**
   * Płatna naprawa u tego NPC-a (`system.repairService: true`, 29.11) —
   * technik przyjmuje zlecenia od startu sceny (`repairshop.ts`).
   */
  repairService: boolean;
  /**
   * Chrom w ciele na starcie (`system.cyberware`, 09.12.2026, „Kryjówka
   * Maelstromu”) — każdy wszczep z alternatywami id kompendium i opcjonalnym
   * pudełkiem sylwetki. Karta dostaje wiersze jak po montażu, a Człowieczeństwo
   * spada o stałą utratę z tabeli (wartość sprzed nawiasu, s. 111 — jak przy
   * tworzeniu postaci), nie o rzut. Składa je {@link cpredTemplateChromeAndDeck}.
   */
  cyberware: CpredTemplateChrome[];
  /**
   * Podpięty cyberdek z Programami w gniazdach (`system.cyberdeck`, 09.12) —
   * dek i każdy Program z alternatywami id. `null` — bez deku.
   */
  cyberdeck: CpredTemplateDeck | null;
}

/** Wszczep NPC-a ze wzorca: alternatywy id i pudełko sylwetki (oko, ręka, noga). */
export interface CpredTemplateChrome {
  ids: string[];
  /** `null` — pudełko domyślne rodziny (Sprzęg, Cyberaudio) albo żadne. */
  bodySlot: CyberwareBodySlot | null;
}

/** Cyberdek NPC-a ze wzorca — podpięty, Programy w gniazdach w tej kolejności. */
export interface CpredTemplateDeck {
  deck: string[];
  programs: string[][];
}

/** Najwięcej wszczepów jednego NPC-a we wzorcu — limit 7 na rodzinę razy zapas. */
export const CPRED_TEMPLATE_CHROME_MAX = 16;

function readTemplateChrome(raw: unknown): CpredTemplateChrome | null {
  if (isObj(raw)) {
    const ids = alternatives(raw.ids);
    if (ids.length === 0) return null;
    return { ids, bodySlot: isCyberwareBodySlot(raw.bodySlot) ? raw.bodySlot : null };
  }
  const ids = alternatives(raw);
  return ids.length > 0 ? { ids, bodySlot: null } : null;
}

function readTemplateDeck(raw: unknown): CpredTemplateDeck | null {
  if (!isObj(raw)) return null;
  const deck = alternatives(raw.deck);
  if (deck.length === 0) return null;
  const programs = Array.isArray(raw.programs)
    ? raw.programs
        .slice(0, CYBERDECK_SLOTS_MAX)
        .map(alternatives)
        .filter((slot) => slot.length > 0)
    : [];
  return { deck, programs };
}

const GEAR_NAME_MAX = 80;
/** Najwyżej tyle Ran Krytycznych na starcie — więcej to już nie pacjent, a trup. */
export const CPRED_TEMPLATE_INJURIES_MAX = 4;
const GEAR_NOTES_MAX = 500;
const GEAR_ROWS_MAX = 12;

export function readCpredTemplateNpcExtras(raw: unknown): CpredTemplateNpcExtras {
  const input = isObj(raw) ? raw : {};
  const gear: CpredTemplateGear[] = [];
  for (const row of Array.isArray(input.gear) ? input.gear.slice(0, GEAR_ROWS_MAX) : []) {
    if (!isObj(row) || typeof row.name !== 'string') continue;
    const name = row.name.trim().slice(0, GEAR_NAME_MAX);
    if (!name) continue;
    const notes = typeof row.notes === 'string' ? row.notes.trim().slice(0, GEAR_NOTES_MAX) : '';
    const qty =
      typeof row.qty === 'number' && Number.isInteger(row.qty) && row.qty > 0 ? row.qty : 1;
    gear.push({
      name,
      notes,
      qty,
      ...(typeof row.compendiumId === 'string' ? { compendiumId: row.compendiumId } : {}),
      ...(row.worn === true ? { worn: true } : {}),
    });
  }
  const block = isObj(input.statBlock) ? input.statBlock : {};
  const number = (value: unknown): number | null =>
    typeof value === 'number' && Number.isFinite(value) ? value : null;
  return {
    gear,
    statBlock: {
      combatValue: number(block.combatValue),
      weaponSkill: number(block.weaponSkill),
      noBulletDodge: block.noBulletDodge === true,
    },
    eddies:
      typeof input.eddies === 'number' && Number.isInteger(input.eddies) && input.eddies > 0
        ? Math.min(input.eddies, CONTAINER_EDDIES_MAX)
        : 0,
    fabrication: readCpredFabrication(input.fabrication),
    combatAwareness: readCpredCombatAwareness(input.combatAwareness),
    casing: cpredCasingRow(typeof input.casing === 'number' ? input.casing : 0)?.sp ?? 0,
    medicine: readCpredMedicine(input.medicine),
    hpCurrent:
      typeof input.hpCurrent === 'number' &&
      Number.isInteger(input.hpCurrent) &&
      input.hpCurrent >= 0
        ? input.hpCurrent
        : null,
    injuries: Array.isArray(input.injuries)
      ? input.injuries
          .slice(0, CPRED_TEMPLATE_INJURIES_MAX)
          .map(alternatives)
          .filter((slot) => slot.length > 0)
      : [],
    medicalService: input.medicalService === true,
    repairService: input.repairService === true,
    cyberware: Array.isArray(input.cyberware)
      ? input.cyberware
          .slice(0, CPRED_TEMPLATE_CHROME_MAX)
          .map(readTemplateChrome)
          .filter((row): row is CpredTemplateChrome => row !== null)
      : [],
    cyberdeck: readTemplateDeck(input.cyberdeck),
  };
}

/** Id chromu, deku i Programów, o które wzorzec NPC-a pyta kompendium. */
export function cpredTemplateChromeIds(extras: CpredTemplateNpcExtras): string[] {
  return [
    ...extras.cyberware.flatMap((row) => row.ids),
    ...(extras.cyberdeck ? extras.cyberdeck.deck : []),
    ...(extras.cyberdeck ? extras.cyberdeck.programs.flat() : []),
  ];
}

/**
 * Chrom i cyberdek NPC-a ze wzorca na gotowej karcie (09.12, „Kryjówka
 * Maelstromu”). Wszczep to ten sam wiersz co po montażu u Medyka
 * (`cyberwareInstallationFrom`), z utratą Człowieczeństwa stałą z tabeli
 * zamiast rzutu; pudełko sylwetki, które do wpisu nie pasuje, wypada (wiersz
 * staje „nieumieszczony”, jak przed etapem 27c). Dek i Programy idą drogą
 * gracza: wiersz Wyposażenia → podpięcie → każdy Program z Wyposażenia do
 * gniazda (`cyberdeck.ts`), więc łup z ciała i odpięcie działają bez wyjątków.
 * Program, który się nie mieści, zostaje w Wyposażeniu. Pierwsze id slotu bez
 * żadnej znanej alternatywy idzie do `missing`.
 */
export function cpredTemplateChromeAndDeck(
  sheet: CpredCharacterData,
  extras: Pick<CpredTemplateNpcExtras, 'cyberware' | 'cyberdeck'>,
  lookup: (id: string) => CompendiumEntry | undefined,
  nextRowId: () => string,
): { sheet: CpredCharacterData; missing: string[] } {
  const missing: string[] = [];
  const chrome: CpredCyberwareRow[] = [];
  for (const slot of extras.cyberware) {
    const entry = slot.ids
      .map(lookup)
      .find((found): found is CyberwareEntry => found?.category === 'cyberware');
    if (!entry) {
      missing.push(slot.ids[0]!);
      continue;
    }
    const installation = cyberwareInstallationFrom(entry);
    const bodySlot =
      slot.bodySlot !== null && cyberwareFitsBodySlot(installation, slot.bodySlot)
        ? slot.bodySlot
        : null;
    chrome.push({
      id: nextRowId(),
      name: entry.name,
      notes: '',
      compendiumId: entry.id,
      ...(entry.install ? { install: entry.install } : {}),
      ...installation,
      ...(bodySlot ? { bodySlot } : {}),
      humanityLoss: entry.humanityLossFixed ?? 0,
    });
  }
  let data = sheet;
  if (chrome.length > 0) {
    const cyberware = [...sheet.cyberware, ...chrome];
    const loss = chrome.reduce((sum, row) => sum + (row.humanityLoss ?? 0), 0);
    data = {
      ...sheet,
      cyberware,
      humanityCurrent: Math.max(
        HUMANITY_MIN,
        Math.min(sheet.humanityCurrent - loss, humanityMaxWith(sheet.stats, cyberware)),
      ),
    };
  }

  const spec = extras.cyberdeck;
  if (!spec) return { sheet: data, missing };
  const deckEntry = spec.deck.map(lookup).find((found) => cpredDeckSlotsOf(found) !== null);
  const deckRow = deckEntry ? purchasedSheetRow(deckEntry, null, nextRowId()) : null;
  if (deckRow?.list === 'gear') {
    const plugged = cpredPlugDeck(
      { ...data, gear: [...data.gear, deckRow.row] },
      deckRow.row.id,
      lookup,
      nextRowId,
    );
    if (plugged.ok) data = plugged.data;
  } else {
    missing.push(spec.deck[0]!);
  }
  for (const slot of spec.programs) {
    const entry = slot.map(lookup).find((found) => cpredDeckInstallOf(found) !== null);
    const row = entry ? purchasedSheetRow(entry, null, nextRowId()) : null;
    if (!row || row.list !== 'gear') {
      missing.push(slot[0]!);
      continue;
    }
    const withRow = { ...data, gear: [...data.gear, row.row] };
    const installed = data.cyberdeck
      ? cpredInstallFromGear(withRow, row.row.id, lookup, nextRowId)
      : null;
    data = installed?.ok ? installed.data : withRow;
  }
  return { sheet: data, missing };
}

/** Wszystkie id ran, o które wzorzec NPC-a pyta kompendium — serwer sprawdza je naraz. */
export function cpredTemplateInjuryIds(extras: CpredTemplateNpcExtras): string[] {
  return extras.injuries.flat();
}

/**
 * Karta NPC-a z dodatkami wzorca: wiersze plecaka na końcu wyposażenia,
 * statblok scalony z tym, co dał statblok okna (wydrukowane PW zostają).
 * Wynik i tak przechodzi przez `parseCharacterData` przy zapisie.
 */
export function cpredTemplateNpcFinish(
  sheet: CpredCharacterData,
  extras: CpredTemplateNpcExtras,
  nextRowId: () => string,
  /** Rany z `extras.injuries` już zamienione przez serwer na wiersze karty. */
  injuries: CpredCriticalInjuryRow[] = [],
): CpredCharacterData {
  const gear = extras.gear.map((row) => ({
    id: nextRowId(),
    name: row.name,
    notes: row.notes,
    qty: row.qty,
    ...(row.compendiumId ? { compendiumId: row.compendiumId } : {}),
    ...(row.worn ? { connected: true } : {}),
  }));
  const { combatValue, weaponSkill, noBulletDodge } = extras.statBlock;
  const touched = combatValue !== null || weaponSkill !== null || noBulletDodge;
  const statBlock = touched
    ? sanitizeStatBlock({
        ...(sheet.statBlock ?? {}),
        ...(combatValue !== null ? { combatValue } : {}),
        ...(weaponSkill !== null ? { weaponSkill } : {}),
        ...(noBulletDodge ? { noBulletDodge } : {}),
      })
    : sheet.statBlock;
  const casing = cpredCasingRow(extras.casing);
  const medicine = Object.keys(extras.medicine).length > 0 ? extras.medicine : null;
  const finished: CpredCharacterData = {
    ...sheet,
    ...(casing ? { armor: [casing, ...sheet.armor] } : {}),
    gear: [...sheet.gear, ...gear],
    statBlock,
    ...(extras.eddies > 0 ? { eddies: extras.eddies } : {}),
    ...(Object.keys(extras.fabrication).length > 0 ? { fabrication: extras.fabrication } : {}),
    ...(Object.keys(extras.combatAwareness).length > 0
      ? { combatAwareness: extras.combatAwareness }
      : {}),
    ...(medicine ? { medicine, pharmaPicks: cpredLegacyPharmaPicks(medicine.pharma ?? 0) } : {}),
    ...(injuries.length > 0 ? { criticalInjuries: [...sheet.criticalInjuries, ...injuries] } : {}),
    ...(extras.medicalService ? { medicalService: true } : {}),
    ...(extras.repairService ? { repairService: true } : {}),
  };
  // PW na końcu: maksimum liczy się z gotowej karty (statblok, pancerz bez wpływu).
  if (extras.hpCurrent === null) return finished;
  return { ...finished, hpCurrent: Math.min(extras.hpCurrent, cpredSheetHpMax(finished)) };
}

/* ───────────── NPC: asortyment sklepu (24.11, „Hacienda Malcolma”) ───────────── */

/**
 * Asortyment z kompendium sklepu figury (`system.assortment`, zapis jak
 * `merchant:config` — `{ base, categories }`). Sam sklep (szyld, otwarty,
 * zasięg, ceny) to rdzeniowe `figures[].merchant`; bez niego asortyment nic
 * nie znaczy. Brak albo zły kształt — `null` (półka to sama karta); ścisłości
 * pilnuje {@link cpredTemplateProblems}.
 */
export function readCpredTemplateAssortment(raw: unknown): CpredMerchantAssortment | null {
  const input = isObj(raw) ? raw : {};
  if (input.assortment === undefined || input.assortment === null) return null;
  return readCpredAssortmentPatch(input.assortment) ?? null;
}

/**
 * Własne rzeczy handlarza poza półką (`system.ownGearHidden`, 25.11, „Sklep
 * Piotrówny”): broń i pancerz, którymi handlarz walczy, nie są towarem. Serwer
 * zakłada sklep z nakładką `hidden` na każdym wierszu karty — to samo, co MG
 * robi ręką w oknie „Wymiana”; na półce zostaje asortyment z kompendium.
 */
export function cpredTemplateMerchantRows(
  system: unknown,
  sheet: CpredCharacterData,
): MerchantRowOverlays {
  const input = isObj(system) ? system : {};
  if (input.ownGearHidden !== true) return {};
  const rows: MerchantRowOverlays = {};
  for (const list of CPRED_ITEM_LISTS) {
    for (const row of sheet[list] as { id: string }[]) {
      rows[merchantRowKey(list, row.id)] = { hidden: true };
    }
  }
  return rows;
}

/** Zwierzę na ladzie figury (`system.animals`, etap 87) — portret to plik zestawu przykładowego. */
export interface CpredTemplateAnimal {
  entryId: string;
  temperament: CreatureTemperament;
  portrait: string;
  price?: number;
}

function readTemplateAnimal(raw: unknown): CpredTemplateAnimal | null {
  if (!isObj(raw) || !isCreatureTemperament(raw.temperament)) return null;
  if (raw.entryId !== undefined && (typeof raw.entryId !== 'string' || !raw.entryId)) return null;
  if (raw.price !== undefined && !isCpredAnimalPrice(raw.price)) return null;
  // Portret jest obowiązkowy: zwierzę ogląda się przed zakupem.
  if (typeof raw.portrait !== 'string' || !SAMPLE_PORTRAIT_FILE_PATTERN.test(raw.portrait)) {
    return null;
  }
  return {
    entryId: raw.entryId ?? CPRED_DOG_ENTRY_ID,
    temperament: raw.temperament,
    portrait: raw.portrait,
    ...(raw.price !== undefined ? { price: raw.price } : {}),
  };
}

/** Zwierzęta na ladzie figury ze wzorca; ścisłości pilnuje {@link cpredTemplateProblems}. */
export function readCpredTemplateAnimals(system: unknown): CpredTemplateAnimal[] {
  const input = isObj(system) ? system : {};
  if (!Array.isArray(input.animals)) return [];
  return input.animals
    .map(readTemplateAnimal)
    .filter((animal): animal is CpredTemplateAnimal => animal !== null)
    .slice(0, CPRED_ANIMAL_STOCK_MAX);
}

/* ───────────────────────── Sieć (etap 66b) ───────────────────────── */

/**
 * Urządzenie węzła kontrolnego — rzecz wzorca wskazana kluczem: figura
 * (kamera, wieżyczka, dron), a od 66e także strefa broniona (`zone`, rodzaj
 * „System środowiskowy”) albo otwór (`wall`, rodzaj „Drzwi lub winda”).
 * Dokładnie jedno z trzech.
 */
export interface CpredTemplateNetDevice {
  /** Klucz figury; pusty napis, gdy urządzenie to strefa albo otwór. */
  figure: string;
  zone: string | null;
  wall: string | null;
  /** Nazwa w Architekturze; `null` — nazwa figury albo strefy, przy otworze „Drzwi”. */
  name: string | null;
  /** `false` — urządzenie startuje wyłączone (uśpiony dron). */
  on: boolean;
  notes: string | null;
}

export interface CpredTemplateNetFloor {
  kind: NetFloorKind;
  label: string;
  /** PT piętra; `null` — PT poziomu trudności Architektury (s. 210). */
  dv: number | null;
  notes: string | null;
  /** Programy Czarnego LOD-u albo Demona — każdy slot z alternatywami. */
  programs: string[][];
  devices: CpredTemplateNetDevice[];
}

export interface CpredTemplateNet {
  key: string;
  name: string;
  difficulty: NetDifficulty;
  notes: string | null;
  floors: CpredTemplateNetFloor[];
}

const NET_KEY_PATTERN = /^[a-z0-9-]{1,32}$/;

function textOrNull(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function readNetDevice(raw: unknown): CpredTemplateNetDevice | null {
  if (!isObj(raw)) return null;
  const key = (value: unknown): string | null =>
    typeof value === 'string' && value ? value : null;
  const figure = key(raw.figure);
  const zone = key(raw.zone);
  const wall = key(raw.wall);
  if ([figure, zone, wall].filter((value) => value !== null).length !== 1) return null;
  return {
    figure: figure ?? '',
    zone,
    wall,
    name: textOrNull(raw.name, NET_DEVICE_NAME_MAX),
    on: raw.on !== false,
    notes: textOrNull(raw.notes, NET_NOTES_MAX),
  };
}

function readNetFloor(raw: unknown): CpredTemplateNetFloor | null {
  if (!isObj(raw)) return null;
  const kind = (NET_FLOOR_KINDS as readonly unknown[]).includes(raw.kind)
    ? (raw.kind as NetFloorKind)
    : null;
  if (!kind) return null;
  let dv: number | null = null;
  if (raw.dv !== undefined && raw.dv !== null) {
    if (typeof raw.dv !== 'number' || !Number.isInteger(raw.dv)) return null;
    dv = raw.dv;
  }
  return {
    kind,
    label: textOrNull(raw.label, NET_FLOOR_LABEL_MAX) ?? NET_FLOOR_KIND_LABELS[kind],
    dv,
    notes: textOrNull(raw.notes, NET_NOTES_MAX),
    programs: Array.isArray(raw.programs)
      ? raw.programs.map(alternatives).filter((slot) => slot.length > 0)
      : [],
    devices: Array.isArray(raw.devices)
      ? raw.devices
          .map(readNetDevice)
          .filter((device): device is CpredTemplateNetDevice => device !== null)
      : [],
  };
}

/**
 * Architektury Sieci z pola `system` całego wzorca (`{ net: [...] }`).
 * Odczyt pobłażliwy jak `readCpredTemplateNpc` — ścisłości pilnuje
 * {@link cpredTemplateProblems} w teście każdego wzorca z repo.
 */
export function readCpredTemplateNets(system: unknown): CpredTemplateNet[] {
  const input = isObj(system) ? system : {};
  const nets: CpredTemplateNet[] = [];
  for (const raw of Array.isArray(input.net) ? input.net : []) {
    if (!isObj(raw) || typeof raw.key !== 'string' || !NET_KEY_PATTERN.test(raw.key)) continue;
    const name = textOrNull(raw.name, NET_ARCHITECTURE_NAME_MAX);
    if (!name) continue;
    const floors = (Array.isArray(raw.floors) ? raw.floors : [])
      .map(readNetFloor)
      .filter((floor): floor is CpredTemplateNetFloor => floor !== null);
    nets.push({
      key: raw.key,
      name,
      difficulty: (NET_DIFFICULTIES as readonly unknown[]).includes(raw.difficulty)
        ? (raw.difficulty as NetDifficulty)
        : 'standard',
      notes: textOrNull(raw.notes, NET_NOTES_MAX),
      floors,
    });
  }
  return nets;
}

/** Id Programów, o które Architektury wzorca pytają kompendium. */
export function cpredTemplateNetProgramIds(nets: readonly CpredTemplateNet[]): string[] {
  return nets.flatMap((net) => net.floors.flatMap((floor) => floor.programs.flat()));
}

/** Figura wzorca założona na scenie — tyle, ile Architektura musi o niej wiedzieć. */
export interface CpredTemplatePlacedFigure {
  tokenId: string;
  name: string;
  glyph: TokenGlyph | null;
}

/** Strefa wzorca założona na scenie — tyle, ile urządzenie węzła musi o niej wiedzieć. */
export interface CpredTemplatePlacedZone {
  name: string;
}

/** Otwór wzorca założony na scenie — id `Wall`, który urządzenie otwiera. */
export interface CpredTemplatePlacedWall {
  wallId: number;
}

/**
 * Strefa podpięta pod węzeł (66e): `DefenseZone.architectureId/floorId/deviceId`
 * pisze serwer, gdy Architektura ma już id.
 */
export interface CpredTemplateZoneLink {
  zone: string;
  floorId: string;
  deviceId: string;
}

/**
 * Architektura ze wzorca i stan jej urządzeń (wyłączone na starcie).
 * Urządzenie-figura bierze rodzaj z ikony figury (`NET_DEVICE_KIND_BY_GLYPH`),
 * id to `tpl-<klucz figury>`; strefa (66e) to „System środowiskowy”
 * `tpl-zone-<klucz>` (wiązanie wraca w `zones`), otwór — „Drzwi lub winda”
 * `tpl-wall-<klucz>` z `wallId`. Slot Programu bez znanej alternatywy wypada
 * (pierwsze id do `missing`), tak samo urządzenie, którego rzeczy nie ma. Wynik
 * przechodzi przez `validateNetArchitecture` — ten sam odczyt co „Zapisz”
 * w edytorze MG.
 */
export function cpredTemplateNetArchitecture(
  net: CpredTemplateNet,
  ctx: {
    figure: (key: string) => CpredTemplatePlacedFigure | undefined;
    zone?: (key: string) => CpredTemplatePlacedZone | undefined;
    wall?: (key: string) => CpredTemplatePlacedWall | undefined;
    defaultDv: number;
    knownProgram: (id: string) => boolean;
  },
): {
  architecture: CpredNetArchitecture;
  devices: CpredNetDeviceState[];
  zones: CpredTemplateZoneLink[];
  missing: string[];
} {
  const missing: string[] = [];
  const states: CpredNetDeviceState[] = [];
  const zoneLinks: CpredTemplateZoneLink[] = [];
  const floors = net.floors.map((floor, index) => {
    const floorId = `tpl-floor-${index + 1}`;
    const programIds = floor.programs
      .map((slot) => {
        const found = slot.find(ctx.knownProgram) ?? null;
        if (!found) missing.push(slot[0]!);
        return found;
      })
      .filter((id): id is string => id !== null);
    const devices: CpredNetDevice[] = [];
    for (const device of floor.devices) {
      const notes = device.notes ? { notes: device.notes } : {};
      let id: string;
      if (device.zone !== null) {
        const zone = ctx.zone?.(device.zone);
        if (!zone) {
          missing.push(`zone:${device.zone}`);
          continue;
        }
        id = `tpl-zone-${device.zone}`.slice(0, 40);
        devices.push({
          id,
          name: (device.name ?? zone.name).slice(0, NET_DEVICE_NAME_MAX),
          deviceKind: 'environment',
          ...notes,
        });
        zoneLinks.push({ zone: device.zone, floorId, deviceId: id });
      } else if (device.wall !== null) {
        const wall = ctx.wall?.(device.wall);
        if (!wall) {
          missing.push(`wall:${device.wall}`);
          continue;
        }
        id = `tpl-wall-${device.wall}`.slice(0, 40);
        devices.push({
          id,
          name: (device.name ?? 'Drzwi').slice(0, NET_DEVICE_NAME_MAX),
          deviceKind: 'door',
          wallId: wall.wallId,
          ...notes,
        });
      } else {
        const figure = ctx.figure(device.figure);
        const kind = figure?.glyph ? NET_DEVICE_KIND_BY_GLYPH[figure.glyph] : undefined;
        if (!figure || !kind) {
          missing.push(`figure:${device.figure}`);
          continue;
        }
        id = `tpl-${device.figure}`.slice(0, 40);
        devices.push({
          id,
          name: (device.name ?? figure.name).slice(0, NET_DEVICE_NAME_MAX),
          deviceKind: kind,
          tokenId: figure.tokenId,
          ...notes,
        });
      }
      if (!device.on) states.push({ deviceId: id, on: false });
    }
    const withDv = NET_FLOOR_KINDS_WITH_DV.includes(floor.kind);
    return {
      id: floorId,
      kind: floor.kind,
      label: floor.label,
      ...(withDv ? { dv: floor.dv ?? ctx.defaultDv } : {}),
      ...(programIds.length > 0 ? { programIds } : {}),
      ...(devices.length > 0 ? { devices } : {}),
      ...(floor.notes ? { notes: floor.notes } : {}),
    };
  });
  const checked = validateNetArchitecture({
    name: net.name,
    difficulty: net.difficulty,
    branches: [{ id: 'trunk', parentFloor: null, floors }],
    ...(net.notes ? { notes: net.notes } : {}),
  });
  if (!checked.ok) {
    throw new Error(`Template net ${net.key}: ${checked.issues[0]?.message ?? 'invalid'}`);
  }
  return { architecture: checked.architecture, devices: states, zones: zoneLinks, missing };
}

/* ─────────────── strefy, zamki i pojemniki (etap 66e) ─────────────── */

/** Pole `system` strefy: wpis „Obrony Sieci” z alternatywami (jak broń NPC-a). */
export interface CpredTemplateZone {
  entryIds: string[];
}

export function readCpredTemplateZone(raw: unknown): CpredTemplateZone {
  const input = isObj(raw) ? raw : {};
  return { entryIds: alternatives(input.entryIds) };
}

/**
 * Zamek otworu ze wzorca (`walls[].lockRule`) — ten sam zapis co `Wall.lockRule`
 * z 58c, czytany wyrozumiale (`readCpredLock`); ścisłości pilnuje
 * {@link cpredTemplateProblems}. Lista prób zawsze pusta — wzorzec to nowe drzwi.
 */
export function cpredTemplateLockRule(raw: unknown): CpredLock {
  return { ...readCpredLock(raw), tried: [] };
}

/** Rzecz w pojemniku: wpis kompendium z alternatywami i ilość (plecak). */
export interface CpredTemplateContainerItem {
  ids: string[];
  qty: number;
}

/** Pole `system` pojemnika: zamek, klucz u figury, zawartość i gotówka. */
export interface CpredTemplateContainer {
  lock: ContainerLock;
  dv: number;
  skills: CpredLockSkill[];
  /** Klucz figury, która nosi klucz do pojemnika (wiersz plecaka); `null` — nikt. */
  keyHolder: string | null;
  items: CpredTemplateContainerItem[];
  eddies: number;
}

const CONTAINER_ITEMS_MAX = 20;
const CONTAINER_EDDIES_MAX = 1_000_000;

export function readCpredTemplateContainer(raw: unknown): CpredTemplateContainer {
  const input = isObj(raw) ? raw : {};
  const lock = readCpredLock(input);
  const items: CpredTemplateContainerItem[] = [];
  for (const row of Array.isArray(input.items) ? input.items.slice(0, CONTAINER_ITEMS_MAX) : []) {
    const ids = isObj(row) ? alternatives(row.ids) : alternatives(row);
    if (ids.length === 0) continue;
    const qty =
      isObj(row) && typeof row.qty === 'number' && Number.isInteger(row.qty) && row.qty > 0
        ? row.qty
        : 1;
    items.push({ ids, qty });
  }
  const eddies =
    typeof input.eddies === 'number' && Number.isInteger(input.eddies) && input.eddies > 0
      ? Math.min(input.eddies, CONTAINER_EDDIES_MAX)
      : 0;
  return {
    lock: isContainerLock(input.lock) ? input.lock : 'closed',
    dv: lock.dv,
    skills: lock.skills,
    keyHolder: typeof input.keyHolder === 'string' && input.keyHolder ? input.keyHolder : null,
    items,
    eddies,
  };
}

/**
 * Karta pojemnika ze wzorca: pusta karta z polem `container` i rzeczami, które
 * serwer zbudował z kompendium (`purchasedSheetRow`), oraz gotówką. Rzecz
 * plecaka bierze ilość ze wzorca. `keyId` — uchwyt klucza, gdy ktoś go nosi.
 */
export function cpredTemplateContainerSheet(
  spec: CpredTemplateContainer,
  rows: readonly { row: PurchasedRow; qty: number }[],
  keyId: string | null,
): CpredCharacterData {
  const sheet = createContainerSheet({
    lock: spec.lock,
    dv: spec.dv,
    skills: spec.skills,
    keyId,
  });
  for (const { row, qty } of rows) {
    if (row.list === 'weapons') sheet.weapons.push(row.row);
    else if (row.list === 'armor') sheet.armor.push(row.row);
    else sheet.gear.push({ ...row.row, qty });
  }
  return { ...sheet, eddies: spec.eddies };
}

/**
 * Co we wzorcu nie trzyma się kupy po stronie CP RED — dla testu każdego
 * wzorca z repo, nie dla stołu (przy stole braki idą do `missing`). Pusta
 * lista — wzorzec w porządku.
 */
export function cpredTemplateProblems(template: SceneTemplate): string[] {
  const problems: string[] = [];
  const nets = readCpredTemplateNets(template.system);
  const system = isObj(template.system) ? template.system : {};
  const rawNets: unknown[] = Array.isArray(system.net) ? system.net : [];
  if (rawNets.length !== nets.length) problems.push('net: nieczytelna Architektura');
  const figures = new Map(
    template.figures
      .filter((figure) => figure.key !== null)
      .map((figure) => [figure.key as string, figure]),
  );
  const zoneKeys = new Set(
    template.zones.map((zone) => zone.key).filter((key): key is string => key !== null),
  );
  const wallKeys = new Set(
    template.walls.map((wall) => wall.key).filter((key): key is string => key !== null),
  );
  const netKeys = new Set<string>();
  const wired = new Set<string>();
  for (const [index, net] of nets.entries()) {
    if (netKeys.has(net.key)) problems.push(`net ${net.key}: klucz powtórzony`);
    netKeys.add(net.key);
    const rawNet = rawNets[index];
    const rawFloors = isObj(rawNet) && Array.isArray(rawNet.floors) ? rawNet.floors : [];
    if (rawFloors.length !== net.floors.length) problems.push(`net ${net.key}: nieczytelne piętro`);
    for (const [at, floor] of net.floors.entries()) {
      const rawFloor = rawFloors[at];
      const rawDevices = isObj(rawFloor) && Array.isArray(rawFloor.devices) ? rawFloor.devices : [];
      if (rawDevices.length !== floor.devices.length) {
        problems.push(`net ${net.key}: nieczytelne urządzenie w węźle ${floor.label}`);
      }
    }
    if (net.floors.length === 0 || net.floors.length > NET_FLOORS_MAX) {
      problems.push(`net ${net.key}: liczba pięter`);
    }
    for (const floor of net.floors) {
      if (floor.devices.length > 0 && floor.kind !== 'controlNode') {
        problems.push(`net ${net.key}: urządzenia poza węzłem kontrolnym (${floor.label})`);
      }
      if (floor.devices.length > NET_DEVICES_PER_NODE_MAX) {
        problems.push(`net ${net.key}: za dużo urządzeń w węźle ${floor.label}`);
      }
      if (floor.programs.length > 0 && !NET_FLOOR_KINDS_WITH_PROGRAMS.includes(floor.kind)) {
        problems.push(`net ${net.key}: Programy poza LOD-em i Demonem (${floor.label})`);
      }
      if (floor.dv !== null && (floor.dv < NET_FLOOR_DV_MIN || floor.dv > NET_FLOOR_DV_MAX)) {
        problems.push(`net ${net.key}: PT poza skalą (${floor.label})`);
      }
      for (const device of floor.devices) {
        let label: string;
        if (device.zone !== null) {
          label = `strefa ${device.zone}`;
          if (!zoneKeys.has(device.zone)) {
            problems.push(`net ${net.key}: brak strefy ${device.zone}`);
          }
        } else if (device.wall !== null) {
          label = `otwór ${device.wall}`;
          if (!wallKeys.has(device.wall))
            problems.push(`net ${net.key}: brak otworu ${device.wall}`);
        } else {
          label = `figura ${device.figure}`;
          const figure = figures.get(device.figure);
          if (!figure) problems.push(`net ${net.key}: brak figury ${device.figure}`);
          else if (!figure.glyph || !NET_DEVICE_KIND_BY_GLYPH[figure.glyph]) {
            problems.push(`net ${net.key}: figura ${device.figure} bez ikony urządzenia Sieci`);
          }
        }
        if (wired.has(label)) problems.push(`${label} podpięta dwa razy`);
        wired.add(label);
      }
    }
  }
  for (const point of template.accessPoints) {
    if (point.net && !netKeys.has(point.net)) {
      problems.push(`gniazdo ${point.name}: brak Architektury ${point.net}`);
    }
  }
  // 66e: zamki otworów — ten sam zapis co `Wall.lockRule`, ale tu bez pobłażania.
  for (const wall of template.walls) {
    if (wall.lockRule === null) continue;
    const where = wall.key ?? `${wall.kind} ${JSON.stringify(wall.points[0])}`;
    lockProblems(wall.lockRule, `zamek ${where}`, problems);
  }
  for (const zone of template.zones) {
    const where = `strefa ${zone.key ?? zone.name ?? '?'}`;
    if (readCpredTemplateZone(zone.system).entryIds.length === 0) {
      problems.push(`${where}: brak wpisu kompendium`);
    }
    // Obszar straży (70f) strzela z figury wieżyczki albo drona, jak z menu MG
    // figury (`hasGuardArea`), i nie jest osobnym urządzeniem Sieci — figurę
    // wycisza w Sieci jej własne urządzenie (`netSilencedTokenIds`).
    if (zone.figure !== null) {
      const figure = figures.get(zone.figure);
      const kind = figure?.glyph ? NET_DEVICE_KIND_BY_GLYPH[figure.glyph] : undefined;
      if (kind !== 'turret' && kind !== 'drone') {
        problems.push(
          `${where}: obszar straży figury ${zone.figure} bez ikony wieżyczki ani drona`,
        );
      }
      if (zone.key !== null && wired.has(`strefa ${zone.key}`)) {
        problems.push(`${where}: obszar straży podpięty do węzła jako urządzenie`);
      }
    }
  }
  for (const figure of template.figures) {
    const raw = isObj(figure.system) ? figure.system : {};
    if (raw.fabrication !== undefined) {
      const where = `figura ${figure.key ?? figure.name}`;
      const known = (CPRED_FABRICATION_IDS as readonly string[]).includes.bind(
        CPRED_FABRICATION_IDS,
      );
      const shape =
        isObj(raw.fabrication) &&
        Object.entries(raw.fabrication).every(
          ([id, points]) => known(id) && Number.isInteger(points) && (points as number) >= 0,
        );
      const rank = typeof raw.roleRank === 'number' ? raw.roleRank : null;
      if (!shape) problems.push(`${where}: zły przydział Twórcy`);
      else if (cpredFabricationProblem(readCpredFabrication(raw.fabrication), rank) !== null) {
        problems.push(`${where}: przydział Twórcy nie mieści się w Randze`);
      }
    }
    if (raw.combatAwareness !== undefined) {
      const where = `figura ${figure.key ?? figure.name}`;
      const known = (CPRED_COMBAT_AWARENESS_IDS as readonly string[]).includes.bind(
        CPRED_COMBAT_AWARENESS_IDS,
      );
      const shape =
        isObj(raw.combatAwareness) &&
        Object.entries(raw.combatAwareness).every(
          ([id, points]) => known(id) && Number.isInteger(points) && (points as number) >= 0,
        );
      const rank = raw.roleId === 'solo' && typeof raw.roleRank === 'number' ? raw.roleRank : null;
      if (!shape) problems.push(`${where}: zły przydział Zmysłu Walki`);
      else if (
        cpredCombatAwarenessProblem(readCpredCombatAwareness(raw.combatAwareness), rank) !== null
      ) {
        problems.push(`${where}: przydział Zmysłu Walki poza Solo albo ponad Rangę`);
      }
    }
    if (raw.medicine !== undefined) {
      const where = `figura ${figure.key ?? figure.name}`;
      const known = (CPRED_MEDICINE_IDS as readonly string[]).includes.bind(CPRED_MEDICINE_IDS);
      const shape =
        isObj(raw.medicine) &&
        Object.entries(raw.medicine).every(
          ([id, points]) => known(id) && Number.isInteger(points) && (points as number) >= 0,
        );
      const rank = typeof raw.roleRank === 'number' ? raw.roleRank : null;
      if (raw.roleId !== 'medtech') problems.push(`${where}: przydział Medycyny poza Medykiem`);
      if (!shape) problems.push(`${where}: zły przydział Medycyny`);
      else if (cpredMedicineProblem(readCpredMedicine(raw.medicine), rank) !== null) {
        problems.push(`${where}: przydział Medycyny nie mieści się w Randze`);
      }
    }
    if (raw.hpCurrent !== undefined) {
      const where = `figura ${figure.key ?? figure.name}`;
      const max = typeof raw.hpMax === 'number' ? raw.hpMax : null;
      if (
        typeof raw.hpCurrent !== 'number' ||
        !Number.isInteger(raw.hpCurrent) ||
        raw.hpCurrent < 0 ||
        (max !== null && raw.hpCurrent > max)
      ) {
        problems.push(`${where}: PW na starcie poza 0–PW maks.`);
      }
    }
    if (raw.medicalService !== undefined && typeof raw.medicalService !== 'boolean') {
      problems.push(`figura ${figure.key ?? figure.name}: medicalService to nie tak / nie`);
    }
    if (raw.repairService !== undefined && typeof raw.repairService !== 'boolean') {
      problems.push(`figura ${figure.key ?? figure.name}: repairService to nie tak / nie`);
    }
    if (raw.injuries !== undefined) {
      const where = `figura ${figure.key ?? figure.name}`;
      const slots = Array.isArray(raw.injuries) ? raw.injuries : null;
      if (
        slots === null ||
        slots.length > CPRED_TEMPLATE_INJURIES_MAX ||
        slots.some((slot) => alternatives(slot).length === 0)
      ) {
        problems.push(`${where}: nieczytelne Rany Krytyczne`);
      }
    }
    if (raw.casing !== undefined) {
      const where = `figura ${figure.key ?? figure.name}`;
      if (
        typeof raw.casing !== 'number' ||
        !Number.isInteger(raw.casing) ||
        raw.casing < 1 ||
        raw.casing > ARMOR_SP_MAX
      ) {
        problems.push(`${where}: OB obudowy poza skalą 1–${ARMOR_SP_MAX}`);
      }
      // Obudowa chroni całą maszynę jednym OB — ludzki pancerz obok niej to
      // dokładnie ten błąd, od którego obudowa się zaczęła (26.11).
      const npc = readCpredTemplateNpc(raw);
      if (npc.armorHead.length > 0 || npc.armorBody.length > 0) {
        problems.push(`${where}: obudowa razem z pancerzem na głowie albo korpusie`);
      }
    }
    if (raw.cyberware !== undefined) {
      const where = `figura ${figure.key ?? figure.name}`;
      const rows = Array.isArray(raw.cyberware) ? raw.cyberware : null;
      if (
        rows === null ||
        rows.length > CPRED_TEMPLATE_CHROME_MAX ||
        rows.some((row) => {
          const read = readTemplateChrome(row);
          return read === null || (isObj(row) && row.bodySlot !== undefined && !read.bodySlot);
        })
      ) {
        problems.push(`${where}: nieczytelny chrom`);
      }
    }
    if (raw.cyberdeck !== undefined) {
      const where = `figura ${figure.key ?? figure.name}`;
      const deck = readTemplateDeck(raw.cyberdeck);
      const rawPrograms = isObj(raw.cyberdeck) ? raw.cyberdeck.programs : undefined;
      if (
        deck === null ||
        (rawPrograms !== undefined &&
          (!Array.isArray(rawPrograms) || rawPrograms.length !== deck.programs.length))
      ) {
        problems.push(`${where}: nieczytelny cyberdek`);
      }
    }
    if (raw.ownGearHidden !== undefined) {
      const where = `figura ${figure.key ?? figure.name}`;
      if (typeof raw.ownGearHidden !== 'boolean')
        problems.push(`${where}: zła flaga ownGearHidden`);
      if (figure.merchant === null) problems.push(`${where}: ownGearHidden bez sklepu`);
    }
    if (raw.animals !== undefined) {
      const where = `figura ${figure.key ?? figure.name}`;
      const read = readCpredTemplateAnimals(raw);
      if (!Array.isArray(raw.animals) || raw.animals.length !== read.length) {
        problems.push(`${where}: nieczytelne zwierzę na sprzedaż`);
      }
      if (new Set(read.map((animal) => animal.portrait)).size !== read.length) {
        problems.push(`${where}: dwa zwierzęta z tym samym portretem`);
      }
      if (figure.merchant === null) problems.push(`${where}: zwierzęta bez sklepu`);
    }
    if (raw.assortment === undefined) continue;
    const where = `figura ${figure.key ?? figure.name}`;
    if (raw.assortment !== null && readCpredAssortmentPatch(raw.assortment) === undefined) {
      problems.push(`${where}: zły asortyment`);
    }
    if (figure.merchant === null) problems.push(`${where}: asortyment bez sklepu`);
  }
  for (const container of template.containers) {
    const where = `pojemnik ${container.name}`;
    const raw = isObj(container.system) ? container.system : {};
    if (raw.lock !== undefined && !isContainerLock(raw.lock)) problems.push(`${where}: zły stan`);
    lockProblems(raw, where, problems);
    const spec = readCpredTemplateContainer(raw);
    if (spec.keyHolder !== null && !figures.has(spec.keyHolder)) {
      problems.push(`${where}: brak figury ${spec.keyHolder} z kluczem`);
    }
    const rawItems = Array.isArray(raw.items) ? raw.items : [];
    if (rawItems.length !== spec.items.length) problems.push(`${where}: nieczytelna rzecz`);
  }
  return problems;
}

/** Zamek bez pobłażania: PT ze skali Testu, znane Umiejętności (puste — domyślne). */
function lockProblems(raw: unknown, where: string, problems: string[]): void {
  const input = isObj(raw) ? raw : {};
  if (
    input.dv !== undefined &&
    (!Number.isInteger(input.dv) ||
      (input.dv as number) < CHECK_CALL_DV_MIN ||
      (input.dv as number) > CHECK_CALL_DV_MAX)
  ) {
    problems.push(`${where}: PT poza skalą`);
  }
  if (input.skills !== undefined) {
    if (!Array.isArray(input.skills) || !input.skills.every(isCpredLockSkill)) {
      problems.push(`${where}: nieznana Umiejętność`);
    }
  }
}
