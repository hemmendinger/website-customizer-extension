import type { Health, HealthState } from '../../core/health.ts';
import type { ActiveTabPort } from '../../core/ports.ts';
import type { Settings } from '../../core/settings.ts';
import type { SiteInfo } from '../../core/site.ts';
import { createStatusRequest, parseSiteStatus, type SiteStatus } from '../../core/status.ts';
import { createButton, createElement } from '../../ui/dom.ts';

/** How long the page gets to act on a changed switch before it is asked how things are. */
const SETTLE_MS = 300;

/** For a status without a reason. */
const STATE_TEXTS: Readonly<Record<HealthState, string>> = {
  ok: 'Working',
  idle: 'Nothing to do on this page',
  off: 'Off',
};

export interface PopupParts {
  readonly sites: readonly SiteInfo[];
  readonly settings: Settings;
  readonly tab: ActiveTabPort;
  readonly openSettingsPage: () => Promise<void>;
  readonly close: () => void;
}

type FeatureInfo = SiteInfo['features'][number];

export async function showPopup(root: HTMLElement, parts: PopupParts): Promise<void> {
  const { sites, settings, tab, openSettingsPage, close } = parts;
  let nextAsk: number | undefined;
  const askSoon = () => {
    window.clearTimeout(nextAsk);
    nextAsk = window.setTimeout(() => void showStatus(), SETTLE_MS);
  };
  const views = await Promise.all(sites.map((site) => createSiteView(site, settings, askSoon)));
  const showStatus = async () => {
    const status = parseSiteStatus(await tab.ask(createStatusRequest()));
    for (const view of views) view.showStatus(status);
  };
  // Closing first would end this script before the settings page opens.
  const settingsButton = createButton('Settings', () => void openSettingsPage().then(close));
  root.replaceChildren(...views.map(({ element }) => element), settingsButton);
  await showStatus();
}

async function createSiteView(site: SiteInfo, settings: Settings, onSaved: () => void) {
  const notRunning = createElement('p', {
    className: 'note',
    // A tab that was open before the extension was loaded or updated has no content script yet.
    textContent: `Not running on this page. If this is ${site.title}, reload it.`,
    // Nothing is claimed until the tab has had its chance to answer.
    hidden: true,
  });
  const rows = await Promise.all(site.features.map((info) => createFeatureRow(info, settings, onSaved)));

  return {
    element: createElement(
      'section',
      {},
      createElement('h1', { textContent: site.title }),
      notRunning,
      ...rows.map(({ element }) => element),
    ),
    showStatus(status: SiteStatus | null): void {
      const features = status?.siteId === site.id ? status.features : null;
      notRunning.hidden = features !== null;
      for (const { id, line } of rows) {
        line.hidden = features === null;
        line.textContent = describeHealth(features?.[id]);
      }
    },
  };
}

async function createFeatureRow(info: FeatureInfo, settings: Settings, onSaved: () => void) {
  const { enabled } = await settings.read(info.id);
  const id = `${info.id}/status`;
  const line = createElement('p', { id, className: 'note', hidden: true });
  const toggle = createElement('input', {
    type: 'checkbox',
    role: 'switch',
    checked: enabled ?? info.enabledByDefault,
    onchange: () => {
      const wanted = toggle.checked;
      settings.setEnabled(info.id, wanted).then(onSaved, (error: unknown) => {
        console.error(error);
        toggle.checked = !wanted;
        line.textContent = 'This change could not be saved.';
        line.hidden = false;
      });
    },
  });
  toggle.setAttribute('aria-describedby', id);
  const label = createElement('label', {}, info.title, toggle);
  return { id: info.id, line, element: createElement('div', { className: 'feature' }, label, line) };
}

function describeHealth(health: Health | undefined): string {
  if (health === undefined) return 'Status unknown. Reload the page.';
  // Every state but `ok` says why in its own words.
  return health.state === 'ok' || health.reason === '' ? STATE_TEXTS[health.state] : health.reason;
}
