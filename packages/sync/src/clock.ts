const MAX_COUNTER = 0xffff;

function format(time: number, counter: number, node: string): string {
  return `${String(time).padStart(15, '0')}-${counter.toString(16).padStart(4, '0')}-${node}`;
}

/**
 * Returns a clock later than every clock seen so far, even when the device's own time is behind.
 * `node` is eight hex digits that identify the device.
 */
export function nextClock(last: string | null, now: number, node: string): string {
  if (last === null) return format(now, 0, node);
  const time = Number(last.slice(0, 15));
  const counter = Number.parseInt(last.slice(16, 20), 16);
  if (now > time) return format(now, 0, node);
  return counter < MAX_COUNTER ? format(time, counter + 1, node) : format(time + 1, 0, node);
}

export function latestClock(...clocks: (string | null | undefined)[]): string | null {
  return clocks.reduce<string | null>(
    (latest, clock) => (clock && (latest === null || clock > latest) ? clock : latest),
    null,
  );
}
