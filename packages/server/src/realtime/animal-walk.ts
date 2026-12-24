import type { ScenePoint, SessionUser, TokenView } from '@vtt/shared';
import {
  CREATURE_RUN_M_PER_S,
  TOKEN_MOVE_RATE_HZ,
  metresPerPixel,
  overlapsFigure,
  pointAlongRoute,
  routeLengths,
} from '@vtt/shared';
import type { DogScene } from './animal-senses.js';
import type { RealtimeDeps } from './registry.js';
import { toSceneView } from './scene-rows.js';
import { performTokenMove } from './tokens/move.js';
import { approveWalk, endWalk, isCurrentWalk } from './walks.js';

/**
 * Marsz psa klatkami — jedna pętla dla spaceru (`animal-roam.ts`) i dla tury
 * w walce (`animal-senses.ts`). Samo lądowanie (`final`) klient pokazuje jako
 * skok na miejsce, więc drogę psa zawsze prowadzi się tędy.
 */

/**
 * Co tyle idzie klatka marszu psa — 20 na sekundę, jak marsz gracza
 * (`TOKEN_MOVE_RATE_HZ`); testy skracają (`config.animalFrameMs`).
 */
export const ANIMAL_FRAME_MS = 1000 / TOKEN_MOVE_RATE_HZ;

export function animalFrameMs(deps: RealtimeDeps): number {
  return deps.ctx.config.animalFrameMs ?? ANIMAL_FRAME_MS;
}

/**
 * Prowadzi psa po trasie i stawia go na wolnym polu. `false` — marsz przejęła
 * ręka albo zatrzymał go serwer (zauważenie, ukryta rzecz). Odmowa leci wyjątkiem.
 */
export async function walkDogRoute(
  deps: RealtimeDeps,
  owner: SessionUser,
  dog: Pick<DogScene, 'scene' | 'token' | 'seen'>,
  route: ScenePoint[],
  options: {
    /** Najwyżej tyle metrów, dociągnięte do najbliższego wolnego pola. */
    maxM?: number;
    occupied?: readonly Pick<TokenView, 'x' | 'y' | 'size'>[];
    /** Pies ma przerwać marsz — staje na najbliższym wolnym polu trasy. */
    interrupted?: () => boolean;
  } = {},
): Promise<boolean> {
  const tokenId = dog.token.id;
  const cell = dog.scene.gridSizePx;
  const perPixel = metresPerPixel(toSceneView(dog.scene));
  const taken = [...dog.seen.filter((row) => row.id !== tokenId), ...(options.occupied ?? [])];
  const free = (point: ScenePoint) =>
    !taken.some((row) => overlapsFigure(point, dog.token.size, cell, row));
  const lengths = routeLengths(route);
  /** Pierwsze wolne pole trasy nie bliżej niż `from` pikseli od startu. */
  const stopAt = (from: number) => {
    const index = route.findIndex((point, i) => i > 0 && lengths[i]! >= from && free(point));
    return lengths[index < 0 ? route.length - 1 : index]!;
  };
  let end = options.maxM === undefined ? lengths.at(-1)! : stopAt(options.maxM / perPixel);
  const walk = approveWalk(tokenId, { userId: owner.id, sceneId: dog.scene.id, route });
  const stepPx = (CREATURE_RUN_M_PER_S * ANIMAL_FRAME_MS) / 1000 / perPixel;
  const move = (distance: number, final: boolean) => {
    const at = pointAlongRoute(route, distance);
    return performTokenMove(deps, {
      campaignId: dog.scene.campaignId,
      user: owner,
      payload: { tokenId, x: at.x, y: at.y, final },
    });
  };
  // Czas obsługi klatki wlicza się w odstęp — inaczej pies biegłby tym wolniej,
  // im więcej serwer ma do policzenia.
  let due = Date.now();
  const nextFrame = () => {
    due = Math.max(due + animalFrameMs(deps), Date.now());
    return new Promise<void>((done) => setTimeout(done, due - Date.now()).unref());
  };
  try {
    let ending = false;
    for (let walked = stepPx; walked < end; walked += stepPx) {
      await nextFrame();
      if (!isCurrentWalk(tokenId, walk)) return false;
      if (!ending && options.interrupted?.()) {
        ending = true;
        end = Math.min(end, stopAt(walked - stepPx));
        if (walked >= end) break;
      }
      await move(walked, false);
    }
    await nextFrame();
    if (!isCurrentWalk(tokenId, walk)) return false;
    await move(end, true);
    return true;
  } finally {
    if (isCurrentWalk(tokenId, walk)) endWalk(tokenId);
  }
}
