import {
  distanceToRect,
  metresForRules,
  metresPerPixel,
  reachMetresBetweenTokens,
  type Rect,
  type SceneView,
  type ScenePoint,
  type TokenView,
} from '@vtt/shared';

/**
 * „Podejdź sam” (zaległość z 20.12.2026, decyzja MG) — czysta geometria: kiedy
 * figura sięga celu i gdzie ma stanąć, żeby sięgnęła.
 *
 * Cel to figura (handlarz, lekarz, pojemnik, ciało, pacjent) albo prostokąt
 * (strefa przy rozbrajaniu). Miara jest **ta sama co na serwerze**:
 * figura ↔ figura `reachMetresBetweenTokens` zaokrąglone `metresForRules`
 * (pola ze skosami, #24), figura ↔ strefa — środek figury od prostokąta
 * (`zone:disarm`). Zasięg w metrach podaje wołający: rdzeń mapy nie zna
 * `CPRED_MELEE_REACH_M` (separacja rdzeń / system).
 */
export type ApproachTarget =
  { kind: 'token'; token: Pick<TokenView, 'x' | 'y' | 'size'> } | { kind: 'rect'; rect: Rect };

type ApproachScene = Pick<SceneView, 'grid' | 'metersPerSquare'> &
  Partial<Pick<SceneView, 'gridMode'>>;

/** Czy figura o lewym górnym rogu `corner` i rozmiarze `size` sięga celu. */
export function reachesTarget(
  corner: ScenePoint,
  size: number,
  target: ApproachTarget,
  reachM: number,
  scene: ApproachScene,
): boolean {
  if (target.kind === 'token') {
    const metres = metresForRules(
      reachMetresBetweenTokens({ x: corner.x, y: corner.y, size }, target.token, scene),
    );
    return metres <= reachM;
  }
  const perPixel = metresPerPixel(scene);
  if (!(perPixel > 0)) return true;
  const half = (size * scene.grid.sizePx) / 2;
  const centre = { x: corner.x + half, y: corner.y + half };
  return distanceToRect(centre, target.rect) * perPixel <= reachM + 1e-6;
}

/** Prostokąt celu w pikselach sceny — figura to jej kwadrat. */
function targetBox(target: ApproachTarget, cell: number): Rect {
  if (target.kind === 'rect') return target.rect;
  const extent = target.token.size * cell;
  return { x: target.token.x, y: target.token.y, width: extent, height: extent };
}

/** Czy ciało figury (kwadrat od `corner`) wchodzi na prostokąt — z włosem luzu na krawędziach. */
function overlapsBox(corner: ScenePoint, extent: number, box: Rect): boolean {
  const slack = 1e-3;
  return (
    corner.x < box.x + box.width - slack &&
    corner.x + extent > box.x + slack &&
    corner.y < box.y + box.height - slack &&
    corner.y + extent > box.y + slack
  );
}

/**
 * Miejsca (lewe górne rogi), z których figura sięga celu, od najbliższego.
 *
 * Kandydaci leżą na siatce **idącej figury** — co pole od miejsca, gdzie stoi —
 * więc figura na siatce zostaje na siatce, a figura poza nią nie skacze na nią
 * w pół kroku (serwer i tak przyciąga lądowanie). Odpadają miejsca na samym
 * celu: na pojemniku czy handlarzu nie da się stanąć, a w strefę rozbrajający
 * nie wchodzi. Czy da się tam dojść i stanąć, rozstrzyga potem planer trasy.
 */
export function approachCandidates(
  walker: Pick<TokenView, 'x' | 'y' | 'size'>,
  target: ApproachTarget,
  reachM: number,
  scene: ApproachScene,
): ScenePoint[] {
  const cell = scene.grid.sizePx;
  if (!(cell > 0)) return [];
  const perPixel = metresPerPixel(scene);
  const reachCells = perPixel > 0 ? Math.ceil(reachM / (perPixel * cell)) + 1 : 2;
  const extent = walker.size * cell;
  const box = targetBox(target, cell);
  const fromCol = Math.floor((box.x - extent - walker.x) / cell) - reachCells;
  const toCol = Math.ceil((box.x + box.width - walker.x) / cell) + reachCells;
  const fromRow = Math.floor((box.y - extent - walker.y) / cell) - reachCells;
  const toRow = Math.ceil((box.y + box.height - walker.y) / cell) + reachCells;
  const found: { corner: ScenePoint; distance: number }[] = [];
  for (let col = fromCol; col <= toCol; col++) {
    for (let row = fromRow; row <= toRow; row++) {
      const corner = { x: walker.x + col * cell, y: walker.y + row * cell };
      if (overlapsBox(corner, extent, box)) continue;
      if (!reachesTarget(corner, walker.size, target, reachM, scene)) continue;
      found.push({ corner, distance: Math.hypot(col, row) });
    }
  }
  found.sort((a, b) => a.distance - b.distance);
  return found.map((entry) => entry.corner);
}
