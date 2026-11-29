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

/** Co o figurze trzeba wiedzieć, żeby powiedzieć, jak grzeje. */
export interface HeatSubject {
  /** Ustawienie MG (`Token.heat`); `null` — samo. */
  heat: HeatLevel | null;
  glyph?: TokenGlyph | null;
  /** Figura jest pojemnikiem (skrzynia, szafka) — zimna. */
  container?: boolean;
}

/**
 * Ciepło figury: ustawienie MG albo „samo” — z ikony (kamera, mina, czujnik
 * i terminal zimne; dron, wieżyczka i robot ciepłe) i z tego, czy figura jest
 * pojemnikiem (zimny). Każda inna figura — z kartą czy bez — to ciało, więc
 * ciepła. Gorąca bywa tylko z ręki MG (i od etapu 75c po strzale).
 */
export function heatOfToken(subject: HeatSubject): HeatLevel {
  if (subject.heat) return subject.heat;
  return autoHeatOfToken(subject);
}

/** „Samo” — to, co pokazuje się w nawiasie w menu MG. */
export function autoHeatOfToken(subject: Omit<HeatSubject, 'heat'>): HeatLevel {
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
