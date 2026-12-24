import type { CpredHotbarVisionOption, CpredHotbarVisionSlot } from '@vtt/shared';
import { HudIcon } from '../HudIcon.js';
import { useHudTip } from '../HudTip.js';

/**
 * Wzrok (MG 29.11.2026): własny rządek ikon pod PANCERZ · RUCH · EMP, a nie
 * kafel w „Akcjach” — tryb wzroku mówi, jaka postać jest, a nie co robi.
 * Same ikony, bez ramek i napisów; nazwę i skutek trybu mówi dymek. Klik
 * wybiera tryb od razu, bez kręcenia w kółko.
 */
export function VisionBar({
  slot,
  onPick,
}: {
  slot: CpredHotbarVisionSlot;
  onPick: (option: CpredHotbarVisionOption) => void;
}) {
  return (
    <div className="hud-sight" role="radiogroup" aria-label="Wzrok" data-testid="hud-sight">
      {slot.options.map((option) => (
        <VisionOption
          key={option.mode}
          option={option}
          on={option.mode === slot.mode}
          onPick={() => onPick(option)}
        />
      ))}
    </div>
  );
}

function VisionOption({
  option,
  on,
  onPick,
}: {
  option: CpredHotbarVisionOption;
  on: boolean;
  onPick: () => void;
}) {
  const tip = useHudTip({ title: option.label, body: option.hint });
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      className={`hud-sight-mode${on ? ' hud-sight-mode--on' : ''}`}
      data-mode={option.mode}
      onClick={on ? undefined : onPick}
      {...tip}
    >
      <HudIcon name={option.icon} className="hud-sight-icon" />
      <span className="visually-hidden">{option.label}</span>
    </button>
  );
}
