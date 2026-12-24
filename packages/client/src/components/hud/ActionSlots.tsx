import type { CpredHotbarSingleGroup, CpredHotbarSlot } from '@vtt/shared';
import { IconSlot, MediumSlot } from './hud-slots.js';

/**
 * Akcje z katalogu w dwóch rozmiarach (etap 69): średnie kafle po dwa
 * w rzędzie, pod nimi rządek ikon — ich nazwę, koszt i opis mówi dymek.
 */
export function ActionSlots({
  medium,
  small,
  isArmed,
  onActivate,
}: {
  medium: readonly CpredHotbarSingleGroup[];
  small: readonly CpredHotbarSingleGroup[];
  isArmed: (slot: CpredHotbarSlot) => boolean;
  onActivate: (group: CpredHotbarSingleGroup) => void;
}) {
  return (
    <>
      {medium.length > 0 && (
        <div className="hud-slots hud-slots--medium">
          {medium.map((group) => (
            <MediumSlot
              key={group.id}
              slot={group.slot}
              armed={isArmed(group.slot)}
              onActivate={() => onActivate(group)}
            />
          ))}
        </div>
      )}
      {small.length > 0 && (
        <div className="hud-slots hud-slots--small">
          {small.map((group) => (
            <IconSlot
              key={group.id}
              slot={group.slot}
              armed={isArmed(group.slot)}
              onActivate={() => onActivate(group)}
            />
          ))}
        </div>
      )}
    </>
  );
}
