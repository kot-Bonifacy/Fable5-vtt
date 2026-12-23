import type { TokenHp, TokenLight } from '@vtt/shared';
import type { Token } from '../../generated/prisma/client.js';
import { isSheetLightShape, sheetWoundStatuses } from '../../sheets.js';
import type { RealtimeDeps } from '../registry.js';
import { parseStatuses } from '../token-rows.js';

/**
 * To, co karta zapisuje na figurze: światło z ręki i naklejki ran (etap 92k).
 */

/**
 * Puts the sheet's carried light onto a token (31.10.2026 — a lit torch in the
 * inventory lights the figure). `null` means the sheet carries nothing that
 * glows: a lamp the sheet once gave is taken off, one the GM gave by hand stays.
 *
 * A token without a lamp gets the sheet's one even while it is off, so the
 * „Zapal latarkę" switch shows up on the map the moment the torch is bought.
 * Lighting it takes the lit item's radii and colour; while it stays lit, the
 * GM's tweaks to the radii in „Edytuj…" are left alone.
 */
export async function syncSheetLight(
  deps: RealtimeDeps,
  token: Token,
  light: TokenLight | null,
): Promise<Token> {
  const hasLamp = token.lightBrightM > 0 || token.lightDimM > 0;
  if (!light) {
    // The torch left the pack (given away, dropped, sold): a lamp shaped like
    // a carried item goes with it. A lamp the GM shaped by hand stays.
    const carried =
      hasLamp &&
      isSheetLightShape({
        brightM: token.lightBrightM,
        dimM: token.lightDimM,
        color: token.lightColor,
        flicker: token.lightFlicker,
      });
    if (!carried) return token;
    return deps.ctx.prisma.token.update({
      where: { id: token.id },
      data: { lightBrightM: 0, lightDimM: 0, lightOn: false },
    });
  }
  if (hasLamp && token.lightOn === light.on) return token;
  const reshape = !hasLamp || (light.on && !token.lightOn);
  return deps.ctx.prisma.token.update({
    where: { id: token.id },
    data: {
      lightOn: light.on,
      ...(reshape
        ? {
            lightBrightM: light.brightM,
            lightDimM: light.dimM,
            lightColor: light.color,
            lightFlicker: light.flicker,
          }
        : {}),
    },
  });
}

/**
 * Writes the system's wound statuses onto a token when its HP crossed a
 * threshold. Statuses the GM set by hand are left alone — only the managed
 * wound ids are added or removed.
 */
export async function syncWoundStatuses(
  deps: RealtimeDeps,
  token: Token,
  hp: TokenHp | null,
): Promise<Token> {
  const current = parseStatuses(token.statuses);
  const next = sheetWoundStatuses(current, hp);
  if (next.length === current.length && next.every((id, index) => id === current[index])) {
    return token;
  }
  return deps.ctx.prisma.token.update({
    where: { id: token.id },
    data: { statuses: JSON.stringify(next) },
  });
}
