import { Container, Graphics } from 'pixi.js';
import { RADAR_PING_MS } from '@vtt/shared';
import { DESTROY_TREE } from './pixi-destroy.js';

/**
 * Pik Radaru/Sonaru na mapie (etap 79h1, G10; decyzja MG z 05.12: „strzałka
 * + czat”). Przy figurze z radarem staje na kilka sekund strzałka w stronę
 * ruchu i dwa łuki fali wzdłuż niej — bez pozycji, bez nazwy: radar mówi
 * tylko, skąd idzie ruch. Leży nad zasłoną ciemności, jak termowizja, bo
 * cały jej sens to ruch w czerni.
 */

/** Zielone fosforowe echo — jak ekran sonaru, czytelne na ciemnej mapie. */
const ECHO = 0x5cff9d;

interface PingNode {
  id: number;
  tokenId: string;
  angleRad: number;
  bornAt: number;
  node: Graphics;
}

/** Gdzie stoi figura: środek i promień oprawy w pikselach sceny. */
export type RadarAnchor = (tokenId: string) => { x: number; y: number; r: number } | null;

export class RadarLayer {
  readonly over = new Container();
  private readonly pings: PingNode[] = [];
  private gridPx = 100;
  /** Ile strzałek stoi teraz na mapie — dla haka E2E. */
  arrowsDrawn = 0;

  constructor() {
    this.over.eventMode = 'none';
  }

  setGrid(gridPx: number): void {
    this.gridPx = gridPx;
  }

  /** Nowy pik — `id` z magazynu, żeby ten sam pik nie stanął dwa razy. */
  add(ping: { id: number; tokenId: string; angleDeg: number; at: number }): void {
    if (this.pings.some((entry) => entry.id === ping.id)) return;
    const node = new Graphics();
    node.eventMode = 'none';
    this.over.addChild(node);
    this.pings.push({
      id: ping.id,
      tokenId: ping.tokenId,
      angleRad: (ping.angleDeg * Math.PI) / 180,
      bornAt: ping.at,
      node,
    });
  }

  /** Klatka: strzałki idą za figurą, gasną po `RADAR_PING_MS`. */
  tick(now: number, reducedMotion: boolean, anchor: RadarAnchor): void {
    for (let i = this.pings.length - 1; i >= 0; i--) {
      const ping = this.pings[i]!;
      const age = now - ping.bornAt;
      const at = anchor(ping.tokenId);
      if (age > RADAR_PING_MS || !at) {
        ping.node.destroy();
        this.pings.splice(i, 1);
        continue;
      }
      this.draw(ping, at, age, reducedMotion);
    }
    this.arrowsDrawn = this.pings.length;
  }

  private draw(
    ping: PingNode,
    at: { x: number; y: number; r: number },
    age: number,
    reducedMotion: boolean,
  ): void {
    const g = ping.node;
    g.clear();
    // Pełna przez pierwsze 3/5 życia, potem gaśnie.
    const life = age / RADAR_PING_MS;
    const alpha = life < 0.6 ? 1 : Math.max(0, 1 - (life - 0.6) / 0.4);
    const unit = this.gridPx;
    const cos = Math.cos(ping.angleRad);
    const sin = Math.sin(ping.angleRad);
    const point = (dist: number, side = 0) => ({
      x: at.x + cos * dist - sin * side,
      y: at.y + sin * dist + cos * side,
    });
    const start = at.r + unit * 0.12;
    const tip = start + unit * 0.75;
    const head = unit * 0.22;
    const width = Math.max(2, unit * 0.06);

    const a = point(start);
    const b = point(tip - head * 0.6);
    g.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ color: ECHO, width, alpha });
    const t = point(tip);
    const l = point(tip - head, head * 0.7);
    const r = point(tip - head, -head * 0.7);
    g.poly([t.x, t.y, l.x, l.y, r.x, r.y]).fill({ color: ECHO, alpha });

    // Dwie fale za grotem — biegną przy ruchu, stoją przy „ogranicz ruch”.
    const sweep = reducedMotion ? 0.5 : (age % 1200) / 1200;
    for (const offset of [0, 0.5]) {
      const phase = (sweep + offset) % 1;
      const radius = tip + unit * (0.15 + phase * 0.5);
      const spread = 0.35;
      const from = ping.angleRad - spread;
      // Bez `moveTo` łuk doklejałby się linią do końca poprzedniej ścieżki.
      g.moveTo(at.x + Math.cos(from) * radius, at.y + Math.sin(from) * radius);
      g.arc(at.x, at.y, radius, from, ping.angleRad + spread).stroke({
        color: ECHO,
        width: Math.max(1.5, unit * 0.035),
        alpha: alpha * (1 - phase) * 0.9,
      });
    }
  }

  destroy(): void {
    for (const ping of this.pings) ping.node.destroy();
    this.pings.length = 0;
    this.over.destroy(DESTROY_TREE);
  }
}
