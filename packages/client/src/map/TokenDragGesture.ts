import { type FederatedPointerEvent, Graphics, Text } from 'pixi.js';
import {
  clampTokenPosition,
  facingFromDelta,
  formatMetres,
  polylineMetres,
  type ScenePoint,
  snapTokenPosition,
  TOKEN_PATH_MAX_POINTS,
  type TokenSnapScene,
} from '@vtt/shared';
import { DOUBLE_CLICK_MS, DRAG_THRESHOLD_PX } from './gesture-limits.js';
import type { MapBoard } from './map-board.js';
import { PLAYER_MOVE_STOP_NOTE } from './player-move.js';
import type { TokenNode } from './TokenNode.js';
import { GROUP_RING_COLOR } from './TokenSelection.js';

/**
 * Co gracz słyszy przy „Ruch graczy: Stop" (12.09, etap 45).
 *
 * To samo zdanie pada z trzech miejsc — kursor „nie wolno" nad mapą, klik
 * w podłogę i chwyt za figurę — i z odmowy serwera `MOVE_LOCKED`, więc mieszka
 * w jednej stałej w `player-move.ts`.
 */
const MOVE_LOCKED_NOTE = PLAYER_MOVE_STOP_NOTE;
/** Gracz chwycił figurę i pociągnął (etap 52): figury się nie przeciąga. */
const DRAG_REFUSED_NOTE =
  'Figury nie przeciągasz — zaznacz ją i kliknij miejsce, do którego ma iść.';

interface DragState {
  node: TokenNode;
  /** World-space offset between the pointer and the token's top-left. */
  grabDx: number;
  grabDy: number;
  startGlobalX: number;
  startGlobalY: number;
  moved: boolean;
  lastX: number;
  lastY: number;
  /**
   * The route the hand actually took, as token top-left positions (stage 14c).
   * The server charges movement by this path's length, so it is collected from
   * every pointer event rather than from the throttled network frames.
   */
  path: ScenePoint[];
  /** How far apart two samples must be to be worth keeping, in world px. */
  sampleGap: number;
}

/** Klik, przeciągnięcie i klonowanie figury ręką. */
export class TokenDragGesture {
  /** The reach circle and the trail of a drag in progress (stage 14c). */
  readonly moveGraphics = new Graphics();
  private moveText: Text | null = null;
  drag: DragState | null = null;
  /**
   * Czy ten widz ma na tej mapie związane ręce („Ruch graczy: Stop", 12.09,
   * etap 45).
   *
   * Prawdę rozstrzyga serwer przy `token:move` (`MOVE_LOCKED`) — tutaj chodzi
   * o to, żeby figura nie ruszyła się nawet na chwilę i nie wracała skokiem
   * z odmowy. MG nie jest tym związany nigdy.
   */
  private get moveLocked(): boolean {
    return !this.map.viewerIsGm && this.map.scene?.playerMove === 'stop';
  }
  /**
   * Kiedy ostatnio powiedziano temu graczowi, że mapa jest zamknięta.
   *
   * Zdanie pada raz na chwyt, nie raz na klatkę: `onDragMove` leci
   * kilkadziesiąt razy na sekundę, a czat z sześćdziesięcioma kopiami tego
   * samego zdania byłby gorszy niż brak wyjaśnienia.
   */
  private moveLockNotedAt = 0;
  /** Kiedy ostatnio powiedziano graczowi, że figury się nie przeciąga (etap 52). */
  private dragRefusedNotedAt = 0;
  /**
   * Czy ruch grupowy jest w tej chwili dozwolony (etap 35, rozstrzygnięcie MG).
   *
   * Poza walką tak, **w walce nie**: budżet metrów z 14c jest per figura, więc
   * grupowe przeciągnięcie byłoby jedyną drogą omijającą ekonomię ruchu. Pyta
   * o to `MapArea`, bo to ona wie, czy walka trwa — renderer zna tylko odpowiedź.
   */
  private groupDragAllowed = true;
  /**
   * Reszta grupy jadąca za przeciąganą figurą: węzeł i jego przesunięcie
   * względem niej w chwili chwytu. Null, gdy jedzie sama.
   */
  groupDrag: { node: TokenNode; dx: number; dy: number }[] | null = null;
  /**
   * Alt+przeciągnięcie: gest, który zamiast przesunąć figurę, postawi jej kopię.
   *
   * Własny stan, a nie flaga w `drag`, i to jest istota rzeczy: przy klonowaniu
   * **oryginał się nie rusza**. Gdyby gest szedł zwykłą drogą przeciągania, do
   * serwera poleciałaby seria `token:move` figury, która ma stać w miejscu —
   * a kopia i tak powstałaby dopiero na puszczeniu przycisku.
   */
  cloneDrag: {
    node: TokenNode;
    grabDx: number;
    grabDy: number;
    startGlobalX: number;
    startGlobalY: number;
    moved: boolean;
    at: ScenePoint;
  } | null = null;

