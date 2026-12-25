import { asOneOf, asRecord } from './parse.ts';

const STATES = ['ok', 'idle', 'off'] as const;

/**
 * - `ok`: working.
 * - `idle`: nothing wrong, but nothing to do here either.
 * - `off`: not running, because it is turned off or because it stopped itself.
 */
export type HealthState = (typeof STATES)[number];

export interface Health {
  readonly state: HealthState;
  /** One short sentence for the popup. Empty when everything is fine. */
  readonly reason: string;
}

/** How a feature says how it is doing. Reports from a run that has ended are ignored. */
export interface HealthReporter {
  ok(): void;
  idle(reason: string): void;
  /** Stops the feature. It stays off until the page is loaded again or its settings change. */
  off(reason: string): void;
}

export function parseHealth(raw: unknown): Health {
  const { state, reason } = asRecord(raw);
  return {
    state: asOneOf(state, STATES, 'off'),
    reason: typeof reason === 'string' ? reason : '',
  };
}
