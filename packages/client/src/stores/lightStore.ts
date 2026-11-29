import { create } from 'zustand';
import type {
  LightGlow,
  LightLevel,
  LightMask,
  LightView,
  StandingLight,
  StateSyncPayload,
} from '@vtt/shared';

/**
 * Light of the viewed scene (stage 18b).
 *
 * Split from `wallStore` along the same seam the server splits on — „what blocks
 * sight" versus „what lights it" — and holding, again, two things that look alike
 * but belong to different people:
 *
 *  - **`lights`** is GM data. A player's socket never receives a lamp row (a
 *    light's shape is the shape of the room it stands in), so for a player this
 *    list is always empty and the light markers draw nothing.
 *  - **`mask`** is what a player gets *instead*: the light levels of the ground
 *    they can already see, computed on the server and clipped to their own field
 *    of view. Null means the scene is not dark, so nothing is gated on light.
 *
 * `glows` is the coloured tint layer — the lamps this viewer can actually see.
 * It carries no geometry beyond a circle each.
 */
interface LightStoreState {
  /** GM only; ascending by id. */
  lights: LightView[];
  /** Light levels inside this viewer's field of view; null on a lit scene. */
  mask: LightMask | null;
  glows: LightGlow[];
  /**
   * „Stoisz w świetle” (etap 75d): światło pod własnymi figurami gracza, po id
   * figury. Nowy obiekt tylko przy zmianie treści — mapa przerysowuje żetony,
   * gdy ten się zmieni, a `vision:sync` w marszu leci dziesięć razy na sekundę.
   */
  standing: ReadonlyMap<string, LightLevel>;

  applySync: (payload: StateSyncPayload) => void;
  setLights: (sceneId: string, lights: LightView[]) => void;
  setVisionLight: (
    mask: LightMask | null,
    glows: LightGlow[],
    standing?: readonly StandingLight[],
  ) => void;
}

const NO_STANDING: ReadonlyMap<string, LightLevel> = new Map();

/** Ta sama mapa, gdy nic się nie zmieniło — żeby nie budzić przerysowania żetonów. */
function nextStanding(
  current: ReadonlyMap<string, LightLevel>,
  entries: readonly StandingLight[] | undefined,
): ReadonlyMap<string, LightLevel> {
  const list = entries ?? [];
  if (list.length === 0) return current.size === 0 ? current : NO_STANDING;
  if (
    list.length === current.size &&
    list.every((entry) => current.get(entry.tokenId) === entry.level)
  ) {
    return current;
  }
  return new Map(list.map((entry) => [entry.tokenId, entry.level]));
}

export const useLightStore = create<LightStoreState>((set) => ({
  lights: [],
  mask: null,
  glows: [],
  standing: NO_STANDING,

  applySync: (payload) =>
    set((state) => ({
      lights: payload.lights,
      mask: payload.vision?.light ?? null,
      glows: payload.vision?.glows ?? [],
      standing: nextStanding(state.standing, payload.vision?.standingLight),
    })),

  setLights: (_sceneId, lights) => set({ lights }),
  setVisionLight: (mask, glows, standing) =>
    set((state) => ({ mask, glows, standing: nextStanding(state.standing, standing) })),
}));

/** The light a click lands on: nearest centre within `tolerance`, else null. */
export function pickLightAt(
  lights: readonly LightView[],
  point: { x: number; y: number },
  tolerance: number,
): LightView | null {
  let best: LightView | null = null;
  let bestDistance = tolerance;
  for (const light of lights) {
    const distance = Math.hypot(point.x - light.x, point.y - light.y);
    if (distance <= bestDistance) {
      bestDistance = distance;
      best = light;
    }
  }
  return best;
}