  constructor(private readonly map: MapBoard) {}

  /** Figura znika z mapy — chwyt puszcza ją bez zapisu. */
  forget(node: TokenNode): void {
    if (this.drag?.node === node) this.endDrag(false);
    if (this.cloneDrag?.node === node) this.onCloneEnd();
  }

  /** Zmiana sceny: chwyt puszcza to, co trzyma. */
  clear(): void {
    if (this.drag) this.endDrag(false);
    if (this.cloneDrag) this.onCloneEnd();
  }

  /** Metres of the drag in progress, or null when nothing is being dragged. */
  private draggedMetres(): number | null {
    const drag = this.drag;
    const scene = this.map.scene;
    if (!drag || !drag.moved || !scene) return null;
    const half = (drag.node.token.size * scene.grid.sizePx) / 2;
    const centres = [...drag.path, { x: drag.lastX, y: drag.lastY }].map((point) => ({
      x: point.x + half,
      y: point.y + half,
    }));
    return polylineMetres(centres, scene);
  }

  /**
   * Paints the reach circle and, while a token is dragged, the ground it has
   * covered — as boot prints, with a running metre count beside the hand.
   *
   * The prints go red the moment the route costs more than the tracker says is
   * left: the drop would snap back, and finding that out before letting go is
   * the difference between a budget and a trap. Until 12.09 that was a line
   * that went red **end to end**, so it said „too far" without saying where —
   * the boundary between grey and red prints is the same warning with the
   * answer the GM asked for in it („jak daleko dojdzie jego postać w danej
   * turze"), and it costs no extra ink.
   */
  drawMoveOverlay(): void {
    this.moveGraphics.clear();
    this.moveText?.destroy();
    this.moveText = null;
    const scene = this.map.scene;
    const allowance = this.map.planner.moveAllowance;
    if (!scene) return;

    const k = this.map.overlayScale();
    const drag = this.drag;
    const metres = this.draggedMetres();
    const perMetre = scene.grid.sizePx / (scene.metersPerSquare || 2);
    const factor = allowance && allowance.costFactor > 0 ? allowance.costFactor : 1;
    const spent = metres === null ? 0 : metres * factor;
    const over = allowance !== null && spent > allowance.metresLeft + 0.05;

    // The reach circle sits on the token that owns the budget — while it is
    // being dragged, on the position it is being dragged *from*, because that
    // is where the metres are measured from. Only when `showReach` says so.
    if (allowance?.showReach && allowance.metresLeft > 0) {
      const node = this.map.tokenNodes.get(allowance.tokenId);
      if (node) {
        const origin =
          drag?.node === node
            ? { x: drag.path[0]?.x ?? node.x, y: drag.path[0]?.y ?? node.y }
            : { x: node.x, y: node.y };
        const half = (node.token.size * scene.grid.sizePx) / 2;
        const radius = (allowance.metresLeft / factor) * perMetre;
        this.moveGraphics
          .circle(origin.x + half, origin.y + half, radius)
          .stroke({ color: 0x4ade80, width: 1.5 * k, alpha: 0.5 });
      }
    }

    if (!drag || metres === null) {
      // Marsz trzyma tę samą pulę odcisków i jest z ciągnięciem rozłączny
      // (klik w cokolwiek zatrzymuje idącą figurę) — ale ten rysunek odświeża
      // się też **w trakcie** marszu, ilekroć tracker przyśle nowy budżet.
      // Bez tego warunku ślad idącej figury migałby raz na taką przesyłkę.
      if (!this.map.marching.march) this.map.prints.trailPrints.hide();
      return;
    }
    const half = (drag.node.token.size * scene.grid.sizePx) / 2;
    this.map.prints.drawWalkedTrail(
      this.map.prints.trailPrints,
      this.moveGraphics,
      [...drag.path, { x: drag.lastX, y: drag.lastY }],
      scene,
      half,
      allowance && allowance.metresLeft >= 0 ? allowance.metresLeft / factor : null,
      1,
    );

    const label = new Text({
      text:
        allowance === null
          ? formatMetres(metres)
          : `${formatMetres(spent)} / ${formatMetres(allowance.metresLeft)}`,
      style: {
        fontFamily: 'system-ui, sans-serif',
        fontSize: 18,
        fill: over ? 0xfca5a5 : 0xbbf7d0,
        stroke: { color: 0x0b1220, width: 4 },
      },
    });
    label.scale.set(k);
    label.position.set(drag.lastX + half + 12 * k, drag.lastY + half - 30 * k);
    this.map.overlayLayer.addChild(label);
    this.moveText = label;
  }

