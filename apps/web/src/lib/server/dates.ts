/** Converts a Date or ISO string (raw SQL rows) into an ISO timestamp. */
export function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
