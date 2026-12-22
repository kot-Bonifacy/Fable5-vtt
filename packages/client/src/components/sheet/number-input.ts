import type { ChangeEvent } from 'react';

/** Parses a number input; returns undefined for the transient empty state. */
export function parseNumberInput(event: ChangeEvent<HTMLInputElement>): number | undefined {
  const raw = event.target.value.trim();
  if (raw === '') return undefined;
  return Number(raw);
}