  /** Czy wolno teraz ciągnąć całą grupę naraz (poza walką tak, w walce nie). */
  setGroupDragAllowed(allowed: boolean): void {
    this.groupDragAllowed = allowed;
  }

  /** Zdanie „figurę prowadzi się klikiem", najwyżej raz na kilka sekund (etap 52). */
  private noteDragRefused(): void {
    const now = performance.now();
    if (now - this.dragRefusedNotedAt < 3000) return;
    this.dragRefusedNotedAt = now;
    this.map.events.onWalkNote?.(DRAG_REFUSED_NOTE);
  }

  /** Zdanie „mapa zamknięta", najwyżej raz na kilka sekund. */
  private noteMoveLocked(): void {
    const now = performance.now();
    if (now - this.moveLockNotedAt < 3000) return;
    this.moveLockNotedAt = now;
    this.map.events.onWalkNote?.(MOVE_LOCKED_NOTE);
  }

  wireInteraction(node: TokenNode): void {
    // Pixi has no dblclick: count two quick clicks on the same token.
    let lastClickAt = 0;
    node.on('pointerout', () => this.map.aim.hoverEnded(node.tokenId));
    node.on('pointerdown', (event: FederatedPointerEvent) => {
      if (event.button === 2) {
        const client = this.map.toClient(event.global);
        this.map.events.onTokenMenu?.(node.tokenId, client.x, client.y);
        return;
      }
      if (event.button !== 0) return;
      this.map.pointer.tokenActivateSpent = false;
      // A token under the crosshair is a target, not something to pick up —
      // whether the crosshair came from a sheet (16b) or from the weapon in the
      // action bar (16f). The caller decides which of the two is firing.
      // MG w walce (etap 50b) celuje dopiero puszczeniem w miejscu: figurę,
      // której nie prowadzi, dalej może przeciągnąć (`endDrag`).
      if (
        this.map.aim.aimTargetFor(node, event.altKey === true) &&
        !this.map.aim.aimsOnRelease(node, event.altKey === true)
      ) {
        event.stopPropagation();
        this.map.aim.emitTokenTarget(node, event.altKey === true, event.global.x, event.global.y);
        return;
      }
      // A map tool owns the left button while it is armed. Without this a
      // click that was meant to paint fog or draw a line would *also* grab the
      // token underneath and drag it — the two gestures ran at once, because
      // Pixi bubbles the token's event up to the viewport as well.
      if (this.map.tools.mapToolArmed) return;
      // `Shift`+klik w figurę: dokłada ją do zaznaczenia albo odejmuje (etap 35).
      // Przed chwytem, bo `Shift` z przeciągnięciem po pustym tle jest ramką —
      // ta sama litera klawisza znaczy w obu miejscach „to samo, i jeszcze to".
      // `stopPropagation`, żeby ten sam gest nie zaczął jednocześnie ramki na
      // widoku pod spodem.
      if (event.shiftKey === true && this.map.movableTokens.get(node.tokenId) !== false) {
        event.stopPropagation();
        this.map.events.onGroupToggle?.(node.tokenId);
        return;
      }
      // Alt+przeciągnięcie: kopia figury tam, gdzie ją upuszczono (etap 35).
      // Dochodzi tu wyłącznie wtedy, gdy `aimTargetFor` wyżej nie uznał figury
      // za cel — a uznaje ją tylko przy uzbrojonej broni. Bez broni w ręku `Alt`
      // na figurze był wolny.
      if (event.altKey === true && this.map.viewerIsGm && this.map.viewport) {
        const world = this.map.viewport.toWorld(event.global.x, event.global.y);
        event.stopPropagation();
        this.cloneDrag = {
          node,
          grabDx: world.x - node.x,
          grabDy: world.y - node.y,
          startGlobalX: event.global.x,
          startGlobalY: event.global.y,
          moved: false,
          at: { x: node.x, y: node.y },
        };
        this.map.pausePan();
        this.map.app.stage.eventMode = 'static';
        this.map.app.stage.on('pointermove', this.onCloneMove);
        this.map.app.stage.on('pointerup', this.onCloneEnd);
        this.map.app.stage.on('pointerupoutside', this.onCloneEnd);
        return;
      }
      // The rotation knob (stage 27j) sits outside its figure's ring, which
      // means it regularly lands *on top of another figure* — two people
      // standing in adjacent squares is the normal case, not the odd one. Pixi
      // hands the event to the deepest target first, so without this the knob
      // would be unusable exactly when the map is crowded: the click would pick
      // up the neighbour instead of turning the selection.
      if (this.map.viewport) {
        const world = this.map.viewport.toWorld(event.global.x, event.global.y);
        if (this.map.facing.grabFacingKnob(world, event.global, node)) {
          event.stopPropagation();
          return;
        }
      }
      const now = performance.now();
      if (now - lastClickAt < DOUBLE_CLICK_MS) {
        lastClickAt = 0;
        this.map.pointer.tokenActivateSpent = true;
        this.map.events.onTokenActivate?.(node.tokenId);
        return;
      }
      lastClickAt = now;
      // Clicking anything while a figure is walking stops it where it stands
      // (stage 16e) — a hand on the map outranks a plan, always.
      if (this.map.marching.march) {
        this.map.marching.finishMarch('Marsz przerwany.');
        return;
      }
      // Cudza figura: sterować nią nie wolno, ale **pokazać** ją w pasku owszem
      // (31.08). Do tej pory klik kończył się tu po cichu, przez co gracz nie
      // miał jak zajrzeć w stan figury, której nie prowadzi — a od 31.08 pasek
      // niesie jej rany i formularz łatania. Ognisko paska, nie sterowanie:
      // ring i podgląd marszu zostają przy figurze, którą ten gracz prowadzi.
      if (this.map.movableTokens.get(node.tokenId) === false) {
        this.map.events.onTokenPreview?.(node.tokenId);
        return;
      }
      if (this.drag || !this.map.viewport) return;
      const world = this.map.viewport.toWorld(event.global.x, event.global.y);
      this.drag = {
        node,
        grabDx: world.x - node.x,
        grabDy: world.y - node.y,
        startGlobalX: event.global.x,
        startGlobalY: event.global.y,
        moved: false,
        lastX: node.x,
        lastY: node.y,
        path: [{ x: node.x, y: node.y }],
        // A quarter of a square: enough to keep a curve round a corner, small
        // enough that a wobbling hand is not billed for the wobble.
        sampleGap: Math.max(4, (this.map.scene?.grid.sizePx ?? 100) / 4),
      };
      // Ruch grupowy (etap 35): reszta zaznaczonych jedzie za chwyconą figurą,
      // każda ze swoim przesunięciem. Zapamiętane **w chwili chwytu**, bo tylko
      // wtedy szyk grupy jest tym, co widz miał na ekranie.
      //
      // Warunek `groupDragAllowed` to rozstrzygnięcie MG z 05.09: w walce grupowo
      // się nie chodzi, bo budżet metrów z 14c jest per figura i grupowy chwyt
      // byłby jedyną drogą, która go nie widzi.
      this.groupDrag =
        this.groupDragAllowed &&
        this.map.selection.groupTokenIds.length > 1 &&
        this.map.selection.groupTokenIds.includes(node.tokenId)
          ? this.map.selection.groupTokenIds
              .filter((id) => id !== node.tokenId)
              .map((id) => this.map.tokenNodes.get(id))
              .filter((other): other is TokenNode => other !== undefined && !other.destroyed)
              .map((other) => ({ node: other, dx: other.x - node.x, dy: other.y - node.y }))
          : null;
      // The viewport must not pan while a token is being dragged.
      this.map.pausePan();
      this.map.app.stage.eventMode = 'static';
      this.map.app.stage.on('pointermove', this.onDragMove);
      this.map.app.stage.on('pointerup', this.onDragEnd);
      this.map.app.stage.on('pointerupoutside', this.onDragEnd);
    });
  }

