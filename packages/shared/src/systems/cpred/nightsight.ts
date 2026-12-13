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
 * NPC-e i urządzenia (etap 86, MG 13.12): na ciemnej scenie włączają optykę
 * **same** (`CpredSightUser.auto`), póki MG nie wybierze im trybu z rządka.
 * Kamera, wieżyczka i dron mają noktowizję z góry i żadnej innej optyki
 * (`CpredSightUser.device`).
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

/** Kto patrzy z tej karty (etap 86) — brak pól to postać gracza. */
export interface CpredSightUser {
  /** Figura to kamera, wieżyczka albo dron: noktowizja z góry, nic poza nią. */
  device?: boolean;
  /** Włącza optykę sam: NPC albo urządzenie na ciemnej scenie. */
  auto?: boolean;
}

/**
 * Tryby, na które postać ma czym patrzeć, w kolejności kafla. Zwykłe jest
 * zawsze; `weaponSights` — tryby celowników na broni w rękach — mówi wołający:
 * ma katalog (pasek, serwer) albo czyta flagę z wiersza (zmysły bez katalogu).
 */
export function cpredVisionModesAvailable(
  sheet: CpredChromeSheet,
  weaponSights: readonly CpredScopeSight[],
  user: Pick<CpredSightUser, 'device'> = {},
): CpredVisionMode[] {
  if (user.device) return ['normal', 'night'];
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

/**
 * Tryb, w którym patrzy ta karta (etap 86). Kto włącza optykę sam, a trybu
 * wybranego przez MG nie ma — albo nie ma już czym tak patrzeć — bierze
 * najlepszy: termowizję (zasięg dzienny) przed noktowizją (20 m). Wybrane
 * ręką „zwykłe” (`visionMode: 'normal'`) to wybór, a nie brak wyboru.
 */
export function cpredCurrentVisionMode(
  sheet: { visionMode?: unknown },
  available: readonly CpredVisionMode[],
  user: CpredSightUser = {},
): CpredVisionMode {
  if (!user.auto) return cpredEffectiveVisionMode(cpredStoredVisionMode(sheet), available);
  const chosen = available.find((mode) => mode === sheet.visionMode);
  if (chosen) return chosen;
  return available.includes('thermal')
    ? 'thermal'
    : available.includes('night')
      ? 'night'
      : 'normal';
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
 *
 * NPC i urządzenie na ciemnej scenie (`user`, etap 86) patrzą trybem, który
 * włączyły same, więc celownik nie potrzebuje u nich flagi na wierszu.
 */
export function cpredSeesThroughObscurement(
  sheet: CpredChromeSheet & { visionMode?: unknown },
  row: Pick<CpredWeaponRow, 'sightOn'>,
  fitted: FittedSights,
  user: CpredSightUser = {},
): boolean {
  if (user.auto || user.device) {
    const sights = attachmentSights(fitted);
    const available = cpredVisionModesAvailable(sheet, sights, user);
    const current = cpredCurrentVisionMode(sheet, available, user);
    if (current === 'normal') return false;
    return (
      user.device === true ||
      sights.includes(current) ||
      cpredChromeIgnoresObscurement(sheet, current)
    );
  }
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
 *
 * `scopes` — celowniki broni w rękach z katalogu, dla NPC-a, który włącza
 * optykę sam (etap 86): jego broń flagi `sightOn` jeszcze nie ma.
 */
export function cpredSheetSenses(
  sheet: CpredChromeSheet & Partial<CpredNightSightSheet> & { visionMode?: unknown },
  user: CpredSightUser = {},
  scopes: readonly CpredScopeSight[] = [],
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
  const mode = cpredCurrentVisionMode(
    sheet,
    cpredVisionModesAvailable(sheet, [...weapon, ...scopes], user),
    user,
  );
  return { night: mode === 'night', thermal: mode === 'thermal' };
}
