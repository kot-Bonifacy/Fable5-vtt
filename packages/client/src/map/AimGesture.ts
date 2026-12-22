import { type FederatedPointerEvent, Graphics } from 'pixi.js';
import { facingFromDelta } from '@vtt/shared';
import type { MapBoard } from './map-board.js';
import { stackedTargetsAt } from './stacked-targets.js';
import type { TokenNode } from './TokenNode.js';

/**
 * The target under the crosshair (stage 16f). Red, and solid: the three rings
 * of 16e are white, green/blue/red *ownership* and amber — a fourth mark that
 * shared any of them would be one shape too many to read at a glance.
 */
const AIM_COLOR = 0xf87171;
/** Corner brackets of the target reticle, as a fraction of its radius. */
const AIM_BRACKET = 0.45;
/**
 * Trwały cel prowadzonej figury (etap 50c) — te same narożniki co celownik,
 * tylko cieńsze i bledsze: celownik pod kursorem to „teraz”, trwały cel to
 * „ten, w którego mierzę”, i oba muszą dać się przeczytać naraz.
 */
const TARGET_MARK_ALPHA = 0.85;

/** Celownik, trwałe cele i groty figur, które w nie patrzą. */
export class AimGesture {
  /**
   * MG w trwającej walce (runda 1+) prowadzi jedną figurę (etap 50b, decyzja
   * MG z 10.10 wzorem Foundry).
   *
   * Każda inna figura zachowuje się wtedy jak cudza u gracza: klik z bronią
   * w ręku to cel (bez `Alt`), bez broni — podgląd w pasku. Przeciągnąć dalej
   * można każdą, a zaznaczenie zmienia się tylko świadomie: tura NPC-a, portret
   * na pasie inicjatywy, menu figury, `Shift`, ramka, `Tab`. Ustawia `MapArea`.
   */
  steerLock = false;
  /**
   * Does the selected figure have a weapon in hand (stage 16f)?
   *
   * The whole of what turns a pointer into a crosshair. The renderer never
   * learns *which* weapon — that is a rule, and the bar owns it; it only needs
   * to know whether pointing at somebody means anything right now.
   */
  private aimReady = false;
  /** Token under the crosshair, redrawn as a reticle on the overlay. */
  aimTokenId: string | null = null;
  /** Figura, której grot celownik odwrócił na cel (03.10) — do oddania przy zejściu. */
  aimTurnedTokenId: string | null = null;
  /** Figura pod kursorem — `T` (etap 50c) wskazuje ją jako cel. */
  hoveredTokenId: string | null = null;
  /** Trwałe cele (etap 50c): id celu po id figury-strzelca — lustro `targetStore`. */
  private targets: Readonly<Record<string, string>> = {};
  /** Figury, których grot obrócił trwały cel — do oddania kąta z serwera, gdy cel zejdzie. */
  readonly targetTurned = new Set<string>();
  /** Figury z cudzym grotem z `token:aim` — żywy gest przy stole wygrywa z trwałym celem. */
  readonly remoteAimed = new Set<string>();
  readonly aimGraphics = new Graphics();

  constructor(private readonly map: MapBoard) {}

  /** Figura znika z mapy — celownik i groty nie mogą na nią wskazywać. */
  forget(tokenId: string): void {
    if (this.aimTokenId === tokenId) this.clearAim();
    this.hoverEnded(tokenId);
    this.remoteAimed.delete(tokenId);
    this.targetTurned.delete(tokenId);
  }

  /** Kursor zszedł z figury (także z płótna) — `T` nie ma już kogo wskazać. */
  hoverEnded(tokenId: string): void {
    if (this.hoveredTokenId === tokenId) this.hoveredTokenId = null;
  }

  /** Zmiana sceny: celownik schodzi razem z figurami. */
  clear(): void {
    this.clearAim();
    this.aimGraphics.clear();
  }