  /**
   * Alt+przeciągnięcie w toku: duch pokazuje, gdzie stanie kopia (etap 35).
   *
   * **Oryginał się nie rusza** — i to jest cała różnica względem zwykłego
   * chwytu. Za kursorem idzie sam obrys (ten sam `dragGhost`, który przy
   * przeciąganiu pokazuje pole docelowe), więc gest widać, a do serwera nie
   * leci ani jedna klatka ruchu figury, która ma stać w miejscu.
   */
  private readonly onCloneMove = (event: FederatedPointerEvent): void => {
    const clone = this.cloneDrag;
    const viewport = this.map.viewport;
    const snapScene = this.map.snapScene();
    if (!clone || !viewport || !snapScene) return;
    if (!clone.moved) {
      const dx = event.global.x - clone.startGlobalX;
      const dy = event.global.y - clone.startGlobalY;
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      clone.moved = true;
    }
    const world = viewport.toWorld(event.global.x, event.global.y);
    const token = clone.node.token;
    const pos = clampTokenPosition(
      world.x - clone.grabDx,
      world.y - clone.grabDy,
      token.size,
      snapScene,
    );
    clone.at = pos;
    const landing =
      snapScene.gridMode === 'grid' ? snapTokenPosition(pos.x, pos.y, token.size, snapScene) : pos;
    const extent = token.size * snapScene.grid.sizePx;
    this.map.dragGhost
      .clear()
      .rect(landing.x, landing.y, extent, extent)
      .stroke({ color: GROUP_RING_COLOR, width: 2, alpha: 0.95 })
      .fill({ color: GROUP_RING_COLOR, alpha: 0.15 });
  };

