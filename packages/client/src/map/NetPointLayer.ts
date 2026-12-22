import {
  Assets,
  Circle,
  Container,
  Graphics,
  Sprite,
  Text,
  type FederatedPointerEvent,
  type Texture,
} from 'pixi.js';
import { NET_ACCESS_RANGE_M, type ScenePoint } from '@vtt/shared';
import type { HandleClicks, LayerView } from './layer-view.js';
import { DESTROY_TREE } from './pixi-destroy.js';

/**
 * Net access point on the map (stage 26b). Unlike a lamp, this one is drawn for
 * **everybody** — a player who has found the socket has to be able to walk up
 * to it. What is hidden never arrives: the server leaves it out of the payload.
 */
export interface AccessPointMarker {
  id: number;
  x: number;
  y: number;
  name: string;
  /** GM only: still hidden from the players, so it is drawn ghosted. */
  hidden: boolean;
  /** Found by a Scanner — the player sees it over the cover too, dimmed. */
  scanned?: boolean;
}

/**
 * Sylwetka gniazda Sieci na mapie (etapy 26b i 27e). Plik leży w `public/`
 * klienta, więc URL jest stały w dev i po zbudowaniu; barwi go `tint`, bo
 * game-icons rysuje białą sylwetkę. Atrybucja: `public/icons/ATTRIBUTION.md`.
 */
const NET_POINT_GLYPH_URL = '/icons/jack-plug.svg';

/** Bok ikony w pikselach sceny przy zoomie 1:1 — tyle, ile miało emoji. */
const NET_POINT_GLYPH_PX = 22;

/** Znacznik gniazda znalezionego Skanerem, gdy gracz go nie widzi. */
const SCANNED_POINT_ALPHA = 0.55;

/**
 * Sylwetka jacka zamiast emoji (etap 27e): 🔌 ma na Windowsie domyślną
 * prezentację tekstową, więc Pixi rysowało czarny, płaski znak, który na
 * ciemnej mapie znikał. Sprite ładuje się asynchronicznie — do czasu wczytania
 * stoi pusty, dokładnie jak naklejki statusów na żetonach.
 */
function netPointGlyph(): Sprite {
  const glyph = new Sprite();
  glyph.anchor.set(0.5, 0.5);
  glyph.setSize(NET_POINT_GLYPH_PX, NET_POINT_GLYPH_PX);
  glyph.tint = 0xd6f5ff;
  Assets.load<Texture>(NET_POINT_GLYPH_URL)
    .then((texture) => {
      if (glyph.destroyed) return;
      // Rozmiar zapisuje się w skali liczonej od tekstury — stąd drugi raz.
      const size = glyph.width || NET_POINT_GLYPH_PX;
      glyph.texture = texture;
      glyph.setSize(size, size);
    })
    .catch(() => {
      // Brak pliku nie może zabrać gniazda z mapy — zostaje sam pierścień
      // i podpis, które i tak niosą „tu jest punkt dostępu".
    });
  return glyph;
}

function netPointLabel(name: string): Text {
  const label = new Text({
    text: name,
    style: {
      fontFamily: 'system-ui, sans-serif',
      fontSize: 13,
      fill: 0xd6f5ff,
      stroke: { color: 0x02121a, width: 4 },
    },
  });
  label.anchor.set(0.5, 0);
  label.position.set(0, 14);
  return label;
}

/** Gniazda Sieci (etap 26b): znaczek pod figurami i znalezione Skanerem nad zasłoną (12.12). */
export class NetPointLayer {
  readonly layer = new Container();
  private readonly nodes = new Map<number, Container>();
  points: AccessPointMarker[] = [];
  /** Gniazda znalezione Skanerem, póki leżą pod zasłoną gracza (12.12). */
  readonly scannedLayer = new Container({ eventMode: 'none' });
  private readonly scannedNodes = new Map<number, Container>();

  constructor(
    private readonly view: LayerView,
    private readonly clicks: HandleClicks<number>,
    /** Czy gracz ma teraz zasłonę w tym punkcie. */
    private readonly covered: (point: ScenePoint) => boolean,
  ) {}

