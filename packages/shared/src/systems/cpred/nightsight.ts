/**
 * Tryb wzroku postaci i to, czym patrzy (zlecenia MG z 29.11 i 13.12.2026).
 *
 * Postać patrzy w jednym z trzech trybów (`CpredCharacterData.visionMode`),
 * wybieranych w lewej belce **rządkiem ikon „Wzrok”** pod PANCERZ · RUCH · EMP
 * (do 29.11 wieczorem: kafel w „Akcjach” kręcący w kółko). Na rządku są tylko
 * tryby, na które postać ma czym patrzeć. Decyzje MG:
 *
 *  - **tryby są rozłączne**: noktowizja to teren i figury do
 *    `NIGHT_SIGHT_RANGE_M` (`FigureSenses.night`), bez plam ciepła;
 *    termowizja to same plamy ciepła (`FigureSenses.thermal`), także tuż obok,
 *    bez zielonych kratek; zwykłe — nic z tego;
 *  - **noktowizja i termowizja zerują** kary za ciemność, półmrok i dym przy
 *    ataku (s. 343, s. 360); w trybie zwykłym kary obowiązują nawet z chromem;
 *  - **domyślnie zwykłe** — także cyberoko, które do 29.11 działało zawsze.
 *
 * Skąd tryby (etap 85, MG 13.12 — zastąpiło „każde źródło daje oba”):
 *
 *  - noktowizja: celownik noktowizyjny (dołożony; wbudowany w Gunmart Midnight
 *    Defender i Midnight Hunter), wszczep „Noktowizja” w parze oczu, gogle
 *    noktowizyjne;
 *  - termowizja: celownik termowizyjny (dołożony; wbudowany w Mustang Arms
 *    ARS-5), wszczep „Termowizja”, gogle termowizyjne;
 *  - oba: wszczep „Widzenie w ciemności/podczerwieni/UV” i Militech Starshot
 *    (dwa wbudowane celowniki).
 *
 * Celownik działa na broni **w rękach**, gogle — założone. Lornetka ze
 * wzmacniaczem obrazu i smartkulary zostają bez mechaniki. Wpisy zasad
 * domowych i poprawki katalogu: `optics.ts`.
 *
 * Celownik broni ma flagę na wierszu (`CpredWeaponRow.sightOn`) z nazwą trybu,
 * w którym patrzy. Ustawia ją wyłącznie serwer razem z trybem (`vision:mode`,
 * `weapon:draw`): zmysły figury liczy się bez katalogu. Schowanie broni wyłącza
 * efekt, a ponowne dobycie go przywraca.
 */

import type { FigureSenses } from '../../lights.js';
import {
  attachmentSights,
  type CpredAttachmentProfile,
  type CpredScopeSight,
} from './attachments.js';
import { cpredDrawnWeapons, type CpredCharacterData, type CpredWeaponRow } from './character.js';
import {
  cpredChromeIgnoresObscurement,
  cpredChromeSenses,
  type CpredChromeSheet,
} from './chromestats.js';

/** Tryb wzroku postaci. Na karcie brak pola znaczy `normal`. */
export type CpredVisionMode = 'normal' | 'night' | 'thermal';

/** Kolejność ikon na rządku „Wzrok”. */
export const CPRED_VISION_MODES: readonly CpredVisionMode[] = ['normal', 'night', 'thermal'];

/** Nazwy trybów w dymkach i podpowiedziach — jedna pisownia. */
export const CPRED_VISION_MODE_LABELS: Readonly<Record<CpredVisionMode, string>> = {
  normal: 'Zwykłe widzenie',
  night: 'Noktowizja',
  thermal: 'Termowizja',
};

/** Tryb zapisany na karcie; śmieć i brak pola to zwykłe widzenie. */
export function cpredStoredVisionMode(sheet: { visionMode?: unknown }): CpredVisionMode {
  return sheet.visionMode === 'night' || sheet.visionMode === 'thermal'
    ? sheet.visionMode
    : 'normal';
}

/**
 * Tryby, na które postać ma czym patrzeć, w kolejności kafla. Zwykłe jest
 * zawsze; `weaponSights` — tryby celowników na broni w rękach — mówi wołający:
 * ma katalog (pasek, serwer) albo czyta flagę z wiersza (zmysły bez katalogu).
 */