  /**
   * Does the steered figure have a weapon in hand right now (stage 16f)?
   *
   * Pushed by the action bar, which is the only place that knows. Nothing else
   * about the weapon reaches this file: „can I hit them from here" is a rule
   * and lives in `planCpredAttack`, and the reticle is drawn whether or not the
   * shot would land — the bubble next to it says which.
   */
  setAimReady(active: boolean): void {
    if (this.map.destroyed || this.aimReady === active) return;
    this.aimReady = active;
    if (!active) this.clearAim();
  }

  /** Blokada zaznaczania MG w walce (etap 50b) — patrz `steerLock`. */
  setSteerLock(locked: boolean): void {
    if (this.map.destroyed || this.steerLock === locked) return;
    this.steerLock = locked;
    // Celownik nad figurą wisiał według starej reguły („z `Alt`"); następne
    // najechanie postawi go według nowej.
    this.clearAim();
  }

  /**
   * Is this token something the pointer is *aiming at* rather than reaching
   * for — and if so, which node?
   *
   * The rule is the one every top-down RPG uses: a figure I steer is somebody I
   * **select**, anybody else is somebody I can **shoot**. Which leaves the GM,
   * who steers the whole map and would otherwise never be able to switch
   * figures — so out of combat the plain click keeps selecting and `Alt` is how
   * they say „this one is a target, not my next pawn". A player holding `Alt`
   * gets the same escape hatch for the rare shot at their own side.
   *
   * W walce (etap 50b) MG prowadzi jedną figurę i dla niego każda inna jest
   * „cudza” (`steerLock`) — przy stole najczęstszą pomyłką był właśnie klik,
   * który zaznaczał gracza zamiast do niego strzelić.
   *
   * The crosshair armed from a sheet (stages 16 and 16b) overrides all of it:
   * that gesture already said „the next token I click is a target".
   */
  aimTargetFor(node: TokenNode | null, altKey: boolean): TokenNode | null {
    if (!node || node.destroyed) return null;
    // A map tool owns the pointer while it is armed — a fog brush over a
    // portrait paints fog, and a crosshair there would be a lie.
    if (this.map.tools.mapToolArmed) return null;
    if (this.map.tools.targeting) return node;
    if (!this.aimReady || !this.map.selection.selectedTokenId) return null;
    if (node.tokenId === this.map.selection.selectedTokenId) return null;
    const steerable =
      this.map.movableTokens.get(node.tokenId) !== false &&
      (!this.steerLock || this.isTurnNpc(node));
    if (steerable && !altKey) return null;
    return node;
  }

  /**
   * Wskazanie celu klikiem — jeden cel albo pytanie o wybór (03.11, zlecenie MG).
   *
   * Stos figur na jednym polu jest dozwolony, a Pixi oddaje klik figurze
   * z wierzchu; bez tego gracz nie mógł strzelić we wroga leżącego pod innym.
   * Kandydatów sądzi ta sama reguła co celownik (`aimTargetFor`), a gracz nie
   * dostaje na liście własnych figur, chyba że trzyma `Alt` (ta sama furtka co
   * przy pojedynczej figurze). Ładunek obszarowy w ręku celuje w pole, nie
   * w figurę, więc wtedy nie ma o co pytać.
   */
  emitTokenTarget(node: TokenNode, altKey: boolean, globalX: number, globalY: number): void {
    const { x: clientX, y: clientY } = this.map.toClient({ x: globalX, y: globalY });
    const ids = this.stackedAimTargets(node, altKey, globalX, globalY);
    if (
      ids.length > 1 &&
      this.map.events.onTokenTargetChoice &&
      this.map.area.areaPreview === null
    ) {
      this.map.events.onTokenTargetChoice(ids, clientX, clientY);
      return;
    }
    this.map.events.onTokenTarget?.(node.tokenId, clientX, clientY);
  }

