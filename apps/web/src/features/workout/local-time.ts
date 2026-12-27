/** Converts between stored UTC instants and the local time of a datetime-local input. */
export function toLocalInput(instant: string): string {
  const date = new Date(instant);
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, 16);
}

export function fromLocalInput(value: string): string | null {
  const date = new Date(value);
  const year = date.getFullYear();
  // Also ignores half-typed years such as 0002.
  return year >= 1900 && year <= 9999 ? date.toISOString() : null;
}
