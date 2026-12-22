import type { RefObject } from 'react';
import type { MapRenderer } from '../../map/MapRenderer.js';
import type { BackgroundLoad } from '../../map/background-load.js';

/**
 * Mapa w ręku haków `MapArea`: renderer (`null` przed startem i po zdjęciu mapy)
 * i to, czy Pixi już stoi — do tej chwili nie ma komu podawać stanu.
 */
export interface MapHandle {
  ref: RefObject<MapRenderer | null>;
  ready: boolean;
}

export interface TokenMenuState {
  tokenId: string;
  x: number;
  y: number;
}

/** Stan `MapArea`, który zmienia sama mapa — settery `useState`, więc stałe. */
export interface MapAreaSetters {
  setBackgroundLoad: (load: BackgroundLoad | null) => void;
  setMenu: (menu: TokenMenuState | null) => void;
  setMarchingTokenId: (tokenId: string | null) => void;
  setWalkPreviewFor: (tokenId: string | null) => void;
  setWalkLearned: (learned: boolean) => void;
}
