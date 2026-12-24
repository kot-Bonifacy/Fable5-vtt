import { useEffect, useRef, useState } from 'react';
import { formatMetres, type NetDeviceMoveSlot, type NetDeviceVerbSlot } from '@vtt/shared';
import { HudIcon } from '../HudIcon.js';
import { useHudTip } from '../HudTip.js';
import { CostMark } from './hud-slots.js';

const DEVICE_VERB_GLYPHS: Partial<Record<string, string>> = { off: '⏻' };

/** Glif przycisku: obrót kamery ma dwa, w lewo i w prawo (10.12). */
function deviceVerbGlyph(slot: NetDeviceVerbSlot): string {
  if (slot.verb === 'turn') return slot.turnDirection === -1 ? '↺' : '↻';
  return DEVICE_VERB_GLYPHS[slot.verb] ?? '⚙';
}

/**
 * Czynność przejętego urządzenia poza strzałem (etap 70b): obrót kamery
 * („W lewo” / „W prawo”, 10.12) i „Wyłącz”. Średni kafel jak Bieg i Skok —
 * bierze się je co turę.
 *
 * Obrót działa **przytrzymaniem** (zlecenie MG z 10.12): wciśnięcie zaczyna,
 * puszczenie kończy. Wskaźnik jest przechwytywany, więc zjechanie kursorem
 * z kafla nie zostawia kamery kręcącej się bez końca; z klawiatury to samo
 * robi Enter albo spacja trzymane na kaflu.
 */
export function DeviceVerbTile({
  slot,
  onActivate,
  onHold,
}: {
  slot: NetDeviceVerbSlot;
  onActivate: () => void;
  onHold: (holding: boolean) => void;
}) {
  const [holding, setHolding] = useState(false);
  // Kafel znikający w trakcie przytrzymania (utrata węzła, zmiana zaznaczenia)
  // też puszcza obrót — inaczej kamera kręciłaby się bez ręki.
  const release = useRef<(() => void) | null>(null);
  release.current = holding ? () => onHold(false) : null;
  useEffect(() => () => release.current?.(), []);
  const cost =
    slot.cost === 'net' ? 'Akcja Sieciowa' : slot.cost === 'action' ? 'czynność' : 'za darmo';
  const turn = slot.verb === 'turn';
  const title = turn ? `Obróć ${slot.label.toLocaleLowerCase('pl')}` : slot.label;
  const tip = useHudTip({ title, cost, body: slot.hint, refusal: slot.disabled });
  const hold = (next: boolean) => {
    if (next === holding) return;
    setHolding(next);
    onHold(next);
  };
  const holdProps = turn
    ? {
        onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          hold(true);
        },
        onPointerUp: () => hold(false),
        onPointerCancel: () => hold(false),
        onLostPointerCapture: () => hold(false),
        onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => {
          if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) {
            event.preventDefault();
            hold(true);
          }
        },
        onKeyUp: (event: React.KeyboardEvent<HTMLButtonElement>) => {
          if (event.key === 'Enter' || event.key === ' ') hold(false);
        },
        onBlur: (event: React.FocusEvent<HTMLElement>) => {
          tip.onBlur(event);
          hold(false);
        },
      }
    : { onClick: onActivate };
  return (
    <button
      type="button"
      className={`hud-slot hud-slot--medium hud-slot--action${holding ? ' hud-slot--armed' : ''}${
        slot.disabled ? ' hud-slot--refused' : ''
      }`}
      data-device-verb={turn ? (slot.turnDirection === -1 ? 'turn-left' : 'turn-right') : slot.verb}
      {...tip}
      {...holdProps}
    >
      <span className="hud-slot-icon hud-device-glyph" aria-hidden>
        {deviceVerbGlyph(slot)}
      </span>
      <span className="hud-slot-body">
        <span className="hud-slot-label">{slot.label}</span>
        <span className="hud-slot-cost">
          <CostMark cost={slot.cost} />
          <span>{cost}</span>
        </span>
      </span>
    </button>
  );
}

/**
 * Kafel „Ruch” przejętego drona (etap 70c): ile metrów zostało z aktywacji
 * i czym się za nie płaci. Jeździ się klikiem w podłoże — kafel bierze figurę
 * w rękę i mówi zdaniem, dokąd kliknąć (albo czemu nie).
 */
export function DeviceMoveTile({
  slot,
  onActivate,
}: {
  slot: NetDeviceMoveSlot;
  onActivate: () => void;
}) {
  const cost =
    slot.cost === 'net' ? 'Akcja Sieciowa' : slot.cost === 'action' ? 'z aktywacji' : 'za darmo';
  const metres = slot.metres === null ? 'bez limitu' : formatMetres(slot.metres);
  const tip = useHudTip({
    title: slot.label,
    cost: slot.metres === null ? cost : `${metres} · ${cost}`,
    body: slot.hint,
    refusal: slot.disabled,
  });
  return (
    <button
      type="button"
      className={`hud-slot hud-slot--medium hud-slot--action${slot.disabled ? ' hud-slot--refused' : ''}`}
      data-device-move
      onClick={onActivate}
      {...tip}
    >
      <HudIcon name="move" className="hud-slot-icon" />
      <span className="hud-slot-body">
        <span className="hud-slot-label">{slot.label}</span>
        <span className="hud-slot-cost">
          <CostMark cost={slot.cost === 'net' ? 'net' : 'move'} />
          <span data-device-metres>{metres}</span>
        </span>
      </span>
    </button>
  );
}
