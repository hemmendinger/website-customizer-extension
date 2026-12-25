import { type Health, parseHealth } from './health.ts';
import { asRecord, asText } from './parse.ts';

/** The one message the popup sends to a tab, and its answer. */

const STATUS_REQUEST = 'website-customizer/status';

export interface SiteStatus {
  readonly siteId: string;
  /** Health by feature id. */
  readonly features: Readonly<Record<string, Health>>;
}

export function createStatusRequest(): object {
  return { type: STATUS_REQUEST };
}

export function isStatusRequest(message: unknown): boolean {
  return asRecord(message)['type'] === STATUS_REQUEST;
}

/** Returns `null` for anything that is not a status answer. */
export function parseSiteStatus(raw: unknown): SiteStatus | null {
  const { siteId, features } = asRecord(raw);
  const id = asText(siteId);
  if (id === null) return null;
  const entries = Object.entries(asRecord(features)).map(
    ([key, value]) => [key, parseHealth(value)] as const,
  );
  return { siteId: id, features: Object.fromEntries(entries) };
}
