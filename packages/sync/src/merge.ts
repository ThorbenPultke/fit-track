export interface VersionedFields {
  fields: Record<string, unknown>;
  clocks: Record<string, string>;
}

/**
 * Applies a delta field by field; the later clock wins. The result does not depend on the order
 * or number of times deltas are applied, which is what makes retries and offline edits safe.
 */
export function mergeFields(
  current: VersionedFields | undefined,
  delta: VersionedFields,
): VersionedFields & { changed: boolean } {
  const fields = { ...current?.fields };
  const clocks = { ...current?.clocks };
  let changed = false;

  for (const [name, clock] of Object.entries(delta.clocks)) {
    const known = clocks[name];
    if (known !== undefined && known >= clock) continue;
    fields[name] = delta.fields[name];
    clocks[name] = clock;
    changed = true;
  }
  return { fields, clocks, changed };
}
