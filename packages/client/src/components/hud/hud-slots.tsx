import { formatMetres, type CpredHotbarSlot, type CpredSlotCost } from '@vtt/shared';
import { HudIcon } from '../HudIcon.js';
import { useHudTip, type HudTipContent } from '../HudTip.js';

/** Czym się płaci, słowami — to samo, co znaczek na przycisku mówi kształtem. */
function costText(slot: CpredHotbarSlot): string {
  if (slot.cost === 'net') return 'Akcja Sieciowa';
  if (slot.cost === 'action') return 'Akcja';
  if (slot.cost === 'free') return 'za darmo';
  return slot.kind === 'action' && slot.moveCostM !== null
    ? `${formatMetres(slot.moveCostM)} ruchu`
    : 'Akcja Ruchu';
}

/**
 * Znaczek kosztu: kropka to Akcja, skośna kreska to metry ruchu — te same
 * kształty, którymi budżet tury nad bronią pokazuje, co jeszcze zostało.
 */
export function CostMark({ cost }: { cost: CpredSlotCost }) {
  if (cost === 'free') return null;
  return <span className={`hud-cost hud-cost--${cost}`} aria-hidden />;
}

export function slotTip(slot: CpredHotbarSlot): HudTipContent {
  return {
    title: slot.label,
    cost: costText(slot),
    body: slot.hint,
    refusal: slot.disabled,
  };
}

/**
 * Przycisk z samą ikoną: rzadka akcja w rządku pod średnimi kaflami albo
 * przeładowanie i usuwanie usterki na kaflu swojej broni (`tool`).
 *
 * Nazwa zostaje w drzewie dla czytników i testów (`.hud-slot-label`); na
 * ekranie mówi ją dymek, razem z kosztem i opisem. Linijka z nazwą pod
 * rządkiem ikon i cyfry klawiszy zniknęły 11.11.2026 (MG: nadmiarowe).
 */
export function IconSlot({
  slot,
  armed,
  tool,
  onActivate,
}: {
  slot: CpredHotbarSlot;
  armed: boolean;
  tool?: boolean;
  onActivate: () => void;
}) {
  const tip = useHudTip(slotTip(slot));
  return (
    <button
      type="button"
      className={`hud-slot hud-slot--icon hud-slot--${slot.kind}${tool ? ' hud-slot--tool' : ''}${
        armed ? ' hud-slot--armed' : ''
      }${slot.disabled ? ' hud-slot--refused' : ''}`}
      onClick={onActivate}
      {...tip}
    >
      <HudIcon name={slot.icon} className="hud-slot-icon" />
      <span className="visually-hidden">
        <span className="hud-slot-label">{slot.label}</span> — {costText(slot)}
      </span>
      <CostMark cost={slot.cost} />
    </button>
  );
}

/** Średni kafel: ikona, nazwa i koszt słowami — akcje brane co turę. */
export function MediumSlot({
  slot,
  armed,
  onActivate,
}: {
  slot: CpredHotbarSlot;
  armed: boolean;
  onActivate: () => void;
}) {
  const tip = useHudTip(slotTip(slot));
  return (
    <button
      type="button"
      className={`hud-slot hud-slot--medium hud-slot--${slot.kind}${armed ? ' hud-slot--armed' : ''}${
        slot.disabled ? ' hud-slot--refused' : ''
      }`}
      onClick={onActivate}
      {...tip}
    >
      <HudIcon name={slot.icon} className="hud-slot-icon" />
      <span className="hud-slot-body">
        <span className="hud-slot-label">{slot.label}</span>
        <span className="hud-slot-cost">
          <CostMark cost={slot.cost} />
          {/* Na kaflu krótko („8 m”) — pełne „8 m ruchu” mówi dymek. */}
          <span>
            {slot.kind === 'action' && slot.moveCostM !== null
              ? formatMetres(slot.moveCostM)
              : costText(slot)}
          </span>
        </span>
      </span>
    </button>
  );
}
