interface Row {
  fields: { supersetId?: string | null | undefined };
}

/** Whether the row belongs to the same superset as its neighbour before or after it. */
export function supersetLinks(sorted: Row[], index: number): { previous: boolean; next: boolean } {
  const id = sorted[index]?.fields.supersetId;
  const same = (other: Row | undefined) => Boolean(id) && other?.fields.supersetId === id;
  return { previous: same(sorted[index - 1]), next: same(sorted[index + 1]) };
}
