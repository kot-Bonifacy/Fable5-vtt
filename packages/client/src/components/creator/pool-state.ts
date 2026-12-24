/** Colour of a pool line: over the pool, spent exactly, or points still to give out. */
export function poolStateClass(spent: number, pool: number): string {
  if (spent > pool) return 'creator-pool--over';
  return spent === pool ? 'creator-pool--done' : 'creator-pool--open';
}
