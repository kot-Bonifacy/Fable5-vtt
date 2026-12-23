import type { ReactNode } from 'react';

/** `hint` becomes a tooltip — the place to explain a rulebook abbreviation. */
export function Stat({
  label,
  value,
  hint,
  wide = false,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  /** Zdanie zamiast liczby — cała szerokość karty. */
  wide?: boolean;
}) {
  return (
    <div className={`compendium-stat ${wide ? 'compendium-stat--wide' : ''}`}>
      <dt {...(hint ? { title: hint } : {})}>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
