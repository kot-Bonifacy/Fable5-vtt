import { useEffect } from 'react';
import type { HudContext } from '../../hud.js';
import { useHudStore } from '../../stores/hudStore.js';

/**
 * A freshly selected figure comes with its first weapon in hand.
 *
 * That is what makes a click on an enemy mean something without a mode: in
 * the games this HUD is modelled on you do not „equip" before shooting, you
 * click. Only the first *usable* weapon is taken — arming an empty magazine
 * would put a crosshair on a gun that cannot fire.
 *
 * Steering is the condition, not merely being on screen: the rail describes a
 * figure by default, and a panel that raised a gun the moment it opened would
 * turn „look at my character" into „aim at whatever I click next".
 */
export function useWeaponInHand({ token, steering, slots }: HudContext): void {
  useEffect(() => {
    const state = useHudStore.getState();
    if (!token || !steering) {
      if (state.activeWeapon) state.setActiveWeapon(null);
      return;
    }
    if (state.activeWeapon?.tokenId === token.id) {
      // A weapon put away or crowded out of the hands leaves the cursor too:
      // the bar kept „W ręku: nóż" under a greyed knife after the rifle came
      // out (25.09). Only that — an empty magazine or a spent Action keeps it,
      // since the player's next move is to reload or wait, not to switch.
      const held = state.activeWeapon.slotId;
      const current = slots.find((entry) => entry.id === held);
      if (current && !(current.kind === 'weapon' && current.outOfHand)) return;
    }
    const slot = slots.find((entry) => entry.kind === 'weapon' && !entry.disabled);
    if (!slot || slot.kind !== 'weapon') {
      state.setActiveWeapon(null);
      return;
    }
    state.setActiveWeapon({
      tokenId: token.id,
      slotId: slot.id,
      weaponRowId: slot.weaponRowId,
      attachmentId: slot.attachmentId,
      mode: slot.mode,
      name: slot.modeLabel ? `${slot.label} — ${slot.modeLabel}` : slot.label,
      melee: slot.melee,
      pointTarget: slot.pointTarget,
      ...(slot.coneRangeM !== null ? { coneRangeM: slot.coneRangeM } : {}),
    });
  }, [token, steering, slots]);
}
