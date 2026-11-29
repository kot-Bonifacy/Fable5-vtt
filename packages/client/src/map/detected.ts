import { tokenCentre, type SceneView, type ThermalBlip, type TokenView } from '@vtt/shared';
import { dispositionOf } from '../disposition.js';

/**
 * Pasek wykrytych (etap 75c) — czerwone ponumerowane kwadraty przy prawej
 * krawędzi mapy, jak w X-COM: jeden na każdą widzianą wrogą figurę i każdą
 * sygnaturę termowizji. Czysta arytmetyka, bez Reacta i Pixi.
 *
 * Pasek ma tylko posiadacz termowizji na ciemnej scenie Dynamicznej — reszta
 * graczy i MG nie (pasek dla wszystkich — `POMYSLY.md`). Wszystko, co tu
 * wchodzi, gracz już dostał: figury, które widzi, i własne sygnatury.
 */

export interface DetectedEntry {
  /** `foe:<id figury>` albo `blip:<id sygnatury>` — klucz Reacta i podświetlenia. */
  key: string;
  kind: 'foe' | 'blip';
  /** Środek celu w pikselach sceny. */
  x: number;
  y: number;
  /** Bok celu w pikselach sceny — pod narożniki podświetlenia. */
  extent: number;
  /** Dymek kwadratu. */
  label: string;
}

/** Bok plamy w kratkach (jak `BLIP_RADIUS` w `ThermalLayer`, z zapasem na aureolę). */
const BLIP_EXTENT: Readonly<Record<ThermalBlip['size'], number>> = {
  small: 0.7,
  medium: 1,
  large: 2,
};

export function detectedEntries(input: {
  isGm: boolean;
  scene: Pick<SceneView, 'id' | 'visibility' | 'dark' | 'grid'> | null;
  tokens: readonly TokenView[];
  blips: readonly ThermalBlip[];
}): DetectedEntry[] | null {
  const { isGm, scene } = input;
  if (isGm || !scene || scene.visibility !== 'dynamic' || !scene.dark) return null;
  const onScene = input.tokens.filter((token) => token.sceneId === scene.id);
  // `senses` dostaje tylko ten, kto figurę prowadzi — to są oczy paska.
  const watchers = onScene
    .filter((token) => token.senses?.thermal === true)
    .map((token) => tokenCentre(token, scene));
  if (watchers.length === 0) return null;

  const grid = scene.grid.sizePx;
  const entries: DetectedEntry[] = [];
  for (const token of onScene) {
    if (token.hidden || token.ownerId !== null) continue;
    if (dispositionOf(token) !== 'hostile') continue;
    const centre = tokenCentre(token, scene);
    entries.push({
      key: `foe:${token.id}`,
      kind: 'foe',
      x: centre.x,
      y: centre.y,
      extent: token.size * grid,
      label: token.name.trim() ? `Wróg: ${token.name}` : 'Wróg',
    });
  }
  for (const blip of input.blips) {
    entries.push({
      key: `blip:${blip.id}`,
      kind: 'blip',
      x: blip.x,
      y: blip.y,
      extent: BLIP_EXTENT[blip.size] * grid,
      label: blip.heat === 'hot' ? 'Sygnatura ciepła — gorąca' : 'Sygnatura ciepła',
    });
  }
  // Najbliższy pierwszy, jak w X-COM: „1” to zawsze to, co stoi najbliżej oczu.
  const distance = (entry: DetectedEntry) =>
    Math.min(...watchers.map((eye) => Math.hypot(entry.x - eye.x, entry.y - eye.y)));
  return entries
    .map((entry) => ({ entry, d: distance(entry) }))
    .sort((a, b) => a.d - b.d || a.entry.key.localeCompare(b.entry.key))
    .map(({ entry }) => entry);
}