  /** Figury pod punktem kliknięcia, w które ten sam klik może celować — od wierzchu stosu. */
  private stackedAimTargets(
    clicked: TokenNode,
    altKey: boolean,
    globalX: number,
    globalY: number,
  ): string[] {
    const viewport = this.map.viewport;
    if (!viewport) return [clicked.tokenId];
    const world = viewport.toWorld(globalX, globalY);
    const figures = [...this.map.tokenNodes.values()]
      .filter((node) => !node.destroyed && node !== clicked)
      .map((node) => ({
        id: node.tokenId,
        x: node.x,
        y: node.y,
        side: node.side,
        order:
          (node.parent === this.map.operatedLayer ? 2 : node.zIndex) * 1_000_000 +
          (node.parent?.getChildIndex(node) ?? 0),
      }));
    return stackedTargetsAt(clicked.tokenId, figures, world.x, world.y, (id) => {
      const node = this.map.tokenNodes.get(id);
      if (!node || !this.aimTargetFor(node, altKey)) return false;
      if (id === this.map.selection.selectedTokenId) return false;
      // Gracz nie strzela we własne figury bez `Alt` — u MG „własne” to cała
      // mapa, więc tam rozstrzyga sam `aimTargetFor`.
      return this.map.viewerIsGm || altKey || this.map.movableTokens.get(id) === false;
    });
  }

  /**
   * Czy cel z broni w ręku rozstrzyga się dopiero przy puszczeniu (etap 50b).
   *
   * MG w walce celuje w figurę, którą może też przeciągnąć — `pointerdown`
   * nie wie jeszcze, który to gest, więc chwyt zaczyna się jak przeciąganie,
   * a klik w miejscu kończy się celem w `endDrag`. Celownik z karty (16b)
   * i `Alt` zostają przy natychmiastowym celu, jak u gracza.
   */
  aimsOnRelease(node: TokenNode, altKey: boolean): boolean {
    return (
      this.steerLock &&
      !this.map.tools.targeting &&
      !altKey &&
      this.map.movableTokens.get(node.tokenId) !== false
    );
  }

  /**
   * Figura NPC-a, którego jest tura (etap 50b) — tę MG prowadzi z urzędu, więc
   * pod blokadą klik dalej ją bierze. Bez tego `Esc` (ostatni szczebel zdejmuje
   * zaznaczenie) zostawiał MG bez drogi powrotu poza pasem i menu.
   */
  isTurnNpc(node: TokenNode): boolean {
    return (
      node.tokenId === this.map.activeTokenId &&
      node.token.ownerId === null &&
      node.token.container === undefined
    );
  }

  /** Puts the reticle on a token, or takes it off; reports both to the caller. */
  updateAim(node: TokenNode | null, event: FederatedPointerEvent): void {
    const target = this.map.marching.march ? null : this.aimTargetFor(node, event.altKey === true);
    const id = target?.tokenId ?? null;
    if (id !== this.aimTokenId) {
      this.aimTokenId = id;
      this.drawAimReticle();
      this.map.tools.applyMapCursor();
      this.turnShooterToAim();
    }
  }

  /**
   * Zdejmuje celownik z zewnątrz — zmiana tury (#64, T8b): dymek i grot wisiały
   * nad celem, dopóki kursor stał w miejscu, także po „Kończę turę”. Najechanie
   * jeszcze raz pokazuje go od nowa, więc planowanie strzału poza turą zostaje.
   */
  dropAim(): void {
    if (this.map.destroyed) return;
    this.clearAim();
  }

  /** Takes the reticle down — selection changed, weapon put away, scene swapped. */
  clearAim(): void {
    if (this.aimTokenId === null) return;
    this.aimTokenId = null;
    this.drawAimReticle();
    this.map.tools.applyMapCursor();
    this.turnShooterToAim();
  }

  /**
   * Grot strzelca idzie za celownikiem (03.10, decyzja MG po T8b: „strzałki
   * powinny się kierować na cel, w który celujemy”).
   *
   * Od drugiej decyzji MG z 03.10 widzi go cały stół: zmiana idzie przez
   * `onAimFacing` jako ulotny `token:aim`, najwyżej raz na sekundę. Kierunek
   * **zapisuje** serwer dalej dopiero przy strzale (`turnTokenToward`, 27j), bo
   * wycelowanie to jeszcze nie decyzja. Zejście celownika oddaje figurze kąt
   * z serwera — chyba że figura właśnie maszeruje, bo wtedy grot prowadzi marsz.
   */
  private turnShooterToAim(): void {
    const previous = this.aimTurnedTokenId;
    this.applyShooterAim();
    const current = this.aimTurnedTokenId;
    if (previous && previous !== current) this.map.events.onAimFacing?.(previous, null);
    if (current)
      this.map.events.onAimFacing?.(current, this.map.tokenNodes.get(current)?.facing ?? null);
  }

