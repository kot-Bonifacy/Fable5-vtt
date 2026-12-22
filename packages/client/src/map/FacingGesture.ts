import { type FederatedPointerEvent, Graphics } from 'pixi.js';
import { facingFromDelta, type ScenePoint } from '@vtt/shared';
import type { MapBoard } from './map-board.js';
import { NOSE_GAP, noseLength, nosePolygon } from './token-ring.js';
import type { TokenNode } from './TokenNode.js';

/** Obrót figury za grot i pogrubiona obwódka figury prowadzonej. */
export class FacingGesture {
  /** Kierunek figury obracanej właśnie z belki (10.12) — wygrywa z serwerowym. */
  readonly heldFacings = new Map<string, number>();
  /**
   * The third ring — „this figure obeys my clicks" (stage 16e).
   *
   * On the overlay rather than on the token, and that is not a layering
   * preference: a token draws itself in **world** pixels, and a table looks at a
   * 4096 px map at about a fifth of scale, where a two-pixel ring is half a
   * screen pixel of nothing. Overlay strokes are multiplied by `overlayScale()`,
   * so this one is the same weight at every zoom — the treatment the ruler and
   * the route already get, for the same reason.
   */
  readonly selectGraphics = new Graphics();
  /**
   * The rotation knob on the selection ring (stage 27j), while it is being
   * dragged. Null the rest of the time — the knob is drawn regardless, it is
   * only *grabbed* rarely.
   */
  rotating: {
    tokenId: string;
    facing: number;
    /** Gdzie na ekranie złapano grot — obrót zaczyna się dopiero za progiem (#36). */
    from: { x: number; y: number };
    /** Czy ręka ruszyła się ponad próg kliknięcia `pixi-viewport`. */
    moved: boolean;
    /** Figura pod grotem — dostaje klik, gdy obrotu nie było (83f). */
    under: TokenNode | null;
  } | null = null;

  constructor(private readonly map: MapBoard) {}

  /**
   * Draws the selection ring around the steered figure, in screen-constant
   * weight. Dashed, so it cannot be mistaken for the solid owner ring under it
   * or the amber turn halo outside it — on a token that is yours, selected and
   * acting, all three have to be readable at once.
   */
  drawSelectionRing(): void {
    this.selectGraphics.clear();
    const scene = this.map.scene;
    const node = this.map.selection.selectedTokenId
      ? this.map.tokenNodes.get(this.map.selection.selectedTokenId)
      : undefined;
    if (!scene || !node || node.destroyed) return;
    const half = (node.token.size * scene.grid.sizePx) / 2;
    const k = this.map.overlayScale();
    // Grubość rośnie ze zbliżeniem, ale nie w nieskończoność: przy stole żeton
    // ma kilkanaście pikseli ekranu, więc kreska liczona w pikselach świata
    // znika — a kreska liczona wyłącznie w pikselach ekranu pożarłaby przy
    // oddaleniu cały portret. Sufit to ułamek samej figury, więc obwódka
    // zostaje **obwódką** na każdym zoomie.
    const extent = node.token.size * scene.grid.sizePx;
    // Od 03.10 (#71) obwódka figury z PW ma szerokość paska, więc pogrubienie
    // liczy się od niej, a sufit nigdy nie schodzi poniżej samej obwódki.
    const ring = node.ownerRingWidth;
    const width = Math.min(Math.max(ring * 1.8, 3.5 * k), Math.max(extent * 0.14, ring * 1.25));
    const centre = { x: node.x + half, y: node.y + half };
    const radius = node.ownerRingRadius;
    // Ciemna koszulka po obu stronach, jak pod obrączką PW: pogrubiona obwódka
    // leży wprost na rysunku mapy, a ten bywa i czarny, i piaskowy.
    this.selectGraphics
      .circle(centre.x, centre.y, radius)
      .stroke({ color: 0x05070d, width: width + 2 * k, alpha: 0.55 })
      .circle(centre.x, centre.y, radius)
      .stroke({ color: node.ownerRingTint, width, alpha: 1 });

    // Uchwyt obrotu (27j) to od 26.09 **sam grot** (zlecenie MG): najpierw
    // zniknął biały patyk od środka figury, który przecinał portret, potem
    // kropka na czubku grotu — „niepotrzebna", bo grot i tak mówi, gdzie
    // chwycić. Rysuje się tu tylko to, czego figura sama nie pokazuje: blady,
    // pusty zarys grotu u góry, gdy nikt jej jeszcze nie obrócił — inaczej nie
    // byłoby widać, że obrócić ją w ogóle można.
    if (node.facing !== null || this.rotating !== null) return;
    if (this.map.movableTokens.get(node.tokenId) === false) return;
    if (this.map.operatedTokens.has(node.tokenId)) return;
    const hint = nosePolygon(
      centre.x,
      centre.y,
      -Math.PI / 2,
      Math.max(half, node.outerRadius) + NOSE_GAP,
      extent,
    );
    this.selectGraphics
      .poly(hint)
      .fill({ color: node.ownerRingTint, alpha: 0.18 })
      .poly(hint)
      .stroke({
        color: node.ownerRingTint,
        width: Math.max(1.5 * k, extent * 0.025),
        alpha: 0.8,
        join: 'round',
      });
  }

