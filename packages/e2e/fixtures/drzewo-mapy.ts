/* eslint-disable @typescript-eslint/no-explicit-any -- wnętrzności Pixi czytane w przeglądarce, bez typów aplikacji */
import type { Page } from '@playwright/test';

/**
 * Zapis tego, co mapa **naprawdę rysuje** (etap 92e): drzewo sceny Pixi z każdą
 * instrukcją grafiki i odciski pikseli zasłon (mgła, pole widzenia, światło,
 * pamięć terenu). Podział `MapRenderer.ts` ma go nie zmienić ani o jotę, a zrzut
 * ekranu tego nie rozstrzyga — nie pokazuje kolejności warstw ani tego, która
 * warstwa łapie kliknięcia.
 *
 * Aplikację Pixi podaje oficjalny zaczep biblioteki `__PIXI_APP_INIT__` (z niego
 * korzystają narzędzia deweloperskie Pixi), więc klient nie potrzebuje nowego haka.
 */

/** Wołane w `prepare` aktora — musi stać, zanim mapa się podniesie. */
export function catchPixiApps(): void {
  const scope = globalThis as unknown as { __pixiApps?: unknown[]; __PIXI_APP_INIT__?: unknown };
  scope.__pixiApps = [];
  scope.__PIXI_APP_INIT__ = (app: any) => {
    scope.__pixiApps!.push(app);
    // Zasłony składa się poza sceną: ostatni kontener wyrenderowany do tekstury.
    app.__offstage = new Map();
    const render = app.renderer.render.bind(app.renderer);
    app.renderer.render = (options: any, ...rest: unknown[]) => {
      if (options?.target && options.container) {
        app.__offstage.set(options.target.source.uid, options.container);
      }
      return render(options, ...rest);
    };
  };
  // Pierścienie figur obracają się z zegarem — „ogranicz ruch” je zatrzymuje.
  const real = window.matchMedia.bind(window);
  window.matchMedia = (query) =>
    query.includes('prefers-reduced-motion') ? real('all') : real(query);
}

/** Kamera wprost przez pixi-viewport: kółko i mysz dają co przebieg inny ułamek. */
export async function setCamera(
  page: Page,
  centre: { x: number; y: number },
  zoom: number,
): Promise<void> {
  await page.evaluate(
    ({ centre, zoom }) => {
      const app = (globalThis as any).__pixiApps.at(-1);
      const viewport = app.stage.children[0];
      viewport.plugins.get('decelerate')?.reset?.();
      viewport.setZoom(zoom, true);
      viewport.moveCenter(centre.x, centre.y);
      viewport.emit('zoomed', { viewport, type: 'wheel' });
    },
    { centre, zoom },
  );
}

export interface MapTree {
  /** Wiersz na węzeł, wcięcie = głębokość. */
  lines: string[];
  /** Średnie barwy bloków każdej tekstury zasłony (RGBA), w kolejności drzewa. */
  sheets: number[][];
}

/** Drzewo mapy z zatrzymanym zegarem Pixi — animacje w `flicker` są pomijane. */
export async function readMapTree(page: Page): Promise<MapTree> {
  return page.evaluate(() => {
    const app = (globalThis as any).__pixiApps.at(-1);
    const round = (value: unknown): unknown => {
      if (typeof value === 'number') return Math.round(value * 1000) / 1000;
      if (ArrayBuffer.isView(value)) return Array.from(value as unknown as number[]).map(round);
      if (Array.isArray(value)) return value.map(round);
      return value;
    };
    // Średnie z siatki 32 × 32 bloków, nie skrót całości: półprzezroczysty podgląd
    // nadpisań ten sam kod potrafi złożyć z różnicą jednego stopnia na krawędzi.
    const blocks = (bytes: ArrayLike<number>, width: number, height: number): number[] => {
      const side = 32;
      const sums = new Float64Array(side * side * 4);
      const counts = new Float64Array(side * side);
      for (let y = 0; y < height; y += 1) {
        const row = Math.floor((y * side) / height) * side;
        for (let x = 0; x < width; x += 1) {
          const block = row + Math.floor((x * side) / width);
          const at = (y * width + x) * 4;
          for (let c = 0; c < 4; c += 1) sums[block * 4 + c]! += bytes[at + c]!;
          counts[block]! += 1;
        }
      }
      return Array.from(
        sums,
        (sum, i) => Math.round((sum / counts[Math.floor(i / 4)]!) * 100) / 100,
      );
    };
    const style = (s: any) =>
      s && {
        color: s.color,
        alpha: round(s.alpha),
        width: round(s.width),
        cap: s.cap,
        pixelLine: s.pixelLine,
        fill: s.fill?.uid ? 'gradient' : undefined,
      };
    const path = (p: any): unknown =>
      p?.instructions?.map((i: any) => [
        i.action,
        ...(i.data ?? []).map((d: any) =>
          d?.instructions ? path(d) : d && typeof d === 'object' && 'a' in d ? 'matrix' : round(d),
        ),
      ]);
    const lines: string[] = [];
    const sheets: number[][] = [];
    const offstage: any[] = [];
    const visit = (node: any, depth: number) => {
      const additive = node.blendMode === 'add';
      const row: Record<string, unknown> = {
        kind: node.renderPipeId ?? 'container',
        label: node.label && node.label !== 'Container' ? node.label : undefined,
        at: round([node.position.x, node.position.y]),
        scale: round([node.scale.x, node.scale.y]),
        // Pierścień figury zaczyna obrót od kąta z losowego id żetonu.
        rotation:
          node.renderPipeId === 'graphics' && node.parent?.eventMode === 'static'
            ? 'spin'
            : round(node.rotation),
        pivot: round([node.pivot.x, node.pivot.y]),
        visible: node.visible,
        // Blask migoczącej lampy oddycha z klatki na klatkę.
        alpha: additive ? 'flicker' : round(node.alpha),
        tint: node.tint,
        blend: node.blendMode,
        z: node.zIndex,
        events: node.eventMode,
        cursor: node.cursor,
        group: node.isRenderGroup || undefined,
        mask: node.mask ? 'yes' : undefined,
        hit: node.hitArea
          ? round([node.hitArea.x, node.hitArea.y, node.hitArea.radius])
          : undefined,
        anchor: node.anchor ? round([node.anchor.x, node.anchor.y]) : undefined,
        listeners: node.eventNames?.().map(String).sort().join(),
      };
      if (node.context?.instructions) {
        row.draw = node.context.instructions.map((i: any) => [
          i.action,
          style(i.data?.style),
          path(i.data?.path),
        ]);
      }
      if (typeof node.text === 'string') {
        row.text = node.text;
        row.font = round([node.style.fontSize, node.style.wordWrapWidth]);
        row.fill = node.style.fill;
      } else if (node.texture) {
        const source = node.texture.source;
        const resource = source?.resource;
        row.texture = [node.texture.width, node.texture.height];
        if (node.visible && resource === undefined && node.texture.width >= 256) {
          const { pixels, width, height } = app.renderer.extract.pixels({ target: node.texture });
          sheets.push(blocks(pixels, width, height));
          offstage.push(app.__offstage.get(source.uid));
        }
      }
      lines.push(`${'  '.repeat(depth)}${JSON.stringify(row)}`);
      for (const child of node.children) visit(child, depth + 1);
    };
    app.ticker.stop();
    visit(app.stage, 0);
    for (const container of offstage.splice(0)) {
      lines.push('— zasłona poza sceną —');
      if (container) visit(container, 1);
    }
    app.ticker.start();
    return { lines, sheets };
  });
}