  /**
   * Cudzy grot z `token:aim` (03.10). Własny ruch figury ma pierwszeństwo:
   * ten klient ją właśnie ciągnie, prowadzi marszem, obraca gałką albo sam
   * nią celuje — wtedy cudzy kąt byłby drugim, sprzecznym obrazem tej samej
   * figury. `null` oddaje kąt z serwera.
   */
  showRemoteAim(tokenId: string, facing: number | null): void {
    if (this.map.destroyed) return;
    const node = this.map.tokenNodes.get(tokenId);
    if (!node || node.destroyed) return;
    if (facing === null) this.remoteAimed.delete(tokenId);
    else this.remoteAimed.add(tokenId);
    if (this.turnsByHand(node)) return;
    node.showFacing(facing ?? this.restFacingOf(node));
    this.map.facing.drawSelectionRing();
  }

  /** Grotem tej figury rządzi ten klient: celownik, marsz, przeciągnięcie albo gałka. */
  private turnsByHand(node: TokenNode): boolean {
    return (
      this.aimTurnedTokenId === node.tokenId ||
      this.map.movesByHand(node) ||
      this.map.facing.rotating?.tokenId === node.tokenId
    );
  }

  /** Figura pod kursorem albo null — `T` (etap 50c) pyta, kogo wskazać. */
  tokenUnderPointer(): string | null {
    const id = this.hoveredTokenId;
    const node = id ? this.map.tokenNodes.get(id) : undefined;
    return node && !node.destroyed ? id : null;
  }

  /**
   * Trwałe cele figur (etap 50c) — z `targetStore`. Grot strzelca patrzy na
   * cel, dopóki cel trwa; narożniki dostaje tylko cel figury, którą ten widz
   * prowadzi.
   */
  setTargets(targets: Readonly<Record<string, string>>): void {
    if (this.map.destroyed || this.targets === targets) return;
    this.targets = targets;
    this.applyTargetFacings();
    this.drawAimReticle();
    this.map.facing.drawSelectionRing();
  }

  /** Trwały cel figury, o ile oba żetony stoją na mapie tego widza. */
  private standingTargetOf(node: TokenNode): TokenNode | null {
    const targetId = this.targets[node.tokenId];
    const target = targetId ? this.map.tokenNodes.get(targetId) : undefined;
    return target && !target.destroyed && target !== node ? target : null;
  }

  /** Kąt od środka jednej figury do środka drugiej; null, gdy stoją na sobie. */
  private facingBetween(from: TokenNode, to: TokenNode): number | null {
    const scene = this.map.scene;
    if (!scene) return null;
    const half = (node: TokenNode) => (node.token.size * scene.grid.sizePx) / 2;
    return facingFromDelta(
      to.x + half(to) - (from.x + half(from)),
      to.y + half(to) - (from.y + half(from)),
    );
  }

  /**
   * Dokąd patrzy figura, gdy nic jej właśnie nie obraca: na trwały cel (etap
   * 50c), a bez celu — w kąt zapisany na serwerze. Tu wraca grot po zejściu
   * celownika, cudzego grotu i przeciągnięcia.
   */
  private restFacingOf(node: TokenNode): number | null {
    const target = this.standingTargetOf(node);
    const facing = target ? this.facingBetween(node, target) : null;
    return facing ?? node.token.facing ?? null;
  }