  readonly onCloneEnd = (): void => {
    const clone = this.cloneDrag;
    this.cloneDrag = null;
    this.map.app.stage.off('pointermove', this.onCloneMove);
    this.map.app.stage.off('pointerup', this.onCloneEnd);
    this.map.app.stage.off('pointerupoutside', this.onCloneEnd);
    this.map.resumePan();
    this.map.dragGhost.clear();
    if (!clone) return;
    // Gest bez ruchu **nie klonuje**. Alt+klik w figurę bez uzbrojonej broni nie
    // znaczył dotąd nic i ma nie zacząć znaczyć „postaw drugiego gangera" —
    // przypadkowa kopia jest tańsza do zrobienia niż do zauważenia.
    if (!clone.moved || clone.node.destroyed) return;
    this.map.events.onTokenDuplicate?.(
      clone.node.tokenId,
      Math.round(clone.at.x),
      Math.round(clone.at.y),
    );
    // Ślad po geście schodzi razem z nim: `dragEndedAt` pilnuje, żeby puszczenie
    // przycisku nie zostało odczytane jako rozkaz marszu (patrz `clicked`).
    this.map.pointer.dragEnded();
  };

  private readonly onDragMove = (event: FederatedPointerEvent): void => {
    const drag = this.drag;
    const viewport = this.map.viewport;
    const snapScene = this.map.snapScene();
    if (!drag || !viewport || !snapScene) return;
    // Mapa zamknięta przez MG (12.09): chwyt zostaje chwytem, nie staje się
    // przeciągnięciem. Zatrzymane **tu**, a nie przy zakładaniu `this.drag`,
    // bo to `endDrag` zamienia niedoszłe przeciągnięcie w zaznaczenie — gracz
    // ma nadal móc kliknąć własną figurę i zobaczyć ją w pasku.
    if (this.moveLocked) {
      this.noteMoveLocked();
      return;
    }
    // Etap 52 (decyzja MG z 15.10): gracz nie przeciąga figur — prowadzi je
    // klikiem, po trasie, którą serwer zatwierdza. Chwyt zostaje chwytem, więc
    // puszczenie nadal zaznacza figurę (`endDrag`), jak przy zamkniętej mapie.
    if (!this.map.viewerIsGm) {
      const dx = event.global.x - drag.startGlobalX;
      const dy = event.global.y - drag.startGlobalY;
      if (Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) this.noteDragRefused();
      return;
    }

    if (!drag.moved) {
      const dx = event.global.x - drag.startGlobalX;
      const dy = event.global.y - drag.startGlobalY;
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      drag.node.alpha *= 0.75;
    }

    const world = viewport.toWorld(event.global.x, event.global.y);
    const token = drag.node.token;
    const pos = clampTokenPosition(
      world.x - drag.grabDx,
      world.y - drag.grabDy,
      token.size,
      snapScene,
    );
    // The figure turns towards where the hand is taking it (stage 27j) — the
    // same courtesy a march gets, measured from the previous *sample* rather
    // than the previous frame, because a pixel of pointer travel is not a
    // direction and `facingFromDelta` says so.
    const lastSample = drag.path[drag.path.length - 1]!;
    const dragFacing = facingFromDelta(pos.x - lastSample.x, pos.y - lastSample.y);
    if (dragFacing !== null) drag.node.showFacing(dragFacing);
    drag.node.position.set(pos.x, pos.y);
    drag.lastX = pos.x;
    drag.lastY = pos.y;
    this.samplePath(drag, pos);
    this.drawMoveOverlay();
    this.map.facing.drawSelectionRing();

    // Ghost outline previews the snapped landing cell.
    this.map.dragGhost.clear();
    if (snapScene.gridMode === 'grid') {
      const snapped = snapTokenPosition(pos.x, pos.y, token.size, snapScene);
      const extent = token.size * snapScene.grid.sizePx;
      this.map.dragGhost
        .rect(snapped.x, snapped.y, extent, extent)
        .stroke({ color: 0xfacc15, width: 2, alpha: 0.9 })
        .fill({ color: 0xfacc15, alpha: 0.12 });
    }

    this.map.events.onTokenMove?.(token.id, pos.x, pos.y, false);
    this.moveGroupWith(drag.node, snapScene, false);
    // Po grupie, nie przed: przeciąganie zaznaczenia rusza kilka własnych figur
    // naraz, a okienka składa się raz, na końcu gestu.
    this.map.refreshFogPeepholes();
  };

