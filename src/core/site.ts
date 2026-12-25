import type { InputHub } from './dom/input-hub.ts';
import type { Feature, FeatureInfo } from './feature.ts';
import type { GestureDesk } from './page-actions/gesture.ts';

/** What everyone may know about a site, including the popup and the settings page. */
export interface SiteInfo {
  readonly id: string;
  readonly title: string;
  /** Match patterns for the manifest: where the content script is loaded. */
  readonly matches: readonly string[];
  readonly features: readonly FeatureInfo[];
}

/** A site as its content script sees it. `P` is the site's page model, which all its features share. */
export interface SiteDefinition<P> {
  readonly info: SiteInfo;
  /** Whether the features may run on this address. Elsewhere on the site nothing is set up. */
  readonly isActiveOn: (address: URL) => boolean;
  /** Builds the page model. Everything it sets up must end with `signal`. */
  readonly openPage: (env: PageEnv) => P;
  readonly features: readonly Feature<P>[];
}

export interface PageEnv {
  readonly input: InputHub;
  readonly gestures: GestureDesk;
  readonly signal: AbortSignal;
}
