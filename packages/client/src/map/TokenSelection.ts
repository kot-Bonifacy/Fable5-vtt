import { Graphics } from 'pixi.js';
import type { ScenePoint } from '@vtt/shared';
import { type DragSpan, spanAt, spanRect } from './drag-span.js';
import { DRAG_THRESHOLD_PX } from './gesture-limits.js';
import type { MapBoard } from './map-board.js';
import { reportsSelection, type SelectionChange } from './selection-change.js';
import type { TokenNode } from './TokenNode.js';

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
  private marquee: DragSpan | null = null;

  constructor(private readonly map: MapBoard) {}

  /** Węzeł prowadzonej figury — może być już zniszczony, gdy zdejmuje się scenę. */
  get node(): TokenNode | undefined {
    return this.selectedTokenId ? this.map.tokenNodes.get(this.selectedTokenId) : undefined;
  }

  beginMarquee(point: ScenePoint): void {
    this.marquee = spanAt(point);
    this.map.pausePan();
    this.drawGroupRings();
  }

  /** Róg ramki idzie za kursorem; `false`, gdy nikt jej nie ciągnie. */
  moveMarquee(point: ScenePoint): boolean {
    if (!this.marquee) return false;
    this.marquee.end = point;
    this.drawGroupRings();
    return true;
  }

  /** Przycisk puszczony; `false`, gdy nikt nie ciągnął ramki. */
  releaseMarquee(): boolean {
    const marquee = this.marquee;
    if (!marquee) return false;
    const { width, height } = spanRect(marquee);
    const dragged = width >= DRAG_THRESHOLD_PX || height >= DRAG_THRESHOLD_PX;
    const picked = dragged ? this.tokensInMarquee(marquee) : null;
    this.marquee = null;
    this.map.resumePan();
    this.drawGroupRings();
    // Gest, który nie ruszył się z miejsca, **nie jest ramką** — to zwykły
    // `Shift`+klik, czyli załamanie trasy marszu z 16e, i `clicked` zaraz
    // je dołoży. Bez tego progu każde takie kliknięcie zdejmowałoby przy
    // okazji zaznaczenie grupowe.
    //
    // Pusta ramka też coś znaczy: „nie ci" — zdejmuje zaznaczenie, zamiast
    // zostawiać pod spodem poprzednie sześć figur.
    if (picked !== null) this.map.events.onGroupSelect?.(picked);
    return true;
  }

  /** Figura znika z mapy — wypada też z obu zaznaczeń. */
  forget(tokenId: string): void {
    if (this.selectedTokenId === tokenId) this.setSelection(null, 'gone');
    // Inaczej operacja grupowa próbowałaby ruszyć nieistniejący żeton.
    if (this.groupTokenIds.includes(tokenId)) {
      this.groupTokenIds = this.groupTokenIds.filter((entry) => entry !== tokenId);
    }
  }

  /** Zmiana sceny: obwódki wskazywałyby figury, których nie ma. */
  clearGroup(): void {
    this.groupTokenIds = [];
    this.marquee = null;
    this.drawGroupRings();
  }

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
    const { x, y, width, height } = spanRect(marquee);
    this.groupGraphics
      .rect(x, y, width, height)
      .fill({ color: GROUP_RING_COLOR, alpha: 0.12 })
      .rect(x, y, width, height)
      .stroke({ color: GROUP_RING_COLOR, width: 2 * k, alpha: 0.9 });
  }

  /** Figury, które stanęły w ramce — tylko te, którymi ten widz może sterować. */
  private tokensInMarquee(marquee: DragSpan): string[] {
    const scene = this.map.scene;
    if (!scene) return [];
    const { x: left, y: top, width, height } = spanRect(marquee);
    const right = left + width;
    const bottom = top + height;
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
