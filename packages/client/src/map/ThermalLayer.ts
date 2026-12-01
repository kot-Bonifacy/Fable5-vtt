import { Container, Graphics, Text } from 'pixi.js';
import type { ThermalBlip, ThermalBlipSize, ThermalTokenHeat } from '@vtt/shared';
import type { ThermalGhost } from './thermal-ghosts.js';
import { DESTROY_TREE } from './pixi-destroy.js';

/**
 * Termowizja na mapie (etap 75b) — sygnatury ciepła, „?” po zgubionych
 * i obwódki ciepła pod widzianymi figurami.
 *
 * Wzór to „skaner ruchu” gier taktycznych, nie filtr ekranu: plama nie mówi,
 * kim jest figura, tylko że coś ciepłego tam stoi. Paleta „żelaza” — ciepła
 * pomarańcz, gorąca biel z żółtą aureolą. Wszystko leży **nad** zasłoną
 * ciemności (jak znaczki drzwi) — obwódki pod plamami.
 */

/** Promień plamy w ułamkach pola. */
const BLIP_RADIUS: Readonly<Record<ThermalBlipSize, number>> = {
  small: 0.24,
  medium: 0.34,
  large: 0.7,
};

const PALETTE = {
  warm: { core: 0xffb347, halo: 0xd9381e },
  hot: { core: 0xfffbe8, halo: 0xffd23f },
} as const;

/** Czerwień paska wykrytych — ta sama, co `--accent` motywu. */
const MARK_RED = 0xe0301f;

/** Jeden oddech plamy w ms — spokojnie, ma dać się znaleźć, nie straszyć. */
const PULSE_MS = 1600;

/** Klucz obwódek, którego żaden prawdziwy zestaw nie da (`JSON.stringify` tablicy). */
const STALE_KEY = 'stale';

interface BlipNode {
  node: Container;
  phase: number;
}

export class ThermalLayer {
  /**
   * Nad zasłoną ciemności: najpierw obwódki ciepła widzianych figur (pod
   * zasłoną noktowizja przygasza je do szarości), potem plamy i „?”.
   */
  readonly over = new Container();
  private readonly under = new Graphics();
  /** Narożniki celu, nad którym stoi kursor w pasku wykrytych (etap 75c). */
  private readonly mark = new Graphics();
  private readonly blipNodes = new Map<string, BlipNode>();
  private readonly ghostNodes = new Map<string, Container>();
  private heat: ThermalTokenHeat[] = [];
  private underKey = '';
  private gridPx = 100;
  /** Ile obwódek ciepła leży teraz na mapie — dla haka E2E. */
  ringsDrawn = 0;

  constructor() {
    this.over.eventMode = 'none';
    this.under.eventMode = 'none';
    this.mark.eventMode = 'none';
    this.over.addChild(this.under);
  }

