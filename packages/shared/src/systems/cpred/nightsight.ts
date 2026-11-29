/**
 * Noktowizor broni w ręku (zlecenie MG z 29.11.2026).
 *
 * Celownik noktowizyjny — wbudowany w model (Gunmart Midnight Defender,
 * Midnight Hunter, Militech Starshot) albo dołożony do zwykłej broni — ma
 * włącznik. Włączony **i** na broni w rękach daje dwie rzeczy naraz:
 *
 *  - na mapie noktowizję jak cyberoko „Widzenie w ciemności/podczerwieni/UV”
 *    (`FigureSenses.night`, do `NIGHT_SIGHT_RANGE_M`), bez termowizji — decyzja
 *    MG: „tak jak cyberoko, bez plam ciepła”;
 *  - przy ataku zerowanie kar za ciemność i dym (s. 343), które do 29.11 szło
 *    z samego faktu, że noktowizor siedzi na broni.
 *
 * Wyłączony nie robi niczego (decyzja MG). Stan mieszka na wierszu broni
 * (`CpredWeaponRow.nightSightOn`), więc schowanie broni wyłącza efekt, a ponowne
 * dobycie go przywraca. Przełącza się go za darmo, z lewej belki.
 */

import type { FigureSenses } from '../../lights.js';
import type { CpredAttachmentProfile } from './attachments.js';
import { attachmentIgnoresObscurement } from './attachments.js';
import { cpredDrawnWeapons, type CpredCharacterData, type CpredWeaponRow } from './character.js';
import { cpredChromeSenses, type CpredChromeSheet } from './chromestats.js';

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

/** Tyle karty, ile trzeba, żeby wiedzieć, czy broń w rękach ma włączony noktowizor. */
export type CpredNightSightSheet = Pick<CpredCharacterData, 'weapons' | 'drawnWeaponRowIds'> &
  Partial<Pick<CpredCharacterData, 'container'>>;

/**
 * Czy broń w rękach tej karty patrzy włączonym noktowizorem.
 *
 * Bez katalogu: włącznik ustawia wyłącznie `weapon:night-sight`, który sprawdza
 * noktowizor na broni, a zdjęcie dołożonego celownika i oddanie broni zdejmują
 * flagę (`weapon:attachment`, `cpredTakeRows`). Dlatego wystarcza sama flaga —
 * a woła to widzenie przy każdym obrazie ciemnej sceny, gdzie katalogu nie ma.
 */
export function cpredSheetWeaponNightSight(sheet: CpredNightSightSheet): boolean {
  return cpredDrawnWeapons(sheet).some((row) => row.nightSightOn === true);
}

/**
 * Zmysły figury z tą kartą: chrom w oku i noktowizor broni w rękach. Most
 * `readSheetSenses` (serwer) woła to dla każdej karty na ciemnej scenie.
 */
export function cpredSheetSenses(
  sheet: CpredChromeSheet & Partial<CpredNightSightSheet>,
): FigureSenses {
  const chrome = cpredChromeSenses(sheet);
  const weapon =
    sheet.weapons !== undefined &&
    cpredSheetWeaponNightSight({
      weapons: sheet.weapons,
      ...(sheet.drawnWeaponRowIds !== undefined
        ? { drawnWeaponRowIds: sheet.drawnWeaponRowIds }
        : {}),
      ...(sheet.container !== undefined ? { container: sheet.container } : {}),
    });
  return { night: chrome.night || weapon, thermal: chrome.thermal };
}