export function cpredVisionModesAvailable(
  sheet: CpredChromeSheet,
  weaponSights: readonly CpredScopeSight[],
): CpredVisionMode[] {
  const chrome = cpredChromeSenses(sheet);
  return CPRED_VISION_MODES.filter(
    (mode) =>
      mode === 'normal' ||
      (mode === 'night' ? chrome.night : chrome.thermal) ||
      weaponSights.includes(mode),
  );
}

/** Tryb, w którym postać naprawdę patrzy: zapisany, o ile ma czym, inaczej zwykły. */
export function cpredEffectiveVisionMode(
  stored: CpredVisionMode,
  available: readonly CpredVisionMode[],
): CpredVisionMode {
  return available.includes(stored) ? stored : 'normal';
}

/** Celowniki tej broni, o które pyta tryb wzroku. */
type FittedSights = readonly Pick<CpredAttachmentProfile, 'ignoresObscurement' | 'sight'>[];

/**
 * Flaga, którą serwer stawia broni w rękach przy tym trybie: tryb, jeśli broń
 * ma do niego celownik, inaczej brak.
 */
export function cpredScopeFlagFor(
  mode: CpredVisionMode,
  fitted: FittedSights,
): CpredScopeSight | undefined {
  return mode !== 'normal' && attachmentSights(fitted).includes(mode) ? mode : undefined;
}

/**
 * Czy atak z tej broni nie dostaje kar za ciemność, półmrok i dym (s. 343,
 * s. 360). Tylko w noktowizji albo termowizji (decyzja MG z 29.11.2026) i tylko
 * czymś, co ten tryb daje (etap 85): chrom w oku i gogle — z każdej broni,
 * celownik — z tej, na której siedzi i patrzy. Oba tryby znoszą i ciemność,
 * i dym, także przy zimnym celu w termowizji (MG 13.12). W trybie zwykłym
 * kary zostają.
 */
export function cpredSeesThroughObscurement(
  sheet: CpredChromeSheet & { visionMode?: unknown },
  row: Pick<CpredWeaponRow, 'sightOn'>,
  fitted: FittedSights,
): boolean {
  const mode = cpredStoredVisionMode(sheet);
  if (mode === 'normal') return false;
  if (cpredChromeIgnoresObscurement(sheet, mode)) return true;
  return row.sightOn === mode && attachmentSights(fitted).includes(mode);
}

/** Tyle karty, ile trzeba, żeby wiedzieć, czym patrzy broń w rękach. */
export type CpredNightSightSheet = Pick<CpredCharacterData, 'weapons' | 'drawnWeaponRowIds'> &
  Partial<Pick<CpredCharacterData, 'container'>>;

/**
 * Tryby, w których patrzą celowniki broni w rękach tej karty.
 *
 * Bez katalogu: flagę ustawia wyłącznie serwer (`vision:mode`, `weapon:draw`),
 * który sprawdza celownik na broni, a zdjęcie dołożonego celownika i oddanie
 * broni zdejmują ją (`weapon:attachment`, `cpredTakeRows`). Dlatego wystarcza sama flaga —
 * a woła to widzenie przy każdym obrazie ciemnej sceny, gdzie katalogu nie ma.
 */
export function cpredSheetWeaponSights(sheet: CpredNightSightSheet): CpredScopeSight[] {
  return cpredDrawnWeapons(sheet).flatMap((row) => (row.sightOn ? [row.sightOn] : []));
}

/**
 * Zmysły figury z tą kartą: tryb wzroku z karty, o ile postać ma czym tak
 * patrzeć (chrom w oku, gogle, celownik broni w rękach). Most `readSheetSenses`
 * (serwer) woła to dla każdej karty na ciemnej scenie.
 */
export function cpredSheetSenses(
  sheet: CpredChromeSheet & Partial<CpredNightSightSheet> & { visionMode?: unknown },
): FigureSenses {
  const weapon =
    sheet.weapons === undefined
      ? []
      : cpredSheetWeaponSights({
          weapons: sheet.weapons,
          ...(sheet.drawnWeaponRowIds !== undefined
            ? { drawnWeaponRowIds: sheet.drawnWeaponRowIds }
            : {}),
          ...(sheet.container !== undefined ? { container: sheet.container } : {}),
        });
  const mode = cpredEffectiveVisionMode(
    cpredStoredVisionMode(sheet),
    cpredVisionModesAvailable(sheet, weapon),
  );
  return { night: mode === 'night', thermal: mode === 'thermal' };
}
