import type { Settings } from '../../core/settings.ts';
import type { SiteInfo } from '../../core/site.ts';
import { createElement } from '../../ui/dom.ts';

/** Builds what the settings page shows for one site. Each site writes its own. */
export type CreateSection = (settings: Settings, signal: AbortSignal) => Promise<HTMLElement>;

export interface SettingsPageParts {
  readonly sites: readonly SiteInfo[];
  /** By site id. */
  readonly sections: Readonly<Record<string, CreateSection>>;
  readonly settings: Settings;
  readonly signal: AbortSignal;
}

export async function showSettings(
  root: HTMLElement,
  { sites, sections, settings, signal }: SettingsPageParts,
): Promise<void> {
  const parts = await Promise.all(
    sites.map(async (site) => {
      const content = await sections[site.id]?.(settings, signal);
      return createElement(
        'section',
        {},
        createElement('h2', { textContent: site.title }),
        content ?? createElement('p', { textContent: 'There is nothing to set for this website.' }),
      );
    }),
  );
  root.replaceChildren(...parts);
}
