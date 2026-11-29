/**
 * Tryb wzroku postaci i noktowizor broni w ręku (zlecenia MG z 29.11.2026).
 *
 * Postać patrzy w jednym z trzech trybów (`CpredCharacterData.visionMode`),
 * przełączanych **jednym kaflem „Wzrok”** w lewej belce: Zwykłe → Noktowizja
 * → Termowizja → Zwykłe, z pominięciem trybów, na które postać nie ma czym
 * patrzeć. Decyzje MG:
 *
 *  - **tryby są rozłączne**: noktowizja to teren i figury do
 *    `NIGHT_SIGHT_RANGE_M` (`FigureSenses.night`), bez plam ciepła;
 *    termowizja to same plamy ciepła (`FigureSenses.thermal`), także tuż obok,
 *    bez zielonych kratek; zwykłe — nic z tego;
 *  - **noktowizja i termowizja zerują** kary za ciemność, półmrok i dym przy
 *    ataku (s. 343, s. 360); w trybie zwykłym kary obowiązują nawet z chromem;
 *  - **domyślnie zwykłe** — także cyberoko, które do 29.11 działało zawsze.
 *
 * Skąd tryby: z cyberoka „Widzenie w ciemności/podczerwieni/UV” albo
 * z celownika noktowizyjnego (wbudowanego w model — Gunmart Midnight
 * Defender, Midnight Hunter, Militech Starshot — albo dołożonego) na broni
 * **w rękach**. **Każde z tych źródeł daje oba tryby** (decyzja MG
 * z 29.11.2026, druga decyzja): CP RED łączy noktowizję i termowizję w jedną mechanikę
 * („Celownik noktowizyjny (podczerwień)”, s. 343), więc co ma noktowizję,
 * ma i termowizję. Lornetka ze wzmacniaczem obrazu zostaje bez mechaniki.
 *
 * Noktowizor broni ma dalej flagę na wierszu (`CpredWeaponRow.nightSightOn`),
 * ale ustawia ją wyłącznie serwer razem z trybem (`vision:mode`, `weapon:draw`):
 * zmysły figury liczy się bez katalogu, więc flaga mówi „ten celownik patrzy”.
 * Schowanie broni wyłącza efekt, a ponowne dobycie go przywraca.
 */

import type { FigureSenses } from '../../lights.js';
import type { CpredAttachmentProfile } from './attachments.js';
import { attachmentIgnoresObscurement } from './attachments.js';
import { cpredDrawnWeapons, type CpredCharacterData, type CpredWeaponRow } from './character.js';
import {
  cpredChromeIgnoresObscurement,
  cpredChromeSenses,
  type CpredChromeSheet,
} from './chromestats.js';

/** Tryb wzroku postaci. Na karcie brak pola znaczy `normal`. */
export type CpredVisionMode = 'normal' | 'night' | 'thermal';

/** Kolejność, w której kafel „Wzrok” przechodzi po trybach. */
export const CPRED_VISION_MODES: readonly CpredVisionMode[] = ['normal', 'night', 'thermal'];

/** Nazwy trybów na kaflu i w podpowiedziach — jedna pisownia. */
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
 * zawsze; `weaponNightSight` mówi wołający — ma katalog (pasek, serwer) albo
 * czyta flagę z wiersza (zmysły bez katalogu).
 */
export function cpredVisionModesAvailable(
  sheet: CpredChromeSheet,
  weaponNightSight: boolean,
): CpredVisionMode[] {
  const chrome = cpredChromeSenses(sheet);
  return CPRED_VISION_MODES.filter(
    (mode) =>
      mode === 'normal' ||
      (mode === 'night' && (chrome.night || weaponNightSight)) ||
      (mode === 'thermal' && (chrome.thermal || weaponNightSight)),
  );
}

/** Tryb, w którym postać naprawdę patrzy: zapisany, o ile ma czym, inaczej zwykły. */
export function cpredEffectiveVisionMode(
  stored: CpredVisionMode,
  available: readonly CpredVisionMode[],
): CpredVisionMode {
  return available.includes(stored) ? stored : 'normal';
}

