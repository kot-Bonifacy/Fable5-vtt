/**
 * Termowizja (etap 75b) — rdzeń VTT, bez systemu gry: każdy system może mieć
 * oko widzące ciepło, a to, *czym* jest figura dla takiego oka, mówi figura,
 * nie karta CP RED.
 *
 * Posiadacz termowizji na ciemnej scenie dostaje **sygnatury**: plamy ciepła
 * figur, które są w zasięgu jego dziennego wzroku i których nie widzi wprost
 * wyłącznie z powodu ciemności. Sygnatura nie mówi, kto to jest — niesie tylko
 * pozycję, rozmiar i ciepło, a jej id jest nieprzezroczysty (serwer skraca id
 * figury z sekretem procesu i kontem widza), więc nie da się jej zestawić
 * z figurami z innych zdarzeń.
 */

import type { TokenGlyph } from './tokens.js';

/** Jak ciepła jest figura dla oka termowizji. */
export type HeatLevel = 'cold' | 'warm' | 'hot';

export const HEAT_LEVELS: readonly HeatLevel[] = ['cold', 'warm', 'hot'];

/** Etykiety menu MG „Ciepło” (`Samo` to `null`). */
export const HEAT_LEVEL_LABELS: Readonly<Record<HeatLevel, string>> = {
  cold: 'Zimna',
  warm: 'Ciepła',
  hot: 'Gorąca',
};

/** Ciepło zapisane przy figurze: poziom, `null` (samo) albo `undefined` (odrzucone). */
export function sanitizeHeatLevel(raw: unknown): HeatLevel | null | undefined {
  if (raw === null) return null;
  return (HEAT_LEVELS as readonly unknown[]).includes(raw) ? (raw as HeatLevel) : undefined;
}

/**
 * Ikony urządzeń, które same z siebie nie grzeją: kamera, mina, czujnik,
 * terminal. Dron, wieżyczka i robot mają silnik albo zasilacz — ciepłe.
 */
const COLD_GLYPHS: ReadonlySet<TokenGlyph> = new Set<TokenGlyph>([
  'camera',
  'mine',
  'sensor',
  'terminal',
]);

/** Ikony małych maszyn — sygnatura mniejsza od człowieka. */
const SMALL_GLYPHS: ReadonlySet<TokenGlyph> = new Set<TokenGlyph>(['drone', 'ground-drone']);

/** Ikony maszyn, które po zniszczeniu są wrakiem: gorącym, potem stygnącym. */
const MACHINE_GLYPHS: ReadonlySet<TokenGlyph> = new Set<TokenGlyph>([
  'drone',
  'ground-drone',
  'turret',
  'robot',
]);

/**
 * Gorące ślady (etap 75c) liczą się w rundach walki — poza walką rund nie
 * ma, a koniec walki czyści `Token.hotUntilRound`.
 *
 * - **Strzał z broni palnej** podgrzewa strzelca do końca następnej rundy.
 * - **Maszyna zniszczona do 0 PW** jest gorącym wrakiem przez trzy kolejne
 *   rundy, przez następne trzy ciepłym, potem zimnym (także poza walką: wrak
 *   bez rund to wrak, który dawno wystygł).
 */
export const SHOT_HOT_ROUNDS = 1;
export const WRECK_HOT_ROUNDS = 3;
export const WRECK_WARM_ROUNDS = 3;

/** Do której rundy strzelec jest gorący po strzale w rundzie `round`. */
export function hotUntilAfterShot(round: number): number {
  return round + SHOT_HOT_ROUNDS;
}

/** Do której rundy wrak jest gorący, gdy maszyna padła w rundzie `round`. */
export function hotUntilAfterWreck(round: number): number {
  return round + WRECK_HOT_ROUNDS;
}

/** Nowy ślad nie skraca starszego, dłuższego (wieżyczka strzela, potem pada). */
export function raiseHotUntil(current: number | null, next: number): number {
  return current === null ? next : Math.max(current, next);
}

/** Maszyna z ikony (dron, dron naziemny, wieżyczka, robot) — tylko ona bywa wrakiem. */
export function isMachineGlyph(glyph: TokenGlyph | null | undefined): boolean {
  return !!glyph && MACHINE_GLYPHS.has(glyph);
}

/** Wrak: maszyna bez Punktów Wytrzymałości. Figura bez PW wrakiem nie jest. */
export function isWreck(token: {
  glyph: TokenGlyph | null | undefined;
  hpCurrent: number | null;
}): boolean {
  return isMachineGlyph(token.glyph) && token.hpCurrent !== null && token.hpCurrent <= 0;
}