  /**
   * Where the rotation knob sits right now, or null when there is nothing to
   * turn. Pointing „up" when the figure has never been turned, so the handle is
   * always somewhere the hand can find it rather than nowhere at all.
   */
  private facingKnob(): (ScenePoint & { centre: ScenePoint; reach: number }) | null {
    const scene = this.map.scene;
    const node = this.map.selection.selectedTokenId
      ? this.map.tokenNodes.get(this.map.selection.selectedTokenId)
      : undefined;
    if (!scene || !node || node.destroyed) return null;
    if (this.map.movableTokens.get(node.tokenId) === false) return null;
    // Kamerę przejętą w Sieci obracają „W lewo” / „W prawo” z belki, nie uchwyt.
    if (this.map.operatedTokens.has(node.tokenId)) return null;
    const half = (node.token.size * scene.grid.sizePx) / 2;
    const k = this.map.overlayScale();
    const centre = { x: node.x + half, y: node.y + half };
    // Od 26.09 uchwytem jest sam grot, więc punkt chwytu leży w połowie jego
    // długości. Ale grot liczy się w pikselach świata i przy oddaleniu ma kilka
    // pikseli ekranu — cel chwytu (`reach`, w pikselach ekranu 10) wystaje wtedy
    // poza narysowany grot na zewnątrz, **nie do środka**: strefa chwytu wpuszczona
    // w figurę zabierałaby przeciąganie figury za jej brzeg.
    const outer = Math.max(half, node.outerRadius);
    const tip = noseLength(half * 2);
    const reach = Math.max(10 * k, tip * 0.6);
    const distance = Math.max(outer + NOSE_GAP + tip / 2, outer + reach * 0.8);
    const angle = (((this.rotating?.facing ?? node.facing ?? 0) - 90) * Math.PI) / 180;
    return {
      x: centre.x + Math.cos(angle) * distance,
      y: centre.y + Math.sin(angle) * distance,
      centre,
      reach,
    };
  }

  /** Did this click land on the rotation knob? Starts the turn if it did. */
  grabFacingKnob(
    point: ScenePoint,
    screen: { x: number; y: number },
    under: TokenNode | null = null,
  ): boolean {
    const knob = this.facingKnob();
    const node = this.map.selection.selectedTokenId
      ? this.map.tokenNodes.get(this.map.selection.selectedTokenId)
      : undefined;
    if (!knob || !node) return false;
    if (Math.hypot(point.x - knob.x, point.y - knob.y) > knob.reach) return false;
    this.rotating = {
      tokenId: node.tokenId,
      facing: node.facing ?? 0,
      from: { x: screen.x, y: screen.y },
      moved: false,
      under,
    };
    this.map.viewport?.plugins.pause('drag');
    this.map.app.stage.eventMode = 'static';
    this.map.app.stage.on('pointermove', this.onRotateMove);
    this.map.app.stage.on('pointerup', this.onRotateEnd);
    this.map.app.stage.on('pointerupoutside', this.onRotateEnd);
    this.drawSelectionRing();
    return true;
  }

