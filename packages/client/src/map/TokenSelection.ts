import { Graphics } from 'pixi.js';
import type { ScenePoint } from '@vtt/shared';
import type { MapBoard } from './map-board.js';
import { reportsSelection, type SelectionChange } from './selection-change.js';

/**
 * Barwa zaznaczenia grupowego i ramki, którą się je bierze (etap 35).
 *
 * Niebieska, bo pozostałe kolory na figurze są zajęte: obwódka właściciela to
 * „czyja to figura" (a od 12.09 także „którą prowadzę" — pogrubiona), bursztyn
 * to tura i uchwyt obrotu, szarość i czerwień to metry ruchu. Ta sama
 * barwa dla obwódki i dla ramki jest celowa — ramka mówi „to zaraz będzie
 * zaznaczone", więc mówi to kolorem zaznaczenia.
 */
export const GROUP_RING_COLOR = 0x60a5fa;

/** Która figura słucha kliknięć, które są zaznaczone razem i ramka, która je bierze. */
export class TokenSelection {
  /** The token this viewer steers (stage 16e); mirrors `selectionStore`. */
  selectedTokenId: string | null = null;
  /**
   * Zaznaczenie wielu figur i ramka, którą się je bierze (etap 35).
   *
   * Osobne `Graphics` obok pierścienia sterowanej figury, bo to są dwie różne
   * rzeczy naraz: jedna figura jest **prowadzona** (biały pierścień z gałką
   * obrotu), a sześć jest **zaznaczonych** (niebieskie obwódki). Sterowana
   * figura należy do grupy, więc na niej świecą obie — i tak ma być, bo
   * kliknięcie w podłogę wyśle w drogę właśnie ją.
   */
  readonly groupGraphics = new Graphics();
  /** Figury zaznaczone grupowo — lustro `selectionStore.groupIds`. */
  groupTokenIds: string[] = [];
  /** Ciągnięta ramka w pikselach sceny; null, gdy nikt nie ciągnie. */
  marquee: { start: ScenePoint; end: ScenePoint } | null = null;

  constructor(private readonly map: MapBoard) {}

  /**
   * The token this viewer steers (stage 16e). Only ever a token they may move —
   * the caller decides that, because „may I move this?" is an ownership
   * question and this file does not know who is logged in.
   */
  setSelection(tokenId: string | null, reason: SelectionChange = 'pick'): void {
    if (this.map.destroyed) return;
    // The rail outlives the selection, so the same figure is sometimes still
    // news to the store — which cases, and why: `reportsSelection`.
    const previous = this.selectedTokenId;
    if (previous !== tokenId) this.applySelection(tokenId);
    if (reportsSelection(previous, tokenId, reason))
      this.map.events.onSelectionChange?.(tokenId, reason);
  }

  /**
   * Wyrównuje pierścień do figury, którą store **już** uznał za prowadzoną
   * (etap 35) — bez zgłaszania zmiany z powrotem.
   *
   * Potrzebne dokładnie w jednym miejscu i z jednego powodu: zaznaczenie
   * grupowe wybiera kotwicę **w store**, bo tylko on wie, co ostatecznie
   * wyszło z `Shift`+kliknięcia. Gdyby wyrównanie szło przez `setSelection`,
   * odesłałoby `onSelectionChange` → `select(anchor)` → a ten świadomie zeruje
   * grupę (patrz `selectionStore`), czyli ramka kasowałaby sama siebie.
   *
   * Znalezione przy oględzinach 05.09: po ramce lewy panel opisywał kotwicę,
   * a mapa nie miała pierścienia i klik w podłogę nikogo nie wysyłał w drogę.
   */
  syncSteering(tokenId: string | null): void {
    if (this.map.destroyed || this.selectedTokenId === tokenId) return;
    this.applySelection(tokenId);
  }

  /** Wspólny środek obu dróg: co się dzieje z mapą, gdy zmienia się prowadzona figura. */
  private applySelection(tokenId: string | null): void {
    this.selectedTokenId = tokenId;
    this.map.walkPreview.walkWaypoints = [];
    this.map.walkPreview.walkTarget = null;
    this.map.walkPreview.walkHover = null;
    // The reticle belongs to whoever was doing the aiming; a new figure has
    // not raised a weapon yet.
    this.map.aim.clearAim();
    this.map.facing.drawSelectionRing();
    // Narożniki trwałego celu idą za prowadzoną figurą (etap 50c).
    this.map.aim.drawAimReticle();
    this.map.walkPreview.drawWalkPreview();
    this.map.walkPreview.updateReach();
    this.map.tools.applyMapCursor();
  }

