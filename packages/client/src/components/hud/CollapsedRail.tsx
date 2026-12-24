import type { TokenView } from '@vtt/shared';
import { tokenHpShareOf } from '@vtt/shared';
import { hpRingTone } from '../../map/token-ring.js';
import { HudEndTurnCompact } from '../HudEndTurn.js';

/**
 * Collapsed is a strip, not a hole: the portrait and a sliver of the health
 * bar survive, because „I do not know how hurt I am" is not a saving of space
 * anybody asked for.
 */
export function CollapsedRail({ token, onOpen }: { token: TokenView | null; onOpen: () => void }) {
  return (
    <aside className="hud-rail hud-rail--collapsed" aria-label="Panel aktywnej postaci (zwinięty)">
      <button
        type="button"
        className="hud-collapse"
        title="Pokaż panel postaci i pasek akcji"
        aria-label="Pokaż panel postaci"
        onClick={onOpen}
      >
        ▸
      </button>
      {token && (
        <span className="hud-collapsed-figure" title={token.name}>
          {token.imageUrl ? (
            <img className="hud-portrait" src={token.imageUrl} alt="" />
          ) : (
            <span className="hud-portrait hud-portrait--empty">
              {token.name.trim().charAt(0).toUpperCase() || '?'}
            </span>
          )}
          {token.hp && (
            <span
              className={`hud-collapsed-hp hud-hp--${hpRingTone(tokenHpShareOf(token.hp))}`}
              title={`Punkty Wytrzymałości: ${token.hp.current}/${token.hp.max}`}
            >
              <span
                className="hud-collapsed-hp-fill"
                style={{
                  height: `${
                    token.hp.max > 0
                      ? Math.max(0, Math.min(1, token.hp.current / token.hp.max)) * 100
                      : 0
                  }%`,
                }}
              />
            </span>
          )}
        </span>
      )}
      <HudEndTurnCompact />
    </aside>
  );
}