  /**
   * Przesuwa resztę zaznaczonych figur o tyle, o ile przesunęła się chwycona.
   *
   * Każda jest przycinana do sceny **osobno** (`clampTokenPosition`), więc grupa
   * przy krawędzi mapy zbija się, zamiast wyjeżdżać poza planszę. O to, czy
   * figurze wolno tam stanąć, pyta serwer — po jednym `token:move` na figurę,
   * dokładnie tak, jakby przesunięto je pojedynczo.
   */
  private moveGroupWith(anchor: TokenNode, snapScene: TokenSnapScene, final: boolean): void {
    const group = this.groupDrag;
    if (!group) return;
    for (const member of group) {
      if (member.node.destroyed) continue;
      const free = clampTokenPosition(
        anchor.x + member.dx,
        anchor.y + member.dy,
        member.node.token.size,
        snapScene,
      );
      // Na upuszczeniu przyciągamy do kratki od razu, żeby figura nie skakała
      // dopiero na echo z serwera — tak samo jak robi to chwycona figura.
      const pos = final
        ? snapTokenPosition(free.x, free.y, member.node.token.size, snapScene)
        : free;
      member.node.position.set(pos.x, pos.y);
      this.map.events.onTokenMove?.(
        member.node.tokenId,
        pos.x,
        pos.y,
        final,
        undefined,
        undefined,
        final || undefined,
      );
    }
    this.map.selection.drawGroupRings();
  }

