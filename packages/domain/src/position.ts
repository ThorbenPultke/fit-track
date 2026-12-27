export function byPosition<T extends { id: string; fields: { position: number } }>(a: T, b: T) {
  return a.fields.position - b.fields.position || (a.id < b.id ? -1 : 1);
}

export function nextPosition(rows: { fields: { position: number } }[]): number {
  return rows.reduce((last, row) => Math.max(last, row.fields.position), 0) + 1;
}

/**
 * The position that moves the row at `index` by one place, or null at the end of the list.
 * Only the moved row changes, so moves made on two devices do not undo each other.
 */
export function movedPosition(
  sorted: { fields: { position: number } }[],
  index: number,
  direction: -1 | 1,
): number | null {
  const neighbour = sorted[index + direction]?.fields.position;
  if (neighbour === undefined) return null;
  const beyond = sorted[index + 2 * direction]?.fields.position;
  return beyond === undefined ? neighbour + direction : (neighbour + beyond) / 2;
}
