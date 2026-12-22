import { Container, Graphics, Text } from 'pixi.js';
import { MAP_PING_TTL_MS } from '@vtt/shared';
import type { MapBoard } from './map-board.js';
import { DESTROY_TREE } from './pixi-destroy.js';

/** Barwa pingu — cyjan, którego nie nosi na mapie nic innego. */
const PING_COLOR = 0x22d3ee;

/** Pingi na mapie (etap 35). */
export class PingLayer {
  /**
   * Pingi na mapie (etap 35) — kółka gasnące same z siebie.
   *
   * Trzymane w rendererze, a nie w store: ping niczego nie renderuje poza sobą
   * i nie przeżywa dwóch sekund, więc każdy subskrybent zustanda przeliczałby
   * drzewo komponentów za rzecz, która już się stała (ta sama umowa, co przy
   * efektach walki z 27i).
   */
  readonly pingLayer = new Container();
  private readonly pings: { node: Container; ring: Graphics; x: number; y: number; at: number }[] =
    [];

  constructor(private readonly map: MapBoard) {}

  /* ── Ping (etap 35) ──────────────────────────────────────────────────── */

  /**
   * Kółko z imieniem w tym miejscu, gasnące samo po `MAP_PING_TTL_MS`.
   *
   * Rysowane w pikselach ekranu (`overlayScale`), jak każda inna nakładka: przy
   * zoomie stołu ping o światowym promieniu byłby kropką, a na przybliżonej
   * mapie zasłoniłby pół pokoju.
   */
  addPing(x: number, y: number, userName: string): void {
    if (this.map.destroyed || !this.map.scene) return;
    const node = new Container();
    const ring = new Graphics();
    node.addChild(ring);
    const label = new Text({
      text: userName,
      style: {
        fontFamily: 'system-ui, sans-serif',
        fontSize: 16,
        fill: PING_COLOR,
        stroke: { color: 0x0b1220, width: 4 },
      },
    });
    label.anchor.set(0.5, 1);
    node.addChild(label);
    node.position.set(x, y);
    this.pingLayer.addChild(node);
    this.pings.push({ node, ring, x, y, at: performance.now() });
  }

  readonly tickPing = (): void => {
    if (this.pings.length === 0) return;
    const now = performance.now();
    const k = this.map.overlayScale();
    for (let index = this.pings.length - 1; index >= 0; index--) {
      const ping = this.pings[index]!;
      const progress = (now - ping.at) / MAP_PING_TTL_MS;
      if (progress >= 1) {
        ping.node.destroy(DESTROY_TREE);
        this.pings.splice(index, 1);
        continue;
      }
      // Trzy fale zamiast jednej: jedno kółko na dwusekundowym zaniku ginie
      // w tle mapy, trzy rozchodzące się czyta się jak puknięcie w stół.
      ping.ring.clear();
      for (let wave = 0; wave < 3; wave++) {
        const phase = (progress * 3 - wave) % 3;
        if (phase < 0 || phase > 1) continue;
        ping.ring
          .circle(0, 0, (10 + phase * 34) * k)
          .stroke({ color: PING_COLOR, width: 3 * k, alpha: (1 - phase) * (1 - progress) });
      }
      ping.node.scale.set(1);
      const label = ping.node.children[1] as Text | undefined;
      if (label) {
        label.scale.set(k);
        label.position.set(0, -18 * k);
        label.alpha = 1 - progress;
      }
    }
  };

  /** Zdejmuje wszystkie kółka pingów — zmiana sceny, zamknięcie mapy. */
  clearPings(): void {
    for (const ping of this.pings) ping.node.destroy(DESTROY_TREE);
    this.pings.length = 0;
  }
}