  private readonly onRotateMove = (event: FederatedPointerEvent): void => {
    const rotating = this.rotating;
    const viewport = this.map.viewport;
    const knob = this.facingKnob();
    if (!rotating || !viewport || !knob) return;
    // Obrót zaczyna się dopiero za progiem kliknięcia (#36): przy oddalonej
    // kamerze strefa chwytu sięga środka sąsiedniego pola, a klik tam znaczy
    // „idź", nie „obróć o 0°".
    if (!rotating.moved) {
      const dx = event.global.x - rotating.from.x;
      const dy = event.global.y - rotating.from.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < viewport.threshold) return;
      rotating.moved = true;
    }
    const world = viewport.toWorld(event.global.x, event.global.y);
    const facing = facingFromDelta(world.x - knob.centre.x, world.y - knob.centre.y);
    if (facing === null || facing === rotating.facing) return;
    rotating.facing = facing;
    // Turned locally first, reported on release: a figure that waited for the
    // server on every degree would lag a hand that is drawing a circle.
    this.map.tokenNodes.get(rotating.tokenId)?.showFacing(facing);
    this.drawSelectionRing();
  };

  /**
   * Puts a figure's nose back where the store has it — the undo of a refused
   * turn. The local angle outranks the store's by design (see `TokenNode`), so
   * a rejection has to say so out loud rather than wait for a sync.
   */
  showTokenFacing(tokenId: string, facing: number | null): void {
    if (this.map.destroyed) return;
    this.map.tokenNodes.get(tokenId)?.showFacing(facing);
    this.drawSelectionRing();
  }

  /**
   * Obrót figury z belki, zanim serwer go potwierdzi (10.12): grot kamery
   * kręci się co klatkę, a kroki serwera, które przychodzą w trakcie, nie
   * cofają go do tyłu. Null — figura wraca do kierunku ze sklepu.
   */
  holdTokenFacing(tokenId: string, facing: number | null): void {
    if (this.map.destroyed) return;
    const node = this.map.tokenNodes.get(tokenId);
    if (facing === null) {
      this.heldFacings.delete(tokenId);
      node?.showFacing(node.token.facing ?? null);
    } else {
      this.heldFacings.set(tokenId, facing);
      node?.showFacing(facing);
    }
    this.drawSelectionRing();
  }

  private readonly onRotateEnd = (): void => {
    const rotating = this.rotating;
    this.rotating = null;
    this.map.app.stage.off('pointermove', this.onRotateMove);
    this.map.app.stage.off('pointerup', this.onRotateEnd);
    this.map.app.stage.off('pointerupoutside', this.onRotateEnd);
    this.map.viewport?.plugins.resume('drag');
    this.drawSelectionRing();
    this.map.walkPreview.drawWalkPreview();
    // Chwyt bez ruchu nie był obrotem, tylko kliknięciem w pole pod grotem
    // (#36) — `clicked` z `pixi-viewport` ma przejść jak każdy inny klik w mapę.
    // Figura pod grotem dostaje ten klik tak samo (83f): pies przy nodze patrzy na
    // pana, więc jego grot leżał na środku figury pana i klik jej nie brał.
    if (!rotating?.moved) {
      const under = rotating?.under;
      if (under && !under.destroyed && under.tokenId !== rotating.tokenId) {
        this.map.tokenDrag.clickFigure(under, rotating.from.x, rotating.from.y);
      }
      return;
    }
    // The release of a turn is not an order to walk — the same guard a token
    // drag needs, and for the same reason: `pixi-viewport` still calls a short
    // gesture a click on the map underneath it.
    this.map.pointer.dragEndedAt = performance.now();
    this.map.events.onTokenFacing?.(rotating.tokenId, rotating.facing);
  };
}
