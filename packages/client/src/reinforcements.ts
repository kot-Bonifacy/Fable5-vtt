import type { ReinforcementView } from '@vtt/shared';

/** „1 Rundę” / „3 Rundy” / „5 Rund” — polski liczy na trzy sposoby. */
function roundsWord(count: number): string {
  if (count === 1) return 'Rundę';
  const tens = count % 100;
  const ones = count % 10;
  if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)) return 'Rundy';
  return 'Rund';
}

/** Kiedy posiłki staną na mapie: „za 2 Rundy” albo „lada moment”. */
export function reinforcementEta(row: Pick<ReinforcementView, 'round'>, round: number): string {
  const left = row.round - round;
  return left > 0 ? `za ${left} ${roundsWord(left)}` : 'lada moment';
}

/**
 * Znacznik posiłków na pasie kolejki (decyzja MG z 16.12): kiedy staje
 * najbliższa grupa i ile jedzie za nią. Nazwy grup są długie i na pasie ucinały
 * akurat liczbę Rund, więc mówi je dymek. `null` — nikt nie jedzie.
 */
export function reinforcementNotice(
  rows: readonly ReinforcementView[],
  round: number,
): { text: string; title: string } | null {
  if (rows.length === 0) return null;
  const sorted = [...rows].sort((a, b) => a.round - b.round);
  const line = (row: ReinforcementView) =>
    `${row.label} ×${row.count} ${reinforcementEta(row, round)}`;
  const more = sorted.length > 1 ? ` (+${sorted.length - 1})` : '';
  return {
    text: `Wsparcie ${reinforcementEta(sorted[0]!, round)}${more}`,
    title: `W drodze: ${sorted.map(line).join(' · ')}`,
  };
}
