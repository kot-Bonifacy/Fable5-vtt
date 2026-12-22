/** Row ids are short and random, exactly like the ones the sheet editor mints. */
export function nextRowId(): string {
  return Math.random().toString(36).slice(2, 10);
}
