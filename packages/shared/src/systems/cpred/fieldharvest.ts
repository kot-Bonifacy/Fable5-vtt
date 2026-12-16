/**
 * Chrom wycięty w terenie (etap 80, zlecenie i decyzje MG z 09.12.2026).
 *
 * „Wydobywanie wszczepów z ciał niech wiąże się testem […] odpowiadającym za
 * to, czy nie będzie to dla postaci zbyt brutalny czyn. Ripperdoc będzie
 * musiał później i tak oczyścić i aktywować wydobyte urządzenie.”
 *
 * Zasada domowa (podręcznik nie zna wycinania bez Medyka):
 *
 *  - kto: każda postać przy ciele NPC-a (karta bez właściciela), który leży
 *    albo nie żyje — to samo „leży otworem” co Przeszukanie, i **tylko poza
 *    walką**;
 *  - Test **WOLA + Koncentracja** o PT montażu tego wszczepu (Galeria 13,
 *    Klinika 15, Szpital 17): im głębiej siedzi, tym trudniej zacisnąć zęby;
 *  - porażka: wszczep zostaje w ciele, a ta postać nie próbuje drugi raz na
 *    tym ciele (`harvestTried` na karcie ciała) — może ktoś inny albo Medyk
 *    usługą „Z ciała”;
 *  - sukces: wszczep zawsze cały, ale **brudny** (`dirty`) — nie da się go
 *    wszczepić, dopóki Medyk go nie oczyści (usługa „Oczyszczenie”: Test
 *    TECHNIKA + Cyberinżynieria o ten sam PT, porażka niszczy), a handlarz daje
 *    za niego połowę.
 *
 * Ciało zmienia się tak samo jak przy wycięciu u Medyka (79h2): najpierw opcje
 * (`cyberwareRemovalBlock`), dek z Cyberdeku się psuje, a broń wbudowana
 * i schowek wracają do łupu przy normalizacji karty. Czipy „Bez operacji” idą
 * dalej łupem (`chip:`), bez Testu.
 */

import {
  CPRED_HARVEST_TRIED_MAX,
  type CpredCharacterData,
  type CpredGearRow,
} from './character.js';
import { cpredHarvestable, cyberwareRemovalBlock } from './chromeclinic.js';
import type { CompendiumEntry } from './compendium.js';
import { cpredDestroyBuiltInDeck } from './cyberdeck.js';
import {
  CYBERWARE_INSTALL_DV,
  CYBERWARE_INSTALL_LABELS,
  type CyberwareInstall,
} from './cyberware.js';
import { cpredLandInGear } from './inventory.js';
import { cpredUpgradeStampOf } from './upgradestamp.js';

/** Umiejętność Testu brutalności (WOLA). */
export const CPRED_FIELD_CUT_SKILL_ID = 'concentration';

/** Czas wycięcia jednego wszczepu — propozycja zegara dla MG na karcie rzutu. */
export const CPRED_FIELD_CUT_MINUTES = 30;

/** Oczyszczenie u Medyka — Umiejętność Testu (TECHNIKA) i czas pracy. */
export const CPRED_CLEAN_SKILL_ID = 'cybertech';
export const CPRED_CLEAN_MINUTES = 60;

/** Dlaczego „🔪 Wytnij” stoi wyszarzone. */
export type CpredFieldCutBlock =
  /** Trwa walka — wycina się dopiero po niej. */
  | 'IN_COMBAT'
  /** Ta postać już raz nie dała rady przy tym ciele. */
  | 'ALREADY_TRIED'
  /** W środku siedzą opcje — najpierw one. */
  | 'HAS_OPTIONS';

export const CPRED_FIELD_CUT_BLOCK_MESSAGES: Record<CpredFieldCutBlock, string> = {
  IN_COMBAT: 'W walce nie ma na to czasu — wytniesz po walce.',
  ALREADY_TRIED: 'Twoja postać już raz nie dała rady przy tym ciele. Może ktoś inny albo Medyk.',
  HAS_OPTIONS: 'Najpierw trzeba wyciąć opcje, które w tym siedzą.',
};

/** Jeden wszczep ciała w sekcji „Chrom w ciele” okna Przeszukania. */
export interface CpredFieldCutView {
  rowId: string;
  name: string;
  compendiumId?: string;
  /** PT Testu WOLA + Koncentracja — PT montażu. */
  dv: number;
  /** Miejsce montażu („Klinika”) — skąd ten PT. */
  place?: string;
  blocked?: CpredFieldCutBlock;
}

/** Miejsce montażu wiersza: z wiersza, a bez niego — z wpisu Kompendium. */
function installOf(
  row: { install?: CyberwareInstall; compendiumId?: string },
  entryOf: (id: string) => CompendiumEntry | undefined,
): CyberwareInstall | undefined {
  if (row.install) return row.install;
  const entry = row.compendiumId ? entryOf(row.compendiumId) : undefined;
  return entry?.category === 'cyberware' ? entry.install : undefined;
}

/** PT wycięcia (i oczyszczenia): PT montażu; „Bez operacji” — nie dotyczy. */
export function cpredFieldCutDv(install: CyberwareInstall | undefined): number | null {
  return install ? CYBERWARE_INSTALL_DV[install] : null;
}

