/**
 * Small readers for data we did not just create ourselves: storage and messages.
 * They never throw. Anything that does not fit becomes the fallback.
 */

export function asRecord(raw: unknown): Readonly<Record<string, unknown>> {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

export function asBoolean(raw: unknown, fallback: boolean): boolean {
  return typeof raw === 'boolean' ? raw : fallback;
}

/** A string with something in it, or `null`. */
export function asText(raw: unknown): string | null {
  return typeof raw === 'string' && raw.trim() !== '' ? raw : null;
}

export function asOneOf<const T extends string>(raw: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.find((value) => value === raw) ?? fallback;
}

/** Keeps the entries that `read` understands. */
export function asList<T>(raw: unknown, read: (entry: unknown) => T | null): T[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry: unknown) => read(entry)).filter((entry) => entry !== null);
}