/** Następny tryb po kliknięciu kafla — po kolei, z pominięciem niedostępnych. */
export function cpredNextVisionMode(
  current: CpredVisionMode,
  available: readonly CpredVisionMode[],
): CpredVisionMode {
  const start = CPRED_VISION_MODES.indexOf(current);
  for (let step = 1; step <= CPRED_VISION_MODES.length; step += 1) {
    const mode = CPRED_VISION_MODES[(start + step) % CPRED_VISION_MODES.length]!;
    if (available.includes(mode)) return mode;
  }
  return 'normal';
}

/** Nazwa noktowizora na pasku i w odmowach — jedna pisownia. */
export const CPRED_NIGHT_SIGHT_LABEL = 'Noktowizor';

/** Czy na broni (z wbudowanymi) siedzi coś, co ma włącznik noktowizji. */
export function cpredHasNightSight(
  fitted: readonly Pick<CpredAttachmentProfile, 'ignoresObscurement'>[],
): boolean {
  return attachmentIgnoresObscurement(fitted);
}

/**
 * Czy noktowizor tej broni działa: jest na niej i jest włączony. Czy broń jest
 * w rękach, pyta wołający (planer ataku i tak odmawia broni spoza rąk).
 */
export function cpredNightSightWorks(
  row: Pick<CpredWeaponRow, 'nightSightOn'>,
  fitted: readonly Pick<CpredAttachmentProfile, 'ignoresObscurement'>[],
): boolean {
  return row.nightSightOn === true && cpredHasNightSight(fitted);
}

/**
 * Czy atak z tej broni nie dostaje kar za ciemność, półmrok i dym (s. 343,
 * s. 360). Tylko w noktowizji albo termowizji (decyzja MG z 29.11.2026):
 * chrom w oku zeruje je w obu trybach, a noktowizor broni też w obu (druga decyzja z 29.11),
 * gdy patrzy właśnie ten celownik. W trybie zwykłym kary zostają.
 */
export function cpredSeesThroughObscurement(
  sheet: CpredChromeSheet & { visionMode?: unknown },
  row: Pick<CpredWeaponRow, 'nightSightOn'>,
  fitted: readonly Pick<CpredAttachmentProfile, 'ignoresObscurement'>[],
): boolean {
  const mode = cpredStoredVisionMode(sheet);
  if (mode === 'normal') return false;
  if (cpredChromeIgnoresObscurement(sheet)) return true;
  return cpredNightSightWorks(row, fitted);
}

/** Tyle karty, ile trzeba, żeby wiedzieć, czy broń w rękach ma włączony noktowizor. */
export type CpredNightSightSheet = Pick<CpredCharacterData, 'weapons' | 'drawnWeaponRowIds'> &
  Partial<Pick<CpredCharacterData, 'container'>>;

/**
 * Czy broń w rękach tej karty patrzy włączonym noktowizorem.
 *
 * Bez katalogu: flagę ustawia wyłącznie serwer (`vision:mode`, `weapon:draw`),
 * który sprawdza noktowizor na broni, a zdjęcie dołożonego celownika i oddanie
 * broni zdejmują ją (`weapon:attachment`, `cpredTakeRows`). Dlatego wystarcza sama flaga —
 * a woła to widzenie przy każdym obrazie ciemnej sceny, gdzie katalogu nie ma.
 */
export function cpredSheetWeaponNightSight(sheet: CpredNightSightSheet): boolean {
  return cpredDrawnWeapons(sheet).some((row) => row.nightSightOn === true);
}

/**
 * Zmysły figury z tą kartą: tryb wzroku z karty, o ile postać ma czym tak
 * patrzeć (chrom w oku, noktowizor broni w rękach). Most `readSheetSenses`
 * (serwer) woła to dla każdej karty na ciemnej scenie.
 */
export function cpredSheetSenses(
  sheet: CpredChromeSheet & Partial<CpredNightSightSheet> & { visionMode?: unknown },
): FigureSenses {
  const weapon =
    sheet.weapons !== undefined &&
    cpredSheetWeaponNightSight({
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