  /**
   * Keeps the drag's route without keeping every pointer event.
   *
   * Samples closer together than `sampleGap` are dropped, which is what stops
   * a shaking hand from costing metres. When even the thinned path threatens
   * the payload cap the gap doubles and the whole trail is re-thinned, so a
   * long walk loses detail rather than losing its tail.
   */
  private samplePath(drag: DragState, point: ScenePoint): void {
    const last = drag.path[drag.path.length - 1]!;
    if (Math.hypot(point.x - last.x, point.y - last.y) < drag.sampleGap) return;
    drag.path.push({ x: point.x, y: point.y });
    if (drag.path.length < TOKEN_PATH_MAX_POINTS - 1) return;
    drag.sampleGap *= 2;
    const thinned: ScenePoint[] = [drag.path[0]!];
    for (const candidate of drag.path.slice(1)) {
      const previous = thinned[thinned.length - 1]!;
      if (Math.hypot(candidate.x - previous.x, candidate.y - previous.y) >= drag.sampleGap) {
        thinned.push(candidate);
      }
    }
    drag.path = thinned;
  }

  private readonly onDragEnd = (): void => {
    this.endDrag(true);
  };

  /** Tears down drag state; `commit` sends the snapped final position. */
  endDrag(commit: boolean): void {
    const drag = this.drag;
    const group = this.groupDrag;
    if (!drag) return;
    this.drag = null;
    this.groupDrag = null;
    this.map.app.stage.off('pointermove', this.onDragMove);
    this.map.app.stage.off('pointerup', this.onDragEnd);
    this.map.app.stage.off('pointerupoutside', this.onDragEnd);
    this.map.resumePan();
    this.map.dragGhost.clear();
    this.drawMoveOverlay();

    // A press that never became a drag is a click, and a click on a figure you
    // may move selects it (stage 16e). Reading the same `DRAG_THRESHOLD_PX` the
    // drag already uses is what keeps the two gestures from competing: below it
    // nothing moved, above it nothing was selected.
    if (!drag.moved && !drag.node.destroyed) {
      this.clickFigure(drag.node, drag.startGlobalX, drag.startGlobalY);
      return;
    }
    if (!drag.moved || drag.node.destroyed) return;
    this.map.pointer.dragEnded();
    const snapScene = this.map.snapScene();
    const token = drag.node.token;
    const pos = snapScene
      ? snapTokenPosition(drag.lastX, drag.lastY, token.size, snapScene)
      : { x: drag.lastX, y: drag.lastY };
    drag.node.position.set(pos.x, pos.y);
    drag.node.alpha = token.hidden ? 0.5 : 1;
    // The route travels with the drop: the first point is where the token
    // stood, and the server replaces both ends with its own numbers anyway.
    if (commit) {
      this.map.events.onTokenMove?.(
        token.id,
        pos.x,
        pos.y,
        true,
        drag.path.slice(1),
        undefined,
        true,
      );
    }
    // Reszta grupy ląduje **po** chwyconej figurze i bez trasy: idą obok siebie,
    // a nie każda swoją drogą, więc trasa chwyconej jest jedyną, która cokolwiek
    // znaczy. Serwer i tak przycina każdą osobno.
    if (commit && group && snapScene) {
      this.groupDrag = group;
      this.moveGroupWith(drag.node, snapScene, true);
      this.groupDrag = null;
    }
  }

