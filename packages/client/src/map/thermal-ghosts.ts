import type { ThermalBlip, ThermalBlipSize } from '@vtt/shared';

/**
 * Ostatnia znana pozycja sygnatury (etap 75b) — wyblakłe „?” tam, gdzie
 * termowizja ostatnio widziała plamę, która zniknęła z listy.
 *
 * Liczy się wyłącznie z tego, co klient już dostał: serwer nie wie o „?”
 * i nie przysyła niczego nowego. „?” trwa do końca **następnej** rundy walki,
 * a poza walką 10 s; nie powstaje (i znika), gdy w tym miejscu stoi widziana
 * figura — plama po prostu stała się kimś, kogo widać.
 */
export interface ThermalGhost {
  /** Id sygnatury, po której zostało — wraca, gdy sygnatura wraca. */
  id: string;
  x: number;
  y: number;
  size: ThermalBlipSize;
  /** Runda walki, po której „?” gaśnie (gaśnie, gdy runda > `untilRound`); null poza walką. */
  untilRound: number | null;
  /** Chwila (ms), po której gaśnie poza walką; null w walce. */
  untilMs: number | null;
}

/** Jak długo „?” zostaje poza walką. */
export const THERMAL_GHOST_MS = 10_000;

/** Dokąd sięga „w tym miejscu” — ułamek pola od środka figury. */
const SAME_SPOT_SQUARES = 0.75;

export interface GhostClock {
  /** Runda walki na oglądanej scenie; null poza walką. */
  round: number | null;
  now: number;
}

/**
 * Nowa lista „?” po nadejściu listy sygnatur: sygnatury, które zniknęły,
 * zostawiają „?”, a te, które wróciły, je zabierają.
 */
export function nextThermalGhosts(
  ghosts: readonly ThermalGhost[],
  previous: readonly ThermalBlip[],
  next: readonly ThermalBlip[],
  clock: GhostClock,
): ThermalGhost[] {
  const present = new Set(next.map((blip) => blip.id));
  const kept = ghosts.filter((ghost) => !present.has(ghost.id));
  const known = new Set(kept.map((ghost) => ghost.id));
  for (const blip of previous) {
    if (present.has(blip.id) || known.has(blip.id)) continue;
    kept.push({
      id: blip.id,
      x: blip.x,
      y: blip.y,
      size: blip.size,
      untilRound: clock.round === null ? null : clock.round + 1,
      untilMs: clock.round === null ? clock.now + THERMAL_GHOST_MS : null,
    });
  }
  return kept;
}

/**
 * „?”, które jeszcze widać: nie wygasłe i nie tam, gdzie stoi widziana
 * figura. Walka, która zaczęła się po zniknięciu plamy, liczy je od swojej
 * rundy, a koniec walki zostawia im najwyżej 10 s.
 */
export function liveThermalGhosts(
  ghosts: readonly ThermalGhost[],
  clock: GhostClock,
  seen: readonly { x: number; y: number }[],
  squarePx: number,
): ThermalGhost[] {
  const reach = squarePx * SAME_SPOT_SQUARES;
  return ghosts.filter((ghost) => {
    if (ghost.untilRound !== null) {
      if (clock.round !== null && clock.round > ghost.untilRound) return false;
    } else if (ghost.untilMs !== null && clock.now > ghost.untilMs) {
      return false;
    }
    return !seen.some((spot) => Math.hypot(spot.x - ghost.x, spot.y - ghost.y) <= reach);
  });
}

/**
 * Przy zmianie zegara (walka zaczęła się albo skończyła) „?” przechodzi na
 * miarę nowego trybu, żeby nie wisiało na zawsze.
 */
export function rebaseThermalGhosts(
  ghosts: readonly ThermalGhost[],
  clock: GhostClock,
): ThermalGhost[] {
  return ghosts.map((ghost) => {
    if (clock.round === null && ghost.untilMs === null) {
      return { ...ghost, untilRound: null, untilMs: clock.now + THERMAL_GHOST_MS };
    }
    if (clock.round !== null && ghost.untilRound === null) {
      return { ...ghost, untilRound: clock.round + 1, untilMs: null };
    }
    return ghost;
  });
}