/** Co o figurze trzeba wiedzieć, żeby powiedzieć, jak grzeje. */
export interface HeatSubject {
  /** Ustawienie MG (`Token.heat`); `null` — samo. */
  heat: HeatLevel | null;
  glyph?: TokenGlyph | null;
  /** Figura jest pojemnikiem (skrzynia, szafka) — zimna. */
  container?: boolean;
  /** `Token.hotUntilRound` (etap 75c): gorąca do końca tej rundy walki. */
  hotUntilRound?: number | null;
  /** Bieżąca runda walki na scenie; `null` — poza walką. */
  round?: number | null;
  /** Maszyna zniszczona do 0 PW (`isWreck`). */
  wreck?: boolean;
}

/**
 * Ciepło figury. Po kolei:
 *
 * 1. gorący ślad z tej walki (`hotUntilRound` — strzał, świeży wrak) wygrywa
 *    ze wszystkim, także z „Zimną” MG: lufa i płonący wrak grzeją naprawdę;
 * 2. ustawienie MG;
 * 3. wrak — ciepły przez `WRECK_WARM_ROUNDS` rund po gorących, potem zimny;
 * 4. „samo” — z ikony (kamera, mina, czujnik i terminal zimne; dron, wieżyczka
 *    i robot ciepłe) i z tego, czy figura jest pojemnikiem (zimny). Każda inna
 *    figura — z kartą czy bez — to ciało, więc ciepła.
 */
export function heatOfToken(subject: HeatSubject): HeatLevel {
  const round = subject.round ?? null;
  const until = subject.hotUntilRound ?? null;
  // Ile rund po końcu gorącego śladu; `null` — śladu nie ma albo nie ma walki.
  const past = round !== null && until !== null ? round - until : null;
  if (past !== null && past <= 0) return 'hot';
  if (subject.heat) return subject.heat;
  if (subject.wreck) return past !== null && past <= WRECK_WARM_ROUNDS ? 'warm' : 'cold';
  return autoHeatOfToken(subject);
}

/** „Samo” — to, co pokazuje się w nawiasie w menu MG. */
export function autoHeatOfToken(
  subject: Pick<HeatSubject, 'glyph' | 'container'>,
): HeatLevel {
  if (subject.container) return 'cold';
  if (subject.glyph && COLD_GLYPHS.has(subject.glyph)) return 'cold';
  return 'warm';
}

/** Rozmiar plamy: mała maszyna, człowiek, coś wielkiego. */
export type ThermalBlipSize = 'small' | 'medium' | 'large';

/** Rozmiar sygnatury z boku figury w kratkach i jej ikony. */
export function thermalBlipSizeOf(token: {
  size: number;
  glyph?: TokenGlyph | null;
}): ThermalBlipSize {
  if (token.size >= 2) return 'large';
  if (token.glyph && SMALL_GLYPHS.has(token.glyph)) return 'small';
  return 'medium';
}

/**
 * Jedna sygnatura ciepła — tyle, ile mówi termowizja: gdzie (środek figury
 * w pikselach sceny), jak duże i jak ciepłe. Bez nazwy, portretu, naklejek
 * i nastawienia.
 */
export interface ThermalBlip {
  /** Nieprzezroczysty i stały dla tego widza — klient po nim śledzi „?”. */
  id: string;
  x: number;
  y: number;
  size: ThermalBlipSize;
  heat: Exclude<HeatLevel, 'cold'>;
}

/** Ciepło figury, którą widz z termowizją widzi wprost — pod obwódkę podstawki. */
export interface ThermalTokenHeat {
  tokenId: string;
  level: Exclude<HeatLevel, 'cold'>;
}

/**
 * Serwer → klient `thermal:sync`: obraz termowizji jednego widza, celowany
 * w jego gniazdo. Dostaje go wyłącznie gracz, który sam prowadzi figurę
 * z termowizją, na ciemnej scenie Dynamicznej; każdy inny dostaje `null`
 * w zrzucie stanu i żadnego zdarzenia. Puste listy — „termowizja nic nie
 * widzi” (albo widz ją właśnie stracił).
 */
export interface ThermalSyncBroadcast {
  sceneId: string;
  blips: ThermalBlip[];
  heat: ThermalTokenHeat[];
}