  /**
   * Draws the net sockets (stage 26b).
   *
   * Everybody gets this layer, unlike the lamp markers: what a player may know
   * about is decided on the server, and a socket that reached the client is one
   * they have found. Three states read at a glance — wired, dead (no
   * Architecture behind it) and hidden (GM's own preview of what is still to be
   * discovered).
   *
   * The 6 m ring is the point of the marker: „musisz być w promieniu 6 metrów"
   * is a question about standing in the right place, and a glyph alone does not
   * answer it.
   */
  set(points: AccessPointMarker[]): void {
    this.points = points;
    const k = this.view.scale();
    const seen = new Set<number>();
    const scene = this.view.scene();
    const radiusPx = scene
      ? (NET_ACCESS_RANGE_M * scene.grid.sizePx) / (scene.metersPerSquare || 2)
      : 0;

    for (const point of points) {
      seen.add(point.id);
      let node = this.nodes.get(point.id);
      let ring: Graphics;
      if (!node) {
        node = new Container();
        ring = new Graphics();
        node.addChild(ring);
        node.addChild(netPointGlyph());
        node.addChild(netPointLabel(point.name));
        node.eventMode = 'static';
        node.cursor = 'pointer';
        node.on('pointerdown', (event: FederatedPointerEvent) => {
          if (event.button !== 0) return;
          // While the tool is armed the click belongs to the tool — the eraser
          // has to be able to reach the socket under its own glyph.
          if (this.clicks.armed()) return;
          event.stopPropagation();
          this.clicks.click(point.id);
        });
        // Only the glyph is a handle. Without this the container's hit area
        // would be the union of its children — the 6 m ring and the label —
        // and a figure standing on the socket could no longer be clicked,
        // dragged or right-clicked, because the marker sits above the tokens.
        node.hitArea = new Circle(0, 0, 1);
        this.nodes.set(point.id, node);
        this.layer.addChild(node);
      } else {
        ring = node.children[0] as Graphics;
      }
      node.position.set(point.x, point.y);
      const glyph = node.children[1] as Sprite | undefined;
      // `setSize` zapisuje się w skali sprite'a, więc mnożenie przez `k` musi iść
      // przez rozmiar, a nie przez `scale` — inaczej pierwsze przełączenie zoomu
      // składa ikonę do zera.
      if (glyph) glyph.setSize(NET_POINT_GLYPH_PX * k, NET_POINT_GLYPH_PX * k);
      // The handle is the glyph, so its reach follows the glyph's screen size.
      (node.hitArea as Circle).radius = 13 * k;
      const label = node.children[2] as Text | undefined;
      if (label) {
        label.text = point.name;
        label.scale.set(k);
        label.position.set(0, 14 * k);
      }
      ring
        .clear()
        .circle(0, 0, radiusPx)
        .stroke({ color: 0x35e0ff, width: 2 * k, alpha: 0.6 });
      // A socket the players cannot see yet is the GM's own preview.
      node.alpha = point.hidden ? 0.45 : 1;
    }

    for (const [id, node] of this.nodes) {
      if (seen.has(id)) continue;
      this.nodes.delete(id);
      node.destroy(DESTROY_TREE);
    }
    this.drawScanned(points, k);
  }

  /**
   * Przygaszony znacznik nad zasłoną dla gniazda, które znalazł Skaner (12.12,
   * decyzja MG). Skaner podaje położenie (s. 199), więc gracz widzi gdzie, ale
   * nie co je otacza. Klik przechodzi do zwykłego węzła pod zasłoną. Gdy gracz
   * widzi miejsce na własne oczy, zostaje sam zwykły znacznik.
   */
  private drawScanned(points: readonly AccessPointMarker[], k: number): void {
    const seen = new Set<number>();
    for (const point of points) {
      if (!point.scanned || point.hidden) continue;
      seen.add(point.id);
      let node = this.scannedNodes.get(point.id);
      if (!node) {
        node = new Container();
        node.alpha = SCANNED_POINT_ALPHA;
        node.addChild(netPointGlyph(), netPointLabel(point.name));
        this.scannedNodes.set(point.id, node);
        this.scannedLayer.addChild(node);
      }
      node.position.set(point.x, point.y);
      const glyph = node.children[0] as Sprite;
      glyph.setSize(NET_POINT_GLYPH_PX * k, NET_POINT_GLYPH_PX * k);
      const label = node.children[1] as Text;
      label.text = point.name;
      label.scale.set(k);
      label.position.set(0, 14 * k);
    }
    for (const [id, node] of this.scannedNodes) {
      if (seen.has(id)) continue;
      this.scannedNodes.delete(id);
      node.destroy(DESTROY_TREE);
    }
    this.refreshScanned();
  }

  /** Znacznik Skanera świeci tylko tam, gdzie gracz ma teraz zasłonę. */
  refreshScanned(): void {
    for (const node of this.scannedNodes.values()) {
      node.visible = !this.view.isGm() && this.covered(node.position);
    }
  }
}
