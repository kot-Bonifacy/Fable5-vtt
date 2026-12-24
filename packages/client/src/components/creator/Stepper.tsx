import type { HTMLAttributes, KeyboardEvent } from 'react';

type Direction = 'up' | 'down';

function directionOf(key: string): Direction | null {
  if (key === 'ArrowUp' || key === 'ArrowRight' || key === '+') return 'up';
  if (key === 'ArrowDown' || key === 'ArrowLeft' || key === '-') return 'down';
  return null;
}

/**
 * „− 4 +”: Cecha albo poziom Umiejętności o krok naraz.
 *
 * Naprawa 2b: the level is one keyboard stop — arrows step it the way the
 * buttons do, and the buttons stay out of the Tab order (66 rows × 2).
 */
export function Stepper({
  text,
  zero,
  locked = false,
  down,
  up,
  onStep,
  ...spin
}: {
  text: number | string;
  /** Nic jeszcze nie wydane — wartość wyszarzona. */
  zero: boolean;
  locked?: boolean;
  down: { title: string; possible: boolean };
  up: { title: string; possible: boolean };
  onStep: (direction: Direction) => void;
} & HTMLAttributes<HTMLElement> & { 'data-creation-field'?: string }) {
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const direction = directionOf(event.key);
    if (!direction || locked) return;
    event.preventDefault();
    if ((direction === 'up' ? up : down).possible) onStep(direction);
  }
  const button = (direction: Direction, sign: string) => {
    const { title, possible } = direction === 'up' ? up : down;
    return (
      <button
        type="button"
        className="small-button"
        tabIndex={-1}
        title={title}
        aria-label={title}
        disabled={locked || !possible}
        onClick={() => onStep(direction)}
      >
        {sign}
      </button>
    );
  };
  return (
    <span className="creator-skill-controls">
      {button('down', '−')}
      <strong
        className={`creator-skill-level${zero ? ' creator-skill-level--zero' : ''}`}
        role="spinbutton"
        tabIndex={locked ? -1 : 0}
        aria-disabled={locked || undefined}
        onKeyDown={onKeyDown}
        {...spin}
      >
        {text}
      </strong>
      {button('up', '+')}
    </span>
  );
}