/** Nazwa wszczepu przy stole — Czip Umiejętności z Umiejętnością. */
function rowName(
  row: { name: string; skillId?: string },
  skillName: (id: string) => string | undefined,
): string {
  const skill = row.skillId ? skillName(row.skillId) : undefined;
  return skill ? `${row.name} (${skill})` : row.name;
}

/**
 * Chrom ciała do wycięcia w terenie, z powodem wyszarzenia każdej pozycji.
 * Czipy „Bez operacji” tu nie stoją — biorą się łupem (`cpredBodyChipViews`).
 */
export function cpredFieldCutViews(
  body: Pick<CpredCharacterData, 'cyberware'> & { harvestTried?: readonly string[] },
  cutterId: string,
  options: {
    inCombat: boolean;
    entryOf: (id: string) => CompendiumEntry | undefined;
    skillName: (id: string) => string | undefined;
  },
): CpredFieldCutView[] {
  const tried = (body.harvestTried ?? []).includes(cutterId);
  const views: CpredFieldCutView[] = [];
  for (const row of body.cyberware) {
    if (!cpredHarvestable(row)) continue;
    const install = installOf(row, options.entryOf);
    const dv = cpredFieldCutDv(install);
    if (dv === null) continue;
    const blocked: CpredFieldCutBlock | null = options.inCombat
      ? 'IN_COMBAT'
      : tried
        ? 'ALREADY_TRIED'
        : cyberwareRemovalBlock(body.cyberware, row.id)
          ? 'HAS_OPTIONS'
          : null;
    views.push({
      rowId: row.id,
      name: rowName(row, options.skillName),
      ...(row.compendiumId ? { compendiumId: row.compendiumId } : {}),
      dv,
      ...(install ? { place: CYBERWARE_INSTALL_LABELS[install] } : {}),
      ...(blocked ? { blocked } : {}),
    });
  }
  return views;
}

export type CpredFieldCutError = CpredFieldCutBlock | 'ROW_NOT_FOUND' | 'TOO_MANY_ROWS';

/**
 * Czy tę pozycję wolno teraz wyciąć — ta sama lista, którą widzi okno, więc
 * serwer i klient nie rozjadą się w powodach.
 */
export function cpredFieldCutCheck(
  body: Pick<CpredCharacterData, 'cyberware'> & { harvestTried?: readonly string[] },
  rowId: string,
  cutterId: string,
  options: Parameters<typeof cpredFieldCutViews>[2],
): { ok: true; view: CpredFieldCutView } | { ok: false; error: CpredFieldCutError } {
  const view = cpredFieldCutViews(body, cutterId, options).find((item) => item.rowId === rowId);
  if (!view) return { ok: false, error: 'ROW_NOT_FOUND' };
  if (view.blocked) return { ok: false, error: view.blocked };
  return { ok: true, view };
}

/**
 * Udane wycięcie: wiersz schodzi z ciała (dek z Cyberdeku się psuje), a do
 * Wyposażenia wycinającego trafia brudna sztuka. Ciało wymaga jeszcze
 * normalizacji (broń wbudowana, schowek) — robi ją zapis karty na serwerze.
 */
export function cpredFieldCutApply(
  body: CpredCharacterData,
  cutter: CpredCharacterData,
  rowId: string,
  skillName: (id: string) => string | undefined,
  makeId: () => string,
):
  | { ok: true; body: CpredCharacterData; cutter: CpredCharacterData; name: string }
  | { ok: false; error: 'ROW_NOT_FOUND' | 'TOO_MANY_ROWS' } {
  const row = body.cyberware.find((entry) => entry.id === rowId);
  if (!row || !cpredHarvestable(row)) return { ok: false, error: 'ROW_NOT_FOUND' };
  const deck = cpredDestroyBuiltInDeck(body, row.id, makeId);
  if (!deck.ok) return { ok: false, error: 'TOO_MANY_ROWS' };
  const nextBody: CpredCharacterData = {
    ...deck.data,
    cyberware: deck.data.cyberware.filter((entry) => entry.id !== row.id),
  };
  const name = rowName(row, skillName);
  const piece: CpredGearRow = {
    id: makeId(),
    name,
    notes: '',
    qty: 1,
    ...(row.compendiumId ? { compendiumId: row.compendiumId, dirty: true as const } : {}),
    ...cpredUpgradeStampOf(row),
    ...(row.skillId ? { skillId: row.skillId } : {}),
  };
  const landed = cpredLandInGear(cutter, [piece], makeId);
  if (!landed) return { ok: false, error: 'TOO_MANY_ROWS' };
  return { ok: true, body: nextBody, cutter: landed, name };
}

/** Nieudane podejście: ciało zapamiętuje, że ta postać już próbowała. */
export function cpredFieldCutFailed<T extends { harvestTried?: readonly string[] }>(
  body: T,
  cutterId: string,
): T {
  const tried = body.harvestTried ?? [];
  if (tried.includes(cutterId)) return body;
  return { ...body, harvestTried: [...tried, cutterId].slice(-CPRED_HARVEST_TRIED_MAX) };
}
