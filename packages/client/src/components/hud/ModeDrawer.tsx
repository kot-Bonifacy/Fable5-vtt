import type { CpredAttackMode, CpredHotbarWeaponGroup, CpredHotbarWeaponSlot } from '@vtt/shared';
import { CPRED_ATTACK_MODE_LABELS, CPRED_BURST_AMMO_COST } from '@vtt/shared';

/**
 * The fire modes of one weapon, opened under its tile (the shape Argon's HUD
 * uses for variants of one item).
 *
 * Full names here, not the chips from the tile: this is the place where the
 * choice is *made*, and „Ogień zaporowy" is what the rulebook calls it. The
 * price in rounds is spelled out for the same reason — ten of them is the whole
 * reason a burst is a decision rather than a default.
 */
export function ModeDrawer({
  group,
  current,
  onPick,
}: {
  group: CpredHotbarWeaponGroup;
  current: CpredAttackMode;
  onPick: (slot: CpredHotbarWeaponSlot) => void;
}) {
  return (
    <ul className="hud-modes">
      {group.modes.map((slot) => (
        <li key={slot.id}>
          <button
            type="button"
            className={`hud-mode${slot.mode === current ? ' hud-mode--current' : ''}${
              slot.disabled ? ' hud-mode--refused' : ''
            }`}
            title={slot.disabled ?? slot.hint}
            aria-current={slot.mode === current}
            onClick={() => onPick(slot)}
          >
            <span className="hud-mode-name">{CPRED_ATTACK_MODE_LABELS[slot.mode]}</span>
            {slot.mode !== 'single' && (
              <span className="hud-mode-cost">{CPRED_BURST_AMMO_COST} naboi</span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}