  /**
   * Które figury są zaznaczone grupowo (etap 35) — lustro `selectionStore`.
   *
   * Renderer tego stanu **nie tworzy**: ramka i `Shift`+klik zgłaszają się
   * callbackiem, store rozstrzyga, a tutaj wraca gotowa lista. Ten sam układ,
   * co przy pojedynczym zaznaczeniu — dzięki niemu `Ctrl+A` z klawiatury i
   * ramka z myszy dochodzą do tego samego miejsca jedną drogą.
   */
  setGroupSelection(tokenIds: readonly string[]): void {
    if (this.map.destroyed) return;
    this.groupTokenIds = [...tokenIds];
    this.drawGroupRings();
  }

  /**
   * `Ctrl+A`: bierze wszystkie figury, którymi ten widz może sterować.
   *
   * Ten sam filtr, którym sieje ramka (`movableTokens`), i to jest cały powód,
   * dla którego mieszka tutaj, a nie w `MapArea`: dwie listy „co wolno wziąć"
   * rozjechałyby się przy pierwszej zmianie reguł własności.
   */
  selectAllSteerable(): void {
    if (this.map.destroyed) return;
    const picked: string[] = [];
    for (const [id, node] of this.map.tokenNodes) {
      if (node.destroyed) continue;
      if (this.map.movableTokens.get(id) === false) continue;
      picked.push(id);
    }
    this.map.events.onGroupSelect?.(picked);
  }

  /**
   * Obwódki zaznaczonych figur i ramka, którą się je bierze.
   *
   * Ciągła i niebieska, w odróżnieniu od białej przerywanej wokół figury
   * **prowadzonej**: na tej jednej, która jest jednym i drugim, obie muszą dać
   * się odczytać naraz — dokładnie tak, jak pierścień właściciela i bursztynowa
   * poświata tury czytają się obok siebie od 27h.
   */
  drawGroupRings(): void {
    this.groupGraphics.clear();
    const scene = this.map.scene;
    if (!scene) return;
    const k = this.map.overlayScale();
    for (const id of this.groupTokenIds) {
      const node = this.map.tokenNodes.get(id);
      if (!node || node.destroyed) continue;
      const half = (node.token.size * scene.grid.sizePx) / 2;
      // Poza oprawą figury, jak obrączka zaznaczenia (12.09) — `half` przestało
      // być brzegiem żetonu, odkąd pasek życia leży na zewnątrz portretu.
      this.groupGraphics
        .circle(node.x + half, node.y + half, Math.max(half, node.outerRadius) + 8 * k)
        .stroke({ color: GROUP_RING_COLOR, width: 3 * k, alpha: 0.9 });
    }
    const marquee = this.marquee;
    if (!marquee) return;
    const x = Math.min(marquee.start.x, marquee.end.x);
    const y = Math.min(marquee.start.y, marquee.end.y);
    const width = Math.abs(marquee.end.x - marquee.start.x);
    const height = Math.abs(marquee.end.y - marquee.start.y);
    this.groupGraphics
      .rect(x, y, width, height)
      .fill({ color: GROUP_RING_COLOR, alpha: 0.12 })
      .rect(x, y, width, height)
      .stroke({ color: GROUP_RING_COLOR, width: 2 * k, alpha: 0.9 });
  }

  /** Figury, które stanęły w ramce — tylko te, którymi ten widz może sterować. */
  tokensInMarquee(): string[] {
    const scene = this.map.scene;
    const marquee = this.marquee;
    if (!scene || !marquee) return [];
    const left = Math.min(marquee.start.x, marquee.end.x);
    const right = Math.max(marquee.start.x, marquee.end.x);
    const top = Math.min(marquee.start.y, marquee.end.y);
    const bottom = Math.max(marquee.start.y, marquee.end.y);
    const picked: string[] = [];
    for (const [id, node] of this.map.tokenNodes) {
      if (node.destroyed) continue;
      // Filtr, na którym stoi całe „gracz dostaje pod kontrolę wyłącznie swoje
      // figury": ramka nie bierze niczego, czego ten widz i tak nie ruszy.
      if (this.map.movableTokens.get(id) === false) continue;
      const extent = node.token.size * scene.grid.sizePx;
      // Przecięcie, nie zawieranie: ganger dwa razy większy od ramki ma się
      // złapać, a przy zoomie stołu trafienie w całą figurę bywa trudne.
      if (node.x > right || node.x + extent < left) continue;
      if (node.y > bottom || node.y + extent < top) continue;
      picked.push(id);
    }
    return picked;
  }
}