  /**
   * Klik w figurę — puszczenie bez przeciągnięcia, także gdy chwycił je grot
   * sąsiada (83f). Cudzą figurę pokazuje, własną bierze do ręki.
   */
  clickFigure(node: TokenNode, globalX: number, globalY: number): void {
    if (this.map.movableTokens.get(node.tokenId) === false) {
      this.map.events.onTokenPreview?.(node.tokenId);
      return;
    }
    // MG w walce (etap 50b): klik w figurę inną niż prowadzona tylko ją
    // pokazuje — prowadzenie zmienia się świadomie, nie przy okazji.
    if (
      this.map.aim.steerLock &&
      node.tokenId !== this.map.selection.selectedTokenId &&
      !this.map.aim.isTurnNpc(node)
    ) {
      if (this.map.aim.aimTargetFor(node, false))
        this.map.aim.emitTokenTarget(node, false, globalX, globalY);
      else this.map.events.onTokenPreview?.(node.tokenId);
      return;
    }
    this.map.selection.setSelection(node.tokenId);
  }

  /**
   * Obrys pola, na którym stanie żeton przeciągany z panelu (26.09), albo
   * nic, gdy `centre` jest `null`.
   *
   * Ten sam `dragGhost` i to samo przyciąganie do kratki co przy przesuwaniu
   * figury: serwer i tak dociąga nowy żeton do kratki, więc obrys pokazuje,
   * gdzie figura naprawdę wyląduje, a nie gdzie jest kursor.
   */
  showDropGhost(centre: ScenePoint | null, size = 1): void {
    if (this.map.destroyed) return;
    this.map.dragGhost.clear();
    const snapScene = this.map.snapScene();
    if (!centre || !snapScene) return;
    const extent = size * snapScene.grid.sizePx;
    const free = clampTokenPosition(centre.x - extent / 2, centre.y - extent / 2, size, snapScene);
    const landing =
      snapScene.gridMode === 'grid' ? snapTokenPosition(free.x, free.y, size, snapScene) : free;
    this.map.dragGhost
      .rect(landing.x, landing.y, extent, extent)
      .stroke({ color: 0xfacc15, width: 2, alpha: 0.9 })
      .fill({ color: 0xfacc15, alpha: 0.12 });
  }

  /**
   * Puts a token back where the server says it is — the snap-back a refused
   * move ends in (stage 14c). The node may already be gone (scene switch), in
   * which case the authoritative position arrives with the next sync anyway.
   */
  snapTokenBack(tokenId: string, x: number, y: number): void {
    if (this.map.destroyed) return;
    const node = this.map.tokenNodes.get(tokenId);
    if (!node || node.destroyed) return;
    node.position.set(x, y);
    node.alpha = node.token.hidden ? 0.5 : 1;
  }
}