  /**
   * Podświetlenie z paska wykrytych (etap 75c): czerwone narożniki wokół celu
   * — figury albo plamy. `null` gasi. Zawsze na samym wierzchu warstwy.
   */
  setMark(target: { x: number; y: number; extent: number } | null): void {
    this.mark.clear();
    if (!target) return;
    const half = target.extent / 2 + Math.max(4, this.gridPx * 0.08);
    const arm = Math.max(6, half * 0.45);
    const width = Math.max(2, this.gridPx * 0.05);
    const { x, y } = target;
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      const cx = x + sx * half;
      const cy = y + sy * half;
      this.mark
        .moveTo(cx - sx * arm, cy)
        .lineTo(cx, cy)
        .lineTo(cx, cy - sy * arm);
    }
    this.mark.stroke({ color: MARK_RED, width, alpha: 0.95 });
    this.over.addChild(this.mark);
  }

  set(
    view: {
      blips: readonly ThermalBlip[];
      ghosts: readonly ThermalGhost[];
      heat: readonly ThermalTokenHeat[];
    },
    gridPx: number,
  ): void {
    if (gridPx !== this.gridPx) {
      // Nowa skala — wszystkie plamy od nowa.
      this.gridPx = gridPx;
      for (const entry of this.blipNodes.values()) entry.node.destroy(DESTROY_TREE);
      this.blipNodes.clear();
      for (const node of this.ghostNodes.values()) node.destroy(DESTROY_TREE);
      this.ghostNodes.clear();
    }
    const seen = new Set<string>();
    for (const blip of view.blips) {
      const key = `${blip.id}|${blip.size}|${blip.heat}`;
      seen.add(key);
      let entry = this.blipNodes.get(key);
      if (!entry) {
        entry = { node: this.drawBlip(blip), phase: Math.random() * PULSE_MS };
        this.blipNodes.set(key, entry);
        this.over.addChild(entry.node);
      }
      entry.node.position.set(blip.x, blip.y);
    }
    for (const [key, entry] of this.blipNodes) {
      if (seen.has(key)) continue;
      entry.node.destroy(DESTROY_TREE);
      this.blipNodes.delete(key);
    }
    const ghostsSeen = new Set<string>();
    for (const ghost of view.ghosts) {
      ghostsSeen.add(ghost.id);
      let node = this.ghostNodes.get(ghost.id);
      if (!node) {
        node = this.drawGhost(ghost);
        this.ghostNodes.set(ghost.id, node);
        this.over.addChild(node);
      }
      node.position.set(ghost.x, ghost.y);
    }
    for (const [id, node] of this.ghostNodes) {
      if (ghostsSeen.has(id)) continue;
      node.destroy(DESTROY_TREE);
      this.ghostNodes.delete(id);
    }
    this.heat = [...view.heat];
    // Wymusza przerysowanie obwódek w następnej klatce. Nie pustym kluczem:
    // pusty znaczy „nic nie narysowane”, a `tick` przy pustym `heat` czyści
    // tylko wtedy, gdy klucz pusty nie jest — obwódki zostawały po wyłączeniu
    // termowizji (01.12.2026).
    this.underKey = STALE_KEY;
  }

  /**
   * Co klatkę: oddech plam (bez niego przy `prefers-reduced-motion`)
   * i obwódki pod figurami, które mogą właśnie iść trasą.
   */
  tick(
    now: number,
    reducedMotion: boolean,
    figureOf: (tokenId: string) => { x: number; y: number; r: number } | null,
  ): void {
    for (const entry of this.blipNodes.values()) {
      const halo = entry.node.children[0];
      if (!halo) continue;
      if (reducedMotion) {
        halo.alpha = 0.55;
        halo.scale.set(1);
        continue;
      }
      const wave = 0.5 + 0.5 * Math.sin(((now + entry.phase) / PULSE_MS) * Math.PI * 2);
      halo.alpha = 0.35 + 0.4 * wave;
      halo.scale.set(0.9 + 0.25 * wave);
    }
    if (this.heat.length === 0) {
      if (this.underKey !== '') {
        this.under.clear();
        this.underKey = '';
        this.ringsDrawn = 0;
      }
      return;
    }
    const rings: { x: number; y: number; r: number; hot: boolean }[] = [];
    for (const entry of this.heat) {
      const figure = figureOf(entry.tokenId);
      if (figure) rings.push({ ...figure, hot: entry.level === 'hot' });
    }
    const key = JSON.stringify(rings);
    if (key === this.underKey) return;
    this.underKey = key;
    this.under.clear();
    this.ringsDrawn = rings.length;
    for (const ring of rings) {
      const palette = ring.hot ? PALETTE.hot : PALETTE.warm;
      // `r` to zewnętrzna krawędź oprawy figury — obwódka ciepła leży tuż za nią.
      const width = Math.max(2, this.gridPx * 0.05);
      this.under
        .circle(ring.x, ring.y, ring.r + width * 2)
        .stroke({ color: palette.halo, width: width * 3, alpha: 0.3 })
        .circle(ring.x, ring.y, ring.r + width)
        .stroke({ color: palette.core, width, alpha: 0.9 });
    }
  }

  destroy(): void {
    // Zwykle zdjęte już z widokiem mapy — wtedy tylko listy.
    if (!this.over.destroyed) this.over.destroy(DESTROY_TREE);
    this.blipNodes.clear();
    this.ghostNodes.clear();
  }

  private drawBlip(blip: ThermalBlip): Container {
    const node = new Container();
    const radius = this.gridPx * BLIP_RADIUS[blip.size];
    const palette = PALETTE[blip.heat];
    // Pierwsze dziecko to aureola, która oddycha (`tick`).
    const halo = new Graphics()
      .circle(0, 0, radius * 1.7)
      .fill({ color: palette.halo, alpha: 0.35 })
      .circle(0, 0, radius * 1.25)
      .fill({ color: palette.halo, alpha: 0.5 });
    const core = new Graphics()
      .circle(0, 0, radius)
      .fill({ color: palette.halo, alpha: 0.9 })
      .circle(0, 0, radius * 0.62)
      .fill({ color: palette.core, alpha: 0.95 });
    node.addChild(halo, core);
    node.label = 'thermal-blip';
    return node;
  }

  private drawGhost(ghost: ThermalGhost): Container {
    const node = new Container();
    const radius = this.gridPx * BLIP_RADIUS[ghost.size];
    const ring = new Graphics();
    const count = 10;
    const step = (Math.PI * 2) / count;
    for (let i = 0; i < count; i++) {
      ring
        .moveTo(radius * Math.cos(i * step), radius * Math.sin(i * step))
        .arc(0, 0, radius, i * step, i * step + step / 2);
    }
    ring.stroke({
      color: PALETTE.warm.core,
      width: Math.max(1.5, this.gridPx * 0.025),
      alpha: 0.5,
    });
    const mark = new Text({
      text: '?',
      style: {
        fontFamily: 'system-ui, sans-serif',
        fontSize: Math.max(12, Math.round(this.gridPx * 0.42)),
        fontWeight: '700',
        fill: PALETTE.warm.core,
      },
    });
    mark.anchor.set(0.5, 0.5);
    mark.alpha = 0.55;
    node.addChild(ring, mark);
    node.label = 'thermal-ghost';
    return node;
  }
}