  /**
   * Obraca groty strzelców na ich trwałe cele (etap 50c) — po każdej zmianie
   * celów i po każdym przyjściu figur, bo cel albo strzelec mogli się
   * przesunąć. Ustępuje wszystkiemu, co obraca figurę w tej chwili: własnemu
   * celownikowi, marszowi, przeciągnięciu, gałce i cudzemu grotowi.
   */
  applyTargetFacings(): void {
    const busy = (node: TokenNode) => this.turnsByHand(node) || this.remoteAimed.has(node.tokenId);
    for (const tokenId of [...this.targetTurned]) {
      const node = this.map.tokenNodes.get(tokenId);
      if (node && !node.destroyed && this.standingTargetOf(node)) continue;
      this.targetTurned.delete(tokenId);
      if (node && !node.destroyed && !busy(node)) node.showFacing(node.token.facing ?? null);
    }
    for (const tokenId of Object.keys(this.targets)) {
      const node = this.map.tokenNodes.get(tokenId);
      if (!node || node.destroyed || busy(node)) continue;
      const target = this.standingTargetOf(node);
      const facing = target ? this.facingBetween(node, target) : null;
      if (facing === null) continue;
      node.showFacing(facing);
      this.targetTurned.add(tokenId);
    }
  }

  private applyShooterAim(): void {
    const shooter = this.map.selection.node;
    const target = this.aimTokenId ? this.map.tokenNodes.get(this.aimTokenId) : undefined;
    const turned = this.aimTurnedTokenId
      ? this.map.tokenNodes.get(this.aimTurnedTokenId)
      : undefined;
    if (turned && !turned.destroyed && turned !== shooter && !this.map.marching.march) {
      turned.showFacing(this.restFacingOf(turned));
    }
    this.aimTurnedTokenId = null;
    if (!this.map.scene || !shooter || shooter.destroyed) return;
    if (!target || target.destroyed || target === shooter) {
      if (turned === shooter && !this.map.marching.march)
        shooter.showFacing(this.restFacingOf(shooter));
      return;
    }
    const facing = this.facingBetween(shooter, target);
    if (facing === null) return;
    shooter.showFacing(facing);
    this.aimTurnedTokenId = shooter.tokenId;
  }

  /**
   * Corner brackets round the token under the crosshair.
   *
   * Brackets rather than a fourth ring, and that is the whole design: a token
   * can already be wearing an owner ring, the turn halo and the selection
   * dashes at once, and a circle inside that stack is unreadable. A bracketed
   * box says „sights" in the visual language of every game that has them.
   */
  drawAimReticle(): void {
    this.aimGraphics.clear();
    // Trwały cel prowadzonej figury (etap 50c) pod celownikiem — gdy kursor
    // stoi na tym samym celu, oba rysunki się nakrywają i to jest w porządku.
    const shooter = this.map.selection.node;
    const standing = shooter && !shooter.destroyed ? this.standingTargetOf(shooter) : null;
    if (standing) this.strokeBrackets(standing, 2.25, TARGET_MARK_ALPHA);
    const node = this.aimTokenId ? this.map.tokenNodes.get(this.aimTokenId) : undefined;
    if (node && !node.destroyed) this.strokeBrackets(node, 2.5, 0.95);
  }

  /** Narożniki wokół figury — kształt celownika i trwałego celu. */
  private strokeBrackets(node: TokenNode, width: number, alpha: number): void {
    const scene = this.map.scene;
    if (!scene) return;
    const half = (node.token.size * scene.grid.sizePx) / 2;
    const k = this.map.overlayScale();
    // Od 12.09 brzegiem figury bywa obrączka PW, która wystaje poza pole —
    // narożniki liczone od pola siadały na niej i znikały (oględziny 50c).
    const reach = Math.max(half, node.outerRadius) + 6 * k;
    const cx = node.x + half;
    const cy = node.y + half;
    const left = cx - reach;
    const top = cy - reach;
    const right = cx + reach;
    const bottom = cy + reach;
    const arm = (right - left) * AIM_BRACKET;
    const corners: [number, number, number, number][] = [
      [left, top, 1, 1],
      [right, top, -1, 1],
      [left, bottom, 1, -1],
      [right, bottom, -1, -1],
    ];
    for (const [x, y, dx, dy] of corners) {
      this.aimGraphics
        .moveTo(x + dx * arm, y)
        .lineTo(x, y)
        .lineTo(x, y + dy * arm);
    }
    this.aimGraphics.stroke({ color: AIM_COLOR, width: width * k, alpha, cap: 'square' });
  }
}
